-- Lo que cada persona decide en el mazo de Outfits por color, para que el mazo aprenda (ver
-- src/domain/services/outfitPreferences.ts). Cada swipe es un evento: 'like' (corazón o deslizar a la derecha, que
-- además guarda el outfit) o 'dislike' (X o deslizar a la izquierda). "Deshacer" borra el evento.
-- Cada fila tiene dueño (user_id) y RLS hace que nadie pueda leer, agregar ni borrar las de otro. Los eventos no se
-- editan: no hay política de update. Si esta tabla no existe, la app funciona igual, solo que el mazo no aprende.
-- Al borrar la cuenta, sus eventos se borran solos (on delete cascade).

create table if not exists public.outfit_feedback (
  -- Lo genera la app (uuid v4): así "Deshacer" puede borrar el evento aunque la escritura siga en camino.
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- La combinación exacta: los ids de las prendas ordenados alfabéticamente y unidos con "|".
  outfit_key text not null check (char_length(outfit_key) between 1 and 400),
  -- Los ids de las prendas en orden arriba, abajo y calzado (sin calzado, dos). Son texto y no uuid ni claves foráneas:
  -- en modo local o sqlite las prendas tienen ids propios del teléfono, y borrar una prenda no tiene que fallar por esto.
  garment_ids text[] not null check (cardinality(garment_ids) between 2 and 3),
  -- La regla de color de la idea ('acento', 'neutros', 'complementarios'…); null = no se sabe.
  palette_rule text check (palette_rule is null or char_length(palette_rule) between 1 and 40),
  -- El id del estilo en común ('streetwear', 'old-money'…); null = ninguno.
  shared_style text check (shared_style is null or char_length(shared_style) between 1 and 40),
  value text not null check (value in ('like', 'dislike')),
  created_at timestamptz not null default now()
);

-- La app lee los eventos recientes de cada cuenta, del más nuevo al más viejo.
create index if not exists outfit_feedback_user_created_idx on public.outfit_feedback (user_id, created_at desc);

alter table public.outfit_feedback enable row level security;

-- La app usa la tabla con la sesión de cada persona (rol authenticated); RLS decide qué filas.
grant select, insert, delete on public.outfit_feedback to authenticated;

drop policy if exists "Cada persona ve sus swipes" on public.outfit_feedback;
create policy "Cada persona ve sus swipes" on public.outfit_feedback
  for select to authenticated using ((select auth.uid()) = user_id);

drop policy if exists "Cada persona agrega sus swipes" on public.outfit_feedback;
create policy "Cada persona agrega sus swipes" on public.outfit_feedback
  for insert to authenticated with check ((select auth.uid()) = user_id);

drop policy if exists "Cada persona borra sus swipes" on public.outfit_feedback;
create policy "Cada persona borra sus swipes" on public.outfit_feedback
  for delete to authenticated using ((select auth.uid()) = user_id);
