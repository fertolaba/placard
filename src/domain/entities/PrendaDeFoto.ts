import type { GarmentColor } from '../services/garmentColors';
import { GARMENT_SUBTIPOS, type ZonaDeLook, type CalzadoTipo, type Estampado, type Material, type Subtipo } from './Garment';

/**
 * Dónde va cada prenda en el look de una foto. "abrigo" es una campera, un saco, un tapado o cualquier prenda abierta sobre
 * otra; el resto del torso es "arriba". Puede haber dos en el mismo lugar (un sweater y la camisa que asoma). En el placard las
 * dos cosas son de la misma parte del cuerpo: el torso.
 */
export const LUGARES_DE_LOOK = ['abrigo', 'arriba', 'abajo', 'calzado'] as const;
export type LugarDeLook = (typeof LUGARES_DE_LOOK)[number];

export const ZONA_DE_LUGAR: Record<LugarDeLook, ZonaDeLook> = { abrigo: 'torso', arriba: 'torso', abajo: 'piernas', calzado: 'pies' };

const TIPOS_DE_TORSO = [
  'campera', // también bomber, de cuero, de jean, deportiva, rompeviento e inflable
  'saco', // blazer
  'tapado', // también piloto, trench y sobretodo
  'chaleco', // tejido o de abrigo, sin mangas
  'buzo', // con o sin capucha, con cierre o sin cierre
  'sweater', // también pulóver y polera
  'cardigan',
  'camisa',
  'chomba', // también la de rugby
  'remera', // de manga corta o larga
  'musculosa',
  'camiseta', // de fútbol, de básquet o de otro deporte
  'top', // también corset, body, bandeau y crop top
] as const;
const TIPOS_DE_PIERNAS = [
  'jean',
  'pantalon', // de vestir, sastrero, chino, de lino, de cuero
  'cargo',
  'jogging', // también jogger y pantalón deportivo
  'calza',
  'short', // también bermuda, del material que sea
  'pollera',
] as const;
const TIPOS_DE_PIES = [
  'zapatillas',
  'zapatos', // de vestir, abotinados, náuticos, guillerminas
  'mocasines',
  'botas', // también botitas y borcegos
  'sandalias', // también ojotas
  'zuecos', // cerrados adelante y abiertos atrás: también Crocs y pantuflas
  'tacos',
] as const;

/** Qué tipos de prenda puede haber en cada lugar. */
export const TIPOS_DE_PRENDA = {
  abrigo: TIPOS_DE_TORSO,
  arriba: TIPOS_DE_TORSO,
  abajo: TIPOS_DE_PIERNAS,
  calzado: TIPOS_DE_PIES,
} as const satisfies Record<LugarDeLook, readonly string[]>;
export type TipoDePrenda = (typeof TIPOS_DE_PRENDA)[LugarDeLook][number];

/**
 * Qué subtipos de una prenda del placard corresponden a cada tipo. Es la única tabla que une las dos listas. Un cardigan es un
 * sweater que se abre; los zuecos (Crocs, pantuflas) van con las sandalias.
 */
export const SUBTIPOS_DE_TIPO: Record<TipoDePrenda, readonly Subtipo[]> = {
  campera: [
    'campera_bomber',
    'campera_de_cuero',
    'campera_de_jean',
    'campera_puffer',
    'campera_deportiva',
    'rompeviento',
    'campera_universitaria',
  ],
  saco: ['blazer'],
  tapado: ['tapado', 'piloto'],
  chaleco: ['chaleco'],
  buzo: ['buzo', 'buzo_con_capucha'],
  sweater: ['sweater'],
  cardigan: ['sweater'],
  camisa: ['camisa'],
  chomba: ['chomba'],
  remera: ['remera'],
  musculosa: ['musculosa'],
  camiseta: ['camiseta_deportiva'],
  top: GARMENT_SUBTIPOS.top,
  jean: ['jean'],
  pantalon: ['pantalon_de_vestir', 'chino'],
  cargo: ['cargo'],
  jogging: ['jogger', 'pantalon_deportivo'],
  calza: ['calza'],
  short: ['short', 'bermuda'],
  pollera: GARMENT_SUBTIPOS.pollera,
  zapatillas: ['zapatilla', 'botin'],
  zapatos: ['zapato'],
  mocasines: ['mocasin'],
  botas: ['borcego', 'bota'],
  sandalias: ['sandalia'],
  zuecos: ['sandalia'],
  tacos: ['zapato', 'sandalia'],
};

/** Con menos, la foto no alcanza para armar un look. */
export const MIN_PRENDAS_DE_FOTO = 2;
export const MAX_PRENDAS_DE_FOTO = 5;
export const MAX_LARGO_NOMBRE_DE_PRENDA = 28;

/** Una prenda que lleva puesta la persona de una foto. Un dato que no se llegó a ver no está: al comparar no suma ni resta. */
export interface PrendaDeFoto {
  lugar: LugarDeLook;
  tipo: TipoDePrenda; // uno de TIPOS_DE_PRENDA[lugar]
  nombre: string; // corto y sin el color: "Buzo medio cierre", "Jean ancho", "Zapatos"
  color: GarmentColor; // uno de GARMENT_COLORS
  secundarios: GarmentColor[]; // hasta MAX_SECONDARY_COLORS
  corte?: string; // uno de GARMENT_CUTS de "arriba", "abajo" o "pollera"
  estampado?: Estampado;
  calzadoTipo?: CalzadoTipo; // solo calzado
  subtipo?: Subtipo; // uno de SUBTIPOS_DE_TIPO[tipo]
  material?: Material;
}

/**
 * Cómo se llama una foto dentro de la ficha de su referente. Las que vienen con la app, por su lugar ("proyecto-0"); las de la
 * web, el id que sale de su dirección (ver idDeFoto). Las que suma la cuenta no se analizan.
 */
export const fotoDelProyecto = (indice: number): string => `proyecto-${indice}`;
