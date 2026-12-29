-- Las fotos de "Looks" de los referentes del buscador pasan a salir de la web, y cada cuenta puede ocultar las que no le
-- gustan. Se guardan solo direcciones y textos: ninguna imagen.
--
--   referentes_catalogo            dos columnas nuevas con los looks. Se buscan una sola vez por persona y los ven todos.
--                                  Se van las dos anteriores, que tenían solo fotos de Wikimedia Commons.
--   referente_busquedas_fotos      lo que encontró el buscador de fotos, antes de que la IA elija. La app no entra.
--   user_referente_fotos_ocultas   qué fotos ocultó cada cuenta. Cada una ve y toca solo las suyas.
--
-- Va después de 20261228000000_referentes.sql, se haya corrido o no 20261228010000_referentes_looks.sql. No toca prendas,
-- perfiles, outfits guardados, los referentes sumados ni las fotos propias. Las fichas ya guardadas quedan como están y se
-- completan la próxima vez que alguien las abre. Si falta, todo funciona igual, sin fotos.
--
-- Se puede correr más de una vez. Si algún día se vuelve a correr 20261228010000, después hay que correr este de nuevo:
-- aquel cambia los permisos de la función.

-- 1. Los looks de cada ficha -----------------------------------------------------------------------------------------

-- null = todavía no se buscaron. [] = se buscaron y ninguna sirve. En orden, la mejor primero (ver LookReferente en la app):
-- [{"url":"https://…","miniatura":"https://…","paginaUrl":"https://…","sitio":"Pinterest"}]
alter table public.referentes_catalogo add column if not exists looks_web jsonb;

-- Cuándo se puede volver a buscar. null = ya. La función lo usa para dos cosas:
--   hasta 2 minutos adelante   alguien los está eligiendo ahora (así dos pedidos a la vez no gastan dos búsquedas)
--   más adelante               falló: se prueba al otro día. Para no esperar, se puede volver a null a mano.
alter table public.referentes_catalogo add column if not exists looks_web_proximo_intento timestamptz;

-- El "case" evita contar los elementos de algo que no es una lista, que daría error.
alter table public.referentes_catalogo drop constraint if exists referentes_catalogo_looks_web_validos;
alter table public.referentes_catalogo add constraint referentes_catalogo_looks_web_validos check (
  looks_web is null
  or case when jsonb_typeof(looks_web) = 'array' then jsonb_array_length(looks_web) <= 12 else false end
);

-- Las de Commons ya no se usan.
alter table public.referentes_catalogo drop constraint if exists referentes_catalogo_looks_validos;
alter table public.referentes_catalogo drop column if exists looks;
alter table public.referentes_catalogo drop column if exists looks_proximo_intento;

-- La función puede completar los looks de una ficha guardada y rehacer lo que sale de esas fotos. Nunca el id, el nombre,
-- el género ni la foto de perfil, que son de Wikidata. La app sigue como estaba, solo con permiso de lectura.
revoke update on table public.referentes_catalogo from service_role;
grant update (
  looks_web, looks_web_proximo_intento,
  descripcion, estilo, estilos, paleta, cortes, prendas, claves,
  formalidad, formalidad_min, formalidad_max, tolerancia_estampas, confianza
) on table public.referentes_catalogo to service_role;

-- 2. Lo que encontró el buscador de fotos ----------------------------------------------------------------------------

-- Cada búsqueda gasta cupo. Se guarda antes de preguntarle a la IA: si la IA falla, el próximo intento usa esto.
create table if not exists public.referente_busquedas_fotos (
  -- Sin clave foránea: se escribe antes de que exista la ficha.
  wikidata_id text primary key check (wikidata_id ~ '^Q[1-9][0-9]*$' and char_length(wikidata_id) <= 13),
  -- Como los looks, y además el título de cada foto.
  candidatas jsonb not null check (
    case when jsonb_typeof(candidatas) = 'array' then jsonb_array_length(candidatas) <= 100 else false end
  ),
  -- Las miniaturas del buscador vencen al mes: pasados 25 días, la función busca de nuevo.
  created_at timestamptz not null default now()
);

-- RLS activado y sin ninguna política, a propósito: desde la app no se puede leer ni escribir. Solo la función.
alter table public.referente_busquedas_fotos enable row level security;

revoke all on table public.referente_busquedas_fotos from anon, authenticated;
grant select, insert, update on table public.referente_busquedas_fotos to service_role;

-- 3. Las fotos que ocultó cada cuenta --------------------------------------------------------------------------------

create table if not exists public.user_referente_fotos_ocultas (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- Sin clave foránea, igual que en user_referente_fotos.
  referente_id text not null check (
    referente_id ~ '^(Q[1-9][0-9]*|[a-z0-9]+(-[a-z0-9]+)*)$' and char_length(referente_id) <= 60
  ),
  -- La dirección es la que identifica a la foto. El tope es porque forma parte de la clave.
  foto_url text not null check (foto_url ~ '^https://' and char_length(foto_url) <= 1000),
  created_at timestamptz not null default now(),
  -- La clave compuesta evita repetidas y sirve de índice para leer las de una cuenta en una ficha.
  primary key (user_id, referente_id, foto_url)
);

alter table public.user_referente_fotos_ocultas enable row level security;

-- Se oculta o se vuelve a mostrar, no se edita: no hay permiso ni política de update. La función no usa esta tabla.
revoke all on table public.user_referente_fotos_ocultas from anon, authenticated;
grant select, insert, delete on table public.user_referente_fotos_ocultas to authenticated;

drop policy if exists "Cada persona ve las fotos que ocultó" on public.user_referente_fotos_ocultas;
create policy "Cada persona ve las fotos que ocultó" on public.user_referente_fotos_ocultas
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Cada persona oculta fotos para sí misma" on public.user_referente_fotos_ocultas;
create policy "Cada persona oculta fotos para sí misma" on public.user_referente_fotos_ocultas
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Cada persona vuelve a mostrar sus fotos ocultas" on public.user_referente_fotos_ocultas;
create policy "Cada persona vuelve a mostrar sus fotos ocultas" on public.user_referente_fotos_ocultas
  for delete to authenticated using ((select auth.uid()) = user_id);
