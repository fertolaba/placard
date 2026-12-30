/**
 * Cuánto tarda cada paso de una búsqueda. Solo guarda nombres de pasos y milisegundos, y los dos son fijos en el código:
 * no hay forma de que en el registro termine lo que alguien buscó ni un dato de su cuenta.
 */
export type Paso = 'cuenta' | 'tablas' | 'wikipedia-es' | 'wikipedia-en' | 'wikidata' | 'ocupaciones' | 'fotos';
export type Nota = 'sin una Wikipedia' | 'sin todas las fotos' | 'cancelada' | 'con error';

export interface Cronometro {
  /** Hace la tarea y anota cuánto duró, termine bien o mal. */
  medir<T>(paso: Paso, tarea: () => Promise<T>): Promise<T>;
  anotar(nota: Nota): void;
  /** "cuenta 80, wikipedia-es 210, wikidata 640, fotos 300, total 1180 ms (sin todas las fotos)" */
  resumen(): string;
}

export function crearCronometro(ahora: () => Date = () => new Date()): Cronometro {
  const hora = () => ahora().getTime();
  const inicio = hora();
  const tiempos = new Map<Paso, number>();
  const notas = new Set<Nota>();
  return {
    async medir(paso, tarea) {
      const desde = hora();
      try {
        return await tarea();
      } finally {
        tiempos.set(paso, (tiempos.get(paso) ?? 0) + hora() - desde);
      }
    },
    anotar: (nota) => void notas.add(nota),
    resumen() {
      const pasos = [...tiempos, ['total', hora() - inicio] as const].map(([paso, ms]) => `${paso} ${ms}`);
      return `${pasos.join(', ')} ms${notas.size > 0 ? ` (${[...notas].join(', ')})` : ''}`;
    },
  };
}
