import { LOOKS_A_LA_VISTA } from '../entities/Referente';
import { parseLooksYFicha } from './looksReferente';

const TOPES = { cantidad: 40, maximo: 12, minimoParaFicha: 3 };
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
const revisar = (revision: ReturnType<typeof nota>[], elegidas: unknown[] = revision.map(({ foto }) => foto), ficha: unknown = FICHA, sinNombre: number[] = []) =>
  parseLooksYFicha({ revision, elegidas, ficha }, { ...TOPES, sinNombre: new Set(sinNombre.map((foto) => foto - 1)) });
/** Los números de las fotos que quedan, en orden: son más fáciles de seguir que sus lugares. */
const quedan = (...argumentos: Parameters<typeof revisar>) => revisar(...argumentos)?.elegidas.map((lugar) => lugar + 1);
const varias = (cantidad: number, cambios: (foto: number) => Record<string, unknown> = () => ({})) =>
  Array.from({ length: cantidad }, (_, index) => nota(index + 1, cambios(index + 1)));

describe('parseLooksYFicha: qué fotos entran', () => {
  it('pasa el número de la foto a su lugar en la lista, en el orden que vino', () => {
    expect(revisar(varias(8), [4, 1, 5, 8, 2, 7])?.elegidas).toEqual([3, 0, 4, 7, 1, 6]);
  });

  it.each(['otra_persona', 'grupo', 'tapa', 'texto_o_collage', 'no_corresponde', 'sin_persona', 'inventado', undefined])(
    'anotada como "%s" no entra nunca: ni si la eligió, ni para completar, ni si es la única',
    (resultado) => {
      expect(quedan([nota(1), nota(2, { resultado })])).toEqual([1]);
      expect(quedan([nota(1), nota(2, { resultado })], [1])).toEqual([1]);
      expect(quedan([nota(1, { resultado })])).toEqual([]);
    },
  );

  it.each(['ninguno', 'inventado', undefined])('con encuadre "%s", tampoco', (encuadre) => {
    expect(quedan([nota(1), nota(2, { encuadre })])).toEqual([1]);
  });

  it('descarta los números que no existen, los repetidos y las fotos sin anotar', () => {
    expect(quedan(varias(2), [0, 41, -1, 2.5, '1', null, { foto: 1 }, 2, 2, 20, 1])).toEqual([2, 1]);
  });

  it('anotada dos veces distinto, gana la que la descarta', () => {
    const revision = [nota(1, { resultado: 'grupo' }), nota(1), nota(2), nota(2, { resultado: 'tapa' }), nota(3)];
    expect(quedan(revision, [1, 2, 3])).toEqual([3]);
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

describe('parseLooksYFicha: completar hasta 6', () => {
  it('si eligió menos, suma las que no descartó por algo grave: primero las que sirven y después las que muestran más', () => {
    const revision = [
      nota(1),
      nota(2, { resultado: 'mala_calidad' }),
      nota(3, { encuadre: 'retrato' }),
      nota(4, { encuadre: 'recortado' }),
      nota(5, { resultado: 'texto_o_collage' }),
      nota(6), // servía y no la eligió
      nota(7, { resultado: 'uniforme' }),
      nota(8, { resultado: 'mala_calidad' }),
    ];
    expect(quedan(revision, [1])).toEqual([1, 6, 4, 2, 8, 7]);
    // Un retrato casi no muestra ropa: va solo si no se llega.
    expect(quedan(revision.slice(0, 5), [1])).toEqual([1, 4, 2, 3]);
  });

  it('con 6 elegidas de sesiones distintas no suma ninguna, aunque hayan sobrado', () => {
    expect(quedan(varias(20), [1, 2, 3, 4, 5, 6])).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('una de otra sesión va antes que las elegidas que repiten, y las que repiten no se pierden', () => {
    // Eligió 8 de solo dos sesiones; quedaron cinco sin elegir, cada una de otra.
    const revision = varias(13, (foto) => (foto <= 8 ? { sesion: foto <= 4 ? 101 : 102 } : { encuadre: 'recortado' }));
    expect(quedan(revision, [1, 2, 3, 4, 5, 6, 7, 8])).toEqual([1, 5, 9, 10, 11, 12, 2, 6, 3, 7, 4, 8]);
  });

  it('las que completan tampoco repiten sesión mientras haya otra', () => {
    const revision = [nota(1, { sesion: 1 }), nota(2, { sesion: 1 }), nota(3, { sesion: 2 }), nota(4, { sesion: 2 }), nota(5, { sesion: 3, resultado: 'mala_calidad' })];
    expect(quedan(revision, [1])).toEqual([1, 3, 5, 2, 4]);
  });

  it('las que no nombran a nadie completan después de las que sí, y solo si la IA las anotó como buenas', () => {
    expect(quedan(varias(4), [1, 2], FICHA, [2, 3])).toEqual([1, 2, 4, 3]);
    expect(quedan(varias(6), [1], FICHA, [2, 3, 4, 5, 6])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(quedan(varias(9), [1], FICHA, [2, 3, 4, 5, 6, 7])).toEqual([1, 8, 9, 2, 3, 4]); // y no pasan de 6
    const revision = [
      nota(1),
      nota(2, { encuadre: 'retrato' }),
      nota(3, { sesion: 1 }),
      nota(4, { encuadre: 'rodilla' }),
      nota(5, { resultado: 'mala_calidad' }),
      nota(6, { encuadre: 'recortado' }),
      nota(7, { resultado: 'mala_calidad' }),
    ];
    // La 7 la nombra; la 4 es anónima y buena: va antes que la que repite sesión y que el retrato. La 5 y la 6, anónimas, no entran.
    expect(quedan(revision, [1], FICHA, [4, 5, 6])).toEqual([1, 7, 4, 3, 2]);
  });

  it('las demás que no nombran a nadie entran solo si no quedó ninguna otra', () => {
    const revision = [nota(1, { resultado: 'texto_o_collage' }), nota(2, { resultado: 'otra_persona' }), nota(3, { encuadre: 'recortado' }), nota(4, { resultado: 'mala_calidad' })];
    expect(quedan(revision, [], null, [2, 3, 4])).toEqual([3, 4]);
    expect(quedan([...revision, nota(5)], [], null, [2, 3, 4])).toEqual([5]);
  });

  it('no cuentan para la ficha ni para su confianza', () => {
    expect(revisar(varias(6), [1, 2])).toEqual({ elegidas: [0, 1, 2, 3, 4, 5], ficha: null });
    expect(revisar(varias(6), [1, 2, 3])?.ficha?.confianza).toBe('media');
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
    expect(revisar([nota(1, { resultado: 'grupo' })], [])).toEqual({ elegidas: [], ficha: null });
    expect(revisar([nota(1, { resultado: 'grupo' })], [1])).toEqual({ elegidas: [], ficha: null });
    for (const raw of [null, undefined, 'ninguna', 7, [], {}, { elegidas: [] }, { revision: [] }, { revision: 'todas', elegidas: [1] }]) {
      expect(parseLooksYFicha(raw, TOPES)).toBeNull();
    }
    expect(revisar(varias(3), [99])).toBeNull(); // eligió algo, pero no se sabe qué
    expect(revisar([], [1, 2, 3])).toBeNull(); // no anotó nada: no se puede comprobar
    expect(revisar([], [])).toBeNull(); // ni siquiera las miró
  });
});
