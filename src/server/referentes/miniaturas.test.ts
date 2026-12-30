import { bajarMiniaturas, MAX_BYTES_MINIATURA } from './miniaturas';
import { esMiniaturaDeSerpApi } from './serpApi';
import { respuestaDeImagen, type ImagenDePrueba } from './testing/fotosDePrueba';

const PROPIA = 'https://encrypted-tbn0.gstatic.com/images?q=tbn:1';
const esPropia = (url: string) => url.startsWith('https://encrypted-tbn0.gstatic.com/');

/** Baja una sola imagen de un servidor que contesta eso. */
async function bajar(imagen: ImagenDePrueba) {
  const { respuesta, lectura } = respuestaDeImagen(imagen);
  const [miniatura] = await bajarMiniaturas([PROPIA], { esPropia, quedanMs: 10_000, fetchImpl: (async () => respuesta) as typeof fetch });
  return { miniatura, lectura };
}

describe('bajarMiniaturas', () => {
  it('las devuelve en base64, en el mismo orden, y la que falla queda en null sin frenar a las demás', async () => {
    const fetchImpl = (async (url: string) => {
      if (url.endsWith('2')) throw new TypeError('fetch failed');
      return respuestaDeImagen({ partes: [new Uint8Array([Number(url.slice(-1))]), new Uint8Array([255])] }).respuesta;
    }) as typeof fetch;
    const urls = [1, 2, 3].map((n) => `https://encrypted-tbn0.gstatic.com/${n}`);
    expect(await bajarMiniaturas(urls, { esPropia, quedanMs: 10_000, fetchImpl })).toEqual([
      { mime: 'image/jpeg', base64: Buffer.from([1, 255]).toString('base64') },
      null,
      { mime: 'image/jpeg', base64: Buffer.from([3, 255]).toString('base64') },
    ]);
  });

  it('una imagen grande se pasa entera a base64', async () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => i % 256);
    expect((await bajar({ partes: [bytes] })).miniatura?.base64).toBe(Buffer.from(bytes).toString('base64'));
  });

  it('una miniatura de otro dominio no se descarga', async () => {
    const fetchImpl = jest.fn();
    expect(await bajarMiniaturas(['https://otro.com/a.jpg', 'http://169.254.169.254/'], { esPropia, quedanMs: 10_000, fetchImpl })).toEqual([null, null]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  describe('si redirige', () => {
    /** El primer pedido redirige a `destino`; los demás, también, si `siempre`. */
    async function bajarConRedireccion(destino: string, siempre = false) {
      const pedidos: { url: string; redirect?: string }[] = [];
      const fetchImpl = (async (url: string, init?: RequestInit) => {
        pedidos.push({ url, redirect: init?.redirect });
        if (pedidos.length > 1 && !siempre) return respuestaDeImagen().respuesta;
        if (init?.redirect === 'error') throw new TypeError('unexpected redirect');
        return { ok: false, status: 302, headers: new Headers({ location: destino }), body: null };
      }) as unknown as typeof fetch;
      const [miniatura] = await bajarMiniaturas([PROPIA], { esPropia, quedanMs: 10_000, fetchImpl });
      return { miniatura, pedidos };
    }

    it.each(['https://otro.com/a.jpg', 'http://169.254.169.254/', 'http://encrypted-tbn0.gstatic.com/a.jpg'])('a %s no se descarga', async (destino) => {
      const { miniatura, pedidos } = await bajarConRedireccion(destino);
      expect(miniatura).toBeNull();
      expect(pedidos).toHaveLength(1); // ni se lo toca
    });

    it('la de Pinterest no se sigue a ningún otro servidor suyo', async () => {
      const pedidos: string[] = [];
      const fetchImpl = (async (url: string) => {
        pedidos.push(url);
        return { ok: false, status: 302, headers: new Headers({ location: 'https://www.pinterest.com/236x/1.jpg' }), body: null };
      }) as unknown as typeof fetch;
      const dePinterest = 'https://i.pinimg.com/236x/ab/cd/ef/1.jpg';
      expect(await bajarMiniaturas([dePinterest], { esPropia: esMiniaturaDeSerpApi, quedanMs: 10_000, fetchImpl })).toEqual([null]);
      expect(pedidos).toEqual([dePinterest]);
    });

    it('a otro servidor permitido se sigue una sola vez', async () => {
      const { miniatura, pedidos } = await bajarConRedireccion('/imagen.jpg');
      expect(miniatura).not.toBeNull();
      expect(pedidos).toEqual([
        { url: PROPIA, redirect: 'manual' },
        { url: 'https://encrypted-tbn0.gstatic.com/imagen.jpg', redirect: 'error' },
      ]);
      expect((await bajarConRedireccion('/imagen.jpg', true)).miniatura).toBeNull();
    });
  });

  it('una miniatura pesada no se descarga: ni la que lo anuncia ni la que se pasa por el camino', async () => {
    const anunciada = await bajar({ anuncia: MAX_BYTES_MINIATURA + 1 });
    expect(anunciada.miniatura).toBeNull();
    expect(anunciada.lectura.leidas).toBe(0);

    const parte = new Uint8Array(MAX_BYTES_MINIATURA / 2);
    const callada = await bajar({ partes: [parte, parte, new Uint8Array(1), parte, parte], anuncia: 10 });
    expect(callada.miniatura).toBeNull();
    expect(callada.lectura.leidas).toBe(3); // corta apenas se pasa
    expect((await bajar({ partes: [parte, parte] })).miniatura).not.toBeNull(); // justo en el tope
  });

  it.each([
    ['image/png', 'image/png'],
    ['image/webp; charset=binary', 'image/webp'],
    ['IMAGE/JPG', 'image/jpeg'],
  ])('acepta %s', async (tipo, mime) => expect((await bajar({ tipo })).miniatura?.mime).toBe(mime));

  it.each<[string, ImagenDePrueba]>([
    ['un SVG', { tipo: 'image/svg+xml' }],
    ['una página', { tipo: 'text/html' }],
    ['un error', { status: 404 }],
    ['una imagen vacía', { partes: [] }],
  ])('%s no sirve', async (_, imagen) => expect((await bajar(imagen)).miniatura).toBeNull());

  it('baja hasta 10 a la vez', async () => {
    let ahora = 0;
    let maximo = 0;
    const fetchImpl = (async () => {
      maximo = Math.max(maximo, ++ahora);
      await new Promise((resolve) => setImmediate(resolve));
      ahora--;
      return respuestaDeImagen().respuesta;
    }) as typeof fetch;
    const urls = Array.from({ length: 40 }, (_, i) => `${PROPIA}${i}`);
    expect((await bajarMiniaturas(urls, { esPropia, quedanMs: 10_000, fetchImpl })).every((una) => una !== null)).toBe(true);
    expect(maximo).toBe(10);
  });

  it('la que se cuelga se corta a los 5 segundos, y ninguna se pasa del tiempo que queda', async () => {
    jest.useFakeTimers();
    try {
      const fetchImpl = jest.fn(
        (_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => init!.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
      );
      const opciones = { esPropia, fetchImpl: fetchImpl as unknown as typeof fetch };
      const una = bajarMiniaturas([PROPIA], { ...opciones, quedanMs: 60_000 });
      await jest.advanceTimersByTimeAsync(5_000);
      expect(await una).toEqual([null]);

      fetchImpl.mockClear();
      const muchas = bajarMiniaturas(Array(40).fill(PROPIA), { ...opciones, quedanMs: 6_000 });
      await jest.advanceTimersByTimeAsync(6_000);
      expect(await muchas).toEqual(Array(40).fill(null));
      expect(fetchImpl).toHaveBeenCalledTimes(20); // dos tandas: para la tercera ya no había tiempo
    } finally {
      jest.useRealTimers();
    }
  });
});
