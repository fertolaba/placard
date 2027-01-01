-- El modelo exacto de cada calzado ("Nike SB Dunk Low Rodeo"): la función `reconocer-calzado` busca su foto en Google Lens una
-- sola vez y la app usa el nombre que encuentra.
--
--   calzado_modelos     lo que se encontró para cada prenda. Cada cuenta lee lo suyo y solo puede anotar qué contestó; lo demás lo
--                       escribe la función.
--   calzado_busquedas   registro de las búsquedas, para el límite diario y para que dos pedidos a la vez no gasten dos. La app no
--                       entra.
--
-- Va después de 20261025010000_garments.sql. No cambia las prendas, ni sus fotos, ni nada de lo que ya hay. Si falta, el calzado se
-- queda con el nombre que tenía. Se puede correr más de una vez. Con la cuenta se borra todo.

-- 1. Lo que se encontró ----------------------------------------------------------------------------------------------

create table if not exists public.calzado_modelos (
  -- Una sola por prenda, y se va con ella.
  garment_id uuid primary key references public.garments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  -- 'segura'   muchas fotos iguales con el mismo nombre
  -- 'dudosa'   hay un nombre, pero conviene preguntar
  -- 'nada'     se buscó y no se encontró: también se guarda, para no gastar otra búsqueda
  resultado text not null check (resultado in ('segura', 'dudosa', 'nada')),
  nombre text check (char_length(nombre) between 1 and 40), -- entra en garments.name
  -- null = todavía no se puso ni se preguntó. 'puesto' = lo puso la app sola. 'si' y 'no' = lo que contestó la persona.
  respuesta text check (respuesta in ('puesto', 'si', 'no')),
  created_at timestamptz not null default now(),
  constraint calzado_modelos_nombre_segun_resultado check ((resultado = 'nada') = (nombre is null))
);

-- Para borrar rápido lo de una cuenta.
create index if not exists calzado_modelos_usuario_idx on public.calzado_modelos (user_id);

alter table public.calzado_modelos enable row level security;

-- El permiso de update es solo de la columna `respuesta`: desde la app no se puede cambiar el nombre encontrado ni de quién es.
revoke all on table public.calzado_modelos from anon, authenticated;
grant select on table public.calzado_modelos to authenticated;
grant update (respuesta) on table public.calzado_modelos to authenticated;
grant select, insert on table public.calzado_modelos to service_role;

-- Sin políticas de insert ni de delete: borrar una fila sería pedir otra búsqueda.
drop policy if exists "Cada persona ve los modelos de su calzado" on public.calzado_modelos;
create policy "Cada persona ve los modelos de su calzado" on public.calzado_modelos
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Cada persona contesta por su calzado" on public.calzado_modelos;
create policy "Cada persona contesta por su calzado" on public.calzado_modelos
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- 2. El registro de búsquedas ----------------------------------------------------------------------------------------

create table if not exists public.calzado_busquedas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Sin clave foránea, a propósito: borrar la prenda no puede devolver el intento del día.
  garment_id uuid not null,
  -- El día en Argentina, igual que en los otros registros: el límite se renueva a la medianoche de acá.
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  -- 'en_curso'     se está buscando (o la función se cortó antes de poder cerrarla)
  -- 'guardada'     quedó en calzado_modelos, haya encontrado algo o no
  -- 'fallida'      no quedó nada guardado, pero pudo gastar una búsqueda (por ejemplo, tardó demasiado)
  -- 'sin_gastar'   falló antes de gastarla: es la única que no cuenta en el límite
  estado text not null default 'en_curso' check (estado in ('en_curso', 'guardada', 'fallida', 'sin_gastar')),
  created_at timestamptz not null default now()
);

create index if not exists calzado_busquedas_usuario_idx on public.calzado_busquedas (user_id, fecha);
create index if not exists calzado_busquedas_prenda_idx on public.calzado_busquedas (garment_id);

-- RLS activado y sin ninguna política, a propósito: desde la app no se puede leer ni escribir. Solo la función.
alter table public.calzado_busquedas enable row level security;

revoke all on table public.calzado_busquedas from anon, authenticated;
grant select, insert, update on table public.calzado_busquedas to service_role;

-- 3. Reservar una búsqueda -------------------------------------------------------------------------------------------

-- La función lee la prenda antes de reservar. Ya puede hacerlo en casi todos los proyectos: así no depende de eso.
grant select on table public.garments to service_role;

-- La función la llama justo antes de gastar una búsqueda. Decide todo en un solo paso, así dos pedidos a la vez no buscan la misma
-- prenda dos veces ni se pasan del límite. Devuelve {"estado": …}:
--   'no_corresponde'   la prenda no existe, no es de esa cuenta, no es calzado o no tiene foto
--   'lista'            ya se buscó: hay que leerla de la tabla
--   'en_curso'         la está buscando otro pedido
--   'limite'           la cuenta ya hizo las búsquedas de hoy
--   'ok'               reservada; viene también "reserva", el id de la fila que después se cierra con un update de estado
create or replace function public.reservar_busqueda_calzado(p_user_id uuid, p_garment_id uuid, p_limite int)
returns jsonb
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_reserva uuid;
begin
  -- De a un pedido por prenda y de a uno por cuenta; se sueltan solos al terminar. Siempre en este orden: como nadie espera por una
  -- prenda teniendo tomada una cuenta, dos pedidos nunca se traban entre sí.
  perform pg_advisory_xact_lock(hashtextextended('calzado:prenda:' || p_garment_id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('calzado:cuenta:' || p_user_id::text, 0));

  if not exists (
    select 1 from public.garments g
    where g.id = p_garment_id and g.user_id = p_user_id and g.category = 'calzado' and g.photo_path is not null
  ) then
    return jsonb_build_object('estado', 'no_corresponde');
  end if;

  if exists (select 1 from public.calzado_modelos m where m.garment_id = p_garment_id) then
    return jsonb_build_object('estado', 'lista');
  end if;

  -- Una reserva de más de 2 minutos es de un pedido que se cortó: no bloquea a los demás.
  if exists (
    select 1 from public.calzado_busquedas b
    where b.garment_id = p_garment_id and b.estado = 'en_curso' and b.created_at > now() - interval '2 minutes'
  ) then
    return jsonb_build_object('estado', 'en_curso');
  end if;

  -- Cuenta todo lo que pudo gastar una búsqueda hoy, incluidas las que están en curso y las que se cortaron.
  if (
    select count(*) from public.calzado_busquedas b
    where b.user_id = p_user_id and b.fecha = v_hoy and b.estado <> 'sin_gastar'
  ) >= p_limite then
    return jsonb_build_object('estado', 'limite');
  end if;

  insert into public.calzado_busquedas (user_id, garment_id, fecha)
  values (p_user_id, p_garment_id, v_hoy)
  returning id into v_reserva;
  return jsonb_build_object('estado', 'ok', 'reserva', v_reserva);
end;
$$;

-- Recibe el id de la cuenta como parámetro, así que solo la puede llamar la función (que lo saca del token verificado).
revoke all on function public.reservar_busqueda_calzado(uuid, uuid, int) from public, anon, authenticated;
grant execute on function public.reservar_busqueda_calzado(uuid, uuid, int) to service_role;
