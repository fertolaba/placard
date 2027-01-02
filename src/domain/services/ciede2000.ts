import type { Lab } from './colorDetection';

const RAD = Math.PI / 180;
const POW25_7 = 25 ** 7;

const sen = (grados: number) => Math.sin(grados * RAD);
const cos = (grados: number) => Math.cos(grados * RAD);
/** Cuánto pesa el croma: entre 0 (un gris) y 1 (un color muy vivo). */
const pesoDelCroma = (croma: number) => Math.sqrt(croma ** 7 / (croma ** 7 + POW25_7));

/** El tono en grados, de 0 a 360. Un gris no tiene: 0. */
function tono(b: number, a: number): number {
  if (a === 0 && b === 0) return 0;
  const grados = Math.atan2(b, a) / RAD;
  return grados < 0 ? grados + 360 : grados;
}

/**
 * La diferencia entre dos colores como la ve el ojo (CIEDE2000, con los pesos en 1). Es la fórmula de Sharma, Wu y Dalal, "The CIEDE2000
 * Color-Difference Formula" (2005). Más precisa que la distancia directa en CIELAB, sobre todo en los azules y en los grises.
 */
export function ciede2000([l1, a1, b1]: Lab, [l2, a2, b2]: Lab): number {
  // A los colores apagados se les estira el eje rojo-verde.
  const g = 1 + 0.5 * (1 - pesoDelCroma((Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2));
  const [c1, c2] = [Math.hypot(a1 * g, b1), Math.hypot(a2 * g, b2)];
  const [h1, h2] = [tono(b1, a1 * g), tono(b2, a2 * g)];
  const conGris = c1 * c2 === 0;

  // El tono da la vuelta en 360: la diferencia y el promedio van por el lado más corto.
  const lejos = Math.abs(h2 - h1) > 180;
  const dh = conGris ? 0 : lejos ? h2 - h1 + (h2 > h1 ? -360 : 360) : h2 - h1;
  const suma = h1 + h2;
  const h = conGris ? suma : lejos ? (suma + (suma < 360 ? 360 : -360)) / 2 : suma / 2;

  const dL = l2 - l1;
  const dC = c2 - c1;
  const dH = 2 * Math.sqrt(c1 * c2) * sen(dh / 2);
  const l = ((l1 + l2) / 2 - 50) ** 2;
  const c = (c1 + c2) / 2;

  const t = 1 - 0.17 * cos(h - 30) + 0.24 * cos(2 * h) + 0.32 * cos(3 * h + 6) - 0.2 * cos(4 * h - 63);
  const enL = dL / (1 + (0.015 * l) / Math.sqrt(20 + l));
  const enC = dC / (1 + 0.045 * c);
  const enH = dH / (1 + 0.015 * c * t);
  const giro = -2 * pesoDelCroma(c) * sen(60 * Math.exp(-(((h - 275) / 25) ** 2)));
  return Math.sqrt(enL ** 2 + enC ** 2 + enH ** 2 + giro * enC * enH);
}
