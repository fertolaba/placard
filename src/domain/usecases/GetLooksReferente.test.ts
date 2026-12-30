import type { LookReferente, Referente } from '../entities/Referente';
import type { ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';
import { GetLooksReferente } from './GetLooksReferente';

const look = (nombre: string): LookReferente => ({
  url: `https://i.pinimg.com/736x/${nombre}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/images?q=${nombre}`,
  paginaUrl: `https://www.pinterest.com/pin/${nombre}`,
  sitio: 'Pinterest',
});
const FICHA = { id: 'Q15935' } as Referente;

function montar(ocultos: () => Promise<ReadonlySet<string>>, proximoIntento: Date | null = null) {
  const getLooks = jest.fn(async () => ({ looks: [look('a'), look('b'), look('c')], ficha: FICHA, proximoIntento }));
  const repository = { getLooks, getLooksOcultos: jest.fn(ocultos) } as unknown as ReferenteCatalogRepository;
  return { getLooks, repository, getLooksReferente: new GetLooksReferente(repository) };
}

describe('GetLooksReferente', () => {
  it('saca los que ocultó la cuenta, dice cuáles son y no cambia el orden de los demás', async () => {
    const ocultos = new Set([look('b').url]);
    const { getLooksReferente } = montar(async () => ocultos);
    await expect(getLooksReferente.execute('Q15935')).resolves.toEqual({ looks: [look('a'), look('c')], ficha: FICHA, proximoIntento: null, ocultos });
  });

  it('dice desde cuándo se puede reintentar si algo falló', async () => {
    const proximoIntento = new Date('2026-12-28T15:10:00Z');
    const { getLooksReferente } = montar(async () => new Set(), proximoIntento);
    await expect(getLooksReferente.execute('Q15935')).resolves.toMatchObject({ proximoIntento });
  });

  it('si los ocultó todos no falló nada, aunque falte una parte', async () => {
    const ocultos = new Set(['a', 'b', 'c'].map((nombre) => look(nombre).url));
    const { getLooksReferente } = montar(async () => ocultos, new Date('2026-12-28T15:10:00Z'));
    await expect(getLooksReferente.execute('Q15935')).resolves.toMatchObject({ looks: [], proximoIntento: null });
  });

  it('si no se sabe cuáles ocultó, falla sin pedir los looks: la ficha rehecha se entrega una sola vez', async () => {
    const { getLooks, getLooksReferente } = montar(() => Promise.reject(new Error('sin conexión')));
    await expect(getLooksReferente.execute('Q15935')).rejects.toThrow('sin conexión');
    expect(getLooks).not.toHaveBeenCalled();
  });

  it('los cargados a mano no piden nada', async () => {
    const { getLooks, repository, getLooksReferente } = montar(async () => new Set());
    await expect(getLooksReferente.execute('asap-rocky')).resolves.toEqual({ looks: [], ficha: null, proximoIntento: null, ocultos: new Set() });
    expect(getLooks).not.toHaveBeenCalled();
    expect(repository.getLooksOcultos).not.toHaveBeenCalled();
  });
});
