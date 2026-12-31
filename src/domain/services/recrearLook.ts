import { CATEGORY_ZONE, type BodyZone, type Garment, type Material, type Subtipo } from '../entities/Garment';
import type { Elecciones, LookRecreado, OpcionDePrenda, Parecido, PrendaRecreada, ResultadoDelLook } from '../entities/LookRecreado';
import { SUBTIPOS_DE_TIPO, ZONA_DE_LUGAR, type PrendaDeFoto, type TipoDePrenda } from '../entities/PrendaDeFoto';
import { rateOutfit } from '../usecases/SuggestOutfits';
import { hemShoeFit, shoeType } from './bottomHem';
import { esMismoColor } from './calcularMatch';
import { hexToRgb, nearestGarmentColor, rgbToLab } from './colorDetection';
import { hexToHsl, isNeutral } from './colorHarmony';
import { colorNamed, type GarmentColor } from './garmentColors';
import { concordanciaDe, concordar } from './nombreDePrenda';
import { formalityFromName, garmentFormality } from './outfitCoherence';
import { evaluatePalette, hueFamily, isFashionNeutral } from './outfitPalette';
import { cortesDePrendaDeFoto } from './prendasDeFoto';
import {
  cercaniaDeTipos,
  esSubtipoDeportivo,
  relacionEntre,
  SUBTIPOS_CERCANOS,
  tipoDeGarment,
  type Cercania,
  type Pares,
  type Relacion,
} from './tipoDePrenda';

/** Arma el look de una foto con la ropa del placard. Todo en el celular y sin IA: la foto ya viene analizada. */

/** Una prenda del placard con lo que hay que deducirle una sola vez, aunque se la compare con muchas fotos. */
interface Ficha {
  garment: Garment;
  zona: BodyZone;
  tipo: TipoDePrenda | null;
  color: GarmentColor;
  lab: readonly [number, number, number];
  deportiva: boolean | null; // null = no se sabe
}

function fichaDe(garment: Garment): Ficha {
  const rgb = hexToRgb(garment.colorHex);
  const tipo = tipoDeGarment(garment);
  return {
    garment,
    zona: CATEGORY_ZONE[garment.category],
    tipo,
    // Una prenda vieja puede tener un color con otro nombre: vale el más parecido de la lista.
    color: colorNamed(garment.colorName) ?? nearestGarmentColor(...rgb),
    lab: rgbToLab(...rgb),
    deportiva: esDeportiva(garment, tipo),
  };
}

/** Lo mismo, de una prenda de la foto. */
interface FichaDeFoto extends Pick<Ficha, 'lab' | 'deportiva'> {
  prenda: PrendaDeFoto;
}

const fichaDeFoto = (prenda: PrendaDeFoto): FichaDeFoto => ({
  prenda,
  lab: rgbToLab(...hexToRgb(prenda.color.hex)),
  deportiva: esDeportivaEnLaFoto(prenda),
});

// ---------------------------------------------------------------------------------------------------------------------
// Deportiva o no

/** Lo dice el subtipo o, si no está, el tipo cuando todos sus subtipos coinciden: un jogging siempre es deportivo. undefined = depende de cuál sea. */
function esDeportivoPorSerlo(tipo: TipoDePrenda, subtipo: Subtipo | undefined): boolean | null | undefined {
  const [una, ...otras] = new Set((subtipo ? [subtipo] : SUBTIPOS_DE_TIPO[tipo]).map(esSubtipoDeportivo));
  return otras.length === 0 ? una : undefined;
}

/** Un jogger es deportivo aunque se haya cargado como casual; en lo demás manda su formalidad. */
function esDeportiva(garment: Garment, tipo: TipoDePrenda | null): boolean | null {
  const porSerlo = tipo ? esDeportivoPorSerlo(tipo, garment.subtipo) : null;
  if (garment.sporty || porSerlo) return true;
  const formalidad = garmentFormality(garment);
  return formalidad === null ? (porSerlo ?? null) : formalidad === 2;
}

/** De una foto no viene la formalidad: si con lo que es no alcanza, sale del nombre ("Campera deportiva"). */
function esDeportivaEnLaFoto({ tipo, subtipo, nombre }: PrendaDeFoto): boolean | null {
  const porSerlo = esDeportivoPorSerlo(tipo, subtipo);
  if (porSerlo !== undefined) return porSerlo;
  // "Zapatillas deportivas" se le dice a cualquiera.
  const formalidad = tipo === 'zapatillas' ? null : formalityFromName(nombre);
  return formalidad === null ? null : formalidad === 2;
}

// ---------------------------------------------------------------------------------------------------------------------
// Tela

const MATERIALES_CERCANOS: Pares<Material> = {
  algodon: ['frisa'],
  lana: ['punto', 'sastrero'],
  cuero: ['gamuza'],
  tecnico: ['satinado'],
};

// ---------------------------------------------------------------------------------------------------------------------
// Color

type RelacionDeColor = 'mismo' | 'familia' | 'distinto';

/** El grupo con el que se nombra un color. Un marrón no es un naranja, y un verde oliva no es un gris, aunque los números se parezcan. */
function grupoDeColor(hex: string): string {
  const hsl = hexToHsl(hex);
  const familia = hueFamily(hsl.h);
  return isNeutral(hsl) && familia !== 'verde' ? 'neutro' : familia;
}

const primeraPalabra = (color: GarmentColor) => color.name.split(' ')[0];

/** Para esMismoColor el crudo es casi un blanco y el beige ya tiene tono, pero en la ropa son vecinos. */
const sonCrudoYBeige = (uno: GarmentColor, otro: GarmentColor) => [uno.name, otro.name].sort().join() === 'Beige,Crudo';

/** Los dos colores salen de GARMENT_COLORS, así que el mismo color tiene el mismo nombre. */
function relacionDeColor(uno: GarmentColor, otro: GarmentColor): RelacionDeColor {
  if (uno.name === otro.name) return 'mismo';
  if (primeraPalabra(uno) === primeraPalabra(otro) || sonCrudoYBeige(uno, otro)) return 'familia'; // "Gris" y "Gris oscuro"
  return grupoDeColor(uno.hex) === grupoDeColor(otro.hex) && esMismoColor(uno.hex, otro.hex) ? 'familia' : 'distinto';
}

const esVivo = ({ hex }: GarmentColor) => !isFashionNeutral(hexToHsl(hex));

// ---------------------------------------------------------------------------------------------------------------------
// Corte: en un calzado, la altura y la suela

/** De la más pegada al cuerpo a la más suelta. Los cortes que no están se distinguen por otra cosa. */
const ANCHO_DE_CORTE: Record<string, number> = {
  ajustado: 0,
  skinny: 0,
  slim: 1,
  regular: 2,
  straight: 2,
  flared: 2.5,
  boxy: 3,
  oversize: 3,
  baggy: 3,
  'wide leg': 3,
};

/** Los dos cortes, o null si alguno no se sabe o si son de prendas que no se comparan (una pollera y un short). */
function cortesParaComparar(prenda: PrendaDeFoto, garment: Garment): [string, string] | null {
  const [original, propio] = prenda.lugar === 'calzado' ? [prenda.calzadoTipo, shoeType(garment)] : [prenda.corte, garment.corte];
  if (!original || !propio) return null;
  return prenda.lugar === 'calzado' || cortesDePrendaDeFoto(prenda.lugar, prenda.tipo).includes(propio) ? [original, propio] : null;
}

/** NaN si alguno se distingue por otra cosa. */
const distanciaDeAncho = ([original, propio]: [string, string]) => Math.abs(ANCHO_DE_CORTE[original] - ANCHO_DE_CORTE[propio]);

const esCorteVecino = (cortes: [string, string]) => cortes[0] === cortes[1] || distanciaDeAncho(cortes) <= 1;

// ---------------------------------------------------------------------------------------------------------------------
// La comparación de una prenda de la foto con una del placard

interface Comparacion {
  ficha: Ficha;
  parecido: Parecido;
  /** Queda tan lejos que no se propone sola. La persona la puede elegir igual. */
  lejos: boolean;
  puntos: number;
  desempate: number;
  tipo: Cercania | null;
  modelo: Relacion | null; // si es la misma prenda, según los dos subtipos
  material: Relacion | null;
  color: RelacionDeColor;
  cortes: [string, string] | null;
  otroUso: boolean; // una es deportiva y la otra no
}

/**
 * El orden es estricto: el paso más chico de un dato vale más que todo lo que pueden mover los que le siguen. Un buzo negro de otro
 * corte va antes que uno gris del mismo. Lo que no se vio vale 0: no suma ni resta.
 */
const PESO = { prenda: 1250, material: 125, color: 25, corte: 5, estampado: 1 } as const;
const VALOR_MATERIAL: Record<Relacion, number> = { mismo: 1, cercano: 0.5, distinto: -1 };
const VALOR_COLOR: Record<RelacionDeColor, number> = { mismo: 1, familia: 0.5, distinto: -1 };

/**
 * Qué tan cerca está una prenda de la otra. 1 = la misma; hasta 0 (no se sabe) puede ser "Parecida"; menos de 0, como mucho es un
 * reemplazo. Con los dos subtipos deciden ellos: el tipo queda para saber si, siendo otra prenda, al menos la reemplaza.
 */
function valorDePrenda(tipo: Cercania | null, subtipo: Relacion | null): number {
  if (tipo === null) return 0;
  if (tipo === 'lejos') return -1; // también un taco y un mocasín, aunque sean subtipos cercanos
  if (subtipo === 'distinto') return { mismo: -0.25, 'muy-cercano': -0.5, cumple: -0.75 }[tipo];
  if (subtipo === 'cercano') return 0.5;
  if (subtipo === 'mismo' && tipo === 'mismo') return 1;
  return { mismo: 0.75, 'muy-cercano': 0.25, cumple: -0.75 }[tipo];
}

function valorDeCorte(cortes: [string, string] | null): number {
  if (!cortes) return 0;
  if (cortes[0] === cortes[1]) return 1;
  if (distanciaDeAncho(cortes) === 0) return 0.5; // baggy y wide leg
  return esCorteVecino(cortes) ? -0.5 : -1;
}

function valorDeEstampado(original: PrendaDeFoto['estampado'], propio: Garment['estampado']): number {
  if (!original || !propio) return 0;
  if (original === propio) return 1;
  return original === 'grafico' || propio === 'grafico' ? -1 : 0; // entre liso y un logo chico no hay casi diferencia
}

/** La ropa de fútbol solo se parece a otra deportiva: un short de fútbol no es uno de vestir, aunque los dos sean negros. */
const esDeFutbolYLaFotoNo = ({ prenda, deportiva }: FichaDeFoto, { sporty }: Garment) =>
  sporty && !deportiva && formalityFromName(prenda.nombre) !== 2;

function comparar(foto: FichaDeFoto, ficha: Ficha): Comparacion {
  const { prenda } = foto;
  const { garment } = ficha;
  const tipo = cercaniaDeTipos(prenda.tipo, ficha.tipo);
  const subtipo = relacionEntre(SUBTIPOS_CERCANOS, prenda.subtipo, garment.subtipo);
  const valor = valorDePrenda(tipo, subtipo);
  const material = relacionEntre(MATERIALES_CERCANOS, prenda.material, garment.material);
  const color = relacionDeColor(prenda.color, ficha.color);
  const cortes = cortesParaComparar(prenda, garment);
  // Si cambian el tipo y también el color, ya no recuerda a la foto. Entre neutros se nota menos: unas zapatillas blancas por
  // unos zapatos negros van con lo mismo.
  const otroTipoYColor = tipo === 'cumple' && subtipo !== 'cercano' && color === 'distinto' && (esVivo(prenda.color) || esVivo(ficha.color));
  // No son para la calle: van solo si en la foto también son botines.
  const sonBotines = garment.category === 'calzado' && (garment.sporty || garment.subtipo === 'botin') && prenda.subtipo !== 'botin';
  // Lo deportivo de la foto es una deducción: no separa a dos bombers de la misma tela porque una se cargó como deportiva.
  const esLaMisma = valor === 1 && material === 'mismo';
  const unaEsDeportiva = !esLaMisma && foto.deportiva !== null && ficha.deportiva !== null && foto.deportiva !== ficha.deportiva;
  const otroUso = unaEsDeportiva || esDeFutbolYLaFotoNo(foto, garment);
  const otraClase = material === 'distinto' || otroUso;
  const cambiaAlgo = valor < 0 || otraClase || color === 'distinto' || sonBotines;
  const esIgual = esLaMisma && color === 'mismo' && (!cortes || esCorteVecino(cortes));
  return {
    ficha,
    tipo,
    modelo: subtipo && (valor === 1 ? 'mismo' : valor > 0 ? 'cercano' : 'distinto'),
    material,
    color,
    cortes,
    otroUso,
    parecido: cambiaAlgo ? 'reemplazo' : esIgual ? 'casi-igual' : 'parecida',
    lejos: tipo === 'lejos' || otroTipoYColor || (otraClase && color === 'distinto') || sonBotines,
    puntos:
      PESO.prenda * valor +
      PESO.material * (material ? VALOR_MATERIAL[material] : 0) +
      PESO.color * VALOR_COLOR[color] +
      PESO.corte * valorDeCorte(cortes) +
      PESO.estampado * valorDeEstampado(prenda.estampado, garment.estampado),
    // A igualdad, primero la que también tiene (o no) otros colores, como una camisa a rayas; después, el color más cercano.
    desempate:
      ((prenda.secundarios.length > 0) === (garment.secondaryColors.length > 0) ? 0 : 1000) +
      Math.hypot(...ficha.lab.map((canal, i) => canal - foto.lab[i])),
  };
}

const ORDEN_DE_PARECIDO: Record<Parecido, number> = { 'casi-igual': 0, parecida: 1, reemplazo: 2 };
const nivelDe = ({ parecido, lejos }: Comparacion) => (lejos ? 3 : ORDEN_DE_PARECIDO[parecido]);

/** De la más parecida a la menos. Si empatan en todo, la más nueva; el id evita que dependa del orden del placard. */
function masParecidaPrimero(a: Comparacion, b: Comparacion): number {
  return (
    nivelDe(a) - nivelDe(b) ||
    b.puntos - a.puntos ||
    a.desempate - b.desempate ||
    b.ficha.garment.createdAt.getTime() - a.ficha.garment.createdAt.getTime() ||
    (a.ficha.garment.id < b.ficha.garment.id ? -1 : 1)
  );
}

/** Toda la ropa que va en el mismo lugar del cuerpo. */
function compararConTodas(prenda: PrendaDeFoto, fichas: readonly Ficha[]): Comparacion[] {
  const foto = fichaDeFoto(prenda);
  return fichas
    .filter(({ zona }) => zona === ZONA_DE_LUGAR[prenda.lugar])
    .map((ficha) => comparar(foto, ficha))
    .sort(masParecidaPrimero);
}

// ---------------------------------------------------------------------------------------------------------------------
// El look entero

interface Candidata {
  garment: Garment;
  parecido: Parecido;
  comparacion: Comparacion;
  valor: number;
  /** La eligió la persona: se queda ahí, combine o no. */
  elegida: boolean;
}

const cuenta = (parecido: Parecido | null) => parecido === 'casi-igual' || parecido === 'parecida';

/**
 * Primero, tener más prendas parecidas; después, llenar más lugares, y con más "casi igual"; recién ahí, los puntos, que entre las
 * cinco mueven menos de 15.000. Así la primera candidata de cada lugar es siempre la que más vale.
 */
const VALE_TENERLA = 540_000;
const VALE_PONERLA = 90_000;
const VALE_CASI_IGUAL = 15_000;

function aCandidata(comparacion: Comparacion, elegida: boolean): Candidata {
  const { ficha, parecido, puntos } = comparacion;
  const valor = (cuenta(parecido) ? VALE_TENERLA : 0) + VALE_PONERLA + (parecido === 'casi-igual' ? VALE_CASI_IGUAL : 0) + puntos;
  return { garment: ficha.garment, parecido, comparacion, valor, elegida };
}

/**
 * Con cuántas prendas de cada tipo se prueba en cada lugar. Alcanza con cinco porque el look tiene hasta cinco lugares; van por
 * tipo para que diez botas que no van con ese jogger no tapen a las zapatillas que sí.
 */
const PRUEBAS_POR_TIPO = 5;

function candidatasDe(comparaciones: readonly Comparacion[]): Candidata[] {
  const probadas = new Map<string, number>();
  return comparaciones
    .filter((una) => {
      if (una.lejos) return false;
      const grupo = `${una.parecido} ${una.ficha.tipo}`;
      const van = probadas.get(grupo) ?? 0;
      probadas.set(grupo, van + 1);
      return van < PRUEBAS_POR_TIPO;
    })
    .map((una) => aCandidata(una, false));
}

/** Las elecciones que se pueden cumplir. Se ignora una prenda borrada, o que ya no es de ese lugar del cuerpo. */
function eleccionesValidas(prendas: readonly PrendaDeFoto[], fichas: readonly Ficha[], elecciones: Elecciones): Map<number, Ficha> {
  const validas = new Map<number, Ficha>();
  const usadas = new Set<string>();
  for (const [indice, id] of elecciones) {
    const prenda = prendas[indice];
    const ficha = fichas.find(({ garment }) => garment.id === id);
    if (!prenda || !ficha || ficha.zona !== ZONA_DE_LUGAR[prenda.lugar] || usadas.has(id)) continue;
    usadas.add(id);
    validas.set(indice, ficha);
  }
  return validas;
}

/** Con qué se puede llenar cada lugar de la foto. */
function candidatasPorLugar(prendas: readonly PrendaDeFoto[], fichas: readonly Ficha[], elecciones: Elecciones): Candidata[][] {
  const elegidas = eleccionesValidas(prendas, fichas, elecciones);
  const libres = fichas.filter((ficha) => ![...elegidas.values()].includes(ficha));
  return prendas.map((prenda, indice) => {
    const elegida = elegidas.get(indice);
    return elegida
      ? compararConTodas(prenda, [elegida]).map((una) => aCandidata(una, true))
      : candidatasDe(compararConTodas(prenda, libres));
  });
}

type Grupo = readonly (Candidata | null)[];
const garmentsDe = (grupo: Grupo) => grupo.flatMap((una) => (una ? [una.garment] : []));

/** Las reglas de siempre, que miran torso, piernas y pies. Si falta la prenda de arriba o la de abajo, van las que no la necesitan. */
function chocan([torso, piernas, pies]: Grupo): boolean {
  if (torso && piernas) return rateOutfit(torso.garment, piernas.garment, pies?.garment ?? null).conflict !== null;
  if (piernas && pies && hemShoeFit(piernas.garment, pies.garment) === 'conflicto') return true;
  return evaluatePalette(garmentsDe([torso, piernas, pies])).discard;
}

/**
 * Dice si los reemplazos que puso la app van con el resto. Las demás no se discuten: son fieles a la foto. Con dos prendas de
 * torso se prueban las dos, y además los colores de todas juntas: las reglas miran una por zona, y una campera roja sobre una
 * remera verde también choca. Recuerda cada grupo porque al buscar se repiten mucho.
 */
function crearCoherencia(): (puestas: readonly (Candidata | null)[]) => boolean {
  const recordar = (regla: (grupo: Grupo) => boolean) => {
    const vistos = new Map<string, boolean>();
    return (grupo: Grupo): boolean => {
      const clave = grupo.map((una) => una?.garment.id ?? '').join('|');
      const resultado = vistos.get(clave) ?? regla(grupo);
      vistos.set(clave, resultado);
      return resultado;
    };
  };
  const chocaElTrio = recordar(chocan);
  const chocanLosColores = recordar((grupo) => evaluatePalette(garmentsDe(grupo)).discard);

  const esReemplazo = (una: Candidata | null) => una !== null && una.parecido === 'reemplazo' && !una.elegida;
  // Tiene la culpa solo si sin ese reemplazo las otras no chocaban.
  const loArruinaUnReemplazo = (grupo: Grupo, chocaElGrupo: (grupo: Grupo) => boolean) =>
    grupo.some(esReemplazo) &&
    chocaElGrupo(grupo) &&
    grupo.some((una, i) => esReemplazo(una) && !chocaElGrupo(grupo.map((otra, j) => (i === j ? null : otra))));

  return (puestas) => {
    if (!puestas.some(esReemplazo)) return true;
    const vestidas = garmentsDe(puestas);
    const hayDosJuntas = new Set(vestidas.map(({ category }) => CATEGORY_ZONE[category])).size < vestidas.length;
    if (hayDosJuntas && loArruinaUnReemplazo(puestas, chocanLosColores)) return false;
    const deZona = (zona: BodyZone) => [null, ...puestas.filter((una) => una && CATEGORY_ZONE[una.garment.category] === zona)];
    const pies = deZona('pies');
    const piernas = deZona('piernas');
    return !deZona('torso').some((torso) => piernas.some((pierna) => pies.some((pie) => loArruinaUnReemplazo([torso, pierna, pie], chocaElTrio))));
  };
}

interface LookPosible {
  puestas: readonly (Candidata | null)[];
  valor: number;
  clave: string; // qué prendas usa, sin importar en qué lugar
}

/** Tope de prendas probadas: con un placard enorme lleno de conflictos, el mejor look hasta ahí ya es bueno. */
const MAX_PRUEBAS = 4000;

/**
 * Los mejores looks, del más parecido al menos. Prueba todas las combinaciones, así una prenda versátil no le saca el lugar a
 * otra, pero abandona las que ya no pueden superar a las que encontró. `minimo`: cuántos lugares tienen que quedar llenos.
 */
function buscarLooks(porLugar: readonly (readonly Candidata[])[], cuantos: number, minimo = 0): LookPosible[] {
  const combinan = crearCoherencia();
  const looks: LookPosible[] = [];
  // Lo máximo que se puede sumar desde cada lugar en adelante.
  const techo = porLugar.map((_, i) => porLugar.slice(i).reduce((suma, candidatas) => suma + (candidatas[0]?.valor ?? 0), 0));
  let pruebas = 0;

  const guardar = (puestas: readonly (Candidata | null)[], valor: number) => {
    const clave = puestas.flatMap((una) => una?.garment.id ?? []).sort().join('|');
    const repetido = looks.findIndex((look) => look.clave === clave);
    if (repetido >= 0 && looks[repetido].valor >= valor) return;
    if (repetido >= 0) looks.splice(repetido, 1);
    const lugar = looks.findIndex((look) => look.valor < valor);
    looks.splice(lugar < 0 ? looks.length : lugar, 0, { puestas, valor, clave });
    looks.length = Math.min(looks.length, cuantos);
  };

  const probar = (lugar: number, puestas: readonly (Candidata | null)[], valor: number) => {
    if (looks.length === cuantos && valor + (techo[lugar] ?? 0) <= looks[cuantos - 1].valor) return;
    if (puestas.filter(Boolean).length + porLugar.length - lugar < minimo) return;
    if (lugar === porLugar.length) return guardar(puestas, valor);
    for (const candidata of porLugar[lugar]) {
      if (++pruebas > MAX_PRUEBAS && looks.length > 0) return;
      if (puestas.some((una) => una?.garment.id === candidata.garment.id)) continue;
      const siguientes = [...puestas, candidata];
      if (combinan(siguientes)) probar(lugar + 1, siguientes, valor + candidata.valor);
    }
    if (!porLugar[lugar][0]?.elegida) probar(lugar + 1, [...puestas, null], valor);
  };
  probar(0, [], 0);
  return looks;
}

function resultadoDe(tengo: number, total: number): ResultadoDelLook {
  if (total === 0 || tengo * 2 < total) return 'lejos';
  if (tengo === total) return 'completo';
  return tengo * 3 >= total * 2 ? 'muy-cerca' : 'buen-camino';
}

function aLookRecreado(prendas: readonly PrendaDeFoto[], puestas: readonly (Candidata | null)[]): LookRecreado {
  const recreadas = prendas.map((original, i): PrendaRecreada => {
    const puesta = puestas[i];
    if (!puesta) return { original, garment: null, parecido: null, nota: null };
    return { original, garment: puesta.garment, parecido: puesta.parecido, nota: notaDe(original, puesta.comparacion) };
  });
  const tengo = recreadas.filter(({ parecido }) => cuenta(parecido)).length;
  return {
    prendas: recreadas,
    tengo,
    total: prendas.length,
    faltantes: recreadas.filter(({ parecido }) => !cuenta(parecido)).map(({ original }) => original),
    resultado: resultadoDe(tengo, prendas.length),
  };
}

const SIN_ELECCIONES: Elecciones = new Map();

/**
 * El look de la foto con la ropa del placard. Las elecciones de la persona se respetan siempre; los demás lugares se completan
 * con lo mejor que queda, sin repetir ninguna prenda.
 */
export function recrearLook(prendas: readonly PrendaDeFoto[], placard: readonly Garment[], elecciones: Elecciones = SIN_ELECCIONES): LookRecreado {
  const [mejor] = buscarLooks(candidatasPorLugar(prendas, placard.map(fichaDe), elecciones), 1);
  return aLookRecreado(prendas, mejor.puestas);
}

/** Pone una prenda en un lugar. Si estaba elegida para otro, ese otro queda libre. */
export function elegirPrenda(elecciones: Elecciones, indice: number, garmentId: string): Elecciones {
  return new Map([...elecciones].filter(([otro, id]) => otro !== indice && id !== garmentId)).set(indice, garmentId);
}

/** Fija todo lo que se ve, para que cambiar una prenda no mueva las demás. */
export function eleccionesDe(look: LookRecreado): Elecciones {
  return new Map(look.prendas.flatMap(({ garment }, indice) => (garment ? [[indice, garment.id] as const] : [])));
}

export const LIMITE_COMBINACIONES = 8;

/**
 * Para "Probar otra combinación": looks distintos, del más parecido al menos. El primero es el de recrearLook. Ninguno viste menos y,
 * si ese llega a la mitad de la foto, los demás también: probar otra no puede dejar a la persona lejos.
 */
export function combinaciones(prendas: readonly PrendaDeFoto[], placard: readonly Garment[], limite = LIMITE_COMBINACIONES): LookRecreado[] {
  const porLugar = candidatasPorLugar(prendas, placard.map(fichaDe), SIN_ELECCIONES);
  const [primera] = buscarLooks(porLugar, 1);
  const vestidos = primera.puestas.filter(Boolean).length;
  const otras = buscarLooks(porLugar, limite, vestidos).filter(({ clave }) => clave !== primera.clave);
  const [mejor, ...resto] = [primera, ...otras].slice(0, Math.max(1, limite)).map(({ puestas }) => aLookRecreado(prendas, puestas));
  return [mejor, ...resto.filter(({ resultado }) => resultado !== 'lejos' || mejor.resultado === 'lejos')];
}

/** La foto en la que más cerca se está, si es mejor que la actual y se tiene al menos la mitad. null = no hay ninguna. */
export function fotoMasCercana(fotos: ReadonlyMap<string, readonly PrendaDeFoto[]>, placard: readonly Garment[], actual: string): string | null {
  const fichas = placard.map(fichaDe);
  const cuentaDe = (prendas: readonly PrendaDeFoto[]) => {
    // Los reemplazos no cambian la cuenta, y sin ellos no hay coherencia que mirar: así es rápido con muchas fotos.
    const queCuentan = candidatasPorLugar(prendas, fichas, SIN_ELECCIONES).map((unas) => unas.filter(({ parecido }) => cuenta(parecido)));
    const [mejor] = buscarLooks(queCuentan, 1);
    return { tengo: mejor.puestas.filter(Boolean).length, total: prendas.length };
  };

  let clave: string | null = null;
  let record = cuentaDe(fotos.get(actual) ?? []);
  for (const [otra, prendas] of fotos) {
    if (otra === actual || prendas.length === 0) continue;
    const { tengo, total } = cuentaDe(prendas);
    // Multiplicado en cruz: 1 de 3 y 2 de 6 tienen que dar exactamente la misma proporción.
    const esMejor = tengo * record.total - record.tengo * total || tengo - record.tengo;
    if (resultadoDe(tengo, total) === 'lejos' || esMejor <= 0) continue;
    clave = otra;
    record = { tengo, total };
  }
  return clave;
}

// ---------------------------------------------------------------------------------------------------------------------
// La nota de cada prenda, y la hoja para cambiarla

/** Lo que se dice de un corte que no se distingue por el ancho. */
const ADJETIVO_DE_CORTE: Record<string, string> = {
  cropped: 'más corto',
  flared: 'acampanado',
  acampanada: 'acampanado',
  tableada: 'tableado',
  cruzada: 'cruzado',
  recta: 'recto',
  lápiz: 'más ajustado',
  alta: 'alto',
  botita: 'alto',
  gruesa: 'más grueso',
  baja: 'más bajo',
};

/** En qué cambia el corte. null = es el mismo, no se sabe o casi no se nota. */
function diferenciaDeCorte({ cortes, ficha }: Comparacion): string | null {
  if (!cortes || cortes[0] === cortes[1]) return null;
  const [original, propio] = cortes;
  if (ADJETIVO_DE_CORTE[propio]) return ADJETIVO_DE_CORTE[propio] === ADJETIVO_DE_CORTE[original] ? null : ADJETIVO_DE_CORTE[propio];
  if (original === 'cropped') return 'más largo';
  const diferencia = ANCHO_DE_CORTE[propio] - ANCHO_DE_CORTE[original];
  if (diferencia === 0) return null;
  if (ficha.zona === 'torso') return diferencia > 0 ? 'más suelto' : 'más ajustado';
  return diferencia > 0 ? 'más ancho' : 'más angosto';
}

/** Con menos diferencia de luz (de 0 a 1), decir "más claro" confunde. */
const LUZ_QUE_SE_NOTA = 0.1;

function diferenciaDeColor(prenda: PrendaDeFoto, { color, ficha }: Comparacion): string | null {
  if (color === 'mismo') return null;
  const luz = hexToHsl(ficha.color.hex).l - hexToHsl(prenda.color.hex).l;
  const porLuz = Math.abs(luz) < LUZ_QUE_SE_NOTA ? null : luz > 0 ? 'más claro' : 'más oscuro';
  if (color === 'familia') return porLuz ?? 'color parecido';

  const vivaLaFoto = [prenda.color, ...prenda.secundarios].some(esVivo);
  const vivaLaPropia = [ficha.color, ...ficha.garment.secondaryColors].some(esVivo);
  if (vivaLaFoto !== vivaLaPropia) return vivaLaPropia ? 'con más color' : 'más sobrio';
  const seComparan = !vivaLaPropia || grupoDeColor(prenda.color.hex) === grupoDeColor(ficha.color.hex);
  return (seComparan ? porLuz : null) ?? 'otro color';
}

function diferenciaDeEstampado(prenda: PrendaDeFoto, { estampado, category }: Garment): string | null {
  if (!estampado || !prenda.estampado || (estampado === 'grafico') === (prenda.estampado === 'grafico')) return null;
  if (category === 'calzado') return estampado === 'grafico' ? 'más llamativo' : 'más sobrio';
  return estampado === 'grafico' ? 'con estampa' : 'sin estampa';
}

const MAX_LARGO_NOTA = 30;
/** No describen a la prenda, así que no concuerdan con ella. */
const FRASES_FIJAS: readonly string[] = ['color parecido', 'otro color', 'con más color', 'con estampa', 'sin estampa'];
const TELA_DE_LA_ROPA: Record<Relacion, string> = { mismo: 'misma tela', cercano: 'tela parecida', distinto: 'otra tela' };
const TELA_DEL_CALZADO: Record<Relacion, string> = { mismo: 'mismo material', cercano: 'material parecido', distinto: 'otro material' };
const enMayuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);
/** Si no entran las dos partes, queda la que más importa. */
const corta = (lasDos: string, laQueImporta: string) => enMayuscula(lasDos.length <= MAX_LARGO_NOTA ? lasDos : laQueImporta);

/**
 * Lo que tiene igual y en qué cambia, en dos partes como mucho: "Mismo color, otra tela", "Mismo corte, más clara", "Altas y con más
 * color". Otra tela va antes que otro modelo: que es una campera deportiva y no una de cuero ya lo dice su nombre.
 */
function notaDe(prenda: PrendaDeFoto, comparacion: Comparacion): string {
  const { ficha, tipo, modelo, material, color, cortes, otroUso, parecido } = comparacion;
  const esCalzado = ficha.zona === 'pies';
  if (tipo === 'lejos') return esCalzado ? 'Otro tipo de calzado' : 'Otro tipo de prenda';

  const concordancia = concordanciaDe(ficha.garment.name, ficha.tipo);
  const decir = (frase: string | null) => (frase === null || FRASES_FIJAS.includes(frase) ? frase : concordar(frase, concordancia));
  const delColor = decir(diferenciaDeColor(prenda, comparacion));
  const delModelo = otroUso ? decir(ficha.deportiva ? 'deportivo' : 'menos deportivo') : modelo && modelo !== 'mismo' ? 'otro modelo' : null;
  const diferencias = [delModelo ?? decir(diferenciaDeCorte(comparacion)), delColor, decir(diferenciaDeEstampado(prenda, ficha.garment))];
  const [primera, segunda] = [...new Set(diferencias.filter((una) => una !== null))];
  if (parecido === 'casi-igual') return primera ? `Casi igual, ${primera}` : 'Casi igual';

  // Que sea otra prenda, o que solo una sea deportiva, pesa más que una tela igual o parecida.
  const importaLaTela = material === 'distinto' || !(otroUso || modelo === 'distinto');
  const tela = material && importaLaTela ? (esCalzado ? TELA_DEL_CALZADO : TELA_DE_LA_ROPA)[material] : null;
  const otraTela = material === 'distinto' || (material === 'cercano' && !delModelo) ? tela : null;
  const mismoCorte = !esCalzado && cortes !== null && cortes[0] === cortes[1]; // de un calzado no se dice "corte"
  if (delColor === null) {
    // Sin los subtipos no se sabe qué modelo es, pero unas zapatillas por unos zapatos son otra cosa: algo hay que decir.
    const cambia = otraTela ?? primera ?? (tipo === 'cumple' ? 'otro modelo' : null);
    if (cambia) return corta(`Mismo color, ${cambia}`, cambia);
    return tela ? `Mismo color y ${tela}` : mismoCorte ? 'Mismo color y corte' : 'Mismo color';
  }
  if (tela) {
    const queColor = color === 'distinto' ? 'otro color' : delColor;
    return corta(`${tela}, ${queColor}`, otraTela ?? queColor);
  }
  if (mismoCorte && !delModelo) return `Mismo corte, ${delColor}`;
  if (!segunda) return enMayuscula(delColor);
  const lasDos = `${primera}${delColor.includes('color') && !delColor.startsWith('con') ? ', ' : ' y '}${segunda}`;
  return corta(lasDos, delColor); // el color pesa más que el estampado
}

/** Toda la ropa que va en el lugar de esa prenda, de la más parecida a la menos. */
export function opcionesPara(prenda: PrendaDeFoto, placard: readonly Garment[]): OpcionDePrenda[] {
  return compararConTodas(prenda, placard.map(fichaDe)).map((una) => ({
    garment: una.ficha.garment,
    parecido: una.parecido,
    nota: notaDe(prenda, una),
  }));
}
