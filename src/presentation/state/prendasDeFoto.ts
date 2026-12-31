import { useCallback, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { PrendasPorFoto } from '../../domain/repositories/PrendasDeFotoRepository';
import { ReferentesError, type MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { useAuth } from '../auth/AuthProvider';
import { motivoDe } from '../referentes/mensajes';

export type EstadoPrendas =
  | { fase: 'mirando'; confirmado: boolean } // false = todavía no se sabe si está el SQL
  | { fase: 'lista'; prendas: readonly PrendaDeFoto[] } // vacía = no se distingue la ropa
  | { fase: 'falla'; motivo: MotivoReferentes }
  | { fase: 'no-disponible' }; // falta el SQL o la función nueva: la foto se abre como hoy

const SIN_CONFIRMAR: EstadoPrendas = { fase: 'mirando', confirmado: false };
const MIRANDO: EstadoPrendas = { fase: 'mirando', confirmado: true };
const NO_DISPONIBLE: EstadoPrendas = { fase: 'no-disponible' };
const NINGUNA: PrendasPorFoto = new Map();

/**
 * Las prendas de las fotos de un referente, como las ve una cuenta. El análisis es el mismo para todas, pero el límite diario y
 * las fallas no: por eso cada par (cuenta, referente) tiene su cuaderno y lo que llega tarde queda en el suyo. No se borran al
 * cerrar la ficha: lo que ya se vio de una foto no cambia, y al volver a abrirla se ve al instante.
 */
interface Cuaderno {
  delProyecto: boolean; // de un referente cargado a mano: está todo desde el principio y no se pide nada
  analizadas: PrendasPorFoto;
  estados: Map<string, EstadoPrendas>; // solo 'lista' o 'falla'; las demás se están mirando
  lectura: Promise<void> | null; // de las ya analizadas: una sola, salvo que falle
  leidas: boolean; // esa lectura anduvo: el SQL está
  pedidas: Set<string>; // las que se están pidiendo ahora
  abiertas: Map<() => void, string | null>; // cada pantalla, con la foto que muestra; null = solo quiere las que ya se saben
}

const cuadernos = new Map<string, Cuaderno>();
/**
 * Las cuentas para las que ya se supo que falta el SQL o la función: la próxima foto se abre como siempre, sin "Mirando…". Se
 * vuelve a probar al abrir la app.
 */
const sinServicio = new Set<string>();

const claveDeCuenta = (cuenta: string | null) => cuenta ?? '';
const listas = (prendas: PrendasPorFoto) => [...prendas].map(([foto, suyas]) => [foto, { fase: 'lista', prendas: suyas }] as const);

/** El de esa cuenta y ese referente; si es la primera vez, uno nuevo. No pide nada. */
function cuadernoDe(cuenta: string | null, referenteId: string): Cuaderno {
  const clave = `${claveDeCuenta(cuenta)}|${referenteId}`;
  let cuaderno = cuadernos.get(clave);
  if (!cuaderno) {
    const cargadas = container.getPrendasAnalizadas.delProyecto(referenteId);
    const analizadas = cargadas ?? NINGUNA;
    const estados = new Map<string, EstadoPrendas>(listas(analizadas));
    cuaderno = { delProyecto: cargadas !== null, analizadas, estados, lectura: null, leidas: false, pedidas: new Set(), abiertas: new Map() };
    cuadernos.set(clave, cuaderno);
  }
  return cuaderno;
}

const avisar = ({ abiertas }: Cuaderno) => [...abiertas.keys()].forEach((listener) => listener());
const laMuestraAlguien = ({ abiertas }: Cuaderno, fotoId: string) => [...abiertas.values()].includes(fotoId);

function sumar(cuaderno: Cuaderno, nuevas: PrendasPorFoto): void {
  if (nuevas.size === 0) return;
  cuaderno.analizadas = new Map([...cuaderno.analizadas, ...nuevas]);
  listas(nuevas).forEach(([foto, estado]) => cuaderno.estados.set(foto, estado));
  avisar(cuaderno);
}

function marcarSinServicio(cuenta: string | null): void {
  sinServicio.add(claveDeCuenta(cuenta));
  cuadernos.forEach(avisar);
}

async function traerAnalizadas(cuaderno: Cuaderno, referenteId: string): Promise<void> {
  try {
    const analizadas = await container.getPrendasAnalizadas.execute(referenteId);
    if (!analizadas) throw new ReferentesError('no-disponible');
    cuaderno.leidas = true;
    if (analizadas.size > 0) sumar(cuaderno, analizadas);
    else avisar(cuaderno);
  } catch (error) {
    cuaderno.lectura = null; // se prueba de nuevo con la próxima foto
    throw error;
  }
}

/** Las que ya se analizaron. Si dos pantallas las necesitan a la vez, es una sola lectura. */
function leer(cuaderno: Cuaderno, referenteId: string): Promise<void> {
  cuaderno.lectura ??= traerAnalizadas(cuaderno, referenteId);
  return cuaderno.lectura;
}

/** Con `fotoId`, además la mira la IA si nadie la había pedido antes. Nunca falla: cómo salió queda en el cuaderno. */
async function pedir(cuenta: string | null, referenteId: string, fotoId: string | null): Promise<void> {
  const cuaderno = cuadernoDe(cuenta, referenteId);
  const { delProyecto, analizadas, estados, pedidas } = cuaderno;
  if (delProyecto || (fotoId !== null && (analizadas.has(fotoId) || pedidas.has(fotoId)))) return;
  if (fotoId !== null) {
    pedidas.add(fotoId);
    if (estados.delete(fotoId)) avisar(cuaderno); // había fallado
  }
  let falla: MotivoReferentes | null = null;
  try {
    await leer(cuaderno, referenteId);
    const falta = fotoId !== null && !cuaderno.analizadas.has(fotoId) && !sinServicio.has(claveDeCuenta(cuenta));
    if (falta) sumar(cuaderno, new Map([[fotoId, await container.mirarPrendasDeFoto.execute(referenteId, fotoId)]]));
  } catch (error) {
    falla = motivoDe(error);
  }
  if (fotoId !== null) pedidas.delete(fotoId);
  if (falla === 'no-disponible') return marcarSinServicio(cuenta);
  // Una falla se recuerda solo mientras se está mostrando: al volver a abrir la foto se pide de nuevo.
  if (falla && fotoId !== null && laMuestraAlguien(cuaderno, fotoId)) {
    estados.set(fotoId, { fase: 'falla', motivo: falla });
    avisar(cuaderno);
  }
}

/** Lo que se pidió sigue aunque se cierre la pantalla: así queda guardado y la próxima vez ya está. */
function subscribe(cuenta: string | null, referenteId: string, fotoId: string | null, listener: () => void): () => void {
  const cuaderno = cuadernoDe(cuenta, referenteId);
  cuaderno.abiertas.set(listener, fotoId);
  void pedir(cuenta, referenteId, fotoId);
  return () => {
    cuaderno.abiertas.delete(listener);
    const laSiguenMostrando = fotoId === null || laMuestraAlguien(cuaderno, fotoId);
    if (!laSiguenMostrando && cuaderno.estados.get(fotoId)?.fase === 'falla') cuaderno.estados.delete(fotoId);
  };
}

/** Vuelve a pedir una foto que falló. Si ya está, o se está mirando, no hace nada. */
export function reintentarPrendas(cuenta: string | null, referenteId: string, fotoId: string | null): void {
  if (fotoId !== null) void pedir(cuenta, referenteId, fotoId);
}

/** Lo que se está mostrando de una foto (para tests y para leerlo fuera de React). */
export function prendasSnapshot(cuenta: string | null, referenteId: string, fotoId: string | null): EstadoPrendas {
  if (fotoId === null) return NO_DISPONIBLE;
  const { delProyecto, estados, leidas } = cuadernoDe(cuenta, referenteId);
  const estado = estados.get(fotoId);
  if (estado?.fase === 'lista') return estado; // se ve aunque después haya faltado algo
  return delProyecto || sinServicio.has(claveDeCuenta(cuenta)) ? NO_DISPONIBLE : (estado ?? (leidas ? MIRANDO : SIN_CONFIRMAR));
}

/** Las que ya se saben de ese referente (para tests y para leerlo fuera de React). */
export const analizadasSnapshot = (cuenta: string | null, referenteId: string): PrendasPorFoto => cuadernoDe(cuenta, referenteId).analizadas;

/** Para tests: suscribe sin React. */
export const subscribePrendas = subscribe;

const sinSuscripcion = () => () => undefined;

/**
 * Las prendas de la foto que se está viendo, que se piden al abrirla. fotoId null = esa foto no se analiza (las que sumó la
 * cuenta): siempre 'no-disponible', sin pedir nada.
 */
export function usePrendasDeFoto(referenteId: string, fotoId: string | null): { estado: EstadoPrendas; reintentar: () => void } {
  const cuenta = useAuth().user?.id ?? null;
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, referenteId, fotoId, listener), [cuenta, referenteId, fotoId]);
  const mirar = useCallback(() => prendasSnapshot(cuenta, referenteId, fotoId), [cuenta, referenteId, fotoId]);
  const estado = useSyncExternalStore(fotoId === null ? sinSuscripcion : suscribir, mirar, mirar);
  const reintentar = useCallback(() => reintentarPrendas(cuenta, referenteId, fotoId), [cuenta, referenteId, fotoId]);
  return { estado, reintentar };
}

/** Las que ya se saben de ese referente, por el id de la foto. No gasta IA. */
export function usePrendasAnalizadas(referenteId: string): PrendasPorFoto {
  const cuenta = useAuth().user?.id ?? null;
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, referenteId, null, listener), [cuenta, referenteId]);
  const mirar = useCallback(() => analizadasSnapshot(cuenta, referenteId), [cuenta, referenteId]);
  return useSyncExternalStore(suscribir, mirar, mirar);
}
