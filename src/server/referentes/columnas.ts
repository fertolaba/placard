import type { FichaEstilo } from '../../domain/entities/FichaEstilo';
import type { EstiloDeFila, FilaReferente, FilaVersion } from './contract';

// Todas las columnas de cada tabla: si el contrato suma una, TypeScript obliga a agregarla acá.
const DE_ESTILO: Record<keyof EstiloDeFila, true> = {
  descripcion: true,
  estilo: true,
  estilos: true,
  paleta: true,
  cortes: true,
  prendas: true,
  claves: true,
  formalidad: true,
  formalidad_min: true,
  formalidad_max: true,
  tolerancia_estampas: true,
  confianza: true,
};
const DE_FICHA: Record<keyof FilaReferente, true> = {
  wikidata_id: true,
  nombre: true,
  genero: true,
  ...DE_ESTILO,
  foto_url: true,
  foto_autor: true,
  foto_licencia: true,
  foto_licencia_url: true,
  foto_pagina_url: true,
};
const DE_VERSION: Record<keyof FilaVersion, true> = { wikidata_id: true, looks: true, ...DE_ESTILO };

/** Lo que se le pide a referentes_catalogo, tanto desde la función como desde la app. */
export const COLUMNAS_DE_FICHA = Object.keys(DE_FICHA).join(', ');
/** Lo que la app le pide a user_referente_versiones. */
export const COLUMNAS_DE_VERSION = Object.keys(DE_VERSION).join(', ');

/** Lo que dijo la IA, como va en las columnas. */
export const aEstilo = (ficha: FichaEstilo): EstiloDeFila => ({
  descripcion: ficha.resumen,
  estilo: ficha.estilo,
  estilos: ficha.etiquetas,
  paleta: ficha.paleta,
  cortes: ficha.cortes,
  prendas: ficha.prendasClave,
  claves: ficha.claves,
  formalidad: ficha.formality ?? null,
  formalidad_min: ficha.formalityRange?.[0] ?? null,
  formalidad_max: ficha.formalityRange?.[1] ?? null,
  tolerancia_estampas: ficha.graphics ?? null,
  confianza: ficha.confianza,
});
