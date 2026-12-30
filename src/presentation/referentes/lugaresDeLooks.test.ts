import type { LookReferente } from '../../domain/entities/Referente';
import {
  direccionDe,
  fallo,
  imagenesDelVisor,
  lugaresDeLooks,
  ocultar,
  primeraVersion,
  reintentarCaidas,
  SIN_HISTORIAL,
  sirveEnElCuadro,
  versionQueSigue,
  volverAMostrar,
  type HistorialDeLooks,
} from './lugaresDeLooks';

const look = (numero: number): LookReferente => ({
  url: `f${numero}`,
  miniatura: `https://encrypted-tbn0.gstatic.com/${numero}`,
  paginaUrl: `https://www.pinterest.com/pin/${numero}`,
  sitio: 'Pinterest',
});
/** Como los deja el buscador de Pinterest. */
const pin = (numero: number): LookReferente => ({
  ...look(numero),
  url: `https://i.pinimg.com/originals/ab/cd/ef/${numero}.png`,
  miniatura: `https://i.pinimg.com/236x/ab/cd/ef/${numero}.jpg`,
});
const DOCE = Array.from({ length: 12 }, (_, index) => look(index + 1));
const urls = (historial: HistorialDeLooks, looks = DOCE) => lugaresDeLooks(looks, historial).lugares.map(({ look: { url } }) => url);
/** No carga ni la original ni la miniatura. */
const caer = (historial: HistorialDeLooks, url: string) => fallo(fallo(historial, url, 'original'), url, 'miniatura');

describe('qué foto va en cada lugar', () => {
  it('se ven 6 y las demás quedan de reserva', () => {
    expect(urls(SIN_HISTORIAL)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(urls(SIN_HISTORIAL, DOCE.slice(0, 4))).toEqual(['f1', 'f2', 'f3', 'f4']);
    expect(lugaresDeLooks([], SIN_HISTORIAL)).toEqual({ lugares: [], todasCaidas: false });
  });

  it('imagen caída: entra la siguiente, en el mismo lugar', () => {
    const unaCaida = caer(SIN_HISTORIAL, 'f3');
    expect(urls(unaCaida)).toEqual(['f1', 'f2', 'f7', 'f4', 'f5', 'f6']);
    // Después se cae una de antes: la que ya había entrado no se mueve.
    const dosCaidas = caer(unaCaida, 'f1');
    expect(urls(dosCaidas)).toEqual(['f8', 'f2', 'f7', 'f4', 'f5', 'f6']);
    expect(urls(caer(dosCaidas, 'f7'))).toEqual(['f8', 'f2', 'f9', 'f4', 'f5', 'f6']); // también se puede caer un reemplazo
  });

  it('antes de cambiarla se prueba su miniatura', () => {
    const sinOriginal = fallo(SIN_HISTORIAL, 'f2', 'original');
    expect(urls(sinOriginal)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(lugaresDeLooks(DOCE, sinOriginal).lugares.map(({ version }) => version)).toEqual([
      'original',
      'miniatura',
      'original',
      'original',
      'original',
      'original',
    ]);
    expect(fallo(sinOriginal, 'f2', 'original')).toBe(sinOriginal); // el mismo aviso dos veces no la saca
  });

  it('sin reserva quedan las que cargan', () => {
    expect(urls(caer(SIN_HISTORIAL, 'f2'), DOCE.slice(0, 3))).toEqual(['f1', 'f3']);
  });

  it('las que se cayeron en otra lista de la misma ficha no cuentan', () => {
    // El historial es uno solo para los looks de todos y los de la versión personal.
    const historial = caer(ocultar(SIN_HISTORIAL, 'f1'), 'f9');
    expect(lugaresDeLooks([look(1)], historial)).toEqual({ lugares: [], todasCaidas: false });
    expect(lugaresDeLooks([look(9)], historial)).toEqual({ lugares: [], todasCaidas: true });
  });

  it('ocultar: entra la siguiente; si falla, vuelve a su lugar', () => {
    const oculta = ocultar(SIN_HISTORIAL, 'f2');
    expect(urls(oculta)).toEqual(['f1', 'f7', 'f3', 'f4', 'f5', 'f6']);
    expect(urls(volverAMostrar(oculta, 'f2'))).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    // Aunque en el medio se haya caído la que la reemplazaba: esa no vuelve a entrar.
    const conReemplazoCaido = volverAMostrar(caer(oculta, 'f7'), 'f2');
    expect(urls(conReemplazoCaido)).toEqual(['f1', 'f2', 'f3', 'f4', 'f5', 'f6']);
    expect(urls(caer(conReemplazoCaido, 'f4'))).toEqual(['f1', 'f2', 'f3', 'f8', 'f5', 'f6']);
  });

  it('si se cayeron todas, se puede reintentar', () => {
    const todas = DOCE.reduce((historial, { url }) => caer(historial, url), ocultar(SIN_HISTORIAL, 'f1'));
    expect(lugaresDeLooks(DOCE, todas)).toEqual({ lugares: [], todasCaidas: true });
    expect(urls(reintentarCaidas(todas))).toEqual(['f7', 'f2', 'f3', 'f4', 'f5', 'f6']); // la oculta sigue oculta
    expect(lugaresDeLooks(DOCE, reintentarCaidas(todas)).lugares.every(({ version }) => version === 'original')).toBe(true);
  });

  it('si las ocultó todas, no hay nada para reintentar', () => {
    const todas = DOCE.reduce((historial, { url }) => ocultar(historial, url), SIN_HISTORIAL);
    expect(lugaresDeLooks(DOCE, todas)).toEqual({ lugares: [], todasCaidas: false });
  });
});

describe('las imágenes de un pin', () => {
  it('primero la mediana, después la original y al final la miniatura', () => {
    let historial = SIN_HISTORIAL;
    const vistas: string[] = [];
    while (vistas.length < 3) {
      const [{ version }] = lugaresDeLooks([pin(1)], historial).lugares;
      vistas.push(direccionDe(pin(1), version));
      historial = fallo(historial, pin(1).url, version);
    }
    expect(vistas).toEqual([
      'https://i.pinimg.com/736x/ab/cd/ef/1.jpg',
      'https://i.pinimg.com/originals/ab/cd/ef/1.png',
      'https://i.pinimg.com/236x/ab/cd/ef/1.jpg',
    ]);
    expect(lugaresDeLooks([pin(1)], historial)).toEqual({ lugares: [], todasCaidas: true });
    expect(lugaresDeLooks([pin(1)], reintentarCaidas(historial)).lugares).toEqual([{ look: pin(1), version: 'mediana' }]);
  });

  it('a pantalla completa va la original, con la de la tarjeta por si no carga; una que ya falló no se prueba de nuevo', () => {
    const [mediana, chica] = ['736x', '236x'].map((tamanio) => ({ uri: `https://i.pinimg.com/${tamanio}/ab/cd/ef/1.jpg` }));
    expect(imagenesDelVisor(pin(1), 'mediana')).toEqual({ source: { uri: pin(1).url }, mientras: mediana });
    expect(imagenesDelVisor(pin(1), 'miniatura')).toEqual({ source: chica });
    expect(imagenesDelVisor(look(1), 'original')).toEqual({ source: { uri: 'f1' } });
  });

  it('que falle la de uno no cambia la de los demás, y el mismo aviso dos veces no saltea ninguna', () => {
    const historial = fallo(fallo(SIN_HISTORIAL, pin(2).url, 'mediana'), pin(2).url, 'mediana');
    expect(lugaresDeLooks([pin(1), pin(2), look(3)], historial).lugares.map(({ version }) => version)).toEqual(['mediana', 'original', 'original']);
  });

  it('solo hay mediana si la miniatura es la de Pinterest, en su servidor', () => {
    expect(primeraVersion(pin(1))).toBe('mediana');
    for (const miniatura of [
      'https://encrypted-tbn0.gstatic.com/images?q=tbn:1',
      'https://i.pinimg.com/474x/ab/cd/ef/1.jpg',
      'https://i.pinimg.com.otro.com/236x/ab/cd/ef/1.jpg',
      'https://otro.com/i.pinimg.com/236x/1.jpg',
    ]) {
      expect(primeraVersion({ ...pin(1), miniatura })).toBe('original');
      expect(versionQueSigue({ ...pin(1), miniatura }, 'original')).toBe('miniatura');
    }
  });
});

describe('si una imagen sirve en la tarjeta', () => {
  const TARJETA = { ancho: 220, alto: 290 };
  const miniatura = (ancho: number, alto: number, densidad: number) => sirveEnElCuadro(look(1), 'miniatura', { ancho, alto }, TARJETA, densidad);
  const original = (ancho: number, alto: number) => sirveEnElCuadro(look(1), 'original', { ancho, alto }, TARJETA, 3);
  const dePinterest = (version: 'mediana' | 'miniatura', ancho: number, alto: number) => sirveEnElCuadro(pin(1), version, { ancho, alto }, TARJETA, 3);

  it('la mediana y la miniatura de Pinterest se muestran, salvo que sean diminutas', () => {
    expect(dePinterest('mediana', 736, 1104)).toBe(true);
    expect(dePinterest('miniatura', 236, 354)).toBe(true); // es lo último que queda de una foto elegida
    expect(dePinterest('mediana', 1, 1)).toBe(false);
    expect(dePinterest('miniatura', 60, 60)).toBe(false);
  });

  it('la miniatura de Google se usa solo si se ve nítida', () => {
    expect(miniatura(183, 275, 1)).toBe(true); // la de Google, en una compu común
    expect(miniatura(183, 275, 2)).toBe(false); // en un iPhone se vería borrosa
    expect(miniatura(183, 275, 3)).toBe(false);
    expect(miniatura(400, 600, 2)).toBe(true);
    expect(miniatura(400, 600, 3)).toBe(true); // con 2 píxeles por punto ya se ve bien
  });

  it('una original diminuta no es la foto', () => {
    expect(original(400, 600)).toBe(true);
    expect(original(640, 480)).toBe(true);
    expect(original(161, 81)).toBe(false); // "imagen no disponible"
    expect(original(48, 48)).toBe(false);
    expect(original(0, 0)).toBe(false);
  });
});
