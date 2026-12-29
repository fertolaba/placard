import { creditoDeFoto, enlaceSeguro, fotoDeParametro } from './fotoReferente';

const PAGINA = 'https://commons.wikimedia.org/wiki/File:Foto.jpg';
const foto = {
  url: 'https://upload.wikimedia.org/foto.jpg',
  autor: 'Toglenn',
  licencia: 'CC BY-SA 4.0',
  licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
  paginaUrl: PAGINA,
};

describe('foto y crédito de un referente', () => {
  it('el autor lleva a la página de la foto y la licencia, a su texto', () => {
    expect(creditoDeFoto(foto)).toEqual({
      autor: 'Toglenn',
      autorUrl: PAGINA,
      licencia: 'CC BY-SA 4.0',
      licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    });
  });

  it('sin autor ni link de licencia, nombra a Wikimedia Commons y lleva a la página de la foto', () => {
    expect(creditoDeFoto({ ...foto, autor: null, licencia: 'Public domain', licenciaUrl: null })).toEqual({
      autor: 'Wikimedia Commons',
      autorUrl: PAGINA,
      licencia: 'Dominio público',
      licenciaUrl: PAGINA,
    });
  });

  it('solo se abren direcciones https', () => {
    expect(enlaceSeguro(PAGINA)).toBe(PAGINA);
    for (const url of ['http://ejemplo.com', 'javascript:alert(1)', 'pilchapp://perfil', '', null]) expect(enlaceSeguro(url)).toBeNull();
  });

  it('la foto que llega por la ruta solo vale si es de Wikimedia', () => {
    expect(fotoDeParametro(foto.url)).toBe(foto.url);
    for (const otra of ['https://ejemplo.com/a.jpg', 'https://wikimedia.org.ejemplo.com/a.jpg', 'http://upload.wikimedia.org/a.jpg', undefined, [foto.url]]) {
      expect(fotoDeParametro(otra)).toBeNull();
    }
  });
});
