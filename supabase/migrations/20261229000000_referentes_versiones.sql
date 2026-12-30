-- "Elegir fotos" en la ficha de los referentes del buscador: cada cuenta elige entre 3 y 6 de las fotos que ya se
-- encontraron y la IA arma con ellas su versión personal de la ficha. El catálogo compartido no cambia.
--
--   user_referente_versiones      la versión de cada cuenta: las fotos que eligió y la ficha que salió de ellas. Cada una ve
--                                 y borra solo las suyas; las escribe solo la función.
--   referente_versiones_pedidas   registro de las versiones que se le pidieron a la IA, para el límite diario. La app no entra.
--   referente_busquedas_fotos     cuatro columnas nuevas, para pedir una sola vez la página siguiente del buscador, para que
--                                 dos personas a la vez no gasten la misma búsqueda y para saber si a una tanda le falta algo.
--
-- Va después de 20261228020000_referentes_looks_web.sql. No toca prendas, perfiles, outfits guardados, las fichas ni las
-- fotos que ya hay. Si falta, la ficha funciona igual y "Elegir fotos" no aparece. Se puede correr más de una vez. Todo lo
-- que es de una cuenta se borra con ella.

-- 1. La versión de cada cuenta ---------------------------------------------------------------------------------------

create table if not exists public.user_referente_versiones (
  user_id uuid not null references auth.users (id) on delete cascade,
  wikidata_id text not null references public.referentes_catalogo (wikidata_id) on delete cascade,
  -- Las fotos elegidas, en el orden en que se eligieron y con la misma forma que referentes_catalogo.looks_web. El "case"
  -- evita contar los elementos de algo que no es una lista, que daría error.
  looks jsonb not null check (
    case when jsonb_typeof(looks) = 'array' then jsonb_array_length(looks) between 3 and 6 else false end
  ),
  -- Lo que salió de esas fotos: las mismas columnas y validaciones que en referentes_catalogo. Quién es, su género y su foto
  -- de perfil no están acá: son siempre los del catálogo.
  descripcion text not null check (char_length(descripcion) between 1 and 1000),
  estilo text not null check (char_length(estilo) between 1 and 40),
  estilos text[] not null check (cardinality(estilos) between 1 and 10),
  paleta text[] not null check (
    cardinality(paleta) between 1 and 10
    and array_to_string(paleta, ',', '?') ~ '^#[0-9A-Fa-f]{6}(,#[0-9A-Fa-f]{6})*$'
  ),
  cortes text[] not null default '{}' check (cardinality(cortes) <= 20),
  prendas jsonb not null check (jsonb_typeof(prendas) = 'array' and jsonb_array_length(prendas) between 1 and 20),
  claves jsonb not null check (jsonb_typeof(claves) = 'array' and jsonb_array_length(claves) = 3),
  -- null = no se sabe: el matching no filtra por ese dato.
  formalidad text check (formalidad in ('clasico', 'casual', 'deportivo')),
  formalidad_min text check (formalidad_min in ('clasico', 'casual', 'deportivo')), -- el extremo más formal
  formalidad_max text check (formalidad_max in ('clasico', 'casual', 'deportivo')), -- el extremo más deportivo
  tolerancia_estampas text check (tolerancia_estampas in ('solo-liso', 'logo-ok', 'grafico-ok')),
  confianza text not null check (confianza in ('alta', 'media')),
  updated_at timestamptz not null default now(),
  -- Una sola por cuenta y referente: armar otra reemplaza la anterior. También es el índice para leer las de una cuenta.
  primary key (user_id, wikidata_id),
  constraint user_referente_versiones_rango_completo check ((formalidad_min is null) = (formalidad_max is null))
);

-- Para que borrar una ficha del catálogo no recorra toda la tabla.
create index if not exists user_referente_versiones_wikidata_idx on public.user_referente_versiones (wikidata_id);

alter table public.user_referente_versiones enable row level security;

-- La app lee las suyas y las borra ("Volver a la versión original"). No las escribe: así nadie puede guardar como look una
-- dirección que no salió del buscador. Eso lo hace la función, después de comprobar cada foto.
revoke all on table public.user_referente_versiones from anon, authenticated;
grant select, delete on table public.user_referente_versiones to authenticated;
grant select, insert, update on table public.user_referente_versiones to service_role;

drop policy if exists "Cada persona ve sus versiones de referentes" on public.user_referente_versiones;
create policy "Cada persona ve sus versiones de referentes" on public.user_referente_versiones
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Cada persona borra sus versiones de referentes" on public.user_referente_versiones;
create policy "Cada persona borra sus versiones de referentes" on public.user_referente_versiones
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 2. El registro de versiones pedidas a la IA ------------------------------------------------------------------------

-- Va aparte de referente_generaciones para que un límite no gaste el otro, y aparte de las versiones para que volver a la
-- original no devuelva cupo.
create table if not exists public.referente_versiones_pedidas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  wikidata_id text not null check (wikidata_id ~ '^Q[1-9][0-9]*$' and char_length(wikidata_id) <= 13),
  -- El día en Argentina, igual que en referente_generaciones: el límite se renueva a la medianoche de acá.
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  -- 'en_curso'   la IA la está armando (o la función se cortó antes de poder cerrarla)
  -- 'guardada'   quedó en user_referente_versiones
  -- 'invalida'   la IA contestó, pero no se pudo guardar una ficha con eso
  -- 'fallida'    la IA no llegó a contestar: es la única que no cuenta en el límite
  estado text not null default 'en_curso' check (estado in ('en_curso', 'guardada', 'invalida', 'fallida')),
  created_at timestamptz not null default now()
);

create index if not exists referente_versiones_pedidas_usuario_idx on public.referente_versiones_pedidas (user_id, fecha);

-- RLS activado y sin ninguna política, a propósito: desde la app no se puede leer ni escribir. Solo la función.
alter table public.referente_versiones_pedidas enable row level security;

revoke all on table public.referente_versiones_pedidas from anon, authenticated;
grant select, insert, update on table public.referente_versiones_pedidas to service_role;

-- 3. Reservar una versión --------------------------------------------------------------------------------------------

-- La función la llama justo antes de gastar una consulta a la IA. Cuenta y anota en un solo paso, así dos pedidos a la vez
-- de la misma cuenta no se pasan del límite. Devuelve la fila que después se cierra con un update de estado, o null si la
-- cuenta ya gastó las versiones de hoy.
create or replace function public.reservar_version_referente(p_user_id uuid, p_wikidata_id text, p_limite int)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_reserva uuid;
begin
  -- De a un pedido por cuenta; se suelta solo al terminar. La clave no es la de reservar_ficha_referente: armar una ficha
  -- nueva y una versión a la vez no se esperan entre sí.
  perform pg_advisory_xact_lock(hashtextextended('referentes:version:' || p_user_id::text, 0));

  -- Cuenta todo lo que pudo gastar una consulta hoy, incluidas las que están en curso.
  if (
    select count(*) from public.referente_versiones_pedidas p
    where p.user_id = p_user_id and p.fecha = v_hoy and p.estado <> 'fallida'
  ) >= p_limite then
    return null;
  end if;

  insert into public.referente_versiones_pedidas (user_id, wikidata_id, fecha)
  values (p_user_id, p_wikidata_id, v_hoy)
  returning id into v_reserva;
  return v_reserva;
end;
$$;

-- Recibe el id de la cuenta como parámetro, así que solo la puede llamar la función (que lo saca del token verificado).
revoke all on function public.reservar_version_referente(uuid, text, int) from public, anon, authenticated;
grant execute on function public.reservar_version_referente(uuid, text, int) to service_role;

-- 4. Buscar más fotos ------------------------------------------------------------------------------------------------

-- La página siguiente del buscador, con la misma forma que "candidatas". Se pide una sola vez por referente entre todas las
-- cuentas, porque gasta cupo: null = todavía no se pidió; [] = se pidió y no había más. No se vuelve a null aunque venza.
alter table public.referente_busquedas_fotos add column if not exists candidatas_extra jsonb;

-- Cuándo se pidió. Sus miniaturas vencen como las otras: pasados 25 días, la función ya no las muestra.
alter table public.referente_busquedas_fotos add column if not exists extra_created_at timestamptz;

-- Hasta cuándo las está buscando alguien: los demás esperan su resultado en vez de gastar otra búsqueda. Es un solo candado
-- por referente, para renovar las vencidas y para la página siguiente. Si la función se corta, vence solo. Si el buscador no
-- contestó, queda unos minutos más adelante: esa búsqueda pudo haberse cobrado igual y no se repite con cada visita.
alter table public.referente_busquedas_fotos add column if not exists reservada_hasta timestamptz;

-- La fecha (created_at) de una tanda en la que falló alguna búsqueda. Esas fotos sirven para elegir, pero no para decidir los
-- looks de todos, que se eligen una sola vez. Si no coincide con created_at, las que están guardadas son de una tanda completa.
alter table public.referente_busquedas_fotos add column if not exists incompletas_at timestamptz;

alter table public.referente_busquedas_fotos drop constraint if exists referente_busquedas_fotos_extra_valida;
alter table public.referente_busquedas_fotos add constraint referente_busquedas_fotos_extra_valida check (
  candidatas_extra is null
  or case when jsonb_typeof(candidatas_extra) = 'array' then jsonb_array_length(candidatas_extra) <= 100 else false end
);
