import { SAMPLE_REFERENTES } from '../../data/seed/referentes';
import { descripcionDeClave, MAX_LARGO_CLAVE } from './claves';

describe('descripción de una clave', () => {
  it('las de los cargados a mano se ven igual que siempre', () => {
    for (const { claves } of SAMPLE_REFERENTES) {
      for (const { descripcion } of claves) expect(descripcionDeClave(descripcion)).toBe(descripcion);
    }
  });

  it('una larga de una ficha guardada se acorta sin cortar palabras', () => {
    const larga = 'Combina camperas de cuero oversize con pantalones cargo anchos, cadenas gruesas y zapatillas';
    const corta = descripcionDeClave(larga);
    expect(corta.length).toBeLessThanOrEqual(MAX_LARGO_CLAVE);
    expect(corta).toMatch(/[^\s.,;:]…$/);
    const palabras = larga.split(' ');
    const mostradas = corta.slice(0, -1).split(' ');
    expect(mostradas).toEqual([...palabras.slice(0, mostradas.length - 1), palabras[mostradas.length - 1].replace(/[.,;:]$/, '')]);
  });
});
