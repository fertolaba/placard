import { fotoDeCommons, textoPlano, type ImagenCommons } from './fotoCommons';

const imagen = (meta: Record<string, string>, extra: Partial<ImagenCommons> = {}): ImagenCommons => ({
  mime: 'image/jpeg',
  thumburl: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b1/Foto_%28a%29.jpg/500px-Foto_%28a%29.jpg?utm_source=commons',
  descriptionurl: 'https://commons.wikimedia.org/wiki/File:Foto_(a).jpg',
  extmetadata: Object.fromEntries(Object.entries(meta).map(([clave, value]) => [clave, { value }])),
  ...extra,
});

const CC = {
  Artist: '<a href="//commons.wikimedia.org/wiki/User:Toglenn" title="User:Toglenn">Toglenn</a>',
  LicenseShortName: 'CC BY-SA 4.0',
  LicenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
  AttributionRequired: 'true',
};

describe('fotoDeCommons', () => {
  it('trae la foto con su crédito, sin HTML ni parámetros de seguimiento', () => {
    expect(fotoDeCommons(imagen(CC))).toEqual({
      url: 'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b1/Foto_%28a%29.jpg/500px-Foto_%28a%29.jpg',
      autor: 'Toglenn',
      licencia: 'CC BY-SA 4.0',
      licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
      paginaUrl: 'https://commons.wikimedia.org/wiki/File:Foto_(a).jpg',
    });
  });

  it('sin licencia no hay foto', () => {
    expect(fotoDeCommons(imagen({ ...CC, LicenseShortName: ' ' }))).toBeNull();
    expect(fotoDeCommons(imagen({ Artist: 'Alguien' }))).toBeNull();
    expect(fotoDeCommons(undefined)).toBeNull();
  });

  it('si la licencia obliga a nombrar al autor y no se sabe quién es, no hay foto', () => {
    expect(fotoDeCommons(imagen({ ...CC, Artist: '<span></span>' }))).toBeNull();
    expect(fotoDeCommons(imagen({ LicenseShortName: 'CC BY 3.0' }))).toBeNull(); // no lo aclara: se toma como que sí
  });

  it('el dominio público va sin link de licencia y puede ir sin autor', () => {
    expect(fotoDeCommons(imagen({ LicenseShortName: 'Public domain', AttributionRequired: 'false' }))).toMatchObject({
      autor: null,
      licencia: 'Public domain',
      licenciaUrl: null,
      paginaUrl: 'https://commons.wikimedia.org/wiki/File:Foto_(a).jpg',
    });
  });

  it('solo imágenes y solo de Wikimedia por https', () => {
    expect(fotoDeCommons(imagen(CC, { mime: 'video/webm' }))).toBeNull();
    expect(fotoDeCommons(imagen(CC, { thumburl: 'https://wikimedia.org.malo.com/a.jpg' }))).toBeNull();
    expect(fotoDeCommons(imagen(CC, { thumburl: 'javascript:alert(1)' }))).toBeNull();
    expect(fotoDeCommons(imagen({ ...CC, LicenseUrl: 'javascript:alert(1)' }))?.licenciaUrl).toBeNull();
    expect(fotoDeCommons(imagen({ ...CC, LicenseUrl: 'http://creativecommons.org/licenses/by/2.0/' }))?.licenciaUrl).toBe(
      'https://creativecommons.org/licenses/by/2.0/',
    );
  });
});

describe('textoPlano', () => {
  it('deja el texto que se ve, en una línea', () => {
    expect(textoPlano('<p>Ana &amp; Luis</p>\n<br/>Estudio&nbsp;&#8220;Sur&#x201D;', 100)).toBe('Ana & Luis Estudio “Sur”');
    expect(textoPlano('Unknown author<span style="display: none;">Unknown author</span>', 100)).toBe('Unknown author');
    expect(textoPlano('&amp;lt;b&amp;gt;', 100)).toBe('&lt;b&gt;'); // no se decodifica dos veces
    expect(textoPlano('a'.repeat(50), 10)).toBe(`${'a'.repeat(9)}…`);
    expect(textoPlano(undefined, 10)).toBe('');
  });

  it('saca la aclaración que Commons agrega cuando dedujo el autor', () => {
    const autor = 'No machine-readable author provided. <a href="#">Maria lo sposo</a> assumed (based on copyright claims).';
    expect(fotoDeCommons(imagen({ ...CC, Artist: autor }))?.autor).toBe('Maria lo sposo');
  });
});
