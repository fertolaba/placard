import type { SupabaseClient } from '@supabase/supabase-js';

const SIGNED_URL_SECONDS = 60 * 60 * 24; // las direcciones de las fotos vencen en un día
const SIGNED_URL_MARGIN_MS = 60 * 60 * 1000; // se renuevan si les queda menos de una hora

/** Los errores de Storage, con lo que hace falta para distinguirlos. */
export interface StorageFailure {
  message: string;
  status?: number; // sin valor = no hubo respuesta
}

/**
 * Las fotos de un bucket privado se muestran con direcciones firmadas. Se guardan en memoria para no pedirlas de nuevo
 * en cada recarga; hay que vaciarlas al cerrar sesión.
 */
export class SignedUrls {
  private cache = new Map<string, { url: string; expiresAt: number }>();

  constructor(
    private readonly client: SupabaseClient,
    private readonly bucket: string,
  ) {}

  clear(): void {
    this.cache = new Map(); // una lista nueva: lo que estaba en camino queda en la anterior
  }

  forget(path: string): void {
    this.cache.delete(path);
  }

  /**
   * La dirección de cada foto, pidiendo de una sola vez las que faltan o están por vencer. Las que no se pudieron firmar
   * no están en `urls`; `error` es por qué falló el pedido, si falló, y la próxima vez se vuelve a intentar.
   */
  async get(paths: string[]): Promise<{ urls: Map<string, string>; error: StorageFailure | null }> {
    const { cache } = this;
    const now = Date.now();
    const missing = [...new Set(paths)].filter((path) => {
      const cached = cache.get(path);
      return !cached || cached.expiresAt - now < SIGNED_URL_MARGIN_MS;
    });
    let failure: StorageFailure | null = null;
    if (missing.length > 0) {
      const { data, error } = await this.client.storage.from(this.bucket).createSignedUrls(missing, SIGNED_URL_SECONDS);
      failure = error;
      for (const item of data ?? []) {
        if (item.path && item.signedUrl) cache.set(item.path, { url: item.signedUrl, expiresAt: now + SIGNED_URL_SECONDS * 1000 });
      }
    }
    const urls = new Map<string, string>();
    for (const path of paths) {
      const cached = cache.get(path);
      if (cached) urls.set(path, cached.url);
    }
    return { urls, error: failure };
  }
}
