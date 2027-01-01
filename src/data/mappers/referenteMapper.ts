import { initials } from '../../core/utils/initials';
import { isFormalidad } from '../../domain/entities/Formality';
import { CATEGORIAS_DE_ROPA, GARMENT_CUTS } from '../../domain/entities/Garment';
import {
  esIdDeWikidata,
  ESTILOS_REFERENTE,
  GENEROS_REFERENTE,
  MAX_LARGO_URL_LOOK,
  TOLERANCIAS_GRAFICAS,
  type ClaveDeEstilo,
  type FotoReferente,
  type LookReferente,
  type PrendaClave,
  type Referente,
  type ResultadoReferente,
} from '../../domain/entities/Referente';
import type { EstiloDeReferente, FotoCandidata, VersionReferente } from '../../domain/entities/VersionReferente';
import { hexToHsl, isNeutral } from '../../domain/services/colorHarmony';
import { HEX_COLOR } from '../../domain/services/garmentRules';
import type { EstiloDeFila, FilaReferente, FilaVersion } from '../../server/referentes/contract';

/** Una fila tal como llega: las columnas del contrato, pero sin confiar en que cada valor sea lo que tiene que ser. */
type Cruda<T> = Partial<Record<keyof T, unknown>>;

const campos = <T>(value: unknown): Cruda<T> => (typeof value === 'object' && value !== null ? value : {});
const texto = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const elementos = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const enLista = <T extends string>(value: unknown, lista: readonly T[]): T | undefined => lista.find((item) => item === value);
const esColor = (value: unknown): value is string => typeof value === 'string' && HEX_COLOR.test(value);
const direccion = (value: unknown): string | null => (typeof value === 'string' && value.startsWith('https://') ? value : null);

function toPrenda(raw: unknown): PrendaClave[] {
  const { nombre, categoria, colorHex, corte } = campos<PrendaClave>(raw);
  const category = enLista(categoria, CATEGORIAS_DE_ROPA);
  if (texto(nombre) === '' || !category || !esColor(colorHex)) return [];
  const cut = enLista(corte, GARMENT_CUTS[category]);
  return [{ nombre: texto(nombre), categoria: category, colorHex, ...(cut ? { corte: cut } : {}) }];
}

function toClave(raw: unknown): ClaveDeEstilo[] {
  const { titulo, descripcion } = campos<ClaveDeEstilo>(raw);
  return texto(titulo) === '' ? [] : [{ titulo: texto(titulo), descripcion: texto(descripcion) }];
}

/** La foto solo se muestra con su licencia. */
function toFoto(row: Cruda<FilaReferente>): FotoReferente | null {
  const url = direccion(row.foto_url);
  const licencia = texto(row.foto_licencia);
  if (url === null || licencia === '') return null;
  return {
    url,
    autor: texto(row.foto_autor) || null,
    licencia,
    licenciaUrl: direccion(row.foto_licencia_url),
    paginaUrl: direccion(row.foto_pagina_url),
  };
}

/**
 * Las columnas que comparten el catálogo y las versiones personales. Lo que no está en las listas del dominio se descarta
 * y ese dato queda neutro; sin estilo, colores o prendas no sirve y devuelve null.
 */
function toEstilo(row: Cruda<EstiloDeFila>): EstiloDeReferente | null {
  const estilo = enLista(row.estilo, ESTILOS_REFERENTE);
  const paleta = elementos(row.paleta).filter(esColor);
  const prendasClave = elementos(row.prendas).flatMap(toPrenda);
  if (!estilo || paleta.length === 0 || prendasClave.length === 0) return null;
  const etiquetas = elementos(row.estilos).map(texto).filter((etiqueta) => etiqueta !== '');
  const graphics = enLista(row.tolerancia_estampas, TOLERANCIAS_GRAFICAS);
  return {
    estilo,
    etiquetas: etiquetas.length > 0 ? etiquetas : [estilo],
    resumen: texto(row.descripcion),
    claves: elementos(row.claves).flatMap(toClave),
    paleta,
    prendasClave,
    ...(isFormalidad(row.formalidad) ? { formality: row.formalidad } : {}),
    ...(isFormalidad(row.formalidad_min) && isFormalidad(row.formalidad_max)
      ? { formalityRange: [row.formalidad_min, row.formalidad_max] as const }
      : {}),
    ...(graphics ? { graphics } : {}),
  };
}

/** Una fila de referentes_catalogo como referente, igual que los cargados a mano. null = la fila no sirve. */
export function fromFilaReferente(raw: unknown): Referente | null {
  const row = campos<FilaReferente>(raw);
  const nombre = texto(row.nombre);
  const estilo = toEstilo(row);
  if (!esIdDeWikidata(row.wikidata_id) || nombre === '' || !estilo) return null;

  const { paleta } = estilo;
  // El color que lo distingue; con una paleta toda neutra, el primero.
  const colorAvatar = paleta.find((hex) => !isNeutral(hexToHsl(hex))) ?? paleta[0];
  const gender = enLista(row.genero, GENEROS_REFERENTE);
  const foto = toFoto(row);
  return {
    id: row.wikidata_id,
    nombre,
    iniciales: initials(nombre),
    colorAvatar,
    colorTarjeta: paleta.find((hex) => hex !== colorAvatar) ?? colorAvatar,
    ...estilo,
    destacado: false, // los destacados son los cargados a mano
    generadaConIA: true,
    ...(gender ? { gender } : {}),
    ...(foto ? { foto } : {}),
  };
}

function toLook(raw: unknown): LookReferente | null {
  const look = campos<LookReferente>(raw);
  const [url, miniatura, paginaUrl, sitio] = [direccion(look.url), direccion(look.miniatura), direccion(look.paginaUrl), texto(look.sitio)];
  if (url === null || url.length > MAX_LARGO_URL_LOOK || miniatura === null || paginaUrl === null || sitio === '') return null;
  return { url, miniatura, paginaUrl, sitio };
}

/** La dirección de la foto es la que la identifica. */
function sinRepetir<T extends LookReferente>(looks: T[]): T[] {
  const vistas = new Set<string>();
  return looks.filter(({ url }) => !vistas.has(url) && vistas.add(url));
}

/**
 * Los looks de una ficha (la columna `looks_web` o lo que contesta la función), en el mismo orden. El que no trae todo se
 * descarta, y el repetido también.
 */
export const fromLooks = (raw: unknown): LookReferente[] => sinRepetir(elementos(raw).flatMap((item) => toLook(item) ?? []));

/** Las fotos para elegir, en el orden en que las manda la función. Sin id no sirve: es lo único que se manda al elegirla. */
export function fromCandidatas(raw: unknown): FotoCandidata[] {
  return sinRepetir(
    elementos(raw).flatMap((item) => {
      const id = texto(campos<FotoCandidata>(item).id);
      const look = toLook(item);
      return id !== '' && look ? [{ id, ...look }] : [];
    }),
  );
}

/** Una fila de user_referente_versiones, o lo que contesta la función al armarla. null = no sirve: vale la del catálogo. */
export function fromFilaVersion(raw: unknown): VersionReferente | null {
  const row = campos<FilaVersion>(raw);
  const looks = fromLooks(row.looks);
  const estilo = toEstilo(row);
  if (!esIdDeWikidata(row.wikidata_id) || looks.length === 0 || !estilo) return null;
  return { referenteId: row.wikidata_id, looks, estilo };
}

/** Un resultado del buscador, o null si vino sin id o sin nombre. */
export function fromResultadoReferente(raw: unknown): ResultadoReferente | null {
  const { id, nombre, ocupacion, fotoUrl } = campos<ResultadoReferente>(raw);
  if (!esIdDeWikidata(id) || texto(nombre) === '') return null;
  return { id, nombre: texto(nombre), ocupacion: texto(ocupacion), fotoUrl: direccion(fotoUrl) };
}
