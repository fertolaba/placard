-- El buscador de referentes de Inspiración. La Edge Function `referentes` encuentra a la persona en Wikipedia, la IA arma
-- su ficha de estilo y la ficha queda guardada acá para todos: la próxima persona que la pida no gasta otra consulta.
--
--   referentes_catalogo      las fichas, compartidas. Las lee cualquier cuenta con sesión; las escribe solo la función.
--   user_referentes          qué referentes sumó cada cuenta. Cada una ve y toca solo los suyos.
--   referente_generaciones   registro de las fichas que se le pidieron a la IA, para el límite diario. La app no entra.
--
-- Son todas tablas nuevas: no cambia nada de lo que ya existe. Si faltan, Inspiración funciona como siempre y el
-- buscador dice "No disponible por ahora". Se puede correr más de una vez.
--
-- Los permisos (grant/revoke) van escritos uno por uno: Supabase está dejando de darlos solo a las tablas nuevas, y en
-- los proyectos donde todavía los da, da de más. La función usa el rol service_role, que no pasa por RLS.

-- 1. El catálogo compartido ------------------------------------------------------------------------------------------

create table if not exists public.referentes_catalogo (
  -- El id de Wikidata ("Q615"): una persona tiene una sola ficha, aunque se la busque con otro nombre.
  wikidata_id text primary key check (wikidata_id ~ '^Q[1-9][0-9]*$' and char_length(wikidata_id) <= 13),
  nombre text not null check (char_length(nombre) between 1 and 120),
  -- Sale de Wikidata, nunca de la IA. Decide a qué perfil se le muestra ('unisex' = a todos).
  genero text not null check (genero in ('male', 'female', 'unisex')),
  descripcion text not null check (char_length(descripcion) between 1 and 1000),
  -- La lista de estilos vive en la app (ESTILOS_REFERENTE): así, sumar uno no necesita otra migración.
  estilo text not null check (char_length(estilo) between 1 and 40),
  estilos text[] not null check (cardinality(estilos) between 1 and 10),
  paleta text[] not null check (
    cardinality(paleta) between 1 and 10
    and array_to_string(paleta, ',', '?') ~ '^#[0-9A-Fa-f]{6}(,#[0-9A-Fa-f]{6})*$'
  ),
  cortes text[] not null default '{}' check (cardinality(cortes) <= 20),
  -- [{"nombre":"Jean celeste","categoria":"abajo","colorHex":"#9CC3E6","corte":"baggy"}]
  prendas jsonb not null check (jsonb_typeof(prendas) = 'array' and jsonb_array_length(prendas) between 1 and 20),
  -- [{"titulo":"…","descripcion":"…"}]: siempre 3.
  claves jsonb not null check (jsonb_typeof(claves) = 'array' and jsonb_array_length(claves) = 3),
  -- null = no se sabe: el matching no filtra por ese dato.
  formalidad text check (formalidad in ('clasico', 'casual', 'deportivo')),
  formalidad_min text check (formalidad_min in ('clasico', 'casual', 'deportivo')), -- el extremo más formal
  formalidad_max text check (formalidad_max in ('clasico', 'casual', 'deportivo')), -- el extremo más deportivo
  tolerancia_estampas text check (tolerancia_estampas in ('solo-liso', 'logo-ok', 'grafico-ok')),
  -- La foto es de Wikimedia Commons y va siempre con su licencia: sin licencia conocida, no hay foto.
  foto_url text check (foto_url ~ '^https://'),
  foto_autor text check (char_length(foto_autor) between 1 and 200),
  foto_licencia text check (char_length(foto_licencia) between 1 and 100),
  foto_licencia_url text check (foto_licencia_url ~ '^https://'),
  foto_pagina_url text check (foto_pagina_url ~ '^https://'),
  -- Con confianza baja no hay ficha: la función no la guarda y la tabla tampoco la acepta.
  confianza text not null check (confianza in ('alta', 'media')),
  created_at timestamptz not null default now(),
  constraint referentes_catalogo_foto_con_licencia check (foto_url is null or foto_licencia is not null),
  constraint referentes_catalogo_rango_completo check ((formalidad_min is null) = (formalidad_max is null))
);

alter table public.referentes_catalogo enable row level security;

revoke all on table public.referentes_catalogo from anon, authenticated;
grant select on table public.referentes_catalogo to authenticated;
grant select, insert on table public.referentes_catalogo to service_role;

-- La única política es la de lectura: sin políticas de insert, update ni delete, desde la app nadie puede escribir.
drop policy if exists "Las cuentas con sesión ven el catálogo" on public.referentes_catalogo;
create policy "Las cuentas con sesión ven el catálogo" on public.referentes_catalogo
  for select to authenticated using (true);

-- 2. Los referentes de cada cuenta -----------------------------------------------------------------------------------

create table if not exists public.user_referentes (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  wikidata_id text not null references public.referentes_catalogo (wikidata_id) on delete cascade,
  created_at timestamptz not null default now(),
  -- La clave compuesta evita repetidos y sirve de índice para leer los de una cuenta.
  primary key (user_id, wikidata_id)
);

-- Para que borrar una ficha del catálogo no recorra toda la tabla.
create index if not exists user_referentes_wikidata_idx on public.user_referentes (wikidata_id);

alter table public.user_referentes enable row level security;

-- Se suma o se saca, no se edita: no hay permiso ni política de update. La función no usa esta tabla.
revoke all on table public.user_referentes from anon, authenticated;
grant select, insert, delete on table public.user_referentes to authenticated;

drop policy if exists "Cada persona ve sus referentes" on public.user_referentes;
create policy "Cada persona ve sus referentes" on public.user_referentes
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Cada persona suma sus referentes" on public.user_referentes;
create policy "Cada persona suma sus referentes" on public.user_referentes
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Cada persona saca sus referentes" on public.user_referentes;
create policy "Cada persona saca sus referentes" on public.user_referentes
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 3. El registro de fichas pedidas a la IA ---------------------------------------------------------------------------

create table if not exists public.referente_generaciones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Sin clave foránea: se anota antes de que la ficha exista, y a veces no llega a existir.
  wikidata_id text not null check (wikidata_id ~ '^Q[1-9][0-9]*$'),
  -- El día en Argentina: el límite se renueva a la medianoche de acá y no a las 21, que es cuando cambia el día en UTC.
  fecha date not null default (now() at time zone 'America/Argentina/Buenos_Aires')::date,
  -- 'en_curso'         la IA la está armando (o la función se cortó antes de poder cerrarla)
  -- 'guardada'         quedó en el catálogo
  -- 'sin_informacion'  la IA no conoce bien su estilo (confianza baja)
  -- 'invalida'         la IA contestó, pero no se pudo guardar una ficha con eso
  -- 'fallida'          la IA no contestó: es la única que no cuenta en el límite
  estado text not null default 'en_curso' check (estado in ('en_curso', 'guardada', 'sin_informacion', 'invalida', 'fallida')),
  created_at timestamptz not null default now()
);

create index if not exists referente_generaciones_usuario_idx on public.referente_generaciones (user_id, fecha);
create index if not exists referente_generaciones_persona_idx on public.referente_generaciones (wikidata_id, created_at desc);

-- RLS activado y sin ninguna política, a propósito: desde la app no se puede leer ni escribir. Solo la función.
alter table public.referente_generaciones enable row level security;

revoke all on table public.referente_generaciones from anon, authenticated;
grant select, insert, update on table public.referente_generaciones to service_role;

-- 4. Reservar una ficha ----------------------------------------------------------------------------------------------

-- La función la llama justo antes de gastar una consulta a la IA. Decide todo en un solo paso, así dos pedidos a la vez
-- no arman la misma ficha dos veces ni se pasan del límite. Devuelve {"estado": …, "reserva": id o null}:
--   'existe'           ya está en el catálogo
--   'en_curso'         otra persona la está armando (hace menos de 2 minutos)
--   'sin_informacion'  la IA ya dijo hace menos de 30 días que no conoce su estilo: no se le vuelve a preguntar
--   'limite'           la cuenta ya gastó las fichas nuevas de hoy
--   'ok'               adelante; "reserva" es la fila que después se cierra con un update de estado
-- Devuelve jsonb y no una tabla para que "estado" no se confunda con la columna del mismo nombre.
create or replace function public.reservar_ficha_referente(p_user_id uuid, p_wikidata_id text, p_limite int)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
  v_reserva uuid;
begin
  -- De a un pedido por persona buscada y de a uno por cuenta; se sueltan solos al terminar. Siempre en este orden:
  -- como nadie espera por una persona teniendo tomada una cuenta, dos pedidos nunca se traban entre sí.
  perform pg_advisory_xact_lock(hashtextextended('referentes:persona:' || p_wikidata_id, 0));
  perform pg_advisory_xact_lock(hashtextextended('referentes:cuenta:' || p_user_id::text, 0));

  if exists (select 1 from public.referentes_catalogo c where c.wikidata_id = p_wikidata_id) then
    return jsonb_build_object('estado', 'existe', 'reserva', null);
  end if;

  -- Una reserva de más de 2 minutos es de un pedido que se cortó: no bloquea a los demás.
  if exists (
    select 1 from public.referente_generaciones g
    where g.wikidata_id = p_wikidata_id and g.estado = 'en_curso' and g.created_at > now() - interval '2 minutes'
  ) then
    return jsonb_build_object('estado', 'en_curso', 'reserva', null);
  end if;

  if exists (
    select 1 from public.referente_generaciones g
    where g.wikidata_id = p_wikidata_id and g.estado = 'sin_informacion' and g.created_at > now() - interval '30 days'
  ) then
    return jsonb_build_object('estado', 'sin_informacion', 'reserva', null);
  end if;

  -- Cuenta todo lo que pudo gastar una consulta hoy, incluidas las que están en curso.
  if (
    select count(*) from public.referente_generaciones g
    where g.user_id = p_user_id and g.fecha = v_hoy and g.estado <> 'fallida'
  ) >= p_limite then
    return jsonb_build_object('estado', 'limite', 'reserva', null);
  end if;

  insert into public.referente_generaciones (user_id, wikidata_id, fecha)
  values (p_user_id, p_wikidata_id, v_hoy)
  returning id into v_reserva;
  return jsonb_build_object('estado', 'ok', 'reserva', v_reserva);
end;
$$;

-- Recibe el id de la cuenta como parámetro, así que solo la puede llamar la función (que lo saca del token verificado).
revoke all on function public.reservar_ficha_referente(uuid, text, int) from public, anon, authenticated;
grant execute on function public.reservar_ficha_referente(uuid, text, int) to service_role;
