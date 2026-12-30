import { useCallback, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { VersionReferente } from '../../domain/entities/VersionReferente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { useAuth } from '../auth/AuthProvider';
import { motivoDe } from '../referentes/mensajes';
import { reintentarLooks } from './looksReferente';

/** 'no-disponible' = falta el SQL (o Supabase). Con 'falla' se ven las fichas originales. */
export type FaseVersiones = 'cargando' | 'lista' | 'falla' | 'no-disponible';

/** La última que no se pudo armar: con qué fotos (sus ids, en orden) y por qué. */
export interface VersionFallida {
  fotos: readonly string[];
  motivo: MotivoReferentes;
}

export interface EstadoVersiones {
  fase: FaseVersiones;
  versiones: ReadonlyMap<string, VersionReferente>; // por el id del referente
  /** Si la ficha ofrece "Elegir fotos": están el SQL y la función. Mientras no se sepa, no. */
  sePuedeElegir: boolean;
  /** De quiénes se está armando una versión ahora. */
  armando: ReadonlySet<string>;
  /** Hasta que se arme otra o se vuelva a la original: la elección no se pierde aunque se haya cerrado la pantalla. */
  fallidas: ReadonlyMap<string, VersionFallida>;
}

const NINGUNA: EstadoVersiones['versiones'] = new Map();
const CARGANDO: EstadoVersiones = { fase: 'cargando', versiones: NINGUNA, sePuedeElegir: false, armando: new Set(), fallidas: new Map() };
const NO_HAY: EstadoVersiones = { ...CARGANDO, fase: 'no-disponible' };

/**
 * Las versiones personales de una cuenta, de todos los referentes. Cada cuenta tiene su cuaderno: lo que arma una, o lo que
 * llega tarde, nunca se ve en otra. El catálogo no se entera: la versión se aplica al mostrar (ver aplicarVersion).
 */
interface Cuaderno {
  estado: EstadoVersiones;
  alDia: boolean; // false = falta leerlas, o puede haber algo guardado que acá no se sabe
  lectura: object | null; // la lectura en camino; si deja de ser la actual, su respuesta se descarta
  funcion: 'sin-preguntar' | 'preguntando' | 'si' | 'no';
  pendientes: number; // versiones que se están armando o borrando
  enCurso: Map<string, Promise<MotivoReferentes | null>>; // las que se están armando: pedir otra vez la misma no la manda de nuevo
  listeners: Set<() => void>;
}

const cuadernos = new Map<string, Cuaderno>();
const claveDe = (cuenta: string | null) => cuenta ?? '';

function publicar(cuaderno: Cuaderno, cambios: Partial<EstadoVersiones>): void {
  const siguiente = { ...cuaderno.estado, ...cambios };
  cuaderno.estado = { ...siguiente, sePuedeElegir: siguiente.fase === 'lista' && cuaderno.funcion === 'si' };
  cuaderno.listeners.forEach((listener) => listener());
}

function ponerVersion(cuaderno: Cuaderno, referenteId: string, version: VersionReferente | null): void {
  const versiones = new Map(cuaderno.estado.versiones);
  if (version) versiones.set(referenteId, version);
  else versiones.delete(referenteId);
  publicar(cuaderno, { versiones });
}

function conFallida({ estado }: Cuaderno, referenteId: string, fallida: VersionFallida | null): EstadoVersiones['fallidas'] {
  const fallidas = new Map(estado.fallidas);
  if (fallida) fallidas.set(referenteId, fallida);
  else fallidas.delete(referenteId);
  return fallidas;
}

function leer(cuaderno: Cuaderno): Promise<void> {
  const esta = {};
  cuaderno.lectura = esta;
  return container.getVersionesReferente.execute().then(
    (versiones) => {
      if (cuaderno.lectura !== esta) return;
      cuaderno.lectura = null;
      cuaderno.alDia = true;
      if (versiones === null) publicar(cuaderno, { fase: 'no-disponible', versiones: NINGUNA });
      else publicar(cuaderno, { fase: 'lista', versiones: new Map(versiones.map((version) => [version.referenteId, version])) });
    },
    () => {
      if (cuaderno.lectura !== esta) return;
      cuaderno.lectura = null;
      // Si ya se habían leído, se sigue mostrando lo que se sabía.
      if (cuaderno.estado.fase === 'cargando') publicar(cuaderno, { fase: 'falla' });
    },
  );
}

/** Lee solo si hace falta, y nunca con un cambio en camino: traería lo de antes. */
function ponerAlDia(cuaderno: Cuaderno): Promise<void> {
  const haceFalta = !cuaderno.alDia && cuaderno.lectura === null && cuaderno.pendientes === 0 && cuaderno.listeners.size > 0;
  return haceFalta ? leer(cuaderno) : Promise.resolve();
}

/** Si no se pudo saber, se pregunta de nuevo la próxima vez que se abra una ficha. */
function preguntarSiSePuede(cuaderno: Cuaderno): void {
  if (cuaderno.funcion === 'si' || cuaderno.funcion === 'preguntando' || cuaderno.estado.fase === 'no-disponible') return;
  const contestar = (puede: boolean) => {
    cuaderno.funcion = puede ? 'si' : 'no';
    publicar(cuaderno, {});
  };
  cuaderno.funcion = 'preguntando';
  container.sePuedenElegirFotos.execute().then(contestar, () => contestar(false));
}

/** Sin pantallas abiertas (se cerró la sesión) se olvida, cuando termina lo que estaba en camino. */
function soltar(clave: string, cuaderno: Cuaderno): void {
  if (cuaderno.listeners.size === 0 && cuaderno.pendientes === 0 && cuadernos.get(clave) === cuaderno) cuadernos.delete(clave);
}

/** `desdeUnaFicha`: recién ahí hace falta saber si se puede elegir. Inspiración no llama a la función. */
function subscribe(cuenta: string | null, listener: () => void, desdeUnaFicha = false): () => void {
  const clave = claveDe(cuenta);
  let cuaderno = cuadernos.get(clave);
  if (!cuaderno) {
    cuaderno = { estado: CARGANDO, alDia: false, lectura: null, funcion: 'sin-preguntar', pendientes: 0, enCurso: new Map(), listeners: new Set() };
    cuadernos.set(clave, cuaderno);
  }
  const abierto = cuaderno;
  abierto.listeners.add(listener);
  void ponerAlDia(abierto); // la primera vez, o si antes no se pudo
  if (desdeUnaFicha) preguntarSiSePuede(abierto);
  return () => {
    abierto.listeners.delete(listener);
    soltar(clave, abierto);
  };
}

/** Vuelve a leerlas solo si todavía no se pudo (por ejemplo, la app se abrió sin internet). */
export function reintentarVersiones(): void {
  cuadernos.forEach((cuaderno) => void ponerAlDia(cuaderno));
}

/** Se cortó antes de saber cómo terminó: puede haber quedado guardado. */
const quedoEnDuda = (motivo: MotivoReferentes) => motivo === 'error' || motivo === 'sin-conexion';

const fotosDe = (version: VersionReferente | undefined) => version?.looks.map(({ url }) => url).join('\n');

async function armar(cuenta: string | null, cuaderno: Cuaderno, referenteId: string, fotos: readonly string[]): Promise<MotivoReferentes | null> {
  const anterior = cuaderno.estado.versiones.get(referenteId);
  let motivo: MotivoReferentes | null = null;
  cuaderno.lectura = null; // lo que se esté leyendo ya quedó viejo
  cuaderno.pendientes += 1;
  try {
    const version = await container.armarVersionReferente.execute(referenteId, fotos);
    ponerVersion(cuaderno, referenteId, version);
  } catch (error) {
    motivo = motivoDe(error);
    if (quedoEnDuda(motivo)) cuaderno.alDia = false;
  }
  cuaderno.pendientes -= 1;

  const lectura = ponerAlDia(cuaderno);
  if (motivo === 'error') {
    // Sin internet la lectura también falla: no se la espera para avisar.
    await lectura;
    if (fotosDe(cuaderno.estado.versiones.get(referenteId)) !== fotosDe(anterior)) motivo = null; // se había guardado
    else cuaderno.alDia = false; // la función puede seguir trabajando: se mira otra vez al abrir otra pantalla
  }
  cuaderno.enCurso.delete(referenteId);
  const fallidas = conFallida(cuaderno, referenteId, motivo && { fotos, motivo });
  publicar(cuaderno, { armando: new Set(cuaderno.enCurso.keys()), fallidas });
  // Para elegirlas cargaron: si alguna había fallado en la ficha, ahí se prueba otra vez.
  if (motivo === null) void reintentarLooks(cuenta, referenteId, cuaderno.estado.versiones.get(referenteId) ?? null);
  soltar(claveDe(cuenta), cuaderno);
  return motivo;
}

/**
 * Arma la versión con esas fotos (sus ids, en el orden elegido). Sigue aunque se cierre la pantalla: al terminar, la ficha
 * se actualiza sola. Si falla queda la que había. Devuelve null si salió bien, o por qué no.
 */
export function armarVersion(cuenta: string | null, referenteId: string, fotos: readonly string[]): Promise<MotivoReferentes | null> {
  const cuaderno = cuadernos.get(claveDe(cuenta));
  if (!cuaderno) return Promise.resolve('error');
  const enCurso = cuaderno.enCurso.get(referenteId);
  if (enCurso) return enCurso;
  const pedido = armar(cuenta, cuaderno, referenteId, fotos);
  cuaderno.enCurso.set(referenteId, pedido);
  publicar(cuaderno, { armando: new Set(cuaderno.enCurso.keys()) });
  return pedido;
}

/** La ficha original se ve al instante y la versión se borra atrás; si falla, vuelve. Devuelve null si salió bien, o por qué no. */
export async function volverALaOriginal(cuenta: string | null, referenteId: string): Promise<MotivoReferentes | null> {
  const clave = claveDe(cuenta);
  const cuaderno = cuadernos.get(clave);
  const version = cuaderno?.estado.versiones.get(referenteId);
  if (!cuaderno || !version) return null;

  let motivo: MotivoReferentes | null = null;
  cuaderno.lectura = null;
  cuaderno.pendientes += 1;
  ponerVersion(cuaderno, referenteId, null);
  try {
    await container.volverALaOriginal.execute(referenteId);
    publicar(cuaderno, { fallidas: conFallida(cuaderno, referenteId, null) });
  } catch (error) {
    motivo = motivoDe(error);
    if (quedoEnDuda(motivo)) cuaderno.alDia = false;
    ponerVersion(cuaderno, referenteId, version);
  }
  cuaderno.pendientes -= 1;
  void ponerAlDia(cuaderno);
  soltar(clave, cuaderno);
  return motivo;
}

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export function versionesSnapshot(cuenta: string | null): EstadoVersiones {
  return cuadernos.get(claveDe(cuenta))?.estado ?? CARGANDO;
}

/** Para tests: suscribe sin React. */
export const subscribeVersiones = subscribe;

const sinSuscripcion = () => () => undefined;
const sinVersiones = () => NO_HAY;

function useEstadoVersiones(activo: boolean, desdeUnaFicha: boolean): EstadoVersiones {
  const cuenta = useAuth().user?.id ?? null;
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, listener, desdeUnaFicha), [cuenta, desdeUnaFicha]);
  const mirar = useCallback(() => versionesSnapshot(cuenta), [cuenta]);
  return useSyncExternalStore(activo ? suscribir : sinSuscripcion, activo ? mirar : sinVersiones, activo ? mirar : sinVersiones);
}

/** Todas las versiones de la cuenta con sesión, para aplicarlas en una lista. */
export function useVersiones(): EstadoVersiones['versiones'] {
  return useEstadoVersiones(true, false).versiones;
}

/** La versión de la cuenta con sesión de un referente. Con id null (los cargados a mano no tienen) no pide nada. */
export function useVersionDe(referenteId: string | null): VersionReferente | null {
  const { versiones } = useEstadoVersiones(referenteId !== null, false);
  return versiones.get(referenteId ?? '') ?? null;
}

/** Lo mismo para la ficha y para "Elegir fotos", que además pueden armar una versión o borrarla. */
export function useVersionPersonal(referenteId: string | null) {
  const cuenta = useAuth().user?.id ?? null;
  const id = referenteId ?? '';
  const { fase, versiones, sePuedeElegir, armando, fallidas } = useEstadoVersiones(referenteId !== null, true);
  return {
    /** undefined = todavía no se sabe si hay. */
    version: fase === 'cargando' ? undefined : (versiones.get(id) ?? null),
    sePuedeElegir,
    armando: armando.has(id),
    fallida: fallidas.get(id) ?? null,
    armar: (fotos: readonly string[]) => armarVersion(cuenta, id, fotos),
    volverALaOriginal: () => volverALaOriginal(cuenta, id),
  };
}
