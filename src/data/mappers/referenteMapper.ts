import { initials } from '../../core/utils/initials';
import { isFormalidad } from '../../domain/entities/Formality';
import { GARMENT_CATEGORIES, GARMENT_CUTS } from '../../domain/entities/Garment';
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
import { hexToHsl, isNeutral } from '../../domain/services/colorHarmony';
import { HEX_COLOR } from '../../domain/services/garmentRules';
import type { FilaReferente } from '../../server/referentes/contract';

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
  const category = enLista(categoria, GARMENT_CATEGORIES);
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
 * Una fila de referentes_catalogo como referente, igual que los cargados a mano. Lo que no está en las listas del
 * dominio se descarta y ese dato queda neutro; sin nombre, estilo, colores o prendas la fila no sirve y devuelve null.
 */
export function fromFilaReferente(raw: unknown): Referente | null {
  const row = campos<FilaReferente>(raw);
  const nombre = texto(row.nombre);
  const estilo = enLista(row.estilo, ESTILOS_REFERENTE);
  const paleta = elementos(row.paleta).filter(esColor);
  const prendasClave = elementos(row.prendas).flatMap(toPrenda);
  if (!esIdDeWikidata(row.wikidata_id) || nombre === '' || !estilo || paleta.length === 0 || prendasClave.length === 0) return null;

  const etiquetas = elementos(row.estilos).map(texto).filter((etiqueta) => etiqueta !== '');
  // El color que lo distingue; con una paleta toda neutra, el primero.
  const colorAvatar = paleta.find((hex) => !isNeutral(hexToHsl(hex))) ?? paleta[0];
  const gender = enLista(row.genero, GENEROS_REFERENTE);
  const graphics = enLista(row.tolerancia_estampas, TOLERANCIAS_GRAFICAS);
  const foto = toFoto(row);
  return {
    id: row.wikidata_id,
    nombre,
    iniciales: initials(nombre),
    colorAvatar,
    colorTarjeta: paleta.find((hex) => hex !== colorAvatar) ?? colorAvatar,
    estilo,
    etiquetas: etiquetas.length > 0 ? etiquetas : [estilo],
    resumen: texto(row.descripcion),
    claves: elementos(row.claves).flatMap(toClave),
    paleta,
    prendasClave,
    destacado: false, // los destacados son los cargados a mano
    generadaConIA: true,
    ...(gender ? { gender } : {}),
    ...(isFormalidad(row.formalidad) ? { formality: row.formalidad } : {}),
    ...(isFormalidad(row.formalidad_min) && isFormalidad(row.formalidad_max)
      ? { formalityRange: [row.formalidad_min, row.formalidad_max] as const }
      : {}),
    ...(graphics ? { graphics } : {}),
    ...(foto ? { foto } : {}),
  };
}

/**
 * Los looks de una ficha (la columna `looks_web` o lo que contesta la función), en el mismo orden. El que no trae todo se
 * descarta, y el repetido también: la dirección de la foto es la que la identifica.
 */
export function fromLooks(raw: unknown): LookReferente[] {
  const vistas = new Set<string>();
  return elementos(raw).flatMap((item) => {
    const look = campos<LookReferente>(item);
    const [url, miniatura, paginaUrl, sitio] = [direccion(look.url), direccion(look.miniatura), direccion(look.paginaUrl), texto(look.sitio)];
    if (url === null || miniatura === null || paginaUrl === null || sitio === '') return [];
    if (url.length > MAX_LARGO_URL_LOOK || vistas.has(url)) return [];
    vistas.add(url);
    return [{ url, miniatura, paginaUrl, sitio }];
  });
}

/** Un resultado del buscador, o null si vino sin id o sin nombre. */
export function fromResultadoReferente(raw: unknown): ResultadoReferente | null {
  const { id, nombre, ocupacion, fotoUrl } = campos<ResultadoReferente>(raw);
  if (!esIdDeWikidata(id) || texto(nombre) === '') return null;
  return { id, nombre: texto(nombre), ocupacion: texto(ocupacion), fotoUrl: direccion(fotoUrl) };
}
