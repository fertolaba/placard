import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { LookReferente, Referente } from '../../domain/entities/Referente';
import type { VersionReferente } from '../../domain/entities/VersionReferente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { useAuth } from '../auth/AuthProvider';
import {
  fallo,
  lugaresDeLooks,
  ocultar,
  reintentarCaidas,
  SIN_HISTORIAL,
  volverAMostrar,
  type HistorialDeLooks,
  type VersionDeLook,
  type VistaDeLugares,
} from '../referentes/lugaresDeLooks';
import { motivoDe } from '../referentes/mensajes';
import { actualizarMiReferente } from './misReferentes';

/** Por qué no hay ninguno para mostrar, que no es lo mismo que "no hay". */
export interface FallaDeLooks {
  motivo: MotivoReferentes;
  proximoIntento: Date | null; // desde cuándo se puede probar de nuevo; null = no se sabe
}

export interface EstadoLooks extends VistaDeLugares {
  cargando: boolean;
  reintentando: boolean; // cargando otra vez, después de una falla
  falla: FallaDeLooks | null;
  /** La ficha, si se rehízo al elegir las fotos: reemplaza a la que se estaba mostrando. */
  ficha: Referente | null;
}

const NO_HAY: EstadoLooks = { cargando: false, reintentando: false, falla: null, lugares: [], todasCaidas: false, ficha: null };

/** Lo que se sabe de las fotos, sin decidir cuáles se ven: eso depende de si la cuenta armó su versión. */
interface LooksLeidos {
  fase: 'cargando' | 'reintentando' | 'lista' | 'falla';
  motivo: MotivoReferentes; // solo cuenta con fase 'falla'
  looks: readonly LookReferente[]; // los de todos, sin los que ocultó la cuenta
  proximoIntento: Date | null; // null = están todos los que hay
  ocultos: ReadonlySet<string>;
  historial: HistorialDeLooks; // va por dirección: sirve igual para los de todos y para los de la versión
  ficha: Referente | null;
}

const SIN_LEER: LooksLeidos = {
  fase: 'cargando',
  motivo: 'error',
  looks: [],
  proximoIntento: null,
  ocultos: new Set(),
  historial: SIN_HISTORIAL,
  ficha: null,
};

/**
 * Los looks de la web en la ficha de un referente del buscador. Como en fotosPropias, cada par (cuenta, referente) tiene
 * lo suyo: lo que oculta una cuenta, o lo que llega tarde, nunca se ve en otra.
 */
interface Seccion {
  leidos: LooksLeidos;
  pendientes: number; // fotos que se están ocultando
  listeners: Set<() => void>;
}

const secciones = new Map<string, Seccion>();
const claveDe = (cuenta: string | null, referenteId: string) => `${cuenta ?? ''}|${referenteId}`;

function publicar(seccion: Seccion, cambios: Partial<LooksLeidos>): void {
  seccion.leidos = { ...seccion.leidos, ...cambios };
  seccion.listeners.forEach((listener) => listener());
}

function cambiar(seccion: Seccion, historial: HistorialDeLooks): void {
  if (historial !== seccion.leidos.historial) publicar(seccion, { historial });
}

/**
 * Los que se ven: los de todos o, con una versión personal, los que eligió la cuenta, en su orden y sin reserva. Volver a la
 * original no pide nada: los de todos ya están. `version` undefined = todavía no se sabe si hay una.
 */
function loQueSeVe(leidos: LooksLeidos, version: VersionReferente | null | undefined): EstadoLooks {
  const { fase, motivo, looks, proximoIntento, ocultos, historial, ficha } = leidos;
  // Sin saber cuáles ocultó la cuenta no se muestra ninguno: podría aparecer uno que ya sacó.
  if (fase === 'reintentando') return { ...NO_HAY, cargando: true, reintentando: true, ficha };
  if (fase === 'cargando' || version === undefined) return { ...NO_HAY, cargando: true, ficha };
  if (fase === 'falla') return { ...NO_HAY, falla: { motivo, proximoIntento: null }, ficha };
  const suyos = version ? version.looks.filter(({ url }) => !ocultos.has(url)) : looks;
  const vista = lugaresDeLooks(suyos, historial);
  // Si faltan algunos se muestran los que hay, sin avisar; si los ocultó todos tampoco es una falla. Los de una versión son los
  // que se eligieron: no falta ninguno.
  const faltan = !version && proximoIntento !== null && looks.length === 0;
  return { ...NO_HAY, ...vista, falla: faltan ? { motivo: 'error', proximoIntento } : null, ficha };
}

/** Si nadie los pidió antes, se eligen en el momento y pueden tardar hasta un minuto. */
function leer(cuenta: string | null, referenteId: string, seccion: Seccion): Promise<void> {
  return container.getLooksReferente.execute(referenteId).then(
    ({ looks, ficha, ocultos, proximoIntento }) => {
      if (ficha) actualizarMiReferente(cuenta, ficha); // también si ya se cerró: Inspiración la muestra
      // Al reintentar, null = la ficha es la misma que ya llegó.
      publicar(seccion, { fase: 'lista', looks, proximoIntento, ocultos, ficha: ficha ?? seccion.leidos.ficha });
    },
    (error: unknown) => publicar(seccion, { fase: 'falla', motivo: motivoDe(error) }),
  );
}

/** Con la ficha cerrada, se olvida cuando termina lo que estaba en camino. */
function soltar(clave: string, seccion: Seccion): void {
  if (seccion.listeners.size === 0 && seccion.pendientes === 0 && secciones.get(clave) === seccion) secciones.delete(clave);
}

function subscribe(cuenta: string | null, referenteId: string, listener: () => void): () => void {
  const clave = claveDe(cuenta, referenteId);
  let seccion = secciones.get(clave);
  if (!seccion) {
    seccion = { leidos: SIN_LEER, pendientes: 0, listeners: new Set() };
    secciones.set(clave, seccion);
    void leer(cuenta, referenteId, seccion);
  }
  const abierta = seccion;
  abierta.listeners.add(listener);
  return () => {
    abierta.listeners.delete(listener);
    soltar(clave, abierta);
  };
}

/** Una imagen no cargó, o no sirve en la tarjeta: se prueba otra de la misma foto y, si no queda, entra la foto siguiente. */
export function lookCaido(cuenta: string | null, referenteId: string, url: string, version: VersionDeLook): void {
  const seccion = secciones.get(claveDe(cuenta, referenteId));
  if (seccion) cambiar(seccion, fallo(seccion.leidos.historial, url, version));
}

/**
 * Prueba de nuevo las que no cargaron o, si no se habían podido traer, las pide otra vez: la espera y el tope de intentos los
 * hace respetar el servidor. Devuelve cómo quedó, para avisarlo, o null si no hubo que pedir nada.
 */
export async function reintentarLooks(
  cuenta: string | null,
  referenteId: string,
  version: VersionReferente | null | undefined,
): Promise<EstadoLooks | null> {
  const seccion = secciones.get(claveDe(cuenta, referenteId));
  if (!seccion) return null;
  if (!loQueSeVe(seccion.leidos, version).falla) {
    // También si ya se están pidiendo: un segundo toque no manda otro pedido.
    cambiar(seccion, reintentarCaidas(seccion.leidos.historial));
    return null;
  }
  publicar(seccion, { fase: 'reintentando' });
  await leer(cuenta, referenteId, seccion);
  return loQueSeVe(seccion.leidos, version);
}

/** Desaparece al instante y entra la siguiente; si no se pudo guardar, vuelve a su lugar. Devuelve null si salió bien, o por qué no. */
export async function ocultarLook(cuenta: string | null, referenteId: string, look: LookReferente): Promise<MotivoReferentes | null> {
  const clave = claveDe(cuenta, referenteId);
  const seccion = secciones.get(clave);
  if (!seccion || seccion.leidos.historial.salieron.some(({ url }) => url === look.url)) return null; // ya no se ve

  seccion.pendientes += 1;
  cambiar(seccion, ocultar(seccion.leidos.historial, look.url));
  let motivo: MotivoReferentes | null = null;
  try {
    await container.ocultarLook.execute(referenteId, look);
  } catch (error) {
    motivo = motivoDe(error);
    cambiar(seccion, volverAMostrar(seccion.leidos.historial, look.url));
  }
  seccion.pendientes -= 1;
  soltar(clave, seccion);
  return motivo;
}

const leidosDe = (cuenta: string | null, referenteId: string) => secciones.get(claveDe(cuenta, referenteId))?.leidos ?? SIN_LEER;

/** Lo que se está mostrando con esa versión, o con null sin ninguna (para tests y para leerlo fuera de React). */
export function looksSnapshot(cuenta: string | null, referenteId: string, version: VersionReferente | null | undefined): EstadoLooks {
  return loQueSeVe(leidosDe(cuenta, referenteId), version);
}

/** Para tests: suscribe sin React. */
export const subscribeLooks = subscribe;

const sinSuscripcion = () => () => undefined;
const sinLeer = () => SIN_LEER;

/**
 * Los looks de un referente del buscador que ya tiene ficha: los de todos o los de la versión de la cuenta (undefined =
 * todavía no se sabe si hay). Con id null (los cargados a mano, o todavía sin ficha) no pide nada.
 */
export function useLooksReferente(referenteId: string | null, version: VersionReferente | null | undefined) {
  const cuenta = useAuth().user?.id ?? null;
  const id = referenteId ?? '';
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, id, listener), [cuenta, id]);
  const mirar = useCallback(() => leidosDe(cuenta, id), [cuenta, id]);
  const activo = referenteId !== null;
  const leidos = useSyncExternalStore(activo ? suscribir : sinSuscripcion, activo ? mirar : sinLeer, activo ? mirar : sinLeer);
  const estado = useMemo(() => (activo ? loQueSeVe(leidos, version) : NO_HAY), [activo, leidos, version]);
  return {
    estado,
    caido: (url: string, version: VersionDeLook) => lookCaido(cuenta, id, url, version),
    ocultar: (look: LookReferente) => ocultarLook(cuenta, id, look),
    reintentar: () => reintentarLooks(cuenta, id, version),
  };
}

export type LooksDeLaFicha = ReturnType<typeof useLooksReferente>;
