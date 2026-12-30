/** Un buscador de fotos y un servidor de miniaturas de mentira para los tests. */
import type { BuscadorDeFotos, ConsultaDeFotos, FotoEncontrada, PaginaDeFotos } from '../buscadorDeFotos';
import type { OrigenDeFotos } from '../busquedasDeLooks';

/** Las de una tanda y la de "Buscar más". */
export type OrigenDePrueba = OrigenDeFotos | 'mas';

const PINTEREST = { sitio: 'Pinterest', pagina: 'https://www.pinterest.com/pin/' };
const SITIOS: Record<OrigenDePrueba, { sitio: string; pagina: string }> = {
  pinterest: PINTEREST,
  pinterest_2: PINTEREST,
  mas: PINTEREST,
  google: { sitio: 'GQ', pagina: 'https://www.gq.com/story/' },
};

export function origenDe(consulta: ConsultaDeFotos): OrigenDePrueba {
  if (consulta.en === 'google') return 'google';
  if (consulta.texto.endsWith(' street style')) return 'mas';
  return consulta.siguiente ? 'pinterest_2' : 'pinterest';
}

const quienDe = ({ texto }: ConsultaDeFotos) => /^"([^"]+)"/.exec(texto)?.[1] ?? texto.replace(/ (?:outfits|street style)$/, '');

/** La foto `n` de ese origen: el título ("… pinterest2 7"), la imagen y la miniatura dicen lo mismo, para ver que no se crucen. */
export function fotoDePrueba(origen: OrigenDePrueba, n: number, quien: string): FotoEncontrada {
  const { sitio, pagina } = SITIOS[origen];
  const cual = origen.replace('_', '');
  return {
    titulo: `${quien} street style ${cual} ${n}`,
    descripcion: '',
    alternativo: '',
    tablero: '',
    paginaUrl: `${pagina}${n}`,
    sitio,
    url: `https://fotos.ejemplo.com/${cual}-${n}.jpg`,
    miniatura: `https://encrypted-tbn0.gstatic.com/images?q=tbn:${cual}-${n}`,
    ancho: 800,
    alto: 1200,
    esProducto: false,
    esVideo: false,
  };
}

export const esMiniaturaDePrueba = (url: string) => url.startsWith('https://encrypted-tbn0.gstatic.com/');

/** Lo que contesta el buscador cuando no encuentra nada. */
export const SIN_FOTOS_NUEVAS: PaginaDeFotos = { fotos: [], siguiente: null, corregida: false };
/** Con esto se pide la página 2 de Pinterest. */
export const TOKEN_DE_PRUEBA = 'pagina-2';

export interface BuscadorDePrueba extends BuscadorDeFotos {
  consultas: ConsultaDeFotos[];
}

export interface OpcionesDeBuscador {
  /** Fotos por búsqueda. Por separado, las que no se nombran no encuentran nada. */
  cantidad?: number | Partial<Record<OrigenDePrueba, number>>;
  /** Qué lanza cada origen en lugar de contestar. Se puede cambiar por el camino. */
  fallas?: Partial<Record<OrigenDePrueba, unknown>>;
}

/** Con 4 por búsqueda, las dos páginas de Pinterest alcanzan y Google no se usa. Pinterest siempre dice que hay otra página más. */
export function crearBuscadorDePrueba({ cantidad = 4, fallas = {} }: OpcionesDeBuscador = {}): BuscadorDePrueba {
  const consultas: ConsultaDeFotos[] = [];
  return {
    consultas,
    async buscar(consulta) {
      consultas.push(consulta);
      const origen = origenDe(consulta);
      if (origen in fallas) throw fallas[origen];
      const cuantas = typeof cantidad === 'number' ? cantidad : (cantidad[origen] ?? 0);
      return {
        fotos: Array.from({ length: cuantas }, (_, i) => fotoDePrueba(origen, i + 1, quienDe(consulta))),
        siguiente: origen === 'google' || cuantas === 0 ? null : origen === 'pinterest' ? TOKEN_DE_PRUEBA : 'pagina-3',
        corregida: false,
      };
    },
  };
}

export interface ImagenDePrueba {
  tipo?: string;
  status?: number;
  partes?: Uint8Array[]; // como llega el cuerpo
  anuncia?: number; // el Content-Length, si lo manda
}

/** La respuesta a una imagen. `leidas` cuenta las partes del cuerpo que se llegaron a leer. */
export function respuestaDeImagen({ tipo = 'image/jpeg', status = 200, partes = [new Uint8Array([1, 2, 3])], anuncia }: ImagenDePrueba = {}) {
  const lectura = { leidas: 0 };
  const respuesta = {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ 'content-type': tipo, ...(anuncia === undefined ? {} : { 'content-length': String(anuncia) }) }),
    body: {
      getReader: () => ({
        read: async () => (lectura.leidas < partes.length ? { done: false, value: partes[lectura.leidas++] } : { done: true, value: undefined }),
      }),
    },
  } as unknown as Response;
  return { respuesta, lectura };
}
