-- Qué prenda es exactamente (subtipo) y de qué tela (material). Los completa la IA y se pueden editar.
-- Las dos columnas son opcionales: las prendas que ya existían quedan en null, que quiere decir "no se sabe". Se completan
-- desde Perfil o a mano. Las listas son las de la app (GARMENT_SUBTIPOS y MATERIALES en src/domain/entities/Garment.ts).
-- Que el subtipo sea de la categoría lo controla la app: si lo exigiera la base, una versión vieja de la app, que no conoce
-- la columna, no podría cambiarle la categoría a una prenda.
-- Se puede correr más de una vez.

alter table public.garments add column if not exists subtipo text;
alter table public.garments add column if not exists material text;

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
    'zapatilla', 'zapato', 'mocasin', 'borcego', 'bota', 'sandalia', 'botin'
  ));

alter table public.garments drop constraint if exists garments_material_check;
alter table public.garments
  add constraint garments_material_check
  check (material is null or material in (
    'cuero', 'gamuza', 'jean', 'algodon', 'frisa', 'punto', 'lana', 'tecnico', 'corderoy', 'satinado', 'sastrero', 'lona'
  ));
