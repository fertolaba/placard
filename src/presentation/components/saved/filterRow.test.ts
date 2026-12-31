import { FILTER_GAP, FILTER_PADDING, filterOffset, filterRow } from './filterRow';

it('si entran, la fila mide todo el ancho, como con tres', () => {
  const { rowWidth, blockWidth } = filterRow(480, 1, 3);
  expect(rowWidth).toBe(480);
  expect(blockWidth).toBeCloseTo((480 - FILTER_PADDING * 2 - FILTER_GAP * 2) / 3.5);
});

it.each([375, 430])('con cuatro en un iPhone de %i no se achican: la fila se desliza', (width) => {
  const { rowWidth, blockWidth } = filterRow(width, 1, 4);
  expect(blockWidth).toBeGreaterThanOrEqual(92);
  expect(rowWidth).toBeGreaterThan(width);
});

it('el elegido queda entero a la vista, sin pasarse de las puntas', () => {
  const width = 375;
  const { rowWidth, blockWidth } = filterRow(width, 1, 4);
  const offsets = [0, 1, 2, 3].map((index) => filterOffset(index, blockWidth, rowWidth, width));
  expect(offsets[0]).toBe(0);
  expect(offsets[3]).toBe(rowWidth - width);
  offsets.forEach((offset, index) => {
    const left = FILTER_PADDING + index * (blockWidth + FILTER_GAP) - offset;
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left + blockWidth * 1.5).toBeLessThanOrEqual(width);
  });
});

it('si entran todos, no se desliza', () => {
  const { rowWidth, blockWidth } = filterRow(480, 1, 3);
  expect(filterOffset(2, blockWidth, rowWidth, 480)).toBe(0);
});
