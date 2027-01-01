import { CATEGORIAS_DE_ROPA, GARMENT_SUBTIPOS, type Garment, type GarmentCategory, type Subtipo } from '../entities/Garment';
import { SUBTIPOS_DE_TIPO } from '../entities/PrendaDeFoto';
import { cercaniaDeTipos, esSubtipoDeportivo, relacionEntre, SUBTIPOS_CERCANOS, tipoDeGarment } from './tipoDePrenda';

function prenda(name: string, category: GarmentCategory, extra: Partial<Garment> = {}): Garment {
  return {
    id: name,
    name,
    category,
    colorHex: '#26262B',
    colorName: 'Negro',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

describe('tipoDeGarment', () => {
  it.each<[string, GarmentCategory, string]>([
    ['Remera negra', 'arriba', 'remera'],
    ['Remera polo', 'arriba', 'chomba'],
    ['Remera musculosa', 'arriba', 'musculosa'],
    ['Campera deportiva', 'arriba', 'campera'],
    ['Campera de jean', 'arriba', 'campera'],
    ['Rompeviento Nike', 'arriba', 'campera'],
    ['Blazer gris', 'arriba', 'saco'],
    ['Abrigo largo', 'arriba', 'tapado'],
    ['Buzo canguro', 'arriba', 'buzo'],
    ['Suéter crudo', 'arriba', 'sweater'],
    ['Pulóver', 'arriba', 'sweater'],
    ['Crop top', 'top', 'top'],
    ['Lencero negro', 'top', 'top'],
    ['Chino beige', 'abajo', 'pantalon'],
    ['Pantalón de vestir', 'abajo', 'pantalon'],
    ['Pantalón cargo', 'abajo', 'cargo'],
    ['Pantalón deportivo', 'abajo', 'jogging'],
    ['Jogger tech negro', 'abajo', 'jogging'],
    ['Pantalón corto', 'abajo', 'short'],
    ['Short de jean', 'abajo', 'short'],
    ['Jeans rotos', 'abajo', 'jean'],
    ['Calzas', 'abajo', 'calza'],
    ['Minifalda', 'pollera', 'pollera'],
    ['De jean con tablas', 'pollera', 'pollera'],
    ['Botitas', 'calzado', 'botas'],
    ['Borcegos', 'calzado', 'botas'],
    ['Crocs verdes', 'calzado', 'zuecos'],
    ['Ojotas Nike', 'calzado', 'sandalias'],
    ['Mis Samba', 'calzado', 'zapatillas'],
    ['Zapatos de taco', 'calzado', 'tacos'],
    ['Zapatos', 'calzado', 'zapatos'],
    ['Mocasín de cuero', 'calzado', 'mocasines'],
  ])('"%s" (%s) es %s', (name, category, tipo) => {
    expect(tipoDeGarment(prenda(name, category))).toBe(tipo);
  });

  it('la ropa de fútbol: "Remera de Boca" es una camiseta y los botines van con las zapatillas', () => {
    expect(tipoDeGarment(prenda('Remera de Boca', 'arriba', { sporty: true }))).toBe('camiseta');
    expect(tipoDeGarment(prenda('Campera de Boca', 'arriba', { sporty: true }))).toBe('campera');
    expect(tipoDeGarment(prenda('Botines', 'calzado', { sporty: true }))).toBe('zapatillas');
    expect(tipoDeGarment(prenda('Botines de cuero', 'calzado', { calzadoTipo: 'botita' }))).toBe('botas');
  });

  it('si el nombre no dice qué es, lo deduce de los otros datos', () => {
    expect(tipoDeGarment(prenda('Las de siempre', 'calzado', { calzadoTipo: 'baja' }))).toBe('zapatillas');
    expect(tipoDeGarment(prenda('Los del casamiento', 'calzado', { calzadoTipo: 'baja', classic: true }))).toBe('zapatos');
    expect(tipoDeGarment(prenda('Los de la montaña', 'calzado', { calzadoTipo: 'botita' }))).toBe('botas');
  });

  it.each<[string, GarmentCategory, Subtipo, string]>([
    ['Nike Tech', 'arriba', 'campera_deportiva', 'campera'],
    ['Buzo Nike', 'arriba', 'campera_deportiva', 'campera'], // el subtipo dice más que el nombre
    ['Sweater crudo', 'arriba', 'sweater', 'sweater'],
    ['Cardigan crudo', 'arriba', 'sweater', 'cardigan'],
    ['El de lana', 'arriba', 'sweater', 'sweater'],
    ['Zapatos de taco', 'calzado', 'zapato', 'tacos'],
    ['Los del casamiento', 'calzado', 'zapato', 'zapatos'],
    ['Crocs verdes', 'calzado', 'sandalia', 'zuecos'],
    ['Birkenstock', 'calzado', 'sandalia', 'sandalias'],
  ])('"%s" (%s) con subtipo %s es %s', (name, category, subtipo, tipo) => {
    expect(tipoDeGarment(prenda(name, category, { subtipo }))).toBe(tipo);
  });

  it('todos los subtipos de ropa tienen un tipo, y un accesorio ninguno', () => {
    for (const subtipo of GARMENT_SUBTIPOS.accesorio) expect(tipoDeGarment(prenda('Zapatillas', 'accesorio', { subtipo }))).toBeNull();
    for (const category of CATEGORIAS_DE_ROPA) {
      for (const subtipo of GARMENT_SUBTIPOS[category]) {
        const tipo = tipoDeGarment(prenda('La de siempre', category, { subtipo }));
        expect(tipo && SUBTIPOS_DE_TIPO[tipo]).toContain(subtipo);
      }
    }
  });

  it('null si no hay forma de saberlo', () => {
    expect(tipoDeGarment(prenda('Nike Tech negra', 'arriba'))).toBeNull();
    expect(tipoDeGarment(prenda('Calzado negro', 'calzado'))).toBeNull();
    expect(tipoDeGarment(prenda('El negro ancho', 'abajo'))).toBeNull();
  });
});

describe('cercaniaDeTipos', () => {
  it.each([
    ['buzo', 'buzo', 'mismo'],
    ['buzo', 'campera', 'muy-cercano'],
    ['zapatos', 'mocasines', 'muy-cercano'],
    ['zapatos', 'zapatillas', 'cumple'],
    ['tapado', 'campera', 'cumple'],
    ['tapado', 'remera', 'lejos'],
    ['tapado', 'camiseta', 'lejos'],
    ['jean', 'short', 'lejos'],
  ] as const)('%s y %s: %s, en los dos sentidos', (uno, otro, cercania) => {
    expect(cercaniaDeTipos(uno, otro)).toBe(cercania);
    expect(cercaniaDeTipos(otro, uno)).toBe(cercania);
  });

  it('sin saber qué es una de las dos, no opina', () => {
    expect(cercaniaDeTipos('buzo', null)).toBeNull();
  });
});

describe('los subtipos', () => {
  it.each<[Subtipo, Subtipo, string]>([
    ['jogger', 'jogger', 'mismo'],
    ['jogger', 'pantalon_deportivo', 'cercano'],
    ['chino', 'pantalon_de_vestir', 'cercano'],
    ['borcego', 'bota', 'cercano'],
    ['zapato', 'mocasin', 'cercano'],
    ['crop_top', 'top_de_tiras', 'cercano'],
    ['strapless', 'corset', 'cercano'],
    ['pollera_corta', 'pollera_short', 'cercano'],
    ['pollera_midi', 'pollera_larga', 'cercano'],
    ['pollera_corta', 'pollera_midi', 'distinto'],
    ['campera_de_cuero', 'campera_deportiva', 'distinto'],
  ])('%s y %s: %s, en los dos sentidos', (uno, otro, relacion) => {
    expect(relacionEntre(SUBTIPOS_CERCANOS, uno, otro)).toBe(relacion);
    expect(relacionEntre(SUBTIPOS_CERCANOS, otro, uno)).toBe(relacion);
  });

  it('sin el subtipo de alguna, no opina', () => {
    expect(relacionEntre(SUBTIPOS_CERCANOS, 'buzo', undefined)).toBeNull();
    expect(relacionEntre(SUBTIPOS_CERCANOS, undefined, undefined)).toBeNull();
  });

  it('deportivo: sí, no, o no alcanza para saberlo', () => {
    expect((['campera_deportiva', 'campera_de_cuero', 'zapatilla', 'short'] as const).map(esSubtipoDeportivo)).toEqual([true, false, null, null]);
  });
});
