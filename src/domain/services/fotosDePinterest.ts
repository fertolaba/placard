/** Pinterest publica cada imagen en varios tamaños, que cambian solo en esta parte de la dirección. */
const CHICA_DE_PINTEREST = /^https:\/\/i\.pinimg\.com\/236x\//;
const MEDIANA_DE_PINTEREST = 'https://i.pinimg.com/736x/';

/**
 * La misma imagen en un tamaño que se ve mucho mejor y pesa bastante menos que la original. null = esa miniatura no es la de
 * Pinterest: no hay mediana. Lo usan la app (la tarjeta) y la función (lo que mira la IA).
 */
export const medianaDePinterest = (miniatura: string): string | null =>
  CHICA_DE_PINTEREST.test(miniatura) ? miniatura.replace(CHICA_DE_PINTEREST, MEDIANA_DE_PINTEREST) : null;
