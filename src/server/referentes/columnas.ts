import type { FilaReferente } from './contract';

/** Todas las columnas de una ficha: si el contrato suma una, TypeScript obliga a agregarla acá. */
const COLUMNAS: Record<keyof FilaReferente, true> = {
  wikidata_id: true,
  nombre: true,
  genero: true,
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
  foto_url: true,
  foto_autor: true,
  foto_licencia: true,
  foto_licencia_url: true,
  foto_pagina_url: true,
  confianza: true,
};

/** Lo que se le pide a referentes_catalogo, tanto desde la función como desde la app. */
export const COLUMNAS_DE_FICHA = Object.keys(COLUMNAS).join(', ');
