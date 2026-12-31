import type { CandidataLook } from './contract';
import { esIdDeFoto, idDeFoto } from '../../domain/services/idDeFoto';
import { fotosElegidas, fotosParaElegir } from './fotosParaElegir';

const foto = (nombre: string, cambios: Partial<CandidataLook> = {}): CandidataLook => ({
  titulo: `Bad Bunny ${nombre}`,
  url: `https://cdn.revista.com/${nombre}.jpg`,
  miniatura: `https://serpapi.com/images/${nombre}.jpeg`,
  paginaUrl: `https://www.revista.com/${nombre}`,
  sitio: 'Revista',
  ...cambios,
});
const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((nombre) => foto(nombre));
const urls = (fotos: { url: string }[]) => fotos.map(({ url }) => url);

describe('idDeFoto', () => {
  it('es corto, siempre el mismo para la misma dirección y distinto para cada una', () => {
    const ids = Array.from({ length: 2_000 }, (_, i) => idDeFoto(`https://cdn.revista.com/foto-${i}.jpg?w=${i % 7}`));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(esIdDeFoto)).toBe(true);
    // Escrito a mano: si cambiara la cuenta, un teléfono con la grilla abierta mandaría ids que ya no existen.
    expect(idDeFoto(A.url)).toBe('15276aaebc5a5a');
  });

  it.each([A.url, '', 'a', `${'0'.repeat(13)}G`, '0'.repeat(15), 'ABCDEF01234567', `${'0'.repeat(14)}\n`, 7, null, ['0'.repeat(14)]])('%j no tiene forma de id', (valor) => {
    expect(esIdDeFoto(valor)).toBe(false);
  });
});

describe('fotosParaElegir', () => {
  it('primero las que eligió la IA en su orden, después el resto y al final las de más; sin el título', () => {
    const fotos = fotosParaElegir([C, A], [A, B, C], [D]);
    expect(urls(fotos)).toEqual(urls([C, A, B, D]));
    expect(fotos[0]).toEqual({ id: idDeFoto(C.url), url: C.url, miniatura: C.miniatura, paginaUrl: C.paginaUrl, sitio: 'Revista' });
  });

  it('sin repetir: tampoco la misma imagen en otro tamaño', () => {
    const grande = foto('x', { url: 'https://i.pinimg.com/originals/ab/cd/ef/abcdef123.jpg' });
    const chica = foto('y', { url: 'https://i.pinimg.com/736x/ab/cd/ef/abcdef123.jpg' });
    expect(urls(fotosParaElegir([], [A, grande], [chica, A, B]))).toEqual(urls([A, grande, B]));
    expect(urls(fotosParaElegir([grande], [A, chica], []))).toEqual(urls([chica, A])); // es la que había elegido la IA
  });

  it('una que eligió la IA y ya no está entre las candidatas no se ofrece: su miniatura venció', () => {
    expect(urls(fotosParaElegir([D, B], [A, B], []))).toEqual(urls([B, A]));
  });
});

describe('fotosElegidas', () => {
  it('las trae en el orden elegido, de las dos listas y sin el título', () => {
    const elegidas = fotosElegidas([D, A, B].map(({ url }) => idDeFoto(url)), [A, B], [C, D]);
    expect(urls(elegidas!)).toEqual(urls([D, A, B]));
    expect(elegidas![0]).not.toHaveProperty('titulo');
  });

  it('con una sola que no sea candidata, ninguna', () => {
    expect(fotosElegidas([A, B, D].map(({ url }) => idDeFoto(url)), [A, B], [C])).toBeNull();
  });

  it('si está en las dos listas vale la renovada', () => {
    const vieja = { ...A, miniatura: 'https://serpapi.com/vencida.jpeg' };
    expect(fotosElegidas([idDeFoto(A.url)], [A], [vieja])![0].miniatura).toBe(A.miniatura);
  });
});
