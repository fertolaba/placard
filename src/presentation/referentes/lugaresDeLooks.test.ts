import type { LookReferente } from '../../domain/entities/Referente';
import {
  fallo,
  lugaresDeLooks,
  ocultar,
  reintentarCaidas,
  SIN_HISTORIAL,
  sirveEnElCuadro,
  volverAMostrar,
  type HistorialDeLooks,
} from './lugaresDeLooks';

const look = (numero: number): LookReferente => ({
  url: `f${numero}`,
  miniatura: `https://encrypted-tbn0.gstatic.com/${numero}`,
  paginaUrl: `https://www.pinterest.com/pin/${numero}`,
  sitio: 'Pinterest',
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

describe('si una imagen sirve en la tarjeta', () => {
  const TARJETA = { ancho: 220, alto: 290 };
  const miniatura = (ancho: number, alto: number, densidad: number) => sirveEnElCuadro('miniatura', { ancho, alto }, TARJETA, densidad);
  const original = (ancho: number, alto: number) => sirveEnElCuadro('original', { ancho, alto }, TARJETA, 3);

  it('la miniatura se usa solo si se ve nítida', () => {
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
