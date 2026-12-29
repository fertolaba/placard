/**
 * Quién puede aparecer en el buscador: personas públicas, mayores de edad y con artículo en Wikipedia. Todo sale de
 * Wikidata y ante la duda no aparece: sin fecha de nacimiento, con una fecha vaga o si murió de chico, queda afuera.
 * Son funciones puras: la red está en wikimedia.ts.
 */
import type { GeneroReferente } from '../../domain/entities/Referente';
import { EDAD_MINIMA } from './contract';

/** Una afirmación de Wikidata ("nació el…", "es cantante"). El rango dice cuál es la vigente cuando hay varias. */
interface AfirmacionWikidata {
  rank?: string; // 'preferred', 'normal' o 'deprecated'
  mainsnak?: { datavalue?: { value?: unknown } }; // sin datavalue = "desconocido" o "ninguno"
  qualifiers?: Record<string, { snaktype?: string }[]>; // por propiedad: P582 es la fecha en que dejó de valer
}

/** La parte de una entidad de Wikidata que se le pide a la API (wbgetentities). */
export interface EntidadWikidata {
  id?: string;
  labels?: Record<string, { value?: string; language?: string }>;
  aliases?: Record<string, { value?: string }[]>;
  descriptions?: Record<string, { value?: string }>;
  sitelinks?: Record<string, { title?: string }>;
  claims?: Record<string, AfirmacionWikidata[]>;
}

/** El nombre de una ocupación; vacío si Wikidata no lo tiene en ese idioma. */
export interface NombresDeOcupacion {
  es: string;
  en: string;
}

export interface PersonaRevisada {
  id: string;
  nombre: string;
  alias: string[]; // sus otros nombres, sin repetir `nombre`
  instagram: string | null; // su cuenta oficial, sin "@"
  ocupacion: string; // "actriz y cantante"
  genero: GeneroReferente;
  descripcion: string; // la línea que la describe en Wikidata
  archivoFoto: string | null; // el nombre del archivo en Commons
  articulo: { wiki: 'es' | 'en'; titulo: string };
}

const SER_HUMANO = 'Q5';
const GENERO_POR_ID: Record<string, GeneroReferente> = {
  Q6581097: 'male',
  Q2449503: 'male', // hombre trans
  Q6581072: 'female',
  Q1052281: 'female', // mujer trans
};

const vigentes = (entidad: EntidadWikidata, propiedad: string) =>
  (entidad.claims?.[propiedad] ?? []).filter((afirmacion) => afirmacion.rank !== 'deprecated');

/** Las preferidas primero y después las demás, sin las que Wikidata da por equivocadas. */
function valoresDe(entidad: EntidadWikidata, propiedad: string): unknown[] {
  const todas = vigentes(entidad, propiedad);
  const esPreferida = (afirmacion: AfirmacionWikidata) => afirmacion.rank === 'preferred';
  return [...todas.filter(esPreferida), ...todas.filter((una) => !esPreferida(una))].map((una) => una.mainsnak?.datavalue?.value);
}

/** Solo las preferidas, si hay; si no, todas las vigentes. */
function mejoresValoresDe(entidad: EntidadWikidata, propiedad: string): unknown[] {
  const preferidas = vigentes(entidad, propiedad).filter((afirmacion) => afirmacion.rank === 'preferred');
  return preferidas.length > 0 ? preferidas.map((una) => una.mainsnak?.datavalue?.value) : valoresDe(entidad, propiedad);
}

const idsDe = (valores: unknown[]): string[] =>
  valores.flatMap((valor) => {
    const id = (valor as { id?: unknown } | null | undefined)?.id;
    return typeof id === 'string' ? [id] : [];
  });

/** Los ids de sus ocupaciones, las principales primero. */
export const idsDeOcupacion = (entidad: EntidadWikidata): string[] => idsDe(valoresDe(entidad, 'P106'));

// Edad ---------------------------------------------------------------------------------------------------------------

type Dia = readonly [anio: number, mes: number, dia: number];

const PRECISION_ANIO = 9;
const PRECISION_MES = 10;

/**
 * Una fecha de Wikidata. Si solo se sabe el año o el mes, se toma el primer o el último día de ese período ('31' sirve
 * para cualquier mes: solo se compara). null = no hay fecha o es más vaga que un año ("década de 1990").
 */
function diaDe(valor: unknown, extremo: 'primero' | 'ultimo'): Dia | null {
  const { time, precision } = (valor ?? {}) as { time?: unknown; precision?: unknown };
  if (typeof time !== 'string' || typeof precision !== 'number' || precision < PRECISION_ANIO) return null;
  const partes = /^([+-]\d+)-(\d{2})-(\d{2})T/.exec(time);
  if (!partes) return null;
  const [anio, mes, dia] = partes.slice(1).map(Number);
  if (precision === PRECISION_ANIO) return extremo === 'ultimo' ? [anio, 12, 31] : [anio, 1, 1];
  if (mes < 1 || mes > 12) return null;
  if (precision === PRECISION_MES) return [anio, mes, extremo === 'ultimo' ? 31 : 1];
  return dia < 1 || dia > 31 ? null : [anio, mes, dia];
}

const compararDias = (a: Dia, b: Dia) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

const HORAS_ARGENTINA = -3; // sin horario de verano

/** El día de hoy en Argentina, esté donde esté el servidor. */
function diaEnArgentina(ahora: Date): Dia {
  const local = new Date(ahora.getTime() + HORAS_ARGENTINA * 60 * 60 * 1000);
  return [local.getUTCFullYear(), local.getUTCMonth() + 1, local.getUTCDate()];
}

function aniosCumplidos(nacimiento: Dia, hasta: Dia): number {
  const faltaElCumple = hasta[1] < nacimiento[1] || (hasta[1] === nacimiento[1] && hasta[2] < nacimiento[2]);
  return hasta[0] - nacimiento[0] - (faltaElCumple ? 1 : 0);
}

/** La fecha que lo hace más joven: el nacimiento más tardío o la muerte más temprana. null = no hay ninguna que sirva. */
function fechaMasJoven(entidad: EntidadWikidata, propiedad: 'P569' | 'P570'): Dia | null {
  const nacimiento = propiedad === 'P569';
  const dias = mejoresValoresDe(entidad, propiedad)
    .map((valor) => diaDe(valor, nacimiento ? 'ultimo' : 'primero'))
    .filter((dia): dia is Dia => dia !== null)
    .sort(compararDias);
  return (nacimiento ? dias[dias.length - 1] : dias[0]) ?? null;
}

/**
 * Si es mayor de edad seguro. Quien murió tiene que haber sido mayor de edad al morir: la edad que tendría hoy no cuenta.
 */
export function esMayorDeEdad(entidad: EntidadWikidata, ahora: Date): boolean {
  const nacimiento = fechaMasJoven(entidad, 'P569');
  if (!nacimiento) return false;
  if (vigentes(entidad, 'P570').length === 0) return aniosCumplidos(nacimiento, diaEnArgentina(ahora)) >= EDAD_MINIMA;
  const muerte = fechaMasJoven(entidad, 'P570'); // null = murió, pero no se sabe cuándo: no se puede confirmar
  return muerte !== null && aniosCumplidos(nacimiento, muerte) >= EDAD_MINIMA;
}

// Ocupación ----------------------------------------------------------------------------------------------------------

/**
 * Las ocupaciones que hacen pública a una persona, por su nombre en Wikidata (sin tildes y en minúscula). Se buscan por
 * nombre y no por id porque hay cientos ("jugador de hockey sobre hielo", "baloncestista"…). Van palabras completas:
 * "modelo" no tiene que traer a un modelador, ni "productor" a un productor agropecuario.
 */
const OCUPACION_PUBLICA_EN = new RegExp(
  String.raw`\b(?:${[
    // música
    'singer|vocalist|rapper|musician|songwriter|lyricist|composer|beatmaker|disc jockey|dj|idol|bandleader|drummer|trumpeter',
    '(?:guitar|bass|pian|violin|cell|percussion|saxophon|keyboard|organ|flaut|flut|harp|accordion|instrumental)ist',
    '(?:record|music|hip hop) producer|music arranger|(?:recording|performing) artist',
    // pantalla y escenario
    'actor|actress|seiyu|comedian|humou?rist|dancer|ballerina|choreographer|entertainer|showgirl|vedette|magician|drag (?:queen|king|artist)',
    '(?:film|television|theat(?:re|er)|stage|music video) director|(?:documentary )?film-?maker',
    'presenter|announcer|(?:television|tv|radio|media) (?:host|personality)|(?:talk|game) show host|reality television (?:participant|star)',
    // moda
    'model|supermodel|fashion|costume designer|stylist|beauty pageant contestant',
    // internet
    'influencer|internet (?:celebrity|personality)|youtuber|streamer|tiktoker|instagrammer|vlogger|podcaster|content creator',
    // deporte
    'player|gamer|footballer|cricketer|golfer|athlete|athletics competitor|olympic competitor|sports(?:person|man|woman)',
    'swimmer|boxer|kickboxer|wrestler|martial artist|judoka|karateka|fencer|gymnast|weightlifter|powerlifter|bodybuilder|archer',
    'sprinter|hurdler|(?:distance|marathon|mountain|trail) runner|(?:long|high|triple|ski) jumper|pole vaulter|shot putter|(?:javelin|discus|hammer) thrower',
    'decathlete|heptathlete|pentathlete|triathlete|biathlete|cyclist|rower|canoeist|climber|surfer|skater|skateboarder|skier|snowboarder|equestrian',
    '(?:racing|race|rally|formula one)(?: automobile| car)? driver|(?:motorcycle|motocross) (?:racer|rider)|bmx rider',
    '(?:football|basketball|volleyball|handball|hockey|rugby|tennis|head) (?:coach|manager)',
  ].join('|')})\b`,
);

/** Lo mismo en español, para las ocupaciones que Wikidata solo tiene en este idioma y las que en inglés son ambiguas. */
const OCUPACION_PUBLICA_ES = new RegExp(
  String.raw`\b(?:${[
    'cantante|cantautora?|raper[oa]|musico|compositora?|letrista|disc-?jockey|dj|directora? de orquesta|guitarrista|bajista|baterista|pianista|violinista',
    'productora? (?:discografic[oa]|musical)|artista (?:discografic[oa]|escenic[oa])',
    'actor|actriz|comediante|humorista|bailarina?|bailaora?|coreograf[oa]|cineasta|vedette|ilusionista',
    'directora? de (?:cine|teatro|television|escena|documentales|videos musicales)',
    'presentadora?|locutora?|conductora? de (?:television|radio)|personalidad (?:televisiva|de (?:la )?(?:television|radio|internet))',
    'modelo|fotomodelo|supermodelo|disenadora? de (?:moda|vestuario)|estilista',
    'influencer|youtuber|streamer|tiktoker|podcaster|celebridad de internet|creadora? de contenidos?',
    'deportista|atleta|futbolista|baloncestista|voleibolista|tenista|golfista|nadadora?|boxeadora?|ciclista|gimnasta|surfista|esquiadora?|patinadora?|remer[oa]|yudoca|karateca',
    'jugadora? de|luchadora? profesional|piloto de (?:automovilismo|rally|carreras|motociclismo|formula 1)|entrenadora? de (?:futbol|baloncesto)',
  ].join('|')})\b`,
);

/** Las que contienen una palabra de las de arriba pero son otra cosa, o no son para esta app. */
const OCUPACION_DESCARTADA = /\b(?:porn|erotic|model (?:maker|builder|engineer)|escort|freedom|libertad)/;

const sinTildes = (texto: string) =>
  texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function esOcupacionPublica({ es, en }: NombresDeOcupacion): boolean {
  const enEspanol = sinTildes(es);
  const enIngles = sinTildes(en);
  if (OCUPACION_DESCARTADA.test(enEspanol) || OCUPACION_DESCARTADA.test(enIngles)) return false;
  return OCUPACION_PUBLICA_EN.test(enIngles) || OCUPACION_PUBLICA_ES.test(enEspanol);
}

/** Terminan en "o" pero no cambian en femenino ("la modelo", "la piloto"; "la música" se confunde con otra cosa). */
const SIN_FEMENINO = ['modelo', 'fotomodelo', 'supermodelo', 'piloto', 'músico'];

/** "productor discográfico" → "productora discográfica". Wikidata nombra las ocupaciones en masculino. */
function enFemenino(ocupacion: string): string {
  const [primera, ...resto] = ocupacion.split(' ');
  if (primera === 'actor') return ['actriz', ...resto].join(' ');
  if (SIN_FEMENINO.includes(primera)) return ocupacion;
  const femenina = primera.replace(/or$/, 'ora').replace(/ín$/, 'ina').replace(/o$/, 'a');
  return [femenina, ...resto.map((palabra) => palabra.replace(/ico$/, 'ica'))].join(' ');
}

/** "actor de televisión" y "actor de cine" son lo mismo para el buscador; "compositor de canciones" se dice "compositor". */
const abreviar = (ocupacion: string) => ocupacion.replace(/^(actor|compositor) de .+$/, '$1');

/** Las 1 o 2 ocupaciones públicas principales, en español ("actriz y cantante"). null = no tiene ninguna. */
function describirOcupacion(nombres: NombresDeOcupacion[], genero: GeneroReferente): string | null {
  const elegidas: string[] = [];
  for (const nombre of nombres.filter(esOcupacionPublica)) {
    const texto = nombre.es === '' ? nombre.en : genero === 'female' ? enFemenino(abreviar(nombre.es)) : abreviar(nombre.es);
    const repetida = elegidas.some((otra) => otra.split(' ')[0] === texto.split(' ')[0]);
    if (!repetida) elegidas.push(texto);
    if (elegidas.length === 2) break;
  }
  if (elegidas.length === 0) return null;
  return elegidas.join(/^h?i/i.test(elegidas[1] ?? '') ? ' e ' : ' y ');
}

// La persona ---------------------------------------------------------------------------------------------------------

const MAX_NOMBRE = 120;
const MAX_ALIAS = 30;

/** Los otros nombres con los que puede aparecer en el título de una foto: los de Wikidata y el nombre en el otro idioma. */
function aliasDe({ labels, aliases }: EntidadWikidata, nombre: string): string[] {
  const todos = [labels?.es, labels?.en, ...(aliases?.es ?? []), ...(aliases?.en ?? [])];
  const alias = new Map<string, string>(); // sin tildes ni mayúsculas: "Beyonce" y "Beyoncé" son el mismo
  for (const valor of todos) {
    const texto = valor?.value?.trim().slice(0, MAX_NOMBRE) ?? '';
    if (texto !== '' && !alias.has(sinTildes(texto))) alias.set(sinTildes(texto), texto);
  }
  alias.delete(sinTildes(nombre));
  return [...alias.values()].slice(0, MAX_ALIAS);
}

const USUARIO_DE_INSTAGRAM = /^[\w.]{1,30}$/;

/** Su cuenta oficial (P2003): la preferida si hay varias, y ninguna que ya no use. */
function instagramDe(entidad: EntidadWikidata): string | null {
  const actuales = vigentes(entidad, 'P2003').filter(
    (una) => !una.qualifiers?.P582?.some(({ snaktype }) => snaktype !== 'novalue'), // "novalue" = sigue vigente
  );
  const usuarios = valoresDe({ claims: { P2003: actuales } }, 'P2003').map((valor) => String(valor ?? '').trim().replace(/^@/, ''));
  return usuarios.find((usuario) => USUARIO_DE_INSTAGRAM.test(usuario)) ?? null;
}

/** Lo que el buscador necesita de una entidad de Wikidata, o null si no es alguien que pueda aparecer. */
export function personaPublica(
  entidad: EntidadWikidata,
  ocupaciones: ReadonlyMap<string, NombresDeOcupacion>,
  ahora: Date,
): PersonaRevisada | null {
  if (!entidad.id || !puedeAparecer(entidad, ahora)) return null;

  const genero = GENERO_POR_ID[idsDe(mejoresValoresDe(entidad, 'P21'))[0]] ?? 'unisex';
  const ocupacion = describirOcupacion(
    idsDeOcupacion(entidad).flatMap((id) => ocupaciones.get(id) ?? []),
    genero,
  );
  if (ocupacion === null) return null;

  const tituloEs = entidad.sitelinks?.eswiki?.title;
  const tituloEn = entidad.sitelinks?.enwiki?.title;
  const articulo = tituloEs ? { wiki: 'es' as const, titulo: tituloEs } : tituloEn ? { wiki: 'en' as const, titulo: tituloEn } : null;
  const nombre = entidad.labels?.es?.value ?? entidad.labels?.en?.value ?? articulo?.titulo;
  if (!articulo || !nombre) return null;

  const archivo = mejoresValoresDe(entidad, 'P18').find((valor): valor is string => typeof valor === 'string' && valor !== '');
  return {
    id: entidad.id,
    nombre: nombre.slice(0, MAX_NOMBRE),
    alias: aliasDe(entidad, nombre),
    instagram: instagramDe(entidad),
    ocupacion,
    genero,
    descripcion: entidad.descriptions?.es?.value ?? entidad.descriptions?.en?.value ?? '',
    archivoFoto: archivo ?? null,
    articulo,
  };
}

/** Es una persona y es mayor de edad: lo que se puede saber antes de pedir los nombres de sus ocupaciones. */
export const puedeAparecer = (entidad: EntidadWikidata, ahora: Date): boolean =>
  idsDe(valoresDe(entidad, 'P31')).includes(SER_HUMANO) && esMayorDeEdad(entidad, ahora);
