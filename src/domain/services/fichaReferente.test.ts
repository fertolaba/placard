import type { FichaEstilo } from '../entities/FichaEstilo';
import type { Garment } from '../entities/Garment';
import type { Referente } from '../entities/Referente';
import { calcularMatch } from './calcularMatch';
import { ETIQUETAS_REFERENTE, limpiarTextoFicha, MAX_LARGO_DESCRIPCION, MAX_LARGO_RESUMEN, MAX_LARGO_TITULO, parseFichaEstilo } from './fichaReferente';

const NEGRO = '#26262B';
const BLANCO = '#EDEAE4';
const CELESTE = '#9CC3E6';

const PRENDAS = [
  { nombre: 'Campera de cuero negra', categoria: 'arriba', color: 'Negro', corte: 'boxy' },
  { nombre: 'Jean celeste', categoria: 'abajo', color: 'Celeste', corte: 'baggy' },
  { nombre: 'Remera blanca', categoria: 'arriba', color: 'Blanco', corte: 'boxy' },
  { nombre: 'Zapatillas negras', categoria: 'calzado', color: 'Negro', corte: 'no_aplica' },
];

/** Una respuesta completa y válida de la IA, con los cambios de cada prueba. */
const respuesta = (cambios: Record<string, unknown> = {}) => ({
  confianza: 'alta',
  estilo: 'Streetwear',
  etiquetas: ['Streetwear', 'Y2K'],
  resumen: 'Jeans anchos con camperas de cuero',
  claves: [
    { titulo: 'Abajo bien amplio', descripcion: 'Jeans baggy gastados, siempre largos.' },
    { titulo: 'Una campera que manda', descripcion: 'De cuero o universitaria sobre algo simple.' },
    { titulo: 'Base simple', descripcion: 'Remera blanca y zapatillas negras.' },
  ],
  paleta: ['Negro', 'Celeste', 'Blanco'],
  prendas: PRENDAS,
  formalidad: 'casual',
  formalidad_min: 'casual',
  formalidad_max: 'deportivo',
  estampas: 'logo-ok',
  ...cambios,
});

function fichaDe(cambios: Record<string, unknown> = {}): FichaEstilo {
  const resultado = parseFichaEstilo(respuesta(cambios));
  if (resultado.tipo !== 'ficha') throw new Error(`Se esperaba una ficha y dio "${resultado.tipo}".`);
  return resultado.ficha;
}
const tipoDe = (cambios: Record<string, unknown>) => parseFichaEstilo(respuesta(cambios)).tipo;

describe('parseFichaEstilo: respuesta válida', () => {
  it('arma la ficha con los hex del placard y los cortes sin repetir', () => {
    const ficha = fichaDe();
    expect(ficha.confianza).toBe('alta');
    expect(ficha.estilo).toBe('Streetwear');
    expect(ficha.etiquetas).toEqual(['Streetwear', 'Y2K']);
    expect(ficha.paleta).toEqual([NEGRO, CELESTE, BLANCO]);
    expect(ficha.prendasClave[0]).toEqual({ nombre: 'Campera de cuero negra', categoria: 'arriba', colorHex: NEGRO, corte: 'boxy' });
    expect(ficha.cortes).toEqual(['boxy', 'baggy']);
    expect(ficha).toMatchObject({ formality: 'casual', formalityRange: ['casual', 'deportivo'], graphics: 'logo-ok' });
  });
});

describe('parseFichaEstilo: confianza', () => {
  it.each(['baja', 'altísima', '', null, undefined, 1])('%p es "sin información" aunque el resto venga completo', (confianza) => {
    expect(parseFichaEstilo(respuesta({ confianza }))).toEqual({ tipo: 'sin-informacion' });
  });

  it('con "baja" los demás campos pueden venir vacíos', () => {
    expect(parseFichaEstilo({ confianza: 'baja', estilo: null, resumen: '', claves: [], paleta: [], prendas: [] })).toEqual({ tipo: 'sin-informacion' });
  });

  it('lo que no es un objeto es inválido', () => {
    for (const raw of [null, undefined, 'alta', 3, []]) expect(parseFichaEstilo(raw)).toEqual({ tipo: 'invalida' });
  });
});

describe('parseFichaEstilo: valores fuera de lista', () => {
  it('un estilo inventado invalida la ficha; mayúsculas y tildes no importan', () => {
    expect(tipoDe({ estilo: 'Grunge' })).toBe('invalida');
    expect(fichaDe({ estilo: 'clasico' }).estilo).toBe('Clásico');
  });

  it('las etiquetas salen de la lista cerrada, con el estilo principal primero, sin repetir y hasta 3', () => {
    expect(fichaDe({ etiquetas: ['Y2K', 'Boho', 'streetwear', 'Techwear', 'Blokecore'] }).etiquetas).toEqual(['Streetwear', 'Y2K', 'Techwear']);
    expect(fichaDe({ etiquetas: undefined }).etiquetas).toEqual(['Streetwear']);
    expect(new Set(ETIQUETAS_REFERENTE).size).toBe(ETIQUETAS_REFERENTE.length);
    expect(ETIQUETAS_REFERENTE).toEqual(expect.arrayContaining(['Minimal', 'Old Money']));
  });

  it('descarta los colores inventados de la paleta, no repite y deja hasta 4', () => {
    expect(fichaDe({ paleta: ['Negro', 'Plateado', 'negro', '#FF0000', 'Celeste'] }).paleta).toEqual([NEGRO, CELESTE]);
    expect(fichaDe({ paleta: ['Negro', 'Celeste', 'Blanco', 'Rojo', 'Verde'] }).paleta).toHaveLength(4);
  });

  it('descarta la prenda con una categoría o un color inventados, sin nombre o repetida', () => {
    const { prendasClave } = fichaDe({
      prendas: [
        { nombre: 'Gorra negra', categoria: 'accesorio', color: 'Negro', corte: 'no_aplica' },
        { nombre: 'Pantalón plateado', categoria: 'abajo', color: 'Plateado', corte: 'straight' },
        { nombre: '  ', categoria: 'abajo', color: 'Negro', corte: 'straight' },
        null,
        ...PRENDAS,
        { nombre: 'JEAN CELESTE', categoria: 'abajo', color: 'Azul', corte: 'slim' },
      ],
    });
    expect(prendasClave.map((prenda) => prenda.nombre)).toEqual(PRENDAS.map((prenda) => prenda.nombre));
  });

  it('un corte de otra categoría se saca y la prenda queda', () => {
    const { prendasClave, cortes } = fichaDe({ prendas: [{ ...PRENDAS[0], corte: 'baggy' }, ...PRENDAS.slice(1)] });
    expect(prendasClave[0]).toEqual({ nombre: 'Campera de cuero negra', categoria: 'arriba', colorHex: NEGRO });
    expect(prendasClave[3]).not.toHaveProperty('corte'); // el calzado no tiene
    expect(cortes).toEqual(['baggy', 'boxy']);
  });

  it('deja hasta 8 prendas', () => {
    const muchas = Array.from({ length: 12 }, (_, index) => ({ ...PRENDAS[index % 4], nombre: `Prenda ${index}` }));
    expect(fichaDe({ prendas: muchas }).prendasClave).toHaveLength(8);
  });

  it('formalidad y estampas inventadas quedan sin dato', () => {
    const ficha = fichaDe({ formalidad: 'gala', formalidad_min: 'gala', estampas: 'mucho' });
    expect(ficha).not.toHaveProperty('formality');
    expect(ficha).not.toHaveProperty('formalityRange');
    expect(ficha).not.toHaveProperty('graphics');
  });

  it('el rango va de lo más formal a lo más deportivo e incluye el nivel que predomina', () => {
    expect(fichaDe({ formalidad_min: 'deportivo', formalidad_max: 'clasico' }).formalityRange).toEqual(['clasico', 'deportivo']);
    expect(fichaDe({ formalidad: 'clasico', formalidad_min: 'casual', formalidad_max: 'casual' }).formalityRange).toEqual(['clasico', 'casual']);
  });
});

describe('parseFichaEstilo: mínimos', () => {
  const claves = respuesta().claves;
  it.each([
    ['sin resumen', { resumen: ' ' }],
    ['con 2 claves', { claves: claves.slice(0, 2) }],
    ['con una clave repetida', { claves: [claves[0], claves[1], claves[1]] }],
    ['con una clave sin descripción', { claves: [claves[0], claves[1], { titulo: 'Base simple' }] }],
    ['con un solo color', { paleta: ['Negro', 'Plateado'] }],
    ['con 3 prendas', { prendas: PRENDAS.slice(0, 3) }],
    ['sin ninguna prenda de arriba', { prendas: PRENDAS.map((prenda) => ({ ...prenda, categoria: 'abajo' })) }],
    ['sin ninguna prenda de abajo', { prendas: PRENDAS.map((prenda) => ({ ...prenda, categoria: 'arriba' })) }],
    ['con listas que no son listas', { claves: 'tres', paleta: {}, prendas: 4 }],
  ])('%s es inválida', (_, cambios) => {
    expect(tipoDe(cambios)).toBe('invalida');
  });

  it('un top y una pollera cuentan como arriba y abajo, y puede faltar el calzado', () => {
    const prendas = [
      { nombre: 'Top negro', categoria: 'top', color: 'Negro', corte: 'cropped' },
      { nombre: 'Pollera blanca', categoria: 'pollera', color: 'Blanco', corte: 'recta' },
      { nombre: 'Top blanco', categoria: 'top', color: 'Blanco', corte: 'ajustado' },
      { nombre: 'Pollera negra', categoria: 'pollera', color: 'Negro', corte: 'tableada' },
    ];
    expect(fichaDe({ prendas }).prendasClave).toHaveLength(4);
  });

  it('si vienen claves de más, quedan las primeras 3', () => {
    expect(fichaDe({ claves: [...claves, { titulo: 'Otra', descripcion: 'De más.' }] }).claves).toEqual(claves);
  });

  it('una clave demasiado larga se corta en una palabra entera, sin tirar la ficha', () => {
    const larga = { titulo: 'Camperas enormes que mandan sobre todo lo demás', descripcion: `Una campera de cuero ${'muy '.repeat(30)}grande.` };
    const [clave] = fichaDe({ claves: [larga, ...claves.slice(1)] }).claves;
    expect(clave.titulo).toBe('Camperas enormes que mandan sobre todo…');
    expect(clave.titulo.length).toBeLessThanOrEqual(MAX_LARGO_TITULO);
    expect(clave.descripcion).toMatch(/^Una campera de cuero (muy )+muy…$/);
    expect(clave.descripcion.length).toBeLessThanOrEqual(MAX_LARGO_DESCRIPCION);
  });
});

describe('limpiarTextoFicha', () => {
  it('saca HTML, markdown, direcciones web, saltos de línea y caracteres invisibles', () => {
    expect(limpiarTextoFicha('**Jeans**\n\nmuy <b>anchos</b> con\u200B camperas (https://ejemplo.com/a).', 100)).toBe('Jeans muy anchos con camperas.');
    expect(limpiarTextoFicha('[Capas](https://ejemplo.com) y `cuero`', 100)).toBe('Capas y cuero');
    expect(limpiarTextoFicha('A$AP Rocky, P!nk', 100)).toBe('A$AP Rocky, P!nk');
  });

  it('corta los textos largos en una palabra entera', () => {
    const resumen = fichaDe({ resumen: 'camperas '.repeat(200) }).resumen;
    expect(resumen.length).toBeLessThanOrEqual(MAX_LARGO_RESUMEN);
    expect(resumen).toMatch(/camperas…$/);
    expect(limpiarTextoFicha('a'.repeat(50), 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('lo que no es texto queda vacío', () => {
    for (const value of [null, undefined, 7, {}, ['a']]) expect(limpiarTextoFicha(value, 10)).toBe('');
  });
});

describe('una ficha válida sirve como referente', () => {
  const referenteDe = (ficha: FichaEstilo): Referente => ({
    id: 'Q1',
    nombre: 'Persona de Prueba',
    iniciales: 'PP',
    colorAvatar: ficha.paleta[0],
    colorTarjeta: ficha.paleta[0],
    estilo: ficha.estilo,
    etiquetas: ficha.etiquetas,
    resumen: ficha.resumen,
    claves: ficha.claves,
    paleta: ficha.paleta,
    prendasClave: ficha.prendasClave,
    destacado: false,
    formality: ficha.formality,
    formalityRange: ficha.formalityRange,
    graphics: ficha.graphics,
  });
  /** Un placard con las mismas prendas que la ficha. */
  const placardDe = (ficha: FichaEstilo): Garment[] =>
    ficha.prendasClave.map((prenda, index) => ({
      id: String(index),
      name: prenda.nombre,
      category: prenda.categoria,
      colorHex: prenda.colorHex,
      colorName: '',
      secondaryColors: [],
      seasons: ['entretiempo'],
      sporty: false,
      classic: false,
      photoRef: null,
      imageUri: null,
      createdAt: new Date(0),
    }));

  it.each([
    ['completa', {}],
    ['sin formalidad ni estampas', { formalidad: null, formalidad_min: null, formalidad_max: null, estampas: null }],
    ['más formal que sus prendas', { formalidad: 'clasico', formalidad_min: 'clasico', formalidad_max: 'clasico' }],
  ])('%s: calcularMatch cuenta todas sus prendas', (_, cambios) => {
    const ficha = fichaDe(cambios);
    const match = calcularMatch(referenteDe(ficha), placardDe(ficha));
    expect(match).toMatchObject({ tengo: 4, total: 4, porcentaje: 100, faltantes: [] });
    expect(calcularMatch(referenteDe(ficha), [])).toMatchObject({ tengo: 0, total: 4 });
  });
});
