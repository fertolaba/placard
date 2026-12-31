import { FunctionsFetchError, FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import { colorNamed } from '../../domain/services/garmentColors';
import { SupabasePrendasDeFotoRepository } from './SupabasePrendasDeFotoRepository';

const FOTO = '0123456789abcd';
const OTRA = 'abcdef01234567';
const LOOK: PrendaDeFoto[] = [
  { lugar: 'arriba', tipo: 'remera', nombre: 'Remera lisa', color: colorNamed('Blanco')!, secundarios: [] },
  { lugar: 'abajo', tipo: 'jean', nombre: 'Jean ancho', color: colorNamed('Celeste')!, secundarios: [], corte: 'baggy' },
];

interface Respuesta {
  data?: unknown;
  error: { code?: string; message?: string } | null;
  status: number;
}
const SIN_RED: Respuesta = { data: null, error: { code: '', message: 'TypeError: Network request failed' }, status: 0 };
const sinTabla = (code: string): Respuesta => ({ data: null, error: { code, message: 'no existe' }, status: 404 });
const conFilas = (data: unknown): Respuesta => ({ data, error: null, status: 200 });
const httpError = (status: number, body: unknown) => new FunctionsHttpError({ status, json: async () => body });

function montar() {
  const control: { tabla: Respuesta; funcion: () => unknown } = { tabla: conFilas([]), funcion: () => ({ prendas: LOOK }) };
  const sesion: { cuenta: string | null } = { cuenta: 'ana' };
  const consultas: unknown[][] = [];
  const invoke = jest.fn(async (_nombre: string, _opciones: { body: unknown; timeout: number }) => {
    try {
      return { data: control.funcion(), error: null };
    } catch (error) {
      return { data: null, error };
    }
  });
  const client = {
    from(tabla: string) {
      const builder: Record<string, unknown> = {
        then: (resolve: (respuesta: Respuesta) => unknown) => Promise.resolve().then(() => resolve(control.tabla)),
      };
      for (const metodo of ['select', 'eq', 'limit', 'abortSignal', 'retry']) {
        builder[metodo] = (...datos: unknown[]) => (consultas.push([tabla, metodo, ...datos]), builder);
      }
      return builder;
    },
    functions: { invoke },
  };
  const repository = new SupabasePrendasDeFotoRepository(client as unknown as SupabaseClient, async () => {
    if (!sesion.cuenta) throw new Error('No hay una sesión iniciada.');
    return sesion.cuenta;
  });
  const fallar = (error: unknown) => {
    control.funcion = () => {
      throw error;
    };
  };
  return { repository, control, sesion, consultas, invoke, fallar };
}

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
});

describe('las ya analizadas', () => {
  it('se leen de la tabla por el id de la foto, sin llamar a la función; una fila dañada no rompe las demás', async () => {
    const { repository, control, consultas, invoke } = montar();
    control.tabla = conFilas([
      { foto_id: FOTO, prendas: LOOK },
      { foto_id: OTRA, prendas: [] },
      { foto_id: 'ffffffffffffff', prendas: 'rota' },
    ]);
    await expect(repository.getAnalizadas('Q1')).resolves.toEqual(new Map([[FOTO, LOOK], [OTRA, []]]));
    expect(consultas).toEqual([
      ['referente_fotos_prendas', 'select', 'foto_id, prendas'],
      ['referente_fotos_prendas', 'eq', 'wikidata_id', 'Q1'],
    ]);
    expect(invoke).not.toHaveBeenCalled();
  });

  it.each(['PGRST205', '42P01', '42501'])('sin la tabla (%s) devuelve null y avisa una sola vez por sesión', async (code) => {
    const { repository, control } = montar();
    control.tabla = sinTabla(code);
    await expect(repository.getAnalizadas('Q1')).resolves.toBeNull();
    await expect(repository.getAnalizadas('Q2')).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('20261230000000_referentes_prendas_de_fotos.sql');
    repository.clear();
    await repository.getAnalizadas('Q1');
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('si la sesión se cerró mientras se leían, la falta de permiso no quiere decir que falte el SQL', async () => {
    const { repository, control, sesion } = montar();
    control.tabla = sinTabla('42501');
    const lectura = repository.getAnalizadas('Q1');
    await Promise.resolve();
    sesion.cuenta = null;
    await expect(lectura).rejects.toMatchObject({ motivo: 'error' });
    expect(warn).not.toHaveBeenCalled();
  });

  it('cualquier otra falla se avisa con ReferentesError', async () => {
    const { repository, control, sesion } = montar();
    control.tabla = SIN_RED;
    await expect(repository.getAnalizadas('Q1')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'sin-conexion' });
    sesion.cuenta = null;
    await expect(repository.getAnalizadas('Q1')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
  });
});

describe('mirar una foto', () => {
  it('manda solo el referente y el id de la foto, y espera hasta 58 segundos', async () => {
    const { repository, invoke } = montar();
    await expect(repository.mirar('Q1', FOTO)).resolves.toEqual(LOOK);
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(invoke).toHaveBeenCalledWith('referentes', { body: { accion: 'prendas', id: 'Q1', foto: FOTO }, timeout: 58_000 });
  });

  it('una lista vacía es una respuesta: en la foto no se distingue la ropa', async () => {
    const { repository, control } = montar();
    control.funcion = () => ({ prendas: [] });
    await expect(repository.mirar('Q1', FOTO)).resolves.toEqual([]);
    control.funcion = () => ({});
    await expect(repository.mirar('Q1', FOTO)).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
  });

  it.each([
    ['la función es anterior', 400, 'pedido_invalido', 'no-disponible'],
    ['falta el SQL o la clave', 503, 'no_disponible', 'no-disponible'],
    ['la cuenta llegó al límite', 429, 'limite_diario', 'limite-diario'],
    ['la foto no es de ese referente', 422, 'foto_desconocida', 'no-encontrado'],
    ['falló la IA', 502, 'error', 'error'],
  ])('si %s: %i %s → %s', async (_, status, codigo, motivo) => {
    const { repository, fallar } = montar();
    fallar(httpError(status, { error: codigo }));
    await expect(repository.mirar('Q1', FOTO)).rejects.toMatchObject({ name: 'ReferentesError', motivo });
  });

  it('si no está publicada: "no disponible"; sin internet: "sin conexión"', async () => {
    const { repository, control, fallar } = montar();
    fallar(httpError(404, { code: 'NOT_FOUND' }));
    await expect(repository.mirar('Q1', FOTO)).rejects.toMatchObject({ motivo: 'no-disponible' });
    fallar(new FunctionsFetchError(new TypeError('Network request failed')));
    control.tabla = SIN_RED;
    await expect(repository.mirar('Q1', FOTO)).rejects.toMatchObject({ motivo: 'sin-conexion' });
  });

  it('un corte de red con el teléfono conectado es una falla común: no quiere decir que falte publicarla', async () => {
    const { repository, fallar } = montar();
    fallar(new FunctionsFetchError(new TypeError('Network request failed')));
    await expect(repository.mirar('Q1', FOTO)).rejects.toMatchObject({ motivo: 'error' });
  });

  it('sin una sesión no se llama a la función', async () => {
    const { repository, sesion, invoke } = montar();
    sesion.cuenta = null;
    await expect(repository.mirar('Q1', FOTO)).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
    expect(invoke).not.toHaveBeenCalled();
  });
});
