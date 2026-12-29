/** Un buscador de fotos y un servidor de miniaturas de mentira para los tests. */
import type { BuscadorDeFotos, ConsultaDeFotos, FotoEncontrada } from '../buscadorDeFotos';
import type { OrigenDeFotos } from '../candidatasLooks';

const SITIOS: Record<OrigenDeFotos, { sitio: string; pagina: string }> = {
  web: { sitio: 'GQ', pagina: 'https://www.gq.com/story/' },
  pinterest: { sitio: 'Pinterest', pagina: 'https://www.pinterest.com/pin/' },
  instagram: { sitio: 'Instagram', pagina: 'https://www.instagram.com/p/' },
};

export const origenDe = ({ texto }: ConsultaDeFotos): OrigenDeFotos =>
  texto.includes('pinterest.com') ? 'pinterest' : texto.includes('instagram.com') ? 'instagram' : 'web';

/** La foto `n` de ese origen: el título, la imagen y la miniatura llevan el mismo número, para ver que no se crucen. */
export const fotoDePrueba = (origen: OrigenDeFotos, n: number, quien: string): FotoEncontrada => ({
  titulo: `${quien} street style ${origen} ${n}`,
  paginaUrl: `${SITIOS[origen].pagina}${n}`,
  sitio: SITIOS[origen].sitio,
  url: `https://fotos.ejemplo.com/${origen}-${n}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/images?q=tbn:${origen}-${n}`,
  ancho: 800,
  alto: 1200,
  esProducto: false,
});

export interface BuscadorDePrueba extends BuscadorDeFotos {
  consultas: ConsultaDeFotos[];
}

/** Encuentra `cantidad` fotos por búsqueda. `fallas` dice qué lanza cada origen en lugar de contestar. */
export function crearBuscadorDePrueba({ cantidad = 4, fallas = {} }: { cantidad?: number; fallas?: Partial<Record<OrigenDeFotos, unknown>> } = {}): BuscadorDePrueba {
  const consultas: ConsultaDeFotos[] = [];
  return {
    consultas,
    async buscar(consulta) {
      consultas.push(consulta);
      const origen = origenDe(consulta);
      if (origen in fallas) throw fallas[origen];
      const quien = /"([^"]+)"/.exec(consulta.texto)?.[1] ?? consulta.texto.split(' ')[0]; // el nombre, o el usuario de Instagram
      return Array.from({ length: cantidad }, (_, i) => fotoDePrueba(origen, i + 1, quien));
    },
    esMiniaturaPropia: (url) => url.startsWith('https://encrypted-tbn0.gstatic.com/'),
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
