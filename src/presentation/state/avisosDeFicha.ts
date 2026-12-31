/**
 * Los avisos que muestra la ficha de un referente aunque salgan de otra pantalla. Al ocultar o borrar una foto se vuelve a la
 * ficha al instante, y si después no se pudo guardar hay que decirlo ahí: la pantalla de la foto ya no existe.
 */
type Oyente = (mensaje: string) => void;

const oyentes = new Map<string, Set<Oyente>>();

/** La ficha sigue montada debajo de la foto, así que lo recibe siempre. Si ya se cerró, no queda nada por avisar. */
export function avisarEnLaFicha(referenteId: string, mensaje: string): void {
  oyentes.get(referenteId)?.forEach((oyente) => oyente(mensaje));
}

export function escucharAvisosDeFicha(referenteId: string, oyente: Oyente): () => void {
  const suyos = oyentes.get(referenteId) ?? new Set<Oyente>();
  oyentes.set(referenteId, suyos.add(oyente));
  return () => {
    suyos.delete(oyente);
    if (suyos.size === 0 && oyentes.get(referenteId) === suyos) oyentes.delete(referenteId);
  };
}
