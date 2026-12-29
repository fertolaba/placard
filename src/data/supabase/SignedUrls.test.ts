import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseGarmentRepository } from '../repositories/SupabaseGarmentRepository';
import { SignedUrls } from './SignedUrls';

const HORA = 60 * 60 * 1000;

/** Un bucket que firma todo menos lo que se llame "perdida". Con `falla`, el pedido entero no anda. */
function bucketDePrueba() {
  const control = { falla: false };
  let pedido = 0;
  const createSignedUrls = jest.fn(async (paths: string[], _segundos: number) => {
    pedido += 1;
    if (control.falla) return { data: null, error: { message: 'Network request failed' } };
    return { data: paths.map((path) => ({ path, signedUrl: path === 'perdida' ? null : `https://firmada/${path}?n=${pedido}` })), error: null };
  });
  const from = jest.fn(() => ({ createSignedUrls }));
  return { control, createSignedUrls, from, client: { storage: { from } } as unknown as SupabaseClient };
}

afterEach(() => jest.restoreAllMocks());

describe('SignedUrls', () => {
  it('firma de una sola vez las que faltan y recuerda las demás', async () => {
    const { client, createSignedUrls, from } = bucketDePrueba();
    const direcciones = new SignedUrls(client, 'un-bucket');
    await direcciones.get(['a', 'b', 'a']);
    const { urls, error } = await direcciones.get(['a', 'c']);
    expect(createSignedUrls.mock.calls).toEqual([
      [['a', 'b'], 24 * 60 * 60],
      [['c'], 24 * 60 * 60],
    ]);
    expect([...urls]).toEqual([
      ['a', 'https://firmada/a?n=1'],
      ['c', 'https://firmada/c?n=2'],
    ]);
    expect(error).toBeNull();
    expect(from).toHaveBeenCalledWith('un-bucket');
  });

  it('las renueva cuando les queda menos de una hora', async () => {
    const { client, createSignedUrls } = bucketDePrueba();
    const direcciones = new SignedUrls(client, 'un-bucket');
    const reloj = jest.spyOn(Date, 'now').mockReturnValue(0);
    await direcciones.get(['a']);
    reloj.mockReturnValue(23 * HORA);
    await direcciones.get(['a']);
    expect(createSignedUrls).toHaveBeenCalledTimes(1);
    reloj.mockReturnValue(23 * HORA + 1);
    expect((await direcciones.get(['a'])).urls.get('a')).toBe('https://firmada/a?n=2');
  });

  it('si falla el pedido lo dice, devuelve las que ya tenía y la próxima vez vuelve a probar', async () => {
    const { client, control } = bucketDePrueba();
    const direcciones = new SignedUrls(client, 'un-bucket');
    await direcciones.get(['a', 'perdida']);
    control.falla = true;
    const conFalla = await direcciones.get(['a', 'b']);
    expect([...conFalla.urls.keys()]).toEqual(['a']);
    expect(conFalla.error).toEqual({ message: 'Network request failed' });
    control.falla = false;
    expect([...(await direcciones.get(['a', 'b', 'perdida'])).urls.keys()]).toEqual(['a', 'b']);
  });

  it('lo que llega después de vaciarlas no queda guardado', async () => {
    const { client, createSignedUrls } = bucketDePrueba();
    const direcciones = new SignedUrls(client, 'un-bucket');
    const pedido = direcciones.get(['a']);
    direcciones.clear();
    await pedido;
    await direcciones.get(['a']);
    expect(createSignedUrls).toHaveBeenCalledTimes(2);
  });
});

describe('las prendas siguen igual', () => {
  const fila = (id: string, photo_path: string | null) => ({ id, name: id, category: 'arriba', color_hex: '#000000', color_name: 'Negro', seasons: ['verano'], photo_path, created_at: '2026-01-01T00:00:00Z' });

  it('muestran su foto con la dirección firmada; si no se puede firmar, se ven sin foto', async () => {
    const { client, control, from } = bucketDePrueba();
    const consulta: Record<string, unknown> = {
      then: (resolve: (valor: unknown) => unknown) => Promise.resolve({ data: [fila('con', 'ana/1.jpg'), fila('sin', null)], error: null }).then(resolve),
    };
    for (const metodo of ['select', 'eq', 'order']) consulta[metodo] = () => consulta;
    const repository = new SupabaseGarmentRepository({ ...client, from: () => consulta } as unknown as SupabaseClient, async () => 'ana');
    const fotos = async () => (await repository.getAll()).map(({ photoRef, imageUri }) => [photoRef, imageUri]);

    expect(await fotos()).toEqual([['ana/1.jpg', 'https://firmada/ana/1.jpg?n=1'], [null, null]]);
    expect(from).toHaveBeenCalledWith('garment-photos');
    repository.clear();
    control.falla = true;
    expect(await fotos()).toEqual([['ana/1.jpg', null], [null, null]]);
  });
});
