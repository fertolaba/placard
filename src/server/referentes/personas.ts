/**
 * Quién puede tener ficha: personas públicas, mayores de edad y con artículo en Wikipedia. Todo sale de Wikidata y ante la
 * duda no: sin fecha de nacimiento, con una fecha vaga o si murió de chico, queda afuera. A cuáles de esas muestra el
 * buscador lo decide rubros.ts. Son funciones puras: la red está en wikimedia.ts.
 */
import type { GeneroReferente } from '../../domain/entities/Referente';
import { EDAD_MINIMA } from './contract';
import { esOcupacionPublica, esRubro, rubroDeOcupacion, rubroParaBuscar, sinTildes, type NombresDeOcupacion, type Rubro } from './rubros';
import { diaEnArgentina, type Dia } from './tiempos';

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
  descriptions?: Record<string, { value?: string; language?: string }>;
  sitelinks?: Record<string, { title?: string }>;
  claims?: Record<string, AfirmacionWikidata[]>;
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
  enDosIdiomas: boolean; // tiene artículo en español y en inglés
  /** Cómo la muestra el buscador. null = puede tener ficha, pero no aparece al buscar (un futbolista). */
  busqueda: { rubro: Rubro; ocupacion: string } | null;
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

/** Las primeras 1 o 2, en español ("actriz y cantante"). null = no hay ninguna. */
function describirOcupacion(nombres: NombresDeOcupacion[], genero: GeneroReferente): string | null {
  const elegidas: string[] = [];
  for (const nombre of nombres) {
    const texto = nombre.es === '' ? nombre.en : genero === 'female' ? enFemenino(abreviar(nombre.es)) : abreviar(nombre.es);
    const repetida = elegidas.some((otra) => otra.split(' ')[0] === texto.split(' ')[0]);
    if (!repetida) elegidas.push(texto);
    if (elegidas.length === 2) break;
  }
  if (elegidas.length === 0) return null;
  return elegidas.join(/^h?i/i.test(elegidas[1] ?? '') ? ' e ' : ' y ');
}

/** Al buscar se nombran solo las de los tres rubros, primero la que decidió: "actor y productor discográfico", no "luchador". */
function comoSeMuestra({ descriptions }: EntidadWikidata, nombres: NombresDeOcupacion[], genero: GeneroReferente): PersonaRevisada['busqueda'] {
  const rubro = rubroParaBuscar(nombres, descriptions?.es?.value ?? '', descriptions?.en?.value ?? '');
  if (rubro === null) return null;
  const suyas = nombres.filter((una) => esRubro(rubroDeOcupacion(una)));
  const esPrincipal = (una: NombresDeOcupacion) => rubroDeOcupacion(una) === rubro;
  return { rubro, ocupacion: describirOcupacion([...suyas.filter(esPrincipal), ...suyas.filter((una) => !esPrincipal(una))], genero) ?? '' };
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

/** Lo que hace falta de una entidad de Wikidata, o null si no es alguien que pueda tener ficha. */
export function personaPublica(
  entidad: EntidadWikidata,
  ocupaciones: ReadonlyMap<string, NombresDeOcupacion>,
  ahora: Date,
): PersonaRevisada | null {
  if (!entidad.id || !puedeAparecer(entidad, ahora)) return null;

  const genero = GENERO_POR_ID[idsDe(mejoresValoresDe(entidad, 'P21'))[0]] ?? 'unisex';
  const nombres = idsDeOcupacion(entidad).flatMap((id) => ocupaciones.get(id) ?? []);
  const ocupacion = describirOcupacion(nombres.filter(esOcupacionPublica), genero);
  if (ocupacion === null) return null;

  const tituloEs = entidad.sitelinks?.eswiki?.title;
  const tituloEn = entidad.sitelinks?.enwiki?.title;
  const articulo = tituloEs ? { wiki: 'es' as const, titulo: tituloEs } : tituloEn ? { wiki: 'en' as const, titulo: tituloEn } : null;
  const nombre = entidad.labels?.es?.value ?? entidad.labels?.en?.value ?? articulo?.titulo;
  if (!articulo || !nombre) return null;

  return {
    id: entidad.id,
    nombre: nombre.slice(0, MAX_NOMBRE),
    alias: aliasDe(entidad, nombre),
    instagram: instagramDe(entidad),
    ocupacion,
    genero,
    descripcion: entidad.descriptions?.es?.value ?? entidad.descriptions?.en?.value ?? '',
    archivoFoto: archivoDeFoto(entidad),
    articulo,
    enDosIdiomas: Boolean(tituloEs && tituloEn),
    busqueda: comoSeMuestra(entidad, nombres, genero),
  };
}

/** El nombre de su foto en Commons. */
export const archivoDeFoto = (entidad: EntidadWikidata): string | null =>
  mejoresValoresDe(entidad, 'P18').find((valor): valor is string => typeof valor === 'string' && valor !== '') ?? null;

/** Es una persona y es mayor de edad: lo que se puede saber antes de pedir los nombres de sus ocupaciones. */
export const puedeAparecer = (entidad: EntidadWikidata, ahora: Date): boolean =>
  idsDe(valoresDe(entidad, 'P31')).includes(SER_HUMANO) && esMayorDeEdad(entidad, ahora);
