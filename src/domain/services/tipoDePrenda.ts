import { CATEGORY_ZONE, esCategoriaDeRopa, type ZonaDeLook, type Garment, type Subtipo } from '../entities/Garment';
import { SUBTIPOS_DE_TIPO, type TipoDePrenda } from '../entities/PrendaDeFoto';
import { enPalabras } from './nombreCoincide';

/**
 * Con qué palabras se nombra cada tipo, en singular y sin tildes. Los nombres los pone la IA ("Remera", "Jogger", "Crop top")
 * o la persona ("Chino beige", "Mis Samba").
 */
const PALABRAS: Record<ZonaDeLook, Partial<Record<TipoDePrenda, string>>> = {
  torso: {
    campera: 'campera camperon chaqueta cazadora bomber puffer parka anorak rompeviento cortaviento softshell varsity',
    saco: 'saco blazer ambo',
    tapado: 'tapado abrigo piloto trench sobretodo montgomery gaban gabardina impermeable',
    chaleco: 'chaleco',
    buzo: 'buzo hoodie canguro sudadera polar',
    sweater: 'sweater sueter pulover pullover polera',
    cardigan: 'cardigan saquito',
    camisa: 'camisa sobrecamisa camisola blusa guayabera',
    chomba: 'chomba polo rugby',
    musculosa: 'musculosa tank',
    camiseta: 'camiseta casaca',
    top: 'top corset body bandeau bralette corpino strapless halter',
  },
  piernas: {
    jean: 'jean denim vaquero',
    pantalon: 'chino sastrero palazzo',
    cargo: 'cargo',
    jogging: 'jogging jogger babucha deportivo track tech',
    calza: 'calza legging biker',
    short: 'short bermuda corto',
    pollera: 'pollera minifalda falda',
  },
  pies: {
    zapatillas: 'zapatilla sneaker tenis',
    zapatos: 'oxford nautico abotinado guillermina chatita balerina ballerina',
    mocasines: 'mocasin loafer',
    botas: 'bota botita botin borcego borcegui borsego bucanera texana timberland martens',
    sandalias: 'sandalia ojota chancleta chancla slide hawaiana birkenstock',
    zuecos: 'zueco sueco croc pantufla',
    tacos: 'taco stiletto',
  },
};

/** Palabras que dicen poco: ceden ante otra más precisa ("Pantalón cargo", "Remera musculosa", "Zapatos de taco", "Ojotas Nike"). */
const PALABRAS_GENERICAS: Record<ZonaDeLook, Partial<Record<TipoDePrenda, string>>> = {
  torso: { remera: 'remera remeron shirt', camiseta: 'jersey' },
  piernas: { pantalon: 'pantalon' },
  pies: { zapatos: 'zapato', zapatillas: 'samba jordan dunk converse vans superstar gazelle nike adidas puma' },
};

type Vocabulario = Record<ZonaDeLook, ReadonlyMap<string, TipoDePrenda>>;

function vocabulario(palabras: Record<ZonaDeLook, Partial<Record<TipoDePrenda, string>>>): Vocabulario {
  const deZona = (zona: ZonaDeLook) =>
    new Map(
      (Object.entries(palabras[zona]) as [TipoDePrenda, string][]).flatMap(([tipo, lista]) =>
        // En plural también: "jeans", "mocasines".
        lista.split(' ').flatMap((palabra) => [palabra, `${palabra}s`, `${palabra}es`].map((forma) => [forma, tipo] as const)),
      ),
    );
  return { torso: deZona('torso'), piernas: deZona('piernas'), pies: deZona('pies') };
}

const PRECISAS = vocabulario(PALABRAS);
const GENERICAS = vocabulario(PALABRAS_GENERICAS);

/** La primera palabra conocida manda: una "Campera de jean" es una campera. */
function tipoSegunNombre(palabras: readonly string[], conocidas: ReadonlyMap<string, TipoDePrenda>): TipoDePrenda | null {
  for (const palabra of palabras) {
    const tipo = conocidas.get(palabra);
    if (tipo) return tipo;
  }
  return null;
}

/** Cuando el nombre no dice qué es ("Nike Tech", "Las de siempre"), quedan los otros datos de la prenda. */
function tipoSegunDatos({ category, calzadoTipo, classic, formalidad, sporty }: Garment): TipoDePrenda | null {
  if (category === 'top') return 'top';
  if (category === 'arriba') return sporty ? 'camiseta' : null;
  if (category === 'abajo') return sporty ? 'short' : null; // `sporty` en "abajo" es solo el short de fútbol
  if (calzadoTipo === 'botita') return 'botas';
  if (classic || formalidad === 'clasico') return 'zapatos';
  return calzadoTipo ? 'zapatillas' : null;
}

/** Por el nombre y, si no alcanza, por los otros datos. */
function tipoSinSubtipo(garment: Garment): TipoDePrenda | null {
  const { category, name, sporty } = garment;
  if (!esCategoriaDeRopa(category)) return null; // un accesorio no es de ningún tipo de los looks
  if (category === 'pollera') return 'pollera';
  if (category === 'calzado' && sporty) return 'zapatillas'; // los botines de fútbol, no los de vestir
  const zona = CATEGORY_ZONE[category];
  const palabras = enPalabras(name);
  const preciso = tipoSegunNombre(palabras, PRECISAS[zona]);
  if (preciso) return preciso;
  const generico = tipoSegunNombre(palabras, GENERICAS[zona]);
  // "Remera de Boca": la marca de camiseta de fútbol dice más que el nombre.
  return generico && !(generico === 'remera' && sporty) ? generico : tipoSegunDatos(garment);
}

/** SUBTIPOS_DE_TIPO al revés. El primero de cada lista es el más común: un "zapato" es un zapato antes que un taco. */
const TIPOS_DE_SUBTIPO = new Map<Subtipo, TipoDePrenda[]>();
for (const [tipo, subtipos] of Object.entries(SUBTIPOS_DE_TIPO) as [TipoDePrenda, readonly Subtipo[]][]) {
  for (const subtipo of subtipos) TIPOS_DE_SUBTIPO.set(subtipo, [...(TIPOS_DE_SUBTIPO.get(subtipo) ?? []), tipo]);
}

/**
 * Qué tipo de prenda es. Si tiene subtipo sale de ahí, y el nombre solo decide entre los que ese subtipo admite: un sweater puede
 * ser un cardigan. null = no se sabe: al comparar es neutra, nunca queda afuera por eso.
 */
export function tipoDeGarment(garment: Garment): TipoDePrenda | null {
  const sinSubtipo = tipoSinSubtipo(garment);
  const posibles = garment.subtipo && TIPOS_DE_SUBTIPO.get(garment.subtipo);
  if (!posibles) return sinSubtipo;
  return sinSubtipo && posibles.includes(sinSubtipo) ? sinSubtipo : posibles[0];
}

/** Cuánto se acerca un tipo a otro. 'cumple' = sirve para lo mismo, pero se nota el cambio; 'lejos' = no lo reemplaza. */
export type Cercania = 'mismo' | 'muy-cercano' | 'cumple' | 'lejos';

/** Qué va con qué. Cada par está una sola vez y vale para los dos lados. */
export type Pares<T extends string> = Partial<Record<T, readonly T[]>>;

const sonPar = <T extends string>(pares: Pares<T>, uno: T, otro: T): boolean =>
  Boolean(pares[uno]?.includes(otro) || pares[otro]?.includes(uno));

/** La única tabla de cercanía entre tipos. El par que no está queda lejos. */
const CERCANIA: Record<'muy-cercano' | 'cumple', Pares<TipoDePrenda>> = {
  'muy-cercano': {
    buzo: ['campera', 'sweater'],
    sweater: ['cardigan'],
    remera: ['chomba', 'musculosa'],
    musculosa: ['top'],
    cargo: ['pantalon'],
    zapatos: ['mocasines'],
  },
  cumple: {
    campera: ['tapado', 'saco', 'chaleco', 'cardigan', 'sweater'],
    saco: ['tapado', 'cardigan'],
    chaleco: ['sweater', 'cardigan'],
    cardigan: ['buzo', 'camisa'],
    camisa: ['chomba', 'remera'],
    remera: ['camiseta', 'top'],
    camiseta: ['chomba', 'musculosa'],
    jean: ['pantalon', 'cargo', 'jogging'],
    jogging: ['pantalon', 'cargo', 'calza'],
    short: ['pollera'],
    zapatillas: ['zapatos', 'mocasines', 'botas', 'zuecos'],
    botas: ['zapatos', 'mocasines', 'tacos'],
    zuecos: ['sandalias', 'mocasines'],
    tacos: ['zapatos', 'sandalias'],
  },
};

/** null = no se sabe qué es alguna de las dos: no suma ni resta. */
export function cercaniaDeTipos(uno: TipoDePrenda | null, otro: TipoDePrenda | null): Cercania | null {
  if (uno === null || otro === null) return null;
  if (uno === otro) return 'mismo';
  if (sonPar(CERCANIA['muy-cercano'], uno, otro)) return 'muy-cercano';
  return sonPar(CERCANIA.cumple, uno, otro) ? 'cumple' : 'lejos';
}

/** 'cercano' = se parecen, aunque no sean la misma prenda. Sirve igual para los subtipos y para los materiales. */
export type Relacion = 'mismo' | 'cercano' | 'distinto';

/** null = falta el dato de alguna de las dos: no suma ni resta. */
export function relacionEntre<T extends string>(cercanos: Pares<T>, uno: T | undefined, otro: T | undefined): Relacion | null {
  if (!uno || !otro) return null;
  if (uno === otro) return 'mismo';
  return sonPar(cercanos, uno, otro) ? 'cercano' : 'distinto';
}

export const SUBTIPOS_CERCANOS: Pares<Subtipo> = {
  buzo: ['buzo_con_capucha'],
  campera_de_cuero: ['campera_bomber', 'campera_universitaria'],
  campera_bomber: ['campera_universitaria'],
  blazer: ['tapado'],
  chino: ['pantalon_de_vestir'],
  jogger: ['pantalon_deportivo'],
  borcego: ['bota'],
  zapato: ['mocasin'],
  // Un body metido en el pantalón se ve igual que un top.
  top_de_tiras: ['crop_top', 'body', 'musculosa'],
  strapless: ['corset'],
  pollera_corta: ['pollera_short'],
  pollera_midi: ['pollera_larga'],
};

const DEPORTIVOS: readonly Subtipo[] = ['camiseta_deportiva', 'campera_deportiva', 'jogger', 'pantalon_deportivo', 'top_deportivo', 'botin'];
/** Hay para entrenar y para la calle. */
const A_VECES_DEPORTIVOS: readonly Subtipo[] = ['zapatilla', 'rompeviento', 'calza', 'short', 'bermuda', 'buzo', 'buzo_con_capucha'];

/** Si ese subtipo es ropa deportiva. null = con el subtipo no alcanza para saberlo. */
export function esSubtipoDeportivo(subtipo: Subtipo): boolean | null {
  if (DEPORTIVOS.includes(subtipo)) return true;
  return A_VECES_DEPORTIVOS.includes(subtipo) ? null : false;
}
