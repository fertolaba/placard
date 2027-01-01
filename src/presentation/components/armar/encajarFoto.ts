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
