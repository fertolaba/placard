-- Accesorios: la categoría "accesorio" y sus 8 subtipos. No cambia ni borra ninguna prenda: las dos listas solo suman valores.
-- Son las de la app (GARMENT_CATEGORIES y GARMENT_SUBTIPOS en src/domain/entities/Garment.ts).
-- Se puede correr más de una vez.

alter table public.garments drop constraint if exists garments_category_check;
alter table public.garments
  add constraint garments_category_check
  check (category in ('arriba', 'top', 'abajo', 'pollera', 'calzado', 'accesorio'));

alter table public.garments drop constraint if exists garments_subtipo_check;
alter table public.garments
  add constraint garments_subtipo_check
  check (subtipo is null or subtipo in (
    'remera', 'musculosa', 'camiseta_deportiva', 'camisa', 'chomba', 'sweater', 'buzo', 'buzo_con_capucha', 'campera_bomber',
    'campera_de_cuero', 'campera_de_jean', 'campera_puffer', 'campera_deportiva', 'rompeviento', 'campera_universitaria',
    'blazer', 'tapado', 'piloto', 'chaleco',
    'top_de_tiras', 'crop_top', 'strapless', 'corset', 'body', 'top_deportivo',
    'jean', 'pantalon_de_vestir', 'chino', 'cargo', 'jogger', 'pantalon_deportivo', 'short', 'bermuda', 'calza',
    'pollera_corta', 'pollera_midi', 'pollera_larga', 'pollera_short',
    'zapatilla', 'zapato', 'mocasin', 'borcego', 'bota', 'sandalia', 'botin',
    'gorra', 'piluso', 'gorro', 'lentes', 'medias', 'bolso', 'rinonera', 'mochila'
  ));
