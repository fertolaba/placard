/**
 * El corazón de la Edge Function `reconocer-calzado`: busca en Google Lens la foto de un calzado, una sola vez por prenda. No sabe de
 * HTTP ni de Deno (eso está en supabase/functions/reconocer-calzado/entry.ts) y recibe todo lo de afuera por parámetro.
 */
import { rutaDeLaCopia } from '../../domain/services/CopiaParaBuscar';
import { esEspejada } from '../../domain/services/fotoEspejada';
import { faltaLaMigracion } from '../referentes/store';
import { conTope, crearReloj } from '../referentes/tiempos';
import { LIMITE_CALZADO_POR_DIA, MINIMO_EN_SERPAPI } from './contract';
import { LensError, type Lens } from './lens';
import { elegirNombre } from './nombreDeTitulos';
import { anotarFalla, conModelo, sinModelo, type RespuestaHttpDeCalzado } from './respuestas';
import { esFotoDeLaCuenta } from './rutaDeFoto';
import type { CalzadoStore, CierreDeBusqueda } from './store';

export interface DependenciasDeCalzado {
  /** El id de la cuenta del token, o null si el token no es de una cuenta. */
  autenticar(token: string): Promise<string | null>;
  store: CalzadoStore;
  /** null = falta el secreto con la clave de SerpApi: se contesta solo lo que ya se buscó. */
  lens: Lens | null;
  now?: () => Date;
}

export interface PedidoAlManejadorDeCalzado {
  token: string | null;
  body: unknown;
}

const UUID_DE_PRENDA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Lo que dura el link de la foto: alcanza para que Lens la baje. */
const VIDA_DEL_LINK_SEGUNDOS = 300;

// Todo se cuenta desde que llegó el pedido. La app corta a los 20 segundos (ESPERA_DE_LA_APP_MS) y ya gastó algo en el viaje.
const HASTA_LENS_MS = 18_000;
const HASTA_CONTESTAR_MS = 19_300;
const PARA_EL_CUPO_MS = 4_000;
/** Lens tarda varios segundos: con menos que esto no se empieza, porque se gastaría una búsqueda que no llega a contestar. */
const MINIMO_PARA_LENS_MS = 6_000;
/** Una copia más vieja no la está usando nadie: la búsqueda entera dura 20 segundos. */
const VIDA_DE_UNA_COPIA_MS = 10 * 60_000;
/** Lo que se espera para cerrar la reserva o borrar la copia. */
const PARA_ORDENAR_MS = 600;

/** Del pedido se toma solo el id: una dirección, aunque venga, no se mira. */
function idDelPedido(body: unknown): string | null {
  const { id } = (typeof body === 'object' && body !== null ? body : {}) as { id?: unknown };
  return typeof id === 'string' && UUID_DE_PRENDA.test(id) ? id : null;
}

export function createManejadorDeCalzado({ autenticar, store, lens, now = () => new Date() }: DependenciasDeCalzado) {
  const { quedan } = crearReloj(now);

  /** Lo que se hace al final, haya salido bien o mal: si falla se anota y nada más. */
  const ordenar = (que: string, tarea: Promise<void>) => conTope(tarea, PARA_ORDENAR_MS).catch((error: unknown) => anotarFalla(que, error));

  /** Con la reserva hecha. `foto` ya está comprobada: es un archivo de la carpeta de esa cuenta. */
  async function buscarYGuardar(
    { reserva, userId, id, foto }: { reserva: string; userId: string; id: string; foto: string },
    enLens: Lens,
    inicio: number,
  ): Promise<RespuestaHttpDeCalzado> {
    let cierre: CierreDeBusqueda = 'sin_gastar';
    try {
      const link = await store.firmarFoto(foto, VIDA_DEL_LINK_SEGUNDOS);
      const tiempo = quedan(inicio, HASTA_LENS_MS);
      if (tiempo < MINIMO_PARA_LENS_MS) throw new LensError('tiempo', false);
      cierre = 'fallida'; // desde acá la búsqueda pudo gastarse: cuenta en el límite aunque no quede nada
      const coincidencias = await enLens.buscar(link, tiempo);
      const modelo = await store.guardar(userId, id, elegirNombre(coincidencias));
      cierre = 'guardada';
      return conModelo(modelo);
    } catch (error) {
      if (error instanceof LensError && !error.pudoGastar) cierre = 'sin_gastar';
      throw error;
    } finally {
      await ordenar('cerrar la reserva', store.cerrar(reserva, cierre));
    }
  }

  async function reconocer(userId: string, id: string, inicio: number): Promise<RespuestaHttpDeCalzado> {
    const prenda = await store.getPrenda(userId, id);
    if (!prenda) return sinModelo('no_encontrada');
    const { category, photo_path: foto } = prenda;
    if (category !== 'calzado' || foto === null || !esFotoDeLaCuenta(foto, userId)) return sinModelo('no_se_busca');

    const yaBuscado = await store.getModelo(userId, id);
    if (yaBuscado) return conModelo(yaBuscado);

    if (!lens) return sinModelo('no_disponible');
    if ((await lens.quedan(PARA_EL_CUPO_MS)) < MINIMO_EN_SERPAPI) return sinModelo('sin_cupo');

    const reserva = await store.reservar(userId, id, LIMITE_CALZADO_POR_DIA);
    switch (reserva.estado) {
      case 'ok': {
        // Espejada, Lens no la reconoce bien: se usa la copia al derecho que dejó la app. Si no está, no se puede firmar y no se gasta nada.
        const paraBuscar = esEspejada(foto) ? rutaDeLaCopia(userId, id) : foto;
        return buscarYGuardar({ reserva: reserva.id, userId, id, foto: paraBuscar }, lens, inicio);
      }
      case 'lista': {
        const modelo = await store.getModelo(userId, id); // lo acaba de guardar otro pedido
        return modelo ? conModelo(modelo) : sinModelo('error');
      }
      case 'en_curso':
        return sinModelo('en_curso');
      case 'limite':
        return sinModelo('limite_diario');
      case 'no_corresponde': // cambió desde que se leyó
        return sinModelo('no_se_busca');
    }
  }

  async function atender({ token, body }: PedidoAlManejadorDeCalzado, inicio: number): Promise<RespuestaHttpDeCalzado> {
    const userId = token ? await autenticar(token) : null;
    if (!userId) return sinModelo('no_autorizado');
    const id = idDelPedido(body);
    if (!id) return sinModelo('pedido_invalido');

    let respuesta: RespuestaHttpDeCalzado = sinModelo('error');
    try {
      respuesta = await reconocer(userId, id, inicio);
      return respuesta;
    } finally {
      // Siempre, también si algo falló antes de saber si la foto está espejada. Menos si la está usando otro pedido: la borra ese.
      const laUsaOtro = 'error' in respuesta.body && respuesta.body.error === 'en_curso';
      await Promise.all([
        laUsaOtro ? undefined : ordenar('borrar la copia', store.borrarFoto(rutaDeLaCopia(userId, id))),
        ordenar('borrar copias viejas', store.borrarCopiasViejas(userId, new Date(inicio - VIDA_DE_UNA_COPIA_MS))),
      ]);
    }
  }

  return async (pedido: PedidoAlManejadorDeCalzado): Promise<RespuestaHttpDeCalzado> => {
    try {
      return await conTope(atender(pedido, now().getTime()), HASTA_CONTESTAR_MS);
    } catch (error) {
      anotarFalla('pedido', error);
      return sinModelo(faltaLaMigracion(error) ? 'no_disponible' : 'error');
    }
  };
}
