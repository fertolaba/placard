import { readFileSync } from 'node:fs';
// El script es JavaScript común: corre con node, sin compilar.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { buildFunction, OUT_FILE } = require('../../../scripts/build-referentes-function.js') as { buildFunction: () => string; OUT_FILE: string };

const COMO_REGENERARLO = 'supabase/functions/referentes/index.ts quedó viejo. Corré: node scripts/build-referentes-function.js';

type Manejador = (request: Request) => Promise<Response>;

/** Ejecuta el archivo publicado como lo haría Supabase, con un Deno y un cliente de mentira. */
function arrancar(codigo: string, secretos: Record<string, string>): Manejador {
  let manejador: Manejador | null = null;
  const Deno = { env: { get: (nombre: string) => secretos[nombre] }, serve: (fn: Manejador) => (manejador = fn) };
  const createClient = () => ({ auth: { getUser: async () => ({ data: { user: null }, error: { message: 'token vencido' } }) } });
  new Function('Deno', 'createClient', codigo.replace(/^import .* from 'npm:.*';$/m, ''))(Deno, createClient);
  return manejador!;
}

describe('la función que se publica', () => {
  const publicado = readFileSync(OUT_FILE, 'utf8').replace(/\r\n/g, '\n');

  it('está al día con el código de src/server/referentes', () => {
    if (buildFunction() !== publicado) throw new Error(COMO_REGENERARLO);
  }, 30_000);

  it('es un solo archivo: solo importa el cliente de Supabase', () => {
    expect(publicado.match(/^import .*$/gm)).toEqual(["import { createClient } from 'npm:@supabase/supabase-js@2';"]);
    expect(publicado).not.toMatch(/^export /m);
  });

  it('las claves de Gemini y del buscador de fotos salen de secretos, nunca de una variable pública de la app', () => {
    expect(publicado).toContain("Deno.env.get('GEMINI_API_KEY')");
    expect(publicado).toContain("Deno.env.get('SERPAPI_KEY')");
    expect(publicado).not.toContain('EXPO_PUBLIC');
  });

  it('al arrancar avisa si falta la clave del buscador de fotos, y nunca la escribe', () => {
    const avisos = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    arrancar(publicado, {});
    expect(JSON.stringify(avisos.mock.calls)).toContain('SERPAPI_KEY');
    avisos.mockClear();
    arrancar(publicado, { SERPAPI_KEY: 'clave-de-fotos' });
    expect(JSON.stringify(avisos.mock.calls)).not.toMatch(/SERPAPI_KEY|clave-de-fotos/);
    avisos.mockRestore();
  });

  it.each<Record<string, string>>([{}, { GEMINI_API_KEY: 'clave-de-prueba', SERPAPI_KEY: 'otra-de-prueba' }])('arranca y sin una cuenta contesta 401 (secretos: %j)', async (secretos) => {
    const manejar = arrancar(publicado, secretos);
    const pedido = (method: string, headers: Record<string, string> = {}) =>
      ({ method, headers: new Headers(headers), json: async () => ({ accion: 'ficha', id: 'Q615' }) }) as unknown as Request;
    expect((await manejar(pedido('OPTIONS'))).status).toBe(200);
    expect((await manejar(pedido('GET'))).status).toBe(405);
    const respuesta = await manejar(pedido('POST', { Authorization: 'Bearer vencido' }));
    expect(respuesta.status).toBe(401);
    expect(respuesta.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(await respuesta.json()).toEqual({ error: 'no_autorizado' });
  });
});
