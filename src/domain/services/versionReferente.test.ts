import type { Referente } from '../entities/Referente';
import type { VersionReferente } from '../entities/VersionReferente';
import { aplicarVersion, esSeleccionValida } from './versionReferente';

const ORIGINAL: Referente = {
  id: 'Q15935',
  nombre: 'Rosa',
  iniciales: 'R',
  colorAvatar: '#112233',
  colorTarjeta: '#445566',
  estilo: 'Clásico',
  etiquetas: ['Clásico'],
  resumen: 'Sastrería lisa',
  claves: [{ titulo: 'Todo liso', descripcion: 'Trajes y camisas.' }],
  paleta: ['#000000', '#FFFFFF'],
  prendasClave: [{ nombre: 'Camisa blanca', categoria: 'arriba', colorHex: '#FFFFFF' }],
  destacado: false,
  gender: 'female',
  formality: 'clasico',
  formalityRange: ['clasico', 'casual'],
  graphics: 'solo-liso',
  foto: { url: 'https://commons.org/rosa.jpg', autor: null, licencia: 'CC0', licenciaUrl: null, paginaUrl: null },
  generadaConIA: true,
};

const VERSION: VersionReferente = {
  referenteId: 'Q15935',
  looks: [],
  estilo: {
    estilo: 'Streetwear',
    etiquetas: ['Streetwear'],
    resumen: 'Buzos y jeans anchos',
    claves: [{ titulo: 'Todo amplio', descripcion: 'Buzos con jeans baggy.' }],
    paleta: ['#9CC3E6', '#000000'],
    prendasClave: [{ nombre: 'Jean celeste', categoria: 'abajo', colorHex: '#9CC3E6' }],
  },
};

describe('aplicarVersion', () => {
  it('cambia el estilo y deja quién es, su foto y su color', () => {
    const personal = aplicarVersion(ORIGINAL, VERSION);
    expect(personal).toMatchObject({ ...VERSION.estilo, id: 'Q15935', nombre: 'Rosa', colorAvatar: '#112233', gender: 'female', foto: ORIGINAL.foto });
  });

  it('lo que la versión no sabe queda sin dato: no hereda la formalidad ni las estampas del catálogo', () => {
    const personal = aplicarVersion(ORIGINAL, VERSION);
    expect(personal).not.toHaveProperty('formality');
    expect(personal).not.toHaveProperty('formalityRange');
    expect(personal).not.toHaveProperty('graphics');
  });

  it('no toca al original: sin versión, o con la de otro referente, es el mismo de antes', () => {
    const copia = structuredClone(ORIGINAL);
    aplicarVersion(ORIGINAL, VERSION);
    expect(ORIGINAL).toEqual(copia);
    expect(aplicarVersion(ORIGINAL, null)).toBe(ORIGINAL);
    expect(aplicarVersion(ORIGINAL, { ...VERSION, referenteId: 'Q1' })).toBe(ORIGINAL);
  });
});

describe('esSeleccionValida', () => {
  const fotos = (cantidad: number) => Array.from({ length: cantidad }, (_, i) => `foto-${i}`);

  it.each([
    [0, false],
    [2, false],
    [3, true],
    [6, true],
    [7, false],
  ])('%i fotos → %s', (cantidad, valida) => expect(esSeleccionValida(fotos(cantidad))).toBe(valida));

  it('una repetida no cuenta dos veces', () => expect(esSeleccionValida(['a', 'b', 'b'])).toBe(false));
});
