import { parseSavedOutfits } from './savedOutfitsStorage';

it('los guardados de antes se leen y se vuelven a escribir byte a byte igual', () => {
  const texto =
    '[{"id":"remera-jean","garmentIds":["remera","jean"],"styleId":null,"title":"Base neutra"},' +
    '{"id":"v","garmentIds":["camisa","jean","zapas"],"styleId":"old-money"},' +
    '{"id":"f","garmentIds":["campera","remera","jean"],"styleId":null,"referente":"Central Cee"}]';
  expect(JSON.stringify(parseSavedOutfits(texto))).toBe(texto);
});

it('uno armado a mano vuelve completo, con su nombre y desde cuándo', () => {
  const propio = { id: 'propio-1', garmentIds: ['remera', 'jean'], styleId: null, title: 'Mío', propioDesde: '2026-12-31T12:00:00.000Z' };
  expect(parseSavedOutfits(JSON.stringify([propio]))).toEqual([propio]);
});

it('los accesorios vuelven, y los dañados se descartan sin perder el outfit', () => {
  const con = { id: 'propio-1', garmentIds: ['remera', 'jean'], styleId: null, propioDesde: '2026-12-31T12:00:00.000Z', accesorioIds: ['gorra'] };
  expect(parseSavedOutfits(JSON.stringify([con]))).toEqual([con]);
  const [mezclados, danados] = parseSavedOutfits(JSON.stringify([{ ...con, accesorioIds: ['gorra', 3] }, { ...con, accesorioIds: 'gorra' }]));
  expect(mezclados.accesorioIds).toEqual(['gorra']);
  expect(danados).not.toHaveProperty('accesorioIds');
});

it('propioDesde solo vale si es texto', () => {
  const [conNumero, conNull] = parseSavedOutfits(
    '[{"id":"a","garmentIds":["t"],"styleId":null,"propioDesde":5},{"id":"b","garmentIds":["t"],"styleId":null,"propioDesde":null}]',
  );
  expect(conNumero).not.toHaveProperty('propioDesde');
  expect(conNull).not.toHaveProperty('propioDesde');
});
