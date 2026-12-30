/**
 * Cuáles de las fotos encontradas se le muestran a la IA. Funciones puras: qué se busca está en busquedasDeLooks.ts y las
 * reglas sobre los textos, en titulosLooks.ts.
 */
import { MAX_LARGO_URL_LOOK, type LookReferente } from '../../domain/entities/Referente';
import { limpiarTextoFicha } from '../../domain/services/fichaReferente';
import type { FotoEncontrada } from './buscadorDeFotos';
import type { OrigenDeFotos, ResultadoDeBusqueda } from './busquedasDeLooks';
import { ALTO_MINIMO_LOOK, MAX_CANDIDATAS_LOOKS, MAX_LOOKS, type CandidataLook, type PersonaPublica } from './contract';
import { MAX_LARGO_TITULO_PROMPT } from './promptLooks';
import { createFiltroDeCuentas, createFiltroDePines, createFiltroDeTitulos, sinQuienLoSubio, usuarioDeInstagram, type TextosDePin } from './titulosLooks';

/** El género es optativo: sirve para no tomar como suyo un pin con ropa de mujer si es un hombre, y al revés. */
type DatosDePersona = Pick<PersonaPublica, 'nombre' | 'alias' | 'instagram'> & Partial<Pick<PersonaPublica, 'genero'>>;

// Direcciones ------------------------------------------------------------------------------------------------------

function direccionDeLook(valor: string): URL | null {
  if (typeof valor !== 'string' || valor.length > MAX_LARGO_URL_LOOK) return null;
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

const dominioDe = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, '');
const esDelDominio = (url: URL, dominio: string) => dominioDe(url) === dominio || dominioDe(url).endsWith(`.${dominio}`);

const ANIMADA_O_DIBUJO = /\.(?:gif|svg)(?:$|\?)|[?&](?:format|fm)=(?:gif|svg)\b/i;

const TIENDAS =
  /(?:^|\.)(?:amazon|ebay|etsy|aliexpress|alibaba|dhgate|temu|shein|walmart|mercadolibre|mercadolivre|poshmark|depop|grailed|stockx|goat|vinted|redbubble|teepublic|zazzle|spreadshirt|society6|displate|allposters|farfetch|ssense|asos|zalando|myshopify)\.|(?:^|[.-])(?:shop|store|tienda)s?[.-]|(?:shop|store|jackets?|costumes?|posters?)\.|wallpaper/;
const PAGINA_DE_PRODUCTO = /\/(?:products?|productos?|collections|shop|tienda)\//i;
const esTienda = (pagina: URL) => TIENDAS.test(dominioDe(pagina)) || PAGINA_DE_PRODUCTO.test(pagina.pathname);

/** Las partes de una dirección de Instagram que no son un usuario: instagram.com/p/…, /reel/…, /explore/… */
const SECCIONES_DE_INSTAGRAM = ['p', 'reel', 'reels', 'tv', 'stories', 'explore', 'popular', 'accounts', 'about', 'web'];

function cuentaDeInstagram(pagina: URL): string | null {
  if (!esDelDominio(pagina, 'instagram.com')) return null;
  const [primera = ''] = pagina.pathname.split('/').filter(Boolean);
  return SECCIONES_DE_INSTAGRAM.includes(primera.toLowerCase()) ? null : usuarioDeInstagram(primera);
}

/** Los parámetros que cambian el tamaño o el formato, no la foto. Los demás pueden ser su id: en Instagram es media_id. */
const PARAMETRO_DE_TAMANIO = /^(?:w|h|q|width|height|size|quality|fit|crop|auto|format|fm|dpr|resize|strip|ssl|utm_\w+)$/i;
/** Lo mismo en el camino: /736x/, /w_1200,c_limit/, /3:4/. */
const TRAMO_DE_TAMANIO = /^(?:\d{2,4}x\d{0,4}(?:_\w+)?|(?:w|h|c|q|f|ar)_[^/]*|\d+:\d+|originals|master)$/i;

/** Lo que tienen en común dos direcciones de la misma imagen en distinto tamaño. */
function identidadDeImagen(url: URL): string {
  const tramos = url.pathname.split('/').filter((tramo) => tramo !== '' && !TRAMO_DE_TAMANIO.test(decodificar(tramo)));
  const archivo = (tramos.pop() ?? '').replace(/(?:-\d{2,4}x\d{2,4}|-scaled|@\dx)+(?=\.\w+$)/i, '');
  // Pinterest nombra cada imagen con un código único, y el original puede tener otra extensión.
  if (esDelDominio(url, 'pinimg.com')) return `pinimg:${archivo.replace(/\.\w+$/, '')}`;
  const parametros = /\.(?:jpe?g|png|webp|avif)$/i.test(archivo) ? [] : [...url.searchParams].filter(([clave]) => !PARAMETRO_DE_TAMANIO.test(clave));
  return [dominioDe(url), ...tramos, archivo, ...parametros.map((par) => par.join('=')).sort()].join('/');
}

/** Lo que identifica a una foto, primero la imagen y después la miniatura: dos fotos con una clave igual son la misma. */
export function clavesDeFoto({ url, miniatura }: Pick<LookReferente, 'url' | 'miniatura'>): string[] {
  return [identidadDeImagen(new URL(url)), miniatura];
}

function decodificar(tramo: string): string {
  try {
    return decodeURIComponent(tramo);
  } catch {
    return tramo;
  }
}

// La selección -----------------------------------------------------------------------------------------------------

/** El título es lo único que se guarda de los textos, y lo que lee la IA: ni más largo que lo que se le manda, ni más corto. */
const MAX_LARGO_TITULO_LOOK = MAX_LARGO_TITULO_PROMPT;
const MAX_LARGO_SITIO_LOOK = 40;
/** Con esta cantidad de fotos seguras alcanza: las dudosas de Google ni se miran. */
const SEGURAS_DE_SOBRA = MAX_LOOKS;

const ENTRE_TEXTOS = ' · ';
const ANTES_DEL_TABLERO = 'Tablero: ';
/** Cuánto tiene asegurado cada texto de un pin. Lo que uno no usa lo aprovechan los demás. */
const LARGO_ASEGURADO = { titulo: 80, descripcion: 50, alternativo: 50, tablero: 35 };

/**
 * Todo lo que dice un pin, en un renglón: "Bad Bunny en París · a man in a black jacket · Tablero: Street style". Un texto que
 * ya está adentro de otro no se repite, y un título larguísimo no se come al tablero.
 */
export function textosDePin(textos: TextosDePin): string {
  const partes = (['titulo', 'descripcion', 'alternativo', 'tablero'] as const).map((campo) => ({
    antes: campo === 'tablero' ? ANTES_DEL_TABLERO : '',
    texto: limpiarTextoFicha(sinQuienLoSubio(textos[campo]), MAX_LARGO_TITULO_LOOK),
    asegurado: LARGO_ASEGURADO[campo],
  }));
  const distintas = partes.filter(({ texto }, i) => {
    const buscado = texto.toLowerCase();
    return buscado !== '' && !partes.some((otra, j) => j !== i && otra.texto.toLowerCase().includes(buscado) && (otra.texto.length > texto.length || j < i));
  });
  const deSeparar = distintas.reduce((largo, { antes }) => largo + antes.length, 0) + ENTRE_TEXTOS.length * Math.max(0, distintas.length - 1);
  let sobra = MAX_LARGO_TITULO_LOOK - deSeparar - distintas.reduce((largo, { texto, asegurado }) => largo + Math.min(texto.length, asegurado), 0);
  return distintas
    .map(({ antes, texto, asegurado }) => {
      const deMas = Math.min(Math.max(0, texto.length - asegurado), sobra);
      sobra -= deMas;
      return antes + limpiarTextoFicha(texto, asegurado + deMas);
    })
    .join(ENTRE_TEXTOS);
}

interface FotoRevisada {
  candidata: CandidataLook;
  claves: string[]; // ver clavesDeFoto
  dudosa: boolean; // solo las de Google
}

/** La página de una foto; null si alguna de sus direcciones no sirve o no es una imagen quieta. */
function paginaSiSirve(foto: FotoEncontrada): URL | null {
  const [imagen, miniatura, pagina] = [foto.url, foto.miniatura, foto.paginaUrl].map(direccionDeLook);
  if (!imagen || !miniatura || !pagina || ANIMADA_O_DIBUJO.test(imagen.pathname + imagen.search)) return null;
  return pagina;
}

/**
 * Las que se le muestran a la IA: filtradas y sin repetir. Como mucho MAX_CANDIDATAS_LOOKS. Primero los pines que nombran a la
 * persona, después las de Google (el respaldo, que siempre la nombra) y al final los pines que no nombran a nadie. Adentro de
 * cada grupo manda el orden del buscador. Las de `yaEstan` no se repiten. Si Pinterest corrigió la consulta ("omar courts"),
 * buscó otra cosa: de ahí solo sirven los pines que nombran a la persona.
 */
export function prepararCandidatas(
  persona: DatosDePersona,
  resultados: readonly ResultadoDeBusqueda[],
  yaEstan: readonly CandidataLook[] = [],
): CandidataLook[] {
  const deQuienEs = createFiltroDeTitulos(persona);
  const deQuienEsElPin = createFiltroDePines(persona);
  const esDeFans = createFiltroDeCuentas(persona);

  const armar = (foto: FotoEncontrada, pagina: URL, titulo: string): CandidataLook => ({
    url: foto.url,
    miniatura: foto.miniatura,
    paginaUrl: foto.paginaUrl,
    sitio: limpiarTextoFicha(foto.sitio, MAX_LARGO_SITIO_LOOK) || dominioDe(pagina),
    titulo,
  });

  /** null = no sirve. */
  function revisarDeGoogle(foto: FotoEncontrada): FotoRevisada | null {
    const pagina = paginaSiSirve(foto);
    if (!pagina || !(foto.alto >= ALTO_MINIMO_LOOK) || foto.esProducto || esTienda(pagina)) return null;
    const veredicto = deQuienEs(foto.titulo, esDelDominio(pagina, 'instagram.com'));
    if (veredicto === 'no' || esDeFans(foto.titulo, cuentaDeInstagram(pagina))) return null;
    return {
      candidata: armar(foto, pagina, limpiarTextoFicha(sinQuienLoSubio(foto.titulo), MAX_LARGO_TITULO_LOOK)),
      claves: clavesDeFoto(foto),
      dudosa: veredicto === 'quizas',
    };
  }

  /** null = no sirve. La página de un pin puede ser una tienda: que esté en venta lo dice el precio. */
  function revisarPin(foto: FotoEncontrada): FotoRevisada | null {
    const pagina = paginaSiSirve(foto);
    const esBaja = foto.alto > 0 && foto.alto < ALTO_MINIMO_LOOK; // 0 = no se sabe
    if (!pagina || esBaja || foto.esProducto || foto.esVideo) return null;
    const veredicto = deQuienEsElPin(foto);
    if (veredicto === 'no') return null;
    const candidata: CandidataLook = { ...armar(foto, pagina, textosDePin(foto)), ...(veredicto === 'sin_nombre' ? { sinNombre: true } : {}) };
    return { candidata, claves: clavesDeFoto(foto), dudosa: false };
  }

  const revisadas = (origen: OrigenDeFotos): FotoRevisada[] =>
    resultados
      .filter((resultado) => resultado.origen === origen)
      .flatMap(({ fotos, corregida }) =>
        fotos.flatMap((foto) => (origen === 'google' ? revisarDeGoogle(foto) : revisarPin(foto)) ?? []).filter(({ candidata }) => !corregida || !candidata.sinNombre),
      );
  const pines = [...revisadas('pinterest'), ...revisadas('pinterest_2')];
  const deGoogle = revisadas('google');

  const elegidas: CandidataLook[] = [];
  const vistas = new Set(yaEstan.flatMap(clavesDeFoto));
  function sumar(fotos: readonly FotoRevisada[], hasta: number): void {
    for (const { candidata, claves } of fotos) {
      if (elegidas.length >= hasta) return;
      if (claves.some((clave) => vistas.has(clave))) continue;
      claves.forEach((clave) => vistas.add(clave));
      elegidas.push(candidata);
    }
  }
  sumar(pines.filter(({ candidata }) => !candidata.sinNombre), MAX_CANDIDATAS_LOOKS);
  sumar(deGoogle.filter(({ dudosa }) => !dudosa), MAX_CANDIDATAS_LOOKS);
  sumar(deGoogle.filter(({ dudosa }) => dudosa), SEGURAS_DE_SOBRA);
  sumar(pines.filter(({ candidata }) => candidata.sinNombre), MAX_CANDIDATAS_LOOKS);
  return elegidas;
}

/** En la tabla entran 100 elementos, y uno es el control de las búsquedas (ver store.ts). */
export const MAX_CANDIDATAS_GUARDADAS = 99;

const esMiniaturaDePin = ({ miniatura }: CandidataLook) => miniatura.startsWith('https://i.pinimg.com/');
/** Los grupos de prepararCandidatas, en su orden. Las guardadas no dicen de qué búsqueda salieron: lo dice su miniatura. */
const GRUPOS_DE_CANDIDATAS: readonly ((candidata: CandidataLook) => boolean)[] = [
  (candidata) => !candidata.sinNombre && esMiniaturaDePin(candidata),
  (candidata) => !candidata.sinNombre && !esMiniaturaDePin(candidata),
  (candidata) => candidata.sinNombre === true,
];

/**
 * Las que ya estaban y las nuevas, con los mismos grupos que prepararCandidatas. Adentro de cada uno van de a una, así la IA ve
 * de las dos. Las que ya estaban quedan todas, porque alguien puede tener una elegida en su versión.
 */
export function unirCandidatas(yaEstan: readonly CandidataLook[], nuevas: readonly CandidataLook[]): CandidataLook[] {
  const entran = nuevas.slice(0, Math.max(0, MAX_CANDIDATAS_GUARDADAS - yaEstan.length));
  return GRUPOS_DE_CANDIDATAS.flatMap((esDelGrupo) => {
    const [deAntes, deAhora] = [yaEstan.filter(esDelGrupo), entran.filter(esDelGrupo)];
    const vueltas = Math.max(deAntes.length, deAhora.length);
    return Array.from({ length: vueltas }, (_, i) => [...deAntes.slice(i, i + 1), ...deAhora.slice(i, i + 1)]).flat();
  });
}

/** Primero las que eligió la IA para la ficha, en su orden, y después las demás. */
export function primeroLosLooks(looks: readonly LookReferente[], candidatas: readonly CandidataLook[]): CandidataLook[] {
  // Se comparan por la imagen y no por la dirección: al renovar las vencidas, la misma foto puede venir en otro tamaño.
  const lugares = new Map(looks.map((look, lugar) => [clavesDeFoto(look)[0], lugar]));
  const lugarDe = (candidata: CandidataLook) => lugares.get(clavesDeFoto(candidata)[0]) ?? looks.length;
  return [...candidatas].sort((una, otra) => lugarDe(una) - lugarDe(otra));
}

/** Como se guarda y se muestra. El título queda afuera: sirvió para saber de quién es la foto. */
export const aLook = ({ url, miniatura, paginaUrl, sitio }: CandidataLook): LookReferente => ({ url, miniatura, paginaUrl, sitio });
