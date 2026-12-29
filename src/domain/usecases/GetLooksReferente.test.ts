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

function montar(ocultos: () => Promise<ReadonlySet<string>>) {
  const getLooks = jest.fn(async () => ({ looks: [look('a'), look('b'), look('c')], ficha: FICHA }));
  const repository = { getLooks, getLooksOcultos: jest.fn(ocultos) } as unknown as ReferenteCatalogRepository;
  return { getLooks, repository, getLooksReferente: new GetLooksReferente(repository) };
}

describe('GetLooksReferente', () => {
  it('saca los que ocultó la cuenta y no cambia el orden de los demás', async () => {
    const { getLooksReferente } = montar(async () => new Set([look('b').url]));
    await expect(getLooksReferente.execute('Q15935')).resolves.toEqual({ looks: [look('a'), look('c')], ficha: FICHA });
  });

  it('si no se sabe cuáles ocultó, falla sin pedir los looks: la ficha rehecha se entrega una sola vez', async () => {
    const { getLooks, getLooksReferente } = montar(() => Promise.reject(new Error('sin conexión')));
    await expect(getLooksReferente.execute('Q15935')).rejects.toThrow('sin conexión');
    expect(getLooks).not.toHaveBeenCalled();
  });

  it('los cargados a mano no piden nada', async () => {
    const { getLooks, repository, getLooksReferente } = montar(async () => new Set());
    await expect(getLooksReferente.execute('asap-rocky')).resolves.toEqual({ looks: [], ficha: null });
    expect(getLooks).not.toHaveBeenCalled();
    expect(repository.getLooksOcultos).not.toHaveBeenCalled();
  });
});
