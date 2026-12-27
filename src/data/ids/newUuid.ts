import { uuid } from 'expo';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Un uuid v4 armado a mano, por si el del sistema no está (por ejemplo, en la web sin https no hay crypto.randomUUID). */
export function fallbackUuid(random: () => number = Math.random): string {
  const bytes = new Uint8Array(16);
  const crypto = globalThis.crypto;
  if (random === Math.random && typeof crypto?.getRandomValues === 'function') crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // versión 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variante RFC 4122
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Un id nuevo para un evento (uuid v4). Usa el generador que ya trae Expo (`uuid.v4()` de expo-modules-core: nativo en
 * iOS y Android, crypto.randomUUID en la web), sin dependencias nuevas; si no está disponible, arma uno igual.
 */
export function newUuid(): string {
  try {
    const id = uuid.v4();
    if (UUID_V4.test(id)) return id.toLowerCase(); // en minúsculas, como lo devuelve Postgres: el mismo id en memoria y en la base
  } catch {
    // sin generador del sistema: se usa el de respaldo
  }
  return fallbackUuid();
}
