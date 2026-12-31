import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { LugarDeLook, PrendaDeFoto, TipoDePrenda } from '../../domain/entities/PrendaDeFoto';
import { colorNamed } from '../../domain/services/garmentColors';
import { eleccionesDe, elegirPrenda, recrearLook } from '../../domain/services/recrearLook';
import { ayudaParaElegir, botonUsar, diferenciaEnFila, ETIQUETA_DE_PARECIDO, lineaDelLook, queReemplaza, tituloDelLook } from './textosDeRecrear';

const prenda = (name: string, category: GarmentCategory, color: string): Garment => ({
  id: name,
  name,
  category,
  colorHex: colorNamed(color)!.hex,
  colorName: color,
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  photoRef: null,
  imageUri: null,
  createdAt: new Date(0),
});

const deFoto = (lugar: LugarDeLook, tipo: TipoDePrenda, nombre: string, color: string): PrendaDeFoto => ({
  lugar,
  tipo,
  nombre,
  color: colorNamed(color)!,
  secundarios: [],
});

const CAMPERA = deFoto('abrigo', 'campera', 'Campera', 'Negro');
const BUZO = deFoto('arriba', 'buzo', 'Buzo medio cierre', 'Negro');
const JEAN = deFoto('abajo', 'jean', 'Jean ancho', 'Celeste');
const ZAPATOS = deFoto('calzado', 'zapatos', 'Zapatos', 'Negro');

const camperaNegra = prenda('Campera negra', 'arriba', 'Negro');
const jeanCeleste = prenda('Jean celeste ancho', 'abajo', 'Celeste');
const zapatillasNegras = prenda('Zapatillas negras', 'calzado', 'Negro');
const zapatosNegros = prenda('Zapatos negros', 'calzado', 'Negro');

const textos = (foto: PrendaDeFoto[], placard: Garment[]) => {
  const look = recrearLook(foto, placard);
  return [tituloDelLook(look), lineaDelLook(look)];
};

describe('el título y la línea del look', () => {
  it('con campera negra, jean celeste y zapatillas negras: falta el calzado de la foto', () => {
    expect(textos([BUZO, JEAN, ZAPATOS], [camperaNegra, jeanCeleste, zapatillasNegras])).toEqual([
      'Estás muy cerca',
      'Tenés 2 de 3. Te faltan los zapatos negros.',
    ]);
  });

  it('una sola que falta, en singular', () => {
    expect(textos([BUZO, JEAN, ZAPATOS], [jeanCeleste, zapatosNegros])[1]).toBe('Tenés 2 de 3. Te falta el buzo medio cierre negro.');
  });

  it('completo', () => {
    expect(textos([BUZO, JEAN, ZAPATOS], [camperaNegra, jeanCeleste, zapatosNegros])).toEqual(['Lo tenés completo', 'Tenés 3 de 3.']);
  });

  it('dos que faltan se nombran; tres o más se cuentan', () => {
    expect(textos([CAMPERA, JEAN, ZAPATOS], [jeanCeleste])).toEqual([
      'Este te queda lejos',
      'Tenés 1 de 3. Te faltan la campera negra y los zapatos negros.',
    ]);
    expect(textos([BUZO, JEAN, ZAPATOS], [])).toEqual(['Este te queda lejos', 'Tenés 0 de 3. Te faltan 3 prendas.']);
  });

  it('la mitad justa', () => {
    expect(textos([JEAN, ZAPATOS], [jeanCeleste])[0]).toBe('Vas por buen camino');
  });

  it('al cambiar una prenda cambian los dos', () => {
    const foto = [BUZO, JEAN, ZAPATOS];
    const placard = [camperaNegra, jeanCeleste, zapatosNegros, zapatillasNegras];
    const antes = recrearLook(foto, placard);
    expect(tituloDelLook(antes)).toBe('Lo tenés completo');
    const despues = recrearLook(foto, placard, elegirPrenda(eleccionesDe(antes), 2, zapatillasNegras.id));
    expect([tituloDelLook(despues), lineaDelLook(despues)]).toEqual(['Estás muy cerca', 'Tenés 2 de 3. Te faltan los zapatos negros.']);
  });
});

it('los textos de cada prenda', () => {
  expect(queReemplaza(BUZO)).toBe('Por el buzo medio cierre');
  expect(ayudaParaElegir(ZAPATOS)).toBe('Primero, lo más parecido a sus zapatos negros');
  expect(ayudaParaElegir(BUZO)).toBe('Primero, lo más parecido a su buzo medio cierre negro');
  expect(ETIQUETA_DE_PARECIDO).toEqual({ 'casi-igual': 'Casi igual', parecida: 'Parecida', reemplazo: 'Reemplazo' });
});

it('la diferencia de cada fila no repite la etiqueta que va al lado', () => {
  expect(diferenciaEnFila('casi-igual', 'Casi igual, más ancho')).toBe('Más ancho');
  expect(diferenciaEnFila('casi-igual', 'Casi igual')).toBeNull();
  expect(diferenciaEnFila('reemplazo', 'Mismo color, otra tela')).toBe('Mismo color, otra tela');
  expect(diferenciaEnFila('parecida', null)).toBeNull();
});

it('el botón: "Usar estas" para lo que viene de a pares', () => {
  const POLLERA = deFoto('abajo', 'pollera', 'Pollera', 'Negro');
  expect([ZAPATOS, JEAN, POLLERA, BUZO, CAMPERA].map(botonUsar)).toEqual(['Usar estas', 'Usar estas', 'Usar esta', 'Usar esta', 'Usar esta']);
});
