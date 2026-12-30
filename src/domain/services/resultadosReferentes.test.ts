import { ARTISTAS } from '../../data/seed/artistas';
import { SAMPLE_REFERENTES } from '../../data/seed/referentes';
import { CATEGORIAS_ARTISTA, esIdDeWikidata, type Referente, type ResultadoReferente } from '../entities/Referente';
import {
  buscarEntreConocidos,
  buscarParecidos,
  cambioDeLugar,
  conocidosDelBuscador,
  MAX_PARECIDOS,
  primeroLosExactos,
  reconocer,
  seAdelantoAlguien,
  unirResultados,
} from './resultadosReferentes';

const persona = (id: string, nombre: string, fotoUrl: string | null = null): ResultadoReferente => ({ id, nombre, ocupacion: 'cantante', fotoUrl });
const idsDe = (lista: readonly ResultadoReferente[]) => lista.map(({ id }) => id);

const SOLO_LOS_DE_LA_APP = { artistas: [], cargadosAMano: SAMPLE_REFERENTES, agregados: [], recientes: [] };
const DE_LA_APP = conocidosDelBuscador(SOLO_LOS_DE_LA_APP, null);
const RAUW_DE_INTERNET = persona('Q61586861', 'Rauw Alejandro', 'https://upload.wikimedia.org/rauw.jpg');

describe('conocidosDelBuscador', () => {
  it('cada artista de la app dice quién es en Wikidata y a qué se dedica', () => {
    expect(DE_LA_APP).toHaveLength(SAMPLE_REFERENTES.length);
    for (const { wikidataId, ocupacion } of DE_LA_APP) {
      expect(esIdDeWikidata(wikidataId)).toBe(true);
      expect(ocupacion).not.toBe('');
    }
    expect(new Set(DE_LA_APP.map(({ wikidataId }) => wikidataId)).size).toBe(DE_LA_APP.length);
  });

  const agregado = (id: string, nombre: string) => ({ ...SAMPLE_REFERENTES[0], id, nombre, enWikidata: undefined }) as Referente;

  it('van en el orden de la lista; un artista de la app sale una vez, con su ficha de siempre y los apodos de la lista', () => {
    const lista = [persona('Q1', 'Rosalía'), { ...RAUW_DE_INTERNET, apodos: ['Raúl'] }];
    const conocidos = conocidosDelBuscador({ ...SOLO_LOS_DE_LA_APP, artistas: lista }, null);
    expect(idsDe(conocidos).slice(0, 2)).toEqual(['Q1', 'rauw']);
    expect(conocidos[1]).toMatchObject({ wikidataId: 'Q61586861', fotoUrl: null, apodos: ['Raúl'] });
    expect(conocidos).toHaveLength(DE_LA_APP.length + 1);
  });

  it('los de la cuenta van detrás, por nombre: haberlo abierto último no sube a nadie. Nadie se repite', () => {
    const fuentes = {
      ...SOLO_LOS_DE_LA_APP,
      artistas: [persona('Q1', 'Rosalía')],
      agregados: [agregado('Q2', 'Zoe'), agregado('Q61586861', 'Rauw Alejandro')],
      recientes: [persona('Q4', 'Mía'), persona('Q2', 'Zoe'), persona('Q3', 'Ana'), persona('Q1', 'Rosalía'), persona('rauw', 'Rauw Alejandro')],
    };
    const conocidos = conocidosDelBuscador(fuentes, null);
    expect(idsDe(conocidos)).toEqual(['Q1', ...idsDe(DE_LA_APP), 'Q3', 'Q4', 'Q2']);
    expect(conocidos[conocidos.length - 1].ocupacion).toBe('cantante'); // la del reciente: la ficha no la trae
  });

  it('a un perfil que no ve a los de la app le queda el de la lista, que abre la ficha de internet', () => {
    const recientes = [persona('rauw', 'Rauw Alejandro')]; // lo abrió con otro perfil: esa ficha ya no abre
    expect(conocidosDelBuscador({ ...SOLO_LOS_DE_LA_APP, artistas: [RAUW_DE_INTERNET], recientes }, 'femenino')).toEqual([RAUW_DE_INTERNET]);
  });
});

describe('buscarEntreConocidos', () => {
  it('encuentra desde la primera letra y no trae a nadie con el texto vacío', () => {
    expect(idsDe(buscarEntreConocidos(DE_LA_APP, 'r'))).toContain('rauw');
    expect(idsDe(buscarEntreConocidos(DE_LA_APP, 'Rauw Alejandro'))).toEqual(['rauw']);
    expect(buscarEntreConocidos(DE_LA_APP, '  ')).toEqual([]);
  });

  it('orden: nombre exacto, apodo exacto, los que empiezan así y el resto; a igualdad, el de la lista', () => {
    const lista = [
      persona('Q1', 'La Rosa'),
      persona('Q2', 'Rosa López'),
      { ...persona('Q3', 'Zoe'), apodos: ['Rosa'] },
      persona('Q4', 'Rosalía'),
      persona('Q5', 'Rosa'),
      persona('Q6', 'Drake'),
    ];
    expect(idsDe(buscarEntreConocidos(lista, 'rosa'))).toEqual(['Q5', 'Q3', 'Q2', 'Q4', 'Q1']);
  });

  it('se muestran todos los que coinciden', () => {
    const muchos = Array.from({ length: 30 }, (_, i) => persona(`Q${i + 1}`, `Rosa ${i}`));
    expect(buscarEntreConocidos(muchos, 'rosa')).toHaveLength(30);
  });
});

describe('buscarParecidos', () => {
  it('el que menos se aleja va primero, hay un máximo y también valen los apodos', () => {
    const lista = [persona('Q1', 'Marti'), persona('Q2', 'Marianna'), persona('Q3', 'Mariano'), persona('Q4', 'Mariana'), { ...persona('Q5', 'Zoe'), apodos: ['Marianela'] }];
    const parecidos = buscarParecidos(lista, 'marrianela');
    expect(idsDe(parecidos)[0]).toBe('Q5');
    expect(parecidos.length).toBeLessThanOrEqual(MAX_PARECIDOS);
    expect(buscarParecidos(lista, 'drake')).toEqual([]);
  });
});

describe('la lista de artistas de la app', () => {
  const TODOS = conocidosDelBuscador({ ...SOLO_LOS_DE_LA_APP, artistas: ARTISTAS }, null);
  const primero = (texto: string) => buscarEntreConocidos(TODOS, texto)[0]?.nombre;

  it('cada uno tiene su id de Wikidata, sin repetir, y lo que muestra su fila', () => {
    expect(new Set(idsDe(ARTISTAS)).size).toBe(ARTISTAS.length);
    for (const { id, nombre, ocupacion, fotoUrl, categoria, apodos = [] } of ARTISTAS) {
      expect(esIdDeWikidata(id)).toBe(true);
      expect(CATEGORIAS_ARTISTA).toContain(categoria);
      expect([nombre, ocupacion]).not.toContain('');
      if (fotoUrl !== null) expect(fotoUrl).toMatch(/^https:\/\/(?:thumb|upload)\.wikimedia\.org\/\S+$/);
      expect(apodos).not.toContain(nombre);
    }
  });

  it('están todos los de la app, y juntos no se repite nadie', () => {
    expect(TODOS).toHaveLength(ARTISTAS.length);
    expect(idsDe(TODOS)).toEqual(expect.arrayContaining(idsDe(DE_LA_APP)));
  });

  it('a igual coincidencia van primero los principales, y el resto detrás', () => {
    const nombres = buscarEntreConocidos(TODOS, 'jen').map(({ nombre }) => nombre);
    expect(nombres).toEqual(['Jennie', 'Jenna Ortega', 'Jennifer Lopez', 'Jennifer Lawrence', 'Jennifer Aniston', 'Kendall Jenner']);
  });

  it.each([
    ['cris', 'Cris MJ'],
    ['asap', 'A$AP Rocky'],
    ['A$AP', 'A$AP Rocky'],
    ['carti', 'Playboi Carti'],
    ['rosalia', 'Rosalía'],
    ['conejo malo', 'Bad Bunny'],
    ['ye', 'Kanye West'],
    ['TINI', 'Tini'],
  ])('"%s" encuentra a %s', (texto, nombre) => {
    expect(primero(texto)).toBe(nombre);
  });

  it.each([
    ['playboy carti', 'Playboi Carti'],
    ['rauw alejndro', 'Rauw Alejandro'],
    ['jbalvin', 'J Balvin'],
    ['carol g', 'Karol G'],
  ])('"%s", mal escrito, encuentra a %s', (texto, nombre) => {
    expect((buscarEntreConocidos(TODOS, texto)[0] ?? buscarParecidos(TODOS, texto)[0]).nombre).toBe(nombre);
  });

  it('a quien no está no lo confunde con nadie', () => {
    expect([...buscarEntreConocidos(TODOS, 'cristina del valle'), ...buscarParecidos(TODOS, 'cristina del valle')]).toEqual([]);
  });
});

describe('primeroLosExactos', () => {
  const LISTA = [persona('Q1', 'Rosa López'), persona('Q2', 'Rosalía'), persona('Q3', 'Rosa'), persona('Q4', 'La Rosa'), persona('Q5', 'ROSÁ')];

  it('pasan adelante sin importar tildes ni mayúsculas, y el resto queda en el mismo orden', () => {
    expect(idsDe(primeroLosExactos(LISTA, { texto: 'rosa' }))).toEqual(['Q3', 'Q5', 'Q1', 'Q2', 'Q4']);
    expect(primeroLosExactos(LISTA, { texto: 'ros' })).toEqual(LISTA);
    expect(primeroLosExactos(LISTA, { texto: '' })).toEqual(LISTA);
  });

  it('un nombre artístico que dijo la función va detrás del que se llama así, y reconoce al de la app', () => {
    expect(idsDe(primeroLosExactos(LISTA, { texto: 'rosa', exactos: ['Q4'] }))).toEqual(['Q3', 'Q5', 'Q4', 'Q1', 'Q2']);
    expect(idsDe(primeroLosExactos(DE_LA_APP, { texto: 'benito', exactos: ['Q44333953'] }))[0]).toBe('bad-bunny');
  });

  it('avisa si alguien quedó donde se veía a otra persona', () => {
    const buscado = { texto: 'rosa' };
    const ahora = primeroLosExactos(LISTA, buscado);
    expect(seAdelantoAlguien(LISTA, ahora, buscado)).toBe(true);
    expect(seAdelantoAlguien([LISTA[0]], [LISTA[2]], buscado)).toBe(true); // el que estaba se fue
    expect(seAdelantoAlguien(ahora, ahora, buscado)).toBe(false);
    expect(seAdelantoAlguien([], ahora, buscado)).toBe(false);
    expect(seAdelantoAlguien([LISTA[2]], [LISTA[2], LISTA[0]], buscado)).toBe(false);
  });

  it('cambiar de lugar es que en una fila haya otra persona, no que se sume alguien abajo ni que ahora sea el de la app', () => {
    expect(cambioDeLugar([LISTA[0]], [LISTA[1], LISTA[0]])).toBe(true);
    expect(cambioDeLugar([LISTA[0]], [LISTA[0], LISTA[1]])).toBe(false);
    expect(cambioDeLugar([RAUW_DE_INTERNET], DE_LA_APP.filter(({ id }) => id === 'rauw'))).toBe(false);
  });
});

describe('reconocer', () => {
  it('cambia al que la app conoce por el de la app, en el mismo lugar, y deja al resto', () => {
    const otro = persona('Q1', 'Raúl Pérez');
    expect(idsDe(reconocer([otro, RAUW_DE_INTERNET], DE_LA_APP))).toEqual(['Q1', 'rauw']);
    expect(reconocer([RAUW_DE_INTERNET], [])).toEqual([RAUW_DE_INTERNET]);
  });
});

describe('unirResultados', () => {
  it('los nuevos van abajo, sin repetir ni mover a los que ya se ven', () => {
    const visibles = [persona('Q1', 'Rosa López'), persona('Q2', 'Rosalía')];
    expect(idsDe(unirResultados(visibles, [persona('Q3', 'Rosa Díaz'), persona('Q2', 'Rosalía')]))).toEqual(['Q1', 'Q2', 'Q3']);
  });

  it('al que se veía sin foto se le suma la que llegó, pero el de la app sigue con la suya', () => {
    const foto = 'https://upload.wikimedia.org/rosalia.jpg';
    expect(unirResultados([persona('Q2', 'Rosalía')], [persona('Q2', 'Rosalía', foto)])).toEqual([persona('Q2', 'Rosalía', foto)]);
    const rauw = DE_LA_APP.filter(({ id }) => id === 'rauw');
    expect(unirResultados(rauw, [RAUW_DE_INTERNET])).toEqual(rauw);
  });
});
