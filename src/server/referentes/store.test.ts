import type { SupabaseClient } from '@supabase/supabase-js';
import type { LookReferente } from '../../domain/entities/Referente';
import { COLUMNAS_DE_FICHA } from './columnas';
import type { FilaReferente } from './contract';
import { createReferentesStore, faltaLaMigracion, type EstiloDeFila } from './store';

const cliente = (rpc: jest.Mock) => ({ rpc }) as unknown as SupabaseClient;

describe('reservar', () => {
  it('manda la cuenta, la persona y el límite, y entiende cada respuesta', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { estado: 'ok', reserva: 'abc' }, error: null });
    await expect(createReferentesStore(cliente(rpc)).reservar('ana', 'Q615', 10)).resolves.toEqual({ estado: 'ok', id: 'abc' });
    expect(rpc).toHaveBeenCalledWith('reservar_ficha_referente', { p_user_id: 'ana', p_wikidata_id: 'Q615', p_limite: 10 });
    for (const estado of ['existe', 'en_curso', 'sin_informacion', 'limite']) {
      rpc.mockResolvedValue({ data: { estado, reserva: null }, error: null });
      await expect(createReferentesStore(cliente(rpc)).reservar('ana', 'Q615', 10)).resolves.toEqual({ estado });
    }
  });

  it('una respuesta que no se entiende es un error: nunca se arma una ficha sin reserva', async () => {
    for (const data of [null, {}, { estado: 'ok', reserva: null }, { estado: 'otra' }]) {
      const rpc = jest.fn().mockResolvedValue({ data, error: null });
      await expect(createReferentesStore(cliente(rpc)).reservar('ana', 'Q615', 10)).rejects.toMatchObject({ code: 'reserva' });
    }
  });

  it('reconoce cuando falta correr la migración', async () => {
    const reservarCon = (code: string) =>
      createReferentesStore(cliente(jest.fn().mockResolvedValue({ data: null, error: { code, message: 'x' } })))
        .reservar('ana', 'Q615', 10)
        .catch((error: unknown) => faltaLaMigracion(error));
    expect(await reservarCon('PGRST202')).toBe(true);
    expect(await reservarCon('23514')).toBe(false);
  });
});

/** Anota cada paso de la consulta ("update", "is"…) y contesta siempre lo mismo. */
function tablas(respuesta: { data?: unknown; error?: { code: string; message: string } | null } = {}) {
  const pasos: unknown[][] = [];
  const consulta: Record<string, unknown> = {
    then: (resolve: (valor: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...respuesta }).then(resolve),
  };
  for (const paso of ['select', 'update', 'upsert', 'eq', 'is', 'or', 'gte', 'limit', 'maybeSingle']) {
    consulta[paso] = (...datos: unknown[]) => {
      pasos.push([paso, ...datos]);
      return consulta;
    };
  }
  const client = { from: (tabla: string) => (pasos.push(['from', tabla]), consulta) } as unknown as SupabaseClient;
  const los = (...nombres: string[]) => pasos.filter(([paso]) => nombres.includes(paso as string));
  return { store: createReferentesStore(client), pasos, los };
}

const AHORA = new Date('2026-12-28T15:00:00Z');
const HASTA = new Date('2026-12-28T15:02:00Z');
const LOOK: LookReferente = { url: 'https://a.com/1.jpg', miniatura: 'https://b.com/1.jpg', paginaUrl: 'https://a.com/1', sitio: 'GQ' };
const FILA = { wikidata_id: 'Q615', nombre: 'Lionel Messi' } as FilaReferente;

describe('looks', () => {
  it('reserva en un solo update con condiciones: lo gana quien recibe la fila', async () => {
    const { store, pasos } = tablas({ data: [{ wikidata_id: 'Q615' }] });
    await expect(store.reservarLooks('Q615', AHORA, HASTA)).resolves.toBe(true);
    expect(pasos).toEqual([
      ['from', 'referentes_catalogo'],
      ['update', { looks_web_proximo_intento: '2026-12-28T15:02:00.000Z' }],
      ['eq', 'wikidata_id', 'Q615'],
      ['is', 'looks_web', null],
      ['or', 'looks_web_proximo_intento.is.null,looks_web_proximo_intento.lte."2026-12-28T15:00:00.000Z"'],
      ['select', 'wikidata_id'],
    ]);
    await expect(tablas({ data: [] }).store.reservarLooks('Q615', AHORA, HASTA)).resolves.toBe(false);
  });

  it('distingue una persona sin ficha de una ficha sin looks, y separa la ficha de las otras columnas', async () => {
    await expect(tablas().store.getLooks('Q615')).resolves.toBeNull();
    const leer = (looks_web: unknown, looks_web_proximo_intento: string | null) =>
      tablas({ data: { ...FILA, looks_web, looks_web_proximo_intento } }).store.getLooks('Q615');
    await expect(leer(null, null)).resolves.toEqual({ ficha: FILA, looks: null, proximoIntento: null });
    await expect(leer(null, '2026-12-28T15:02:00+00:00')).resolves.toEqual({ ficha: FILA, looks: null, proximoIntento: HASTA });
    await expect(leer([], null)).resolves.toEqual({ ficha: FILA, looks: [], proximoIntento: null });
  });

  it('los guarda con el estilo en un solo update, que nunca pisa unos ya elegidos, y devuelve la fila', async () => {
    const { store, pasos } = tablas({ data: [FILA] });
    await expect(store.guardarLooks('Q615', [LOOK], { estilo: 'Vanguardia' } as EstiloDeFila)).resolves.toBe(FILA);
    expect(pasos).toEqual([
      ['from', 'referentes_catalogo'],
      ['update', { estilo: 'Vanguardia', looks_web: [LOOK], looks_web_proximo_intento: null }],
      ['eq', 'wikidata_id', 'Q615'],
      ['is', 'looks_web', null],
      ['select', COLUMNAS_DE_FICHA],
    ]);
    await expect(tablas({ data: [] }).store.guardarLooks('Q615', [LOOK], null)).resolves.toBeNull(); // otra persona llegó antes
  });

  it('sin estilo nuevo solo escribe las dos columnas de los looks', async () => {
    const { store, los } = tablas();
    await store.guardarLooks('Q615', [], null);
    await store.postergarLooks('Q615', HASTA);
    expect(los('update')).toEqual([
      ['update', { looks_web: [], looks_web_proximo_intento: null }],
      ['update', { looks_web_proximo_intento: HASTA.toISOString() }],
    ]);
    expect(los('is')).toEqual([['is', 'looks_web', null], ['is', 'looks_web', null]]);
  });

  it('una ficha nueva se guarda con sus looks; si no hay nada que decir de ellos, no nombra sus columnas', async () => {
    const guardarCon = async (looks: LookReferente[] | null, proximoIntento: Date | null) => {
      const { store, los } = tablas({ data: FILA });
      await store.guardar(FILA, { looks, proximoIntento });
      return los('upsert')[0][1];
    };
    expect(await guardarCon([LOOK], null)).toEqual({ ...FILA, looks_web: [LOOK], looks_web_proximo_intento: null });
    expect(await guardarCon([], null)).toEqual({ ...FILA, looks_web: [], looks_web_proximo_intento: null });
    expect(await guardarCon(null, HASTA)).toEqual({ ...FILA, looks_web: null, looks_web_proximo_intento: HASTA.toISOString() });
    expect(await guardarCon(null, null)).toEqual(FILA); // así anda sin el SQL nuevo
  });

  it('sin las columnas o la tabla nuevas, avisa que falta la migración', async () => {
    const { store, los } = tablas({ error: { code: '42703', message: 'column referentes_catalogo.looks_web does not exist' } });
    expect(await store.getLooks('Q615').catch((error: unknown) => faltaLaMigracion(error))).toBe(true);
    expect(await store.comprobarLooks().catch((error: unknown) => faltaLaMigracion(error))).toBe(true);
    expect(los('from').map(([, tabla]) => tabla)).toEqual(['referentes_catalogo', 'referentes_catalogo', 'referente_busquedas_fotos']);
  });
});

describe('las fotos encontradas', () => {
  const CANDIDATAS = [{ ...LOOK, titulo: 'Messi en París' }];

  it('se leen solo si no vencieron', async () => {
    const { store, pasos } = tablas({ data: { candidatas: CANDIDATAS } });
    await expect(store.getCandidatas('Q615', AHORA)).resolves.toEqual(CANDIDATAS);
    expect(pasos).toEqual([
      ['from', 'referente_busquedas_fotos'],
      ['select', 'candidatas'],
      ['eq', 'wikidata_id', 'Q615'],
      ['gte', 'created_at', AHORA.toISOString()],
      ['maybeSingle'],
    ]);
    await expect(tablas().store.getCandidatas('Q615', AHORA)).resolves.toBeNull();
    await expect(tablas({ data: { candidatas: [] } }).store.getCandidatas('Q615', AHORA)).resolves.toEqual([]); // se buscó y no había
  });

  it('las nuevas pisan a las vencidas, con su fecha', async () => {
    const { store, los } = tablas();
    await store.guardarCandidatas('Q615', CANDIDATAS, AHORA);
    expect(los('upsert')).toEqual([
      ['upsert', { wikidata_id: 'Q615', candidatas: CANDIDATAS, created_at: AHORA.toISOString() }, { onConflict: 'wikidata_id' }],
    ]);
  });
});
