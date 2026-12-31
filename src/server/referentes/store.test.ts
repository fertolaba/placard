import type { SupabaseClient } from '@supabase/supabase-js';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { LookReferente } from '../../domain/entities/Referente';
import { COLUMNAS_DE_FICHA } from './columnas';
import type { EstiloDeFila, FilaReferente, FilaVersion } from './contract';
import { conOtroIntento, SIN_INTENTOS, type ControlDeBusquedas } from './esperas';
import { createReferentesStore, faltaLaMigracion, SIN_CANDIDATAS, SIN_FOTOS } from './store';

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

/** Anota cada paso de la consulta ("update", "is"…) y contesta siempre lo mismo o, si vienen varias, una por consulta. */
function tablas(respuesta: { data?: unknown; error?: { code: string; message: string } | null } = {}, ...siguientes: (typeof respuesta)[]) {
  const pasos: unknown[][] = [];
  const respuestas = [respuesta, ...siguientes];
  const consulta: Record<string, unknown> = {
    then: (resolve: (valor: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...(respuestas.length > 1 ? respuestas.shift() : respuestas[0]) }).then(resolve),
  };
  for (const paso of ['select', 'update', 'upsert', 'eq', 'is', 'or', 'not', 'filter', 'lt', 'lte', 'gte', 'order', 'limit', 'maybeSingle']) {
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
    await expect(store.reservarLooks('Q615', { looks: null, proximoIntento: null }, HASTA)).resolves.toBe(true);
    expect(pasos).toEqual([
      ['from', 'referentes_catalogo'],
      ['update', { looks_web_proximo_intento: '2026-12-28T15:02:00.000Z' }],
      ['eq', 'wikidata_id', 'Q615'],
      // Unos looks sin fecha están completos: no se tocan.
      ['is', 'looks_web_proximo_intento', null],
      ['is', 'looks_web', null],
      ['select', 'wikidata_id'],
    ]);
    await expect(tablas({ data: [] }).store.reservarLooks('Q615', { looks: null, proximoIntento: null }, HASTA)).resolves.toBe(false);
  });

  it('si ya había una fecha, la reserva vale solo si sigue siendo la misma que se leyó', async () => {
    const { store, los } = tablas({ data: [{ wikidata_id: 'Q615' }] });
    await expect(store.reservarLooks('Q615', { looks: [LOOK], proximoIntento: AHORA }, HASTA)).resolves.toBe(true);
    expect(los('is', 'gte', 'lt')).toEqual([
      ['gte', 'looks_web_proximo_intento', '2026-12-28T15:00:00.000Z'],
      ['lt', 'looks_web_proximo_intento', '2026-12-28T15:00:00.001Z'], // en la tabla puede tener microsegundos
    ]);
  });

  it('ningún update usa "or": antes de PostgREST 14.4 fallan los que devuelven la fila', async () => {
    const { store, los } = tablas();
    for (const proximoIntento of [null, AHORA]) await store.reservarLooks('Q615', { looks: null, proximoIntento }, HASTA);
    await store.guardarLooks('Q615', { looks: [LOOK], proximoIntento: null }, null);
    await store.postergarLooks('Q615', HASTA);
    await store.reservarRenovacion('Q615', AHORA, AHORA, HASTA);
    await store.reservarMasFotos('Q615', AHORA, HASTA);
    expect(los('or')).toEqual([]);
  });

  it('distingue una persona sin ficha de una ficha sin looks, y separa la ficha de las otras columnas', async () => {
    await expect(tablas().store.getLooks('Q615')).resolves.toBeNull();
    const leer = (looks_web: unknown, looks_web_proximo_intento: string | null) =>
      tablas({ data: { ...FILA, looks_web, looks_web_proximo_intento } }).store.getLooks('Q615');
    await expect(leer(null, null)).resolves.toEqual({ ficha: FILA, looks: null, proximoIntento: null });
    await expect(leer(null, '2026-12-28T15:02:00+00:00')).resolves.toEqual({ ficha: FILA, looks: null, proximoIntento: HASTA });
    await expect(leer([], null)).resolves.toEqual({ ficha: FILA, looks: [], proximoIntento: null });
  });

  const SIN_COMPLETAR = ['not', 'looks_web_proximo_intento', 'is', null];

  it('los guarda con el estilo en un solo update, que nunca pisa unos completos, y devuelve la fila', async () => {
    const { store, pasos } = tablas({ data: [FILA] });
    const estado = { looks: [LOOK], proximoIntento: null };
    await expect(store.guardarLooks('Q615', estado, { estilo: 'Vanguardia' } as EstiloDeFila)).resolves.toBe(FILA);
    expect(pasos).toEqual([
      ['from', 'referentes_catalogo'],
      ['update', { estilo: 'Vanguardia', looks_web: [LOOK], looks_web_proximo_intento: null }],
      ['eq', 'wikidata_id', 'Q615'],
      SIN_COMPLETAR,
      ['select', COLUMNAS_DE_FICHA],
    ]);
    await expect(tablas({ data: [] }).store.guardarLooks('Q615', estado, null)).resolves.toBeNull(); // otra persona llegó antes
  });

  it('sin estilo nuevo solo escribe las dos columnas de los looks', async () => {
    const { store, los } = tablas();
    await store.guardarLooks('Q615', { looks: [], proximoIntento: null }, null);
    await store.guardarLooks('Q615', { looks: [LOOK], proximoIntento: HASTA }, null); // incompletos: se ven y falta una parte
    await store.postergarLooks('Q615', HASTA);
    expect(los('update')).toEqual([
      ['update', { looks_web: [], looks_web_proximo_intento: null }],
      ['update', { looks_web: [LOOK], looks_web_proximo_intento: HASTA.toISOString() }],
      ['update', { looks_web_proximo_intento: HASTA.toISOString() }],
    ]);
    expect(los('not')).toEqual([SIN_COMPLETAR, SIN_COMPLETAR, SIN_COMPLETAR]);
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
    expect(await guardarCon([LOOK], HASTA)).toEqual({ ...FILA, looks_web: [LOOK], looks_web_proximo_intento: HASTA.toISOString() });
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
  const FALTA_LA_2: ControlDeBusquedas = { faltan: ['pinterest_2'], siguiente: 'Y2JV', respaldoUsado: true, dia: '2026-12-28', intentos: 2, proximo: HASTA };
  /** Como queda en la tabla. */
  const CON_CONTROL = [...CANDIDATAS, { control: { ...FALTA_LA_2, proximo: HASTA.toISOString() } }];
  const DE_HOY = { created_at: '2026-12-28T15:00:00+00:00' };

  it('se leen con su fecha y el control aparte, sin nombrar columnas de la migración nueva', async () => {
    const { store, pasos } = tablas({ data: { ...DE_HOY, candidatas: CON_CONTROL } });
    await expect(store.getCandidatas('Q615')).resolves.toEqual({ candidatas: CANDIDATAS, fecha: AHORA, control: FALTA_LA_2 });
    expect(pasos).toEqual([
      ['from', 'referente_busquedas_fotos'],
      ['select', '*'],
      ['eq', 'wikidata_id', 'Q615'],
      ['maybeSingle'],
    ]);
    await expect(tablas().store.getCandidatas('Q615')).resolves.toBe(SIN_CANDIDATAS);
  });

  it('una fila de antes, sin control, no tiene intentos; si le faltó una búsqueda no se sabe cuál: se empieza de nuevo', async () => {
    const leer = async (cambios: object) => (await tablas({ data: { ...DE_HOY, candidatas: CANDIDATAS, ...cambios } }).store.getCandidatas('Q615')).control;
    for (const completa of [{}, { incompletas_at: null }, { incompletas_at: '2026-12-20T15:00:00+00:00' }]) {
      expect(await leer(completa)).toEqual(SIN_INTENTOS);
    }
    const aMedias = { incompletas_at: DE_HOY.created_at };
    expect(await leer(aMedias)).toEqual({ ...SIN_INTENTOS, faltan: ['pinterest'] });
    expect(await leer({ ...aMedias, candidatas: CON_CONTROL })).toEqual(FALTA_LA_2); // con control, manda el control
  });

  it.each([
    [['web'], ['pinterest']],
    [['pinterest'], ['pinterest']],
    [['web', 'pinterest', 'instagram'], ['pinterest']],
    [['instagram', 'pinterest'], ['pinterest']],
    [['pinterest_2', 'google'], ['pinterest_2', 'google']],
    [['google'], ['google']],
    [[], []],
  ])('a una fila que le faltaban %j ahora le faltan %j: las búsquedas de antes ya no existen', async (guardado, faltan) => {
    const control = { faltan: guardado, dia: '2026-12-27', intentos: 3, proximo: null };
    const { store } = tablas({ data: { ...DE_HOY, candidatas: [...CANDIDATAS, { control }] } });
    await expect(store.getCandidatas('Q615')).resolves.toEqual({ candidatas: CANDIDATAS, fecha: AHORA, control: { ...control, faltan } });
  });

  it('se guardan con su fecha y el control al final: es un elemento más de la lista', async () => {
    const { store, los } = tablas();
    await store.guardarCandidatas('Q615', { candidatas: CANDIDATAS, fecha: AHORA, control: FALTA_LA_2 });
    expect(los('upsert')).toEqual([
      ['upsert', { wikidata_id: 'Q615', candidatas: CON_CONTROL, created_at: AHORA.toISOString() }, { onConflict: 'wikidata_id' }],
    ]);
  });

  it('un intento se anota sin tocar las fotos ni la fecha, y solo si nadie anotó otro desde que se leyó', async () => {
    const { store, pasos } = tablas({ data: [{ wikidata_id: 'Q615' }] });
    const otro = conOtroIntento(FALTA_LA_2, HASTA);
    await expect(store.anotarIntento('Q615', { candidatas: CANDIDATAS, fecha: AHORA, control: FALTA_LA_2 }, otro)).resolves.toBe(true);
    expect(pasos).toEqual([
      ['from', 'referente_busquedas_fotos'],
      ['update', { candidatas: [...CANDIDATAS, { control: { ...otro, proximo: otro.proximo!.toISOString() } }] }],
      ['eq', 'wikidata_id', 'Q615'],
      ['filter', 'candidatas', 'cs', '[{"control":{"dia":"2026-12-28","intentos":2}}]'],
      ['select', 'wikidata_id'],
    ]);
    const llegoTarde = tablas({ data: [] }).store.anotarIntento('Q615', { candidatas: CANDIDATAS, fecha: AHORA, control: FALTA_LA_2 }, otro);
    await expect(llegoTarde).resolves.toBe(false);
  });

  it('el primer intento crea la fila si no estaba, vencida, y solo vale si no hay ningún control', async () => {
    const { store, pasos } = tablas({ data: [{ wikidata_id: 'Q615' }] });
    await expect(store.anotarIntento('Q615', SIN_CANDIDATAS, conOtroIntento(SIN_INTENTOS, AHORA))).resolves.toBe(true);
    expect(pasos.slice(0, 2)).toEqual([
      ['from', 'referente_busquedas_fotos'],
      ['upsert', { wikidata_id: 'Q615', candidatas: [], created_at: '1970-01-01T00:00:00.000Z' }, { onConflict: 'wikidata_id', ignoreDuplicates: true }],
    ]);
    expect(pasos).toContainEqual(['not', 'candidatas', 'cs', '[{"control":{}}]']);
  });
});

describe('las fotos para elegir', () => {
  const CANDIDATAS = [{ ...LOOK, titulo: 'Messi en París' }];
  const LIBRE = ['is', 'reservada_hasta', null];
  const VENCIDA = ['lte', 'reservada_hasta', '2026-12-28T15:00:00.000Z'];
  const VENCIDAS = new Date('2026-12-03T15:00:00Z');

  it('se leen todas, vencidas o no, con sus fechas', async () => {
    const fila = { candidatas: CANDIDATAS, created_at: '2026-12-28T15:00:00+00:00', candidatas_extra: null, extra_created_at: null, reservada_hasta: null };
    await expect(tablas({ data: fila }).store.getFotosGuardadas('Q615')).resolves.toEqual({
      candidatas: CANDIDATAS,
      fecha: AHORA,
      control: SIN_INTENTOS,
      extra: null,
      fechaExtra: null,
      reservadaHasta: null,
    });
    const conExtra = { ...fila, candidatas_extra: [], extra_created_at: '2026-12-28T15:02:00+00:00', reservada_hasta: '2026-12-28T15:02:00+00:00' };
    await expect(tablas({ data: conExtra }).store.getFotosGuardadas('Q615')).resolves.toMatchObject({ extra: [], fechaExtra: HASTA, reservadaHasta: HASTA });
    const conControl = { ...fila, candidatas: [...CANDIDATAS, { control: { ...SIN_INTENTOS, faltan: ['google'] } }] };
    await expect(tablas({ data: conControl }).store.getFotosGuardadas('Q615')).resolves.toMatchObject({ candidatas: CANDIDATAS, control: { faltan: ['google'] } });
    await expect(tablas().store.getFotosGuardadas('Q615')).resolves.toBe(SIN_FOTOS);
  });

  it('renovarlas se reserva en un solo update, que no toca las vigentes; si no hay fila, primero la crea vencida', async () => {
    const { store, pasos } = tablas({ data: [{ wikidata_id: 'Q615' }] });
    await expect(store.reservarRenovacion('Q615', VENCIDAS, AHORA, HASTA)).resolves.toBe(true);
    expect(pasos).toEqual([
      ['from', 'referente_busquedas_fotos'],
      ['upsert', { wikidata_id: 'Q615', candidatas: [], created_at: '1970-01-01T00:00:00.000Z' }, { onConflict: 'wikidata_id', ignoreDuplicates: true }],
      ['from', 'referente_busquedas_fotos'],
      ['update', { reservada_hasta: HASTA.toISOString() }],
      ['eq', 'wikidata_id', 'Q615'],
      ['lt', 'created_at', VENCIDAS.toISOString()],
      LIBRE,
      ['select', 'wikidata_id'],
    ]);
    await expect(tablas({ data: [] }).store.reservarRenovacion('Q615', VENCIDAS, AHORA, HASTA)).resolves.toBe(false);
  });

  it('las de "Buscar más" usan el mismo candado, y solo si todavía no se pidieron', async () => {
    const { store, pasos } = tablas({ data: [{ wikidata_id: 'Q615' }] });
    await expect(store.reservarMasFotos('Q615', AHORA, HASTA)).resolves.toBe(true);
    expect(pasos).toEqual([
      ['from', 'referente_busquedas_fotos'],
      ['update', { reservada_hasta: HASTA.toISOString() }],
      ['eq', 'wikidata_id', 'Q615'],
      ['is', 'candidatas_extra', null],
      LIBRE,
      ['select', 'wikidata_id'],
    ]);
    await expect(tablas({ data: [] }).store.reservarMasFotos('Q615', AHORA, HASTA)).resolves.toBe(false);
  });

  it('una reserva que quedó colgada se puede tomar cuando vence, con las mismas condiciones', async () => {
    const { store, los } = tablas({ data: [] }, { data: [{ wikidata_id: 'Q615' }] });
    await expect(store.reservarMasFotos('Q615', AHORA, HASTA)).resolves.toBe(true);
    expect(los('is', 'lte')).toEqual([['is', 'candidatas_extra', null], LIBRE, ['is', 'candidatas_extra', null], VENCIDA]);
  });

  it('guardar las de más deja las otras y su fecha como estaban, y soltar la reserva no toca ninguna', async () => {
    const { store, los } = tablas();
    const control = { ...SIN_INTENTOS, dia: '2026-12-28', intentos: 1 };
    await store.guardarMasFotos('Q615', { candidatas: CANDIDATAS, fecha: VENCIDAS, control }, [], AHORA);
    await store.soltarBusqueda('Q615');
    expect(los('update')).toEqual([
      ['update', { candidatas: [...CANDIDATAS, { control }], candidatas_extra: [], extra_created_at: AHORA.toISOString() }],
      ['update', { reservada_hasta: null }],
    ]);
  });
});

describe('las versiones personales', () => {
  const VERSION = { wikidata_id: 'Q615', looks: [LOOK, LOOK, LOOK], estilo: 'Vanguardia' } as FilaVersion;

  it('reservar manda la cuenta, la persona y el límite; null es que ya no le quedan', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: 'abc', error: null });
    const store = createReferentesStore(cliente(rpc));
    await expect(store.reservarVersion('ana', 'Q615', 10)).resolves.toBe('abc');
    expect(rpc).toHaveBeenCalledWith('reservar_version_referente', { p_user_id: 'ana', p_wikidata_id: 'Q615', p_limite: 10 });
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(store.reservarVersion('ana', 'Q615', 10)).resolves.toBeNull();
    rpc.mockResolvedValue({ data: { estado: 'ok' }, error: null });
    await expect(store.reservarVersion('ana', 'Q615', 10)).rejects.toMatchObject({ code: 'reserva' });
  });

  it('se guarda una por cuenta y persona, con su fecha: la nueva reemplaza la anterior', async () => {
    const { store, pasos } = tablas();
    await store.guardarVersion('ana', VERSION, AHORA);
    await store.cerrarVersion('abc', 'guardada');
    expect(pasos).toEqual([
      ['from', 'user_referente_versiones'],
      ['upsert', { ...VERSION, user_id: 'ana', updated_at: AHORA.toISOString() }, { onConflict: 'user_id,wikidata_id' }],
      ['from', 'referente_versiones_pedidas'],
      ['update', { estado: 'guardada' }],
      ['eq', 'id', 'abc'],
    ]);
  });

  it('comprobar mira las dos tablas y las columnas nuevas; sin ellas, avisa que falta la migración', async () => {
    const { store, los } = tablas();
    await store.comprobarVersiones();
    expect(los('from').map(([, tabla]) => tabla)).toEqual(['user_referente_versiones', 'referente_versiones_pedidas', 'referente_busquedas_fotos']);
    expect(los('select').at(-1)).toEqual(['select', 'candidatas_extra, extra_created_at, reservada_hasta, incompletas_at']);
    const sinSql = tablas({ error: { code: '42703', message: 'no existe' } });
    expect(await sinSql.store.comprobarVersiones().catch((error: unknown) => faltaLaMigracion(error))).toBe(true);
  });

  it('nada de lo anterior nombra las tablas ni las columnas nuevas', async () => {
    const { store, pasos } = tablas({ data: null });
    await store.comprobar();
    await store.comprobarLooks();
    await store.getFicha('Q615');
    await store.getLooks('Q615');
    await store.reservarLooks('Q615', { looks: null, proximoIntento: AHORA }, HASTA);
    await store.guardarLooks('Q615', { looks: [LOOK], proximoIntento: HASTA }, null);
    await store.postergarLooks('Q615', HASTA);
    await store.getCandidatas('Q615');
    await store.anotarIntento('Q615', SIN_CANDIDATAS, conOtroIntento(SIN_INTENTOS, AHORA));
    await store.guardarCandidatas('Q615', { ...SIN_CANDIDATAS, control: { ...SIN_INTENTOS, faltan: ['google'] } });
    await store.guardar(FILA, { looks: [LOOK], proximoIntento: null }).catch(() => undefined);
    expect(JSON.stringify(pasos)).not.toMatch(/versiones|candidatas_extra|extra_created_at|reservada_hasta|incompletas_at/);
  });
});

describe('las prendas de cada foto', () => {
  const FOTO = '0123456789abcd';
  const PRENDAS = [{ lugar: 'arriba', tipo: 'remera' }] as unknown as PrendaDeFoto[];

  it('reservar manda la cuenta, el referente, la foto y el límite, y entiende cada respuesta', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: { estado: 'ok', reserva: 'abc' }, error: null });
    const store = createReferentesStore(cliente(rpc));
    await expect(store.reservarFoto('ana', 'Q615', FOTO, 20)).resolves.toEqual({ estado: 'ok', id: 'abc' });
    expect(rpc).toHaveBeenCalledWith('reservar_foto_referente', { p_user_id: 'ana', p_wikidata_id: 'Q615', p_foto_id: FOTO, p_limite: 20 });
    for (const estado of ['lista', 'en_curso', 'limite']) {
      rpc.mockResolvedValue({ data: { estado }, error: null });
      await expect(store.reservarFoto('ana', 'Q615', FOTO, 20)).resolves.toEqual({ estado });
    }
    for (const data of [null, { estado: 'ok' }, { estado: 'existe' }]) {
      rpc.mockResolvedValue({ data, error: null });
      await expect(store.reservarFoto('ana', 'Q615', FOTO, 20)).rejects.toMatchObject({ code: 'reserva' });
    }
  });

  it('distingue una foto que nadie miró de una en la que no se distingue la ropa', async () => {
    const { store, pasos } = tablas({ data: { prendas: PRENDAS } });
    await expect(store.getPrendas('Q615', FOTO)).resolves.toEqual(PRENDAS);
    expect(pasos).toEqual([
      ['from', 'referente_fotos_prendas'],
      ['select', 'prendas'],
      ['eq', 'wikidata_id', 'Q615'],
      ['eq', 'foto_id', FOTO],
      ['maybeSingle'],
    ]);
    await expect(tablas({ data: { prendas: [] } }).store.getPrendas('Q615', FOTO)).resolves.toEqual([]);
    await expect(tablas().store.getPrendas('Q615', FOTO)).resolves.toBeNull();
  });

  it('al guardar no pisa la que ya estaba, y cierra la reserva', async () => {
    const { store, pasos } = tablas();
    const fila = { wikidata_id: 'Q615', foto_id: FOTO, prendas: PRENDAS };
    await store.guardarPrendas(fila);
    await store.cerrarFoto('abc', 'guardada');
    expect(pasos).toEqual([
      ['from', 'referente_fotos_prendas'],
      ['upsert', fila, { onConflict: 'wikidata_id,foto_id', ignoreDuplicates: true }],
      ['from', 'referente_fotos_pedidas'],
      ['update', { estado: 'guardada' }],
      ['eq', 'id', 'abc'],
    ]);
  });

  it('las fotos de una versión son las de esa cuenta y ese referente', async () => {
    const { store, los } = tablas({ data: { looks: [LOOK] } });
    await expect(store.getLooksDeVersion('ana', 'Q615')).resolves.toEqual([LOOK]);
    expect(los('from', 'eq')).toEqual([['from', 'user_referente_versiones'], ['eq', 'user_id', 'ana'], ['eq', 'wikidata_id', 'Q615']]);
    await expect(tablas().store.getLooksDeVersion('ana', 'Q615')).resolves.toEqual([]);
  });

  it('comprobar mira las dos tablas; sin ellas, avisa que falta la migración', async () => {
    const { store, los } = tablas();
    await store.comprobarPrendas();
    expect(los('from').map(([, tabla]) => tabla)).toEqual(['referente_fotos_prendas', 'referente_fotos_pedidas']);
    const sinSql = tablas({ error: { code: 'PGRST205', message: 'no existe' } });
    expect(await sinSql.store.comprobarPrendas().catch((error: unknown) => faltaLaMigracion(error))).toBe(true);
  });
});
