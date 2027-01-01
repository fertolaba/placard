import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { rutaDeLaCopia } from '../../domain/services/CopiaParaBuscar';

type Manejador = (request: Request) => Promise<Response>;
type Falla = { message: string } | null;

/** Ejecuta supabase/functions/delete-account como lo haría Supabase, con un Deno, unas cuentas y unos buckets de mentira. */
function montar(buckets: Record<string, string[]>, fallas: { list?: Record<string, Falla>; remove?: Record<string, Falla> } = {}) {
  const archivos = new Map(Object.entries(buckets).map(([bucket, rutas]) => [bucket, new Set(rutas)]));
  const pasos: string[] = [];
  const storage = {
    from: (bucket: string) => ({
      async list(carpeta: string, { limit }: { limit: number }) {
        const error = fallas.list?.[bucket] ?? (archivos.has(bucket) ? null : { message: 'Bucket not found' });
        if (error) return { data: null, error };
        const suyos = [...archivos.get(bucket)!].filter((ruta) => ruta.startsWith(`${carpeta}/`)).slice(0, limit);
        return { data: suyos.map((ruta) => ({ name: ruta.slice(carpeta.length + 1) })), error: null };
      },
      async remove(rutas: string[]) {
        const error = fallas.remove?.[bucket] ?? null;
        if (error) return { data: null, error };
        pasos.push(`${bucket}: ${rutas.length}`);
        rutas.forEach((ruta) => archivos.get(bucket)!.delete(ruta));
        return { data: [], error: null };
      },
    }),
  };
  const auth = {
    getUser: async (token: string) => (token === 'de-ana' ? { data: { user: { id: 'ana' } }, error: null } : { data: { user: null }, error: { message: 'vencido' } }),
    admin: { deleteUser: async (id: string) => (pasos.push(`cuenta ${id}`), { error: null }) },
  };

  const codigo = readFileSync(join(__dirname, '../../../supabase/functions/delete-account/index.ts'), 'utf8');
  const { outputText } = ts.transpileModule(codigo, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } });
  let manejador: Manejador | null = null;
  const Deno = { env: { get: () => 'secreto' }, serve: (fn: Manejador) => (manejador = fn) };
  new Function('Deno', 'createClient', outputText.replace(/^import .* from 'npm:.*';$/m, ''))(Deno, () => ({ storage, auth }));

  const borrar = async (token = 'de-ana') => {
    const respuesta = await manejador!(new Request('https://ejemplo.org', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }));
    return { status: respuesta.status, body: await respuesta.json() };
  };
  const quedan = () => Object.fromEntries([...archivos].map(([bucket, rutas]) => [bucket, [...rutas]]));
  return { borrar, pasos, quedan };
}

const DE_ANA = ['ana/1.jpg', 'ana/2.jpg'];

describe('borrar la cuenta', () => {
  it('borra sus fotos de los dos buckets antes que la cuenta, y no toca las de otra', async () => {
    const { borrar, pasos, quedan } = montar({ 'garment-photos': [...DE_ANA, 'beto/1.jpg'], 'referente-fotos': ['ana/3.jpg', 'beto/2.jpg'] });
    expect(await borrar()).toEqual({ status: 200, body: { deleted: true } });
    expect(pasos).toEqual(['garment-photos: 2', 'referente-fotos: 1', 'cuenta ana']);
    expect(quedan()).toEqual({ 'garment-photos': ['beto/1.jpg'], 'referente-fotos': ['beto/2.jpg'] });
  });

  it('también borra la copia para buscar un calzado, si quedó una suelta', async () => {
    const { borrar, quedan } = montar({ 'garment-photos': [...DE_ANA, rutaDeLaCopia('ana', 'zapa')], 'referente-fotos': [] });
    expect((await borrar()).status).toBe(200);
    expect(quedan()['garment-photos']).toEqual([]);
  });

  it('con más fotos de las que entran en una página, las borra todas', async () => {
    const { borrar, quedan, pasos } = montar({ 'garment-photos': [], 'referente-fotos': Array.from({ length: 250 }, (_, i) => `ana/${i}.jpg`) });
    expect((await borrar()).status).toBe(200);
    expect(quedan()['referente-fotos']).toEqual([]);
    expect(pasos).toEqual(['referente-fotos: 100', 'referente-fotos: 100', 'referente-fotos: 50', 'cuenta ana']);
  });

  it('si el bucket de los referentes todavía no existe, la cuenta se borra igual', async () => {
    const { borrar, pasos } = montar({ 'garment-photos': DE_ANA });
    expect((await borrar()).status).toBe(200);
    expect(pasos).toEqual(['garment-photos: 2', 'cuenta ana']);
  });

  it.each<[string, Parameters<typeof montar>[1], string]>([
    ['listar las de los referentes', { list: { 'referente-fotos': { message: 'Internal error' } } }, 'storage_list_failed'],
    ['borrar las de los referentes', { remove: { 'referente-fotos': { message: 'Internal error' } } }, 'storage_remove_failed'],
    ['listar las de las prendas', { list: { 'garment-photos': { message: 'Bucket not found' } } }, 'storage_list_failed'],
    ['borrar las de las prendas', { remove: { 'garment-photos': { message: 'Internal error' } } }, 'storage_remove_failed'],
  ])('si no se pueden %s, la cuenta no se borra', async (_, fallas, error) => {
    const { borrar, pasos } = montar({ 'garment-photos': DE_ANA, 'referente-fotos': ['ana/3.jpg'] }, fallas);
    expect(await borrar()).toEqual({ status: 500, body: { error } });
    expect(pasos).not.toContain('cuenta ana');
  });

  it('sin una sesión válida no borra nada', async () => {
    const { borrar, pasos } = montar({ 'garment-photos': DE_ANA, 'referente-fotos': [] });
    expect((await borrar('vencido')).status).toBe(401);
    expect(pasos).toEqual([]);
  });
});
