import { container } from '../../core/di/container';
import { faltaMedir, type FondoDeFoto, type FotoDePrenda } from '../../domain/services/FondoDeFoto';

/**
 * Abrir una foto traba la app un instante. Se espera a que pase este rato sin que aparezcan fotos nuevas: mientras una fila se desliza,
 * aparecen todo el tiempo. Es también la pausa entre una y otra.
 */
const QUIETA_MS = 250;

const fondos = new Map<string, FondoDeFoto | null>(); // null = no se pudo leer: no se insiste hasta reabrir la app
const medidasDeNuevo = new Set<string>(); // las de antes de medir la prenda: se vuelven a mirar una vez, y mientras tanto vale lo que se sabía
const pedidas = new Map<string, { foto: FotoDePrenda; porMirar: boolean; listeners: Set<() => void> }>(); // las que están en pantalla
let reloj: ReturnType<typeof setTimeout> | null = null;
let mirando = false;
let enPausa = false;

const claveDe = (foto: FotoDePrenda | null): string | null => foto?.photoRef ?? foto?.imageUri ?? null;

function anotar(clave: string, fondo: FondoDeFoto | null): void {
  fondos.set(clave, fondo);
  pedidas.get(clave)?.listeners.forEach((listener) => listener());
}

function yaEsta(clave: string): boolean {
  const fondo = fondos.get(clave);
  return fondo !== undefined && (fondo === null || !faltaMedir(fondo) || medidasDeNuevo.has(clave));
}

const laSiguiente = () => [...pedidas].filter(([clave, { porMirar }]) => porMirar && !yaEsta(clave)).pop(); // la última que apareció

/** De a una, y con todo quieto. Las que ya salieron de la pantalla no se miran. */
function programar(): void {
  if (reloj) clearTimeout(reloj);
  reloj = null;
  if (mirando || enPausa || !laSiguiente()) return;
  reloj = setTimeout(() => {
    reloj = null;
    const siguiente = laSiguiente();
    if (!siguiente) return;
    const [clave, { foto }] = siguiente;
    mirando = true;
    void container.detectorDeFondo
      .detectar(foto)
      .catch(() => null)
      .then((fondo) => {
        mirando = false;
        medidasDeNuevo.add(clave);
        anotar(clave, fondo ?? fondos.get(clave) ?? null);
        programar();
      });
  }, QUIETA_MS);
}

/** Mientras se arrastra la carta del mazo no se abre ninguna foto. Al soltarla, sigue. */
export function pausarFondos(pausa: boolean): void {
  if (enPausa === pausa) return;
  enPausa = pausa;
  programar();
}

/** El fondo de esa foto si ya se sabe; null si todavía no, o si no se pudo leer. */
export function fondoDeFoto(foto: FotoDePrenda | null): FondoDeFoto | null {
  const clave = claveDe(foto);
  return clave === null ? null : (fondos.get(clave) ?? null);
}

/** Pide el fondo de esa foto mientras esté en pantalla. Si se miró otro día sale enseguida, sin hacer cola. */
export function pedirFondo(foto: FotoDePrenda | null, listener: () => void): () => void {
  const clave = claveDe(foto);
  if (foto === null || clave === null || yaEsta(clave)) return () => undefined;
  const pedida = pedidas.get(clave) ?? { foto, porMirar: false, listeners: new Set<() => void>() };
  const esNueva = pedida.listeners.size === 0;
  pedida.listeners.add(listener);
  pedidas.set(clave, pedida);
  if (esNueva) {
    void container.detectorDeFondo
      .recordado(foto)
      .catch(() => null)
      .then((fondo) => {
        if (fondo) anotar(clave, fondo);
        if (yaEsta(clave)) return;
        pedida.porMirar = true;
        programar();
      });
  }
  return () => {
    pedida.listeners.delete(listener);
    if (pedida.listeners.size === 0) pedidas.delete(clave);
  };
}
