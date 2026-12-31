import { isZonaDeColor, type ColorSecundario, type ZonaDeColor } from '../../domain/entities/Garment';
import { conZonas } from '../../domain/services/garmentRules';

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function leerLista(raw: unknown): unknown[] {
  try {
    const value: unknown = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/** La lista tal como está guardada, con las zonas que le faltaban. null = no hay ninguna para sumar. */
export function sumarZonas(raw: unknown, zonas: ReadonlyMap<string, ZonaDeColor>): unknown[] | null {
  const lista = leerLista(raw);
  const esColor = (item: unknown): item is { hex?: unknown; zona?: unknown } => typeof item === 'object' && item !== null;
  const nueva = lista.map((item) => (esColor(item) ? conZonas([item], zonas)[0] : item));
  return nueva.some((item, i) => item !== lista[i]) ? nueva : null;
}

/** Lee los colores secundarios guardados (JSON en SQLite, jsonb en Supabase). Lo que esté dañado se descarta; sin zona, no se sabe. */
export function parseSecondaryColors(raw: unknown): ColorSecundario[] {
  return leerLista(raw).flatMap((item: unknown) => {
    if (typeof item !== 'object' || item === null) return [];
    const { name, hex, zona } = item as Record<string, unknown>;
    if (typeof name !== 'string' || name === '' || typeof hex !== 'string' || !HEX_COLOR.test(hex)) return [];
    return [{ name, hex, ...(isZonaDeColor(zona) && { zona }) }];
  });
}
