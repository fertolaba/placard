import { armarLookInspirado } from './armarLookInspirado';

describe('armar un look inspirado', () => {
  const adonde = (referente: Parameters<typeof armarLookInspirado>[1]) => {
    const navigate = jest.fn();
    armarLookInspirado({ navigate }, referente);
    return navigate.mock.calls[0][0];
  };

  it('abre Outfits con su estilo y el referente', () => {
    expect(adonde({ id: 'drake', estilo: 'Streetwear' })).toEqual({ pathname: '/outfits', params: { estilo: 'streetwear', referente: 'drake' } });
  });

  it('sin un estilo equivalente, o sin saber quién es, abre Outfits como siempre', () => {
    expect(adonde({ id: 'x', estilo: 'Minimal' })).toEqual({ pathname: '/outfits', params: {} });
    expect(adonde(null)).toEqual({ pathname: '/outfits', params: {} });
  });
});
