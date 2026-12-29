/**
 * Qué foto de Wikimedia Commons se puede mostrar y con qué crédito. Sin licencia conocida, o si la licencia obliga a
 * nombrar al autor y no se sabe quién es, no hay foto. Funciones puras: el pedido está en wikimedia.ts.
 */
import type { FotoReferente } from '../../domain/entities/Referente';

/** Un elemento de `imageinfo` de la API de Commons (con iiprop=url|extmetadata|mime). */
export interface ImagenCommons {
  url?: string;
  thumburl?: string;
  descriptionurl?: string;
  mime?: string;
  extmetadata?: Record<string, { value?: unknown } | undefined>;
}

const MAX_AUTOR = 120;
const MAX_LICENCIA = 80;

const ENTIDADES_HTML: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decodificarEntidad(entera: string, nombre: string): string {
  if (!nombre.startsWith('#')) return ENTIDADES_HTML[nombre.toLowerCase()] ?? entera;
  const codigo = /^#x/i.test(nombre) ? parseInt(nombre.slice(2), 16) : Number(nombre.slice(1));
  return Number.isInteger(codigo) && codigo > 0 && codigo <= 0x10ffff ? String.fromCodePoint(codigo) : '';
}

/** Commons manda el autor en HTML. Queda solo el texto que se ve, en una línea y con un tope de largo. */
export function textoPlano(html: unknown, maximo: number): string {
  if (typeof html !== 'string') return '';
  const texto = html
    .replace(/<(\w+)[^>]*display:\s*none[^>]*>[\s\S]*?<\/\1>/gi, ' ') // copias ocultas ("Unknown author" sale dos veces)
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<\/?(?:br|p|div|li|ul|ol|td|tr)\b[^>]*>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, decodificarEntidad)
    .replace(/\s+/g, ' ')
    .trim();
  return texto.length > maximo ? `${texto.slice(0, maximo - 1).trimEnd()}…` : texto;
}

/** La dirección en https y sin los parámetros de seguimiento que agrega Commons; null si no es una dirección. */
function direccionSegura(valor: unknown): URL | null {
  if (typeof valor !== 'string' || valor === '') return null;
  try {
    const url = new URL(valor.replace(/^(?:http:)?\/\//, 'https://'));
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** Una dirección de Wikimedia, sin la parte de después del "?". */
function direccionDeWikimedia(valor: unknown): string | null {
  const url = direccionSegura(valor);
  return url && url.hostname.endsWith('.wikimedia.org') ? `${url.origin}${url.pathname}` : null;
}

export function fotoDeCommons(imagen: ImagenCommons | undefined): FotoReferente | null {
  if (!imagen?.mime?.startsWith('image/')) return null;
  const url = direccionDeWikimedia(imagen.thumburl ?? imagen.url);
  const licencia = textoPlano(imagen.extmetadata?.LicenseShortName?.value, MAX_LICENCIA);
  if (url === null || licencia === '') return null;

  const autor = textoPlano(imagen.extmetadata?.Artist?.value, MAX_AUTOR).replace(
    /^No machine-readable author provided\.\s*(.+?) assumed\b.*$/,
    '$1',
  );
  // Si Commons no aclara que se puede omitir, se toma como que hay que nombrarlo.
  const obligaANombrar = String(imagen.extmetadata?.AttributionRequired?.value ?? 'true').toLowerCase() !== 'false';
  if (autor === '' && obligaANombrar) return null;

  return {
    url,
    autor: autor === '' ? null : autor,
    licencia,
    licenciaUrl: direccionSegura(imagen.extmetadata?.LicenseUrl?.value)?.href ?? null, // el dominio público no tiene
    paginaUrl: direccionDeWikimedia(imagen.descriptionurl),
  };
}
