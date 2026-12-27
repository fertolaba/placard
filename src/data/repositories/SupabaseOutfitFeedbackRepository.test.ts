import type { SupabaseClient } from '@supabase/supabase-js';
import type { OutfitFeedback } from '../../domain/entities/OutfitFeedback';
import { outfitKey } from '../../domain/services/outfitPreferences';
import { fromOutfitFeedbackRow, type OutfitFeedbackRow } from '../mappers/outfitFeedbackMapper';
import { SupabaseOutfitFeedbackRepository } from './SupabaseOutfitFeedbackRepository';

interface Call {
  table: string;
  action: 'select' | 'insert' | 'delete';
  filters: Record<string, unknown>;
  payload?: unknown;
}
type Reply = { data?: unknown; error: { code?: string; message?: string } | null };

interface Builder extends PromiseLike<Reply> {
  select(columns: string): Builder;
  insert(payload: unknown): Builder;
  delete(): Builder;
  eq(column: string, value: unknown): Builder;
  gte(column: string, value: unknown): Builder;
  order(column: string, options: unknown): Builder;
  limit(count: number): Builder;
}

/** Un cliente de Supabase de mentira: anota cada consulta y contesta lo que diga `respond`. */
function fakeSupabase(respond: (call: Call) => Reply) {
  const calls: Call[] = [];
  const client = {
    from(table: string): Builder {
      const call: Call = { table, action: 'select', filters: {} };
      const builder: Builder = {
        select: () => builder,
        insert: (payload) => {
          call.action = 'insert';
          call.payload = payload;
          return builder;
        },
        delete: () => {
          call.action = 'delete';
          return builder;
        },
        eq: (column, value) => {
          call.filters[column] = value;
          return builder;
        },
        gte: () => builder,
        order: () => builder,
        limit: () => builder,
        then: (resolve, reject) => {
          calls.push(call);
          return Promise.resolve()
            .then(() => respond(call))
            .then(resolve, reject);
        },
      };
      return builder;
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const USER = '11111111-1111-4111-8111-111111111111';
const NOW = new Date('2026-12-03T12:00:00Z');
const MISSING_TABLE = { code: 'PGRST205', message: "Could not find the table 'public.outfit_feedback' in the schema cache" };

function event(id: string, value: OutfitFeedback['value'] = 'dislike'): OutfitFeedback {
  const garmentIds = ['remera-blanca', 'jean-azul', 'zapatillas-blancas'];
  return { id, outfitKey: outfitKey(garmentIds), garmentIds, paletteRule: 'neutros', sharedStyleId: 'streetwear', value, createdAt: NOW };
}

const row = (id: string): OutfitFeedbackRow => ({
  id,
  outfit_key: 'x',
  garment_ids: ['remera-blanca', 'jean-azul'],
  palette_rule: 'acento',
  shared_style: 'streetwear',
  value: 'like',
  created_at: '2026-11-30T10:00:00.000Z',
});

const ID_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ID_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('SupabaseOutfitFeedbackRepository', () => {
  it('sin la tabla outfit_feedback: no tira errores, avisa una vez y el mazo sigue sin aprender', async () => {
    const { client, calls } = fakeSupabase(() => ({ data: null, error: MISSING_TABLE }));
    const repository = new SupabaseOutfitFeedbackRepository(client, async () => USER, () => NOW);
    await expect(repository.listRecent()).resolves.toEqual([]);
    await expect(repository.add(event(ID_A))).resolves.toBeUndefined();
    await expect(repository.remove(ID_A)).resolves.toBeUndefined();
    await expect(repository.listRecent()).resolves.toEqual([]);
    expect(calls).toHaveLength(1); // desactivado: no vuelve a intentar en cada swipe
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('outfit_feedback');
  });

  it('si falla una escritura (sin conexión): no tira, lo avisa sin los datos del swipe y no lo cuenta', async () => {
    const { client } = fakeSupabase((call) =>
      call.action === 'insert' ? { error: { code: '08006', message: 'Network request failed' } } : { data: [], error: null },
    );
    const repository = new SupabaseOutfitFeedbackRepository(client, async () => USER, () => NOW);
    await repository.listRecent();
    await expect(repository.add(event(ID_A))).resolves.toBeUndefined();
    await expect(repository.listRecent()).resolves.toEqual([]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/remera-blanca|11111111/);
  });

  it('si no hay sesión, no tira', async () => {
    const { client } = fakeSupabase(() => ({ data: [], error: null }));
    const repository = new SupabaseOutfitFeedbackRepository(client, () => Promise.reject(new Error('No hay una sesión iniciada.')), () => NOW);
    await expect(repository.listRecent()).resolves.toEqual([]);
    await expect(repository.add(event(ID_A))).resolves.toBeUndefined();
  });

  it('lee una vez por cuenta, suma lo que se escribe en la sesión y Deshacer lo borra de la base y de la memoria', async () => {
    const { client, calls } = fakeSupabase((call) => (call.action === 'select' ? { data: [row(ID_B)], error: null } : { error: null }));
    const repository = new SupabaseOutfitFeedbackRepository(client, async () => USER, () => NOW);
    expect((await repository.listRecent()).map((item) => item.id)).toEqual([ID_B]);

    await repository.add(event(ID_A));
    const insert = calls.find((call) => call.action === 'insert')!;
    expect(insert.table).toBe('outfit_feedback');
    expect(insert.payload).toMatchObject({ id: ID_A, user_id: USER, garment_ids: event(ID_A).garmentIds, value: 'dislike', shared_style: 'streetwear' });
    expect((await repository.listRecent()).map((item) => item.id)).toEqual([ID_A, ID_B]);

    await repository.remove(ID_A);
    const removal = calls.find((call) => call.action === 'delete')!;
    expect(removal.filters).toEqual({ id: ID_A, user_id: USER });
    expect((await repository.listRecent()).map((item) => item.id)).toEqual([ID_B]);
    expect(calls.filter((call) => call.action === 'select')).toHaveLength(1);
  });

  it('al cerrar sesión (clear) se olvida lo leído', async () => {
    const { client, calls } = fakeSupabase(() => ({ data: [], error: null }));
    const repository = new SupabaseOutfitFeedbackRepository(client, async () => USER, () => NOW);
    await repository.listRecent();
    repository.clear();
    await repository.listRecent();
    expect(calls.filter((call) => call.action === 'select')).toHaveLength(2);
  });
});

describe('fromOutfitFeedbackRow', () => {
  it('una regla o un estilo que la app no conoce quedan neutros; la clave se recalcula', () => {
    const parsed = fromOutfitFeedbackRow({ ...row(ID_A), palette_rule: 'pastel', shared_style: 'gorpcore' });
    expect(parsed).toMatchObject({ paletteRule: null, sharedStyleId: null, outfitKey: 'jean-azul|remera-blanca' });
  });

  it('una fila dañada no cuenta', () => {
    expect(fromOutfitFeedbackRow({ ...row(ID_A), value: 'meh' })).toBeNull();
    expect(fromOutfitFeedbackRow({ ...row(ID_A), garment_ids: ['solo-una'] })).toBeNull();
    expect(fromOutfitFeedbackRow({ ...row(ID_A), created_at: 'ayer' })).toBeNull();
  });
});
