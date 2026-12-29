import type { LookReferente } from '../../domain/entities/Referente';
import type { EstadoFotosPropias } from '../state/fotosPropias';
import { vistaDeLooks } from './carruselLooks';
import type { LookEnSuLugar } from './lugaresDeLooks';

const look = (nombre: string): LookReferente => ({
  url: `https://i.pinimg.com/${nombre}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/${nombre}`,
  paginaUrl: `https://www.pinterest.com/pin/${nombre}`,
  sitio: 'Pinterest',
});
const enSuLugar = (nombre: string): LookEnSuLugar => ({ look: look(nombre), version: 'original' });

const propias = (fase: EstadoFotosPropias['fase'], ...uris: string[]): EstadoFotosPropias => ({
  fase,
  fotos: uris.map((uri) => ({ clave: uri, uri, foto: null })),
});
const ROCKY = { looks: [1, 2], lookThumbs: [{ source: 11 }, { source: 12 }] };
const SIN_FOTOS = { looks: [], lookThumbs: [] };
const LLEGARON = { cargando: false, lugares: [enSuLugar('uno'), enSuLugar('dos')], todasCaidas: false };
const NO_HAY = { cargando: false, lugares: [], todasCaidas: false };
const EN_CAMINO = { cargando: true, lugares: [], todasCaidas: false };
const SE_CAYERON = { cargando: false, lugares: [], todasCaidas: true };

const tipos = (vista: ReturnType<typeof vistaDeLooks>) => (vista.tipo === 'carrusel' ? vista.tarjetas.map(({ tipo }) => tipo) : vista.tipo);

describe('qué se ve en Looks', () => {
  it('las propias van primero y la tarjeta de sumar, al final', () => {
    expect(tipos(vistaDeLooks({ propias: propias('lista', 'a'), proyecto: ROCKY, web: NO_HAY }))).toEqual(['propia', 'proyecto', 'proyecto', 'sumar']);
    expect(tipos(vistaDeLooks({ propias: propias('lista', 'a', 'b'), proyecto: SIN_FOTOS, web: LLEGARON }))).toEqual([
      'propia',
      'propia',
      'web',
      'web',
      'sumar',
    ]);
  });

  it('sin fotos de nadie queda solo la tarjeta de sumar', () => {
    expect(vistaDeLooks({ propias: propias('lista'), proyecto: SIN_FOTOS, web: NO_HAY })).toEqual({ tipo: 'vacia' });
    expect(vistaDeLooks({ propias: propias('falla'), proyecto: SIN_FOTOS, web: NO_HAY })).toEqual({ tipo: 'vacia' });
  });

  it('mientras se buscan las de la web hay tarjetas en espera, después de las propias', () => {
    expect(tipos(vistaDeLooks({ propias: propias('lista', 'a'), proyecto: SIN_FOTOS, web: EN_CAMINO }))).toEqual([
      'propia',
      'espera',
      'espera',
      'espera',
      'sumar',
    ]);
  });

  it('si no cargó ninguna, la sección no queda vacía: ofrece reintentar', () => {
    expect(tipos(vistaDeLooks({ propias: propias('lista'), proyecto: SIN_FOTOS, web: SE_CAYERON }))).toEqual(['caidas', 'sumar']);
    expect(tipos(vistaDeLooks({ propias: propias('lista', 'a'), proyecto: SIN_FOTOS, web: SE_CAYERON }))).toEqual(['propia', 'caidas', 'sumar']);
    expect(tipos(vistaDeLooks({ propias: propias('no-disponible'), proyecto: SIN_FOTOS, web: SE_CAYERON }))).toEqual(['caidas']);
  });

  it('sin el SQL todo queda como antes: Rocky con su carrusel y, sin fotos, ninguna sección', () => {
    const sinSql = propias('no-disponible');
    expect(tipos(vistaDeLooks({ propias: sinSql, proyecto: ROCKY, web: NO_HAY }))).toEqual(['proyecto', 'proyecto']);
    expect(tipos(vistaDeLooks({ propias: sinSql, proyecto: SIN_FOTOS, web: EN_CAMINO }))).toBe('nada');
    expect(tipos(vistaDeLooks({ propias: sinSql, proyecto: SIN_FOTOS, web: NO_HAY }))).toBe('nada');
    expect(tipos(vistaDeLooks({ propias: sinSql, proyecto: SIN_FOTOS, web: LLEGARON }))).toEqual(['web', 'web']);
  });

  it('las de Rocky se ven sin esperar a las propias', () => {
    expect(tipos(vistaDeLooks({ propias: propias('cargando'), proyecto: ROCKY, web: NO_HAY }))).toEqual(['proyecto', 'proyecto']);
  });

  it('en el visor va la foto original', () => {
    const vista = vistaDeLooks({ propias: propias('no-disponible'), proyecto: { looks: [1], lookThumbs: ROCKY.lookThumbs }, web: NO_HAY });
    expect(vista.tipo === 'carrusel' && vista.tarjetas.map((tarjeta) => tarjeta.tipo === 'proyecto' && tarjeta.original)).toEqual([1, 12]);
  });
});
