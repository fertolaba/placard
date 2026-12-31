/** Desde acá un salto es largo: la lista se acerca sin animar y anima solo el final. Así no recorre todo el placard cargando fotos. */
export const TRAMO_FINAL = 2;
/** Cada cuánto se mira si la fila se quedó quieta, por si no llega el aviso de que frenó. */
export const CADA_CUANTO_MS = 120;
/** Más cerca que esto de una prenda, la fila está en esa prenda. */
const JUSTO = 1;

export interface ListaDeFila {
  donde: () => number; // cuánto está deslizada ahora
  mover: (x: number, animado: boolean) => void;
  /** Frenó en una prenda por el dedo o por un toque. Lo que mueve la app ("Mezclar") no confirma nada: ya está elegido. */
  confirmar: (indice: number) => void;
}

/**
 * Lleva la cuenta de por qué se mueve una fila, para que lo elegido y lo que se ve nunca queden distintos. Manda lo último: si la app
 * la lleva a otra prenda a mitad de un deslizamiento, el freno de ese deslizamiento ya no cuenta; si la agarra el dedo, deja de contar
 * adónde la llevaba la app.
 */
export function crearMovimientoDeFila(lista: ListaDeFila) {
  let paso = 1;
  let cantidad = 1;
  let animada = true; // con "reducir movimiento", va directo
  let destino: { indice: number; porToque: boolean } | null = null; // adónde la lleva la app
  let quieta = true;
  let reloj: ReturnType<typeof setTimeout> | null = null;

  const cercana = (x: number) => Math.max(0, Math.min(cantidad - 1, Math.round(x / paso)));
  const estaEn = (indice: number, x: number) => Math.abs(x - indice * paso) < JUSTO;

  function dejarDeMirar(): void {
    if (reloj) clearTimeout(reloj);
    reloj = null;
  }

  /** En la web no hay aviso de freno, y en el teléfono se puede perder: con dos miradas iguales, está quieta. */
  function mirar(): void {
    dejarDeMirar();
    const antes = lista.donde();
    reloj = setTimeout(() => {
      reloj = null;
      if (Math.abs(lista.donde() - antes) >= JUSTO) mirar();
      else quedoEn(lista.donde());
    }, CADA_CUANTO_MS);
  }

  function ir(indice: number, porToque: boolean, animado = animada): void {
    const desde = cercana(lista.donde());
    const salto = indice - desde;
    destino = { indice, porToque };
    quieta = false;
    if (animado && Math.abs(salto) > TRAMO_FINAL) lista.mover((indice - Math.sign(salto) * TRAMO_FINAL) * paso, false);
    lista.mover(indice * paso, animado);
    mirar();
  }

  /** La lista dejó de moverse. */
  function quedoEn(x: number): void {
    dejarDeMirar();
    if (destino) {
      const { indice, porToque } = destino;
      destino = null;
      quieta = true;
      if (!estaEn(indice, x)) lista.mover(indice * paso, false); // algo la cortó en el camino
      if (porToque) lista.confirmar(indice);
      return;
    }
    const indice = cercana(x);
    if (!estaEn(indice, x)) return ir(indice, true); // la frenaron con el dedo entre dos prendas
    quieta = true;
    lista.confirmar(indice);
  }

  return {
    ajustar(medidas: { paso: number; cantidad: number; animada: boolean }): void {
      ({ paso, cantidad, animada } = medidas);
    },

    /** La agarró el dedo. */
    empezo(): void {
      dejarDeMirar();
      destino = null;
      quieta = false;
    },

    /** La soltó: puede seguir con el impulso o haber quedado justo en una prenda, y ahí no hay aviso de freno. */
    solto(): void {
      if (!destino) mirar();
    },

    /** El aviso de freno. Si no es donde la llevaba la app, es de un movimiento que ya no cuenta: de eso se ocupa el reloj. */
    freno(x: number): void {
      if (destino ? estaEn(destino.indice, x) : !quieta) quedoEn(x);
    },

    /** Solo para la web, donde deslizar con la rueda del mouse no avisa nada. */
    rodo(): void {
      if (destino) return;
      quieta = false;
      mirar();
    },

    /** Tocó una vecina. */
    tocar(indice: number): void {
      if (quieta && estaEn(indice, lista.donde())) return;
      ir(indice, true);
    },

    /** La app la lleva a la prenda elegida. `directo`: sin animar, porque cambió el placard y la prenda es la misma en otro lugar. */
    llevar(indice: number, directo = false): void {
      if (quieta && estaEn(indice, lista.donde())) return;
      if (destino?.indice === indice) return; // ya va para ahí
      ir(indice, false, animada && !directo);
    },

    /** La frena donde está y dice en cuál quedó; null si ya estaba quieta. */
    parar(): number | null {
      if (quieta) return null;
      const indice = destino?.indice ?? cercana(lista.donde());
      ir(indice, false, false);
      return indice;
    },

    terminar: dejarDeMirar,
  };
}
