/**
 * Las miniaturas que mira la IA. Las direcciones llegan de afuera: solo se baja lo que está en los servidores permitidos (los
 * del buscador y el de las imágenes de Pinterest), también si redirige, y con topes de peso y de tiempo.
 */
import type { MiniaturaLook } from './contract';

const DESCARGAS_A_LA_VEZ = 10;
const TIEMPO_POR_MINIATURA_MS = 5_000;
export const MAX_BYTES_MINIATURA = 400_000;
/** De a cuántos bytes se pasa a texto: con todos juntos, JavaScript se queda sin lugar para los parámetros. */
const TRAMO_BASE64 = 0x8000;

const FORMATOS_DE_MINIATURA: Record<string, MiniaturaLook['mime']> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
};

export interface OpcionesMiniaturas {
  /** Si esa dirección es de un servidor permitido. Las demás no se bajan. */
  esPropia: (direccion: string) => boolean;
  /** Cuánto tiempo hay para todas. Las que no llegan quedan sin bajar. */
  quedanMs: number;
  fetchImpl?: typeof fetch;
}

/** Hace la tarea con cada elemento, de a `aLaVez`. Los resultados quedan en el orden de los elementos. */
async function deAVarias<T, R>(elementos: readonly T[], aLaVez: number, tarea: (elemento: T) => Promise<R>): Promise<R[]> {
  const resultados: R[] = [];
  let proximo = 0;
  const trabajar = async () => {
    while (proximo < elementos.length) {
      const lugar = proximo++;
      resultados[lugar] = await tarea(elementos[lugar]);
    }
  };
  await Promise.all(Array.from({ length: aLaVez }, trabajar));
  return resultados;
}

function aBase64(partes: readonly Uint8Array[]): string {
  let binario = '';
  for (const parte of partes) {
    for (let desde = 0; desde < parte.length; desde += TRAMO_BASE64) {
      binario += String.fromCharCode(...parte.subarray(desde, desde + TRAMO_BASE64));
    }
  }
  return btoa(binario);
}

/** Lee de a partes para cortar apenas se pasa del tope: el peso que anuncia el servidor puede faltar o no ser cierto. */
async function leerConTope(cuerpo: ReadableStream<Uint8Array>): Promise<Uint8Array[] | null> {
  const lector = cuerpo.getReader();
  const partes: Uint8Array[] = [];
  let peso = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) return peso === 0 ? null : partes;
    peso += value.length;
    if (peso > MAX_BYTES_MINIATURA) return null;
    partes.push(value);
  }
}

/** Sigue una sola redirección, y solo a otro servidor permitido. null = lleva a otro lado. */
async function pedirSinSalir(direccion: string, signal: AbortSignal, { esPropia, fetchImpl = fetch }: OpcionesMiniaturas): Promise<Response | null> {
  const respuesta = await fetchImpl(direccion, { redirect: 'manual', signal });
  const destino = respuesta.status >= 300 && respuesta.status < 400 ? respuesta.headers.get('location') : null;
  if (destino === null) return respuesta;
  await respuesta.body?.cancel();
  const siguiente = new URL(destino, direccion).href;
  return esPropia(siguiente) ? fetchImpl(siguiente, { redirect: 'error', signal }) : null;
}

async function bajarMiniatura(direccion: string, tiempoMs: number, opciones: OpcionesMiniaturas): Promise<MiniaturaLook | null> {
  const corte = new AbortController();
  const reloj = setTimeout(() => corte.abort(), tiempoMs);
  try {
    const respuesta = await pedirSinSalir(direccion, corte.signal, opciones);
    if (!respuesta) return null;
    const formato = respuesta.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
    const mime = FORMATOS_DE_MINIATURA[formato];
    const pesada = Number(respuesta.headers.get('content-length')) > MAX_BYTES_MINIATURA;
    if (!respuesta.ok || !respuesta.body || !mime || pesada) return null;
    const partes = await leerConTope(respuesta.body);
    return partes && { mime, base64: aBase64(partes) };
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
    corte.abort(); // si se dejó por la mitad, suelta la conexión; si ya terminó, no hace nada
  }
}

/** Una por dirección, en el mismo orden. null = no se pudo o no se quiso bajar. Nunca falla. */
export function bajarMiniaturas(direcciones: readonly string[], opciones: OpcionesMiniaturas): Promise<(MiniaturaLook | null)[]> {
  const limite = Date.now() + opciones.quedanMs;
  return deAVarias(direcciones, DESCARGAS_A_LA_VEZ, async (direccion) => {
    const tiempoMs = Math.min(TIEMPO_POR_MINIATURA_MS, limite - Date.now());
    return tiempoMs > 0 && opciones.esPropia(direccion) ? bajarMiniatura(direccion, tiempoMs, opciones) : null;
  });
}
