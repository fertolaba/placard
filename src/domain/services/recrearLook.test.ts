import { PRENDAS_DE_FOTOS } from '../../data/seed/prendasDeFotos';
import { CATEGORY_ZONE, MATERIALES, type DetalleDePrenda, type Garment, type GarmentCategory, type Material, type Subtipo } from '../entities/Garment';
import type { LookRecreado } from '../entities/LookRecreado';
import { SUBTIPOS_DE_TIPO, type LugarDeLook, type PrendaDeFoto, type TipoDePrenda } from '../entities/PrendaDeFoto';
import { rateOutfit } from '../usecases/SuggestOutfits';
import { colorNamed } from './garmentColors';
import { combinaciones, eleccionesDe, elegirPrenda, fotoMasCercana, opcionesPara, recrearLook } from './recrearLook';

/** Una prenda del placard. El id es el nombre; sin `extra` es como una vieja: sin corte, estampado, subtipo ni tela. */
function prenda(name: string, category: GarmentCategory, color: string, extra: Partial<Garment> = {}): Garment {
  const { hex } = colorNamed(color)!;
  return {
    id: name,
    name,
    category,
    colorHex: hex,
    colorName: color,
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

type Detalles = Partial<Pick<PrendaDeFoto, 'corte' | 'estampado' | 'calzadoTipo' | 'secundarios' | 'subtipo' | 'material'>>;
const deFoto = (lugar: LugarDeLook, tipo: TipoDePrenda, nombre: string, color: string, detalles: Detalles = {}): PrendaDeFoto => ({
  lugar,
  tipo,
  nombre,
  color: colorNamed(color)!,
  secundarios: [],
  ...detalles,
});

/** "Zapatillas negras [reemplazo]", o "—" si el lugar quedó vacío. */
const puestas = (look: LookRecreado) => look.prendas.map(({ garment, parecido }) => (garment ? `${garment.name} [${parecido}]` : '—'));
const cuenta = ({ tengo, total }: LookRecreado) => `${tengo} de ${total}`;

const DE_FRISA: DetalleDePrenda = { subtipo: 'buzo', material: 'frisa' };
const DE_JEAN: DetalleDePrenda = { subtipo: 'jean', material: 'jean' };
const DE_VESTIR: DetalleDePrenda = { subtipo: 'zapato', material: 'cuero' };
const DE_ALGODON: DetalleDePrenda = { subtipo: 'remera', material: 'algodon' };
const sinDatosNuevos = <T extends DetalleDePrenda>(una: T): T => ({ ...una, subtipo: undefined, material: undefined });

const BUZO_NEGRO = deFoto('arriba', 'buzo', 'Buzo', 'Negro', { corte: 'oversize', estampado: 'liso', ...DE_FRISA });
const JEAN_CELESTE = deFoto('abajo', 'jean', 'Jean ancho', 'Celeste', { corte: 'baggy', estampado: 'liso', ...DE_JEAN });
const ZAPATOS_NEGROS = deFoto('calzado', 'zapatos', 'Zapatos', 'Negro', { calzadoTipo: 'baja', estampado: 'liso', ...DE_VESTIR });
const FOTO = [BUZO_NEGRO, JEAN_CELESTE, ZAPATOS_NEGROS];

const buzoNegro = prenda('Buzo negro', 'arriba', 'Negro', { corte: 'oversize', estampado: 'liso', ...DE_FRISA });
const camperaNegra = prenda('Campera negra', 'arriba', 'Negro', { corte: 'regular' });
const remeraBlanca = prenda('Remera blanca', 'arriba', 'Blanco', { corte: 'regular', ...DE_ALGODON });
const jeanCeleste = prenda('Jean celeste ancho', 'abajo', 'Celeste', { corte: 'baggy', ...DE_JEAN });
const jeanNegro = prenda('Jean negro', 'abajo', 'Negro', { corte: 'straight', ...DE_JEAN });
const sastreroNegro = prenda('Pantalón sastrero negro', 'abajo', 'Negro', { classic: true, corte: 'straight' });
const zapatosNegros = prenda('Zapatos negros', 'calzado', 'Negro', { classic: true, calzadoTipo: 'baja', ...DE_VESTIR });
const zapatillasNegras = prenda('Zapatillas negras', 'calzado', 'Negro', { calzadoTipo: 'baja' });

describe('recrearLook', () => {
  it('buzo negro, jean celeste ancho y zapatos negros, con campera negra, el jean y zapatillas negras: 2 de 3 y un reemplazo', () => {
    const look = recrearLook(FOTO, [zapatillasNegras, jeanCeleste, camperaNegra]);
    expect(puestas(look)).toEqual(['Campera negra [parecida]', 'Jean celeste ancho [casi-igual]', 'Zapatillas negras [reemplazo]']);
    expect(cuenta(look)).toBe('2 de 3');
    expect(look.faltantes).toEqual([ZAPATOS_NEGROS]);
    expect(look.resultado).toBe('muy-cerca');
  });

  it('lo mismo con la foto y el placard de antes, sin subtipo ni tela: sigue siendo 2 de 3', () => {
    const look = recrearLook(FOTO.map(sinDatosNuevos), [zapatillasNegras, jeanCeleste, camperaNegra].map(sinDatosNuevos));
    expect(puestas(look)).toEqual(['Campera negra [parecida]', 'Jean celeste ancho [parecida]', 'Zapatillas negras [reemplazo]']);
    expect(cuenta(look)).toBe('2 de 3');
    expect(look.prendas.map(({ nota }) => nota)).toEqual(['Mismo color, más ajustada', 'Mismo color y corte', 'Mismo color, otro modelo']);
  });

  it('con el placard vacío falta todo', () => {
    const look = recrearLook(FOTO, []);
    expect(look).toMatchObject({ tengo: 0, total: 3, faltantes: FOTO, resultado: 'lejos' });
    expect(look.prendas).toEqual(FOTO.map((original) => ({ original, garment: null, parecido: null, nota: null })));
  });

  it('con una sola prenda se llena solo su lugar', () => {
    const look = recrearLook(FOTO, [jeanCeleste]);
    expect(puestas(look)).toEqual(['—', 'Jean celeste ancho [casi-igual]', '—']);
    expect(look.resultado).toBe('lejos'); // 1 de 3 es menos de la mitad
  });

  it('con todo, está completo', () => {
    const look = recrearLook(FOTO, [remeraBlanca, buzoNegro, camperaNegra, jeanNegro, jeanCeleste, zapatillasNegras, zapatosNegros]);
    expect(puestas(look)).toEqual(['Buzo negro [casi-igual]', 'Jean celeste ancho [casi-igual]', 'Zapatos negros [casi-igual]']);
    expect(look).toMatchObject({ tengo: 3, faltantes: [], resultado: 'completo' });
  });

  it('1 de 2 va por buen camino, y 3 de 4 está muy cerca', () => {
    expect(recrearLook([BUZO_NEGRO, ZAPATOS_NEGROS], [buzoNegro]).resultado).toBe('buen-camino');
    const cuatro = [...FOTO, deFoto('arriba', 'remera', 'Remera', 'Blanco')];
    expect(recrearLook(cuatro, [buzoNegro, jeanCeleste, remeraBlanca]).resultado).toBe('muy-cerca');
  });

  describe('lo que queda muy lejos es un faltante', () => {
    const TAPADO = deFoto('abrigo', 'tapado', 'Tapado', 'Azul', { corte: 'oversize' });

    it('una remera de fútbol azul no reemplaza un tapado azul', () => {
      const look = recrearLook([TAPADO, JEAN_CELESTE], [prenda('Camiseta de Boca', 'arriba', 'Azul', { sporty: true }), prenda('Remera azul', 'arriba', 'Azul'), jeanCeleste]);
      expect(puestas(look)).toEqual(['—', 'Jean celeste ancho [casi-igual]']);
    });

    it('unas zapatillas rojas no reemplazan a unos zapatos negros: cambian el tipo y el color', () => {
      expect(puestas(recrearLook(FOTO, [prenda('Zapatillas rojas', 'calzado', 'Rojo')]))[2]).toBe('—');
      expect(puestas(recrearLook(FOTO, [prenda('Zapatillas blancas', 'calzado', 'Blanco')]))[2]).toBe('Zapatillas blancas [reemplazo]');
    });

    it('un buzo rojo por uno negro sí es un reemplazo', () => {
      expect(puestas(recrearLook(FOTO, [prenda('Buzo rojo', 'arriba', 'Rojo')]))[0]).toBe('Buzo rojo [reemplazo]');
    });
  });

  describe('dos prendas en la misma parte del cuerpo', () => {
    const SWEATER = deFoto('arriba', 'sweater', 'Sweater', 'Beige');
    const DE_CAMISA: DetalleDePrenda = { subtipo: 'camisa', material: 'algodon' };
    const CAMISA = deFoto('arriba', 'camisa', 'Camisa', 'Blanco', DE_CAMISA);

    it('sweater y camisa con una sola camisa: va en el lugar de la camisa', () => {
      const look = recrearLook([SWEATER, CAMISA, JEAN_CELESTE], [prenda('Camisa blanca', 'arriba', 'Blanco', { classic: true, ...DE_CAMISA }), jeanCeleste]);
      expect(puestas(look)).toEqual(['—', 'Camisa blanca [casi-igual]', 'Jean celeste ancho [casi-igual]']);
    });

    it('una campera que sirve para los dos lugares no le saca el suyo al buzo', () => {
      const CAMPERA = deFoto('abrigo', 'campera', 'Campera', 'Negro');
      // El buzo negro es la mejor para el buzo, pero también serviría de campera; la campera, al revés.
      expect(puestas(recrearLook([CAMPERA, BUZO_NEGRO], [buzoNegro, camperaNegra]))).toEqual(['Campera negra [parecida]', 'Buzo negro [casi-igual]']);
      const PUFFER: DetalleDePrenda = { subtipo: 'campera_puffer', material: 'tecnico' };
      const conDatos = recrearLook([{ ...CAMPERA, ...PUFFER }, BUZO_NEGRO], [buzoNegro, { ...camperaNegra, ...PUFFER }]);
      expect(puestas(conDatos)).toEqual(['Campera negra [casi-igual]', 'Buzo negro [casi-igual]']);
      // Con otro buzo negro en lugar de la campera, se llenan los dos igual.
      const otroBuzo = prenda('Buzo negro con cierre', 'arriba', 'Negro', { corte: 'regular' });
      expect(recrearLook([CAMPERA, BUZO_NEGRO], [buzoNegro, otroBuzo]).tengo).toBe(2);
    });

    it('un short sobre un jean (Rauw): cada uno en su lugar', () => {
      const DEPORTIVO: DetalleDePrenda = { subtipo: 'short', material: 'tecnico' };
      const foto = [
        deFoto('abajo', 'short', 'Short deportivo', 'Negro', { corte: 'baggy', ...DEPORTIVO }),
        deFoto('abajo', 'jean', 'Jean muy ancho', 'Negro', { corte: 'wide leg', ...DE_JEAN }),
      ];
      const short = prenda('Short de fútbol negro', 'abajo', 'Negro', { sporty: true, ...DEPORTIVO });
      const jeanAjustado = prenda('Jean negro ajustado', 'abajo', 'Negro', { corte: 'skinny', ...DE_JEAN });
      expect(puestas(recrearLook(foto, [jeanAjustado, short]))).toEqual(['Short de fútbol negro [casi-igual]', 'Jean negro ajustado [parecida]']);
    });
  });

  describe('la ropa de fútbol', () => {
    it('un short de fútbol negro no es uno de vestir: como mucho, un reemplazo', () => {
      const VESTIR = deFoto('abajo', 'short', 'Short de vestir', 'Negro');
      expect(recrearLook([VESTIR, BUZO_NEGRO], [prenda('Short de fútbol negro', 'abajo', 'Negro', { sporty: true })]).tengo).toBe(0);
    });

    it('unos botines no se proponen por unas zapatillas, pero están en la grilla', () => {
      const ZAPATILLAS = deFoto('calzado', 'zapatillas', 'Zapatillas', 'Negro');
      const botines = prenda('Botines', 'calzado', 'Negro', { sporty: true, calzadoTipo: 'baja' });
      expect(puestas(recrearLook([ZAPATILLAS, BUZO_NEGRO], [botines]))[0]).toBe('—');
      expect(opcionesPara(ZAPATILLAS, [botines])).toHaveLength(1);
    });
  });

  describe('los reemplazos combinan con el resto', () => {
    const JOGGER = deFoto('abajo', 'jogging', 'Jogging', 'Negro');
    const jogger = prenda('Jogger negro', 'abajo', 'Negro', { corte: 'skinny' });
    const DE_CUERO: DetalleDePrenda = { subtipo: 'borcego', material: 'cuero' };
    const botas = Array.from({ length: 10 }, (_, i) => prenda(`Botas negras ${i}`, 'calzado', 'Negro', { calzadoTipo: 'botita', ...DE_CUERO }));

    it('jogger ajustado con zapatos negros en la foto: saltea las diez botas negras y propone las zapatillas grises', () => {
      const zapatillas = prenda('Zapatillas grises', 'calzado', 'Gris', { calzadoTipo: 'baja' });
      expect(puestas(recrearLook([BUZO_NEGRO, JOGGER, ZAPATOS_NEGROS], [buzoNegro, jogger, ...botas, zapatillas]))[2]).toBe('Zapatillas grises [reemplazo]');
    });

    it('también entre dos prendas de torso: una campera roja no reemplaza a la negra sobre una remera verde', () => {
      const foto = [
        deFoto('abrigo', 'campera', 'Campera', 'Negro'),
        deFoto('arriba', 'remera', 'Remera', 'Verde', DE_ALGODON),
        deFoto('abajo', 'jean', 'Jean', 'Negro', DE_JEAN),
      ];
      const remeraVerde = prenda('Remera verde', 'arriba', 'Verde', DE_ALGODON);
      const camperaRoja = prenda('Campera roja', 'arriba', 'Rojo');
      const camperaBeige = prenda('Campera beige', 'arriba', 'Beige');
      expect(puestas(recrearLook(foto, [camperaRoja, remeraVerde, jeanNegro]))).toEqual(['—', 'Remera verde [casi-igual]', 'Jean negro [casi-igual]']);
      expect(puestas(recrearLook(foto, [camperaRoja, camperaBeige, remeraVerde, jeanNegro]))[0]).toBe('Campera beige [reemplazo]');
    });

    it('si no queda ninguno que vaya, el lugar queda vacío', () => {
      expect(puestas(recrearLook([BUZO_NEGRO, JOGGER, ZAPATOS_NEGROS], [buzoNegro, jogger, ...botas]))[2]).toBe('—');
      // Sin nada arriba también se nota.
      expect(puestas(recrearLook([BUZO_NEGRO, JOGGER, ZAPATOS_NEGROS], [jogger, ...botas]))[2]).toBe('—');
    });

    it('unas botas como las de la foto no se discuten, aunque choquen con el jogger', () => {
      const BOTAS = deFoto('calzado', 'botas', 'Borcegos', 'Negro', DE_CUERO);
      expect(puestas(recrearLook([BUZO_NEGRO, JOGGER, BOTAS], [buzoNegro, jogger, botas[0]]))[2]).toBe('Botas negras 0 [casi-igual]');
    });

    it('con dos de torso mira las dos: un sastrero va con la remera, pero no con la campera tech', () => {
      const foto = [
        deFoto('abrigo', 'campera', 'Campera', 'Negro'),
        deFoto('arriba', 'remera', 'Remera', 'Blanco', DE_ALGODON),
        deFoto('abajo', 'jean', 'Jean', 'Negro', DE_JEAN),
      ];
      const camperaTech = prenda('Campera Nike Tech negra', 'arriba', 'Negro', { formalidad: 'deportivo' });
      expect(puestas(recrearLook(foto, [remeraBlanca, sastreroNegro]))[2]).toBe('Pantalón sastrero negro [reemplazo]');
      expect(puestas(recrearLook(foto, [camperaTech, remeraBlanca, sastreroNegro]))[2]).toBe('—');
      expect(puestas(recrearLook(foto, [camperaTech, remeraBlanca, sastreroNegro, jeanNegro]))[2]).toBe('Jean negro [casi-igual]');
    });
  });

  describe('un dato que falta no suma ni resta', () => {
    it('un buzo negro sin corte ni estampado es casi igual', () => {
      expect(puestas(recrearLook(FOTO, [prenda('Buzo negro', 'arriba', 'Negro', DE_FRISA)]))[0]).toBe('Buzo negro [casi-igual]');
    });

    it('entre buzos negros: primero el del mismo corte, después el que no lo dice y al final el de otro', () => {
      const viejo = prenda('Buzo viejo', 'arriba', 'Negro', DE_FRISA);
      const ajustado = prenda('Buzo ajustado', 'arriba', 'Negro', { corte: 'ajustado', ...DE_FRISA });
      expect(opcionesPara(BUZO_NEGRO, [ajustado, viejo, buzoNegro]).map(({ garment }) => garment.name)).toEqual(['Buzo negro', 'Buzo viejo', 'Buzo ajustado']);
    });

    it('el orden es estricto: el color pesa más que el corte, y el tipo más que el color', () => {
      const negroAjustado = prenda('Buzo negro ajustado', 'arriba', 'Negro', { corte: 'ajustado', estampado: 'grafico' });
      const grisIgual = prenda('Buzo gris oscuro', 'arriba', 'Gris oscuro', { corte: 'oversize', estampado: 'liso' });
      const camperaIgual = prenda('Campera negra', 'arriba', 'Negro', { corte: 'oversize', estampado: 'liso' });
      const placard = [camperaIgual, grisIgual, negroAjustado];
      expect(opcionesPara(BUZO_NEGRO, placard).map(({ garment }) => garment.name)).toEqual(['Buzo negro ajustado', 'Buzo gris oscuro', 'Campera negra']);
      expect(puestas(recrearLook(FOTO, placard))[0]).toBe('Buzo negro ajustado [parecida]');
    });

    it('un corte vecino, o que no se sabe, sigue siendo "casi igual"; uno lejano, no', () => {
      const jean = (name: string, corte?: string) => prenda(name, 'abajo', 'Celeste', { corte, ...DE_JEAN });
      const placard = [jean('Jean skinny', 'skinny'), jean('Jean recto', 'straight'), jean('Jean viejo'), jean('Jean wide leg', 'wide leg')];
      expect(opcionesPara(JEAN_CELESTE, placard).map(({ garment, parecido }) => [garment.name, parecido])).toEqual([
        ['Jean wide leg', 'casi-igual'],
        ['Jean viejo', 'casi-igual'],
        ['Jean recto', 'casi-igual'],
        ['Jean skinny', 'parecida'],
      ]);
    });

    it('una prenda que no se sabe qué es no queda afuera', () => {
      const placard = [prenda('Nike Tech', 'arriba', 'Negro'), prenda('El de siempre', 'abajo', 'Celeste'), prenda('Los negros', 'calzado', 'Negro')];
      expect(puestas(recrearLook(FOTO, placard))).toEqual(['Nike Tech [parecida]', 'El de siempre [parecida]', 'Los negros [parecida]']);
    });

    it('un color con otro nombre se busca en la lista', () => {
      const viejo = prenda('Buzo', 'arriba', 'Negro', { colorName: 'Negro humo', colorHex: '#1A1A1D', ...DE_FRISA });
      expect(puestas(recrearLook(FOTO, [viejo]))[0]).toBe('Buzo [casi-igual]');
    });
  });

  it.each([
    ['Gris', 'Gris oscuro', 'parecida'],
    ['Crudo', 'Beige', 'parecida'],
    ['Celeste', 'Azul denim', 'parecida'],
    ['Verde', 'Verde oliva', 'parecida'],
    ['Camel', 'Marrón', 'parecida'],
    ['Gris', 'Verde oliva', 'reemplazo'],
    ['Marrón', 'Naranja', 'reemplazo'],
    ['Rosa', 'Rojo', 'reemplazo'],
    ['Negro', 'Azul marino', 'reemplazo'],
  ])('remera en %s y remera en %s: %s', (deLaFoto, propio, parecido) => {
    const [opcion] = opcionesPara(deFoto('arriba', 'remera', 'Remera', deLaFoto), [prenda('Remera', 'arriba', propio)]);
    expect(opcion.parecido).toBe(parecido);
  });
});

describe('la tela y el subtipo', () => {
  const DE_CUERO: DetalleDePrenda = { subtipo: 'campera_de_cuero', material: 'cuero' };
  const DEPORTIVA: Partial<Garment> = { subtipo: 'campera_deportiva', material: 'tecnico', formalidad: 'deportivo' };
  const CUERO_NEGRO = deFoto('abrigo', 'campera', 'Campera de cuero', 'Negro', { corte: 'boxy', estampado: 'liso', ...DE_CUERO });
  const deportivaNegra = prenda('Campera deportiva negra', 'arriba', 'Negro', { corte: 'regular', ...DEPORTIVA });
  const deportivaAzul = prenda('Campera deportiva azul', 'arriba', 'Azul', { corte: 'regular', ...DEPORTIVA });
  const cueroNegro = prenda('Campera de cuero negra', 'arriba', 'Negro', { corte: 'regular', formalidad: 'casual', ...DE_CUERO });
  const bomberMarron = prenda('Bomber de cuero marrón', 'arriba', 'Marrón', { corte: 'boxy', subtipo: 'campera_bomber', material: 'cuero' });

  /** [parecido, nota] de una sola prenda. */
  const contra = (foto: PrendaDeFoto, garment: Garment) => {
    const [{ parecido, nota }] = opcionesPara(foto, [garment]);
    return [parecido, nota];
  };
  const sePropone = (foto: PrendaDeFoto, garment: Garment) => recrearLook([foto], [garment]).prendas[0].garment !== null;

  it('campera de cuero negra contra campera deportiva negra: es un reemplazo, y el cuero falta', () => {
    const look = recrearLook([CUERO_NEGRO, JEAN_CELESTE], [deportivaNegra, jeanCeleste]);
    expect(puestas(look)).toEqual(['Campera deportiva negra [reemplazo]', 'Jean celeste ancho [casi-igual]']);
    expect(look.prendas[0].nota).toBe('Mismo color, otra tela');
    expect(look.faltantes).toEqual([CUERO_NEGRO]);
    expect(cuenta(look)).toBe('1 de 2');
  });

  it('la misma campera deportiva en azul ni siquiera la reemplaza', () => {
    const look = recrearLook([CUERO_NEGRO, JEAN_CELESTE], [deportivaAzul, jeanCeleste]);
    expect(puestas(look)).toEqual(['—', 'Jean celeste ancho [casi-igual]']);
    expect(look.faltantes).toEqual([CUERO_NEGRO]);
    expect(contra(CUERO_NEGRO, deportivaAzul)).toEqual(['reemplazo', 'Otra tela, otro color']); // en la grilla está igual
  });

  it('campera de cuero negra contra bomber de cuero marrón: no es "casi igual"', () => {
    expect(contra(CUERO_NEGRO, bomberMarron)).toEqual(['reemplazo', 'Misma tela, otro color']);
    expect(contra(CUERO_NEGRO, { ...bomberMarron, colorName: 'Negro' })).toEqual(['parecida', 'Mismo color, otro modelo']);
  });

  it('jean celeste ancho contra jean celeste ancho: casi igual', () => {
    expect(contra(JEAN_CELESTE, jeanCeleste)).toEqual(['casi-igual', 'Casi igual']);
  });

  it.each<[string, Partial<DetalleDePrenda>, string]>([
    ['tela', { material: undefined }, 'Mismo color, más ajustada'],
    ['subtipo', { subtipo: undefined }, 'Mismo color, más ajustada'],
    ['ninguno de los dos', { subtipo: undefined, material: undefined }, 'Mismo color, más ajustada'],
  ])('campera de cuero negra sin %s, en la foto o en el placard: parecida, nunca casi igual', (_, sinDatos, nota) => {
    expect(contra(CUERO_NEGRO, { ...cueroNegro, ...sinDatos })).toEqual(['parecida', nota]);
    expect(contra({ ...CUERO_NEGRO, ...sinDatos }, cueroNegro)).toEqual(['parecida', nota]);
    expect(contra(CUERO_NEGRO, cueroNegro)).toEqual(['casi-igual', 'Casi igual, más ajustada']);
  });

  it('sin la tela alcanza con el uso: una campera tech no es una de cuero', () => {
    const tech = prenda('Campera Nike Tech negra', 'arriba', 'Negro', { formalidad: 'deportivo' });
    expect(contra(CUERO_NEGRO, tech)).toEqual(['reemplazo', 'Mismo color, deportiva']);
    expect(sePropone(CUERO_NEGRO, { ...tech, colorName: 'Rojo' })).toBe(false);
  });

  it.each<[Subtipo, Subtipo, string]>([
    ['campera_de_cuero', 'campera_de_cuero', 'casi-igual'],
    ['campera_de_cuero', 'campera_universitaria', 'parecida'],
    ['campera_bomber', 'campera_universitaria', 'parecida'],
    ['campera_de_cuero', 'campera_puffer', 'reemplazo'],
    ['campera_de_cuero', 'blazer', 'reemplazo'],
    ['campera_de_cuero', 'remera', 'reemplazo'],
    ['blazer', 'tapado', 'parecida'],
    ['buzo', 'buzo_con_capucha', 'parecida'],
    ['buzo', 'sweater', 'reemplazo'],
  ])('%s y %s, con la misma tela y el mismo color: %s, en los dos sentidos', (uno, otro, parecido) => {
    const tipoDe = (subtipo: Subtipo) => (Object.keys(SUBTIPOS_DE_TIPO) as TipoDePrenda[]).find((tipo) => SUBTIPOS_DE_TIPO[tipo].includes(subtipo))!;
    const comparar = (foto: Subtipo, propio: Subtipo) =>
      contra(deFoto('arriba', tipoDe(foto), 'Prenda', 'Negro', { subtipo: foto, material: 'cuero' }), prenda('Prenda', 'arriba', 'Negro', { subtipo: propio, material: 'cuero' }))[0];
    expect([comparar(uno, otro), comparar(otro, uno)]).toEqual([parecido, parecido]);
  });

  it.each<[Material, Material, string]>([
    ['algodon', 'frisa', 'parecida'],
    ['punto', 'lana', 'parecida'],
    ['lana', 'sastrero', 'parecida'],
    ['cuero', 'gamuza', 'parecida'],
    ['tecnico', 'satinado', 'parecida'],
    ['punto', 'sastrero', 'reemplazo'], // los dos son cercanos a la lana, pero no entre ellos
    ['jean', 'algodon', 'reemplazo'],
  ])('buzo de %s y de %s: %s, en los dos sentidos', (uno, otro, parecido) => {
    const comparar = (foto: Material, propio: Material) => contra({ ...BUZO_NEGRO, material: foto }, { ...buzoNegro, material: propio })[0];
    expect([comparar(uno, otro), comparar(otro, uno)]).toEqual([parecido, parecido]);
  });

  it('un subtipo con varios tipos: un cardigan se parece a un sweater, y unos zapatos solo reemplazan a unos tacos', () => {
    const CARDIGAN = deFoto('arriba', 'cardigan', 'Cardigan', 'Gris', { subtipo: 'sweater', material: 'punto' });
    const sweater = prenda('Sweater gris', 'arriba', 'Gris', { subtipo: 'sweater', material: 'punto' });
    expect(contra(CARDIGAN, sweater)).toEqual(['parecida', 'Mismo color, otro modelo']);
    expect(contra(CARDIGAN, { ...sweater, name: 'Cardigan gris' })).toEqual(['casi-igual', 'Casi igual']);
    const TACOS = deFoto('calzado', 'tacos', 'Stilettos', 'Negro', DE_VESTIR);
    expect(contra(TACOS, zapatosNegros)).toEqual(['reemplazo', 'Mismo color, otro modelo']);
    const mocasines = prenda('Mocasines negros', 'calzado', 'Negro', { subtipo: 'mocasin', material: 'cuero' });
    expect(sePropone(TACOS, mocasines)).toBe(false);
    expect(contra(ZAPATOS_NEGROS, mocasines)).toEqual(['parecida', 'Mismo color, otro modelo']);
  });

  describe('lo deportivo no se supone', () => {
    it('unas zapatillas urbanas, un short liso y un buzo no bajan a reemplazo', () => {
      const ZAPATILLAS = deFoto('calzado', 'zapatillas', 'Zapatillas deportivas', 'Blanco', { subtipo: 'zapatilla', material: 'cuero' });
      const urbanas = prenda('Zapatillas blancas', 'calzado', 'Blanco', { formalidad: 'casual', subtipo: 'zapatilla', material: 'gamuza' });
      expect(contra(ZAPATILLAS, urbanas)[0]).toBe('parecida');
      expect(contra(sinDatosNuevos(ZAPATILLAS), urbanas)[0]).toBe('parecida');
      const SHORT = deFoto('abajo', 'short', 'Short', 'Negro', { subtipo: 'short' });
      expect(contra(SHORT, prenda('Short negro', 'abajo', 'Negro', { formalidad: 'casual', subtipo: 'short' }))[0]).toBe('parecida');
      expect(contra(BUZO_NEGRO, { ...buzoNegro, formalidad: 'deportivo' })[0]).toBe('casi-igual');
    });

    it('dos bombers de la misma tela son casi iguales, aunque una se haya cargado como deportiva', () => {
      const DE_NYLON: DetalleDePrenda = { subtipo: 'campera_bomber', material: 'tecnico' };
      const BOMBER = deFoto('abrigo', 'campera', 'Bomber', 'Negro', DE_NYLON);
      expect(contra(BOMBER, prenda('Bomber negra', 'arriba', 'Negro', { formalidad: 'deportivo', ...DE_NYLON }))[0]).toBe('casi-igual');
    });

    it('un jogger cargado como casual sigue siendo un jogger', () => {
      const JOGGER = deFoto('abajo', 'jogging', 'Jogger', 'Gris', { subtipo: 'jogger' });
      const jogger = prenda('Jogger gris', 'abajo', 'Gris', { formalidad: 'casual', subtipo: 'jogger' });
      expect(contra(JOGGER, jogger)[0]).toBe('parecida');
      expect(contra(JOGGER, sinDatosNuevos(jogger))[0]).toBe('parecida'); // una prenda vieja no pierde por no tener el dato
    });

    it('un short de fútbol de otro color no reemplaza a un short liso', () => {
      const SHORT = deFoto('abajo', 'short', 'Short', 'Negro', { estampado: 'liso' });
      const deFutbol = prenda('Short', 'abajo', 'Rojo', { sporty: true });
      expect(sePropone(SHORT, deFutbol)).toBe(false);
      expect(sePropone(SHORT, { ...deFutbol, colorName: 'Negro' })).toBe(true);
    });
  });

  it('en "Cambiar" pesan, en orden: subtipo, tela, color, corte y estampado', () => {
    // Cada una le gana a la siguiente en un solo dato y pierde, o empata, en todos los que pesan menos.
    const una = (name: string, subtipo: Subtipo, material: Material, color: string, corte: string, estampado: 'liso' | 'grafico') =>
      prenda(name, 'arriba', color, { subtipo, material, corte, estampado });
    const enOrden = [
      una('Igual', 'campera_de_cuero', 'cuero', 'Negro', 'boxy', 'liso'),
      una('Mismo subtipo', 'campera_de_cuero', 'gamuza', 'Gris oscuro', 'ajustado', 'grafico'),
      una('Misma tela', 'campera_bomber', 'cuero', 'Gris oscuro', 'ajustado', 'grafico'),
      una('Mismo color', 'campera_bomber', 'gamuza', 'Negro', 'ajustado', 'grafico'),
      una('Mismo corte', 'campera_bomber', 'gamuza', 'Gris oscuro', 'boxy', 'grafico'),
      una('Mismo estampado', 'campera_bomber', 'gamuza', 'Gris oscuro', 'ajustado', 'liso'),
      una('Nada igual', 'campera_bomber', 'gamuza', 'Gris oscuro', 'ajustado', 'grafico'),
      deportivaNegra, // un reemplazo, después de todas las parecidas
      deportivaAzul,
    ];
    const opciones = opcionesPara(CUERO_NEGRO, [...enOrden].reverse());
    expect(opciones.map(({ garment }) => garment.name)).toEqual(enOrden.map(({ name }) => name));
    expect(opciones.map(({ parecido }) => parecido)).toEqual(['casi-igual', ...Array(6).fill('parecida'), 'reemplazo', 'reemplazo']);
  });

  it('si hay una casi igual, va esa antes que una parecida', () => {
    const look = recrearLook([CUERO_NEGRO, JEAN_CELESTE], [{ ...bomberMarron, colorName: 'Negro' }, cueroNegro, deportivaNegra, jeanNegro, jeanCeleste]);
    expect(puestas(look)).toEqual(['Campera de cuero negra [casi-igual]', 'Jean celeste ancho [casi-igual]']);
  });

  it('la prenda que se elige a mano también tiene su nota', () => {
    const look = recrearLook([CUERO_NEGRO, JEAN_CELESTE], [cueroNegro, deportivaAzul, jeanCeleste], new Map([[0, deportivaAzul.id]]));
    expect(look.prendas.map(({ nota }) => nota)).toEqual(['Otra tela, otro color', 'Casi igual']);
  });

  it('un reemplazo siempre dice qué cambia, aunque falte el subtipo', () => {
    const CAMISA = deFoto('arriba', 'camisa', 'Camisa', 'Blanco', { subtipo: 'camisa', material: 'algodon' });
    expect(contra(CAMISA, { ...remeraBlanca, subtipo: undefined })).toEqual(['reemplazo', 'Mismo color, otro modelo']);
    expect(contra(sinDatosNuevos(CAMISA), sinDatosNuevos(remeraBlanca))).toEqual(['reemplazo', 'Mismo color, otro modelo']);
  });

  it('en el calzado se dice "material", y las notas concuerdan', () => {
    const nota = (garment: Garment) => contra(ZAPATOS_NEGROS, garment)[1];
    expect([
      nota({ ...zapatosNegros, material: 'gamuza' }),
      nota({ ...zapatosNegros, material: 'lona' }),
      nota(prenda('Mocasines marrones', 'calzado', 'Marrón', { subtipo: 'mocasin', material: 'cuero' })),
      nota(prenda('Zapatillas blancas', 'calzado', 'Blanco', { subtipo: 'zapatilla', material: 'cuero' })),
      nota(prenda('Zapatillas running', 'calzado', 'Negro', { formalidad: 'deportivo' })),
    ]).toEqual([
      'Mismo color, material parecido',
      'Mismo color, otro material',
      'Mismo material, otro color',
      'Otro modelo y más claras',
      'Mismo color, deportivas',
    ]);
  });

  it('las notas nunca mienten ni se pasan de largo, con cualquier combinación de datos', () => {
    const CASOS: [PrendaDeFoto, Garment][] = [
      [CUERO_NEGRO, cueroNegro],
      [CUERO_NEGRO, { ...deportivaNegra, formalidad: undefined }],
      [deFoto('abajo', 'jogging', 'Jogger', 'Negro', { corte: 'slim', subtipo: 'jogger' }), prenda('Pantalones negros', 'abajo', 'Negro', { corte: 'baggy', subtipo: 'chino' })],
      [ZAPATOS_NEGROS, prenda('Zapatillas negras', 'calzado', 'Negro', { calzadoTipo: 'gruesa', subtipo: 'zapatilla' })],
    ];
    const telas = [undefined, ...MATERIALES];
    const colores = ['Negro', 'Gris oscuro', 'Blanco', 'Rojo'];
    const variantes = CASOS.flatMap(([foto, garment]) =>
      telas.flatMap((deLaFoto) =>
        telas.flatMap((material) =>
          colores.flatMap((color) =>
            [garment.subtipo, foto.subtipo, undefined].flatMap((subtipo) =>
              (['liso', 'grafico'] as const).map((estampado) => ({
                foto: { ...foto, material: deLaFoto },
                garment: { ...garment, material, subtipo, estampado, colorName: color, colorHex: colorNamed(color)!.hex },
              })),
            ),
          ),
        ),
      ),
    );
    // Se juntan y se miran al final: un expect por cada una tarda demasiado.
    const malas = variantes.flatMap(({ foto, garment }) => {
      const [parecido, nota] = contra(foto, garment) as [string, string];
      const seSabeLaTela = foto.material !== undefined && garment.material !== undefined;
      const mismaTela = seSabeLaTela && foto.material === garment.material;
      const mismoColor = garment.colorName === 'Negro';
      const cumple =
        /^[A-ZÁÉÍÓÚ].{4,29}$/.test(nota) &&
        nota.startsWith('Casi igual') === (parecido === 'casi-igual') &&
        (parecido !== 'casi-igual' || (mismaTela && mismoColor && garment.subtipo !== undefined && garment.subtipo === foto.subtipo)) &&
        (!/mism[ao] (tela|material)/i.test(nota) || mismaTela) &&
        (!/otr[ao] (tela|material)|(tela|material) parecid/i.test(nota) || (seSabeLaTela && !mismaTela)) &&
        (!nota.startsWith('Mismo color') || mismoColor) &&
        (!/otro color/i.test(nota) || !mismoColor);
      return cumple ? [] : [`${foto.nombre} de ${foto.material}, ${garment.name} (${garment.subtipo}) ${garment.colorName} de ${garment.material}: ${parecido}, "${nota}"`];
    });
    expect(malas).toEqual([]);
  });
});

describe('cambiar una prenda', () => {
  const placard = [camperaNegra, buzoNegro, remeraBlanca, jeanCeleste, jeanNegro, zapatillasNegras, zapatosNegros];

  it('actualiza la cuenta y no mueve las demás', () => {
    const antes = recrearLook(FOTO, placard);
    expect(cuenta(antes)).toBe('3 de 3');
    const despues = recrearLook(FOTO, placard, elegirPrenda(eleccionesDe(antes), 2, zapatillasNegras.id));
    expect(puestas(despues)).toEqual(['Buzo negro [casi-igual]', 'Jean celeste ancho [casi-igual]', 'Zapatillas negras [reemplazo]']);
    expect(cuenta(despues)).toBe('2 de 3');
    expect(despues.faltantes).toEqual([ZAPATOS_NEGROS]);
    expect(recrearLook(FOTO, placard, elegirPrenda(eleccionesDe(despues), 2, zapatosNegros.id))).toEqual(antes);
  });

  it('lo que elige la persona se queda, aunque esté lejos o no combine', () => {
    const chomba = prenda('Chomba blanca', 'arriba', 'Blanco', { classic: true });
    const jogger = prenda('Jogger tech', 'abajo', 'Negro', { formalidad: 'deportivo' });
    const look = recrearLook(FOTO, [...placard, chomba, jogger], new Map([[0, chomba.id], [1, jogger.id]]));
    expect(puestas(look).slice(0, 2)).toEqual(['Chomba blanca [reemplazo]', 'Jogger tech [reemplazo]']);
    expect(cuenta(look)).toBe('1 de 3');
  });

  it('una prenda que se borró, o que ya no es de ese lugar, se ignora', () => {
    const esperado = recrearLook(FOTO, placard);
    expect(recrearLook(FOTO, placard, new Map([[0, 'borrada'], [1, zapatosNegros.id], [7, buzoNegro.id]]))).toEqual(esperado);
  });

  it('elegir para un lugar la que estaba en otro deja libre el otro, y nadie aparece dos veces', () => {
    const foto = [deFoto('abrigo', 'campera', 'Campera', 'Negro'), BUZO_NEGRO];
    const antes = eleccionesDe(recrearLook(foto, [camperaNegra, buzoNegro]));
    const elecciones = elegirPrenda(antes, 0, buzoNegro.id);
    expect([...elecciones]).toEqual([[0, buzoNegro.id]]);
    expect([...antes]).toEqual([[0, camperaNegra.id], [1, buzoNegro.id]]); // el anterior no se toca
    expect(puestas(recrearLook(foto, [camperaNegra, buzoNegro], elecciones))).toEqual(['Buzo negro [parecida]', 'Campera negra [parecida]']);
  });

  it('dos lugares con la misma prenda: vale una sola vez', () => {
    const foto = [deFoto('abrigo', 'campera', 'Campera', 'Negro'), BUZO_NEGRO];
    expect(puestas(recrearLook(foto, [buzoNegro], new Map([[0, buzoNegro.id], [1, buzoNegro.id]])))).toEqual(['Buzo negro [parecida]', '—']);
  });
});

describe('opcionesPara', () => {
  const zapatillasBlancas = prenda('Zapatillas blancas', 'calzado', 'Blanco', { calzadoTipo: 'baja' });
  const jordan = prenda('Jordan 1 rojas', 'calzado', 'Rojo', { calzadoTipo: 'alta', estampado: 'grafico' });
  const notas = (foto: PrendaDeFoto, placard: Garment[]) => opcionesPara(foto, placard).map(({ garment, nota }) => `${garment.name}: ${nota}`);

  it('todo el calzado, y solo el calzado, del más parecido a los zapatos negros al menos', () => {
    const mocasines = prenda('Mocasines marrones', 'calzado', 'Marrón', { classic: true });
    const ojotas = prenda('Ojotas negras', 'calzado', 'Negro');
    expect(notas(ZAPATOS_NEGROS, [jordan, ojotas, buzoNegro, zapatillasBlancas, mocasines, zapatillasNegras, zapatosNegros, jeanNegro])).toEqual([
      'Zapatos negros: Casi igual',
      'Mocasines marrones: Más claros',
      'Zapatillas negras: Mismo color, otro modelo',
      'Zapatillas blancas: Más claras',
      'Jordan 1 rojas: Altas y con más color',
      'Ojotas negras: Otro tipo de calzado',
    ]);
  });

  it('las notas concuerdan con cada prenda', () => {
    const REMERA = deFoto('arriba', 'remera', 'Remera', 'Gris', { corte: 'oversize', estampado: 'liso', ...DE_ALGODON });
    expect(
      notas(REMERA, [
        prenda('Remera gris con estampa', 'arriba', 'Gris', { corte: 'oversize', estampado: 'grafico', ...DE_ALGODON }),
        prenda('Remera gris ajustada', 'arriba', 'Gris', { corte: 'ajustado' }),
        prenda('Remera gris clara', 'arriba', 'Gris claro', { corte: 'oversize' }),
        prenda('Remera fucsia', 'arriba', 'Fucsia', { corte: 'ajustado' }),
        prenda('Tapado gris', 'arriba', 'Gris'),
      ]),
    ).toEqual([
      'Remera gris con estampa: Casi igual, con estampa',
      'Remera gris ajustada: Mismo color, más ajustada',
      'Remera gris clara: Mismo corte, más clara',
      'Remera fucsia: Más ajustada y con más color',
      'Tapado gris: Otro tipo de prenda',
    ]);
    const JEAN = deFoto('abajo', 'jean', 'Jean', 'Celeste', { corte: 'straight' });
    expect(notas(JEAN, [prenda('Jean oxford', 'abajo', 'Azul denim', { corte: 'flared' })])).toEqual(['Jean oxford: Acampanado y más oscuro']);
  });
});

describe('fotoMasCercana', () => {
  const REMERA = deFoto('arriba', 'remera', 'Remera', 'Rosa');
  const OJOTAS = deFoto('calzado', 'sandalias', 'Ojotas', 'Marrón');
  const placard = [buzoNegro, jeanCeleste];

  it('la foto con más proporción de prendas, sin contar las que no se pudieron analizar', () => {
    const fotos = new Map([
      ['actual', [REMERA, OJOTAS]],
      ['sin-ropa', []],
      ['dos-de-tres', FOTO],
      ['completa', [BUZO_NEGRO, JEAN_CELESTE]],
    ]);
    expect(fotoMasCercana(fotos, placard, 'actual')).toBe('completa');
    expect(fotoMasCercana(fotos, placard, 'completa')).toBeNull(); // ninguna es mejor
    expect(fotoMasCercana(fotos, placard, 'sin-ropa')).toBe('completa');
  });

  it('con la misma proporción, la de más prendas', () => {
    const tres = [deFoto('arriba', 'remera', 'Remera', 'Blanco'), BUZO_NEGRO, JEAN_CELESTE];
    const fotos = new Map([['actual', [REMERA, OJOTAS]], ['dos', [BUZO_NEGRO, JEAN_CELESTE]], ['tres', tres]]);
    expect(fotoMasCercana(fotos, [...placard, remeraBlanca], 'actual')).toBe('tres');
  });

  it('null si ninguna llega a la mitad, o con el placard vacío', () => {
    const fotos = new Map([['actual', [REMERA, OJOTAS]], ['otra', [REMERA, JEAN_CELESTE, ZAPATOS_NEGROS]]]);
    expect(fotoMasCercana(fotos, placard, 'actual')).toBeNull();
    expect(fotoMasCercana(new Map([['actual', FOTO], ['otra', FOTO]]), [], 'actual')).toBeNull();
  });
});

const PLACARD_MEDIANO: Garment[] = [
  remeraBlanca,
  buzoNegro,
  camperaNegra,
  jeanCeleste,
  jeanNegro,
  zapatillasNegras,
  prenda('Remera negra', 'arriba', 'Negro'),
  prenda('Remera con estampa', 'arriba', 'Blanco', { corte: 'oversize', estampado: 'grafico', ...DE_ALGODON }),
  prenda('Musculosa blanca', 'arriba', 'Blanco', { corte: 'ajustado', subtipo: 'musculosa', material: 'algodon' }),
  prenda('Camiseta de Boca', 'arriba', 'Azul', { sporty: true, secondaryColors: [colorNamed('Amarillo')!], subtipo: 'camiseta_deportiva', material: 'tecnico' }),
  prenda('Camisa blanca', 'arriba', 'Blanco', { classic: true, corte: 'regular', subtipo: 'camisa' }),
  prenda('Chomba azul', 'arriba', 'Azul marino', { classic: true }),
  prenda('Buzo gris con capucha', 'arriba', 'Gris', { corte: 'oversize', estampado: 'logo', subtipo: 'buzo_con_capucha', material: 'frisa' }),
  prenda('Sweater crudo', 'arriba', 'Crudo', { classic: true, corte: 'regular', subtipo: 'sweater', material: 'punto' }),
  prenda('Campera oliva', 'arriba', 'Verde oliva'),
  prenda('Campera Nike Tech', 'arriba', 'Marrón', { formalidad: 'deportivo', corte: 'ajustado', subtipo: 'campera_deportiva', material: 'tecnico' }),
  prenda('Campera de cuero', 'arriba', 'Negro', { corte: 'boxy', subtipo: 'campera_de_cuero', material: 'cuero' }),
  prenda('Tapado camel', 'arriba', 'Camel', { classic: true, corte: 'oversize', subtipo: 'tapado', material: 'lana' }),
  prenda('Jean azul', 'abajo', 'Azul denim', { corte: 'straight', material: 'jean' }),
  prenda('Chino beige', 'abajo', 'Beige', { classic: true, corte: 'straight', subtipo: 'chino', material: 'algodon' }),
  prenda('Jogger gris', 'abajo', 'Gris', { formalidad: 'deportivo', corte: 'slim', subtipo: 'jogger', material: 'frisa' }),
  prenda('Short de fútbol negro', 'abajo', 'Negro', { sporty: true }),
  prenda('Bermuda de jean', 'abajo', 'Azul denim'),
  prenda('Zapatillas blancas', 'calzado', 'Blanco', { calzadoTipo: 'baja', subtipo: 'zapatilla', material: 'cuero' }),
  prenda('Jordan 1 rojas', 'calzado', 'Rojo', { calzadoTipo: 'alta', estampado: 'grafico', subtipo: 'zapatilla' }),
  prenda('Mocasines marrones', 'calzado', 'Marrón', { classic: true, calzadoTipo: 'baja', subtipo: 'mocasin', material: 'cuero' }),
  prenda('Borcegos negros', 'calzado', 'Negro', { calzadoTipo: 'botita' }),
];

const LAS_27_FOTOS = Object.entries(PRENDAS_DE_FOTOS).flatMap(([id, fotos]) => fotos.map((foto, i) => [`${id}, foto ${i + 1}`, foto] as const));

const idsDe = (look: LookRecreado) => look.prendas.flatMap(({ garment }) => (garment ? [garment.id] : []));

/** Los conflictos duros en los que participa un reemplazo y que sin él no estarían. */
function reemplazosQueChocan({ prendas }: LookRecreado): string[] {
  const deZona = (zona: string) => prendas.flatMap(({ garment, parecido }) => (garment && CATEGORY_ZONE[garment.category] === zona ? [{ garment, parecido }] : []));
  return deZona('torso').flatMap((torso) =>
    deZona('piernas').flatMap((piernas) =>
      [null, ...deZona('pies')].flatMap((pies) => {
        const conflicto = rateOutfit(torso.garment, piernas.garment, pies?.garment ?? null).conflict;
        const hayReemplazo = [torso, piernas, pies].some((una) => una?.parecido === 'reemplazo');
        return conflicto && hayReemplazo ? [conflicto] : [];
      }),
    ),
  );
}

describe('las fotos que vienen con la app, con un placard mediano', () => {
  it.each(LAS_27_FOTOS)('%s: nadie aparece dos veces y los reemplazos no chocan con el resto', (_, foto) => {
    for (const look of combinaciones(foto, PLACARD_MEDIANO)) {
      const ids = idsDe(look);
      expect(new Set(ids).size).toBe(ids.length);
      expect(reemplazosQueChocan(look)).toEqual([]);
      expect(look.tengo + look.faltantes.length).toBe(look.total);
    }
  });

  it.each(LAS_27_FOTOS)('%s: las combinaciones son distintas, de la más parecida a la menos y sin lugares vacíos de más', (_, foto) => {
    const looks = combinaciones(foto, PLACARD_MEDIANO, 6);
    expect(looks[0]).toEqual(recrearLook(foto, PLACARD_MEDIANO));
    expect(looks.length).toBeLessThanOrEqual(6);
    expect(new Set(looks.map((look) => idsDe(look).sort().join())).size).toBe(looks.length);
    const cuentas = looks.map(({ tengo }) => tengo);
    expect(cuentas).toEqual([...cuentas].sort((a, b) => b - a));
    for (const look of looks) expect(idsDe(look).length).toBeGreaterThanOrEqual(idsDe(looks[0]).length);
  });

  it.each(LAS_27_FOTOS)('%s: no hay forma de tener más prendas (contra probar todo a mano)', (_, foto) => {
    const queCuentan = foto.map((una) => opcionesPara(una, PLACARD_MEDIANO).flatMap(({ garment, parecido }) => (parecido === 'reemplazo' ? [] : [garment.id])));
    const maximo = (lugar: number, usadas: readonly string[]): number =>
      lugar === foto.length
        ? 0
        : Math.max(maximo(lugar + 1, usadas), ...queCuentan[lugar].filter((id) => !usadas.includes(id)).map((id) => 1 + maximo(lugar + 1, [...usadas, id])));
    expect(recrearLook(foto, PLACARD_MEDIANO).tengo).toBe(maximo(0, []));
  });

  it.each(LAS_27_FOTOS)('%s: no depende del orden del placard, y cada nota es corta', (_, foto) => {
    expect(recrearLook(foto, [...PLACARD_MEDIANO].reverse())).toEqual(recrearLook(foto, PLACARD_MEDIANO));
    for (const { nota } of foto.flatMap((una) => opcionesPara(una, PLACARD_MEDIANO))) {
      expect(nota).toMatch(/^[A-ZÁÉÍÓÚ].{4,29}$/);
      expect(nota).not.toMatch(/null|undefined/);
    }
  });
});

it('con una sola combinación posible, la lista tiene una', () => {
  expect(combinaciones(FOTO, [camperaNegra, jeanCeleste, zapatillasNegras])).toHaveLength(1);
  expect(combinaciones(FOTO, [])).toHaveLength(1);
});
