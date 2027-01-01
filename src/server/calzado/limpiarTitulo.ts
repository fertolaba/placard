/**
 * Deja el título de una publicación en la marca y el modelo: "Zapatillas Nike Dunk Low SB 'Rodeo' HF3058-300 US 9 | Tienda" → "Nike SB
 * Dunk Low Rodeo". El título lo escribe un tercero: se lee como una lista de palabras, nunca como una frase con algo para hacer.
 */
import { recortarPorPalabra } from '../../domain/services/modeloDeCalzado';
import {
  ALTURAS_DE_CALZADO,
  claveDeTitulo,
  COLORES_DE_TITULO,
  LINEAS_QUE_VAN_CON_COLOR,
  MARCA_DE_LINEA,
  MARCA_ESCRITA,
  MATICES_DE_TITULO,
  MAX_PALABRAS_DE_MARCA,
  NO_ALCANZAN_SOLAS,
  PALABRAS_QUE_SOBRAN,
  SIGUEN_A_UN_COLOR,
  SOBRAN_SALVO_EN,
  TONOS_DE_POCOS_COLORES,
  VAN_EN_MAYUSCULAS,
} from './palabrasDeTitulos';

/** Una palabra del título. `clave` es para comparar ("gel1130") y `forma`, para mostrar ("Gel-1130"). La marca es una sola, la primera. */
export interface PalabraDeTitulo {
  clave: string;
  forma: string;
}

const MAX_LETRAS_DE_TITULO = 200;
/** Una más larga no es una palabra. Con este tope y las marcas de la lista, la marca y una palabra más siempre entran en el nombre. */
const MAX_LETRAS_DE_PALABRA = 18;
const MAX_PALABRAS_DE_TITULO = 12;
/** Un título con tantas marcas es una lista para aparecer en cualquier búsqueda. */
const MARCAS_DE_UNA_LISTA = 3;

// Lo que se saca antes de separar en palabras ------------------------------------------------------------------------

const NUMERO = String.raw`\d{1,2}(?:[.,]\d{1,2})?(?!\d)`;
const PAIS_DEL_TALLE = '(?:us|usa|uk|eur?|arg?|br|fr|it|jp|mx|cm)';
const DE_QUIEN_ES_EL_TALLE = String.raw`(?:men'?s?|women'?s?|wmns|gs|ps|td|youth|kids?|hombre|mujer|[mwyc])`;
const PALABRA_TALLE = String.raw`(?:talles?|tallas?|sizes?|sz|taille|pointure|gr(?:ö|o)(?:ß|ss)e|taglia|numero|nro)`;
const MONEDA = String.raw`(?:us\$|u\$s|ar\$|r\$|mx\$|[$€£¥₩]|\b(?:usd|ars|gbp|mxn|clp|brl|cad|aud)\b)`;
const TIENDAS_DE_DOS_PALABRAS =
  /\b(?:mercado ?libre|foot ?locker|finish ?line|jd sports|flight ?club|kicks ?crew|sneaker ?news|nice ?kicks|stadium ?goods|stock x)\b/gi;

const CON_NUMEROS_QUE_SOBRAN: readonly RegExp[] = [
  new RegExp(String.raw`${MONEDA}\s*\d[\d.,]*`, 'gi'),
  new RegExp(String.raw`\b${PALABRA_TALLE}\b\.?\s*:?\s*(?:${PAIS_DEL_TALLE}\s*)?(?:${DE_QUIEN_ES_EL_TALLE}\s*)?${NUMERO}`, 'gi'),
  new RegExp(String.raw`\b${PAIS_DEL_TALLE}\s*(?:${DE_QUIEN_ES_EL_TALLE}\s*)?${NUMERO}(?:\s*[-/]\s*${NUMERO})?`, 'gi'),
  /\b\d[\d.,]*\s*(?:[€£¥₩]|円|元|(?:usd|ars|eur|gbp|pesos|dolares|dollars|euros?)\b)/gi, // después de "EUR 42", que es un talle
  /\b\d+\s*(?:%(?:\s*off)?|cuotas\b)/gi,
  new RegExp(String.raw`\b${NUMERO}\s*${PAIS_DEL_TALLE}\b`, 'gi'),
  // "Men's 10", "10.5M", "7Y". Del 3 al 18: "Women's 97" puede ser unas Air Max.
  new RegExp(String.raw`\b(?:men'?s?|women'?s?|wmns|gs|youth|kids?|hombre|mujer)\s*(?:[3-9]|1[0-8])(?:[.,]5)?(?![\d.]|[ -]?in)`, 'gi'),
  /\b\d{1,2}(?:[.,]5)?[mwyc]\b/gi,
  /\b\d{1,2}[.,]5\b/g,
  /\b\d{1,2}[ -]?(?:eye(?:let)?|ojal|ojale|hole)s?\b/gi, // "1460 8-Eye Boot"
];

/** Un guión que es parte del nombre. Los demás separan palabras. */
const GUION = '\u2011';
/** Lo mismo con un espacio: son dos palabras del nombre que sueltas no dicen nada, o sobran. */
const UNION = '\u2060';
/** El mismo modelo escrito de otra forma. */
const VARIANTES: readonly (readonly [RegExp, string])[] = [
  [/\bnew ?balance\b/gi, 'New Balance'],
  [/\bnb(?=[ -]?\d{3})/gi, 'New Balance '],
  [/\b(?:dr|doc)'?s?\.? ?marten'?s?\b/gi, 'Dr. Martens'],
  [/\bon running\b/gi, 'OnRunning'],
  [/\bon (?=cloud|the roger)/gi, 'OnRunning '],
  [/\b(?:air ?force ?(?:1|one)|af ?-?1)\b/gi, 'Air Force 1'],
  [/\bair[ -]?max\b/gi, 'Air Max'],
  [/\b(?:air jordan|jordan|aj)[ -]?(?=\d{1,2}\b)/gi, 'Jordan '],
  [/\bchuck ?70s?\b/gi, 'Chuck 70'],
  [/\bultra[ -]boost\b/gi, 'Ultraboost'],
  [/\b(dunk|samba|gazelle|jordan|chuck|superstar)s\b/gi, '$1'],
  [/\bhi(?:gh)?(?:[ -]?tops?)?\b/gi, 'High'],
  [/\b(low|mid)[ -]?tops?\b/gi, '$1'],
  [/\bsk8?[ -]?high\b/gi, `Sk8${GUION}Hi`],
  [/\bslip[ -]?on\b/gi, `Slip${GUION}On`],
  [/\b(\d{1,2})(?:[ -]?inch(?:es)?|-?in)\b/gi, `$1${GUION}Inch`],
  [/\bgel(?:[ -](?=[a-z\d])|(?=\d))/gi, `Gel${GUION}`],
  [/\b(gt|xt|mt)[ -]?(?=\d)/gi, `$1${GUION}`],
  [/\brs[ -]?x\b/gi, `RS${GUION}X`],
  [/\bgore[ -]?tex\b/gi, 'GTX'],
  [/\b(zx|sl|eqt)-?(?=\d)/gi, '$1 '],
  [/\bp[ -]?6000\b/gi, `P${GUION}6000`],
  [/\bfree (run|rn|\d\.0)\b/gi, `Free${UNION}$1`], // "free shipping" no
  [/\btriple[ -]?s\b/gi, `Triple${UNION}S`],
  [/\bdesert boots?\b/gi, `Desert${UNION}Boot`],
  [/\b(grand|vl) court\b/gi, `$1${UNION}Court`],
  [/\blost (?:and|&|n) found\b/gi, `Lost${UNION}and${UNION}Found`],
  [/\bwhat the\b/gi, `What${UNION}The`],
];

/** "990 v6" y "990v6" son lo mismo. Las Yeezy lo llevan separado. */
const unirVersion = (texto: string): string =>
  texto.replace(/\b(\d{3,4}) ?v ?(\d{1,2})\b/gi, /yeezy|adidas/i.test(texto) ? '$1 V$2' : '$1v$2');

/** "ebay.com.ar" y "ebay.co.uk" son "ebay". */
export function nombreDelSitio(sitio: string): string {
  const partes = sitio.toLowerCase().split('.');
  if (partes.length > 1) partes.pop();
  if (partes.length > 1 && /^(?:com?|net|org?|ne|gob|gov|edu|ac)$/.test(partes[partes.length - 1])) partes.pop();
  return partes[partes.length - 1];
}

const MARCAS_PEGADAS = new Set([...MARCA_ESCRITA.keys()].map((marca) => marca.replaceAll(' ', '')));

/** Saca lo que va después de "|", "–" o " - " cuando es el nombre de la tienda. En la web de una marca puede ser la marca: queda. */
function sinLaTienda(titulo: string, sitio: string): string {
  const tienda = claveDeTitulo(nombreDelSitio(sitio));
  const tramos = titulo.split(/\s*[|•·»–—]\s*|\s+-\s+/);
  const esLaTienda = (tramo: string) => {
    const clave = claveDeTitulo(tramo);
    return clave.length > 2 && !MARCAS_PEGADAS.has(clave) && (tienda.startsWith(clave) || (tienda.length > 2 && clave.startsWith(tienda)));
  };
  return MARCAS_PEGADAS.has(tienda) || tramos.length === 1 ? tramos.join(' ') : tramos.filter((tramo) => !esLaTienda(tramo)).join(' ');
}

function prepararTitulo(titulo: string, sitio: string): string {
  const legible = recortarPorPalabra(titulo, MAX_LETRAS_DE_TITULO)
    .replace(/&amp;/g, '&')
    .replace(/&(?:#\d+|\w+);|[™®©℠\u2060]/g, ' ')
    .replace(/½/g, '.5')
    .normalize('NFKC') // las letras anchas de los títulos japoneses
    .replace(/[‘’‛′´`]/g, "'")
    .replace(/\S*\.{3,}/g, ' '); // cortado por la mitad de una palabra: "Nike SB Dunk Low Rod..."
  const sinNumeros = CON_NUMEROS_QUE_SOBRAN.reduce((texto, patron) => texto.replace(patron, ' '), sinLaTienda(legible, sitio));
  const conVariantes = VARIANTES.reduce(
    (texto, [patron, comoVa]) => texto.replace(patron, comoVa),
    sinNumeros.replace(TIENDAS_DE_DOS_PALABRAS, ' ').replace(/\s+/g, ' '),
  );
  return unirVersion(conVariantes);
}

// Palabras ---------------------------------------------------------------------------------------------------------

/** Letras latinas y números. El apóstrofo, el punto y el guión solo si están adentro; el de un año, adelante: "'07". */
const PALABRA_DE_TITULO = /'\d{2}(?!\d)|[\p{Script=Latin}\d]+(?:['.\u2011\u2060][\p{Script=Latin}\d]+)*/gu;

/** "HF3058", "GW2871", "1201A255", "M990GL6", "VN0A38G1", "162050C", "555088". Un modelo tiene menos: "1130", "990v6", "2002R". */
function esCodigoDeProducto(palabra: string): boolean {
  if (palabra.includes(GUION) || palabra.includes(UNION)) return false;
  const clave = claveDeTitulo(palabra);
  const numeros = clave.replace(/\D/g, '').length;
  if (numeros === clave.length) return numeros >= 5;
  if (/^\d{3,4}(?:[a-z]|v\d{1,2})$/.test(clave)) return false;
  return numeros >= 4 || /^[a-z]{1,3}\d{3,4}[a-z]/.test(clave) || /^vn\d\w{5,}$/.test(clave);
}

function sacarCodigos(texto: string): string[] {
  const quedan: string[] = [];
  let codigo = ''; // el de recién: puede seguir con el color, "HF3058-300" o "DD1391 100"
  for (const encontrada of texto.matchAll(PALABRA_DE_TITULO)) {
    const [palabra] = encontrada;
    const pegada = texto[encontrada.index - 1] === '-';
    const esElColor = codigo !== '' && (pegada || (/^\d{3}$/.test(palabra) && /^(?:[a-z]{2}\d{4}|\d{5,})$/i.test(codigo)));
    codigo = !esElColor && esCodigoDeProducto(palabra) ? palabra : '';
    if (!esElColor && codigo === '' && palabra.length <= MAX_LETRAS_DE_PALABRA) quedan.push(palabra);
  }
  return quedan;
}

/** En los códigos cortos de New Balance está el modelo: "M990v6", "U9060", "BB550". */
const sinLetrasDeTalle = (palabra: string): string => palabra.replace(/^(?:[muwbgp][a-z]?)(\d{3,4}(?:r|v\d{1,2})?)$/i, '$1');

function escribir(palabra: string): string {
  if (palabra.includes(UNION)) return palabra.split(UNION).map((parte) => (parte === 'and' ? parte : escribir(parte))).join(' ');
  if (palabra.includes(GUION)) return palabra.split(GUION).map(escribir).join('-');
  const clave = claveDeTitulo(palabra);
  if (/^\d0s$/.test(clave)) return clave; // "Campus 00s"
  if (VAN_EN_MAYUSCULAS.has(clave) || /^(?:v\d+|\d+[a-z]|[a-z]\d+|[a-z]{2}\.\d+)$/i.test(palabra)) return palabra.toUpperCase();
  if (/^\d/.test(palabra)) return palabra.toLowerCase();
  if (/\p{Ll}/u.test(palabra) && /.\p{Lu}/u.test(palabra)) return palabra; // "adiFOM"
  return palabra.charAt(0).toUpperCase() + palabra.slice(1).toLowerCase();
}

// Marca ------------------------------------------------------------------------------------------------------------

interface MarcaEnTitulo {
  marca: string;
  desde: number;
  largo: number;
}

/** Las marcas que nombra, en orden. Entre dos que empiezan igual, la más larga. */
function marcasDe(claves: readonly string[]): MarcaEnTitulo[] {
  const marcas: MarcaEnTitulo[] = [];
  for (let desde = 0; desde < claves.length; desde += 1) {
    for (let largo = Math.min(MAX_PALABRAS_DE_MARCA, claves.length - desde); largo > 0; largo -= 1) {
      const marca = MARCA_ESCRITA.get(claves.slice(desde, desde + largo).join(' '));
      if (!marca) continue;
      marcas.push({ marca, desde, largo });
      desde += largo - 1;
      break;
    }
  }
  return marcas;
}

/** La marca del calzado: la primera que se nombra, salvo que sea unas "Nike Air Jordan". Sin ninguna, la que delata la línea. */
function marcaDelCalzado(claves: readonly string[], marcas: readonly MarcaEnTitulo[]): MarcaEnTitulo | null {
  if (marcas.length > 0) return (marcas[0].marca === 'Nike' && marcas.find(({ marca }) => marca === 'Jordan')) || marcas[0];
  const todas = ` ${claves.join(' ')} `;
  const linea = Object.keys(MARCA_DE_LINEA).find((una) => todas.includes(` ${una} `));
  return linea ? { marca: MARCA_DE_LINEA[linea], desde: 0, largo: 0 } : null;
}

// Lectura ----------------------------------------------------------------------------------------------------------

/** Un año suelto es el de la salida. Son del modelo el de unas Air Max 2017 y el de unas New Balance 2002. */
const esAnioSuelto = (clave: string, anterior: string | undefined, marca: string): boolean =>
  /^(?:19[89]\d|20[0-3]\d)$/.test(clave) && anterior !== 'max' && !(marca === 'New Balance' && /^20(?:02|10)$/.test(clave));

/** Si es la primera mitad de una edición que termina en un color: "Fire" Red, "Lucky" Green. Después de una línea, es solo el color. */
const empiezaUnaEdicion = (clave: string): boolean =>
  clave.length > 2 &&
  !/\d/.test(clave) &&
  ![COLORES_DE_TITULO, MATICES_DE_TITULO, ALTURAS_DE_CALZADO, NO_ALCANZAN_SOLAS, LINEAS_QUE_VAN_CON_COLOR].some((lista) => lista.has(clave));

/** Lo que queda sin los colores ("Core Black", "White/Black"), que van con el tono que tienen adelante. */
function sinColores(palabras: readonly PalabraDeTitulo[]): PalabraDeTitulo[] {
  const quedan: PalabraDeTitulo[] = [];
  let sigueUnColor = false;
  for (let i = palabras.length - 1; i >= 0; i -= 1) {
    const { clave } = palabras[i];
    const siguiente = palabras[i + 1]?.clave ?? '';
    const deUnaEdicion = SIGUEN_A_UN_COLOR.has(siguiente) || (i > 0 && empiezaUnaEdicion(palabras[i - 1].clave));
    const esUnTono = MATICES_DE_TITULO.has(clave) && (TONOS_DE_POCOS_COLORES[clave]?.includes(siguiente) ?? true);
    const esElTono: boolean = sigueUnColor && i > 0 && esUnTono; // la primera es la línea: "On Cloud White"
    sigueUnColor = esElTono || (COLORES_DE_TITULO.has(clave) && !deUnaEdicion);
    if (!sigueUnColor) quedan.unshift(palabras[i]);
  }
  return quedan;
}

/** Las palabras del modelo, con la marca primero. Vacía si no nombra una marca conocida, o si no dice nada más que la marca. */
export function leerTitulo(titulo: string, sitio = ''): PalabraDeTitulo[] {
  const texto = prepararTitulo(titulo, sitio);
  const palabras = sacarCodigos(/new balance/i.test(texto) ? texto.replace(/[a-z\d]+/gi, sinLetrasDeTalle) : texto);
  const claves = palabras.map(claveDeTitulo);
  const marcas = marcasDe(claves);
  const encontrada = marcaDelCalzado(claves, marcas);
  if (!encontrada || claves.includes('vs') || new Set(marcas.map(({ marca }) => marca)).size >= MARCAS_DE_UNA_LISTA) return [];

  const { marca, desde, largo } = encontrada;
  const deLaMarca = new Set([...marca.split(/[\s-]/).map(claveDeTitulo), ...(marca === 'Jordan' ? ['nike', 'air'] : [])]);
  const sobra = (clave: string, anterior: string | undefined) =>
    deLaMarca.has(clave) ||
    (PALABRAS_QUE_SOBRAN.has(clave) && !SOBRAN_SALVO_EN[clave]?.includes(marca)) ||
    esAnioSuelto(clave, anterior, marca) ||
    (clave === 'pro' && claves.includes('sb')); // toda la línea SB es "Pro": unos lo dicen y otros no
  const utiles = (inicio: number, fin?: number): PalabraDeTitulo[] =>
    palabras
      .slice(inicio, fin)
      .map((palabra) => ({ clave: claveDeTitulo(palabra), forma: escribir(palabra) }))
      .filter(({ clave }, i, todas) => !sobra(clave, todas[i - 1]?.clave));

  // Lo que está antes de la marca va al final: "Rodeo Nike SB Dunk Low".
  const modelo = [...sinColores(utiles(desde + largo)), ...sinColores(utiles(0, desde))]
    .filter(({ clave }, i, todas) => todas.findIndex((otra) => otra.clave === clave) === i)
    .slice(0, MAX_PALABRAS_DE_TITULO);
  if (modelo.length === 0) return [];
  const esSb = ({ clave }: PalabraDeTitulo) => clave === 'sb';
  const conAir = marca === 'Jordan' && /^\d/.test(modelo[0].clave); // "Jordan 1" y "Air Jordan 1" son las mismas
  return [
    { clave: claveDeTitulo(marca), forma: conAir ? 'Air Jordan' : marca },
    ...modelo.filter(esSb),
    ...modelo.filter((palabra) => !esSb(palabra)),
  ];
}

/** El título limpio, para mostrar: "Nike SB Dunk Low Rodeo". Vacío si no nombra un modelo. */
export const limpiarTitulo = (titulo: string, sitio = ''): string =>
  leerTitulo(titulo, sitio)
    .map(({ forma }) => forma)
    .join(' ');
