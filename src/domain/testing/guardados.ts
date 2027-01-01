import type { Garment } from '../entities/Garment';
import type { SavedOutfit } from '../entities/SavedOutfit';
import { placares } from './catorcePrendas';

/** 71 guardados, y a 54 se les borraron todas las prendas. Los usan las pruebas de la cuenta y las de la limpieza. */

export const PLACARD: Garment[] = placares[0].wardrobe;
const deCategoria = (category: Garment['category']) => PLACARD.filter((garment) => garment.category === category).map(({ id }) => id);
const [REMERAS, BERMUDAS, ZAPATILLAS] = [deCategoria('arriba'), deCategoria('abajo'), deCategoria('calzado')];

/** De dónde salió cada uno: el mazo, "Por estilo", "Armá tu outfit" o "Recreá este look". */
const ORIGENES: Omit<SavedOutfit, 'id' | 'garmentIds'>[] = [
  { styleId: null, title: 'Base neutra' },
  { styleId: 'techwear' },
  { styleId: null, title: 'Para el sábado', propioDesde: '2026-12-01T10:00:00.000Z' },
  { styleId: null, referente: 'Central Cee' },
];

/** Todos distintos. Dos están incompletos: a uno le falta una prenda, y al otro, dos. */
const VIVOS: SavedOutfit[] = Array.from({ length: 17 }, (_, i) => {
  const prendas = [REMERAS[i % 6], BERMUDAS[i % 2], ZAPATILLAS[Math.floor(i / 6)]];
  if (i === 5) prendas[0] = 'borrada-remera';
  if (i === 9) prendas.splice(1, 2, 'borrada-bermuda', 'borrada-zapatilla');
  return { id: `vivo-${i}`, garmentIds: prendas, ...ORIGENES[i % 4] };
});
export const INCOMPLETOS = ['vivo-5', 'vivo-9'];

/** Mezclados: uno de cada cuatro es de los que quedan, y el primero no. */
export const SETENTA_Y_UNO: SavedOutfit[] = Array.from({ length: 71 }, (_, i) =>
  i % 4 === 3
    ? VIVOS[(i - 3) / 4]
    : { id: `sin-prendas-${i}`, garmentIds: [`borrada-arriba-${i}`, `borrada-abajo-${i}`], ...ORIGENES[i % 4 === 2 ? 3 : i % 3] },
);
/** Los que tienen que quedar, en el mismo orden. */
export const DIECISIETE = VIVOS;
