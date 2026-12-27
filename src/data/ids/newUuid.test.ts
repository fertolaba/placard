import { fallbackUuid, newUuid } from './newUuid';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('ids de eventos', () => {
  it('son uuid v4 en minúsculas (la columna id de outfit_feedback es uuid) y no se repiten', () => {
    const ids = Array.from({ length: 50 }, newUuid);
    for (const id of ids) expect(id).toMatch(UUID_V4);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('el de respaldo también es un uuid v4 válido', () => {
    expect(fallbackUuid(() => 0)).toMatch(UUID_V4);
    expect(fallbackUuid(() => 0.999)).toMatch(UUID_V4);
    expect(fallbackUuid()).toMatch(UUID_V4);
  });
});
