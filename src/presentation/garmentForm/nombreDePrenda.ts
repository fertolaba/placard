import type { Subtipo } from '../../domain/entities/Garment';

type Genero = 'f' | 'm';

/** Las palabras que acompañan al nombre, en el género y el número de la prenda. */
const PALABRAS = {
  f: {
    singular: { la: 'la', esta: 'esta', nueva: 'nueva' },
    plural: { la: 'las', esta: 'estas', nueva: 'nuevas' },
  },
  m: {
    singular: { la: 'el', esta: 'este', nueva: 'nuevo' },
    plural: { la: 'los', esta: 'estos', nueva: 'nuevos' },
  },
} as const;

const de = (nombre: string, genero: Genero, plural = false) => {
  const palabras = PALABRAS[genero][plural ? 'plural' : 'singular'];
  return {
    nombre,
    genero,
    plural,
    conLa: `${palabras.la} ${nombre}`, // "la remera", "el jean", "las zapatillas"
    conEsta: `${palabras.esta} ${nombre}`, // "esta remera", "estas zapatillas"
    conNueva: `${palabras.nueva} ${nombre}`, // "nueva remera", "nuevas zapatillas"
    pronombre: palabras.la === 'el' ? 'lo' : palabras.la, // "la combino", "borrarlo"
  };
};
export type NombreDePrenda = ReturnType<typeof de>;

const PRENDA = de('prenda', 'f');
const CAMPERA = de('campera', 'f');
const BUZO = de('buzo', 'm');
const TOP = de('top', 'm');
const PANTALON = de('pantalón', 'm');
const POLLERA = de('pollera', 'f');

const NOMBRES: Record<Subtipo, NombreDePrenda> = {
  remera: de('remera', 'f'),
  musculosa: de('musculosa', 'f'),
  camiseta_deportiva: de('camiseta', 'f'),
  camisa: de('camisa', 'f'),
  chomba: de('chomba', 'f'),
  sweater: de('sweater', 'm'),
  buzo: BUZO,
  buzo_con_capucha: BUZO,
  campera_bomber: CAMPERA,
  campera_de_cuero: CAMPERA,
  campera_de_jean: CAMPERA,
  campera_puffer: CAMPERA,
  campera_deportiva: CAMPERA,
  rompeviento: de('rompeviento', 'm'),
  campera_universitaria: CAMPERA,
  blazer: de('blazer', 'm'),
  tapado: de('tapado', 'm'),
  piloto: de('piloto', 'm'),
  chaleco: de('chaleco', 'm'),
  top_de_tiras: TOP,
  crop_top: TOP,
  strapless: de('strapless', 'm'),
  corset: de('corset', 'm'),
  body: de('body', 'm'),
  top_deportivo: TOP,
  jean: de('jean', 'm'),
  pantalon_de_vestir: PANTALON,
  chino: PANTALON,
  cargo: PANTALON,
  jogger: de('jogger', 'm'),
  pantalon_deportivo: PANTALON,
  short: de('short', 'm'),
  bermuda: de('bermuda', 'f'),
  calza: de('calza', 'f'),
  pollera_corta: POLLERA,
  pollera_midi: POLLERA,
  pollera_larga: POLLERA,
  pollera_short: POLLERA,
  zapatilla: de('zapatillas', 'f', true),
  zapato: de('zapatos', 'm', true),
  mocasin: de('mocasines', 'm', true),
  borcego: de('borcegos', 'm', true),
  bota: de('botas', 'f', true),
  sandalia: de('sandalias', 'f', true),
  botin: de('botines', 'm', true),
  gorra: de('gorra', 'f'),
  piluso: de('piluso', 'm'),
  gorro: de('gorro', 'm'),
  lentes: de('lentes', 'm', true),
  medias: de('medias', 'f', true),
  bolso: de('bolso', 'm'),
  rinonera: de('riñonera', 'f'),
  mochila: de('mochila', 'f'),
};

/** Cómo se nombra UNA prenda en los textos de la app: el calzado, los lentes y las medias en plural, el resto en singular. Sin subtipo, "prenda". */
export const nombreDePrenda = (subtipo: Subtipo | undefined): NombreDePrenda => (subtipo ? NOMBRES[subtipo] : PRENDA);

/** "¿Con qué la combino?", "¿Con qué lo combino?", "¿Con qué las combino?". */
export const conQueCombina = (subtipo: Subtipo | undefined): string => `¿Con qué ${nombreDePrenda(subtipo).pronombre} combino?`;
