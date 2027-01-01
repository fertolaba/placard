import type { SupabaseClient } from '@supabase/supabase-js';
import { faltaLaMigracion } from '../referentes/store';
import { createCalzadoStore } from './store';

type Respuesta = { data?: unknown; error?: { code?: string; message?: string } | null };

/** Anota cada paso de la consulta o del bucket y contesta siempre lo mismo. */
function preparar(respuesta: Respuesta = {}) {
  const pasos: unknown[][] = [];
  const contestado = { data: null, error: null, ...respuesta };
  const consulta: Record<string, unknown> = { then: (resolver: (valor: unknown) => unknown) => Promise.resolve(contestado).then(resolver) };
  for (const paso of ['select', 'insert', 'update', 'eq', 'maybeSingle']) {
    consulta[paso] = (...datos: unknown[]) => (pasos.push([paso, ...datos]), consulta);
  }
  const anotar = (paso: string) => async (...datos: unknown[]) => (pasos.push([paso, ...datos]), contestado);
  const client = {
    from: (tabla: string) => (pasos.push(['from', tabla]), consulta),
    rpc: anotar('rpc'),
    storage: { from: (bucket: string) => (pasos.push(['bucket', bucket]), { createSignedUrl: anotar('firmar'), remove: anotar('borrar'), list: anotar('listar') }) },
  };
  return { store: createCalzadoStore(client as unknown as SupabaseClient), pasos };
}

const MODELO = { resultado: 'dudosa', nombre: 'Nike Dunk Low', respuesta: null };

describe('las tablas', () => {
  it('la prenda y su modelo se leen por el id y por la cuenta', async () => {
    const prenda = preparar({ data: { category: 'calzado', photo_path: 'ana/1.jpg' } });
    await expect(prenda.store.getPrenda('ana', 'zapa')).resolves.toEqual({ category: 'calzado', photo_path: 'ana/1.jpg' });
    expect(prenda.pasos).toEqual([
      ['from', 'garments'],
      ['select', 'category, photo_path'],
      ['eq', 'id', 'zapa'],
      ['eq', 'user_id', 'ana'],
      ['maybeSingle'],
    ]);
    const modelo = preparar({ data: MODELO });
    await expect(modelo.store.getModelo('ana', 'zapa')).resolves.toEqual(MODELO);
    expect(modelo.pasos.slice(2)).toEqual([['eq', 'garment_id', 'zapa'], ['eq', 'user_id', 'ana'], ['maybeSingle']]);
    await expect(preparar().store.getPrenda('ana', 'zapa')).resolves.toBeNull();
    await expect(preparar().store.getModelo('ana', 'zapa')).resolves.toBeNull();
  });

  it('un modelo dañado es una falla: si contara como que no se buscó, se gastaría otra', async () => {
    await expect(preparar({ data: { ...MODELO, nombre: null } }).store.getModelo('ana', 'zapa')).rejects.toMatchObject({ code: 'modelo' });
  });

  it('guarda el resultado y cierra la reserva', async () => {
    const { store, pasos } = preparar();
    const NADA = { resultado: 'nada', nombre: null } as const;
    await expect(store.guardar('ana', 'zapa', NADA)).resolves.toEqual({ ...NADA, respuesta: null });
    await store.cerrar('r1', 'guardada');
    expect(pasos).toEqual([
      ['from', 'calzado_modelos'],
      ['insert', { garment_id: 'zapa', user_id: 'ana', resultado: 'nada', nombre: null }],
      ['from', 'calzado_busquedas'],
      ['update', { estado: 'guardada' }],
      ['eq', 'id', 'r1'],
    ]);
  });
});

describe('reservar', () => {
  it('manda la cuenta, la prenda y el límite, y entiende cada respuesta', async () => {
    const { store, pasos } = preparar({ data: { estado: 'ok', reserva: 'r1' } });
    await expect(store.reservar('ana', 'zapa', 5)).resolves.toEqual({ estado: 'ok', id: 'r1' });
    expect(pasos).toEqual([['rpc', 'reservar_busqueda_calzado', { p_user_id: 'ana', p_garment_id: 'zapa', p_limite: 5 }]]);
    for (const estado of ['no_corresponde', 'lista', 'en_curso', 'limite']) {
      await expect(preparar({ data: { estado } }).store.reservar('ana', 'zapa', 5)).resolves.toEqual({ estado });
    }
  });

  it.each([null, {}, { estado: 'ok' }, { estado: 'otra' }])('si no se entiende (%j) es un error: nunca se busca sin reserva', async (data) => {
    await expect(preparar({ data }).store.reservar('ana', 'zapa', 5)).rejects.toMatchObject({ code: 'reserva' });
  });
});

describe('la foto', () => {
  it('se firma y se borra en el bucket privado', async () => {
    const { store, pasos } = preparar({ data: { signedUrl: 'https://firmada' } });
    await expect(store.firmarFoto('ana/1.jpg', 300)).resolves.toBe('https://firmada');
    await store.borrarFoto('ana/buscar-1');
    expect(pasos).toEqual([
      ['bucket', 'garment-photos'],
      ['firmar', 'ana/1.jpg', 300],
      ['bucket', 'garment-photos'],
      ['borrar', ['ana/buscar-1']],
    ]);
  });

  it('de las copias sueltas borra solo las viejas, y nunca una foto', async () => {
    const [vieja, nueva] = ['2026-12-31T10:00:00Z', '2026-12-31T10:09:00Z'];
    const COPIA = 'buscar-0b9e1c2a-1111-4222-8333-444455556666';
    const { store, pasos } = preparar({
      data: [
        { name: COPIA, created_at: vieja },
        { name: 'buscar-0b9e1c2a-1111-4222-8333-444455557777', created_at: nueva },
        { name: 'm1abc-buscar.jpg', created_at: vieja },
        { name: 'buscar-m1abc.jpg', created_at: vieja },
        { name: 'buscar-0b9e1c2a-1111-4222-8333-444455558888', created_at: null },
      ],
    });
    await store.borrarCopiasViejas('ana', new Date('2026-12-31T10:05:00Z'));
    expect(pasos).toEqual([
      ['bucket', 'garment-photos'],
      ['listar', 'ana', { search: 'buscar-' }],
      ['bucket', 'garment-photos'],
      ['borrar', [`ana/${COPIA}`]],
    ]);
    const sinCopias = preparar({ data: [] });
    await sinCopias.store.borrarCopiasViejas('ana', new Date());
    expect(sinCopias.pasos).toHaveLength(2);
  });

  it('si no está, no se puede firmar', async () => {
    await expect(preparar({ error: { message: 'Object not found' } }).store.firmarFoto('ana/1.jpg', 300)).rejects.toMatchObject({ code: 'firmar' });
    await expect(preparar({ data: { signedUrl: '' } }).store.firmarFoto('ana/1.jpg', 300)).rejects.toMatchObject({ code: 'firmar' });
  });
});

it('de cada error queda solo el código: el mensaje de la base puede traer ids', async () => {
  const error = { code: 'PGRST205', message: 'https://nube/rest/v1/garments?user_id=eq.ana' };
  const { store } = preparar({ error });
  const tareas = [
    () => store.getPrenda('ana', 'zapa'),
    () => store.getModelo('ana', 'zapa'),
    () => store.reservar('ana', 'zapa', 5),
    () => store.guardar('ana', 'zapa', { resultado: 'nada', nombre: null }),
    () => store.cerrar('r1', 'fallida'),
  ];
  for (const tarea of tareas) {
    const fallo = (await tarea().catch((motivo: unknown) => motivo)) as Error;
    expect(faltaLaMigracion(fallo)).toBe(true);
    expect(fallo.message).not.toContain('ana');
  }
});
