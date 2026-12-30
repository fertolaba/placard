import { useCallback, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { ReferenteReciente } from '../../domain/entities/ReferenteReciente';
import { conReciente, sinReciente } from '../../domain/usecases/Recientes';
import { useAuth } from '../auth/AuthProvider';

export interface EstadoRecientes {
  lista: readonly ReferenteReciente[]; // el más nuevo primero
  leyendo: boolean; // todavía no se sabe si había
}

type Cambio = (lista: readonly ReferenteReciente[]) => readonly ReferenteReciente[];

/** Los recientes de una cuenta. Al entrar otra se empieza una nueva: lo que llegue tarde queda en la suya, que ya no se ve. */
interface Libreta {
  cuenta: string | null;
  estado: EstadoRecientes;
  lectura: 'falta' | 'en-camino' | 'lista'; // después de la primera que sale bien no se vuelve a leer: todo cambio pasa por acá
  cambios: Cambio[]; // los hechos antes de poder leer: van encima de lo que había
}

const SIN_LEER: EstadoRecientes = { lista: [], leyendo: true };
const nueva = (cuenta: string | null): Libreta => ({ cuenta, estado: SIN_LEER, lectura: 'falta', cambios: [] });

let actual = nueva(null);
let cola: Promise<unknown> = Promise.resolve(); // las escrituras van de a una, en el orden en que se pidieron
const listeners = new Set<() => void>();

function publicar(libreta: Libreta, estado: EstadoRecientes): void {
  libreta.estado = estado;
  if (libreta === actual) listeners.forEach((listener) => listener());
}

/** El contenedor lee y escribe en la cuenta con sesión, que ya puede ser otra. */
async function comprobarCuenta(cuenta: string | null): Promise<void> {
  const user = await container.getSession.execute();
  if (user === null || user.id !== cuenta) throw new Error('La sesión cambió');
}

async function leer(libreta: Libreta): Promise<void> {
  libreta.lectura = 'en-camino';
  try {
    const guardados = await container.getRecientes.execute();
    await comprobarCuenta(libreta.cuenta);
    libreta.lectura = 'lista';
    // Si alguno ya se había escrito, aplicarlo otra vez da lo mismo.
    const lista = libreta.cambios.reduce<EstadoRecientes['lista']>((anterior, cambio) => cambio(anterior), guardados);
    publicar(libreta, { lista, leyendo: false });
    libreta.cambios = [];
  } catch {
    // Son un extra: el buscador funciona igual. Se prueba otra vez la próxima que se abra.
    libreta.lectura = 'falta';
    publicar(libreta, { ...libreta.estado, leyendo: false });
  }
}

/** Se ve al instante y se escribe atrás. Si no se puede escribir no se avisa: solo se pierde para la próxima vez. */
function cambiar(cuenta: string | null, cambio: Cambio, guardar: () => Promise<unknown>): void {
  if (cuenta !== actual.cuenta) return;
  if (actual.lectura !== 'lista') actual.cambios.push(cambio);
  publicar(actual, { ...actual.estado, lista: cambio(actual.estado.lista) });
  cola = cola
    .then(() => comprobarCuenta(cuenta))
    .then(guardar)
    .catch(() => undefined);
}

/** Alguien cuya ficha se abrió desde el buscador: pasa a ser el primero. */
export function agregarReciente(cuenta: string | null, reciente: ReferenteReciente): void {
  cambiar(
    cuenta,
    (lista) => conReciente(lista, reciente),
    () => container.agregarReciente.execute(reciente),
  );
}

export function quitarReciente(cuenta: string | null, id: string): void {
  cambiar(
    cuenta,
    (lista) => sinReciente(lista, id),
    () => container.quitarReciente.execute(id),
  );
}

export function borrarRecientes(cuenta: string | null): void {
  cambiar(
    cuenta,
    () => [],
    () => container.borrarRecientes.execute(),
  );
}

function subscribe(cuenta: string | null, listener: () => void): () => void {
  if (cuenta !== actual.cuenta) actual = nueva(cuenta);
  listeners.add(listener);
  if (actual.lectura === 'falta') void leer(actual);
  return () => {
    listeners.delete(listener);
  };
}

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export function recientesSnapshot(cuenta: string | null): EstadoRecientes {
  return cuenta === actual.cuenta ? actual.estado : SIN_LEER;
}

/** Para tests: suscribe sin React. */
export const subscribeRecientes = subscribe;

/** Los últimos artistas que abrió la cuenta con sesión desde el buscador. */
export function useRecientes() {
  const cuenta = useAuth().user?.id ?? null;
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, listener), [cuenta]);
  const mirar = useCallback(() => recientesSnapshot(cuenta), [cuenta]);
  const { lista, leyendo } = useSyncExternalStore(suscribir, mirar, mirar);
  const agregar = useCallback((reciente: ReferenteReciente) => agregarReciente(cuenta, reciente), [cuenta]);
  const quitar = useCallback((id: string) => quitarReciente(cuenta, id), [cuenta]);
  const borrarTodos = useCallback(() => borrarRecientes(cuenta), [cuenta]);
  return { recientes: lista, leyendo, agregar, quitar, borrarTodos };
}
