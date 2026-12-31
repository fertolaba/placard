import { PRENDAS_DE_FOTOS } from '../../data/seed/prendasDeFotos';
import { GARMENT_CUTS } from '../entities/Garment';
import { LUGARES_DE_LOOK, MAX_LARGO_NOMBRE_DE_PRENDA, type PrendaDeFoto } from '../entities/PrendaDeFoto';
import { cortesDePrendaDeFoto, leerPrendasGuardadas, parsePrendasDeFoto } from './prendasDeFoto';

const BUZO = { lugar: 'arriba', tipo: 'buzo', nombre: 'Buzo medio cierre', color: 'Gris', secundarios: ['Blanco'], corte: 'boxy', estampado: 'logo', calzado_tipo: 'no_aplica' };
const JEAN = { lugar: 'abajo', tipo: 'jean', nombre: 'Jean ancho', color: 'Celeste', secundarios: [], corte: 'baggy', estampado: 'liso', calzado_tipo: 'no_aplica' };
const ZAPATILLAS = { lugar: 'calzado', tipo: 'zapatillas', nombre: 'Zapatillas', color: 'Blanco', secundarios: [], corte: 'no_aplica', estampado: 'liso', calzado_tipo: 'baja' };

const leer = (...prendas: unknown[]) => parsePrendasDeFoto({ prendas });
/** Cómo queda una prenda; undefined = se descartó. El jean es para llegar al mínimo de dos. */
const leerUna = (cambios: object, base: object = BUZO): PrendaDeFoto | undefined => leer({ ...base, ...cambios }, JEAN)?.find((prenda) => prenda.nombre !== 'Jean ancho');
const nombres = (prendas: readonly PrendaDeFoto[] | null) => prendas?.map((prenda) => prenda.nombre);

describe('parsePrendasDeFoto', () => {
  it('una respuesta completa: de la capa de afuera a los pies, con los colores de la app', () => {
    const campera = { ...BUZO, lugar: 'abrigo', tipo: 'campera', nombre: 'Campera de cuero', color: 'Negro', secundarios: [] };
    expect(leer(ZAPATILLAS, JEAN, BUZO, campera)).toEqual([
      { lugar: 'abrigo', tipo: 'campera', nombre: 'Campera de cuero', color: { name: 'Negro', hex: '#26262B' }, secundarios: [], corte: 'boxy', estampado: 'logo' },
      { lugar: 'arriba', tipo: 'buzo', nombre: 'Buzo medio cierre', color: { name: 'Gris', hex: '#8E8E93' }, secundarios: [{ name: 'Blanco', hex: '#EDEAE4' }], corte: 'boxy', estampado: 'logo' },
      { lugar: 'abajo', tipo: 'jean', nombre: 'Jean ancho', color: { name: 'Celeste', hex: '#9CC3E6' }, secundarios: [], corte: 'baggy', estampado: 'liso' },
      { lugar: 'calzado', tipo: 'zapatillas', nombre: 'Zapatillas', color: { name: 'Blanco', hex: '#EDEAE4' }, secundarios: [], estampado: 'liso', calzadoTipo: 'baja' },
    ]);
  });

  it.each([null, 'prendas', 7, [], {}, [BUZO, JEAN], { prendas: null }, { prendas: 'buzo' }])('%j no se entiende', (raw) => {
    expect(parsePrendasDeFoto(raw)).toBeNull();
  });

  it.each([
    ['ninguna', []],
    ['una sola', [BUZO]],
    ['dos veces la misma', [BUZO, BUZO]],
  ])('con %s no alcanza para un look: queda vacía', (_, prendas) => {
    expect(parsePrendasDeFoto({ prendas })).toEqual([]);
  });

  it('si no alcanza porque alguna vino mal, no se entiende: guardada como vacía quedaría así para todos', () => {
    expect(leer(BUZO, { ...JEAN, tipo: 'vestido' })).toBeNull();
    expect(leer(null, 'buzo', 3, [])).toBeNull();
    expect(nombres(leer(BUZO, JEAN, { ...ZAPATILLAS, tipo: 'patines' }))).toEqual(['Buzo medio cierre', 'Jean ancho']);
  });

  it.each([
    ['unas zapatillas en "abajo"', { ...ZAPATILLAS, lugar: 'abajo' }, 'calzado'],
    ['un buzo en "calzado"', { ...BUZO, lugar: 'calzado' }, 'arriba'],
    ['una campera sin lugar', { ...BUZO, tipo: 'campera', lugar: undefined }, 'arriba'],
  ])('si el lugar no va con el tipo manda el tipo: %s', (_, cruda, lugar) => {
    expect(leerUna({}, cruda)).toMatchObject({ tipo: cruda.tipo, lugar });
  });

  it.each([
    ['un tipo inventado', { tipo: 'poncho' }],
    ['un color inventado', { color: 'Azul petróleo' }],
    ['sin color', { color: null }],
    ['sin nombre', { nombre: '  ' }],
    ['un nombre que no es texto', { nombre: 5 }],
  ])('descarta la prenda con %s', (_, cambios) => {
    expect(leerUna(cambios)).toBeUndefined();
  });

  it('un dato opcional que no está en su lista se descarta solo', () => {
    const prenda = leerUna({ corte: 'no_se_ve', estampado: 'no_se_ve', secundarios: 'Blanco' });
    expect(prenda).toEqual({ lugar: 'arriba', tipo: 'buzo', nombre: 'Buzo medio cierre', color: { name: 'Gris', hex: '#8E8E93' }, secundarios: [] });
    expect(leerUna({ corte: undefined, estampado: null, secundarios: undefined })).toEqual(prenda);
  });

  it.each([
    ['un corte de abajo en un buzo', { corte: 'baggy' }, undefined],
    ['un corte de pollera en un pantalón', { lugar: 'abajo', tipo: 'pantalon', corte: 'tableada' }, undefined],
    ['un corte de pantalón en una pollera', { lugar: 'abajo', tipo: 'pollera', corte: 'baggy' }, undefined],
    ['uno de pollera en una pollera', { lugar: 'abajo', tipo: 'pollera', corte: 'tableada' }, 'tableada'],
    ['un corte en un calzado', { lugar: 'calzado', tipo: 'botas', corte: 'regular' }, undefined],
  ])('corte: %s', (_, cambios, corte) => {
    const prenda = leerUna(cambios);
    expect(prenda).toBeDefined();
    expect(prenda?.corte).toBe(corte);
  });

  it('el tipo de calzado solo vale en un calzado, y si es de la lista', () => {
    expect(leerUna({ calzado_tipo: 'baja' })).not.toHaveProperty('calzadoTipo');
    expect(leerUna({ calzado_tipo: 'botita' }, ZAPATILLAS)?.calzadoTipo).toBe('botita');
    expect(leerUna({ calzado_tipo: 'no_se_ve' }, ZAPATILLAS)).not.toHaveProperty('calzadoTipo');
  });

  it('la tela y el subtipo que se distinguen vienen con la prenda', () => {
    const campera = { lugar: 'abrigo', tipo: 'campera', nombre: 'Campera de cuero', material: 'cuero', subtipo: 'campera_de_cuero' };
    expect(leerUna(campera)).toMatchObject(campera);
    expect(leerUna({ material: 'cuero', subtipo: 'borcego', tipo: 'botas' }, ZAPATILLAS)).toMatchObject({ material: 'cuero', subtipo: 'borcego' });
  });

  it.each(['no_se_ve', 'Frisa', 3, null, undefined])('una tela o un subtipo %j se descartan solos', (valor) => {
    const prenda = leerUna({ material: valor, subtipo: valor });
    expect(prenda).toEqual(leerUna({}));
    expect(prenda).not.toHaveProperty('material');
    expect(prenda).not.toHaveProperty('subtipo');
  });

  it.each([
    ['un buzo no es una campera', { subtipo: 'campera_deportiva' }, undefined],
    ['un cardigan es un sweater', { tipo: 'cardigan', subtipo: 'sweater' }, 'sweater'],
    ['un pantalón no es un jean', { tipo: 'pantalon', subtipo: 'jean' }, undefined],
    ['unos zuecos van con las sandalias', { tipo: 'zuecos', subtipo: 'sandalia' }, 'sandalia'],
  ])('el subtipo tiene que ser de su tipo: %s', (_, cambios, subtipo) => {
    const prenda = leerUna({ ...cambios, material: 'algodon' });
    expect(prenda?.subtipo).toBe(subtipo);
    expect(prenda?.material).toBe('algodon');
  });

  it('los colores secundarios no repiten el principal ni entre ellos, y son hasta tres', () => {
    const secundarios = ['Gris', 'Blanco', 'blanco', 'Dorado', null, 'Rojo', 'Azul', 'Verde'];
    expect(leerUna({ secundarios })?.secundarios.map((color) => color.name)).toEqual(['Blanco', 'Rojo', 'Azul']);
  });

  it('dos calzados quedan en uno: el primero', () => {
    expect(nombres(leer(BUZO, JEAN, ZAPATILLAS, { ...ZAPATILLAS, tipo: 'botas', nombre: 'Borcegos' }))).toEqual(['Buzo medio cierre', 'Jean ancho', 'Zapatillas']);
  });

  it('puede haber dos en el torso, pero la misma no cuenta dos veces aunque cambie de lugar', () => {
    const camisa = { ...BUZO, tipo: 'camisa', nombre: 'Camisa', color: 'Blanco', secundarios: [] };
    expect(nombres(leer(BUZO, camisa, JEAN))).toEqual(['Buzo medio cierre', 'Camisa', 'Jean ancho']);
    const dosVeces = leer({ ...BUZO, lugar: 'abrigo' }, { ...BUZO, nombre: 'Buzo medio cierre gris' }, JEAN);
    expect(dosVeces?.map((prenda) => prenda.lugar)).toEqual(['abrigo', 'abajo']);
  });

  it('si hay más de cinco, salen las últimas del lugar que más tiene: nunca el pantalón ni el calzado', () => {
    const torso = ['Remera', 'Camisa', 'Buzo', 'Chaleco', 'Musculosa'].map((nombre) => ({ ...BUZO, nombre }));
    expect(nombres(leer(...torso, JEAN, ZAPATILLAS))).toEqual(['Remera', 'Camisa', 'Buzo', 'Jean ancho', 'Zapatillas']);
  });
});

describe('el nombre de una prenda', () => {
  it.each([
    ['campera negra de cuero', 'Campera de cuero'],
    ['Zapatillas blancas', 'Zapatillas'],
    ['Pantalón azul marino', 'Pantalón'],
    ['Buzo verde agua con capucha', 'Buzo con capucha'],
    ['Camisa a rayas azul y blanca', 'Camisa a rayas'],
    ['Remera de color crudo', 'Remera'],
    ['Zapatos MARRONES', 'Zapatos'],
  ])('va sin el color: "%s" → "%s"', (nombre, esperado) => {
    expect(leerUna({ nombre })?.nombre).toBe(esperado);
  });

  it.each(['Camisa a rayas', 'Pantalón de corderoy', 'Jean oscuro', 'Rompeviento medio cierre', 'Buzo camuflado'])('"%s" queda igual', (nombre) => {
    expect(leerUna({ nombre })?.nombre).toBe(nombre);
  });

  it('uno largo se corta entre palabras y no termina en "de"', () => {
    expect(leerUna({ nombre: 'Campera universitaria de cuero y lana' })?.nombre).toBe('Campera universitaria');
    expect(leerUna({ nombre: 'x'.repeat(60) })?.nombre).toHaveLength(MAX_LARGO_NOMBRE_DE_PRENDA);
  });

  it('va en una sola línea y sin formato', () => {
    expect(leerUna({ nombre: ' **Buzo**\n con   <b>capucha</b> ' })?.nombre).toBe('Buzo con capucha');
  });
});

describe('cortesDePrendaDeFoto', () => {
  it('son los de su parte del cuerpo', () => {
    expect(cortesDePrendaDeFoto('abrigo', 'campera')).toBe(GARMENT_CUTS.arriba);
    expect(cortesDePrendaDeFoto('arriba', 'top')).toBe(GARMENT_CUTS.arriba);
    expect(cortesDePrendaDeFoto('abajo', 'jean')).toBe(GARMENT_CUTS.abajo);
    expect(cortesDePrendaDeFoto('abajo', 'pollera')).toBe(GARMENT_CUTS.pollera);
    expect(cortesDePrendaDeFoto('calzado', 'botas')).toEqual([]);
  });
});

describe('leerPrendasGuardadas', () => {
  const comoSeGuarda = (prendas: unknown): unknown => JSON.parse(JSON.stringify(prendas));
  const FOTOS = Object.entries(PRENDAS_DE_FOTOS).flatMap(([id, fotos]) => fotos.map((prendas, indice) => [`${id}, foto ${indice + 1}`, prendas] as const));

  it.each(FOTOS)('%s: vuelve igual de la base', (_, prendas) => {
    const enOrden = LUGARES_DE_LOOK.flatMap((lugar) => prendas.filter((prenda) => prenda.lugar === lugar));
    expect(leerPrendasGuardadas(comoSeGuarda(prendas))).toEqual(enOrden);
  });

  it('la tela y el subtipo vuelven de la base, y un análisis viejo sin esos datos se lee igual', () => {
    const vieja = leer(BUZO, JEAN)!;
    expect(leerPrendasGuardadas(comoSeGuarda(vieja))).toEqual(vieja);
    const nueva = leer({ ...BUZO, material: 'frisa', subtipo: 'buzo' }, { ...JEAN, material: 'jean', subtipo: 'jean' })!;
    expect(leerPrendasGuardadas(comoSeGuarda(nueva))).toEqual([
      { ...vieja[0], material: 'frisa', subtipo: 'buzo' },
      { ...vieja[1], material: 'jean', subtipo: 'jean' },
    ]);
    const rota = [{ ...nueva[0], material: 'seda', subtipo: 'jean' }, nueva[1]];
    expect(leerPrendasGuardadas(comoSeGuarda(rota))).toEqual([vieja[0], nueva[1]]);
  });

  it('una lista vacía es una foto que ya se miró, y lo que no es una lista no se entiende', () => {
    expect(leerPrendasGuardadas([])).toEqual([]);
    for (const raw of [null, undefined, {}, 'prendas', { prendas: [] }]) expect(leerPrendasGuardadas(raw)).toBeNull();
  });

  it('el color sale de la lista de la app, no de lo guardado', () => {
    const prendas = [
      { lugar: 'arriba', tipo: 'remera', nombre: 'Remera', color: { name: 'Negro', hex: '#FFFFFF' }, secundarios: [] },
      { lugar: 'abajo', tipo: 'jean', nombre: 'Jean', color: { name: 'Celeste' } },
      { lugar: 'abajo', tipo: 'short', nombre: 'Short', color: 'Negro', secundarios: [] },
    ];
    expect(leerPrendasGuardadas(prendas)?.map((prenda) => prenda.color.hex)).toEqual(['#26262B', '#9CC3E6']);
  });
});
