/** Una memoria chica que se vence, mientras la función siga viva. */

const MAX_RECORDADOS = 300;

export interface Memoria<T> {
  /** undefined = no está o ya venció. */
  leer(clave: string): T | undefined;
  guardar(clave: string, valor: T): void;
  cantidad(): number;
}

export function crearMemoria<T>(ahora: () => Date, recordarMs: number): Memoria<T> {
  const recordados = new Map<string, { valor: T; vence: number }>();
  return {
    leer(clave) {
      const recordado = recordados.get(clave);
      return recordado && recordado.vence > ahora().getTime() ? recordado.valor : undefined;
    },
    guardar(clave, valor) {
      const hora = ahora().getTime();
      recordados.delete(clave);
      recordados.set(clave, { valor, vence: hora + recordarMs });
      // Lo más viejo está primero: se va lo que venció y, si no alcanza el lugar, también lo que sigue.
      for (const [vieja, { vence }] of recordados) {
        if (vence > hora && recordados.size <= MAX_RECORDADOS) break;
        recordados.delete(vieja);
      }
    },
    cantidad: () => recordados.size,
  };
}
