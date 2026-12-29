import { LOOKS_A_LA_VISTA } from '../entities/Referente';
import { ENCUADRES_LOOK, parseLooksYFicha, RESULTADOS_LOOK } from './looksReferente';

const TOPES = { cantidad: 30, maximo: 12, minimoParaFicha: 3 };
const FICHA = {
  estilo: 'Streetwear',
  etiquetas: ['Streetwear'],
  resumen: 'Jeans anchos con camperas de cuero',
  claves: [
    { titulo: 'Abajo bien amplio', descripcion: 'Jeans baggy gastados.' },
    { titulo: 'Una campera que manda', descripcion: 'De cuero sobre algo simple.' },
    { titulo: 'Base simple', descripcion: 'Remera blanca y zapatillas negras.' },
  ],
  paleta: ['Negro', 'Celeste', 'Blanco'],
  prendas: [
    { nombre: 'Campera de cuero negra', categoria: 'arriba', color: 'Negro', corte: 'boxy' },
    { nombre: 'Jean celeste', categoria: 'abajo', color: 'Celeste', corte: 'baggy' },
    { nombre: 'Remera blanca', categoria: 'arriba', color: 'Blanco', corte: 'boxy' },
    { nombre: 'Zapatillas negras', categoria: 'calzado', color: 'Negro', corte: 'no_aplica' },
  ],
  formalidad: 'casual',
  formalidad_min: 'casual',
  formalidad_max: 'deportivo',
  estampas: 'logo-ok',
};

/** La nota de una foto que sirve, de una sesión propia, con los cambios de cada prueba. */
const nota = (foto: number, cambios: Record<string, unknown> = {}) => ({ foto, ropa: 'campera negra', encuadre: 'entero', sesion: foto, resultado: 'sirve', ...cambios });
/** Elige todas las fotos anotadas, en orden, salvo que se diga otra cosa. */
const revisar = (revision: ReturnType<typeof nota>[], elegidas: unknown[] = revision.map(({ foto }) => foto), ficha: unknown = FICHA) =>
  parseLooksYFicha({ revision, elegidas, ficha }, TOPES);
const varias = (cantidad: number, cambios: (foto: number) => Record<string, unknown> = () => ({})) =>
  Array.from({ length: cantidad }, (_, index) => nota(index + 1, cambios(index + 1)));

describe('parseLooksYFicha: qué fotos entran', () => {
  it('pasa el número de la foto a su lugar en la lista, en el orden que vino', () => {
    expect(revisar(varias(5), [4, 1, 5])?.elegidas).toEqual([3, 0, 4]);
  });

  it('un retrato o una tapa de revista no entra en Looks, aunque la IA lo haya elegido', () => {
    const revision = [nota(1), nota(2, { encuadre: 'retrato' }), nota(3, { resultado: 'tapa' }), nota(4, { encuadre: 'recortado' })];
    expect(revisar(revision)?.elegidas).toEqual([0]);
  });

  it.each(RESULTADOS_LOOK.filter((resultado) => resultado !== 'sirve'))('anotada como "%s", no entra', (resultado) => {
    expect(revisar([nota(1), nota(2, { resultado })])?.elegidas).toEqual([0]);
  });

  it('solo entran las de cuerpo entero y las de la rodilla para arriba', () => {
    const revision = [...ENCUADRES_LOOK, 'inventado', undefined].map((encuadre, index) => nota(index + 1, { encuadre }));
    expect(revisar(revision)?.elegidas.map((indice) => revision[indice].encuadre)).toEqual(['entero', 'rodilla']);
  });

  it('descarta los números que no existen, los repetidos y las fotos sin anotar', () => {
    expect(revisar(varias(3), [0, 31, -1, 2.5, '3', null, { foto: 1 }, 2, 2, 20, 1])?.elegidas).toEqual([1, 0]);
  });

  it('anotada dos veces distinto, gana la que la descarta', () => {
    const revision = [nota(1, { resultado: 'grupo' }), nota(1), nota(2), nota(2, { encuadre: 'retrato' }), nota(3)];
    expect(revisar(revision, [1, 2, 3])?.elegidas).toEqual([2]);
  });

  it('deja como mucho el máximo', () => {
    expect(revisar(varias(20))?.elegidas).toHaveLength(12);
  });
});

describe('parseLooksYFicha: el orden', () => {
  it('las de cuerpo entero van antes que las de la rodilla para arriba', () => {
    const revision = varias(4, (foto) => ({ encuadre: foto <= 2 ? 'rodilla' : 'entero' }));
    expect(revisar(revision)?.elegidas).toEqual([2, 3, 0, 1]);
  });

  it('entre las 6 primeras no hay 6 de la misma sesión', () => {
    // Las 8 primeras son de una sola sesión; las otras 4, de la rodilla para arriba y de sesiones distintas.
    const revision = varias(12, (foto) => (foto <= 8 ? { sesion: 1 } : { encuadre: 'rodilla' }));
    const { elegidas } = revisar(revision)!;
    expect(elegidas.slice(0, LOOKS_A_LA_VISTA)).toEqual([0, 8, 9, 10, 11, 1]);
    expect(elegidas).toHaveLength(12);
  });

  it('con 6 sesiones, las 6 primeras son todas distintas, y el recorte no se lleva a ninguna', () => {
    const revision = varias(24, (foto) => ({ sesion: Math.ceil(foto / 4) }));
    const sesiones = revisar(revision)!.elegidas.map((indice) => revision[indice].sesion);
    expect(sesiones).toEqual([1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
  });

  it('si todas son de la misma sesión, van igual', () => {
    expect(revisar(varias(4, () => ({ sesion: 1 })))?.elegidas).toEqual([0, 1, 2, 3]);
  });

  it('sin número de sesión cuenta como una aparte', () => {
    const revision = [nota(1, { sesion: 1 }), nota(2, { sesion: 1 }), nota(3, { sesion: null }), nota(4, { sesion: undefined })];
    expect(revisar(revision)?.elegidas).toEqual([0, 2, 3, 1]);
  });
});

describe('parseLooksYFicha: la ficha', () => {
  it('es la misma que la de texto, y la confianza depende de cuántos looks distintos quedaron', () => {
    expect(revisar(varias(3))?.ficha).toMatchObject({ confianza: 'media', estilo: 'Streetwear', cortes: ['boxy', 'baggy'], graphics: 'logo-ok' });
    expect(revisar(varias(6))?.ficha?.confianza).toBe('alta');
    expect(revisar(varias(6, () => ({ sesion: 1 })))?.ficha?.confianza).toBe('media');
    expect(revisar(varias(3), undefined, { ...FICHA, confianza: 'baja' })?.ficha?.confianza).toBe('media');
  });

  it('con menos de 3 buenas es null y las elegidas quedan igual', () => {
    expect(revisar(varias(2))).toEqual({ elegidas: [0, 1], ficha: null });
    expect(revisar([...varias(2), nota(3, { resultado: 'grupo' })])).toEqual({ elegidas: [0, 1], ficha: null });
  });

  it.each([
    ['null', null],
    ['un texto', 'Streetwear'],
    ['sin prendas', { ...FICHA, prendas: [] }],
    ['con un estilo inventado', { ...FICHA, estilo: 'Grunge' }],
  ])('%s: null, y las elegidas quedan igual', (_, ficha) => {
    expect(revisar(varias(3), undefined, ficha)).toEqual({ elegidas: [0, 1, 2], ficha: null });
  });
});

describe('parseLooksYFicha: respuestas raras', () => {
  it('distingue "ninguna sirve" de una respuesta que no se entiende', () => {
    expect(revisar(varias(3), [])).toEqual({ elegidas: [], ficha: null });
    expect(revisar([nota(1, { resultado: 'grupo' })], [1])).toEqual({ elegidas: [], ficha: null });
    for (const raw of [null, undefined, 'ninguna', 7, [], {}, { elegidas: [] }, { revision: [] }, { revision: 'todas', elegidas: [1] }]) {
      expect(parseLooksYFicha(raw, TOPES)).toBeNull();
    }
    expect(revisar(varias(3), [99])).toBeNull(); // eligió algo, pero no se sabe qué
    expect(revisar([], [1, 2, 3])).toBeNull(); // no anotó nada: no se puede comprobar
  });
});
