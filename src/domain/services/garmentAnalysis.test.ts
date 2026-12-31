import { parseDetalleDePrenda, parseGarmentAnalysis } from './garmentAnalysis';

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
