import { PRENDAS_DE_FOTOS } from '../../../data/seed/prendasDeFotos';
import type { Garment } from '../../../domain/entities/Garment';
import type { PrendaRecreada } from '../../../domain/entities/LookRecreado';
import { describirTuVersion } from './descripcion';

// Campera con números, remera, jean muy ancho y zapatillas.
const [ORIGINALES] = PRENDAS_DE_FOTOS['central-cee'];

const recreadas = (...nombres: (string | null)[]): PrendaRecreada[] =>
  nombres.map((name, indice) => ({
    original: ORIGINALES[indice],
    garment: name === null ? null : ({ name } as Garment),
    parecido: name === null ? null : 'parecida',
    nota: name === null ? null : 'Mismo color',
  }));

describe('describirTuVersion', () => {
  it('nombra lo que hay y lo que falta', () => {
    expect(describirTuVersion(recreadas('Campera negra', 'Remera blanca', 'Jean gris', null))).toBe(
      'Tu versión: Campera negra, Remera blanca, Jean gris. Falta: Zapatillas.',
    );
  });

  it('en plural si falta más de una', () => {
    expect(describirTuVersion(recreadas(null, 'Remera blanca', null))).toBe('Tu versión: Remera blanca. Faltan: Campera con números, Jean muy ancho.');
  });

  it('completo no menciona que falte algo', () => {
    expect(describirTuVersion(recreadas('Campera negra', 'Remera blanca'))).toBe('Tu versión: Campera negra, Remera blanca.');
  });

  it('sin ninguna prenda también se entiende', () => {
    expect(describirTuVersion(recreadas(null, null))).toBe('Tu versión, todavía sin prendas. Faltan: Campera con números, Remera.');
  });
});
