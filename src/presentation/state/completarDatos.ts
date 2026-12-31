import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { ResultadoDeCompletar } from '../../domain/usecases/CompletarDatosDePrendas';
import { useAuth } from '../auth/AuthProvider';
import { notifyDataChanged, useDataVersion } from './dataVersion';

export interface EstadoDeCompletar {
  /** Prendas que se pueden completar. null = no se sabe. */
  faltan: number | null;
  /** La vuelta en marcha. `cortando` = se pidió cortar y falta que termine la prenda en curso. */
  enCurso: { van: number; total: number; cortando: boolean } | null;
  /** Cómo terminó la última vuelta. Se olvida al cerrar Perfil después de verlo. */
  resultado: ResultadoDeCompletar | null;
}

const NADA: EstadoDeCompletar = { faltan: null, enCurso: null, resultado: null };

/** Cada cuenta tiene el suyo: el avance de una nunca se ve en otra, aunque llegue tarde. */
interface Cuaderno {
  estado: EstadoDeCompletar;
  conteo: object | null; // el que está en camino; si deja de ser el actual, su respuesta se descarta
  listeners: Set<() => void>;
}

const cuadernos = new Map<string, Cuaderno>();

function cuadernoDe(cuenta: string | null): Cuaderno {
  const clave = cuenta ?? '';
  const cuaderno = cuadernos.get(clave) ?? { estado: NADA, conteo: null, listeners: new Set() };
  cuadernos.set(clave, cuaderno);
  return cuaderno;
}

function publicar(cuaderno: Cuaderno, cambios: Partial<EstadoDeCompletar>): void {
  cuaderno.estado = { ...cuaderno.estado, ...cambios };
  cuaderno.listeners.forEach((listener) => listener());
}

/** Cuenta las que faltan. Con una vuelta en marcha no hace falta: al terminar dice cuántas quedaron. */
export async function contarPendientes(cuenta: string | null): Promise<void> {
  const cuaderno = cuadernoDe(cuenta);
  if (cuaderno.estado.enCurso) return;
  const este = {};
  cuaderno.conteo = este;
  const faltan = await container.completarDatosDePrendas.pendientes().catch(() => null);
  if (cuaderno.conteo === este) publicar(cuaderno, { faltan });
}

/** Termina la prenda que se está mirando y para. */
export function cortarCompletar(cuenta: string | null): void {
  const cuaderno = cuadernoDe(cuenta);
  const { enCurso } = cuaderno.estado;
  if (enCurso && !enCurso.cortando) publicar(cuaderno, { enCurso: { ...enCurso, cortando: true } });
}

/** Completa las que faltan, de a una. Sigue aunque se cierre Perfil; si cambia la cuenta, se corta sola. */
export async function completarDatos(cuenta: string | null): Promise<void> {
  const cuaderno = cuadernoDe(cuenta);
  if (cuaderno.estado.enCurso) return;
  cuaderno.conteo = null;
  publicar(cuaderno, { enCurso: { van: 0, total: cuaderno.estado.faltan ?? 0, cortando: false }, resultado: null });

  let otraCuenta = false;
  const dejarDeEscuchar = container.getSession.subscribe((user) => {
    if ((user?.id ?? null) === cuenta) return;
    otraCuenta = true;
    cortarCompletar(cuenta);
  });
  const cortando = () => cuaderno.estado.enCurso?.cortando ?? false;
  // Nunca falla: si algo salió mal, lo dice el resultado.
  const resultado = await container.completarDatosDePrendas.execute({
    sigue: () => !cortando(),
    onAvance: ({ van, total }) => publicar(cuaderno, { enCurso: { van, total, cortando: cortando() } }),
  });
  dejarDeEscuchar();

  publicar(cuaderno, { faltan: resultado.faltan, enCurso: null, resultado: otraCuenta ? null : resultado });
  // Una sola vez al final: con cada prenda se volverían a leer todas las pantallas.
  if (resultado.completadas > 0 && !otraCuenta) notifyDataChanged();
}

function subscribe(cuenta: string | null, listener: () => void): () => void {
  const cuaderno = cuadernoDe(cuenta);
  cuaderno.listeners.add(listener);
  return () => {
    cuaderno.listeners.delete(listener);
    if (cuaderno.listeners.size === 0) cuaderno.estado = { ...cuaderno.estado, resultado: null };
  };
}

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export const completarSnapshot = (cuenta: string | null): EstadoDeCompletar => cuadernoDe(cuenta).estado;

/** Para tests: suscribe sin React. */
export const subscribeCompletar = subscribe;

/** Completar la tela, el subtipo y la zona de los colores de las prendas ya cargadas de la cuenta con sesión. */
export function useCompletarDatos() {
  const cuenta = useAuth().user?.id ?? null;
  const version = useDataVersion();
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, listener), [cuenta]);
  const mirar = useCallback(() => completarSnapshot(cuenta), [cuenta]);
  const estado = useSyncExternalStore(suscribir, mirar, mirar);

  useEffect(() => {
    void contarPendientes(cuenta);
  }, [cuenta, version]);

  return { estado, empezar: () => void completarDatos(cuenta), cortar: () => cortarCompletar(cuenta) };
}
