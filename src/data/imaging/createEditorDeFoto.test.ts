import { espejar, girar, SIN_CAMBIOS, type Orientacion } from '../../domain/services/orientacion';
import { createEditorDeFoto } from './createEditorDeFoto';

const mockPasos: unknown[] = [];
const mockArchivos = new Set<string>();
let mockFalla: 'bajar' | 'abrir' | null = null;

jest.mock('expo-file-system', () => {
  class File {
    readonly uri: string;
    constructor(...partes: string[]) {
      this.uri = partes.join('/');
    }
    get exists() {
      return mockArchivos.has(this.uri);
    }
    delete() {
      mockArchivos.delete(this.uri);
      mockPasos.push('borra la copia');
    }
    async copy(destino: File) {
      mockArchivos.add(destino.uri);
    }
    static async downloadFileAsync(url: string, destino: File) {
      if (mockFalla === 'bajar') throw new Error(`Unable to download ${url}`);
      mockArchivos.add(destino.uri);
      return destino;
    }
  }
  return { File, Paths: { cache: 'file:///cache' } };
});

jest.mock('expo-image-manipulator', () => {
  const edicion = {
    flip: (eje: string) => mockPasos.push(`espeja ${eje}`),
    rotate: (grados: number) => mockPasos.push(`gira ${grados}`),
    renderAsync: async () => {
      if (mockFalla === 'abrir') throw new Error('no es una foto');
      mockPasos.push('dibuja');
      return {
        saveAsync: async (opciones: unknown) => {
          mockPasos.push(opciones);
          return { uri: 'file:///cache/ImageManipulator/nueva' };
        },
        release: () => mockPasos.push('suelta la foto'),
      };
    },
    release: () => mockPasos.push('suelta la edición'),
  };
  return {
    FlipType: { Horizontal: 'horizontal' },
    SaveFormat: { PNG: 'png', WEBP: 'webp', JPEG: 'jpeg' },
    ImageManipulator: { manipulate: (uri: string) => (mockPasos.push(`abre ${uri.replace(/original-.*\./, 'original.')}`), edicion) },
  };
});

const LOCAL = 'file:///fotos/zapatilla.jpg';
const FIRMADA = 'https://nube/ana/zapatilla.png?token=secreto.jpg';
const editor = createEditorDeFoto();
const formatoDe = async (uri: string) => {
  mockPasos.length = 0;
  await editor.orientar(uri, espejar(SIN_CAMBIOS));
  return mockPasos.find((paso) => typeof paso === 'object');
};

let warn: jest.SpyInstance;
beforeEach(() => {
  mockPasos.length = 0;
  mockArchivos.clear();
  mockArchivos.add(LOCAL);
  mockFalla = null;
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

it('varios toques son un solo dibujo y un solo guardado: primero espeja y después gira', async () => {
  const varios = [espejar, girar, girar, espejar, girar, espejar].reduce<Orientacion>((orientacion, toque) => toque(orientacion), SIN_CAMBIOS);
  await expect(editor.orientar(LOCAL, varios)).resolves.toBe('file:///cache/ImageManipulator/nueva');
  expect(mockPasos).toEqual([
    `abre ${LOCAL}`,
    'espeja horizontal',
    `gira ${90 * varios.giros}`,
    'dibuja',
    { format: 'jpeg', compress: 0.92 },
    'suelta la foto',
    'suelta la edición',
  ]);
  expect(mockArchivos.has(LOCAL)).toBe(true); // la original no se toca
});

it('hace solo lo que cambió', async () => {
  await editor.orientar(LOCAL, girar(SIN_CAMBIOS));
  expect(mockPasos).toContain('gira 90');
  expect(mockPasos).not.toContain('espeja horizontal');
  mockPasos.length = 0;
  await editor.orientar(LOCAL, espejar(SIN_CAMBIOS));
  expect(mockPasos.some((paso) => String(paso).startsWith('gira'))).toBe(false);
});

it('un recorte sigue siendo PNG, también con la dirección firmada; lo que no se puede escribir va en JPEG', async () => {
  await expect(formatoDe(FIRMADA)).resolves.toMatchObject({ format: 'png' });
  mockArchivos.add('file:///fotos/a.WEBP').add('file:///fotos/a.heic');
  await expect(formatoDe('file:///fotos/a.WEBP')).resolves.toMatchObject({ format: 'webp' });
  await expect(formatoDe('file:///fotos/a.heic')).resolves.toMatchObject({ format: 'jpeg' });
  await expect(formatoDe('ph://ABC-123/L0/001')).resolves.toMatchObject({ format: 'jpeg' });
});

it('la de la nube se baja antes de abrirla, y la copia se borra aunque falle', async () => {
  await editor.orientar(FIRMADA, espejar(SIN_CAMBIOS));
  expect(mockPasos[0]).toBe('abre file:///cache/original.jpg');
  expect(mockPasos.at(-1)).toBe('borra la copia');
  mockFalla = 'abrir';
  await expect(editor.orientar(FIRMADA, espejar(SIN_CAMBIOS))).rejects.toThrow('No pudimos espejar o girar la foto');
  expect(mockPasos.slice(-2)).toEqual(['suelta la edición', 'borra la copia']);
  expect([...mockArchivos]).toEqual([LOCAL]);
});

it('si falla, la dirección firmada no sale en la consola ni en el error', async () => {
  mockFalla = 'bajar';
  const error = await editor.orientar(FIRMADA, espejar(SIN_CAMBIOS)).catch((motivo: Error) => motivo);
  expect(String(error) + JSON.stringify(warn.mock.calls)).not.toMatch(/secreto|https/);
  expect(warn).toHaveBeenCalledTimes(1);
});
