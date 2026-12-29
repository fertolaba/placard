/**
 * Qué se busca para encontrar los looks de una persona y cuáles de los resultados se le muestran a la IA. Funciones puras:
 * el pedido lo hace un BuscadorDeFotos. Las reglas sobre los títulos están en titulosLooks.ts.
 */
import { MAX_LARGO_URL_LOOK } from '../../domain/entities/Referente';
import { limpiarTextoFicha } from '../../domain/services/fichaReferente';
import type { ConsultaDeFotos, FotoEncontrada } from './buscadorDeFotos';
import { ALTO_MINIMO_LOOK, MAX_CANDIDATAS_LOOKS, MAX_LOOKS, type CandidataLook, type PersonaPublica } from './contract';
import { createFiltroDeCuentas, createFiltroDeTitulos, nombreParaBuscar, usuarioDeInstagram } from './titulosLooks';

export type OrigenDeFotos = 'web' | 'pinterest' | 'instagram';

/** Por prioridad: en cada vuelta de la mezcla, primero una de la web. */
const ORIGENES: readonly OrigenDeFotos[] = ['web', 'pinterest', 'instagram'];

export interface BusquedaDeLooks {
  origen: OrigenDeFotos;
  consulta: ConsultaDeFotos;
}

export interface ResultadoDeBusqueda {
  origen: OrigenDeFotos;
  fotos: readonly FotoEncontrada[];
}

type DatosDePersona = Pick<PersonaPublica, 'nombre' | 'alias' | 'instagram'>;

/** Las búsquedas de una persona, por prioridad. Sin cuenta oficial de Instagram, son dos. */
export function busquedasDeLooks(persona: DatosDePersona): BusquedaDeLooks[] {
  const nombre = `"${nombreParaBuscar(persona).replace(/["“”„«»]/g, ' ').replace(/\s+/g, ' ').trim()}"`;
  const usuario = usuarioDeInstagram(persona.instagram);
  return [
    { origen: 'web', consulta: { texto: `${nombre} outfit full body street style`, soloVerticales: true } },
    { origen: 'pinterest', consulta: { texto: `${nombre} outfit site:pinterest.com`, soloVerticales: true } },
    ...(usuario ? [{ origen: 'instagram', consulta: { texto: `${usuario} outfit site:instagram.com`, soloVerticales: false } } as const] : []),
  ];
}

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

function decodificar(tramo: string): string {
  try {
    return decodeURIComponent(tramo);
  } catch {
    return tramo;
  }
}

// La selección -----------------------------------------------------------------------------------------------------

const MAX_LARGO_TITULO_LOOK = 160;
const MAX_LARGO_SITIO_LOOK = 40;
/** Con esta cantidad de fotos seguras alcanza: las dudosas ni se miran. */
const SEGURAS_DE_SOBRA = MAX_LOOKS;

interface FotoRevisada {
  candidata: CandidataLook;
  claves: string[]; // lo que la identifica: dos fotos con una clave igual son la misma
  dudosa: boolean;
}

/**
 * Las que se le muestran a la IA: filtradas, sin repetir y mezclando los orígenes. Como mucho MAX_CANDIDATAS_LOOKS. Las de
 * título dudoso ("… outfit ideas") van al final, y solo si hay pocas seguras.
 */
export function prepararCandidatas(persona: DatosDePersona, resultados: readonly ResultadoDeBusqueda[]): CandidataLook[] {
  const deQuienEs = createFiltroDeTitulos(persona);
  const esDeFans = createFiltroDeCuentas(persona);

  /** null = no sirve. */
  function revisar(foto: FotoEncontrada, origen: OrigenDeFotos): FotoRevisada | null {
    const [imagen, miniatura, pagina] = [foto.url, foto.miniatura, foto.paginaUrl].map(direccionDeLook);
    if (!imagen || !miniatura || !pagina) return null;
    if (!(foto.alto >= ALTO_MINIMO_LOOK) || ANIMADA_O_DIBUJO.test(imagen.pathname + imagen.search)) return null;
    if (foto.esProducto || esTienda(pagina)) return null;
    const esDeInstagram = origen === 'instagram' || esDelDominio(pagina, 'instagram.com');
    const veredicto = deQuienEs(foto.titulo, esDeInstagram);
    if (veredicto === 'no' || esDeFans(foto.titulo, cuentaDeInstagram(pagina))) return null;
    return {
      candidata: {
        url: foto.url,
        miniatura: foto.miniatura,
        paginaUrl: foto.paginaUrl,
        sitio: limpiarTextoFicha(foto.sitio, MAX_LARGO_SITIO_LOOK) || dominioDe(pagina),
        titulo: limpiarTextoFicha(foto.titulo, MAX_LARGO_TITULO_LOOK),
      },
      claves: [identidadDeImagen(imagen), foto.miniatura],
      dudosa: veredicto === 'quizas',
    };
  }

  const revisadas = ORIGENES.map((origen) =>
    resultados
      .filter((resultado) => resultado.origen === origen)
      .flatMap(({ fotos }) => fotos)
      .flatMap((foto) => revisar(foto, origen) ?? []),
  );

  const elegidas: CandidataLook[] = [];
  const vistas = new Set<string>();
  /** Una de cada origen por vuelta. Una repetida no le hace perder el turno: se prueba con la que sigue. */
  function sumar(colas: FotoRevisada[][], hasta: number): void {
    while (elegidas.length < hasta && colas.some((cola) => cola.length > 0)) {
      for (const cola of colas) {
        let siguiente = cola.shift();
        while (siguiente && siguiente.claves.some((clave) => vistas.has(clave))) siguiente = cola.shift();
        if (!siguiente || elegidas.length >= hasta) continue;
        siguiente.claves.forEach((clave) => vistas.add(clave));
        elegidas.push(siguiente.candidata);
      }
    }
  }
  sumar(revisadas.map((fotos) => fotos.filter(({ dudosa }) => !dudosa)), MAX_CANDIDATAS_LOOKS);
  sumar(revisadas.map((fotos) => fotos.filter(({ dudosa }) => dudosa)), SEGURAS_DE_SOBRA);
  return elegidas;
}
