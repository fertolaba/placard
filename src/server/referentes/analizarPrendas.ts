/**
 * Qué lleva puesto la persona en una foto de un referente, para "Recreá este look". Cada foto la mira la IA una sola vez para
 * todas las cuentas. De ella llega solo el id: la dirección sale siempre de lo guardado, nunca de lo que mande la app.
 */
import type { PrendaDeFoto } from '../../domain/entities/PrendaDeFoto';
import type { LookReferente } from '../../domain/entities/Referente';
import { medianaDePinterest } from '../../domain/services/fotosDePinterest';
import { idDeFoto } from '../../domain/services/idDeFoto';
import { LIMITE_FOTOS_POR_DIA, type MiniaturaLook, type MirarPrendas } from './contract';
import { bajarMiniaturas } from './miniaturas';
import { fallo, registrar, type RespuestaDelManejador } from './respuestas';
import type { ReferentesStore } from './store';
import { conTope, crearReloj, ENTRE_CONSULTAS_MS, HASTA_LA_IA_MS, HASTA_OTRO_PEDIDO_MS, PARA_CERRAR_MS, siHayTiempo } from './tiempos';

/** Es una sola y se baja en un momento. El margen es para quien esperó a otra cuenta y al final la tiene que mirar. */
const HASTA_LA_FOTO_MS = 42_000;

export interface DependenciasPrendas {
  store: ReferentesStore;
  mirarPrendas: MirarPrendas | null;
  esMiniaturaPropia: (url: string) => boolean;
  fetchImpl: typeof fetch;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

/** Una foto de ese referente que se puede mirar. */
interface FotoPedida {
  id: string; // el del referente
  fotoId: string;
  miniatura: string;
}

const conPrendas = (prendas: PrendaDeFoto[]): RespuestaDelManejador => ({ status: 200, body: { prendas } });

export function createPrendas({ store, mirarPrendas, esMiniaturaPropia, fetchImpl, now, sleep }: DependenciasPrendas) {
  let tablasListas = false; // se comprueban una vez mientras la función siga viva
  const { pasaron, quedan } = crearReloj(now);

  async function comprobarTablas(): Promise<void> {
    if (tablasListas) return;
    await store.comprobarPrendas();
    tablasListas = true;
  }

  /**
   * La busca entre todas las que esa cuenta puede ver de ese referente. Sus fotos elegidas se miran aparte: las candidatas
   * pueden haberse renovado desde que armó su versión. Si está en varias listas vale la de las candidatas, que es la que se
   * renueva: su miniatura todavía anda.
   */
  async function buscarFoto(userId: string, id: string, fotoId: string): Promise<LookReferente | RespuestaDelManejador> {
    const [referente, { candidatas, extra }, elegidas] = await Promise.all([
      store.getLooks(id),
      store.getFotosGuardadas(id),
      store.getLooksDeVersion(userId, id),
    ]);
    if (!referente) return fallo('no_encontrado');
    const todas: LookReferente[] = [...candidatas, ...(extra ?? []), ...(referente.looks ?? []), ...elegidas];
    return todas.find(({ url }) => idDeFoto(url) === fotoId) ?? fallo('foto_desconocida');
  }

  /** De Pinterest, primero la mediana: en la miniatura casi no se distinguen las prendas. */
  async function bajarFoto(miniatura: string, inicio: number): Promise<MiniaturaLook | null> {
    for (const direccion of [medianaDePinterest(miniatura), miniatura]) {
      if (direccion === null) continue;
      const [imagen] = await bajarMiniaturas([direccion], { esPropia: esMiniaturaPropia, quedanMs: quedan(inicio, HASTA_LA_FOTO_MS), fetchImpl });
      if (imagen) return imagen;
    }
    return null;
  }

  /** Con la reserva ya hecha. Si algo falla no se guarda nada y la foto se puede volver a pedir. */
  async function mirarYGuardar(mirar: MirarPrendas, reserva: string, foto: FotoPedida, inicio: number): Promise<RespuestaDelManejador> {
    let cierre: Parameters<ReferentesStore['cerrarFoto']>[1] = 'fallida';
    try {
      const imagen = await bajarFoto(foto.miniatura, inicio);
      if (!imagen) {
        registrar('prendas', { code: 'sin_foto', message: 'No se pudo bajar la foto.' });
        return fallo('error', 502);
      }
      const resultado = await siHayTiempo(() => mirar(imagen), quedan(inicio, HASTA_LA_IA_MS));
      cierre = 'invalida'; // desde acá la consulta ya se gastó: cuenta en el límite aunque no se guarde nada
      if (resultado.tipo !== 'prendas') {
        registrar('prendas', { code: 'invalida', message: 'La respuesta de la IA no se entiende.' });
        return fallo('error', 502);
      }
      const { prendas } = resultado;
      // También una lista vacía: se miró y no se distingue la ropa. Preguntar de nuevo daría lo mismo.
      await store.guardarPrendas({ wikidata_id: foto.id, foto_id: foto.fotoId, prendas });
      cierre = 'guardada';
      return conPrendas(prendas);
    } finally {
      await conTope(store.cerrarFoto(reserva, cierre), PARA_CERRAR_MS).catch((error: unknown) => registrar('cerrar la foto', error));
    }
  }

  /** La mira un solo pedido; los que llegan mientras tanto esperan su resultado. Si a ese le falla, la toma otro. */
  async function pedirla(mirar: MirarPrendas, userId: string, foto: FotoPedida, inicio: number): Promise<RespuestaDelManejador> {
    for (let esperado = 0; ; esperado += ENTRE_CONSULTAS_MS) {
      const reserva = await store.reservarFoto(userId, foto.id, foto.fotoId, LIMITE_FOTOS_POR_DIA);
      switch (reserva.estado) {
        case 'ok':
          return mirarYGuardar(mirar, reserva.id, foto, inicio);
        case 'limite':
          return fallo('limite_diario');
        case 'lista': {
          const prendas = await store.getPrendas(foto.id, foto.fotoId); // la acaba de guardar otra cuenta
          return prendas ? conPrendas(prendas) : fallo('error');
        }
        case 'en_curso':
          if (Math.max(esperado, pasaron(inicio)) >= HASTA_OTRO_PEDIDO_MS) return fallo('error', 503);
          await sleep(ENTRE_CONSULTAS_MS);
      }
    }
  }

  async function prendas(userId: string, id: string, fotoId: string, inicio: number): Promise<RespuestaDelManejador> {
    const [guardadas] = await Promise.all([store.getPrendas(id, fotoId), comprobarTablas()]);
    if (guardadas) return conPrendas(guardadas); // no gasta IA ni cupo, y anda aunque falte la clave
    const encontrada = await buscarFoto(userId, id, fotoId);
    if ('status' in encontrada) return encontrada;
    if (!mirarPrendas) {
      registrar('prendas', { code: 'sin clave', message: 'Falta el secreto GEMINI_API_KEY.' });
      return fallo('no_disponible');
    }
    return pedirla(mirarPrendas, userId, { id, fotoId, miniatura: encontrada.miniatura }, inicio);
  }

  return { prendas };
}
