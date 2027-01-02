import type { SavedOutfit } from '../entities/SavedOutfit';
import { GuardarOutfitPropio } from './GuardarOutfitPropio';

const ANTES = '2026-12-01T10:00:00.000Z';
const AHORA = '2026-12-31T12:00:00.000Z';

const delMazo: SavedOutfit = { id: 'remera-jean', garmentIds: ['remera', 'jean'], styleId: null, title: 'Base neutra' };
const deFoto: SavedOutfit = { id: 'f', garmentIds: ['campera', 'remera', 'jean'], styleId: null, referente: 'Central Cee' };
const variante: SavedOutfit = { id: 'v', garmentIds: ['camisa', 'jean', 'zapas'], styleId: 'old-money' };
const propio: SavedOutfit = { id: 'propio-1', garmentIds: ['buzo', 'jean'], styleId: null, title: 'Mío', propioDesde: ANTES };

function preparar(lista: SavedOutfit[]) {
  const repository = { getAll: jest.fn(async () => [...lista]), setAll: jest.fn(async (_: SavedOutfit[]) => undefined) };
  const guardar = new GuardarOutfitPropio(repository, () => 'uuid', () => new Date(AHORA));
  return { guardar, escrito: () => repository.setAll.mock.calls.map(([outfits]) => outfits) };
}

it('uno nuevo va primero, y los que ya estaban quedan igual', async () => {
  const viejos = [delMazo, deFoto, variante, propio];
  const { guardar, escrito } = preparar(viejos);
  const { estado, outfit, lista } = await guardar.execute({ garmentIds: ['buzo', 'bermuda', 'zapas'], nombre: ' Para  el sábado ' });
  expect(estado).toBe('guardado');
  expect(outfit).toEqual({
    id: 'propio-uuid',
    garmentIds: ['buzo', 'bermuda', 'zapas'],
    styleId: null,
    title: 'Para el sábado',
    propioDesde: AHORA,
  });
  expect(lista).toEqual([outfit, ...viejos]);
  expect(escrito()).toEqual([lista]);
  expect(JSON.stringify(escrito()[0].slice(1))).toBe(JSON.stringify(viejos)); // byte a byte
});

it('editar cambia ese, en su lugar y con el mismo id; al cambiar las prendas renueva la fecha', async () => {
  const { guardar, escrito } = preparar([delMazo, propio, variante]);
  const { estado, outfit } = await guardar.execute({ id: 'propio-1', garmentIds: ['buzo', 'bermuda'], nombre: 'Otro' });
  expect(estado).toBe('guardado');
  expect(outfit).toEqual({ id: 'propio-1', garmentIds: ['buzo', 'bermuda'], styleId: null, title: 'Otro', propioDesde: AHORA });
  expect(escrito()).toEqual([[delMazo, outfit, variante]]);
});

it('cambiarle solo el nombre conserva la fecha, aunque una variante tenga las mismas prendas', async () => {
  const igual = { ...variante, garmentIds: propio.garmentIds };
  const { guardar, escrito } = preparar([igual, propio]);
  const { estado } = await guardar.execute({ id: 'propio-1', garmentIds: ['jean', 'buzo'], nombre: 'Otro' });
  expect(estado).toBe('guardado');
  expect(escrito()).toEqual([[igual, { ...propio, garmentIds: ['jean', 'buzo'], title: 'Otro' }]]);
});

it('guarda los accesorios; al editar cambian sin renovar la fecha, y sin mandarlos quedan los que tenía', async () => {
  const { guardar } = preparar([propio]);
  const nuevo = await guardar.execute({ garmentIds: ['buzo', 'bermuda'], nombre: 'Otro', accesorioIds: ['gorra', 'medias'] });
  expect(nuevo.outfit.accesorioIds).toEqual(['gorra', 'medias']);

  const con = { ...propio, accesorioIds: ['gorra'] };
  const editar = (accesorioIds?: string[]) => preparar([con]).guardar.execute({ id: con.id, garmentIds: con.garmentIds, nombre: 'Mío', accesorioIds });
  expect((await editar(['lentes'])).outfit).toEqual({ ...con, accesorioIds: ['lentes'] });
  expect((await editar()).outfit).toEqual(con);
  expect((await editar([])).outfit).toEqual(propio);
});

it.each([
  ['del mazo, en otro orden', delMazo, ['jean', 'remera']],
  ['de una variante', variante, ['zapas', 'camisa', 'jean']],
  ['propio', propio, ['jean', 'buzo']],
])('si ya hay uno %s, devuelve ese y no escribe', async (_, existente, garmentIds) => {
  const { guardar, escrito } = preparar([delMazo, variante, propio]);
  expect(await guardar.execute({ garmentIds, nombre: 'Nuevo' })).toMatchObject({ estado: 'ya-estaba', outfit: existente });
  expect(escrito()).toEqual([]);
});

describe('"Cambiar algo" en uno que no armó la persona', () => {
  const conGorra = { ...delMazo, accesorioIds: ['gorra'] };
  const lista = [propio, conGorra, variante];

  it('con la misma ropa le cambia solo los accesorios, también si se los sacaron todos', async () => {
    const { guardar, escrito } = preparar(lista);
    const pedido = { desde: conGorra.id, garmentIds: ['jean', 'remera'], nombre: 'Otro nombre' };
    const { estado, outfit } = await guardar.execute({ ...pedido, accesorioIds: ['lentes', 'medias'] });
    expect({ estado, outfit }).toEqual({ estado: 'guardado', outfit: { ...conGorra, accesorioIds: ['lentes', 'medias'] } });
    expect(escrito()).toEqual([[propio, outfit, variante]]);

    const sin = await preparar(lista).guardar.execute({ ...pedido, accesorioIds: [] });
    expect(sin.lista).toStrictEqual([propio, delMazo, variante]);
  });

  it('con otra ropa se guarda uno nuevo, y el original queda', async () => {
    const { guardar, escrito } = preparar(lista);
    const { outfit } = await guardar.execute({ desde: conGorra.id, garmentIds: ['remera', 'bermuda'], nombre: 'Verano', accesorioIds: ['gorra'] });
    expect(outfit).toEqual({
      id: 'propio-uuid',
      garmentIds: ['remera', 'bermuda'],
      styleId: null,
      title: 'Verano',
      propioDesde: AHORA,
      accesorioIds: ['gorra'],
    });
    expect(escrito()).toEqual([[outfit, ...lista]]);
  });

  it('si no cambió nada, no escribe; y si hay dos con esa ropa, cambia el que se abrió', async () => {
    const { guardar, escrito } = preparar(lista);
    expect(await guardar.execute({ desde: conGorra.id, garmentIds: conGorra.garmentIds, nombre: '', accesorioIds: ['gorra'] })).toMatchObject({ estado: 'ya-estaba' });
    expect(escrito()).toEqual([]);

    const igual = { ...variante, garmentIds: conGorra.garmentIds };
    const { lista: queda } = await preparar([conGorra, igual]).guardar.execute({ desde: igual.id, garmentIds: igual.garmentIds, nombre: '', accesorioIds: ['bolso'] });
    expect(queda).toEqual([conGorra, { ...igual, accesorioIds: ['bolso'] }]);
  });
});

it('armar de cero una ropa ya guardada le cambia los accesorios si se eligió alguno, y si no se los deja', async () => {
  const conGorra = { ...delMazo, accesorioIds: ['gorra'] };
  const armar = (accesorioIds: string[]) => preparar([conGorra]).guardar.execute({ garmentIds: delMazo.garmentIds, nombre: 'Otro', accesorioIds });
  expect(await armar(['lentes'])).toMatchObject({ estado: 'guardado', lista: [{ ...conGorra, accesorioIds: ['lentes'] }] });
  expect(await armar([])).toEqual({ estado: 'ya-estaba', outfit: conGorra, lista: [conGorra] });
});

it('editar hasta llegar a otro que ya está tampoco escribe', async () => {
  const { guardar, escrito } = preparar([propio, delMazo]);
  expect(await guardar.execute({ id: 'propio-1', garmentIds: ['remera', 'jean'], nombre: 'Mío' })).toMatchObject({ estado: 'ya-estaba', outfit: delMazo });
  expect(escrito()).toEqual([]);
});

it('si borraron el que se editaba, se guarda como nuevo', async () => {
  const { guardar, escrito } = preparar([delMazo]);
  const { estado, outfit } = await guardar.execute({ id: 'propio-1', garmentIds: propio.garmentIds, nombre: 'Mío' });
  expect(estado).toBe('guardado');
  expect(outfit).toEqual({ ...propio, id: 'propio-uuid', propioDesde: AHORA });
  expect(escrito()).toEqual([[outfit, delMazo]]);
});

it('nunca pisa uno que no armó la persona', async () => {
  const { guardar, escrito } = preparar([delMazo]);
  const { outfit } = await guardar.execute({ id: delMazo.id, garmentIds: ['buzo', 'jean'], nombre: 'Mío' });
  expect(outfit.id).toBe('propio-uuid');
  expect(escrito()).toEqual([[outfit, delMazo]]);
});

it('sin nombre, el que se edita conserva el suyo y uno nuevo queda sin título', async () => {
  const { guardar } = preparar([propio]);
  expect((await guardar.execute({ id: 'propio-1', garmentIds: ['buzo', 'bermuda'], nombre: '  ' })).outfit.title).toBe('Mío');
  expect((await guardar.execute({ garmentIds: ['camisa', 'bermuda'], nombre: '  ' })).outfit).not.toHaveProperty('title');
});

it('si no se puede escribir, el error llega a quien lo pidió', async () => {
  const guardar = new GuardarOutfitPropio({ getAll: async () => [], setAll: async () => Promise.reject(new Error('disco lleno')) }, () => 'uuid');
  await expect(guardar.execute({ garmentIds: ['buzo', 'jean'], nombre: 'Mío' })).rejects.toThrow('disco lleno');
});
