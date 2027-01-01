import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabasePhotoStorage } from './SupabasePhotoStorage';

jest.mock('./readPhotoBytes', () => ({ readPhotoBytes: async (uri: string) => new ArrayBuffer(uri.includes('vacia') ? 0 : 3000) }));

const SIN_RED = { message: 'Network request failed' };

/** Un bucket de mentira. `info` es lo que contesta al preguntarle por un archivo que pesa eso. */
function bucketDePrueba({ subida = null as object | null, info = (size: number): object => ({ data: { size }, error: null }) } = {}) {
  const archivos = new Map<string, number>();
  const pasos: string[] = [];
  const bucket = {
    upload: async (ref: string, bytes: ArrayBuffer, opciones: { contentType: string; upsert: boolean }) => {
      pasos.push(`sube ${opciones.contentType}`);
      expect(opciones.upsert).toBe(false);
      archivos.set(ref, bytes.byteLength);
      return { data: subida ? null : { path: ref }, error: subida };
    },
    info: async (ref: string) => {
      pasos.push('comprueba');
      return info(archivos.get(ref)!);
    },
    remove: async ([ref]: string[]) => {
      pasos.push('borra');
      archivos.delete(ref);
      return { data: [], error: null };
    },
  };
  const client = { storage: { from: (nombre: string) => (expect(nombre).toBe('garment-photos'), bucket) } } as unknown as SupabaseClient;
  return { photos: new SupabasePhotoStorage(client, async () => 'ana'), archivos, pasos };
}

it('sube a la carpeta de la cuenta, con un nombre nuevo cada vez, y comprueba que quedó entera', async () => {
  const { photos, archivos, pasos } = bucketDePrueba();
  const refs = [await photos.save('file:///cache/foto.png'), await photos.save('file:///cache/foto.png')];
  expect(pasos).toEqual(['sube image/png', 'comprueba', 'sube image/png', 'comprueba']);
  for (const ref of refs) expect(ref).toMatch(/^ana\/.+\.png$/);
  expect([...archivos.keys()]).toEqual(refs);
  expect(new Set(refs).size).toBe(2);
});

it.each<[string, Parameters<typeof bucketDePrueba>[0], string?]>([
  ['quedó por la mitad', { info: (size) => ({ data: { size: size / 2 }, error: null }) }],
  ['el bucket no dice cuánto pesa', { info: () => ({ data: {}, error: null }) }],
  ['no se la encuentra', { info: () => ({ data: null, error: { message: 'Object not found' } }) }],
  ['se corta la red al comprobar', { info: () => { throw new TypeError(SIN_RED.message); } }],
  ['la foto estaba vacía', {}, 'vacia.jpg'],
  ['la subida da error, aunque haya llegado', { subida: SIN_RED }],
])('si %s, es un error y no queda nada en el bucket', async (_caso, opciones, foto = 'foto.jpg') => {
  const { photos, archivos, pasos } = bucketDePrueba(opciones);
  await expect(photos.save(`file:///cache/${foto}`)).rejects.toThrow('No pudimos subir la foto');
  expect(archivos.size).toBe(0);
  expect(pasos.at(-1)).toBe('borra');
});
