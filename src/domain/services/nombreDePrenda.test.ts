import type { LugarDeLook, PrendaDeFoto, TipoDePrenda } from '../entities/PrendaDeFoto';
import { colorNamed } from './garmentColors';
import { conArticulo, concordanciaDe, nombreConColor, nombreDeLugar } from './nombreDePrenda';

const deFoto = (lugar: LugarDeLook, tipo: TipoDePrenda, nombre: string, color: string): PrendaDeFoto => ({
  lugar,
  tipo,
  nombre,
  color: colorNamed(color)!,
  secundarios: [],
});

describe('conArticulo y nombreConColor', () => {
  it.each<[PrendaDeFoto, string]>([
    [deFoto('calzado', 'zapatos', 'Zapatos', 'Negro'), 'los zapatos negros'],
    [deFoto('abrigo', 'campera', 'Campera de cuero', 'Negro'), 'la campera de cuero negra'],
    [deFoto('calzado', 'zapatillas', 'Zapatillas', 'Blanco'), 'las zapatillas blancas'],
    [deFoto('abajo', 'jean', 'Jean ancho', 'Celeste'), 'el jean ancho celeste'],
    [deFoto('abajo', 'jogging', 'Jogging', 'Gris'), 'el jogging gris'],
    [deFoto('calzado', 'botas', 'Borcegos', 'Marrón'), 'los borcegos marrones'],
    [deFoto('calzado', 'sandalias', 'Ojotas', 'Azul'), 'las ojotas azules'],
    [deFoto('calzado', 'mocasines', 'Mocasines', 'Gris'), 'los mocasines grises'],
    [deFoto('calzado', 'zapatos', 'Guillerminas', 'Rojo'), 'las guillerminas rojas'],
    [deFoto('calzado', 'zuecos', 'Crocs', 'Verde'), 'las crocs verdes'],
    [deFoto('abajo', 'short', 'Short de vestir', 'Amarillo'), 'el short de vestir amarillo'],
    [deFoto('arriba', 'cardigan', 'Cardigan', 'Crudo'), 'el cardigan crudo'],
    [deFoto('arriba', 'camisa', 'Camisa', 'Crudo'), 'la camisa cruda'],
    [deFoto('abrigo', 'campera', 'Bomber', 'Negro'), 'la bomber negra'],
    [deFoto('abrigo', 'campera', 'Rompevientos', 'Blanco'), 'el rompevientos blanco'],
    [deFoto('abajo', 'jean', 'Jeans', 'Negro'), 'los jeans negros'],
    // Los compuestos y los que son cosas no cambian.
    [deFoto('calzado', 'zapatillas', 'Zapatillas', 'Gris oscuro'), 'las zapatillas gris oscuro'],
    [deFoto('calzado', 'mocasines', 'Mocasines', 'Verde botella'), 'los mocasines verde botella'],
    [deFoto('calzado', 'botas', 'Botas', 'Camel'), 'las botas camel'],
    [deFoto('calzado', 'zapatillas', 'Zapatillas', 'Bordó'), 'las zapatillas bordó'],
  ])('%#: %j', (prenda, texto) => {
    expect(conArticulo(prenda)).toBe(texto);
  });

  it('sin el color: "el buzo medio cierre"', () => {
    expect(conArticulo(deFoto('arriba', 'buzo', 'Buzo medio cierre', 'Negro'), { color: false })).toBe('el buzo medio cierre');
  });

  it('para un título: "Zapatos negros", "Buzo gris oscuro"', () => {
    expect(nombreConColor(deFoto('calzado', 'zapatos', 'Zapatos', 'Negro'))).toBe('Zapatos negros');
    expect(nombreConColor(deFoto('arriba', 'buzo', 'Buzo', 'Gris oscuro'))).toBe('Buzo gris oscuro');
  });

  it('no repite el color si ya está en el nombre', () => {
    expect(nombreConColor(deFoto('arriba', 'remera', 'Remera negra', 'Negro'))).toBe('Remera negra');
  });
});

it('una prenda del placard con un nombre propio concuerda por su tipo, y sin tipo es "la prenda"', () => {
  expect(concordanciaDe('Vans viejas', 'zapatillas')).toEqual({ femenino: true, plural: true });
  expect(concordanciaDe('Nike Tech', null)).toEqual({ femenino: true, plural: false });
});

it('el nombre de cada lugar', () => {
  expect((['abrigo', 'arriba', 'abajo', 'calzado'] as const).map(nombreDeLugar)).toEqual(['Abrigo', 'Arriba', 'Abajo', 'Calzado']);
});
