import { crearCronometro } from './cronometro';

describe('el cronómetro', () => {
  const conReloj = () => {
    const reloj = { hora: 0 };
    return { reloj, cronometro: crearCronometro(() => new Date(reloj.hora)) };
  };

  it('anota cada paso y el total, en milisegundos', async () => {
    const { reloj, cronometro } = conReloj();
    const tardar = (ms: number) => async () => {
      reloj.hora += ms;
      return ms;
    };
    expect(await cronometro.medir('wikipedia-es', tardar(210))).toBe(210);
    await cronometro.medir('wikidata', tardar(640));
    reloj.hora += 10;
    expect(cronometro.resumen()).toBe('wikipedia-es 210, wikidata 640, total 860 ms');
    cronometro.anotar('sin todas las fotos');
    expect(cronometro.resumen()).toBe('wikipedia-es 210, wikidata 640, total 860 ms (sin todas las fotos)');
  });

  it('un paso que falla también queda anotado, y el error pasa de largo', async () => {
    const { reloj, cronometro } = conReloj();
    const fallar = async () => {
      reloj.hora += 30;
      throw new Error('con el texto buscado');
    };
    await expect(cronometro.medir('wikidata', fallar)).rejects.toThrow('con el texto buscado');
    expect(cronometro.resumen()).toBe('wikidata 30, total 30 ms');
  });
});
