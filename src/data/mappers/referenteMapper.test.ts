import { MAX_LARGO_URL_LOOK } from '../../domain/entities/Referente';
import type { FilaReferente } from '../../server/referentes/contract';
import { fromCandidatas, fromFilaReferente, fromFilaVersion, fromLooks, fromResultadoReferente } from './referenteMapper';

const FILA: FilaReferente = {
  wikidata_id: 'Q44333953',
  nombre: 'Bad Bunny',
  genero: 'male',
  descripcion: 'Comodidad con color',
  estilo: 'Streetwear',
  estilos: ['Streetwear', 'Y2K'],
  paleta: ['#26262B', '#C0392B', '#EDEAE4'],
  cortes: ['baggy'],
  prendas: [
    { nombre: 'Jean celeste', categoria: 'abajo', colorHex: '#9CC3E6', corte: 'baggy' },
    { nombre: 'Zapatillas blancas', categoria: 'calzado', colorHex: '#EDEAE4' },
  ],
  claves: [
    { titulo: 'Volumen', descripcion: 'Siluetas amplias.' },
    { titulo: 'Color', descripcion: 'Acentos vivos.' },
    { titulo: 'Capas', descripcion: 'Una arriba de otra.' },
  ],
  formalidad: 'casual',
  formalidad_min: 'casual',
  formalidad_max: 'deportivo',
  tolerancia_estampas: 'grafico-ok',
  foto_url: 'https://thumb.wikimedia.org/a.jpg',
  foto_autor: 'Toglenn',
  foto_licencia: 'CC BY-SA 4.0',
  foto_licencia_url: 'https://creativecommons.org/licenses/by-sa/4.0',
  foto_pagina_url: 'https://commons.wikimedia.org/wiki/File:A.jpg',
  confianza: 'alta',
};
const con = (cambios: Record<string, unknown>) => fromFilaReferente({ ...FILA, ...cambios });

describe('fromFilaReferente', () => {
  it('una fila del catálogo es un referente como los cargados a mano', () => {
    expect(fromFilaReferente(FILA)).toEqual({
      id: 'Q44333953',
      nombre: 'Bad Bunny',
      iniciales: 'BB',
      colorAvatar: '#C0392B', // el primero de la paleta que no es neutro
      colorTarjeta: '#26262B',
      estilo: 'Streetwear',
      etiquetas: ['Streetwear', 'Y2K'],
      resumen: 'Comodidad con color',
      claves: FILA.claves,
      paleta: FILA.paleta,
      prendasClave: FILA.prendas,
      destacado: false,
      generadaConIA: true,
      gender: 'male',
      formality: 'casual',
      formalityRange: ['casual', 'deportivo'],
      graphics: 'grafico-ok',
      foto: {
        url: 'https://thumb.wikimedia.org/a.jpg',
        autor: 'Toglenn',
        licencia: 'CC BY-SA 4.0',
        licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
        paginaUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg',
      },
    });
  });

  it('un valor que la app no conoce queda neutro; no descarta la ficha', () => {
    const referente = con({ genero: 'x', formalidad: 'gala', formalidad_min: null, tolerancia_estampas: 'todo', estilos: null });
    expect(referente).toMatchObject({ etiquetas: ['Streetwear'] });
    for (const campo of ['gender', 'formality', 'formalityRange', 'graphics']) expect(referente).not.toHaveProperty(campo);
  });

  it('descarta los colores y las prendas inválidas, y un corte que no es de su categoría', () => {
    expect(con({ paleta: ['rojo', '#C0392B', 7] })).toMatchObject({ paleta: ['#C0392B'], colorAvatar: '#C0392B', colorTarjeta: '#C0392B' });
    const prendas = [
      { nombre: 'Remera', categoria: 'arriba', colorHex: '#26262B', corte: 'baggy' },
      { nombre: 'Sombrero', categoria: 'cabeza', colorHex: '#26262B' },
      { nombre: 'Jean', categoria: 'abajo', colorHex: 'azul' },
      null,
    ];
    expect(con({ prendas })?.prendasClave).toEqual([{ nombre: 'Remera', categoria: 'arriba', colorHex: '#26262B' }]);
  });

  it('sin licencia no hay foto, y los links solo pueden ser https', () => {
    expect(con({ foto_licencia: null })).not.toHaveProperty('foto');
    expect(con({ foto_url: 'http://ejemplo.com/a.jpg' })).not.toHaveProperty('foto');
    expect(con({ foto_licencia_url: 'javascript:alert(1)', foto_autor: null })?.foto).toMatchObject({ licenciaUrl: null, autor: null });
  });

  it('una fila que no sirve se descarta', () => {
    for (const cambios of [{ wikidata_id: 'drake' }, { nombre: ' ' }, { estilo: 'Gótico' }, { paleta: [] }, { prendas: 'nada' }]) {
      expect(con(cambios)).toBeNull();
    }
    expect(fromFilaReferente(null)).toBeNull();
  });
});

const LOOK = {
  url: 'https://i.pinimg.com/originals/a.jpg',
  miniatura: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:a',
  paginaUrl: 'https://www.pinterest.com/pin/1/',
  sitio: 'Pinterest',
};
const OTRO = { ...LOOK, url: 'https://www.gq.com/b.jpg', sitio: 'GQ' };

describe('fromLooks', () => {
  const conCambios = (cambios: Record<string, unknown>) => fromLooks([{ ...LOOK, ...cambios }]);

  it('trae las fotos completas, en el mismo orden y sin nada de más', () => {
    expect(fromLooks([LOOK, { ...OTRO, titulo: 'No se guarda' }])).toEqual([LOOK, OTRO]);
  });

  it('la que no trae todo, o no es https, se descarta y las demás quedan', () => {
    const malas = [
      { url: null },
      { url: 'http://i.pinimg.com/a.jpg' },
      { url: 'file:///a.jpg' },
      { url: `https://a.com/${'x'.repeat(MAX_LARGO_URL_LOOK)}` },
      { miniatura: undefined },
      { miniatura: 'data:image/jpeg;base64,AAAA' },
      { paginaUrl: 'javascript:alert(1)' },
      { paginaUrl: null },
      { sitio: ' ' },
      { sitio: 7 },
    ];
    for (const cambios of malas) expect(conCambios(cambios)).toEqual([]);
    expect(fromLooks([null, { ...LOOK, sitio: null }, LOOK, 'hola'])).toEqual([LOOK]);
    expect(conCambios({ url: 'https://a.com/'.padEnd(MAX_LARGO_URL_LOOK, 'x') })).toHaveLength(1);
  });

  it('los viejos, de Commons, no se muestran; la repetida va una sola vez, y sin una lista no hay fotos', () => {
    const deCommons = { url: 'https://upload.wikimedia.org/A.jpg', autor: 'Ana', licencia: 'CC BY 2.0', paginaUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg' };
    expect(fromLooks([deCommons])).toEqual([]);
    expect(fromLooks([LOOK, OTRO, { ...LOOK, sitio: 'Otro' }])).toEqual([LOOK, OTRO]);
    for (const raw of [null, undefined, {}, 'x']) expect(fromLooks(raw)).toEqual([]);
  });
});

describe('fromCandidatas', () => {
  it('cada una con su id, en el mismo orden; la que no trae todo, o repetida, se descarta', () => {
    const raw = [{ ...OTRO, id: 'b1' }, { ...LOOK, id: 'a1', titulo: 'No se muestra' }, LOOK, { ...LOOK, id: 7 }, { id: 'c1' }, { ...OTRO, id: 'b2' }, null];
    expect(fromCandidatas(raw)).toEqual([{ id: 'b1', ...OTRO }, { id: 'a1', ...LOOK }]);
    expect(fromCandidatas(undefined)).toEqual([]);
  });
});

describe('fromFilaVersion', () => {
  const VERSION = { ...FILA, looks: [OTRO, LOOK] };

  it('trae las fotos en su orden y el mismo estilo que tendría esa fila en el catálogo; nada de quién es', () => {
    const version = fromFilaVersion(VERSION)!;
    expect(Object.keys(version).sort()).toEqual(['estilo', 'looks', 'referenteId']);
    expect(version).toMatchObject({ referenteId: FILA.wikidata_id, looks: [OTRO, LOOK] });
    expect(fromFilaReferente(FILA)).toMatchObject(version.estilo);
    expect(Object.keys(version.estilo).sort()).toEqual(
      ['claves', 'estilo', 'etiquetas', 'formality', 'formalityRange', 'graphics', 'paleta', 'prendasClave', 'resumen'],
    );
  });

  it('lo que no se sabe queda sin dato', () => {
    const { estilo } = fromFilaVersion({ ...VERSION, formalidad: null, formalidad_min: null, formalidad_max: null, tolerancia_estampas: null })!;
    for (const campo of ['formality', 'formalityRange', 'graphics']) expect(estilo).not.toHaveProperty(campo);
  });

  it('una que no sirve se descarta: vale la del catálogo', () => {
    for (const cambios of [{ wikidata_id: 'drake' }, { looks: [] }, { looks: null }, { estilo: 'Gótico' }, { paleta: [] }, { prendas: null }]) {
      expect(fromFilaVersion({ ...VERSION, ...cambios })).toBeNull();
    }
    expect(fromFilaVersion(undefined)).toBeNull();
  });
});

describe('fromResultadoReferente', () => {
  it('revisa cada campo', () => {
    const resultado = { id: 'Q615', nombre: 'Lionel Messi', ocupacion: 'futbolista', fotoUrl: 'https://thumb.wikimedia.org/a.jpg' };
    expect(fromResultadoReferente(resultado)).toEqual(resultado);
    expect(fromResultadoReferente({ ...resultado, ocupacion: null, fotoUrl: 'file:///a.jpg' })).toEqual({ ...resultado, ocupacion: '', fotoUrl: null });
    expect(fromResultadoReferente({ ...resultado, id: '615' })).toBeNull();
    expect(fromResultadoReferente({ ...resultado, nombre: '' })).toBeNull();
  });
});
