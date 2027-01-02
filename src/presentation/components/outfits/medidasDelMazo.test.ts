import { medidasDelMazo } from './medidasDelMazo';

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
