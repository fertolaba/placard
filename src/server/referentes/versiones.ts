/**
 * Las versiones personales: qué fotos puede elegir una cuenta para un referente y la ficha que arma la IA con las que
 * eligió. Las fotos se buscan una vez para todos; la versión es de cada cuenta. Nada de esto cambia el catálogo.
 */
import type { LookReferente } from '../../domain/entities/Referente';
import { LIMITE_VERSIONES_POR_DIA, MIN_FOTOS_VERSION } from '../../domain/entities/VersionReferente';
import type { BuscadorDeFotos } from './buscadorDeFotos';
import { buscarMas } from './buscarCandidatas';
import { aEstilo } from './columnas';
import type { ArmarEstiloDeFotos, FilaVersion, PersonaPublica } from './contract';
import { bloqueoDe, type ControlDeBusquedas } from './esperas';
import { fotosElegidas, fotosParaElegir } from './fotosParaElegir';
import { bajarMiniaturas } from './miniaturas';
import { fallo, registrar, type RespuestaDelManejador } from './respuestas';
import { faltaLaMigracion, type FotosGuardadas, type ReferentesStore } from './store';
import { crearTandas } from './tandas';
import {
  conTope,
  crearReloj,
  ENTRE_CONSULTAS_MS,
  estaEnCurso,
  HASTA_LA_IA_MS,
  HASTA_OTRO_PEDIDO_MS,
  PARA_CERRAR_MS,
  RESERVA_MS,
  siHayTiempo,
  VIDA_CANDIDATAS_MS,
} from './tiempos';
import type { Wikimedia } from './wikimedia';

/** Son 6 como mucho y se bajan juntas. Después, a la IA le quedan los 34 segundos que puede usar. */
const HASTA_LAS_ELEGIDAS_MS = 14_000;

export interface DependenciasVersiones {
  store: ReferentesStore;
  wikimedia: Pick<Wikimedia, 'getPersona'>;
  armarEstiloDeFotos: ArmarEstiloDeFotos | null;
  buscador: BuscadorDeFotos | null;
  esMiniaturaPropia: (url: string) => boolean;
  fetchImpl: typeof fetch;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
}

/** Las fotos de un referente, con las `candidatas` sin vencer. */
interface FotosAbiertas {
  looks: readonly LookReferente[]; // los que eligió la IA para la ficha
  guardadas: FotosGuardadas;
}

export function createVersiones({ store, wikimedia, armarEstiloDeFotos, buscador, esMiniaturaPropia, fetchImpl, now, sleep }: DependenciasVersiones) {
  let tablasListas = false; // se comprueban una vez mientras la función siga viva
  const { pasaron, quedan, fechaA } = crearReloj(now);
  const tandas = crearTandas(store, now);

  async function comprobarTablas(): Promise<void> {
    if (tablasListas) return;
    await store.comprobarVersiones();
    tablasListas = true;
  }

  /** Si falta el SQL no es un error: la app no ofrece elegir y todo lo demás sigue igual. */
  async function puedeElegir(): Promise<RespuestaDelManejador> {
    const contestar = (puede: boolean): RespuestaDelManejador => ({ status: 200, body: { puedeElegir: puede } });
    if (!armarEstiloDeFotos) return contestar(false);
    try {
      await comprobarTablas();
      return contestar(true);
    } catch (error) {
      if (!faltaLaMigracion(error)) throw error;
      registrar('tablas de las versiones', error);
      return contestar(false);
    }
  }

  // Las fotos para elegir ----------------------------------------------------------------------------------------------

  function mostrar({ looks, guardadas: { candidatas, extra, fechaExtra } }: FotosAbiertas): RespuestaDelManejador {
    const siguenVigentes = fechaExtra !== null && fechaExtra >= fechaA(-VIDA_CANDIDATAS_MS);
    return {
      status: 200,
      body: {
        candidatas: fotosParaElegir(looks, candidatas, (siguenVigentes && extra) || []),
        puedeBuscarMas: extra === null && buscador !== null,
      },
    };
  }

  /** Con la búsqueda ya reservada. La suelta siempre: cuándo se puede repetir lo dice el control. null = ya no pasa la revisión. */
  async function conLaReserva<T>(id: string, buscar: (persona: PersonaPublica) => Promise<T>): Promise<T | null> {
    try {
      const encontrada = await wikimedia.getPersona(id);
      return encontrada && (await buscar(encontrada.persona));
    } finally {
      await conTope(store.soltarBusqueda(id), PARA_CERRAR_MS).catch((error: unknown) => registrar('soltar la búsqueda de fotos', error));
    }
  }

  /** Lo que se contesta si ahora no se puede buscar. null = se puede, o las está buscando alguien y conviene esperar. */
  function siNoSePuede(control: ControlDeBusquedas): RespuestaDelManejador | null {
    const bloqueo = bloqueoDe(control, now());
    if (!bloqueo || bloqueo.motivo === 'en_curso') return null;
    return bloqueo.motivo === 'tope' ? fallo('limite_diario') : fallo('error', 503);
  }

  /** Las guardadas. Solo si vencieron, o si no hay, se buscan: lo hace un pedido y los demás esperan su resultado. */
  async function abrir(id: string, inicio: number): Promise<FotosAbiertas | RespuestaDelManejador> {
    for (let esperado = 0; ; esperado += ENTRE_CONSULTAS_MS) {
      const [referente, guardadas] = await Promise.all([store.getLooks(id), store.getFotosGuardadas(id)]);
      if (!referente) return fallo('no_encontrado');
      const looks = referente.looks ?? [];
      const desde = fechaA(-VIDA_CANDIDATAS_MS);
      if (guardadas.fecha >= desde) return { looks, guardadas };
      if (!buscador) return fallo('no_disponible');
      const negado = siNoSePuede(guardadas.control);
      if (negado) return negado;
      if (Math.max(esperado, pasaron(inicio)) >= HASTA_OTRO_PEDIDO_MS) return fallo('error', 503);
      // Si se están eligiendo los looks de esa ficha, lo primero que se guarda son estas mismas fotos.
      const lasBuscaOtro = estaEnCurso(referente.proximoIntento, now()) || estaEnCurso(guardadas.control.proximo, now());
      if (!lasBuscaOtro && (await store.reservarRenovacion(id, desde, now(), fechaA(RESERVA_MS)))) {
        const renovadas = await conLaReserva(id, (persona) => renovar(buscador, persona, guardadas, inicio));
        if (!renovadas) return fallo('no_encontrado');
        if (renovadas !== 'otro_empezo') return { looks, guardadas: renovadas };
      }
      await sleep(ENTRE_CONSULTAS_MS);
    }
  }

  async function renovar(
    deDonde: BuscadorDeFotos,
    persona: PersonaPublica,
    leidas: FotosGuardadas,
    inicio: number,
  ): Promise<FotosGuardadas | 'otro_empezo'> {
    const hecha = await tandas.completar({ buscador: deDonde, persona, leidas, quedan: () => quedan(inicio, HASTA_LA_IA_MS) });
    if (!hecha) return 'otro_empezo';
    const { guardadas, nuevas, fallas } = hecha;
    await conTope(store.guardarCandidatas(persona.id, guardadas), PARA_CERRAR_MS);
    if (nuevas === 0 && fallas.length > 0) throw fallas[0]; // con que una búsqueda traiga algo alcanza
    return { ...leidas, ...guardadas, reservadaHasta: null };
  }

  async function candidatas(id: string, inicio: number): Promise<RespuestaDelManejador> {
    const abiertas = await abrir(id, inicio);
    return 'status' in abiertas ? abiertas : mostrar(await conLasQueFaltaban(id, abiertas, inicio));
  }

  /** Si había fallado alguna búsqueda y ya se puede, se repite solo esa. Si no sale, se eligen de las que hay. */
  async function conLasQueFaltaban(id: string, abiertas: FotosAbiertas, inicio: number): Promise<FotosAbiertas> {
    const { looks, guardadas } = abiertas;
    if (!buscador || guardadas.control.faltan.length === 0 || bloqueoDe(guardadas.control, now())) return abiertas;
    try {
      const encontrada = await wikimedia.getPersona(id);
      if (!encontrada) return abiertas;
      const pedido = { buscador, persona: encontrada.persona, leidas: guardadas, quedan: () => quedan(inicio, HASTA_LA_IA_MS) };
      const hecha = await tandas.completar(pedido);
      if (!hecha) return abiertas; // las empezó a buscar otra persona justo antes
      await conTope(store.guardarCandidatas(id, hecha.guardadas), PARA_CERRAR_MS);
      return { looks, guardadas: { ...guardadas, ...hecha.guardadas } };
    } catch (error) {
      registrar('las fotos que faltaban', error);
      return abiertas;
    }
  }

  /** Suma las de otra búsqueda: una sola por referente, entre todas las cuentas y para siempre. */
  async function masCandidatas(id: string, inicio: number): Promise<RespuestaDelManejador> {
    for (let esperado = 0; ; esperado += ENTRE_CONSULTAS_MS) {
      const abiertas = await abrir(id, inicio);
      if ('status' in abiertas) return abiertas;
      const { looks, guardadas } = abiertas;
      if (guardadas.extra) return mostrar(abiertas); // ya se había pedido
      if (!buscador) return fallo('no_disponible');
      const negado = siNoSePuede(guardadas.control);
      if (negado) return negado;
      if (Math.max(esperado, pasaron(inicio)) >= HASTA_OTRO_PEDIDO_MS) return fallo('error', 503);
      if (!estaEnCurso(guardadas.control.proximo, now()) && (await store.reservarMasFotos(id, now(), fechaA(RESERVA_MS)))) {
        const conMas = await conLaReserva(id, (persona) => pedirMas(buscador, persona, guardadas, inicio));
        if (!conMas) return fallo('no_encontrado');
        if (conMas !== 'otro_empezo') return mostrar({ looks, guardadas: conMas });
      }
      await sleep(ENTRE_CONSULTAS_MS);
    }
  }

  async function pedirMas(
    deDonde: BuscadorDeFotos,
    persona: PersonaPublica,
    leidas: FotosGuardadas,
    inicio: number,
  ): Promise<FotosGuardadas | 'otro_empezo'> {
    const pedido = { buscador: deDonde, persona, leidas, quedan: () => quedan(inicio, HASTA_LA_IA_MS) };
    const hecha = await tandas.buscarContando(pedido, () => buscarMas(pedido, leidas.candidatas));
    if (!hecha) return 'otro_empezo';
    const guardadas = { ...leidas, control: hecha.control }; // lo que falte de la tanda sigue faltando
    if (hecha.fallas.length > 0) {
      await conTope(store.guardarCandidatas(persona.id, guardadas), PARA_CERRAR_MS);
      throw hecha.fallas[0];
    }
    await conTope(store.guardarMasFotos(persona.id, guardadas, hecha.nuevas, now()), PARA_CERRAR_MS);
    return { ...guardadas, extra: hecha.nuevas, fechaExtra: now() };
  }

  // La versión ---------------------------------------------------------------------------------------------------------

  /** Con la reserva ya hecha. Si algo falla no se guarda nada: la versión que hubiera queda como estaba. */
  async function armarYGuardar(
    armar: ArmarEstiloDeFotos,
    reserva: string,
    userId: string,
    id: string,
    looks: LookReferente[],
    inicio: number,
  ): Promise<RespuestaDelManejador> {
    let cierre: Parameters<ReferentesStore['cerrarVersion']>[1] = 'fallida';
    try {
      const bajadas = await bajarMiniaturas(
        looks.map(({ miniatura }) => miniatura),
        { esPropia: esMiniaturaPropia, quedanMs: quedan(inicio, HASTA_LAS_ELEGIDAS_MS), fetchImpl },
      );
      const miniaturas = bajadas.filter((miniatura) => miniatura !== null);
      if (miniaturas.length < MIN_FOTOS_VERSION) {
        registrar('versión', { code: 'a_medias', message: `Se bajaron ${miniaturas.length} de ${looks.length} miniaturas.` });
        return fallo('error', 502);
      }
      const resultado = await siHayTiempo(() => armar(miniaturas), quedan(inicio, HASTA_LA_IA_MS));
      cierre = 'invalida'; // desde acá la consulta ya se gastó: cuenta en el límite aunque no salga una ficha
      if (resultado.tipo !== 'ficha') {
        registrar('versión', { code: 'invalida', message: 'La respuesta de la IA no alcanza para armar una ficha.' });
        return fallo('sin_informacion'); // con las mismas fotos daría lo mismo: hay que elegir otras
      }
      const version: FilaVersion = { wikidata_id: id, looks, ...aEstilo(resultado.ficha) };
      await store.guardarVersion(userId, version, now());
      cierre = 'guardada';
      return { status: 200, body: { version } };
    } finally {
      await conTope(store.cerrarVersion(reserva, cierre), PARA_CERRAR_MS).catch((error: unknown) => registrar('cerrar la versión', error));
    }
  }

  /** `fotos` son ids: se buscan entre las guardadas de ese referente, y con una sola que no esté no se hace nada. */
  async function version(userId: string, id: string, fotos: readonly string[], inicio: number): Promise<RespuestaDelManejador> {
    if (!armarEstiloDeFotos) {
      registrar('versión', { code: 'sin clave', message: 'Falta el secreto GEMINI_API_KEY.' });
      return fallo('no_disponible');
    }
    await comprobarTablas();
    const [ficha, guardadas] = await Promise.all([store.getFicha(id), store.getFotosGuardadas(id)]);
    if (!ficha) return fallo('no_encontrado');
    // No se mira si vencieron: renovarlas ahora gastaría búsquedas y cambiaría las que ya eligió.
    const looks = fotosElegidas(fotos, guardadas.candidatas, guardadas.extra ?? []);
    if (!looks) return fallo('foto_desconocida');
    const reserva = await store.reservarVersion(userId, id, LIMITE_VERSIONES_POR_DIA);
    return reserva === null ? fallo('limite_diario') : armarYGuardar(armarEstiloDeFotos, reserva, userId, id, looks, inicio);
  }

  return { puedeElegir, candidatas, masCandidatas, version };
}
