import type { GarmentCategory } from '../entities/Garment';
import {
  DetectionUnavailableError,
  type CategoryDetector,
  type DetalleResult,
  type DetectionFailure,
  type DetectionHooks,
  type DetectionResult,
  type PuntaResult,
} from '../services/CategoryDetector';

/**
 * Pausa mínima entre el final de un análisis y el comienzo del siguiente. Si se cargan varias prendas seguidas,
 * los análisis van de a uno (nunca en paralelo) y con este respiro, para no saturar la cuota de la IA.
 */
export const MIN_PAUSE_BETWEEN_ANALYSES_MS = 4_000;

export interface DetectGarmentCategoryOptions {
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  minPauseMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class DetectGarmentCategory {
  private queue: Promise<unknown> = Promise.resolve();
  private lastFinishedAt = Number.NEGATIVE_INFINITY;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly minPauseMs: number;

  constructor(
    private readonly detector: CategoryDetector,
    options: DetectGarmentCategoryOptions = {},
  ) {
    this.sleep = options.sleep ?? defaultSleep;
    this.now = options.now ?? Date.now;
    this.minPauseMs = options.minPauseMs ?? MIN_PAUSE_BETWEEN_ANALYSES_MS;
  }

  /**
   * La detección es una ayuda opcional: nunca lanza. Devuelve la prenda (o null si no es una prenda que la app maneje),
   * o por qué no se pudo analizar, para que la pantalla lo explique y ofrezca reintentar.
   */
  execute(photoUri: string, hooks?: DetectionHooks): Promise<DetectionResult> {
    return this.enqueue(async () => ({ status: 'ok' as const, detection: await this.detector.detect(photoUri, hooks) }));
  }

  /**
   * Mira solo la tela, el subtipo y la zona de esos colores en una prenda ya cargada. Tampoco lanza, y va en la misma fila que `execute`.
   * Sin IA configurada es 'failed': no se miró nada.
   */
  detallar(photoUri: string, category: GarmentCategory, colores: readonly string[], hooks?: DetectionHooks): Promise<DetalleResult> {
    return this.enqueue(async () => {
      const detalle = await this.detector.detectDetalle(photoUri, category, colores, hooks);
      return detalle ? { status: 'ok' as const, detalle } : { status: 'failed' as const };
    });
  }

  /** Mira solo hacia dónde apunta un calzado ya cargado. Tampoco lanza, y va en la misma fila. Sin IA configurada es 'failed'. */
  mirarPunta(photoUri: string, hooks?: DetectionHooks): Promise<PuntaResult> {
    return this.enqueue(async () => {
      const visto = await this.detector.detectPunta(photoUri, hooks);
      return visto ? { status: 'ok' as const, punta: visto.punta } : { status: 'failed' as const };
    });
  }

  /** Una sola fila para todo lo que se le pide a la IA: uno por vez, con MIN_PAUSE_BETWEEN_ANALYSES_MS entre uno y otro. */
  private enqueue<T>(analyze: () => Promise<T>): Promise<T | { status: DetectionFailure }> {
    const run = this.queue.then(async () => {
      const wait = this.lastFinishedAt + this.minPauseMs - this.now();
      if (wait > 0) await this.sleep(wait);
      try {
        return await analyze();
      } catch (error) {
        return { status: error instanceof DetectionUnavailableError ? error.reason : ('failed' as const) };
      } finally {
        this.lastFinishedAt = this.now();
      }
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
}
