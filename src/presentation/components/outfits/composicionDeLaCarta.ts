import type { Garment, LugarDeAccesorio } from '../../../domain/entities/Garment';
import { lugarDeAccesorio } from '../../../domain/services/accesoriosDelLook';
import type { Cuadro } from '../saved/cuadrosDelCollage';

/** Las medidas de diseño de la zona de fotos: las de abajo están en esta escala. */
export const ANCHO_DE_DISENO = 358;
export const ALTO_DE_DISENO = 350;

export type LugarDeCarta = 'arriba' | 'abajo' | 'calzado' | 'accesorioArriba' | 'accesorioAbajo';
type QueLleva = Record<'calzado' | 'accesorioArriba' | 'accesorioAbajo', boolean>;
export type ComposicionDeCarta = Record<'arriba' | 'abajo', Cuadro> & Partial<Record<LugarDeCarta, Cuadro>>;

const cuadro = (x: number, y: number, ancho: number, alto: number): Cuadro => ({ x, y, ancho, alto });

const ACCESORIO_ARRIBA = cuadro(228, 18, 112, 82);
const ACCESORIO_ABAJO = cuadro(252, 272, 76, 76);

function disenoConCalzado({ accesorioArriba, accesorioAbajo }: QueLleva): Record<'arriba' | 'abajo' | 'calzado', Cuadro> {
  if (!accesorioArriba && !accesorioAbajo) {
    return { arriba: cuadro(12, 20, 202, 206), abajo: cuadro(216, 52, 130, 172), calzado: cuadro(56, 234, 246, 116) };
  }
  const arriba = cuadro(10, 14, 204, 200);
  // Sin el de arriba, lo de abajo sube a su lugar y el calzado se estira hasta el accesorio.
  if (!accesorioArriba) return { arriba, abajo: cuadro(216, 52, 130, 172), calzado: cuadro(18, 226, 228, 122) };
  // Sin el de abajo, el calzado se agranda y se centra.
  if (!accesorioAbajo) return { arriba, abajo: cuadro(216, 108, 130, 140), calzado: cuadro(62, 250, 234, 100) };
  return { arriba, abajo: cuadro(216, 108, 130, 158), calzado: cuadro(18, 226, 196, 122) };
}

/** Las dos prendas crecen y quedan centradas en el alto; lo de abajo ocupa lo que le dejan los accesorios. */
function disenoSinCalzado({ accesorioArriba, accesorioAbajo }: QueLleva): Record<'arriba' | 'abajo', Cuadro> {
  const desde = accesorioArriba ? 108 : accesorioAbajo ? 52 : 40;
  const hasta = accesorioAbajo ? 266 : accesorioArriba ? 332 : 310;
  return { arriba: cuadro(10, 50, 204, 250), abajo: cuadro(216, desde, 130, hasta - desde) };
}

/**
 * Dónde va cada foto de la carta del mazo, como en una página de revista. Los cuadros nunca se pisan ni se salen: cada foto lleva detrás
 * el color del lienzo y taparía a la otra. Toda la composición se achica o se agranda pareja, centrada a lo ancho.
 */
export function composicionDeLaCarta(ancho: number, alto: number, lleva: QueLleva): ComposicionDeCarta {
  const escala = Math.min(ancho / ANCHO_DE_DISENO, alto / ALTO_DE_DISENO);
  const margen = (ancho - ANCHO_DE_DISENO * escala) / 2;
  // Se redondean los bordes y no los tamaños: dos cuadros que no se pisan en el diseño tampoco se pisan acá.
  const aEscala = ({ x, y, ancho: w, alto: h }: Cuadro): Cuadro => {
    const [izquierda, arriba] = [Math.round(margen + x * escala), Math.round(y * escala)];
    return { x: izquierda, y: arriba, ancho: Math.round(margen + (x + w) * escala) - izquierda, alto: Math.round((y + h) * escala) - arriba };
  };
  const diseno: ComposicionDeCarta = {
    ...(lleva.calzado ? disenoConCalzado(lleva) : disenoSinCalzado(lleva)),
    ...(lleva.accesorioArriba ? { accesorioArriba: ACCESORIO_ARRIBA } : {}),
    ...(lleva.accesorioAbajo ? { accesorioAbajo: ACCESORIO_ABAJO } : {}),
  };
  return Object.fromEntries(Object.entries(diseno).map(([lugar, uno]) => [lugar, aEscala(uno)])) as ComposicionDeCarta;
}

const VA_ARRIBA: Record<LugarDeAccesorio, boolean> = { cabeza: true, lentes: true, medias: false, bolso: false };

/** Gorra y lentes van arriba; medias y bolso, abajo. Si los dos son del mismo lugar, el segundo usa el otro. Entran dos. */
export function ubicarAccesorios(accesorios: readonly Garment[]): Record<'accesorioArriba' | 'accesorioAbajo', Garment | null> {
  const lugares: { arriba: Garment | null; abajo: Garment | null } = { arriba: null, abajo: null };
  for (const accesorio of accesorios.slice(0, 2)) {
    const lugar = lugarDeAccesorio(accesorio);
    const [suyo, otro] = lugar !== null && VA_ARRIBA[lugar] ? (['arriba', 'abajo'] as const) : (['abajo', 'arriba'] as const);
    lugares[lugares[suyo] === null ? suyo : otro] = accesorio;
  }
  return { accesorioArriba: lugares.arriba, accesorioAbajo: lugares.abajo };
}
