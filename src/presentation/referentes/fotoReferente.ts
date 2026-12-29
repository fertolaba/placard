import type { FotoReferente } from '../../domain/entities/Referente';

/** Una dirección que se puede abrir (solo https); null = no se muestra como link. */
export function enlaceSeguro(url: string | null): string | null {
  return url !== null && /^https:\/\//i.test(url) ? url : null;
}

const FOTO_DE_WIKIMEDIA = /^https:\/\/([a-z0-9-]+\.)*wikimedia\.org\//i;

/** La foto que llega como parámetro de la ruta: cualquiera puede armar un link a la app, así que solo vale una de Wikimedia. */
export function fotoDeParametro(foto: unknown): string | null {
  return typeof foto === 'string' && FOTO_DE_WIKIMEDIA.test(foto) ? foto : null;
}

export interface CreditoFoto {
  autor: string;
  autorUrl: string | null;
  licencia: string;
  licenciaUrl: string | null;
}

/** Lo que la licencia obliga a mostrar junto a la foto. Sin link propio, la licencia lleva a la página de la foto. */
export function creditoDeFoto({ autor, licencia, licenciaUrl, paginaUrl }: FotoReferente): CreditoFoto {
  const pagina = enlaceSeguro(paginaUrl);
  return {
    autor: autor?.trim() || 'Wikimedia Commons',
    autorUrl: pagina,
    licencia: /^public domain/i.test(licencia) ? 'Dominio público' : licencia,
    licenciaUrl: enlaceSeguro(licenciaUrl) ?? pagina,
  };
}
