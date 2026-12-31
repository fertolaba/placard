import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { LugarDeLook, PrendaDeFoto, TipoDePrenda } from '../../domain/entities/PrendaDeFoto';
import { colorNamed } from '../../domain/services/garmentColors';
import { combinaciones, fotoMasCercana } from '../../domain/services/recrearLook';
import type { EstadoPrendas } from '../state/prendasDeFoto';
import { lineaDelLook, tituloDelLook } from './textosDeRecrear';
import { cambiarPrenda, filasDelLook, lookArmado, otraCombinacion, pantallaDeTuVersion, RECIEN_ABIERTA, sePuedeRecrear } from './tuVersion';

const color = (nombre: string) => colorNamed(nombre)!;
const enLaFoto = (lugar: LugarDeLook, tipo: TipoDePrenda, nombre: string, deColor: string): PrendaDeFoto => ({
  lugar,
  tipo,
  nombre,
  color: color(deColor),
  secundarios: [],
});
const garment = (id: string, category: GarmentCategory, name: string, deColor: string): Garment => ({
  id,
  name,
  category,
  colorHex: color(deColor).hex,
  colorName: deColor,
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  photoRef: null,
  imageUri: null,
  createdAt: new Date(0),
});

const FOTO = [
  enLaFoto('arriba', 'buzo', 'Buzo medio cierre', 'Gris'),
  enLaFoto('abajo', 'jean', 'Jean ancho', 'Celeste'),
  enLaFoto('calzado', 'zapatos', 'Zapatos', 'Negro'),
];
const BUZO = garment('buzo', 'arriba', 'Buzo gris', 'Gris');
const OTRO_BUZO = garment('otro-buzo', 'arriba', 'Buzo gris oscuro', 'Gris oscuro');
const JEAN = garment('jean', 'abajo', 'Jean celeste', 'Celeste');
const ZAPATILLAS = garment('zapatillas', 'calzado', 'Zapatillas blancas', 'Blanco');
const ZAPATOS = garment('zapatos', 'calzado', 'Zapatos negros', 'Negro');

const abrir = (placard: Garment[], armado = RECIEN_ABIERTA) => {
  const opciones = combinaciones(FOTO, placard);
  return { opciones, look: lookArmado(FOTO, placard, opciones, armado)! };
};
const ids = (look: ReturnType<typeof abrir>['look']) => look.prendas.map((una) => una.garment?.id ?? null);

describe('cambiar una prenda', () => {
  it('actualiza la cuenta, el título y lo que falta', () => {
    const placard = [BUZO, JEAN, ZAPATILLAS, ZAPATOS];
    const { opciones, look } = abrir(placard);
    expect([tituloDelLook(look), lineaDelLook(look)]).toEqual(['Lo tenés completo', 'Tenés 3 de 3.']);

    const conZapatillas = lookArmado(FOTO, placard, opciones, cambiarPrenda(RECIEN_ABIERTA, look, 2, 'zapatillas'))!;
    expect(ids(conZapatillas)).toEqual(['buzo', 'jean', 'zapatillas']); // las demás no se mueven
    expect([tituloDelLook(conZapatillas), lineaDelLook(conZapatillas)]).toEqual(['Estás muy cerca', 'Tenés 2 de 3. Te faltan los zapatos negros.']);
  });

  it('elegir la que ya está no cuenta como un cambio', () => {
    const { look } = abrir([BUZO, JEAN, ZAPATOS]);
    expect(cambiarPrenda(RECIEN_ABIERTA, look, 0, 'buzo')).toBe(RECIEN_ABIERTA);
  });

  it('si la prenda elegida se borra del placard, el look se completa con otra', () => {
    const { look } = abrir([BUZO, OTRO_BUZO, JEAN, ZAPATOS]);
    const armado = cambiarPrenda(RECIEN_ABIERTA, look, 0, 'otro-buzo');
    expect(ids(abrir([BUZO, JEAN, ZAPATOS], armado).look)).toEqual(['buzo', 'jean', 'zapatos']);
  });
});

describe('probar otra combinación', () => {
  it('pasa por todas y vuelve a la primera', () => {
    const placard = [BUZO, OTRO_BUZO, JEAN, ZAPATOS];
    const { opciones } = abrir(placard);
    expect(opciones.length).toBeGreaterThan(1);
    let armado = RECIEN_ABIERTA;
    const vistas = opciones.map(() => {
      const look = lookArmado(FOTO, placard, opciones, armado)!;
      armado = otraCombinacion(opciones, look, armado)!;
      return ids(look).join('-');
    });
    expect(new Set(vistas).size).toBe(opciones.length);
    expect(armado).toEqual(RECIEN_ABIERTA);
  });

  it('con una sola no hay otra', () => {
    const { opciones, look } = abrir([BUZO, JEAN, ZAPATOS]);
    expect(otraCombinacion(opciones, look, RECIEN_ABIERTA)).toBeNull();
  });

  it('después de cambiar una prenda, vuelve a las que propone la app', () => {
    const placard = [BUZO, JEAN, ZAPATILLAS, ZAPATOS];
    const { opciones, look } = abrir(placard);
    const armado = cambiarPrenda(RECIEN_ABIERTA, look, 2, 'zapatillas');
    const cambiado = lookArmado(FOTO, placard, opciones, armado)!;
    expect(otraCombinacion([opciones[0]], cambiado, armado)).toEqual(RECIEN_ABIERTA);
  });
});

describe('qué se ve en "Tu versión"', () => {
  const LISTA: EstadoPrendas = { fase: 'lista', prendas: FOTO };
  const pantalla = (estado: EstadoPrendas, prendas: Garment[] = [BUZO, JEAN], placard: 'loading' | 'ready' | 'error' = 'ready') =>
    pantallaDeTuVersion({
      estado,
      placard,
      cuantas: prendas.length,
      ...(estado.fase === 'lista' && estado.prendas.length > 0 ? { look: abrir(prendas).look, propuesto: abrir(prendas).opciones[0] } : { look: null, propuesto: null }),
    });

  it('sin saber qué lleva puesto, manda la foto', () => {
    expect(pantalla({ fase: 'mirando', confirmado: true })).toBe('mirando');
    expect(pantalla({ fase: 'falla', motivo: 'sin-conexion' })).toBe('falla');
    expect(pantalla({ fase: 'no-disponible' })).toBe('no-disponible');
    expect(pantalla({ fase: 'lista', prendas: [] })).toBe('sin-ropa');
  });

  it('después, el placard', () => {
    expect(pantalla(LISTA, [], 'loading')).toBe('placard-cargando');
    expect(pantalla(LISTA, [BUZO], 'error')).toBe('placard-falla');
    expect(pantalla(LISTA, [])).toBe('placard-vacio');
  });

  it('con menos de la mitad queda lejos', () => {
    expect(pantalla(LISTA, [BUZO])).toBe('lejos');
  });

  it('si con tu ropa se llega a la mitad, lo que elijas se puede guardar aunque baje la cuenta', () => {
    const placard = [BUZO, JEAN, garment('short', 'abajo', 'Short rojo', 'Rojo')];
    const { opciones, look } = abrir(placard);
    const queSeVe = (uno: typeof look) =>
      pantallaDeTuVersion({ estado: LISTA, placard: 'ready', cuantas: placard.length, look: uno, propuesto: opciones[0] });
    expect(queSeVe(look)).toBe('normal');

    const conShort = cambiarPrenda(RECIEN_ABIERTA, look, 1, 'short');
    const elegido = lookArmado(FOTO, placard, opciones, conShort)!;
    expect([queSeVe(elegido), lineaDelLook(elegido)]).toEqual(['normal', 'Tenés 1 de 3. Te faltan el jean ancho celeste y los zapatos negros.']);
  });

  it('probar otra combinación nunca deja lejos si la primera no lo estaba', () => {
    const placard = [BUZO, JEAN, ZAPATILLAS, garment('campera', 'arriba', 'Campera gris', 'Gris'), garment('jogger', 'abajo', 'Jogger celeste', 'Celeste')];
    const { opciones } = abrir(placard);
    expect(opciones.length).toBeGreaterThan(1);
    for (const look of opciones) expect(look.resultado).not.toBe('lejos');
  });

  it('un reemplazo está en las dos listas: falta el de la foto y se puede usar el tuyo', () => {
    const { faltan, hay, todas } = filasDelLook(abrir([BUZO, ZAPATILLAS]).look);
    expect(todas.map(({ indice }) => indice)).toEqual([0, 1, 2]);
    expect(faltan.map(({ recreada }) => recreada.original.nombre)).toEqual(['Jean ancho', 'Zapatos']);
    expect(hay.map(({ recreada }) => recreada.garment?.id)).toEqual(['buzo', 'zapatillas']);
  });
});

describe('el botón "Recreá este look"', () => {
  it('está mientras se mira y cuando hay ropa; si no se distingue, falló o no se puede, no', () => {
    expect(sePuedeRecrear({ fase: 'mirando', confirmado: true })).toBe(true);
    expect(sePuedeRecrear({ fase: 'lista', prendas: FOTO })).toBe(true);
    expect(sePuedeRecrear({ fase: 'lista', prendas: [] })).toBe(false);
    expect(sePuedeRecrear({ fase: 'falla', motivo: 'error' })).toBe(false);
    expect(sePuedeRecrear({ fase: 'no-disponible' })).toBe(false);
  });
});

describe('"Ver un look que sí podés armar"', () => {
  const LEJOS = [enLaFoto('abrigo', 'tapado', 'Tapado', 'Rojo'), enLaFoto('arriba', 'camisa', 'Camisa', 'Verde'), enLaFoto('calzado', 'botas', 'Botas', 'Amarillo')];

  it('lleva a la foto más cercana de las que están a la vista; sin ninguna mejor, no hay adónde ir', () => {
    const placard = [BUZO, JEAN];
    expect(fotoMasCercana(new Map([['actual', LEJOS], ['otra', FOTO]]), placard, 'actual')).toBe('otra');
    expect(fotoMasCercana(new Map([['actual', LEJOS]]), placard, 'actual')).toBeNull();
  });
});
