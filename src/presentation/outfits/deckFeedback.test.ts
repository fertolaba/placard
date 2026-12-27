import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { Outfit } from '../../domain/entities/Outfit';
import type { OutfitFeedback } from '../../domain/entities/OutfitFeedback';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import type { OutfitFeedbackRepository } from '../../domain/repositories/OutfitFeedbackRepository';
import { outfitKey } from '../../domain/services/outfitPreferences';
import { SuggestOutfits } from '../../domain/usecases/SuggestOutfits';
import { saveDeckDecision } from './deckSave';
import { DeckFeedback, DISLIKE_MESSAGE, LEARNING_NOTICE, LEARNING_NOTICE_AFTER } from './deckFeedback';

const NOW = new Date('2026-12-03T12:00:00Z');

function garment(id: string, name: string, category: GarmentCategory, colorHex: string, extra: Partial<Garment> = {}): Garment {
  return {
    id,
    name,
    category,
    colorHex,
    colorName: name,
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}

const wardrobe = [
  garment('remera-blanca', 'Remera blanca', 'arriba', '#EDEAE4', { corte: 'regular' }),
  garment('buzo-gris', 'Buzo gris', 'arriba', '#8A8D91', { corte: 'regular' }),
  garment('jean', 'Jean azul', 'abajo', '#5B7AA0', { corte: 'straight' }),
  garment('pantalon-negro', 'Pantalón negro', 'abajo', '#26262B', { corte: 'straight' }),
  garment('zapas-blancas', 'Zapatillas blancas', 'calzado', '#F2F2F2', { calzadoTipo: 'baja' }),
];

/** Repositorio en memoria; `hold` deja la próxima escritura en vuelo hasta llamar a `release`. */
class FakeFeedbackRepository implements OutfitFeedbackRepository {
  readonly events = new Map<string, OutfitFeedback>();
  readonly log: string[] = [];
  private held: (() => void) | null = null;
  private holdNext = false;

  hold(): void {
    this.holdNext = true;
  }

  release(): void {
    this.held?.();
    this.held = null;
  }

  async add(feedback: OutfitFeedback): Promise<void> {
    this.log.push(`add ${feedback.id}`);
    if (this.holdNext) {
      this.holdNext = false;
      await new Promise<void>((resolve) => (this.held = resolve));
    }
    this.events.set(feedback.id, feedback);
  }

  async remove(id: string): Promise<void> {
    this.log.push(`remove ${id}`);
    this.events.delete(id);
  }

  async listRecent(): Promise<OutfitFeedback[]> {
    return [...this.events.values()];
  }
}

/** Como Supabase caído: todo falla (una escritura rechaza y la otra tira antes de empezar). */
const failingWriter = {
  add: jest.fn(async () => {
    throw new Error('FetchError: Network request failed');
  }),
  remove: jest.fn(() => {
    throw new Error('FetchError: Network request failed');
  }),
};

let counter = 0;
const newId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, '0')}`;
const deckOf = (repository: OutfitFeedbackRepository) =>
  new SuggestOutfits({ getAll: async () => wardrobe } as unknown as GarmentRepository, repository, () => NOW).execute(30);
const keyOf = (outfit: Outfit) => outfitKey(outfit.garments.map((item) => item.id));

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('Deshacer un descarte', () => {
  it('restaura la carta y borra el evento', async () => {
    const repository = new FakeFeedbackRepository();
    const feedback = new DeckFeedback(repository, newId, () => NOW);
    const outfits = await deckOf(repository);
    let deckIndex = 1;
    const discarded = outfits[deckIndex];

    const undo = feedback.record(discarded, 'skip', deckIndex)!;
    deckIndex += 1; // la carta terminó de salir (onAdvance)
    await feedback.idle();
    expect([...repository.events.values()].map((event) => event.outfitKey)).toEqual([keyOf(discarded)]);
    expect((await deckOf(repository)).map(keyOf)).not.toContain(keyOf(discarded)); // descartada: ya no aparece

    const restored = feedback.undo(undo.eventId);
    deckIndex = restored!.index;
    await feedback.idle();
    expect(outfits[deckIndex]).toBe(discarded); // la carta vuelve al centro del mazo
    expect(repository.events.size).toBe(0); // y el evento se borró
    expect((await deckOf(repository)).map(keyOf)).toContain(keyOf(discarded));
  });

  it('si se toca Deshacer mientras la escritura sigue en camino, el evento termina borrado', async () => {
    const repository = new FakeFeedbackRepository();
    const feedback = new DeckFeedback(repository, newId, () => NOW);
    const [outfit] = await deckOf(repository);
    repository.hold();
    const undo = feedback.record(outfit, 'skip', 0)!;
    await Promise.resolve(); // la escritura ya empezó
    expect(repository.log).toEqual([`add ${undo.eventId}`]);
    expect(feedback.undo(undo.eventId)).toEqual({ index: 0 });
    repository.release();
    await feedback.idle();
    expect(repository.log).toEqual([`add ${undo.eventId}`, `remove ${undo.eventId}`]);
    expect(repository.events.size).toBe(0);
  });

  it('si se deshace antes de que empiece la escritura, el evento nunca se escribe', async () => {
    const repository = new FakeFeedbackRepository();
    const feedback = new DeckFeedback(repository, newId, () => NOW);
    const [first, second] = await deckOf(repository);
    repository.hold();
    const liked = feedback.record(first, 'save', 0);
    expect(liked).toBeNull();
    await Promise.resolve(); // la escritura del guardado empezó y queda en vuelo
    expect(repository.log).toHaveLength(1);
    const undo = feedback.record(second, 'skip', 1)!;
    feedback.undo(undo.eventId);
    repository.release();
    await feedback.idle();
    expect(repository.log.some((line) => line.includes(undo.eventId))).toBe(false);
    expect([...repository.events.values()].map((event) => event.value)).toEqual(['like']);
  });

  it('solo se puede deshacer el último descarte, y no después de guardar otra carta', async () => {
    const repository = new FakeFeedbackRepository();
    const feedback = new DeckFeedback(repository, newId, () => NOW);
    const [first, second, third] = await deckOf(repository);
    const old = feedback.record(first, 'skip', 0)!;
    const last = feedback.record(second, 'skip', 1)!;
    expect(feedback.undo(old.eventId)).toBeNull();
    feedback.record(third, 'save', 2);
    expect(feedback.undo(last.eventId)).toBeNull();
    await feedback.idle();
    expect(repository.events.size).toBe(3);
  });
});

describe('aviso de aprendizaje', () => {
  it(`sale una sola vez, con el descarte número ${LEARNING_NOTICE_AFTER} de la sesión`, async () => {
    const repository = new FakeFeedbackRepository();
    const feedback = new DeckFeedback(repository, newId, () => NOW);
    const outfits = await deckOf(repository);
    const messages = outfits.slice(0, 4).map((outfit, index) => feedback.record(outfit, 'skip', index)?.message);
    expect(messages).toEqual([DISLIKE_MESSAGE, DISLIKE_MESSAGE, LEARNING_NOTICE, DISLIKE_MESSAGE]);
    expect(feedback.dislikeCount).toBe(4);
  });

  it('Deshacer descuenta el descarte: deshecho el segundo, el aviso sale recién con el tercero de verdad', async () => {
    const repository = new FakeFeedbackRepository();
    const feedback = new DeckFeedback(repository, newId, () => NOW);
    const [a, b, c, d] = await deckOf(repository);
    feedback.record(a, 'skip', 0);
    const second = feedback.record(b, 'skip', 1)!;
    feedback.undo(second.eventId);
    expect(feedback.dislikeCount).toBe(1);
    expect(feedback.record(b, 'skip', 1)!.message).toBe(DISLIKE_MESSAGE);
    expect(feedback.record(c, 'save', 2)).toBeNull(); // guardar no cuenta
    expect(feedback.record(d, 'skip', 3)!.message).toBe(LEARNING_NOTICE);
  });
});

describe('si falla Supabase', () => {
  it('el swipe sigue funcionando: registrar y deshacer vuelven enseguida, sin errores, y el guardado no se entera', async () => {
    const feedback = new DeckFeedback(failingWriter, newId, () => NOW);
    const outfits = await deckOf(new FakeFeedbackRepository());
    const save = jest.fn(async () => true);

    expect(() => feedback.record(outfits[0], 'save', 0)).not.toThrow();
    await expect(saveDeckDecision(outfits[0], 'save', () => false, save)).resolves.toBe('saved');
    const undo = feedback.record(outfits[1], 'skip', 1);
    expect(undo).not.toBeNull(); // el toast de Deshacer sale igual
    await expect(feedback.idle()).resolves.toBeUndefined(); // la escritura falló sin romper nada
    expect(feedback.undo(undo!.eventId)).toEqual({ index: 1 }); // y Deshacer vuelve a la carta igual
    await expect(feedback.idle()).resolves.toBeUndefined();
    expect(failingWriter.remove).toHaveBeenCalledTimes(1);

    // La cola no se traba: los swipes siguientes se intentan escribir igual.
    feedback.record(outfits[2], 'skip', 2);
    await feedback.idle();
    expect(failingWriter.add).toHaveBeenCalledTimes(3);
    expect(warn).toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('remera-blanca'); // sin datos del swipe en la consola
  });
});
