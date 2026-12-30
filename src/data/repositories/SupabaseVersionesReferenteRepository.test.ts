import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { FilaVersion, PedidoReferentes } from '../../server/referentes/contract';
import { SupabaseVersionesReferenteRepository } from './SupabaseVersionesReferenteRepository';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';

const look = (n: number) => ({
  url: `https://fotos.ejemplo.com/${n}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/images?q=tbn:${n}`,
  paginaUrl: `https://www.gq.com/${n}`,
  sitio: 'GQ',
});
const fila = (wikidata_id: string, estilo = 'Minimal'): FilaVersion => ({
  wikidata_id,
  looks: [look(3), look(1), look(2)],
  descripcion: 'La que armó con sus fotos',
  estilo,
  estilos: [estilo],
  paleta: ['#26262B'],
  cortes: [],
  prendas: [{ nombre: 'Remera negra', categoria: 'arriba', colorHex: '#26262B' }],
  claves: [],
  formalidad: null,
  formalidad_min: null,
  formalidad_max: null,
  tolerancia_estampas: null,
  confianza: 'media',
});

interface Respuesta {
  data?: unknown;
  error: { code?: string; message?: string } | null;
  status: number;
}
const SIN_RED: Respuesta = { data: null, error: { code: '', message: 'TypeError: Network request failed' }, status: 0 };
const sinTabla = (code: string): Respuesta => ({ data: null, error: { code, message: 'no existe' }, status: 404 });

const httpError = (status: number, body: unknown) => new FunctionsHttpError({ status, json: async () => body });
const lanzar = (error: unknown) => () => {
  throw error;
};

/** Un Supabase de mentira: user_referente_versiones sin RLS, para que se note si una consulta no filtra por la cuenta. */
function montar() {
  const versiones: (FilaVersion & { user_id: string })[] = [];
  const consultas: { tabla: string; accion: string; filtros: Record<string, unknown> }[] = [];
  const pedidos: PedidoReferentes[] = [];
  const control: { tabla: (() => Respuesta) | null; funcion: (pedido: PedidoReferentes) => unknown } = { tabla: null, funcion: () => ({}) };
  const sesion = { cuenta: ANA };

  const client = {
    from(tabla: string) {
      const consulta = { tabla, accion: 'select', filtros: {} as Record<string, unknown> };
      const contestar = (): Respuesta => {
        if (control.tabla) return control.tabla();
        const cumple = (una: object) => Object.entries(consulta.filtros).every(([clave, valor]) => (una as Record<string, unknown>)[clave] === valor);
        if (consulta.accion === 'select') return { data: versiones.filter(cumple), error: null, status: 200 };
        versiones.splice(0, versiones.length, ...versiones.filter((una) => !cumple(una)));
        return { error: null, status: 204 };
      };
      const builder: Record<string, unknown> = {
        delete: () => ((consulta.accion = 'delete'), builder),
        eq: (columna: string, valor: unknown) => ((consulta.filtros[columna] = valor), builder),
        then: (resolve: (respuesta: Respuesta) => unknown, reject: (error: unknown) => unknown) => {
          consultas.push(consulta);
          return Promise.resolve().then(contestar).then(resolve, reject);
        },
      };
      for (const metodo of ['select', 'limit', 'abortSignal', 'retry']) builder[metodo] = () => builder;
      return builder;
    },
    functions: {
      async invoke(_nombre: string, { body }: { body: PedidoReferentes }) {
        pedidos.push(body);
        try {
          return { data: await control.funcion(body), error: null };
        } catch (error) {
          return { data: null, error };
        }
      },
    },
  };
  const repository = new SupabaseVersionesReferenteRepository(client as unknown as SupabaseClient, async () => sesion.cuenta);
  const entrar = (cuenta: string) => {
    repository.clear();
    sesion.cuenta = cuenta;
  };
  const guardar = (user_id: string, version: FilaVersion) => versiones.push({ user_id, ...version });
  return { repository, versiones, consultas, pedidos, control, sesion, entrar, guardar };
}

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
});

describe('las versiones de la cuenta', () => {
  it('la versión de una cuenta no cambia lo que ve otra', async () => {
    const { repository, guardar, entrar, consultas } = montar();
    guardar(ANA, fila('Q1', 'Vanguardia'));
    guardar(ANA, fila('Q2'));
    guardar(BETO, fila('Q1', 'Clásico'));
    const deAna = await repository.getVersiones();
    expect(deAna).toMatchObject([
      { referenteId: 'Q1', estilo: { estilo: 'Vanguardia', resumen: 'La que armó con sus fotos' } },
      { referenteId: 'Q2', estilo: { estilo: 'Minimal' } },
    ]);
    expect(deAna![0].looks).toEqual([look(3), look(1), look(2)]); // en el orden elegido
    entrar(BETO);
    await expect(repository.getVersiones()).resolves.toMatchObject([{ referenteId: 'Q1', estilo: { estilo: 'Clásico' } }]);
    expect(consultas).toMatchObject([
      { tabla: 'user_referente_versiones', filtros: { user_id: ANA } },
      { tabla: 'user_referente_versiones', filtros: { user_id: BETO } },
    ]);
  });

  it('volver a la original borra solo la fila propia de ese referente', async () => {
    const { repository, guardar, versiones } = montar();
    guardar(ANA, fila('Q1'));
    guardar(ANA, fila('Q2'));
    guardar(BETO, fila('Q1'));
    await repository.volverALaOriginal('Q1');
    expect(versiones.map(({ user_id, wikidata_id }) => [user_id, wikidata_id])).toEqual([[ANA, 'Q2'], [BETO, 'Q1']]);
    await expect(repository.volverALaOriginal('Q1')).resolves.toBeUndefined(); // ya no estaba: no pasa nada
    await expect(repository.getVersiones()).resolves.toMatchObject([{ referenteId: 'Q2' }]);
  });

  it('una fila dañada no rompe las demás', async () => {
    const { repository, guardar } = montar();
    guardar(ANA, { ...fila('Q1'), looks: null } as unknown as FilaVersion);
    guardar(ANA, fila('Q2'));
    await expect(repository.getVersiones()).resolves.toMatchObject([{ referenteId: 'Q2' }]);
  });

  it('si la cuenta cambia mientras se leen, no se devuelve ninguna de la anterior', async () => {
    const { repository, guardar, entrar, sesion } = montar();
    guardar(ANA, fila('Q1'));
    const lectura = repository.getVersiones();
    entrar(BETO);
    await expect(lectura).rejects.toMatchObject({ motivo: 'error' }); // vacía diría que la nueva no armó ninguna
    sesion.cuenta = ANA;
    const otra = repository.getVersiones();
    await Promise.resolve();
    sesion.cuenta = BETO; // cambió la sesión y el aviso todavía no llegó
    await expect(otra).rejects.toMatchObject({ motivo: 'error' });
  });

  it('si la pantalla de la cuenta nueva pregunta antes del aviso de que cambió, igual ve las suyas', async () => {
    const { repository, guardar, sesion } = montar();
    guardar(BETO, fila('Q2'));
    sesion.cuenta = BETO;
    const lectura = repository.getVersiones();
    repository.clear();
    await expect(lectura).resolves.toMatchObject([{ referenteId: 'Q2' }]);
  });

  it.each(['PGRST205', '42P01', '42501'])('sin la tabla (%s) devuelve null y avisa una sola vez', async (code) => {
    const { repository, control } = montar();
    control.tabla = () => sinTabla(code);
    await expect(repository.getVersiones()).resolves.toBeNull();
    await expect(repository.getVersiones()).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('20261229000000_referentes_versiones.sql');
    await expect(repository.volverALaOriginal('Q1')).rejects.toMatchObject({ motivo: 'no-disponible' });
  });

  it('cualquier otra falla se avisa con ReferentesError', async () => {
    const { repository, control } = montar();
    control.tabla = () => SIN_RED;
    await expect(repository.getVersiones()).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'sin-conexion' });
    await expect(repository.volverALaOriginal('Q1')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'sin-conexion' });
  });
});

describe('sePuedeElegir', () => {
  it('el sí se recuerda hasta cerrar sesión', async () => {
    const { repository, control, pedidos, entrar } = montar();
    control.funcion = () => ({ puedeElegir: true });
    await expect(repository.sePuedeElegir()).resolves.toBe(true);
    await expect(repository.sePuedeElegir()).resolves.toBe(true);
    expect(pedidos).toEqual([{ accion: 'puede_elegir' }]);
    entrar(BETO);
    await repository.sePuedeElegir();
    expect(pedidos).toHaveLength(2);
  });

  it.each<[string, () => unknown]>([
    ['contesta que no', () => ({ puedeElegir: false })],
    ['contesta algo raro', () => 'hola'],
    ['es la versión anterior', lanzar(httpError(400, { error: 'pedido_invalido' }))],
    ['no está publicada', lanzar(httpError(404, { code: 'NOT_FOUND' }))],
    ['no contesta', lanzar(new FunctionsFetchError(new TypeError('Failed to fetch')))],
  ])('si la función %s es que no, y la próxima vez se vuelve a preguntar', async (_, funcion) => {
    const { repository, control } = montar();
    control.funcion = funcion;
    await expect(repository.sePuedeElegir()).resolves.toBe(false);
    control.funcion = () => ({ puedeElegir: true });
    await expect(repository.sePuedeElegir()).resolves.toBe(true);
  });

  it('un sí que llega después de cerrar la sesión no se recuerda', async () => {
    const { repository, control, pedidos, entrar } = montar();
    control.funcion = () => ({ puedeElegir: true });
    const lectura = repository.sePuedeElegir();
    entrar(BETO);
    await lectura;
    await repository.sePuedeElegir();
    expect(pedidos).toHaveLength(2);
  });
});

describe('elegir y armar', () => {
  const FOTOS = [
    { id: 'a1', ...look(1) },
    { id: 'b2', ...look(2) },
  ];

  it('las candidatas y "buscar más" llegan como las manda la función', async () => {
    const { repository, control, pedidos } = montar();
    control.funcion = () => ({ candidatas: FOTOS, puedeBuscarMas: true });
    await expect(repository.getCandidatas('Q1')).resolves.toEqual({ fotos: FOTOS, puedeBuscarMas: true });
    control.funcion = () => ({ candidatas: [...FOTOS, { id: 'sin foto' }] });
    await expect(repository.buscarMas('Q1')).resolves.toEqual({ fotos: FOTOS, puedeBuscarMas: false });
    expect(pedidos).toEqual([
      { accion: 'candidatas', id: 'Q1' },
      { accion: 'mas_candidatas', id: 'Q1' },
    ]);
    control.funcion = () => ({});
    await expect(repository.getCandidatas('Q1')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
  });

  it('de las elegidas se manda solo el id, en su orden, y vuelve la versión', async () => {
    const { repository, control, pedidos } = montar();
    control.funcion = () => ({ version: fila('Q1', 'Vanguardia') });
    await expect(repository.armar('Q1', ['c3', 'a1', 'b2'])).resolves.toMatchObject({ referenteId: 'Q1', estilo: { estilo: 'Vanguardia' } });
    expect(pedidos).toEqual([{ accion: 'version', id: 'Q1', fotos: ['c3', 'a1', 'b2'] }]);
    control.funcion = () => ({ version: { wikidata_id: 'Q1' } });
    await expect(repository.armar('Q1', ['c3', 'a1', 'b2'])).rejects.toMatchObject({ motivo: 'error' });
  });

  it('si la cuenta cambió mientras se armaba, la nueva no la ve', async () => {
    const { repository, control, entrar } = montar();
    let terminar: () => void = () => undefined;
    control.funcion = () => new Promise((resolve) => (terminar = () => resolve({ version: fila('Q1') })));
    const pedido = repository.armar('Q1', ['a1', 'b2', 'c3']);
    await new Promise((resolve) => setImmediate(resolve));
    entrar(BETO);
    terminar();
    await expect(pedido).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
  });

  it.each([
    [429, 'limite_diario', 'limite-diario'],
    [422, 'foto_desconocida', 'no-encontrado'],
    [503, 'no_disponible', 'no-disponible'],
    [502, 'error', 'error'],
  ])('%i %s → %s', async (status, codigo, motivo) => {
    const { repository, control } = montar();
    control.funcion = lanzar(httpError(status, { error: codigo }));
    await expect(repository.armar('Q1', ['a1', 'b2', 'c3'])).rejects.toMatchObject({ name: 'ReferentesError', motivo });
  });

  it('sin internet: "sin conexión"', async () => {
    const { repository, control } = montar();
    control.funcion = lanzar(new FunctionsFetchError(new TypeError('Network request failed')));
    control.tabla = () => SIN_RED;
    await expect(repository.getCandidatas('Q1')).rejects.toMatchObject({ motivo: 'sin-conexion' });
  });
});
