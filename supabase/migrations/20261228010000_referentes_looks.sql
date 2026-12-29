-- Las fotos de "Looks" en la ficha de los referentes del buscador, y las que suma cada cuenta.
--
--   referentes_catalogo          dos columnas nuevas con los looks de Wikimedia Commons. Se eligen una sola vez por persona
--                                y las ven todos.
--   user_referente_fotos         las fotos que sumó cada cuenta, a cualquier referente. Cada una ve y toca solo las suyas.
--   referente-fotos (bucket)     los archivos de esas fotos. Es privado: se muestran con direcciones firmadas que vencen.
--
-- Va después de 20261228000000_referentes.sql y no cambia las fichas guardadas: las que no tienen fotos se completan solas
-- la próxima vez que alguien las abre. Si falta, la ficha funciona igual, sin fotos. Se puede correr más de una vez.

-- 1. Los looks de cada ficha -----------------------------------------------------------------------------------------

-- null = todavía no se eligieron. Cada foto lleva lo que pide su licencia (ver LookReferente en la app):
-- [{"url":"https://…","autor":"Ana","licencia":"CC BY 2.0","licenciaUrl":"https://…","paginaUrl":"https://…",
--   "ancho":960,"alto":1440,"zona":{"x":0.2,"y":0.1,"ancho":0.5,"alto":0.8}}]
alter table public.referentes_catalogo add column if not exists looks jsonb;

-- Cuándo se puede volver a buscar. null = ya. La función lo usa para dos cosas:
--   hasta 2 minutos adelante   alguien los está eligiendo ahora (así dos pedidos a la vez no gastan dos consultas a la IA)
--   más adelante               falló (se prueba al otro día) o no hay ninguna foto que sirva (se prueba en un mes)
alter table public.referentes_catalogo add column if not exists looks_proximo_intento timestamptz;

-- El "case" evita contar los elementos de algo que no es una lista, que daría error.
alter table public.referentes_catalogo drop constraint if exists referentes_catalogo_looks_validos;
alter table public.referentes_catalogo add constraint referentes_catalogo_looks_validos check (
  looks is null
  or case when jsonb_typeof(looks) = 'array' then jsonb_array_length(looks) between 1 and 6 else false end
);

-- La función puede completar los looks de una ficha ya guardada y nada más: el texto, los colores y las prendas no se
-- tocan. La app sigue como estaba, solo con permiso de lectura.
revoke update on table public.referentes_catalogo from service_role;
grant update (looks, looks_proximo_intento) on table public.referentes_catalogo to service_role;

-- 2. Las fotos de cada cuenta ----------------------------------------------------------------------------------------

create table if not exists public.user_referente_fotos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Sin clave foránea: puede ser uno cargado a mano ("asap-rocky"), que vive en la app, o uno del buscador ("Q615").
  referente_id text not null check (
    referente_id ~ '^(Q[1-9][0-9]*|[a-z0-9]+(-[a-z0-9]+)*)$' and char_length(referente_id) <= 60
  ),
  -- La ruta en el bucket referente-fotos ("<user_id>/<archivo>"). Única: borrar una fila nunca deja a otra sin su foto.
  photo_path text not null unique check (char_length(photo_path) <= 200),
  created_at timestamptz not null default now(),
  -- La foto tiene que estar en la carpeta de su dueño, igual que lo exige el bucket.
  constraint user_referente_fotos_carpeta_propia check (
    photo_path ~ '^[^/]+/[^/]+$' and split_part(photo_path, '/', 1) = user_id::text
  )
);

-- Se leen siempre por cuenta y referente, de la más nueva a la más vieja.
create index if not exists user_referente_fotos_ficha_idx
  on public.user_referente_fotos (user_id, referente_id, created_at desc);

alter table public.user_referente_fotos enable row level security;

-- Se suma o se borra, no se edita: no hay permiso ni política de update. La función no usa esta tabla.
revoke all on table public.user_referente_fotos from anon, authenticated;
grant select, insert, delete on table public.user_referente_fotos to authenticated;

drop policy if exists "Cada persona ve sus fotos de referentes" on public.user_referente_fotos;
create policy "Cada persona ve sus fotos de referentes" on public.user_referente_fotos
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Cada persona suma sus fotos de referentes" on public.user_referente_fotos;
create policy "Cada persona suma sus fotos de referentes" on public.user_referente_fotos
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Cada persona borra sus fotos de referentes" on public.user_referente_fotos;
create policy "Cada persona borra sus fotos de referentes" on public.user_referente_fotos
  for delete to authenticated using ((select auth.uid()) = user_id);

-- 3. Los archivos ----------------------------------------------------------------------------------------------------

-- Bucket privado, igual que el de las prendas: cada cuenta solo usa la carpeta con su id. Las políticas llevan otro
-- nombre, así no pisan las de garment-photos.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('referente-fotos', 'referente-fotos', false, 10485760, array['image/jpeg', 'image/png', 'image/heic', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "Cada persona ve sus archivos de referentes" on storage.objects;
create policy "Cada persona ve sus archivos de referentes" on storage.objects
  for select to authenticated
  using (bucket_id = 'referente-fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Cada persona sube sus archivos de referentes" on storage.objects;
create policy "Cada persona sube sus archivos de referentes" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'referente-fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Cada persona borra sus archivos de referentes" on storage.objects;
create policy "Cada persona borra sus archivos de referentes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'referente-fotos' and (storage.foldername(name))[1] = (select auth.uid())::text);
