import { createPhotoStorage } from './createPhotoStorage';

const mockArchivos = new Map<string, number>(); // cada archivo y cuánto pesa
let mockCopiar: (destino: string) => void;

jest.mock('expo-file-system', () => {
  class File {
    readonly uri: string;
    constructor(...partes: string[]) {
      this.uri = partes.join('/');
    }
    get exists() {
      return mockArchivos.has(this.uri);
    }
    get size() {
      return mockArchivos.get(this.uri) ?? 0;
    }
    delete() {
      mockArchivos.delete(this.uri);
    }
    async copy(destino: File) {
      mockCopiar(destino.uri);
    }
  }
  return { File, Directory: class { create() {} }, Paths: { document: 'file:///app' } };
});

let warn: jest.SpyInstance;
beforeEach(() => {
  mockArchivos.clear();
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

it('cada foto guardada tiene un nombre nuevo, también si es la misma', async () => {
  mockCopiar = (destino) => mockArchivos.set(destino, 1000);
  const photos = createPhotoStorage();
  const refs = [await photos.save('file:///cache/foto.png'), await photos.save('file:///cache/foto.png')];
  expect(new Set(refs).size).toBe(2);
  for (const ref of refs) expect(ref).toMatch(/^garments\/.+\.png$/);
  expect([...mockArchivos.keys()]).toEqual(refs.map((ref) => photos.resolve(ref)));
});

it.each<[string, (destino: string) => void]>([
  ['no quedó el archivo', () => undefined],
  ['quedó vacío', (destino) => mockArchivos.set(destino, 0)],
  [
    'se cortó en el medio',
    (destino) => {
      mockArchivos.set(destino, 10);
      throw new Error('sin espacio');
    },
  ],
])('si %s, es un error y no deja nada', async (_caso, copiar) => {
  mockCopiar = copiar;
  await expect(createPhotoStorage().save('file:///cache/foto.jpg')).rejects.toThrow('No pudimos guardar la foto en el teléfono');
  expect(mockArchivos.size).toBe(0);
});
