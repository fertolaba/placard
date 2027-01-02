import type { RectanguloDePrenda } from '../../../domain/services/FondoDeFoto';
import type { Orientacion } from '../../../domain/services/orientacion';

/** El tamaño de una foto entera y sin estirar, sin las franjas que deja "contain". `proporcion` = ancho ÷ alto. */
function entera(ancho: number, alto: number, proporcion: number) {
  const width = Math.min(ancho, alto * proporcion);
  return { width, height: width / proporcion };
}

/**
 * Cómo entra una foto en su cuadro con esa orientación: el lugar que ocupa y qué hacerle a la imagen, que se dibuja siempre del tamaño del
 * cuadro y sin girar para que no se vuelva a cargar. Acostada, además se agranda o se achica hasta entrar justo. Si todavía no se sabe la
 * proporción ocupa todo el cuadro, y se supone cuadrada: así sale la cámara.
 */
export function encajarFoto(ancho: number, alto: number, proporcion: number | undefined, { espejada, giros }: Orientacion) {
  const acostada = giros % 2 === 1;
  const sinGirar = entera(ancho, alto, proporcion ?? 1);
  const seVe = proporcion === undefined ? { width: ancho, height: alto } : entera(ancho, alto, acostada ? 1 / proporcion : proporcion);
  const scale = acostada && proporcion !== undefined ? seVe.height / sinGirar.width : 1;
  return {
    ...seVe,
    // React Native las aplica de atrás para adelante: primero espeja y después gira.
    transform: [{ scale }, { rotate: `${giros * 90}deg` }, { scaleX: espejada ? -1 : 1 }],
  };
}

/** Alrededor de la prenda queda esta parte de la foto: la medida es aproximada. */
const MARGEN_DE_PRENDA = 0.03;

/** Dónde queda la prenda en la foto ya espejada y girada, con su margen y sin salirse. */
function comoSeVe({ x, y, ancho, alto }: RectanguloDePrenda, { espejada, giros }: Orientacion): RectanguloDePrenda {
  const [desdeX, desdeY] = [Math.max(0, x - MARGEN_DE_PRENDA), Math.max(0, y - MARGEN_DE_PRENDA)];
  const [hastaX, hastaY] = [Math.min(1, x + ancho + MARGEN_DE_PRENDA), Math.min(1, y + alto + MARGEN_DE_PRENDA)];
  let prenda = { x: espejada ? 1 - hastaX : desdeX, y: desdeY, ancho: hastaX - desdeX, alto: hastaY - desdeY };
  for (let i = 0; i < giros; i++) prenda = { x: 1 - prenda.y - prenda.alto, y: prenda.x, ancho: prenda.alto, alto: prenda.ancho };
  return prenda;
}

/**
 * Como `encajarFoto`, pero lo que entra justo y centrado es la prenda y no la foto: el aire de alrededor puede quedar afuera del cuadro. La
 * imagen se dibuja igual, del tamaño del cuadro y centrada en él.
 */
export function encajarPrenda(ancho: number, alto: number, proporcion: number, orientacion: Orientacion, medida: RectanguloDePrenda) {
  const acostada = orientacion.giros % 2 === 1;
  const prenda = comoSeVe(medida, orientacion);
  const seVe = acostada ? 1 / proporcion : proporcion;
  const height = Math.min(alto / prenda.alto, ancho / (prenda.ancho * seVe));
  const width = height * seVe;
  const sinGirar = entera(ancho, alto, proporcion);
  return {
    translateX: (0.5 - prenda.x - prenda.ancho / 2) * width,
    translateY: (0.5 - prenda.y - prenda.alto / 2) * height,
    scale: height / (acostada ? sinGirar.width : sinGirar.height),
  };
}
