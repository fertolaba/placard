/** Un nombre de prenda entra hasta acá, también en la base. */
export const MAX_NOMBRE_DE_MODELO = 40;

/** 'segura' = muchas fotos iguales con el mismo nombre; 'dudosa' = hay un nombre, pero conviene preguntar; 'nada' = se buscó y no se encontró. */
export const RESULTADOS_DE_MODELO = ['segura', 'dudosa', 'nada'] as const;
export type ResultadoDeModelo = (typeof RESULTADOS_DE_MODELO)[number];

/** Qué pasó con el nombre encontrado. 'puesto' = lo puso la app sola; 'no' = la persona no lo quiso o deshizo: no se pregunta más. */
export const RESPUESTAS_AL_MODELO = ['puesto', 'si', 'no'] as const;
export type RespuestaAlModelo = (typeof RESPUESTAS_AL_MODELO)[number];

/** Lo que se encontró al buscar la foto de un calzado. Se busca una sola vez por prenda. */
export interface ModeloEncontrado {
  resultado: ResultadoDeModelo;
  nombre: string | null; // "Nike SB Dunk Low Rodeo"; null solo si el resultado es 'nada'
  respuesta: RespuestaAlModelo | null; // null = todavía no se puso ni se preguntó
}
