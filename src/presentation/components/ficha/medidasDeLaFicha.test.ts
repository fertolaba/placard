import { altoDeLaFoto, altoDeLaRecienCargada, anchoDelContenido, medidasDeMiniatura, type Pantalla } from './medidasDeLaFicha';

const pantalla = (ancho: number, alto: number, top: number, bottom: number, letra = 1): Pantalla => ({ ancho, alto, margenes: { top, bottom }, letra });
const CHICO = pantalla(375, 667, 20, 0);
const MEDIANO = pantalla(390, 844, 47, 34);
const GRANDE = pantalla(430, 932, 59, 34);

/** Barra, botón, nombre con su línea, cuatro filas y espacios, con la letra normal. */
const LO_DEMAS = 48 + 58 + 44 + 18 + 226 + 22;

describe('la foto de la ficha', () => {
  it('en un iPhone chico cede alto: el nombre y las cuatro filas entran sin deslizar', () => {
    const alto = altoDeLaFoto(CHICO);
    expect(alto + LO_DEMAS + 20 + 12).toBeLessThanOrEqual(667);
    expect(alto).toBeGreaterThanOrEqual(200);
  });

  it('en uno mediano o grande también entra lo que va debajo de las filas', () => {
    expect(altoDeLaFoto(MEDIANO) + LO_DEMAS + 47 + 34 + 70).toBeLessThanOrEqual(844);
    expect(altoDeLaFoto(MEDIANO)).toBeGreaterThanOrEqual(240);
    expect(altoDeLaFoto(GRANDE)).toBeGreaterThan(altoDeLaFoto(MEDIANO));
  });

  it('con letra grande se achica, pero no desaparece ni pasa de cuadrada', () => {
    for (const base of [CHICO, MEDIANO, GRANDE]) {
      const altos = [0.8, 1, 1.5, 2, 3.1].map((letra) => altoDeLaFoto({ ...base, letra }));
      expect(altos).toEqual([...altos].sort((a, b) => b - a));
      expect(Math.min(...altos)).toBeGreaterThanOrEqual(160);
      expect(Math.max(...altos)).toBeLessThanOrEqual(anchoDelContenido(base.ancho));
    }
    expect(altoDeLaFoto(pantalla(1024, 1366, 24, 20))).toBeLessThanOrEqual(anchoDelContenido(1024));
  });
});

describe('recién cargada', () => {
  it('entra entera en un iPhone chico y en uno grande, con la frase en dos renglones', () => {
    for (const base of [CHICO, MEDIANO, GRANDE]) {
      const { top, bottom } = base.margenes;
      const hoja = base.alto - top - 10;
      const lista = altoDeLaRecienCargada(base) + 16 + 44 + 44 + 16 + medidasDeMiniatura(base.ancho).alto + 8;
      expect(52 + lista + 8 + 50 + 4 + 50 + Math.max(bottom, 12)).toBeLessThanOrEqual(hoja);
    }
  });

  it('las tres miniaturas entran en el ancho y son bastante altas para llevar una prenda arriba de la otra', () => {
    for (const ancho of [320, 375, 430]) {
      const una = medidasDeMiniatura(ancho);
      expect(una.ancho * 3 + 20).toBeLessThanOrEqual(anchoDelContenido(ancho));
      expect(una.alto).toBeGreaterThanOrEqual(una.ancho * 1.25);
    }
  });
});
