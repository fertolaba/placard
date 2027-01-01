import { readFileSync } from 'node:fs';
// El script es JavaScript común: corre con node, sin compilar.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildFunction, OUT_FILE } = require('../../../scripts/build-calzado-function.js') as { buildFunction: () => string; OUT_FILE: string };

const COMO_REGENERARLA = 'supabase/functions/reconocer-calzado/index.ts quedó vieja. Corré: node scripts/build-calzado-function.js';
const PRENDA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

type Manejador = (request: Request) => Promise<Response>;

/** Ejecuta el archivo publicado como lo haría Supabase, con un Deno y un cliente de mentira. */
function arrancar(codigo: string, secretos: Record<string, string>): Manejador {
  let manejador: Manejador | null = null;
  const Deno = { env: { get: (nombre: string) => secretos[nombre] }, serve: (fn: Manejador) => (manejador = fn) };
  const deLaTabla = (tabla: string) => {
    const consulta: Record<string, unknown> = {
      maybeSingle: async () => ({ data: tabla === 'garments' ? { category: 'calzado', photo_path: 'ana/1.jpg' } : null, error: null }),
    };
    consulta.select = consulta.eq = () => consulta;
    return consulta;
  };
  const getUser = async (token: string) =>
    token === 'de-ana' ? { data: { user: { id: 'ana' } }, error: null } : { data: { user: null }, error: { message: 'token vencido' } };
  const createClient = () => ({ auth: { getUser }, from: deLaTabla, storage: { from: () => ({ remove: async () => ({ error: null }) }) } });
  new Function('Deno', 'createClient', codigo.replace(/^import .* from 'npm:.*';$/m, ''))(Deno, createClient);
  return manejador!;
}

const pedido = (method: string, token = 'vencido') =>
  ({ method, headers: new Headers({ Authorization: `Bearer ${token}` }), json: async () => ({ id: PRENDA }) }) as unknown as Request;

describe('la función que se publica', () => {
  const publicada = readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n');
  let avisos: jest.SpyInstance;
  beforeEach(() => {
    avisos = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => avisos.mockRestore());

  it('está al día con el código de src/server/calzado', () => {
    if (buildFunction() !== publicada) throw new Error(COMO_REGENERARLA);
  }, 30_000);

  it('es un solo archivo: solo importa el cliente de Supabase', () => {
    expect(publicada.match(/^import .*$/gm)).toEqual(["import { createClient } from 'npm:@supabase/supabase-js@2';"]);
    expect(publicada).not.toMatch(/^export /m);
  });

  it('la clave de SerpApi sale de un secreto, nunca de una variable pública de la app', () => {
    expect(publicada).toContain("Deno.env.get('SERPAPI_KEY')");
    expect(publicada).not.toContain('EXPO_PUBLIC');
    arrancar(publicada, { SERPAPI_KEY: 'clave-de-prueba' });
    expect(avisos).not.toHaveBeenCalled();
  });

  it('sin la clave avisa al arrancar, no se cae y contesta que no está disponible', async () => {
    const manejar = arrancar(publicada, {});
    expect(JSON.stringify(avisos.mock.calls)).toContain('SERPAPI_KEY');
    const respuesta = await manejar(pedido('POST', 'de-ana'));
    expect(respuesta.status).toBe(503);
    expect(await respuesta.json()).toEqual({ error: 'no_disponible' });
  });

  it('sin una cuenta contesta 401', async () => {
    const manejar = arrancar(publicada, { SERPAPI_KEY: 'clave-de-prueba' });
    expect((await manejar(pedido('OPTIONS'))).status).toBe(200);
    expect((await manejar(pedido('GET'))).status).toBe(405);
    const respuesta = await manejar(pedido('POST'));
    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await respuesta.json()).toEqual({ error: 'no_autorizado' });
  });
});
