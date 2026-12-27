import type { SupabaseClient } from '@supabase/supabase-js';
import type { OutfitFeedback } from '../../domain/entities/OutfitFeedback';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { OutfitFeedbackRepository } from '../../domain/repositories/OutfitFeedbackRepository';
import { FEEDBACK_MAX_EVENTS, FEEDBACK_MEMORY_DAYS } from '../../domain/services/outfitPreferences';
import type { SessionCache } from '../../domain/services/SessionCache';
import { fromOutfitFeedbackRow, OUTFIT_FEEDBACK_COLUMNS, toOutfitFeedbackRow, type OutfitFeedbackRow } from '../mappers/outfitFeedbackMapper';

const TABLE = 'outfit_feedback';
const DAY_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Falta la tabla o una columna: la migración todavía no se corrió. 42P01/42703 vienen de Postgres; PGRST20x, de la API. */
const MISSING_SCHEMA_CODES = new Set(['42P01', '42703', 'PGRST204', 'PGRST205']);

interface SupabaseError {
  code?: string;
  message?: string;
}

/**
 * Los swipes del mazo en Supabase (tabla outfit_feedback, con RLS por user_id). El aprendizaje es un extra: ningún
 * método tira errores. Si falta la tabla, lo avisa una vez en la consola y queda desactivado hasta cerrar sesión o
 * reabrir la app; si falla una lectura o una escritura, lo avisa y sigue.
 *
 * Lo leído queda en memoria (se lee una vez por cuenta) y lo que se escribe en esta sesión se suma o se quita ahí
 * mismo, así la próxima carga del mazo ya lo tiene en cuenta sin volver a pedirlo. Se olvida al cerrar sesión.
 */
export class SupabaseOutfitFeedbackRepository implements OutfitFeedbackRepository, SessionCache {
  private owner: string | null = null; // de qué cuenta es lo que está en memoria
  private loaded: OutfitFeedback[] | null = null;
  private loading: Promise<OutfitFeedback[] | null> | null = null;
  private readonly added = new Map<string, OutfitFeedback>();
  private readonly removed = new Set<string>();
  private disabled = false;

  constructor(
    private readonly client: SupabaseClient,
    private readonly currentUserId: CurrentUserId,
    private readonly now: () => Date = () => new Date(),
  ) {}

  clear(): void {
    this.owner = null;
    this.loaded = null;
    this.loading = null;
    this.added.clear();
    this.removed.clear();
    this.disabled = false; // la próxima cuenta (o la misma, después de correr la migración) vuelve a probar
  }

  async listRecent(): Promise<OutfitFeedback[]> {
    if (this.disabled) return [];
    try {
      const userId = await this.currentUserId();
      this.useAccount(userId);
      if (this.loaded === null) {
        this.loading ??= this.fetch(userId);
        const request = this.loading;
        const events = await request;
        if (this.loading === request) this.loading = null;
        if (this.owner !== userId || this.disabled) return []; // cambió la cuenta mientras se leía, o falta la tabla
        if (events !== null) this.loaded = events;
      }
      return this.merged();
    } catch (error) {
      warn('leer', error);
      return [];
    }
  }

  async add(feedback: OutfitFeedback): Promise<void> {
    if (this.disabled) return;
    try {
      const userId = await this.currentUserId();
      this.useAccount(userId);
      if (this.removed.has(feedback.id)) return; // ya se deshizo: no hace falta escribirlo
      this.added.set(feedback.id, feedback);
      const { error } = await this.client.from(TABLE).insert(toOutfitFeedbackRow(feedback, userId));
      if (error) {
        this.added.delete(feedback.id); // en memoria queda lo mismo que en la base
        this.report('guardar', error);
      }
    } catch (error) {
      this.added.delete(feedback.id);
      warn('guardar', error);
    }
  }

  async remove(id: string): Promise<void> {
    try {
      const userId = await this.currentUserId();
      this.useAccount(userId);
      this.removed.add(id);
      this.added.delete(id);
      if (this.disabled || !UUID.test(id)) return;
      const { error } = await this.client.from(TABLE).delete().eq('id', id).eq('user_id', userId);
      if (error) this.report('borrar', error);
    } catch (error) {
      warn('borrar', error);
    }
  }

  /** Si entró otra cuenta sin pasar por clear(), lo de la anterior se olvida. */
  private useAccount(userId: string): void {
    if (this.owner === userId) return;
    this.owner = userId;
    this.loaded = null;
    this.loading = null;
    this.added.clear();
    this.removed.clear();
  }

  /** Los swipes de los últimos FEEDBACK_MEMORY_DAYS días, del más nuevo al más viejo; null si no se pudieron leer. */
  private async fetch(userId: string): Promise<OutfitFeedback[] | null> {
    const since = new Date(this.now().getTime() - FEEDBACK_MEMORY_DAYS * DAY_MS).toISOString();
    const { data, error } = await this.client
      .from(TABLE)
      .select(OUTFIT_FEEDBACK_COLUMNS)
      .eq('user_id', userId)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(FEEDBACK_MAX_EVENTS);
    if (error) {
      this.report('leer', error);
      return null;
    }
    return ((data ?? []) as OutfitFeedbackRow[]).flatMap((row) => {
      const event = fromOutfitFeedbackRow(row);
      return event ? [event] : [];
    });
  }

  /** Lo leído más lo escrito en esta sesión, sin lo deshecho. Si la lectura falló, al menos lo de esta sesión. */
  private merged(): OutfitFeedback[] {
    const base = this.loaded ?? [];
    const known = new Set(base.map((event) => event.id));
    return [...this.added.values()]
      .filter((event) => !known.has(event.id))
      .concat(base)
      .filter((event) => !this.removed.has(event.id))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  private report(action: string, error: SupabaseError): void {
    if (error.code !== undefined && MISSING_SCHEMA_CODES.has(error.code)) {
      this.disabled = true;
      console.warn(
        '[aprendizaje] Falta la tabla outfit_feedback en Supabase: el mazo funciona igual, pero sin aprender. ' +
          'Corré la migración 20261203000000_outfit_feedback.sql en el SQL Editor.',
        error.code,
      );
      return;
    }
    warn(action, error);
  }
}

/** Solo el código y el mensaje de Supabase: nunca los datos del swipe ni de la cuenta. */
function warn(action: string, error: unknown): void {
  const { code, message } = (error ?? {}) as SupabaseError;
  console.warn(`[aprendizaje] No se pudo ${action} un swipe del mazo; el mazo sigue igual.`, code ?? 'sin código', message ?? '');
}
