import { altoDelEncabezado, lugarDelEncabezado, medidasDelMazo } from './medidasDelMazo';

it('en una pantalla de 390 son las del diseño', () => {
  expect(medidasDelMazo(390, 500, 1)).toMatchObject({ ancho: 358, alto: 466, altoFotos: 356, gesto: 1, asoman: 22 });
});

it('en un iPhone SE entra en el alto libre, y el texto ocupa lo mismo', () => {
  const se = medidasDelMazo(375, 412, 1);
  expect(se.alto + se.asoman).toBeLessThanOrEqual(413);
  expect(se.alto - se.altoFotos).toBe(466 - 356);
  expect(se.gesto).toBe(se.escala);
});

it('en uno grande crece, sin que haya que arrastrar más', () => {
  expect(medidasDelMazo(430, 600, 1)).toMatchObject({ ancho: 398, gesto: 1 });
});

it('con letra grande el texto crece y las fotos ceden, hasta un mínimo', () => {
  const [normal, grande] = [medidasDelMazo(390, 500, 1), medidasDelMazo(390, 500, 3)];
  expect(grande.alto).toBe(normal.alto);
  expect(grande.altoFotos).toBeLessThan(normal.altoFotos);
  expect(medidasDelMazo(375, 200, 3).altoFotos).toBeGreaterThanOrEqual(227);
});

describe('el lugar para el encabezado de "Por estilo"', () => {
  /** Lo que hay entre los botones del mazo y la barra de abajo, contando los 8 que el mazo ya deja sobre la barra. */
  const debajoDeLosBotones = (ventana: number, altoLibre: number, letra = 1) => {
    const lugar = lugarDelEncabezado(altoLibre, letra);
    const { alto, asoman, escala } = medidasDelMazo(ventana, altoLibre - lugar, letra);
    return { debajo: altoLibre + 8 - alto - asoman, escala };
  };
  /** Dónde termina cada renglón del encabezado, desde los botones. */
  const POR_ESTILO = 10 + 3 + 20;
  const ENTERO = 10 + 56;

  it('con la letra normal el encabezado mide 56', () => {
    expect(altoDelEncabezado(1)).toBe(56);
  });

  it('en 390×844 entra entero sobre la barra, y la carta queda cerca del 90 %', () => {
    const { debajo, escala } = debajoDeLosBotones(390, 510);
    expect(debajo).toBeGreaterThanOrEqual(ENTERO);
    expect(escala).toBeGreaterThan(0.88);
    expect(escala).toBeLessThan(0.93);
  });

  it('en un iPhone SE asoma solo "Por estilo", sin un pedazo del segundo renglón', () => {
    const { debajo, escala } = debajoDeLosBotones(375, 412);
    expect(debajo).toBeGreaterThanOrEqual(POR_ESTILO);
    expect(debajo).toBeLessThanOrEqual(POR_ESTILO + 2 + 7); // 7: el aire que lleva arriba la letra del segundo
    expect(escala).toBeGreaterThan(0.75);
  });

  it('en uno grande entra entero, y la carta sigue más grande que en uno común', () => {
    const { debajo, escala } = debajoDeLosBotones(430, 589);
    expect(debajo).toBeGreaterThanOrEqual(ENTERO);
    expect(escala).toBeGreaterThan(1);
  });

  it('con letra grande el lugar crece', () => {
    expect(lugarDelEncabezado(510, 1.3)).toBeGreaterThan(lugarDelEncabezado(510, 1));
    expect(debajoDeLosBotones(390, 510, 1.3).debajo).toBeGreaterThanOrEqual(10 + altoDelEncabezado(1.3));
  });
});
