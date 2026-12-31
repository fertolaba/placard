import { PRENDAS_DE_FOTOS } from '../../data/seed/prendasDeFotos';
import { fotoDelProyecto } from '../../domain/entities/PrendaDeFoto';
import type { LookReferente } from '../../domain/entities/Referente';
import { esIdDeFoto, idDeFoto } from '../../domain/services/idDeFoto';
import type { EstadoFotosPropias } from '../state/fotosPropias';
import type { EstadoLooks } from '../state/looksReferente';
import { vistaDeLooks } from './carruselLooks';
import { buscarFoto, fotosDeLaFicha, fuentesDe, idParaMirar, prendasALaVista } from './fotosDeLaFicha';

const look = (nombre: string): LookReferente => ({
  url: `https://revista.com/${nombre}.jpg`,
  miniatura: `https://encrypted-tbn0.gstatic.com/${nombre}`,
  paginaUrl: `https://revista.com/${nombre}`,
  sitio: 'Revista',
});
const NO_HAY: Omit<EstadoLooks, 'ficha'> = { cargando: false, reintentando: false, falla: null, lugares: [], todasCaidas: false };
const deLaWeb = (...nombres: string[]) => ({ ...NO_HAY, lugares: nombres.map((nombre) => ({ look: look(nombre), version: 'original' as const })) });
const propias = (...claves: string[]): EstadoFotosPropias => ({
  fase: 'lista',
  fotos: claves.map((clave) => ({ clave, uri: `https://fotos/${clave}?firma=1`, foto: { id: clave, referenteId: 'Q1', uri: `https://fotos/${clave}?firma=1` } })),
});
const SIN_PROYECTO = { looks: [], lookThumbs: [] };
const ROCKY = { looks: [1, 2, 3], lookThumbs: [{ source: 11 }, { source: 12 }, { source: 13 }] };

const DEL_PROYECTO = fotosDeLaFicha(vistaDeLooks({ propias: propias('a', 'b'), proyecto: ROCKY, web: NO_HAY }));
const DE_LA_WEB = fotosDeLaFicha(vistaDeLooks({ propias: propias('a'), proyecto: SIN_PROYECTO, web: deLaWeb('uno', 'dos') }));
const YA_LLEGO_TODO = { propias: false, web: false };

describe('las fotos de la ficha', () => {
  it('cada una tiene una clave que se puede poner en la ruta, sin su dirección', () => {
    expect(DEL_PROYECTO.map(({ clave }) => clave)).toEqual(['propia-a', 'propia-b', fotoDelProyecto(0), fotoDelProyecto(1), fotoDelProyecto(2)]);
    expect(DE_LA_WEB.map(({ clave }) => clave)).toEqual(['propia-a', idDeFoto(look('uno').url), idDeFoto(look('dos').url)]);
    expect(DE_LA_WEB.slice(1).every(({ clave }) => esIdDeFoto(clave))).toBe(true);
  });

  it('"Look 1 de 3" cuenta solo las del referente; las propias van aparte', () => {
    expect(DEL_PROYECTO.map(({ lugar }) => lugar)).toEqual(['Tu foto 1 de 2', 'Tu foto 2 de 2', 'Look 1 de 3', 'Look 2 de 3', 'Look 3 de 3']);
  });

  it('las tarjetas que no son fotos no cuentan', () => {
    const cargando = vistaDeLooks({ propias: propias(), proyecto: SIN_PROYECTO, web: { ...NO_HAY, cargando: true } });
    expect(fotosDeLaFicha(cargando)).toEqual([]);
    expect(fotosDeLaFicha({ tipo: 'vacia' })).toEqual([]);
  });

  it('con la clave se vuelve a la misma foto', () => {
    for (const foto of [...DEL_PROYECTO, ...DE_LA_WEB]) {
      const fotos = DEL_PROYECTO.includes(foto) ? DEL_PROYECTO : DE_LA_WEB;
      expect(buscarFoto(fotos, foto.clave, YA_LLEGO_TODO)).toEqual({ estado: 'lista', foto });
    }
  });

  it('si no está, se espera solo mientras están llegando las de su tipo', () => {
    const oculta = idDeFoto(look('oculta').url);
    expect(buscarFoto(DE_LA_WEB, oculta, YA_LLEGO_TODO)).toEqual({ estado: 'no-esta' });
    expect(buscarFoto(DE_LA_WEB, oculta, { propias: true, web: false })).toEqual({ estado: 'no-esta' });
    expect(buscarFoto(DE_LA_WEB, oculta, { propias: false, web: true })).toEqual({ estado: 'cargando' });
    expect(buscarFoto(DE_LA_WEB, 'propia-z', { propias: true, web: false })).toEqual({ estado: 'cargando' });
    expect(buscarFoto(DE_LA_WEB, '', YA_LLEGO_TODO)).toEqual({ estado: 'no-esta' });
  });
});

describe('qué fotos se analizan', () => {
  it('las que sumó la cuenta, no', () => {
    expect(DEL_PROYECTO.map(idParaMirar)).toEqual([null, null, fotoDelProyecto(0), fotoDelProyecto(1), fotoDelProyecto(2)]);
    expect(idParaMirar(null)).toBeNull();
  });

  it('para comparar valen solo las que están a la vista y ya se analizaron', () => {
    const [una] = PRENDAS_DE_FOTOS.drake;
    const analizadas = new Map([
      [idDeFoto(look('uno').url), una],
      [idDeFoto(look('oculta').url), una],
      ['propia-a', una],
    ]);
    expect([...prendasALaVista(DE_LA_WEB, analizadas).keys()]).toEqual([idDeFoto(look('uno').url)]);
  });
});

describe('las imágenes de una foto', () => {
  it('una propia usa su id para la caché: la dirección firmada cambia', () => {
    expect(fuentesDe(DE_LA_WEB[0].tarjeta).source).toEqual({ uri: 'https://fotos/a?firma=1', cacheKey: 'a' });
  });

  it('una de la app se ve entera, con su recorte desenfocado alrededor', () => {
    expect(fuentesDe(DEL_PROYECTO[2].tarjeta)).toEqual({ fondo: 11, source: 1, grande: null, pesada: false });
  });

  it('una de Pinterest empieza por la que ya se vio en la tarjeta y encima va la original', () => {
    const pin: LookReferente = { ...look('pin'), url: 'https://i.pinimg.com/originals/pin.jpg', miniatura: 'https://i.pinimg.com/236x/pin.jpg' };
    expect(fuentesDe({ tipo: 'web', clave: pin.url, look: pin, version: 'mediana' })).toEqual({
      fondo: { uri: pin.miniatura },
      source: { uri: 'https://i.pinimg.com/736x/pin.jpg' },
      grande: { uri: pin.url },
      pesada: true,
    });
    expect(fuentesDe({ tipo: 'web', clave: pin.url, look: pin, version: 'original' }).grande).toBeNull();
  });
});
