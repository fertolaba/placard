import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import { ModeloError } from '../../domain/repositories/ModeloDeCalzadoRepository';
import { SupabaseModeloDeCalzadoRepository } from './SupabaseModeloDeCalzadoRepository';

const ZAPA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const RODEO = { resultado: 'segura', nombre: 'Nike SB Dunk Low Rodeo', respuesta: null };
const MIGRACION = '20261231010000_calzado_modelos.sql';

interface Caso {
  data?: unknown; // lo que contesta la tabla
  error?: { code: string; message: string } | null;
  funcion?: { data: unknown; error: unknown };
  cuenta?: string | null;
}
const httpError = (status: number, body: unknown) => new FunctionsHttpError({ status, json: async () => body });
const SIN_RED = new FunctionsFetchError(new TypeError('Network request failed'));

function montar({ data = null, error = null, funcion = { data: { modelo: RODEO }, error: null }, cuenta = 'ana' }: Caso = {}) {
  const pasos: unknown[][] = [];
  const consulta: Record<string, unknown> = { then: (resolver: (valor: unknown) => unknown) => Promise.resolve({ data, error }).then(resolver) };
  for (const paso of ['select', 'update', 'eq', 'maybeSingle']) consulta[paso] = (...datos: unknown[]) => (pasos.push([paso, ...datos]), consulta);
  const invoke = jest.fn(async (_nombre: string, _opciones: unknown) => funcion);
  const client = { from: (tabla: string) => (pasos.push(['from', tabla]), consulta), functions: { invoke } };
  const repository = new SupabaseModeloDeCalzadoRepository(client as unknown as SupabaseClient, async () => {
    if (!cuenta) throw new Error('No hay una sesión iniciada.');
    return cuenta;
  });
  return { repository, pasos, invoke };
}
const motivoDe = async (tarea: Promise<unknown>) => {
  const error = await tarea.catch((motivo: unknown) => motivo);
  return error instanceof ModeloError ? error.motivo : 'no falló con ModeloError';
};

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('lo que ya se encontró', () => {
  it('se lee de la tabla por prenda y cuenta, sin llamar a la función', async () => {
    const { repository, pasos, invoke } = montar({ data: RODEO });
    await expect(repository.get(ZAPA)).resolves.toEqual(RODEO);
    expect(pasos).toEqual([
      ['from', 'calzado_modelos'],
      ['select', 'resultado, nombre, respuesta'],
      ['eq', 'garment_id', ZAPA],
      ['eq', 'user_id', 'ana'],
      ['maybeSingle'],
    ]);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('sin fila todavía no se buscó; un id que no es de esta tabla no se pregunta', async () => {
    const { repository, pasos } = montar();
    await expect(repository.get(ZAPA)).resolves.toBeNull();
    pasos.length = 0;
    await expect(repository.get('1')).resolves.toBeNull();
    expect(pasos).toEqual([]);
  });

  it.each(['PGRST205', '42P01', '42501'])('sin la tabla (%s) no está disponible, y avisa una sola vez qué correr', async (code) => {
    const { repository } = montar({ error: { code, message: 'x' } });
    expect(await motivoDe(repository.get(ZAPA))).toBe('no-disponible');
    expect(await motivoDe(repository.responder(ZAPA, 'no'))).toBe('no-disponible');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain(MIGRACION);
  });

  it('cualquier otra falla, o una fila que no se entiende, es un error', async () => {
    expect(await motivoDe(montar({ error: { code: '', message: 'Network request failed' } }).repository.get(ZAPA))).toBe('error');
    expect(await motivoDe(montar({ data: { ...RODEO, nombre: null } }).repository.get(ZAPA))).toBe('error');
    expect(await motivoDe(montar({ cuenta: null }).repository.get(ZAPA))).toBe('error');
    expect(warn).not.toHaveBeenCalled();
  });
});

it('contestar manda solo la respuesta, a la prenda de la cuenta', async () => {
  const { repository, pasos } = montar();
  await repository.responder(ZAPA, 'puesto');
  expect(pasos).toEqual([
    ['from', 'calzado_modelos'],
    ['update', { respuesta: 'puesto' }],
    ['eq', 'garment_id', ZAPA],
    ['eq', 'user_id', 'ana'],
  ]);
});

describe('buscar', () => {
  it('manda solo el id y corta a los 20 segundos', async () => {
    const { repository, invoke } = montar();
    await expect(repository.buscar(ZAPA)).resolves.toEqual(RODEO);
    expect(invoke.mock.calls).toEqual([['reconocer-calzado', { body: { id: ZAPA }, timeout: 20_000 }]]);
  });

  it.each([
    ['ya hizo las de hoy', httpError(429, { error: 'limite_diario' }), 'limite'],
    ['quedan pocas para todos', httpError(429, { error: 'sin_cupo' }), 'limite'],
    ['la está buscando otro pedido', httpError(409, { error: 'en_curso' }), 'error'],
    ['la prenda no es de la cuenta', httpError(422, { error: 'no_encontrada' }), 'error'],
    ['falló', httpError(500, { error: 'error' }), 'error'],
    ['contesta algo raro', httpError(502, '<html>'), 'error'],
    ['no hay internet o tardó demasiado', SIN_RED, 'error'],
  ])('si %s, el motivo es "%s"', async (_caso, error, motivo) => {
    const { repository } = montar({ funcion: { data: null, error } });
    expect(await motivoDe(repository.buscar(ZAPA))).toBe(motivo);
    expect(warn).not.toHaveBeenCalled();
  });

  it.each([
    ['no está publicada', httpError(404, { code: 'NOT_FOUND' }), 'reconocer-calzado'],
    ['le falta el SQL o la clave', httpError(503, { error: 'no_disponible' }), MIGRACION],
  ])('si la función %s, no está disponible y avisa una sola vez', async (_caso, error, texto) => {
    const { repository } = montar({ funcion: { data: null, error } });
    for (let vez = 0; vez < 2; vez++) expect(await motivoDe(repository.buscar(ZAPA))).toBe('no-disponible');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain(texto);
  });

  it.each([null, {}, { modelo: { ...RODEO, resultado: 'otra' } }])('una respuesta que no se entiende (%j) es un error', async (data) => {
    expect(await motivoDe(montar({ funcion: { data, error: null } }).repository.buscar(ZAPA))).toBe('error');
  });

  it('sin una sesión no se llama a la función', async () => {
    const { repository, invoke } = montar({ cuenta: null });
    expect(await motivoDe(repository.buscar(ZAPA))).toBe('error');
    expect(invoke).not.toHaveBeenCalled();
  });
});
