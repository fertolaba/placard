import type { LookReferente } from '../../domain/entities/Referente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import type { EstadoFotosPropias } from '../state/fotosPropias';
import type { EstadoLooks } from '../state/looksReferente';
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
const NO_HAY: Omit<EstadoLooks, 'ficha'> = { cargando: false, reintentando: false, falla: null, lugares: [], todasCaidas: false };
const LLEGARON = { ...NO_HAY, lugares: [enSuLugar('uno'), enSuLugar('dos')] };
const EN_CAMINO = { ...NO_HAY, cargando: true };
const REINTENTANDO = { ...EN_CAMINO, reintentando: true };
const SE_CAYERON = { ...NO_HAY, todasCaidas: true };
const fallaron = (motivo: MotivoReferentes) => ({ ...NO_HAY, falla: { motivo, proximoIntento: null } });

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

  it('si no se pudieron traer, no queda como si no hubiera: ofrece reintentar, además de sumar', () => {
    expect(tipos(vistaDeLooks({ propias: propias('lista'), proyecto: SIN_FOTOS, web: fallaron('error') }))).toEqual(['caidas', 'sumar']);
    expect(tipos(vistaDeLooks({ propias: propias('lista', 'a'), proyecto: SIN_FOTOS, web: fallaron('error') }))).toEqual(['propia', 'caidas', 'sumar']);
    expect(tipos(vistaDeLooks({ propias: propias('no-disponible'), proyecto: SIN_FOTOS, web: fallaron('error') }))).toEqual(['caidas']);
  });

  it('manda a revisar internet solo si no cargaron las imágenes o no hay conexión', () => {
    const revisar = (web: Omit<EstadoLooks, 'ficha'>) => {
      const vista = vistaDeLooks({ propias: propias('lista'), proyecto: SIN_FOTOS, web });
      return vista.tipo === 'carrusel' && vista.tarjetas.map((tarjeta) => tarjeta.tipo === 'caidas' && tarjeta.revisarInternet)[0];
    };
    expect(revisar(SE_CAYERON)).toBe(true);
    expect(revisar(fallaron('sin-conexion'))).toBe(true);
    expect(revisar(fallaron('error'))).toBe(false);
  });

  it('mientras se reintenta se ve la espera, también si no se pueden sumar fotos', () => {
    const espera = ['espera', 'espera', 'espera'];
    expect(tipos(vistaDeLooks({ propias: propias('lista'), proyecto: SIN_FOTOS, web: REINTENTANDO }))).toEqual([...espera, 'sumar']);
    expect(tipos(vistaDeLooks({ propias: propias('no-disponible'), proyecto: SIN_FOTOS, web: REINTENTANDO }))).toEqual(espera);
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
