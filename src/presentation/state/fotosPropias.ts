import { useCallback, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { FotoPropia } from '../../domain/entities/Referente';
import { ReferentesError, type MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { useAuth } from '../auth/AuthProvider';
import { motivoDe } from '../referentes/mensajes';

export interface FotoPropiaVista {
  clave: string; // no cambia al terminar de subir: la tarjeta sigue siendo la misma
  uri: string; // la del teléfono en las recién elegidas, también después de subirlas: así no parpadean
  foto: FotoPropia | null; // null = todavía se está subiendo
}

/** 'no-disponible' = falta el SQL (o Supabase): la ficha no ofrece sumar fotos. */
export type FaseFotosPropias = 'cargando' | 'lista' | 'falla' | 'no-disponible';

export interface EstadoFotosPropias {
  fase: FaseFotosPropias;
  fotos: readonly FotoPropiaVista[]; // vacía si la fase no es 'lista'
}

/** Cómo terminó una tanda: cuántas no se pudieron subir y por qué falló la primera de ellas. */
export interface ResultadoDeSubida {
  fallaron: number;
  motivo: MotivoReferentes | null;
}

const CARGANDO: EstadoFotosPropias = { fase: 'cargando', fotos: [] };
const FALLA: EstadoFotosPropias = { fase: 'falla', fotos: [] };
const NO_DISPONIBLE: EstadoFotosPropias = { fase: 'no-disponible', fotos: [] };

interface Item extends FotoPropiaVista {
  borrando: boolean; // no se ve, pero conserva su lugar por si no se puede borrar
}

/**
 * Las fotos de una cuenta en la ficha de un referente. Cada par (cuenta, referente) tiene su álbum, así que lo que llega
 * tarde queda en el suyo: nunca se ve en otra cuenta ni en otra ficha.
 */
interface Album {
  estado: EstadoFotosPropias;
  items: readonly Item[];
  lectura: object | null; // la lectura en camino; si deja de ser la actual, su respuesta se descarta
  pendientes: number; // fotos que se están subiendo o borrando
  cola: Promise<unknown>; // las fotos se suben de a una
  listeners: Set<() => void>;
}

const albumes = new Map<string, Album>();
let faltaElSql = false; // lo último que se supo: evita que la próxima ficha se dibuje como si se pudieran sumar fotos
let ultimaNueva = 0;

const claveDeAlbum = (cuenta: string | null, referenteId: string) => `${cuenta ?? ''}|${referenteId}`;
const estadoInicial = () => (faltaElSql ? NO_DISPONIBLE : CARGANDO);

function publicar(album: Album, estado: EstadoFotosPropias): void {
  album.estado = estado;
  album.listeners.forEach((listener) => listener());
}

function cambiar(album: Album, items: readonly Item[]): void {
  album.items = items;
  publicar(album, { fase: 'lista', fotos: items.filter(({ borrando }) => !borrando) });
}

function leer(album: Album, referenteId: string): void {
  const esta = {};
  album.lectura = esta;
  container.getFotosPropias.execute(referenteId).then(
    (fotos) => {
      if (album.lectura !== esta) return;
      album.lectura = null;
      faltaElSql = fotos === null;
      if (fotos === null) publicar(album, NO_DISPONIBLE);
      else cambiar(album, fotos.map((foto) => ({ clave: foto.id, uri: foto.uri, foto, borrando: false })));
    },
    (error: unknown) => {
      if (album.lectura !== esta) return;
      album.lectura = null;
      publicar(album, faltaElSql || motivoDe(error) === 'no-disponible' ? NO_DISPONIBLE : FALLA);
    },
  );
}

/** Con la ficha cerrada, el álbum se olvida cuando termina lo que estaba en camino. */
function soltar(clave: string, album: Album): void {
  if (album.listeners.size > 0 || album.pendientes > 0) return;
  album.lectura = null;
  if (albumes.get(clave) === album) albumes.delete(clave);
}

function subscribe(cuenta: string | null, referenteId: string, listener: () => void): () => void {
  const clave = claveDeAlbum(cuenta, referenteId);
  let album = albumes.get(clave);
  if (!album) {
    album = { estado: estadoInicial(), items: [], lectura: null, pendientes: 0, cola: Promise.resolve(), listeners: new Set() };
    albumes.set(clave, album);
    leer(album, referenteId);
  }
  const abierto = album;
  abierto.listeners.add(listener);
  return () => {
    abierto.listeners.delete(listener);
    soltar(clave, abierto);
  };
}

/** Lo que quedó en espera nunca se escribe en la cuenta que entró después. */
async function comprobarCuenta(cuenta: string | null): Promise<void> {
  const user = await container.getSession.execute();
  if (user !== null && user.id !== cuenta) throw new ReferentesError('error', 'La sesión cambió');
}

/**
 * Se ven al instante, primero, mientras se suben de a una; si una falla, se saca y las demás siguen. Sigue aunque se
 * cierre la ficha. Se sube de la última a la primera para que, al volver a entrar, queden en el orden en que se eligieron.
 */
export async function agregarFotosPropias(cuenta: string | null, referenteId: string, uris: readonly string[]): Promise<ResultadoDeSubida> {
  const clave = claveDeAlbum(cuenta, referenteId);
  const album = albumes.get(clave);
  if (!album || album.estado.fase !== 'lista') return { fallaron: uris.length, motivo: faltaElSql ? 'no-disponible' : 'error' };

  const resultado: ResultadoDeSubida = { fallaron: 0, motivo: null };
  const nuevas = uris.map((uri): Item => ({ clave: `nueva-${(ultimaNueva += 1)}`, uri, foto: null, borrando: false }));
  album.pendientes += nuevas.length;
  cambiar(album, [...nuevas, ...album.items]);

  const subirTodas = async () => {
    for (const nueva of [...nuevas].reverse()) {
      try {
        await comprobarCuenta(cuenta);
        const foto = await container.agregarFotoPropia.execute(referenteId, nueva.uri);
        cambiar(album, album.items.map((item) => (item.clave === nueva.clave ? { ...item, foto } : item)));
      } catch (error) {
        resultado.fallaron += 1;
        resultado.motivo ??= motivoDe(error);
        cambiar(album, album.items.filter((item) => item.clave !== nueva.clave));
      }
      album.pendientes -= 1;
    }
    soltar(clave, album);
  };
  const tanda = album.cola.then(subirTodas);
  album.cola = tanda;
  await tanda;
  return resultado;
}

/** Desaparece al instante y se borra atrás; si falla, vuelve a su lugar. Devuelve null si salió bien, o por qué no. */
export async function quitarFotoPropia(cuenta: string | null, referenteId: string, claveDeFoto: string): Promise<MotivoReferentes | null> {
  const clave = claveDeAlbum(cuenta, referenteId);
  const album = albumes.get(clave);
  const foto = album?.items.find((item) => item.clave === claveDeFoto && !item.borrando)?.foto;
  if (!album || !foto) return null;

  const marcar = (borrando: boolean) => album.items.map((item) => (item.clave === claveDeFoto ? { ...item, borrando } : item));
  album.pendientes += 1;
  cambiar(album, marcar(true));
  let motivo: MotivoReferentes | null = null;
  try {
    await comprobarCuenta(cuenta);
    await container.quitarFotoPropia.execute(foto);
    cambiar(album, album.items.filter((item) => item.clave !== claveDeFoto));
  } catch (error) {
    motivo = motivoDe(error);
    cambiar(album, marcar(false));
  }
  album.pendientes -= 1;
  soltar(clave, album);
  return motivo;
}

/** Vuelve a leerlas si antes no se pudo. */
export function reintentarFotosPropias(cuenta: string | null, referenteId: string): void {
  const album = albumes.get(claveDeAlbum(cuenta, referenteId));
  if (!album || album.estado.fase !== 'falla') return;
  publicar(album, CARGANDO);
  leer(album, referenteId);
}

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export function fotosPropiasSnapshot(cuenta: string | null, referenteId: string): EstadoFotosPropias {
  return albumes.get(claveDeAlbum(cuenta, referenteId))?.estado ?? estadoInicial();
}

/** Para tests: suscribe sin React. */
export const subscribeFotosPropias = subscribe;

/** Las fotos que la cuenta con sesión sumó a la ficha de un referente, de la más nueva a la más vieja. */
export function useFotosPropias(referenteId: string) {
  const cuenta = useAuth().user?.id ?? null;
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, referenteId, listener), [cuenta, referenteId]);
  const mirar = useCallback(() => fotosPropiasSnapshot(cuenta, referenteId), [cuenta, referenteId]);
  const estado = useSyncExternalStore(suscribir, mirar, mirar);
  return {
    estado,
    agregar: (uris: readonly string[]) => agregarFotosPropias(cuenta, referenteId, uris),
    quitar: (clave: string) => quitarFotoPropia(cuenta, referenteId, clave),
    reintentar: () => reintentarFotosPropias(cuenta, referenteId),
  };
}

export type FotosPropias = ReturnType<typeof useFotosPropias>;
