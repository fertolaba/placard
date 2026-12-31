import { SUBTIPOS_DE_TIPO, type LugarDeLook, type PrendaDeFoto, type TipoDePrenda } from '../../domain/entities/PrendaDeFoto';
import { colorNamed, type GarmentColor } from '../../domain/services/garmentColors';

function color(nombre: string): GarmentColor {
  const encontrado = colorNamed(nombre);
  if (!encontrado) throw new Error(`"${nombre}" no está en GARMENT_COLORS`);
  return encontrado;
}

type Detalles = Pick<PrendaDeFoto, 'corte' | 'estampado' | 'calzadoTipo' | 'subtipo' | 'material'>;

/**
 * `colores`: primero el principal y después los secundarios. En `detalles` falta lo que en la foto no se llega a ver; el
 * subtipo solo se escribe si el tipo tiene más de uno.
 */
function prenda(lugar: LugarDeLook, tipo: TipoDePrenda, nombre: string, colores: readonly string[], detalles: Detalles = {}): PrendaDeFoto {
  const [principal, ...secundarios] = colores.map(color);
  const [subtipo, ...otros] = SUBTIPOS_DE_TIPO[tipo];
  return { lugar, tipo, nombre, color: principal, secundarios, ...(otros.length === 0 ? { subtipo } : {}), ...detalles };
}

const BAJAS_LISAS: Detalles = { calzadoTipo: 'baja', estampado: 'liso' };

/**
 * Qué lleva puesto cada referente en las fotos que vienen con la app, una lista por foto y en el mismo orden que `looks` de
 * REFERENTE_IMAGES. Están miradas a mano: no gastan IA y funcionan sin internet. Si se suma o se cambia una foto, hay que
 * cargar la suya (prendasDeFotos.test.ts avisa si falta).
 */
export const PRENDAS_DE_FOTOS: Record<string, readonly (readonly PrendaDeFoto[])[]> = {
  'asap-rocky': [
    [
      prenda('abrigo', 'campera', 'Campera de cuero', ['Negro'], { corte: 'boxy', estampado: 'liso', subtipo: 'campera_de_cuero', material: 'cuero' }),
      prenda('arriba', 'buzo', 'Buzo con capucha', ['Rojo'], { estampado: 'grafico', subtipo: 'buzo_con_capucha' }),
      prenda('abajo', 'jean', 'Jean ancho', ['Celeste', 'Gris claro'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
    ],
    [
      prenda('arriba', 'cardigan', 'Cardigan', ['Gris oscuro'], { corte: 'oversize', estampado: 'liso', material: 'lana' }),
      prenda('arriba', 'camisa', 'Camisa a rayas', ['Celeste', 'Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean ancho', ['Celeste'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zuecos', 'Zuecos tejidos', ['Rojo'], { ...BAJAS_LISAS, material: 'punto' }),
    ],
    [
      prenda('arriba', 'chomba', 'Chomba rugby a rayas', ['Azul marino', 'Blanco', 'Marrón'], { corte: 'oversize', estampado: 'logo', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean ancho', ['Gris oscuro', 'Gris'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Negro', 'Blanco'], { calzadoTipo: 'baja', estampado: 'logo', subtipo: 'zapatilla', material: 'gamuza' }),
    ],
    [
      prenda('abrigo', 'tapado', 'Piloto largo', ['Azul marino'], { corte: 'oversize', estampado: 'liso', subtipo: 'piloto', material: 'algodon' }),
      prenda('arriba', 'camisa', 'Camisa', ['Blanco'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean recto', ['Celeste'], { corte: 'straight', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'mocasines', 'Mocasines de gamuza', ['Camel', 'Blanco'], { calzadoTipo: 'baja', estampado: 'logo', material: 'gamuza' }),
    ],
  ],
  'bad-bunny': [
    [
      prenda('arriba', 'buzo', 'Buzo corto', ['Crudo'], { corte: 'cropped', estampado: 'liso', subtipo: 'buzo', material: 'frisa' }),
      prenda('arriba', 'camisa', 'Camisa', ['Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean muy ancho', ['Celeste'], { corte: 'wide leg', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco'], { ...BAJAS_LISAS, subtipo: 'zapatilla' }),
    ],
    [
      prenda('arriba', 'buzo', 'Buzo corto', ['Crudo'], { corte: 'cropped', estampado: 'liso', subtipo: 'buzo', material: 'frisa' }),
      prenda('arriba', 'camisa', 'Camisa', ['Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean', ['Celeste'], { estampado: 'liso', material: 'jean' }),
    ],
    [
      prenda('arriba', 'sweater', 'Sweater a rayas', ['Azul marino', 'Blanco'], { corte: 'oversize', estampado: 'liso', material: 'punto' }),
      prenda('abajo', 'jean', 'Jean muy ancho', ['Azul denim', 'Blanco'], { corte: 'wide leg', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatos', 'Guillerminas', ['Negro'], { ...BAJAS_LISAS, material: 'cuero' }),
    ],
    [
      prenda('abrigo', 'buzo', 'Buzo con cierre', ['Amarillo'], { corte: 'boxy', estampado: 'liso', subtipo: 'buzo_con_capucha', material: 'frisa' }),
      prenda('arriba', 'remera', 'Remera', ['Azul', 'Azul marino'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jogging', 'Jogging ancho', ['Azul'], { corte: 'wide leg', estampado: 'liso', subtipo: 'pantalon_deportivo', material: 'algodon' }),
      prenda('calzado', 'sandalias', 'Ojotas', ['Marrón'], { estampado: 'liso' }),
    ],
    [
      prenda('arriba', 'remera', 'Remera', ['Rosa'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('arriba', 'remera', 'Remera manga larga a rayas', ['Azul denim', 'Celeste'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'pantalon', 'Pantalón ancho', ['Menta'], { corte: 'wide leg', estampado: 'liso', subtipo: 'chino', material: 'algodon' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco'], { ...BAJAS_LISAS, subtipo: 'zapatilla' }),
    ],
  ],
  'central-cee': [
    [
      prenda('abrigo', 'campera', 'Campera con números', ['Negro', 'Mostaza', 'Blanco', 'Bordó'], { corte: 'regular', estampado: 'grafico', subtipo: 'campera_deportiva', material: 'frisa' }),
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean muy ancho', ['Gris'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Negro'], { ...BAJAS_LISAS, subtipo: 'zapatilla' }),
    ],
    [
      prenda('arriba', 'camisa', 'Camisa a cuadros', ['Rojo', 'Celeste', 'Blanco'], { corte: 'boxy', estampado: 'logo', material: 'algodon' }),
      prenda('arriba', 'buzo', 'Buzo con capucha', ['Azul'], { estampado: 'liso', subtipo: 'buzo_con_capucha' }),
      prenda('abajo', 'jean', 'Jean con parches', ['Azul denim', 'Verde'], { corte: 'baggy', estampado: 'grafico', material: 'jean' }),
      prenda('calzado', 'botas', 'Borcegos', ['Camel', 'Marrón'], { calzadoTipo: 'botita', estampado: 'liso', subtipo: 'borcego', material: 'gamuza' }),
    ],
    [
      prenda('abrigo', 'campera', 'Campera de jean', ['Azul denim', 'Beige'], { corte: 'regular', estampado: 'logo', subtipo: 'campera_de_jean', material: 'jean' }),
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean gastado', ['Azul denim', 'Beige'], { corte: 'straight', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco'], { ...BAJAS_LISAS, subtipo: 'zapatilla', material: 'cuero' }),
    ],
    [
      prenda('arriba', 'buzo', 'Buzo con cierre', ['Azul'], { corte: 'regular', estampado: 'liso', subtipo: 'buzo_con_capucha', material: 'tecnico' }),
      prenda('abajo', 'jogging', 'Jogging ancho', ['Gris claro'], { corte: 'wide leg', estampado: 'liso', subtipo: 'pantalon_deportivo', material: 'frisa' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Negro', 'Gris claro', 'Blanco'], { calzadoTipo: 'gruesa', estampado: 'logo', subtipo: 'zapatilla' }),
    ],
    [
      prenda('abrigo', 'buzo', 'Buzo camuflado', ['Gris', 'Blanco', 'Gris oscuro', 'Negro'], { corte: 'boxy', estampado: 'grafico', subtipo: 'buzo_con_capucha', material: 'frisa' }),
      prenda('arriba', 'musculosa', 'Musculosa', ['Blanco'], { corte: 'ajustado', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'short', 'Bermuda camuflada', ['Gris', 'Blanco', 'Gris oscuro', 'Negro'], { corte: 'baggy', estampado: 'grafico', subtipo: 'bermuda', material: 'algodon' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco'], { ...BAJAS_LISAS, subtipo: 'zapatilla', material: 'cuero' }),
    ],
  ],
  drake: [
    [
      prenda('abrigo', 'buzo', 'Buzo con cierre', ['Azul marino', 'Blanco', 'Celeste'], { corte: 'regular', estampado: 'grafico', subtipo: 'buzo_con_capucha', material: 'frisa' }),
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean ancho', ['Azul marino'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco'], { ...BAJAS_LISAS, subtipo: 'zapatilla', material: 'cuero' }),
    ],
    [
      prenda('abrigo', 'campera', 'Campera universitaria', ['Verde botella', 'Crudo', 'Rojo'], { corte: 'boxy', estampado: 'logo', subtipo: 'campera_universitaria', material: 'cuero' }),
      prenda('arriba', 'buzo', 'Buzo con capucha', ['Crudo'], { estampado: 'liso', subtipo: 'buzo_con_capucha', material: 'frisa' }),
      prenda('abajo', 'jean', 'Jean roto', ['Celeste'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zuecos', 'Zuecos peludos', ['Marrón'], { estampado: 'liso' }),
    ],
    [
      prenda('arriba', 'remera', 'Remera con letras', ['Blanco', 'Negro'], { corte: 'oversize', estampado: 'grafico', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean roto', ['Celeste'], { corte: 'baggy', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco'], { calzadoTipo: 'gruesa', estampado: 'liso', subtipo: 'zapatilla' }),
    ],
    [
      prenda('abrigo', 'campera', 'Rompeviento medio cierre', ['Marrón'], { corte: 'oversize', estampado: 'liso', subtipo: 'rompeviento', material: 'tecnico' }),
      prenda('arriba', 'remera', 'Remera', ['Negro'], { estampado: 'liso' }),
      prenda('abajo', 'pantalon', 'Pantalón de víbora', ['Terracota', 'Marrón', 'Beige'], { corte: 'wide leg', estampado: 'grafico', subtipo: 'chino', material: 'cuero' }),
      prenda('calzado', 'zapatos', 'Zapatos', ['Negro'], { estampado: 'liso', material: 'cuero' }),
    ],
  ],
  rauw: [
    [
      prenda('abrigo', 'campera', 'Campera de cuero', ['Marrón'], { corte: 'oversize', estampado: 'liso', subtipo: 'campera_de_cuero', material: 'cuero' }),
      prenda('arriba', 'musculosa', 'Musculosa', ['Crudo'], { corte: 'ajustado', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'jean', 'Jean acampanado', ['Azul denim', 'Crudo'], { corte: 'flared', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatos', 'Zapatos con tachas', ['Negro', 'Gris claro'], { calzadoTipo: 'baja', estampado: 'grafico', material: 'cuero' }),
    ],
    [
      prenda('abrigo', 'campera', 'Campera de cuero', ['Negro', 'Marrón'], { corte: 'boxy', estampado: 'liso', subtipo: 'campera_de_cuero', material: 'cuero' }),
      prenda('arriba', 'musculosa', 'Musculosa', ['Negro'], { corte: 'ajustado', estampado: 'liso' }),
      prenda('abajo', 'pantalon', 'Pantalón de vestir', ['Marrón', 'Negro', 'Camel'], { corte: 'wide leg', estampado: 'liso', subtipo: 'pantalon_de_vestir', material: 'sastrero' }),
    ],
    [
      prenda('arriba', 'sweater', 'Sweater tejido', ['Beige'], { corte: 'regular', estampado: 'liso', material: 'punto' }),
      prenda('arriba', 'camisa', 'Camisa', ['Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'short', 'Bermuda de jean', ['Azul denim'], { estampado: 'liso', subtipo: 'bermuda', material: 'jean' }),
    ],
    [
      prenda('arriba', 'sweater', 'Sweater con cierre', ['Crudo', 'Negro'], { corte: 'ajustado', estampado: 'liso', material: 'punto' }),
      prenda('abajo', 'jean', 'Jean muy ancho', ['Azul denim'], { corte: 'wide leg', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco', 'Negro'], { calzadoTipo: 'gruesa', estampado: 'logo', subtipo: 'zapatilla' }),
    ],
    [
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { corte: 'ajustado', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'short', 'Short deportivo', ['Negro', 'Blanco'], { corte: 'baggy', estampado: 'logo', subtipo: 'bermuda', material: 'tecnico' }),
      prenda('abajo', 'jean', 'Jean muy ancho', ['Negro'], { corte: 'wide leg', estampado: 'liso', material: 'jean' }),
      prenda('calzado', 'zuecos', 'Zuecos', ['Negro'], { calzadoTipo: 'gruesa', estampado: 'liso' }),
    ],
  ],
  'tyler-the-creator': [
    [
      prenda('arriba', 'cardigan', 'Cardigan peludo', ['Rosa'], { corte: 'boxy', estampado: 'liso', material: 'punto' }),
      prenda('arriba', 'camisa', 'Camisa', ['Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'pantalon', 'Pantalón de corderoy', ['Marrón', 'Camel'], { corte: 'wide leg', estampado: 'liso', subtipo: 'chino', material: 'corderoy' }),
      prenda('calzado', 'zapatillas', 'Zapatillas', ['Blanco', 'Negro'], { estampado: 'logo', subtipo: 'zapatilla', material: 'cuero' }),
    ],
    [
      prenda('arriba', 'chaleco', 'Chaleco tejido', ['Verde', 'Rojo', 'Celeste'], { corte: 'regular', estampado: 'grafico', material: 'punto' }),
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'short', 'Short de vestir', ['Negro'], { corte: 'straight', estampado: 'liso', subtipo: 'short' }),
      prenda('calzado', 'mocasines', 'Mocasines', ['Negro'], { ...BAJAS_LISAS, material: 'cuero' }),
    ],
    [
      prenda('abrigo', 'camisa', 'Camisa', ['Celeste', 'Rojo'], { corte: 'oversize', estampado: 'logo', material: 'algodon' }),
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'short', 'Bermuda de vestir', ['Gris'], { corte: 'wide leg', estampado: 'liso', subtipo: 'bermuda', material: 'sastrero' }),
      prenda('calzado', 'zapatos', 'Zapatos de suela gruesa', ['Negro'], { calzadoTipo: 'gruesa', estampado: 'liso', material: 'cuero' }),
    ],
    [
      prenda('arriba', 'chaleco', 'Chaleco tejido', ['Menta', 'Celeste', 'Naranja'], { corte: 'regular', estampado: 'grafico', material: 'punto' }),
      prenda('arriba', 'remera', 'Remera', ['Blanco'], { corte: 'regular', estampado: 'liso', material: 'algodon' }),
      prenda('abajo', 'pantalon', 'Pantalón de vestir', ['Marrón'], { corte: 'straight', estampado: 'liso', subtipo: 'pantalon_de_vestir', material: 'sastrero' }),
      prenda('calzado', 'mocasines', 'Mocasines', ['Verde botella'], { ...BAJAS_LISAS, material: 'cuero' }),
    ],
  ],
};
