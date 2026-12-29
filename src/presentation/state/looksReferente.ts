import { useCallback, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { LookReferente, Referente } from '../../domain/entities/Referente';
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

export interface EstadoLooks extends VistaDeLugares {
  cargando: boolean;
  /** La ficha, si se rehízo al elegir las fotos: reemplaza a la que se estaba mostrando. */
  ficha: Referente | null;
}

const NO_HAY: EstadoLooks = { cargando: false, lugares: [], todasCaidas: false, ficha: null };
const CARGANDO: EstadoLooks = { ...NO_HAY, cargando: true };

/**
 * Los looks de la web en la ficha de un referente del buscador. Como en fotosPropias, cada par (cuenta, referente) tiene
 * lo suyo: lo que oculta una cuenta, o lo que llega tarde, nunca se ve en otra.
 */
interface Seccion {
  estado: EstadoLooks;
  looks: readonly LookReferente[];
  historial: HistorialDeLooks;
  pendientes: number; // fotos que se están ocultando
  listeners: Set<() => void>;
}

const secciones = new Map<string, Seccion>();
const claveDe = (cuenta: string | null, referenteId: string) => `${cuenta ?? ''}|${referenteId}`;

function publicar(seccion: Seccion, estado: EstadoLooks): void {
  seccion.estado = estado;
  seccion.listeners.forEach((listener) => listener());
}

function cambiar(seccion: Seccion, historial: HistorialDeLooks): void {
  if (historial === seccion.historial) return;
  seccion.historial = historial;
  publicar(seccion, { ...seccion.estado, ...lugaresDeLooks(seccion.looks, historial) });
}

/**
 * Si nadie los pidió antes, se eligen en el momento y pueden tardar hasta un minuto. Que no haya, o que no se puedan
 * traer, no es un error para la ficha: queda sin ellos.
 */
function leer(cuenta: string | null, referenteId: string, seccion: Seccion): void {
  container.getLooksReferente.execute(referenteId).then(
    ({ looks, ficha }) => {
      if (ficha) actualizarMiReferente(cuenta, ficha); // también si ya se cerró: Inspiración la muestra
      seccion.looks = looks;
      publicar(seccion, { cargando: false, ficha, ...lugaresDeLooks(looks, seccion.historial) });
    },
    () => publicar(seccion, NO_HAY),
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
    seccion = { estado: CARGANDO, looks: [], historial: SIN_HISTORIAL, pendientes: 0, listeners: new Set() };
    secciones.set(clave, seccion);
    leer(cuenta, referenteId, seccion);
  }
  const abierta = seccion;
  abierta.listeners.add(listener);
  return () => {
    abierta.listeners.delete(listener);
    soltar(clave, abierta);
  };
}

/** Una imagen no cargó, o no sirve en la tarjeta: se prueba su miniatura y, si tampoco, entra la siguiente. */
export function lookCaido(cuenta: string | null, referenteId: string, url: string, version: VersionDeLook): void {
  const seccion = secciones.get(claveDe(cuenta, referenteId));
  if (seccion) cambiar(seccion, fallo(seccion.historial, url, version));
}

/** Prueba de nuevo las que no cargaron. */
export function reintentarLooks(cuenta: string | null, referenteId: string): void {
  const seccion = secciones.get(claveDe(cuenta, referenteId));
  if (seccion) cambiar(seccion, reintentarCaidas(seccion.historial));
}

/** Desaparece al instante y entra la siguiente; si no se pudo guardar, vuelve a su lugar. Devuelve null si salió bien, o por qué no. */
export async function ocultarLook(cuenta: string | null, referenteId: string, look: LookReferente): Promise<MotivoReferentes | null> {
  const clave = claveDe(cuenta, referenteId);
  const seccion = secciones.get(clave);
  if (!seccion?.estado.lugares.some((lugar) => lugar.look.url === look.url)) return null;

  seccion.pendientes += 1;
  cambiar(seccion, ocultar(seccion.historial, look.url));
  let motivo: MotivoReferentes | null = null;
  try {
    await container.ocultarLook.execute(referenteId, look);
  } catch (error) {
    motivo = motivoDe(error);
    cambiar(seccion, volverAMostrar(seccion.historial, look.url));
  }
  seccion.pendientes -= 1;
  soltar(clave, seccion);
  return motivo;
}

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export function looksSnapshot(cuenta: string | null, referenteId: string): EstadoLooks {
  return secciones.get(claveDe(cuenta, referenteId))?.estado ?? CARGANDO;
}

/** Para tests: suscribe sin React. */
export const subscribeLooks = subscribe;

const sinSuscripcion = () => () => undefined;
const sinLooks = () => NO_HAY;

/** Los looks de un referente del buscador que ya tiene ficha. Con id null (los cargados a mano, o todavía sin ficha) no pide nada. */
export function useLooksReferente(referenteId: string | null) {
  const cuenta = useAuth().user?.id ?? null;
  const id = referenteId ?? '';
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, id, listener), [cuenta, id]);
  const mirar = useCallback(() => looksSnapshot(cuenta, id), [cuenta, id]);
  const activo = referenteId !== null;
  const estado = useSyncExternalStore(activo ? suscribir : sinSuscripcion, activo ? mirar : sinLooks, activo ? mirar : sinLooks);
  return {
    estado,
    caido: (url: string, version: VersionDeLook) => lookCaido(cuenta, id, url, version),
    ocultar: (look: LookReferente) => ocultarLook(cuenta, id, look),
    reintentar: () => reintentarLooks(cuenta, id),
  };
}

export type LooksDeLaFicha = ReturnType<typeof useLooksReferente>;
