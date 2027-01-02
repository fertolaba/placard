import { MAX_NOMBRE_DE_MODELO } from '../entities/ModeloDeCalzado';
import { parseDetalleDePrenda, parseGarmentAnalysis, parseModelo, parsePunta, parseZonasDeColor, PUNTA_SEPARACION_MINIMA } from './garmentAnalysis';

function analysis(tipo: string, es_deportiva: boolean, extra: Record<string, unknown> = {}) {
  return {
    esPrenda: true,
    tipo,
    categoria: 'arriba',
    manga: 'corta',
    temporadas: ['verano'],
    corte: 'regular',
    es_deportiva,
    color_dominante: '',
    colores_secundarios: [],
    ...extra,
  };
}

it.each([
  ['gorra', 'Gorra trucker', 'Verde', 'Gorra verde'],
  ['medias', 'Medias', 'Blanco', 'Medias blancas'],
  ['lentes', 'Anteojos', 'Negro', 'Lentes negros'],
  ['rinonera', 'Riñonera', 'Negro', 'Riñonera negra'],
])('un accesorio (%s): categoría, subtipo y nombre con su color, y de todo el año', (subtipo, tipo, color, nombre) => {
  const raw = analysis(tipo, true, { categoria: 'accesorio', subtipo, color_dominante: color, material: 'algodon' });
  expect(parseGarmentAnalysis(raw)).toMatchObject({
    type: nombre,
    category: 'accesorio',
    subtipo,
    seasons: ['verano', 'entretiempo', 'invierno'],
    cut: null,
    material: null,
    sporty: false,
  });
});

describe('parseGarmentAnalysis: clima de la ropa de arriba', () => {
  const de = (tipo: string, extra: Record<string, unknown>) => parseGarmentAnalysis(analysis(tipo, false, { temporadas: [], ...extra }))!;
  const clima = (tipo: string, material: string, grosor?: unknown) => de(tipo, { material, grosor }).seasons;

  it('lo deciden la tela y el grosor, no el tipo de prenda', () => {
    expect(clima('Remera', 'algodon', 'fina')).toEqual(['verano']);
    expect(clima('Remera', 'algodon', 'gruesa')).toEqual(['verano', 'entretiempo']);
    expect(clima('Chomba', 'algodon', 'fina')).toEqual(['verano']);
    expect(clima('Chomba', 'punto', 'gruesa')).toEqual(['entretiempo']);
  });

  it.each([undefined, null, 'no_se_ve', 'no_aplica', 'Fina', 'gordísima', 3, ['fina']])('con %j como grosor, es igual que "media"', (grosor) => {
    for (const manga of ['larga', 'corta', 'sin_mangas']) {
      const detection = de('Remera', { material: 'algodon', manga, grosor });
      expect(detection.grosor).toBeNull();
      expect(detection.seasons).toEqual(de('Remera', { material: 'algodon', manga, grosor: 'media' }).seasons);
    }
  });

  it('las épocas que diga la IA se ignoran en "arriba" y "top"', () => {
    for (const categoria of ['arriba', 'top']) {
      expect(de('Remera', { categoria, material: 'algodon', grosor: 'fina', temporadas: ['invierno'] })).toMatchObject({ grosor: 'fina', seasons: ['verano'] });
    }
  });

  it('en lo demás se respetan, y el grosor no se usa', () => {
    for (const categoria of ['abajo', 'pollera', 'calzado']) {
      const extra = { categoria, material: 'algodon', grosor: 'fina' };
      expect(de('Prenda', { ...extra, temporadas: ['invierno'] })).toMatchObject({ sleeve: null, grosor: null, seasons: ['invierno'] });
      expect(de('Prenda', extra).seasons).toBeNull();
    }
  });

  it('distingue sin mangas de manga corta', () => {
    const extra = { material: 'algodon', grosor: 'media' };
    expect(de('Musculosa', { ...extra, manga: 'sin_mangas' })).toMatchObject({ sleeve: 'sin_mangas', seasons: ['verano'] });
    expect(de('Remera', { ...extra, manga: 'corta' })).toMatchObject({ sleeve: 'corta', seasons: ['verano', 'entretiempo'] });
  });

  it('sin saber la manga no se propone ninguno, aunque la IA diga uno', () => {
    for (const manga of ['no_aplica', 'tres_cuartos', undefined]) {
      expect(de('Remera', { manga, material: 'algodon', temporadas: ['verano'] })).toMatchObject({ sleeve: null, seasons: null });
    }
  });
});

describe('parseGarmentAnalysis: prenda clásica', () => {
  it('respeta al modelo en una prenda claramente clásica', () => {
    expect(parseGarmentAnalysis(analysis('Chomba', false, { es_clasica: true }))?.classic).toBe(true);
  });

  it('asume que no es clásica si el modelo no lo dice', () => {
    expect(parseGarmentAnalysis(analysis('Chomba', false))?.classic).toBe(false);
  });

  it('nunca es clásica con corte oversize o baggy, aunque el corte no corresponda a la categoría', () => {
    expect(parseGarmentAnalysis(analysis('Camisa', false, { es_clasica: true, corte: 'oversize' }))?.classic).toBe(false);
    expect(parseGarmentAnalysis(analysis('Camisa', false, { es_clasica: true, corte: 'baggy' }))?.classic).toBe(false);
  });

  it('nunca es clásica si el tipo la delata, sin distinguir mayúsculas', () => {
    for (const tipo of ['Buzo', 'HOODIE', 'Jogger', 'Zapatillas', 'Camiseta de fútbol', 'Musculosa']) {
      expect(parseGarmentAnalysis(analysis(tipo, false, { es_clasica: true }))?.classic).toBe(false);
    }
  });
});

describe('parseGarmentAnalysis: camiseta de fútbol', () => {
  it('una musculosa no es deportiva aunque el modelo diga que sí', () => {
    expect(parseGarmentAnalysis(analysis('Musculosa', true))?.sporty).toBe(false);
  });

  it('una camiseta de fútbol con mangas sigue siendo deportiva', () => {
    expect(parseGarmentAnalysis(analysis('Camiseta de fútbol', true))?.sporty).toBe(true);
  });

  it('una "Musculosa NBA" no es deportiva', () => {
    expect(parseGarmentAnalysis(analysis('Musculosa NBA', true))?.sporty).toBe(false);
  });

  it('compara sin distinguir mayúsculas ni tildes', () => {
    expect(parseGarmentAnalysis(analysis('CAMISETA DE BÁSQUET', true))?.sporty).toBe(false);
    expect(parseGarmentAnalysis(analysis('Camiseta de basquet', true))?.sporty).toBe(false);
  });

  it('no marca como deportiva lo que el modelo no marcó', () => {
    expect(parseGarmentAnalysis(analysis('Camiseta de fútbol', false))?.sporty).toBe(false);
  });
});

describe('parseGarmentAnalysis: tipo de calzado', () => {
  const shoe = (extra: Record<string, unknown>) =>
    analysis('Zapatillas', false, { categoria: 'calzado', manga: 'no_aplica', corte: 'no_aplica', ...extra });

  it('usa los cuatro tipos válidos en calzado', () => {
    for (const tipo of ['baja', 'gruesa', 'alta', 'botita']) {
      expect(parseGarmentAnalysis(shoe({ calzado_tipo: tipo }))?.calzadoTipo).toBe(tipo);
    }
  });

  it('un valor fuera de la lista queda en null', () => {
    expect(parseGarmentAnalysis(shoe({ calzado_tipo: 'mocasin' }))?.calzadoTipo).toBeNull();
    expect(parseGarmentAnalysis(shoe({ calzado_tipo: 'no_aplica' }))?.calzadoTipo).toBeNull();
    expect(parseGarmentAnalysis(shoe({ calzado_tipo: 3 }))?.calzadoTipo).toBeNull();
  });

  it('si el modelo no devuelve el campo, la prenda se detecta igual con null', () => {
    const detection = parseGarmentAnalysis(shoe({}));
    expect(detection?.category).toBe('calzado');
    expect(detection?.calzadoTipo).toBeNull();
  });

  it('en una prenda que no es calzado queda en null aunque el modelo mande un tipo', () => {
    expect(parseGarmentAnalysis(analysis('Remera', false, { calzado_tipo: 'baja' }))?.calzadoTipo).toBeNull();
  });
});

describe('hacia dónde apunta un calzado', () => {
  const respuesta = (punta: unknown, punta_x: unknown, talon_x: unknown) => ({ punta, punta_x, talon_x });
  const cargada = (visto: object, categoria = 'calzado') => parseGarmentAnalysis(analysis('Zapatillas', false, { categoria, ...visto }));

  /** El mismo resultado en el pedido chico y al cargar la prenda, que se detecta igual aunque no se sepa. */
  const esperar = (visto: object, punta: 'izquierda' | 'derecha' | null) => {
    expect(parsePunta(visto)).toBe(punta);
    expect(cargada(visto)).toMatchObject({ category: 'calzado', punta });
  };

  it('a la izquierda y a la derecha, cuando el lado coincide con las medidas', () => {
    esperar(respuesta('izquierda', 90, 880), 'izquierda');
    esperar(respuesta('derecha', 880, 90), 'derecha');
    esperar(respuesta('izquierda', 0, 1000), 'izquierda'); // los bordes de la foto también valen
    esperar(respuesta('derecha', 1000, 0), 'derecha');
  });

  it('si no se sabe queda en null, aunque las medidas parezcan claras', () => {
    for (const punta of ['no_se_sabe', 'no_aplica']) esperar(respuesta(punta, 90, 880), null);
    esperar(respuesta('no_se_sabe', 0, 0), null);
  });

  it('si el lado y las medidas se contradicen, null', () => {
    esperar(respuesta('derecha', 90, 880), null);
    esperar(respuesta('izquierda', 880, 90), null);
  });

  it('si la punta y el talón están casi a la misma altura del ancho, null', () => {
    for (const separacion of [0, 1, PUNTA_SEPARACION_MINIMA - 1]) {
      esperar(respuesta('izquierda', 400, 400 + separacion), null);
      esperar(respuesta('derecha', 400 + separacion, 400), null);
    }
    esperar(respuesta('izquierda', 400, 400 + PUNTA_SEPARACION_MINIMA), 'izquierda');
    esperar(respuesta('derecha', 400 + PUNTA_SEPARACION_MINIMA, 400), 'derecha');
  });

  it.each([-1, 1001, 5000, NaN, Infinity, '90', null, undefined, true, [90]])('con %p en una de las medidas, null', (rara) => {
    esperar(respuesta('izquierda', rara, 880), null);
    esperar(respuesta('derecha', rara, 90), null);
    esperar(respuesta('izquierda', 90, rara), null);
    esperar(respuesta('derecha', 880, rara), null);
  });

  it.each(['Izquierda', 'arriba', '', 1, null, undefined, ['izquierda']])('con %p como lado, null', (punta) => {
    esperar(respuesta(punta, 90, 880), null);
  });

  it('en lo que no es calzado siempre es null', () => {
    for (const categoria of ['arriba', 'top', 'abajo', 'pollera']) {
      expect(cargada(respuesta('izquierda', 90, 880), categoria)).toMatchObject({ category: categoria, punta: null });
    }
  });

  it.each([null, undefined, 'izquierda', 7, [], {}])('con %j no se sabe, y no rompe', (raw) => {
    expect(parsePunta(raw)).toBeNull();
  });
});

describe('modelo de un calzado', () => {
  const visto = (marca: unknown, linea: unknown, modelo_seguro: unknown = true) => ({ marca, linea, modelo_seguro });
  const cargada = (campos: object, categoria = 'calzado') => parseGarmentAnalysis(analysis('Zapatillas', false, { categoria, ...campos }));

  it.each([
    ['Nike', 'SB Dunk Low', 'Nike SB Dunk Low'],
    ['Asics', 'Gel-1130', 'Asics Gel-1130'],
    ['Converse', 'Chuck 70', 'Converse Chuck 70'],
    ['Dr. Martens', '1460', 'Dr. Martens 1460'],
    ['New Balance', '990v6', 'New Balance 990v6'],
    ['Nike', "Air Force 1 '07", "Nike Air Force 1 '07"],
    [' Adidas ', ' NMD_R1 ', 'Adidas NMD R1'],
  ])('%s y %s son "%s"', (marca, linea, modelo) => {
    expect(parseModelo(visto(marca, linea))).toBe(modelo);
    expect(cargada(visto(marca, linea))).toMatchObject({ type: 'Zapatillas', category: 'calzado', modelo });
  });

  it.each([
    ['Nike', 'Nike SB Dunk Low', 'Nike SB Dunk Low'],
    ['Nike SB', 'SB Dunk Low', 'Nike SB Dunk Low'],
    ['nike', 'NIKE Air Max 97', 'NIKE Air Max 97'],
    ['Dr. Martens', 'Dr Martens 1460', 'Dr Martens 1460'],
    ['Jordan', 'Air Jordan 1 High', 'Air Jordan 1 High'],
  ])('la marca no se repite: %s y %s', (marca, linea, modelo) => {
    expect(parseModelo(visto(marca, linea))).toBe(modelo);
  });

  it('la marca sola, o la línea sola, no es un modelo', () => {
    for (const [marca, linea] of [['Nike', ''], ['Nike', 'Nike'], ['New Balance', 'Balance'], ['', 'Dunk Low'], ['Nike', undefined], [undefined, 'Dunk Low']]) {
      expect(parseModelo(visto(marca, linea))).toBeNull();
    }
  });

  it.each([false, 'true', 1, null, undefined, 'sí'])('si no dice que está segura (%p), null', (seguro) => {
    expect(cargada({ marca: 'Nike', linea: 'SB Dunk Low', modelo_seguro: seguro })).toMatchObject({ category: 'calzado', modelo: null });
  });

  it.each(['no_aplica', 'No se ve', 'Desconocida', 'N/A', 'sin marca', 'genérica', 'Zapatillas', 'unknown', 7, null, ['Dunk'], { linea: 'Dunk' }, '<b>Dunk</b>', 'Dunk Low / Blazer', '¿Dunk?', '...', '   '])(
    'con %j en la marca o en la línea, null, y la prenda se detecta igual',
    (raro) => {
      expect(cargada(visto('Nike', raro))).toMatchObject({ type: 'Zapatillas', category: 'calzado', modelo: null });
      expect(cargada(visto(raro, 'SB Dunk Low'))).toMatchObject({ type: 'Zapatillas', category: 'calzado', modelo: null });
    },
  );

  it('entra en 40 letras sin cortar una palabra', () => {
    const modelo = parseModelo(visto('Nike', 'Air Zoom Pegasus Turbo Next Nature Flyknit'))!;
    expect(modelo).toBe('Nike Air Zoom Pegasus Turbo Next Nature');
    expect(modelo.length).toBeLessThanOrEqual(MAX_NOMBRE_DE_MODELO);
    expect(parseModelo(visto('Nike', 'x'.repeat(41)))).toBeNull(); // quedaría la marca sola
  });

  it('en lo que no es calzado siempre es null', () => {
    for (const categoria of ['arriba', 'top', 'abajo', 'pollera']) expect(cargada(visto('Nike', 'SB Dunk Low'), categoria)?.modelo).toBeNull();
  });

  it('si la IA no lo devuelve, la prenda se detecta igual con null', () => {
    expect(cargada({})).toMatchObject({ type: 'Zapatillas', category: 'calzado', modelo: null });
  });

  it.each([null, undefined, 'Nike', 7, [], {}])('con %j no hay modelo, y no rompe', (raw) => {
    expect(parseModelo(raw)).toBeNull();
  });
});

describe('parseGarmentAnalysis: estampado', () => {
  it('acepta liso, logo y grafico', () => {
    for (const estampado of ['liso', 'logo', 'grafico']) {
      expect(parseGarmentAnalysis(analysis('Campera', false, { estampado }))?.estampado).toBe(estampado);
    }
  });

  it('un valor fuera de la lista, o que no vino, queda en null', () => {
    expect(parseGarmentAnalysis(analysis('Campera', false, { estampado: 'rayado' }))?.estampado).toBeNull();
    expect(parseGarmentAnalysis(analysis('Campera', false))?.estampado).toBeNull();
  });
});

describe('parseGarmentAnalysis: diseño del calzado', () => {
  const estampadoOf = (estampado: string, color_dominante: string, colores_secundarios: string[], categoria = 'calzado') =>
    parseGarmentAnalysis(analysis('Zapatilla', false, { categoria, estampado, color_dominante, colores_secundarios }))?.estampado;

  it('la Dunk verde oliva y violeta da "grafico" aunque el modelo diga "logo"', () => {
    expect(estampadoOf('logo', 'Verde oliva', ['Violeta'])).toBe('grafico');
    expect(estampadoOf('logo', 'Violeta', ['Verde oliva', 'Blanco'])).toBe('grafico');
    expect(estampadoOf('grafico', 'Verde oliva', ['Violeta'])).toBe('grafico');
  });

  it('una Samba o una Dunk en blanco y negro sigue siendo "logo"', () => {
    expect(estampadoOf('logo', 'Blanco', ['Negro'])).toBe('logo');
    expect(estampadoOf('logo', 'Negro', ['Blanco', 'Marrón'])).toBe('logo');
  });

  it('un color fuerte solo en los detalles, o sin otro color, no la cambia', () => {
    expect(estampadoOf('logo', 'Blanco', ['Rojo'])).toBe('logo');
    expect(estampadoOf('logo', 'Rojo', [])).toBe('logo');
    expect(estampadoOf('liso', 'Rojo', ['Blanco'])).toBe('liso');
  });

  it('en la ropa vale lo que dijo el modelo', () => {
    expect(estampadoOf('logo', 'Verde oliva', ['Violeta'], 'arriba')).toBe('logo');
  });
});

describe('parseGarmentAnalysis: tela y subtipo', () => {
  const detalleOf = (extra: Record<string, unknown>) => {
    const detection = parseGarmentAnalysis(analysis('Campera', false, extra));
    return detection && { material: detection.material, subtipo: detection.subtipo };
  };

  it('acepta los valores de la lista', () => {
    expect(detalleOf({ material: 'cuero', subtipo: 'campera_de_cuero' })).toEqual({ material: 'cuero', subtipo: 'campera_de_cuero' });
    expect(detalleOf({ material: 'tecnico', subtipo: 'campera_deportiva' })).toEqual({ material: 'tecnico', subtipo: 'campera_deportiva' });
    expect(detalleOf({ categoria: 'calzado', material: 'gamuza', subtipo: 'borcego' })).toEqual({ material: 'gamuza', subtipo: 'borcego' });
  });

  it('un subtipo de otra categoría se descarta solo, y la tela queda', () => {
    expect(detalleOf({ material: 'jean', subtipo: 'jean' })).toEqual({ material: 'jean', subtipo: null });
    expect(detalleOf({ categoria: 'top', material: 'algodon', subtipo: 'remera' })).toEqual({ material: 'algodon', subtipo: null });
  });

  it.each([['no se distingue', 'no_se_ve'], ['es inventado', 'Cuero'], ['no es texto', 3], ['es null', null], ['es una lista', ['cuero']]])(
    'si %s queda en null y la prenda se detecta igual',
    (_, valor) => {
      expect(detalleOf({ material: valor, subtipo: valor })).toEqual({ material: null, subtipo: null });
    },
  );

  it('si la IA no los devuelve, la prenda se detecta igual con null', () => {
    expect(parseGarmentAnalysis(analysis('Campera', false))).toMatchObject({ type: 'Campera', category: 'arriba', material: null, subtipo: null });
  });
});

describe('parseDetalleDePrenda', () => {
  it('trae solo lo que se distingue', () => {
    expect(parseDetalleDePrenda({ material: 'punto', subtipo: 'sweater' }, 'arriba')).toEqual({ material: 'punto', subtipo: 'sweater' });
    expect(parseDetalleDePrenda({ material: 'no_se_ve', subtipo: 'sweater' }, 'arriba')).toEqual({ subtipo: 'sweater' });
    expect(parseDetalleDePrenda({ material: 'punto', subtipo: 'sweater' }, 'calzado')).toEqual({ material: 'punto' });
  });

  it.each([null, undefined, 'cuero', 7, [], {}])('con %j no hay ningún dato, y no rompe', (raw) => {
    expect(parseDetalleDePrenda(raw, 'arriba')).toEqual({});
  });
});

describe('parseGarmentAnalysis: zona de los colores secundarios', () => {
  const secundariosDe = (colores_secundarios: unknown, extra: Record<string, unknown> = {}) =>
    parseGarmentAnalysis(analysis('Remera', false, { color_dominante: 'Verde', colores_secundarios, ...extra }))?.secondaryColors.map(({ name, zona }) => [name, zona]);

  it('guarda si cada uno es una zona grande o un detalle', () => {
    expect(secundariosDe([{ color: 'Rojo', zona: 'detalle' }, { color: 'Azul', zona: 'grande' }])).toEqual([['Rojo', 'detalle'], ['Azul', 'grande']]);
  });

  it('acepta el formato viejo, solo con los nombres, y mezclado', () => {
    expect(secundariosDe(['Rojo', 'Azul'])).toEqual([['Rojo', undefined], ['Azul', undefined]]);
    expect(secundariosDe(['Rojo', { color: 'Azul', zona: 'detalle' }])).toEqual([['Rojo', undefined], ['Azul', 'detalle']]);
  });

  it.each([['desconocida', 'mediana'], ['con otra escritura', 'Grande'], ['null', null], ['ausente', undefined], ['un número', 1], ['una lista', ['grande']]])(
    'con una zona %s el color queda, sin la zona',
    (_, zona) => {
      const [color] = parseGarmentAnalysis(analysis('Remera', false, { colores_secundarios: [{ color: 'Rojo', zona }] }))!.secondaryColors;
      expect(color).toEqual({ name: 'Rojo', hex: '#C0392B' });
      expect(color).not.toHaveProperty('zona');
    },
  );

  it('sigue descartando los inventados, los repetidos y el dominante, con un máximo de tres', () => {
    const zona = 'detalle';
    expect(secundariosDe([{ color: 'Verde', zona }, { color: 'Arcoíris', zona }, { zona }, null, 7, { color: 'Rojo', zona }, { color: 'rojo', zona: 'grande' }])).toEqual([['Rojo', zona]]);
    expect(secundariosDe(['Rojo', 'Azul', 'Blanco', 'Negro'].map((color) => ({ color, zona })))).toHaveLength(3);
  });

  it.each([undefined, null, 'Rojo', 3, { color: 'Rojo', zona: 'grande' }])('si en vez de una lista viene %j, la prenda se detecta igual', (raro) => {
    expect(secundariosDe(raro)).toEqual([]);
  });

  it('el diseño de una zapatilla se decide igual que antes', () => {
    const zapatilla = { categoria: 'calzado', estampado: 'logo', color_dominante: 'Verde oliva', colores_secundarios: [{ color: 'Violeta', zona: 'grande' }] };
    expect(parseGarmentAnalysis(analysis('Zapatilla', false, zapatilla))?.estampado).toBe('grafico');
  });
});

describe('parseGarmentAnalysis: cropped en una foto sin cuerpo', () => {
  const extendida = (proporcion_torso: unknown, corte = 'regular', extra: Record<string, unknown> = {}) => {
    const detection = parseGarmentAnalysis(analysis('Remera', false, { presentacion: 'sin_cuerpo', proporcion_torso, ruedo: 'recto', corte, ...extra }))!;
    return [detection.cut, detection.croppedEnDuda];
  };

  it('hasta 1,10 y con el ruedo recto es cropped, diga lo que diga el corte', () => {
    for (const proporcion of [0.5, 0.92, 1.06, 1.1]) {
      expect(extendida(proporcion)).toEqual(['cropped', false]);
      expect(extendida(proporcion, 'cropped')).toEqual(['cropped', false]);
      expect(extendida(proporcion, 'no_aplica')).toEqual(['cropped', false]);
    }
  });

  it('entre 1,10 y 1,25 queda en duda, y mientras tanto no es cropped', () => {
    for (const proporcion of [1.11, 1.2, 1.25]) {
      expect(extendida(proporcion, 'boxy')).toEqual(['boxy', true]);
      expect(extendida(proporcion, 'cropped')).toEqual([null, true]);
      expect(extendida(proporcion, 'boxy', { ruedo: 'no_recto' })).toEqual(['boxy', true]);
    }
  });

  it('más de 1,25 nunca es cropped: ahí están las remeras comunes, de 1,29 en XL a 1,45 en M', () => {
    for (const proporcion of [1.26, 1.29, 1.45, 2.5]) {
      expect(extendida(proporcion, 'oversize')).toEqual(['oversize', false]);
      expect(extendida(proporcion, 'cropped')).toEqual([null, false]);
    }
  });

  it('corta pero sin el ruedo recto, vale lo que dijo la IA', () => {
    for (const ruedo of ['no_recto', 'no_aplica', 'curvo', undefined]) {
      expect(extendida(1, 'regular', { ruedo })).toEqual(['regular', false]);
      expect(extendida(1, 'cropped', { ruedo })).toEqual(['cropped', false]);
    }
  });

  it('vale igual para un top', () => {
    expect(extendida(1, 'ajustado', { categoria: 'top' })).toEqual(['cropped', false]);
    expect(extendida(1.2, 'ajustado', { categoria: 'top' })).toEqual(['ajustado', true]);
  });

  it('puesta en alguien, o sin saber cómo está, vale lo que dijo la IA', () => {
    for (const presentacion of ['puesta', 'no_aplica', 'colgada', undefined, null]) {
      for (const proporcion of [1, 1.2, 2]) {
        expect(extendida(proporcion, 'regular', { presentacion })).toEqual(['regular', false]);
        expect(extendida(proporcion, 'cropped', { presentacion })).toEqual(['cropped', false]);
      }
    }
  });

  it.each([0, -1.2, 0.49, 2.51, 72, '1.2', null, undefined, NaN])('una proporción de %p no se usa', (proporcion) => {
    expect(extendida(proporcion)).toEqual(['regular', false]);
    expect(extendida(proporcion, 'cropped')).toEqual(['cropped', false]);
  });

  it('en lo que va abajo y en el calzado no se mide', () => {
    for (const proporcion of [1, 1.2]) {
      expect(extendida(proporcion, 'baggy', { categoria: 'abajo' })).toEqual(['baggy', false]);
      expect(extendida(proporcion, 'recta', { categoria: 'pollera' })).toEqual(['recta', false]);
      expect(extendida(proporcion, 'no_aplica', { categoria: 'calzado' })).toEqual([null, false]);
    }
  });

  it('una respuesta vieja, sin las medidas, se lee como siempre', () => {
    expect(parseGarmentAnalysis(analysis('Remera', false, { corte: 'cropped' }))).toMatchObject({ cut: 'cropped', croppedEnDuda: false });
  });
});

describe('parseZonasDeColor', () => {
  const zonasDe = (zonas: unknown, preguntados = ['Rojo', 'Azul']) => [...parseZonasDeColor({ zonas }, preguntados)];

  it('trae la zona de cada color que se preguntó', () => {
    expect(zonasDe([{ color: 'Rojo', zona: 'grande' }, { color: 'Azul', zona: 'detalle' }])).toEqual([['Rojo', 'grande'], ['Azul', 'detalle']]);
  });

  it('descarta lo que no se ve, lo inventado y los colores que no se preguntaron', () => {
    expect(zonasDe([{ color: 'Rojo', zona: 'no_se_ve' }, { color: 'Azul', zona: 'mediana' }, { color: 'Verde', zona: 'grande' }, { zona: 'grande' }, 'Rojo', null])).toEqual([]);
    expect(zonasDe([{ color: 'Rojo', zona: 'grande' }], [])).toEqual([]);
  });

  it('si repite un color, vale la primera respuesta', () => {
    expect(zonasDe([{ color: 'Rojo', zona: 'detalle' }, { color: 'Rojo', zona: 'grande' }])).toEqual([['Rojo', 'detalle']]);
  });

  it.each([null, undefined, 'x', 7, [], {}, { zonas: null }, { zonas: 'Rojo' }])('con %j no hay ninguna, y no rompe', (raw) => {
    expect(parseZonasDeColor(raw, ['Rojo']).size).toBe(0);
  });
});
