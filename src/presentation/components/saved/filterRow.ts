export const FILTER_GAP = 8;
export const FILTER_PADDING = 20;
export const MAX_ROW_WIDTH = 480;
/** Lo que medía cada filtro sin elegir cuando eran tres, en un iPhone chico: más angosto, el texto se corta. */
const MIN_BLOCK = 92;
const MAX_FONT_SCALE = 1.2; // el mismo tope que tienen los textos del filtro
const SELECTED_GROWTH = 1.5; // el elegido mide una vez y media lo que los demás

/** Cuánto mide la fila de filtros: todo el ancho si entran, y más (y entonces se desliza) si no. */
export function filterRow(windowWidth: number, fontScale: number, filters: number): { rowWidth: number; blockWidth: number } {
  const around = FILTER_PADDING * 2 + FILTER_GAP * (filters - 1);
  const parts = filters - 1 + SELECTED_GROWTH;
  const fitting = (Math.min(windowWidth, MAX_ROW_WIDTH) - around) / parts;
  const blockWidth = Math.max(fitting, MIN_BLOCK * Math.max(1, Math.min(fontScale, MAX_FONT_SCALE)));
  return { blockWidth, rowWidth: Math.round(blockWidth * parts + around) };
}

/** Hasta dónde se desliza la fila para que el elegido quede en el medio (o lo más cerca que se pueda). */
export function filterOffset(index: number, blockWidth: number, rowWidth: number, viewport: number): number {
  const center = FILTER_PADDING + index * (blockWidth + FILTER_GAP) + (blockWidth * SELECTED_GROWTH) / 2;
  return Math.max(0, Math.min(rowWidth - viewport, Math.round(center - viewport / 2)));
}
