/** Para dejar de hacer algo que ya nadie espera. */

/** Corta `corte` cuando se corta `signal`, también si ya venía cortada. Devuelve cómo soltarlos: hay que hacerlo al terminar. */
export function atarA(signal: AbortSignal | undefined, corte: AbortController): () => void {
  const cortar = () => corte.abort();
  if (signal?.aborted) cortar();
  signal?.addEventListener('abort', cortar);
  return () => signal?.removeEventListener('abort', cortar);
}
