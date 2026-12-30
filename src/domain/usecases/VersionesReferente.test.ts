import type { FotoCandidata } from '../entities/VersionReferente';
import type { ReferenteCatalogRepository } from '../repositories/ReferenteCatalogRepository';
import type { VersionesReferenteRepository } from '../repositories/VersionesReferenteRepository';
import { ArmarVersionReferente, GetCandidatasReferente } from './VersionesReferente';

const foto = (id: string): FotoCandidata => ({
  id,
  url: `https://fotos.ejemplo.com/${id}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/images?q=${id}`,
  paginaUrl: `https://www.gq.com/${id}`,
  sitio: 'GQ',
});

describe('ArmarVersionReferente', () => {
  const montar = () => {
    const armar = jest.fn(async () => ({}));
    return { armar, armarVersion: new ArmarVersionReferente({ armar } as unknown as VersionesReferenteRepository) };
  };

  it.each([[['a', 'b']], [['a', 'b', 'c', 'd', 'e', 'f', 'g']], [['a', 'b', 'b']]])('con %j no manda nada', async (fotos) => {
    const { armar, armarVersion } = montar();
    await expect(armarVersion.execute('Q15935', fotos)).rejects.toMatchObject({ motivo: 'error' });
    expect(armar).not.toHaveBeenCalled();
  });

  it('manda las elegidas en su orden', async () => {
    const { armar, armarVersion } = montar();
    await armarVersion.execute('Q15935', ['c', 'a', 'b']);
    expect(armar).toHaveBeenCalledWith('Q15935', ['c', 'a', 'b']);
  });

  it('los cargados a mano no tienen versiones', async () => {
    const { armar, armarVersion } = montar();
    await expect(armarVersion.execute('drake', ['a', 'b', 'c'])).rejects.toMatchObject({ motivo: 'no-encontrado' });
    expect(armar).not.toHaveBeenCalled();
  });
});

describe('GetCandidatasReferente', () => {
  function montar(ocultas: () => Promise<ReadonlySet<string>>) {
    const pedido = { fotos: [foto('a'), foto('b'), foto('c')], puedeBuscarMas: true };
    const repository = { getCandidatas: jest.fn(async () => pedido), buscarMas: jest.fn(async () => pedido) };
    const catalogo = { getLooksOcultos: jest.fn(ocultas) } as unknown as ReferenteCatalogRepository;
    return { repository, candidatas: new GetCandidatasReferente(repository as unknown as VersionesReferenteRepository, catalogo) };
  }

  it('saca las que ocultó la cuenta, también al buscar más, y no cambia el orden de las demás', async () => {
    const { repository, candidatas } = montar(async () => new Set([foto('b').url]));
    const esperado = { fotos: [foto('a'), foto('c')], puedeBuscarMas: true };
    await expect(candidatas.execute('Q15935')).resolves.toEqual(esperado);
    expect(repository.buscarMas).not.toHaveBeenCalled();
    await expect(candidatas.buscarMas('Q15935')).resolves.toEqual(esperado);
  });

  it('si no se sabe cuáles ocultó, falla sin pedirle nada a la función', async () => {
    const { repository, candidatas } = montar(() => Promise.reject(new Error('sin conexión')));
    await expect(candidatas.buscarMas('Q15935')).rejects.toThrow('sin conexión');
    expect(repository.buscarMas).not.toHaveBeenCalled();
  });
});
