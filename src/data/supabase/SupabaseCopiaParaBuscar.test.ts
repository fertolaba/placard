import type { SupabaseClient } from '@supabase/supabase-js';
import { rutaDeLaCopia } from '../../domain/services/CopiaParaBuscar';
import { DADA_VUELTA } from '../../domain/services/orientacion';
import { SupabaseCopiaParaBuscar } from './SupabaseCopiaParaBuscar';

const mockTemporales = new Set<string>();
jest.mock('./readPhotoBytes', () => ({
  readPhotoBytes: async (uri: string) => {
    if (!mockTemporales.has(uri)) throw new Error('no se pudo leer');
    return new ArrayBuffer(3000);
  },
}));
jest.mock('../imaging/borrarTemporal', () => ({ borrarTemporal: (uri: string) => void mockTemporales.delete(uri) }));

const PRENDA = { id: 'zapa', imageUri: 'https://nube/ana/1-espejada.png?token=x' };
const COPIA = rutaDeLaCopia('ana', 'zapa');

/** Un bucket que, como el de verdad, no deja reemplazar un archivo. */
function montar({ subida = 'bien' as 'bien' | 'falla' | 'falla pero llega', temporal = 'file:///cache/copia.png' } = {}) {
  const archivos = new Set<string>();
  const pasos: string[] = [];
  const bucket = {
    async upload(ruta: string, bytes: ArrayBuffer, { contentType, upsert }: { contentType: string; upsert: boolean }) {
      pasos.push(`sube ${contentType}`);
      expect([bytes.byteLength, upsert]).toEqual([3000, false]);
      if (archivos.has(ruta)) return { error: { message: 'Duplicate' } };
      if (subida !== 'falla') archivos.add(ruta);
      return { error: subida === 'bien' ? null : { message: 'Network request failed' } };
    },
    async remove([ruta]: string[]) {
      pasos.push('borra');
      archivos.delete(ruta);
      return { error: null };
    },
  };
  const orientar = jest.fn(async (_uri: string, _orientacion: unknown) => {
    mockTemporales.add(temporal);
    return temporal;
  });
  const client = { storage: { from: (nombre: string) => (expect(nombre).toBe('garment-photos'), bucket) } } as unknown as SupabaseClient;
  return { copias: new SupabaseCopiaParaBuscar(client, async () => 'ana', { orientar }), archivos, pasos, orientar };
}

beforeEach(() => mockTemporales.clear());

it('deja la foto dada vuelta en la carpeta de la cuenta, sin restos en el teléfono, y después la quita', async () => {
  const { copias, archivos, pasos, orientar } = montar();
  await copias.dejar(PRENDA);
  expect(orientar).toHaveBeenCalledWith(PRENDA.imageUri, DADA_VUELTA);
  expect([...archivos]).toEqual([COPIA]);
  expect(COPIA).toBe('ana/buscar-zapa');
  expect(pasos).toEqual(['borra', 'sube image/png']);
  expect(mockTemporales.size).toBe(0);
  await copias.quitar('zapa');
  expect(archivos.size).toBe(0);
});

it('si quedó una de antes, la cambia; el tipo es el del archivo', async () => {
  const { copias, archivos, pasos } = montar({ temporal: 'file:///cache/copia.jpg' });
  archivos.add(COPIA);
  await copias.dejar(PRENDA);
  expect([...archivos]).toEqual([COPIA]);
  expect(pasos.at(-1)).toBe('sube image/jpeg');
});

it.each(['falla', 'falla pero llega'] as const)('si la subida %s, es un error y no queda nada', async (subida) => {
  const { copias, archivos } = montar({ subida });
  await expect(copias.dejar(PRENDA)).rejects.toThrow('No se pudo subir');
  expect(archivos.size).toBe(0);
  expect(mockTemporales.size).toBe(0);
  await expect(copias.quitar('zapa')).resolves.toBeUndefined();
});

it('sin la dirección de la foto es un error; quitar una que no se dejó no hace nada', async () => {
  const { copias, pasos } = montar();
  await expect(copias.dejar({ id: 'zapa', imageUri: null })).rejects.toThrow('dirección');
  await copias.quitar('zapa');
  await copias.quitar('otra');
  expect(pasos).toEqual([]);
});

it('dos búsquedas a la vez de la misma prenda comparten la copia: se va con la última', async () => {
  const { copias, archivos, orientar } = montar();
  await Promise.all([copias.dejar(PRENDA), copias.dejar(PRENDA)]);
  expect(orientar).toHaveBeenCalledTimes(1);
  await copias.quitar('zapa');
  expect(archivos.has(COPIA)).toBe(true);
  await copias.quitar('zapa');
  expect(archivos.size).toBe(0);
});
