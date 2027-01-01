import { useEffect, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { toastEnVoz, type ToastAction } from '../components/toastAction';

const COMUN_MS = 4000;
const CON_ACCION_MS = 8000; // hay que llegar a tocarla
const VECES_CON_LECTOR = 3; // con VoiceOver hay que escucharlo y después encontrar el botón

/** Un aviso de algo que terminó por su cuenta: se ve en la pantalla que se esté mirando. */
export interface AvisoGeneral {
  texto: string;
  accion?: ToastAction;
  fijo?: boolean; // no se va solo: se lo cambia por otro
}

export interface AvisoEnFila extends AvisoGeneral {
  id: number;
}

let ultimoId = 0;
let fila: readonly AvisoEnFila[] = [];
let lugares: readonly object[] = []; // dónde se pueden mostrar: el último tapa a los demás
let tapas = 0; // lo que ahora los taparía a todos: la cámara, una hoja, un menú
let aLaVista: AvisoEnFila | null = null;
let anunciado: AvisoEnFila | null = null;
let reloj: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

/** El tiempo corre acá, y solo mientras se ve: al cerrarse un modal, el aviso sigue en la pantalla de abajo sin empezar de nuevo. */
function actualizar(): void {
  const ahora = lugares.length > 0 && tapas === 0 ? (fila[0] ?? null) : null;
  if (ahora !== aLaVista) {
    clearTimeout(reloj);
    aLaVista = ahora;
    if (ahora) void mostrar(ahora);
  }
  listeners.forEach((listener) => listener());
}

async function mostrar(aviso: AvisoEnFila): Promise<void> {
  if (anunciado !== aviso && Platform.OS !== 'web') {
    AccessibilityInfo.announceForAccessibilityWithOptions(toastEnVoz(aviso.texto, aviso.accion), { queue: true });
  }
  anunciado = aviso;
  if (aviso.fijo) return;
  const conLector = await AccessibilityInfo.isScreenReaderEnabled().catch(() => false);
  if (aLaVista !== aviso) return;
  clearTimeout(reloj); // si se tapó y se destapó mientras se averiguaba, ya hay uno
  reloj = setTimeout(() => quitar(aviso.id), (aviso.accion ? CON_ACCION_MS : COMUN_MS) * (conLector ? VECES_CON_LECTOR : 1));
}

function quitar(id: number): void {
  fila = fila.filter((aviso) => aviso.id !== id);
  actualizar();
}

/** Se muestra cuando terminen los que ya estaban. Devuelve con qué cambiarlo. */
export function avisarEnTodaLaApp(aviso: AvisoGeneral): number {
  ultimoId += 1;
  fila = [...fila, { ...aviso, id: ultimoId }];
  actualizar();
  return ultimoId;
}

/** Lo que dice pasa a ser otra cosa, en el mismo lugar. Si ya no está, no hace nada. */
export function cambiarAviso(id: number, aviso: AvisoGeneral): void {
  fila = fila.map((uno) => (uno.id === id ? { ...aviso, id } : uno));
  actualizar();
}

export function olvidarAvisos(): void {
  fila = [];
  actualizar();
}

/** Mientras algo tapa la pantalla, los avisos esperan. Devuelve cómo destaparla. */
export function taparAvisos(): () => void {
  let tapada = true;
  tapas += 1;
  actualizar();
  return () => {
    if (!tapada) return;
    tapada = false;
    tapas -= 1;
    actualizar();
  };
}

export function useTapaAvisos(tapa: boolean): void {
  useEffect(() => (tapa ? taparAvisos() : undefined), [tapa]);
}

function suscribir(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function ocuparLugar(lugar: object, raiz: boolean): () => void {
  lugares = raiz ? [lugar, ...lugares] : [...lugares, lugar];
  actualizar();
  return () => {
    lugares = lugares.filter((uno) => uno !== lugar);
    actualizar();
  };
}

/** El aviso que tiene que mostrar este lugar; null si no hay o si le toca a otro que está más arriba. */
export function useAvisoDeTodaLaApp(raiz: boolean): AvisoEnFila | null {
  const [lugar] = useState(() => ({}));
  useEffect(() => ocuparLugar(lugar, raiz), [lugar, raiz]);
  const leer = () => (lugares.at(-1) === lugar ? aLaVista : null);
  return useSyncExternalStore(suscribir, leer, leer);
}
