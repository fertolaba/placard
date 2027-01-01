import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_NOMBRE_DE_MODELO, RESPUESTAS_AL_MODELO, RESULTADOS_DE_MODELO } from '../../domain/entities/ModeloDeCalzado';

const sql = readFileSync(join(__dirname, '../../../supabase/migrations/20261231010000_calzado_modelos.sql'), 'utf8')
  .replace(/--.*$/gm, '')
  .replace(/\s+/g, ' ');
const [antes, cuerpo, despues] = sql.split('$$');
const sentencias = `${antes} $$ ${despues}`.split(';').map((sentencia) => sentencia.trim()).filter(Boolean);
const lasQue = (patron: RegExp) => sentencias.filter((sentencia) => patron.test(sentencia));
const lista = (valores: readonly string[]) => valores.map((valor) => `'${valor}'`).join(', ');

it('las dos tablas tienen RLS, se van con la cuenta y el resultado se va con la prenda', () => {
  expect(lasQue(/enable row level security/)).toEqual([
    'alter table public.calzado_modelos enable row level security',
    'alter table public.calzado_busquedas enable row level security',
  ]);
  const [modelos, busquedas] = lasQue(/^create table/);
  for (const tabla of [modelos, busquedas]) expect(tabla).toContain('user_id uuid not null references auth.users (id) on delete cascade');
  expect(modelos).toContain('garment_id uuid primary key references public.garments (id) on delete cascade');
  expect(busquedas).toContain('garment_id uuid not null,'); // sin clave foránea: borrar la prenda no devuelve el intento
});

it('la app lee solo lo suyo y puede cambiar solo la respuesta; el registro no lo ve', () => {
  expect(lasQue(/^(grant|revoke)/)).toEqual([
    'revoke all on table public.calzado_modelos from anon, authenticated',
    'grant select on table public.calzado_modelos to authenticated',
    'grant update (respuesta) on table public.calzado_modelos to authenticated',
    'grant select, insert on table public.calzado_modelos to service_role',
    'revoke all on table public.calzado_busquedas from anon, authenticated',
    'grant select, insert, update on table public.calzado_busquedas to service_role',
    'grant select on table public.garments to service_role',
    'revoke all on function public.reservar_busqueda_calzado(uuid, uuid, int) from public, anon, authenticated',
    'grant execute on function public.reservar_busqueda_calzado(uuid, uuid, int) to service_role',
  ]);
  const suya = '((select auth.uid()) = user_id)';
  expect(lasQue(/^create policy/).map((policy) => policy.replace(/^create policy "[^"]+" on /, ''))).toEqual([
    `public.calzado_modelos for select to authenticated using ${suya}`,
    `public.calzado_modelos for update to authenticated using ${suya} with check ${suya}`,
  ]);
});

it('las listas y el largo del nombre son los del código', () => {
  const [modelos] = lasQue(/^create table/);
  expect(modelos).toContain(`check (resultado in (${lista(RESULTADOS_DE_MODELO)}))`);
  expect(modelos).toContain(`check (respuesta in (${lista(RESPUESTAS_AL_MODELO)}))`);
  expect(modelos).toContain(`check (char_length(nombre) between 1 and ${MAX_NOMBRE_DE_MODELO})`);
  expect(modelos).toContain("check ((resultado = 'nada') = (nombre is null))");
});

it('se puede correr más de una vez y no cambia nada de lo que ya hay', () => {
  for (const sentencia of lasQue(/^create (table|index)/)) expect(sentencia).toMatch(/^create (table|index) if not exists/);
  expect(lasQue(/^create .*function/)[0]).toMatch(/^create or replace function/);
  for (const policy of lasQue(/^create policy/)) {
    expect(sentencias).toContain(policy.replace(/^create (policy "[^"]+" on \S+).*/, 'drop $1').replace('drop policy', 'drop policy if exists'));
  }
  expect(lasQue(/^(alter table|insert|update|delete|drop)/).filter((sentencia) => !/calzado_/.test(sentencia))).toEqual([]);
});

it('la reserva corre con los permisos de quien la llama y comprueba todo adentro, en orden', () => {
  const [funcion] = lasQue(/^create or replace function/);
  expect(funcion).toMatch(/security invoker set search_path = ''/);
  const pasos = [
    'pg_advisory_xact_lock',
    "g.id = p_garment_id and g.user_id = p_user_id and g.category = 'calzado' and g.photo_path is not null",
    'from public.calzado_modelos m where m.garment_id = p_garment_id',
    "b.estado = 'en_curso' and b.created_at > now() - interval '2 minutes'",
    "b.user_id = p_user_id and b.fecha = v_hoy and b.estado <> 'sin_gastar' ) >= p_limite",
    'insert into public.calzado_busquedas',
  ].map((paso) => cuerpo.indexOf(paso));
  expect(pasos).not.toContain(-1);
  expect(pasos).toEqual([...pasos].sort((a, b) => a - b));
});
