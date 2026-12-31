-- "Recreá este look": al abrir una foto de un referente del buscador, la IA dice qué lleva puesto la persona y la app lo
-- compara con el placard. Cada foto se analiza una sola vez para todas las cuentas.
--
--   referente_fotos_prendas   lo que vio la IA en cada foto, compartido. Las cuentas con sesión lo leen; lo escribe solo la
--                             función.
--   referente_fotos_pedidas   registro de las fotos que se le pidieron a la IA, para el límite diario y para que dos cuentas
--                             a la vez no analicen la misma. La app no entra.
--
-- Va después de 20261229000000_referentes_versiones.sql. No toca prendas, perfiles, outfits guardados ni nada de lo que ya
-- hay de los referentes. Si falta, las fotos se abren como siempre y el botón no aparece. Se puede correr más de una vez.
-- Con la cuenta se borra lo que pidió, pero no el análisis: es de todos y no dice quién lo pidió.

-- 1. Las prendas de cada foto ----------------------------------------------------------------------------------------

create table if not exists public.referente_fotos_prendas (
  wikidata_id text not null references public.referentes_catalogo (wikidata_id) on delete cascade,
  -- El id que sale de la dirección de la foto. La dirección no se guarda acá: está con las demás fotos de ese referente.
  foto_id text not null check (foto_id ~ '^[0-9a-f]{14}$'),
  -- [{lugar, tipo, nombre, color, secundarios, corte?, estampado?, calzadoTipo?}, …]. Una lista vacía quiere decir que la IA
  -- la miró y no se distingue la ropa: también se guarda, para no volver a preguntar. El "case" evita contar los elementos de
  -- algo que no es una lista, que daría error.
  prendas jsonb not null check (
    case when jsonb_typeof(prendas) = 'array' then jsonb_array_length(prendas) <= 5 else false end
  ),
  created_at timestamptz not null default now(),
  -- Una sola por foto. También es el índice para leer todas las de un referente.
  primary key (wikidata_id, foto_id)
);

alter table public.referente_fotos_prendas enable row level security;

-- No hay permiso de update: lo que ya se vio de una foto no se cambia.
revoke all on table public.referente_fotos_prendas from anon, authenticated;
grant select on table public.referente_fotos_prendas to authenticated;
grant select, insert on table public.referente_fotos_prendas to service_role;

-- La única política es la de lectura: sin políticas de insert, update ni delete, desde la app nadie puede escribir.
drop policy if exists "Las cuentas con sesión ven las prendas de las fotos" on public.referente_fotos_prendas;
create policy "Las cuentas con sesión ven las prendas de las fotos" on public.referente_fotos_prendas
  for select to authenticated using (true);

-- 2. El registro de fotos pedidas a la IA ----------------------------------------------------------------------------

-- Va aparte de referente_generaciones y de referente_versiones_pedidas para que un límite no gaste los otros.
create table if not exists public.referente_fotos_pedidas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  wikidata_id text not null check (wikidata_id ~ '^Q[1-9][0-9]*$' and char_length(wikidata_id) <= 13),
  foto_id text not null check (foto_id ~ '^[0-9a-f]{14}$'),
  -- El día en Argentina, igual que en los otros registros: el límite se renueva a la medianoche de acá.
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  -- 'en_curso'   la IA la está mirando (o la función se cortó antes de poder cerrarla)
  -- 'guardada'   quedó en referente_fotos_prendas
  -- 'invalida'   la IA contestó, pero no se pudo guardar nada con eso
  -- 'fallida'    la IA no llegó a contestar: es la única que no cuenta en el límite
  estado text not null default 'en_curso' check (estado in ('en_curso', 'guardada', 'invalida', 'fallida')),
  created_at timestamptz not null default now()
);

create index if not exists referente_fotos_pedidas_usuario_idx on public.referente_fotos_pedidas (user_id, fecha);
create index if not exists referente_fotos_pedidas_foto_idx on public.referente_fotos_pedidas (wikidata_id, foto_id);

-- RLS activado y sin ninguna política, a propósito: desde la app no se puede leer ni escribir. Solo la función.
alter table public.referente_fotos_pedidas enable row level security;

revoke all on table public.referente_fotos_pedidas from anon, authenticated;
grant select, insert, update on table public.referente_fotos_pedidas to service_role;

-- 3. Reservar una foto -----------------------------------------------------------------------------------------------

-- La función la llama justo antes de gastar una consulta a la IA. Decide todo en un solo paso, así dos pedidos a la vez no
-- analizan la misma foto dos veces ni se pasan del límite. Devuelve {"estado": …}:
--   'lista'      ya está analizada: hay que leerla de la tabla
--   'en_curso'   la está mirando otra persona: conviene esperar y volver a preguntar
--   'limite'     la cuenta ya pidió las fotos nuevas de hoy
--   'ok'         reservada; viene también "reserva", el id de la fila que después se cierra con un update de estado
create or replace function public.reservar_foto_referente(p_user_id uuid, p_wikidata_id text, p_foto_id text, p_limite int)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_reserva uuid;
begin
  -- De a un pedido por foto y de a uno por cuenta; se sueltan solos al terminar. Siempre en este orden: como nadie espera por
  -- una foto teniendo tomada una cuenta, dos pedidos nunca se traban entre sí.
  perform pg_advisory_xact_lock(hashtextextended('referentes:foto:' || p_wikidata_id || ':' || p_foto_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('referentes:fotos-de-cuenta:' || p_user_id::text, 0));

  if exists (
    select 1 from public.referente_fotos_prendas f
    where f.wikidata_id = p_wikidata_id and f.foto_id = p_foto_id
  ) then
    return jsonb_build_object('estado', 'lista');
  end if;

  -- Una reserva de más de 2 minutos es de un pedido que se cortó: no bloquea a los demás.
  if exists (
    select 1 from public.referente_fotos_pedidas p
    where p.wikidata_id = p_wikidata_id and p.foto_id = p_foto_id
      and p.estado = 'en_curso' and p.created_at > now() - interval '2 minutes'
  ) then
    return jsonb_build_object('estado', 'en_curso');
  end if;

  -- Cuenta todo lo que pudo gastar una consulta hoy, incluidas las que están en curso.
  if (
    select count(*) from public.referente_fotos_pedidas p
    where p.user_id = p_user_id and p.fecha = v_hoy and p.estado <> 'fallida'
  ) >= p_limite then
    return jsonb_build_object('estado', 'limite');
  end if;

  insert into public.referente_fotos_pedidas (user_id, wikidata_id, foto_id, fecha)
  values (p_user_id, p_wikidata_id, p_foto_id, v_hoy)
  returning id into v_reserva;
  return jsonb_build_object('estado', 'ok', 'reserva', v_reserva);
end;
$$;

-- Recibe el id de la cuenta como parámetro, así que solo la puede llamar la función (que lo saca del token verificado).
revoke all on function public.reservar_foto_referente(uuid, text, text, int) from public, anon, authenticated;
grant execute on function public.reservar_foto_referente(uuid, text, text, int) to service_role;
