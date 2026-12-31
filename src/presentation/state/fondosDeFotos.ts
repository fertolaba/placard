import { container } from '../../core/di/container';
import type { Garment } from '../../domain/entities/Garment';
import type { FondoDeFoto } from '../../domain/services/FondoDeFoto';

/**
 * Abrir una foto traba la app un instante. Se espera a que pase este rato sin que aparezcan fotos nuevas: mientras una fila se desliza,
 * aparecen todo el tiempo. Es también la pausa entre una y otra.
 */
const QUIETA_MS = 250;

const fondos = new Map<string, FondoDeFoto | null>(); // null = no se pudo leer: no se insiste hasta reabrir la app
const pedidas = new Map<string, { garment: Garment; porMirar: boolean; listeners: Set<() => void> }>(); // las que están en pantalla
let reloj: ReturnType<typeof setTimeout> | null = null;
let mirando = false;

const claveDe = (garment: Garment | null): string | null => garment?.photoRef ?? garment?.imageUri ?? null;

function anotar(clave: string, fondo: FondoDeFoto | null): void {
  fondos.set(clave, fondo);
  pedidas.get(clave)?.listeners.forEach((listener) => listener());
}

const laSiguiente = () => [...pedidas].filter(([clave, { porMirar }]) => porMirar && !fondos.has(clave)).pop(); // la última que apareció

/** De a una, y con todo quieto. Las que ya salieron de la pantalla no se miran. */
function programar(): void {
  if (reloj) clearTimeout(reloj);
  reloj = null;
  if (mirando || !laSiguiente()) return;
  reloj = setTimeout(() => {
    reloj = null;
    const siguiente = laSiguiente();
    if (!siguiente) return;
    const [clave, { garment }] = siguiente;
    mirando = true;
    void container.detectorDeFondo
      .detectar(garment)
      .catch(() => null)
      .then((fondo) => {
        mirando = false;
        anotar(clave, fondo);
        programar();
      });
  }, QUIETA_MS);
}

/** El fondo de esa foto si ya se sabe; null si todavía no, o si no se pudo leer. */
export function fondoDeFoto(garment: Garment | null): FondoDeFoto | null {
  const clave = claveDe(garment);
  return clave === null ? null : (fondos.get(clave) ?? null);
}

/** Pide el fondo de esa foto mientras esté en pantalla. Si se miró otro día sale enseguida, sin hacer cola. */
export function pedirFondo(garment: Garment | null, listener: () => void): () => void {
  const clave = claveDe(garment);
  if (garment === null || clave === null || fondos.has(clave)) return () => undefined;
  const pedida = pedidas.get(clave) ?? { garment, porMirar: false, listeners: new Set<() => void>() };
  const esNueva = pedida.listeners.size === 0;
  pedida.listeners.add(listener);
  pedidas.set(clave, pedida);
  if (esNueva) {
    void container.detectorDeFondo
      .recordado(garment)
      .catch(() => null)
      .then((fondo) => {
        if (fondo) return anotar(clave, fondo);
        pedida.porMirar = true;
        programar();
      });
  }
  return () => {
    pedida.listeners.delete(listener);
    if (pedida.listeners.size === 0) pedidas.delete(clave);
  };
}
