import { erroresDeTipeo } from './nombreParecido';

describe('erroresDeTipeo', () => {
  it.each([
    ['Rauw Alejandro', 'rauw alejndro', 1],
    ['Playboi Carti', 'playboy carti', 1],
    ['Playboi Carti', 'playboycarti', 1],
    ['Drake', 'darke', 1], // dos letras al revés
    ['Karol G', 'carol g', 1],
    ['Rosalía', 'rozalia', 1],
    ['Billie Eilish', 'bilie elish', 2],
    ['Rauw Alejandro', 'rauw alejn', 1], // a medio escribir
    ['J Balvin', 'jbalvin', 0],
    ['Jay-Z', 'jayz', 0],
  ])('%s: "%s" tiene %i', (nombre, texto, errores) => {
    expect(erroresDeTipeo(nombre, texto)).toBe(errores);
  });

  it.each([
    ['Raúl Cáceres', 'rauw alejandro'],
    ['Emilia Mernes', 'emilia clarke'],
    ['Cris MJ', 'cristina del valle'],
    ['Christian Nodal', 'cristina'],
    ['Drake', 'brake'], // otra inicial
    ['Duki', 'doki'], // en una palabra corta, una letra ya es otro nombre
    ['Bad Bunny', '¿?'],
    ['', 'drake'],
  ])('%s: "%s" es otra persona', (nombre, texto) => {
    expect(erroresDeTipeo(nombre, texto)).toBeNull();
  });
});
