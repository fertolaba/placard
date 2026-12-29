import { useCallback, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { Referente } from '../../domain/entities/Referente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { useAuth } from '../auth/AuthProvider';
import { motivoDe } from '../referentes/mensajes';

// Estado compartido: agregar un referente desde su ficha tiene que verse en Inspiración, y al revés.
// A diferencia de los guardados, esta lista vive en internet: sin conexión tampoco se puede releer, así que se
// recuerda lo último que confirmó la base para volver ahí si falla una escritura.
let mostrados: readonly Referente[] = [];
let confirmados: readonly Referente[] = [];
let leidos = false; // si `confirmados` ya vino de la base
let lectura: object | null = null; // la lectura en camino; si deja de ser la actual, su respuesta se descarta
let cuenta: string | null = null; // de quién es la lista
let generacion = 0; // sube cuando se deja de mostrar la cuenta actual: lo que llegue después se descarta
let pendientes = 0;
let cola: Promise<unknown> = Promise.resolve(); // las escrituras van de a una, en el orden en que se pidieron
const listeners = new Set<() => void>();
// Las que cambiaron mientras se miraban, por id: una lectura que ya estaba en camino puede traer la versión anterior.
const rehechas = new Map<string, Referente>();

const alDia = (lista: readonly Referente[]) => (rehechas.size === 0 ? lista : lista.map((referente) => rehechas.get(referente.id) ?? referente));

function publicar(lista: readonly Referente[]): void {
  mostrados = lista;
  listeners.forEach((listener) => listener());
}

/** Si falla (sin internet, o la base todavía no está lista) no se avisa: Inspiración sigue con los de siempre. */
function leer(): void {
  const esta = {};
  lectura = esta;
  container.getMisReferentes.execute().then(
    (lista) => {
      if (lectura !== esta) return;
      lectura = null;
      leidos = true;
      confirmados = alDia(lista);
      publicar(confirmados);
    },
    () => {
      if (lectura === esta) lectura = null;
    },
  );
}

/** Vuelve a leerlos solo si todavía no se pudo (por ejemplo, la app se abrió sin internet). */
export function reintentarMisReferentes(): void {
  if (!leidos && lectura === null && pendientes === 0 && listeners.size > 0) leer();
}

function terminar(pedida: number, lista: readonly Referente[] | null): void {
  if (pedida !== generacion) {
    if (listeners.size > 0 && pendientes === 0) leer(); // la pantalla se volvió a abrir: se muestra lo que quedó
    return;
  }
  pendientes -= 1;
  if (lista) {
    confirmados = alDia(lista);
    leidos = true;
  }
  if (pendientes > 0) return; // con cambios en camino se espera al último: es el que trae el estado final
  publicar(confirmados);
  if (!lista) leer(); // quizás se llegó a escribir y solo se perdió la respuesta
}

function escribir(siguientes: readonly Referente[], ejecutar: () => Promise<Referente[]>): Promise<MotivoReferentes | null> {
  const pedida = generacion;
  lectura = null; // lo que se esté leyendo ya quedó viejo
  pendientes += 1;
  publicar(siguientes);
  const resultado = cola
    .then(() => {
      if (pedida !== generacion) throw new Error('La sesión cambió'); // nunca se escribe en la cuenta que entró después
      return ejecutar();
    })
    .then(
      (lista) => {
        terminar(pedida, lista);
        return null;
      },
      (error: unknown) => {
        terminar(pedida, null);
        return motivoDe(error);
      },
    );
  cola = resultado;
  return resultado;
}

/**
 * Se ve al instante, primero en la lista, y se escribe atrás; si falla, se vuelve a lo que había.
 * Devuelve null si salió bien, o por qué no, para que la pantalla lo avise.
 */
export function agregarMiReferente(referente: Referente): Promise<MotivoReferentes | null> {
  if (mostrados.some(({ id }) => id === referente.id)) return Promise.resolve(null);
  return escribir([referente, ...mostrados], () => container.agregarReferente.execute(referente.id));
}

/** Lo contrario de agregarMiReferente, con las mismas reglas. */
export function quitarMiReferente(id: string): Promise<MotivoReferentes | null> {
  if (!mostrados.some((referente) => referente.id === id)) return Promise.resolve(null);
  return escribir(
    mostrados.filter((referente) => referente.id !== id),
    () => container.quitarReferente.execute(id),
  );
}

/**
 * La ficha de un referente se rehízo (al elegir sus fotos cambian las claves, la paleta y las prendas): si está en la lista
 * de esa cuenta, se muestra la nueva. No escribe nada ni toca los cambios en camino, y si la cuenta ya es otra no hace nada.
 */
export function actualizarMiReferente(deQuien: string | null, ficha: Referente): void {
  if (deQuien !== cuenta || listeners.size === 0) return;
  rehechas.set(ficha.id, ficha);
  confirmados = alDia(confirmados);
  if (mostrados.some(({ id }) => id === ficha.id)) publicar(alDia(mostrados));
}

function olvidar(): void {
  generacion += 1;
  rehechas.clear();
  mostrados = [];
  confirmados = [];
  leidos = false;
  lectura = null;
  pendientes = 0;
  cola = Promise.resolve();
}

function subscribe(listener: () => void, userId: string | null = null): () => void {
  if (userId !== cuenta) {
    olvidar(); // entró otra cuenta sin pasar por el login
    cuenta = userId;
  }
  listeners.add(listener);
  reintentarMisReferentes();
  return () => {
    listeners.delete(listener);
    // Sin pantallas abiertas (se cerró la sesión) se olvidan: la próxima cuenta no ve los de la anterior.
    if (listeners.size === 0) olvidar();
  };
}

/** La lista que se está mostrando (para tests y para leerla fuera de React). */
export function misReferentesSnapshot(): readonly Referente[] {
  return mostrados;
}

/** Para tests: suscribe sin React. */
export const subscribeMisReferentes = subscribe;

/** Los referentes del buscador que sumó la cuenta con sesión, del más nuevo al más viejo. */
export function useMisReferentes(): readonly Referente[] {
  const userId = useAuth().user?.id ?? null;
  const subscribeUser = useCallback((listener: () => void) => subscribe(listener, userId), [userId]);
  return useSyncExternalStore(subscribeUser, misReferentesSnapshot, misReferentesSnapshot);
}
