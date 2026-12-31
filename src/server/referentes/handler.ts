/**
 * El corazón de la Edge Function `referentes`: qué se contesta a cada pedido. No sabe de HTTP ni de Deno (eso está en
 * supabase/functions/referentes/entry.ts) y recibe todo lo de afuera por parámetro, así se puede probar entero.
 */
import type { FichaEstilo } from '../../domain/entities/FichaEstilo';
import { esIdDeWikidata, type FotoReferente, type LookReferente } from '../../domain/entities/Referente';
import { esIdDeFoto } from '../../domain/services/idDeFoto';
import { esSeleccionValida } from '../../domain/services/versionReferente';
import { MIN_LETRAS_BUSQUEDA } from '../../domain/usecases/BuscarReferentes';
import { createPrendas } from './analizarPrendas';
import type { BuscadorDeFotos } from './buscadorDeFotos';
import { aLook, primeroLosLooks } from './candidatasLooks';
import { aEstilo } from './columnas';
import {
  LIMITE_FICHAS_POR_DIA,
  MAX_CANDIDATAS_LOOKS,
  MAX_LOOKS,
  MIN_LOOKS_PARA_FICHA,
  type ArmarEstiloDeFotos,
  type CandidataLook,
  type ElegirLooksYFicha,
  type FilaReferente,
  type GenerarEstilo,
  type LooksYFicha,
  type MirarPrendas,
  type PedidoReferentes,
  type PersonaPublica,
} from './contract';
import { atarA } from './cortes';
import { crearCronometro, type Cronometro } from './cronometro';
import { bloqueoDe, ESPERA_SI_FALLA_MS } from './esperas';
import { crearMemoria } from './memoria';
import { bajarMiniaturas } from './miniaturas';
import { fallo, registrar, type RespuestaDelManejador } from './respuestas';
import { faltaLaMigracion, type CierreDeReserva, type EstadoDeLooks, type ReferentesStore } from './store';
import { crearTandas } from './tandas';
import {
  conTope,
  crearReloj,
  ENTRE_CONSULTAS_MS,
  esEsperaVieja,
  esperaDesde,
  estaEnCurso,
  HASTA_LA_IA_MS,
  HASTA_OTRO_PEDIDO_MS,
  PARA_CERRAR_MS,
  reservaDesde,
  siHayTiempo,
  TiempoAgotado,
} from './tiempos';
import { createVersiones } from './versiones';
import { seCancelo, type Wikimedia } from './wikimedia';

export interface DependenciasReferentes {
  /** El id de la cuenta del token, o null si el token no es de una cuenta. */
  autenticar(token: string): Promise<string | null>;
  store: ReferentesStore;
  wikimedia: Wikimedia;
  /** null = falta el secreto con la clave de Gemini. */
  generarEstilo: GenerarEstilo | null;
  /** null = falta el secreto con la clave de Gemini. */
  elegirLooks: ElegirLooksYFicha | null;
  /** null = falta el secreto con la clave de Gemini. */
  armarEstiloDeFotos: ArmarEstiloDeFotos | null;
  /** null = falta el secreto con la clave de Gemini: se contestan solo las fotos ya analizadas. */
  mirarPrendas: MirarPrendas | null;
  /** null = falta el secreto con la clave del buscador: las fichas van sin fotos. */
  buscadorDeFotos: BuscadorDeFotos | null;
  /** Si una miniatura está en un servidor permitido: solo se bajan esas. Va aparte del buscador porque no necesita la clave. */
  esMiniaturaPropia: (url: string) => boolean;
  /** Para bajar las miniaturas. */
  fetchImpl?: typeof fetch;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

export interface PedidoAlManejador {
  token: string | null;
  body: unknown;
  /** Se corta cuando quien hizo el pedido deja de esperarlo. Solo corta las búsquedas: una ficha a medio armar se termina. */
  signal?: AbortSignal;
}

export type ManejadorReferentes = (pedido: PedidoAlManejador) => Promise<RespuestaDelManejador>;

const MAX_LETRAS_BUSQUEDA = 80;
const MAX_LARGO_SESION = 40;
/** Cuánto se recuerda la última búsqueda de cada teléfono: alcanza para reconocer una anterior que llega tarde. */
const RECORDAR_TURNO_MS = 2 * 60_000;
/** Lo que se contesta a una búsqueda que ya nadie espera. */
const PEDIDO_CORTADO = 499;

// iOS corta los pedidos a los 60 segundos: se contesta antes, con margen para el viaje.
const TIEMPO_MAXIMO_MS = 54_000;

// Los looks, paso a paso: buscar las fotos, bajar las miniaturas y que la IA elija. Cada uno tiene su hora de terminar.
/** Pasado esto no se arranca. */
const HASTA_EMPEZAR_LOOKS_MS = 10_000;
const HASTA_LAS_BUSQUEDAS_MS = 17_000;
const HASTA_LAS_MINIATURAS_MS = 23_000;
/** En una ficha nueva. Si la IA no eligió para entonces, queda tiempo para armarla sin las fotos. */
const HASTA_ELEGIR_EN_FICHA_MS = 38_000;

/** Que falten no es un error: la ficha se ve igual. Ver `proximoIntento` en el contrato. */
const conLooks = (looks: LookReferente[], ficha: FilaReferente | null, proximoIntento: Date | null): RespuestaDelManejador => ({
  status: 200,
  body: { looks, ficha, proximoIntento: proximoIntento && proximoIntento.toISOString() },
});

function leerPedido(body: unknown): PedidoReferentes | null {
  const { accion, texto, id, sesion, turno, fotos, foto } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  switch (accion) {
    case 'puede_elegir':
      return { accion };
    case 'ficha':
    case 'looks':
    case 'candidatas':
    case 'mas_candidatas':
      return esIdDeWikidata(id) ? { accion, id } : null;
    case 'version': {
      // Solo pasan ids con la forma de idDeFoto: una dirección nunca entra.
      const eleccionValida = Array.isArray(fotos) && esSeleccionValida(fotos) && fotos.every(esIdDeFoto);
      return esIdDeWikidata(id) && eleccionValida ? { accion, id, fotos } : null;
    }
    case 'prendas':
      return esIdDeWikidata(id) && esIdDeFoto(foto) ? { accion, id, foto } : null; // acá tampoco
    case 'buscar': {
      const limpio = typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ') : '';
      if (limpio.length < MIN_LETRAS_BUSQUEDA || limpio.length > MAX_LETRAS_BUSQUEDA) return null;
      // Si vienen mal se ignoran: sirven solo para no gastar pedidos de más.
      const sesionValida = typeof sesion === 'string' && sesion !== '' && sesion.length <= MAX_LARGO_SESION;
      const turnoValido = typeof turno === 'number' && Number.isSafeInteger(turno) && turno >= 0;
      return { accion, texto: limpio, ...(sesionValida && turnoValido ? { sesion, turno } : {}) };
    }
    default:
      return null;
  }
}

const aFila = (persona: PersonaPublica, ficha: FichaEstilo, foto: FotoReferente | null): FilaReferente => ({
  wikidata_id: persona.id,
  nombre: persona.nombre,
  genero: persona.genero,
  ...aEstilo(ficha),
  foto_url: foto?.url ?? null,
  foto_autor: foto?.autor ?? null,
  foto_licencia: foto?.licencia ?? null,
  foto_licencia_url: foto?.licenciaUrl ?? null,
  foto_pagina_url: foto?.paginaUrl ?? null,
});

/** La IA no contestó: si fue por saturación o por la red, conviene reintentar en un rato (503). */
function estadoDelError(error: unknown): number {
  const { name, saturated, network } = (error ?? {}) as { name?: unknown; saturated?: unknown; network?: unknown };
  if (saturated === true || network === true || error instanceof TiempoAgotado) return 503;
  return ['GeminiApiError', 'WikimediaError', 'BuscadorDeFotosError'].includes(String(name)) ? 502 : 500;
}

/** Lo que hace falta para los looks: quién busca las fotos y quién las elige. */
interface HerramientasDeLooks {
  buscador: BuscadorDeFotos;
  elegir: ElegirLooksYFicha;
}

/** Lo que encontró el buscador para que la IA elija. */
interface FotosParaLooks {
  candidatas: CandidataLook[];
  sinNovedades: boolean; // se buscó lo que faltaba y no trajo ninguna foto nueva
  proximo: Date | null; // desde cuándo se puede repetir la búsqueda que falló. null = no falta ninguna
}

/** Cómo tienen que quedar los looks. Sin ninguno (null) siempre hay una fecha: algo falló. */
type LooksElegidos = ({ looks: LookReferente[]; proximoIntento: Date | null } | { looks: null; proximoIntento: Date }) & {
  ficha: FichaEstilo | null; // null = la ficha queda como está
};

export function createManejador({
  autenticar,
  store,
  wikimedia,
  generarEstilo,
  elegirLooks,
  armarEstiloDeFotos,
  mirarPrendas,
  buscadorDeFotos,
  esMiniaturaPropia,
  fetchImpl = fetch,
  now = () => new Date(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: DependenciasReferentes): ManejadorReferentes {
  // Se comprueban una vez mientras la función siga viva.
  let tablasListas = false;
  let tablasDeLooksListas = false;
  // La última búsqueda de cada teléfono, para cortarla cuando llega otra. La señal del pedido no alcanza: hoy Supabase
  // recién avisa que la app se fue cuando la función intenta contestar (supabase/edge-runtime, issue 795).
  const ultimas = crearMemoria<{ turno: number; corte: AbortController }>(now, RECORDAR_TURNO_MS);

  const { pasaron, quedan } = crearReloj(now);
  const tandas = crearTandas(store, now);
  const versiones = createVersiones({ store, wikimedia, armarEstiloDeFotos, buscador: buscadorDeFotos, esMiniaturaPropia, fetchImpl, now, sleep });
  const { prendas } = createPrendas({ store, mirarPrendas, esMiniaturaPropia, fetchImpl, now, sleep });

  /** Si faltan las tablas, el buscador lo dice de entrada y no recién al tocar un resultado. */
  async function comprobarTablas(): Promise<void> {
    if (tablasListas) return;
    await store.comprobar();
    tablasListas = true;
  }

  /** Antes de gastar una búsqueda: sin dónde guardar lo que se encuentre, se gastaría una por cada visita. */
  async function comprobarTablasDeLooks(): Promise<void> {
    if (tablasDeLooksListas) return;
    await store.comprobarLooks();
    tablasDeLooksListas = true;
  }

  /** Corta la búsqueda anterior del mismo teléfono; si la que llegó tarde es esta, se corta a sí misma. */
  function tomarTurno(quien: string, turno: number, corte: AbortController): void {
    const anterior = ultimas.leer(quien);
    if (anterior && anterior.turno > turno) return corte.abort();
    if (anterior && anterior.turno < turno) anterior.corte.abort();
    ultimas.guardar(quien, { turno, corte });
  }

  async function buscar(
    { texto, sesion, turno }: Extract<PedidoReferentes, { accion: 'buscar' }>,
    userId: string,
    cronometro: Cronometro,
    signal: AbortSignal | undefined,
  ): Promise<RespuestaDelManejador> {
    const corte = new AbortController();
    const soltar = atarA(signal, corte);
    try {
      if (sesion !== undefined && turno !== undefined) tomarTurno(`${userId} ${sesion}`, turno, corte);
      const busqueda = wikimedia.buscarPersonas(texto, { signal: corte.signal, cronometro });
      const tablas = tablasListas || corte.signal.aborted ? undefined : cronometro.medir('tablas', comprobarTablas);
      const [encontrado] = await Promise.all([busqueda, tablas]);
      return { status: 200, body: encontrado };
    } catch (error) {
      cronometro.anotar(seCancelo(error) ? 'cancelada' : 'con error');
      if (seCancelo(error)) return fallo('error', PEDIDO_CORTADO);
      throw error;
    } finally {
      soltar();
      console.info('[referentes] búsqueda:', cronometro.resumen());
    }
  }

  // Los looks: el paso que comparten las fichas nuevas y las que ya existen -------------------------------------------

  /**
   * Las que quedaron de un intento anterior más las que falte pedir. Usar las guardadas se puede siempre; buscar, solo si no hay
   * que esperar ni se llegó al tope del día.
   */
  async function encontrarCandidatas(buscador: BuscadorDeFotos, persona: PersonaPublica, inicio: number): Promise<FotosParaLooks> {
    const tiempo = () => quedan(inicio, HASTA_LAS_BUSQUEDAS_MS);
    for (let esperado = 0; ; esperado += ENTRE_CONSULTAS_MS) {
      const leidas = await store.getCandidatas(persona.id);
      const candidatas = tandas.vigentes(leidas);
      if (!tandas.pendientes(leidas)) return { candidatas, sinNovedades: false, proximo: null };
      const bloqueo = bloqueoDe(leidas.control, now());
      // Alguien las está buscando para "Elegir fotos": son estas mismas.
      const conviene = bloqueo?.motivo === 'en_curso' && esperado < HASTA_LAS_BUSQUEDAS_MS && tiempo() > 0;
      if (bloqueo && !conviene) return { candidatas, sinNovedades: true, proximo: bloqueo.hasta };
      const hecha = bloqueo ? null : await tandas.completar({ buscador, persona, leidas, quedan: tiempo });
      if (hecha) {
        // Se guardan ya: si después falla la IA, el próximo intento no gasta otras búsquedas.
        await conTope(store.guardarCandidatas(persona.id, hecha.guardadas), PARA_CERRAR_MS).catch((error: unknown) =>
          registrar('guardar las fotos encontradas', error),
        );
        return { candidatas: tandas.vigentes(hecha.guardadas), sinNovedades: hecha.nuevas === 0, proximo: hecha.guardadas.control.proximo };
      }
      await sleep(ENTRE_CONSULTAS_MS);
    }
  }

  /**
   * Lo que devuelve se guarda para todos. Si algo falló se usa lo que salió bien. `anteriores` son los que ya se ven, si estaban
   * incompletos: nunca quedan menos que esos. Lanza un error si la IA no contestó.
   */
  async function buscarYElegir(
    { buscador, elegir }: HerramientasDeLooks,
    persona: PersonaPublica,
    inicio: number,
    hastaElegir: number,
    anteriores: LookReferente[] | null,
  ): Promise<LooksElegidos> {
    const { candidatas: todas, sinNovedades, proximo } = await encontrarCandidatas(buscador, persona, inicio);
    // Todavía falta algo y no llegó ninguna foto: con las mismas, la IA diría lo mismo. Con todo se le pregunta siempre, porque
    // pudo haber fallado antes de ver las últimas y lo que queda es definitivo.
    if (anteriores && sinNovedades && proximo) {
      return { looks: anteriores, proximoIntento: proximo, ficha: null };
    }
    const candidatas = primeroLosLooks(anteriores ?? [], todas).slice(0, MAX_CANDIDATAS_LOOKS);
    const miniaturas = await bajarMiniaturas(
      candidatas.map(({ miniatura }) => miniatura),
      { esPropia: esMiniaturaPropia, quedanMs: quedan(inicio, HASTA_LAS_MINIATURAS_MS), fetchImpl },
    );
    // La IA contesta con el lugar de cada foto en la lista que recibió: la que no se pudo bajar no está en esa lista.
    const mostradas = candidatas.flatMap((candidata, i) => {
      const miniatura = miniaturas[i];
      return miniatura ? [{ candidata, miniatura }] : [];
    });

    let eleccion: LooksYFicha = { elegidas: [], ficha: null };
    if (mostradas.length > 0) {
      const { nombre, alias, instagram } = persona;
      const paraLaIA = mostradas.map(({ candidata: { titulo, sitio, sinNombre }, miniatura }) => ({
        titulo,
        sitio,
        ...(sinNombre ? { sinNombre } : {}),
        miniatura,
      }));
      eleccion = await siHayTiempo(() => elegir({ nombre, alias, instagram }, paraLaIA), quedan(inicio, hastaElegir));
    }
    const looks = [...new Set(eleccion.elegidas)]
      .flatMap((lugar) => (mostradas[lugar] ? [aLook(mostradas[lugar].candidata)] : []))
      .slice(0, MAX_LOOKS);

    const alcanzan = looks.length >= MIN_LOOKS_PARA_FICHA;
    let proximoIntento = proximo;
    if (mostradas.length * 2 < candidatas.length) {
      registrar('miniaturas', { code: 'a_medias', message: `Se bajaron ${mostradas.length} de ${candidatas.length}.` });
      const quedaronPocas = !alcanzan || looks.length < (anteriores?.length ?? 0);
      if (quedaronPocas) proximoIntento ??= esperaDesde(now(), ESPERA_SI_FALLA_MS);
    }
    if (anteriores && looks.length < anteriores.length) return { looks: anteriores, proximoIntento, ficha: null };
    // Que no haya ninguna no se puede dar por hecho si falló una parte.
    if (looks.length === 0 && proximoIntento) return { looks: null, proximoIntento, ficha: null };
    return { looks, proximoIntento, ficha: alcanzan ? eleccion.ficha : null };
  }

  const herramientas = (): HerramientasDeLooks | null =>
    buscadorDeFotos && elegirLooks ? { buscador: buscadorDeFotos, elegir: elegirLooks } : null;

  // Una ficha nueva ----------------------------------------------------------------------------------------------------

  /**
   * Los looks de alguien que todavía no tiene ficha. Nunca falla: sin ellos la ficha se arma igual. Si ni se intentó (falta
   * la clave, el SQL o el tiempo) no se posterga nada: los busca el próximo que la abra.
   */
  async function looksDeFichaNueva(persona: PersonaPublica, inicio: number): Promise<{ estado: EstadoDeLooks; ficha: FichaEstilo | null }> {
    const sinIntentar = { estado: { looks: null, proximoIntento: null }, ficha: null };
    const deLooks = herramientas();
    if (!deLooks || pasaron(inicio) > HASTA_EMPEZAR_LOOKS_MS) return sinIntentar;
    try {
      await comprobarTablasDeLooks();
    } catch (error) {
      registrar('tablas de los looks', error);
      return sinIntentar;
    }
    try {
      const { ficha, ...estado } = await buscarYElegir(deLooks, persona, inicio, HASTA_ELEGIR_EN_FICHA_MS, null);
      return { estado, ficha };
    } catch (error) {
      registrar('looks de una ficha nueva', error);
      return { estado: { looks: null, proximoIntento: esperaDesde(now(), ESPERA_SI_FALLA_MS) }, ficha: null };
    }
  }

  async function generarYGuardar(
    reserva: string,
    { persona, foto }: { persona: PersonaPublica; foto: FotoReferente | null },
    generar: GenerarEstilo,
    inicio: number,
  ): Promise<RespuestaDelManejador> {
    let cierre: CierreDeReserva = 'fallida';
    try {
      const { estado, ficha: segunLasFotos } = await looksDeFichaNueva(persona, inicio);
      let estilo = segunLasFotos;
      if (!estilo) {
        const { nombre, ocupacion, resumenWikipedia } = persona;
        const resultado = await siHayTiempo(() => generar({ nombre, ocupacion, resumenWikipedia }), quedan(inicio, HASTA_LA_IA_MS));
        cierre = 'invalida'; // desde acá la consulta ya se gastó: cuenta en el límite aunque no salga una ficha
        if (resultado.tipo === 'sin-informacion') {
          cierre = 'sin_informacion';
          return fallo('sin_informacion');
        }
        if (resultado.tipo === 'invalida') {
          registrar('ficha', { code: 'invalida', message: 'La respuesta de la IA no alcanza para armar una ficha.' });
          return fallo('error', 502);
        }
        estilo = resultado.ficha;
      }
      cierre = 'invalida';
      const ficha = await store.guardar(aFila(persona, estilo, foto), estado);
      cierre = 'guardada';
      return { status: 200, body: { ficha } };
    } finally {
      // Siempre se cierra. Si falla el cierre se anota y nada más: lo que importa es lo que pasó antes.
      await conTope(store.cerrar(reserva, cierre), PARA_CERRAR_MS).catch((error: unknown) => registrar('cerrar la reserva', error));
    }
  }

  async function armarFicha(userId: string, id: string, inicio: number): Promise<RespuestaDelManejador> {
    const guardada = await store.getFicha(id);
    if (guardada) return { status: 200, body: { ficha: guardada } };
    if (!generarEstilo) {
      registrar('ficha', { code: 'sin clave', message: 'Falta el secreto GEMINI_API_KEY.' });
      return fallo('no_disponible');
    }

    // Se revisa de nuevo quién es: del pedido solo se toma el id, nunca el nombre ni la edad.
    const encontrada = await wikimedia.getPersona(id);
    if (!encontrada) return fallo('no_encontrado');

    let reserva = await store.reservar(userId, id, LIMITE_FICHAS_POR_DIA);
    // Otra persona la está armando: se vuelve a preguntar hasta que esté. Si al otro le falló, la reserva pasa a esta.
    for (let esperado = 0; reserva.estado === 'en_curso'; esperado += ENTRE_CONSULTAS_MS) {
      if (Math.max(esperado, pasaron(inicio)) >= HASTA_OTRO_PEDIDO_MS) return fallo('error', 503);
      await sleep(ENTRE_CONSULTAS_MS);
      reserva = await store.reservar(userId, id, LIMITE_FICHAS_POR_DIA);
    }

    switch (reserva.estado) {
      case 'ok':
        return generarYGuardar(reserva.id, encontrada, generarEstilo, inicio);
      case 'limite':
        return fallo('limite_diario');
      case 'sin_informacion':
        return fallo('sin_informacion');
      default: {
        const ficha = await store.getFicha(id); // 'existe': la acaba de guardar otra persona
        return ficha ? { status: 200, body: { ficha } } : fallo('error');
      }
    }
  }

  // Los looks de una ficha que ya existe -------------------------------------------------------------------------------

  /** Con la reserva ya ganada. Si algo falla, todo queda como estaba y se prueba más tarde: no es un error para nadie. */
  async function elegirYGuardarLooks(
    id: string,
    anteriores: LookReferente[] | null,
    deLooks: HerramientasDeLooks,
    inicio: number,
  ): Promise<RespuestaDelManejador> {
    const postergar = (hasta: Date) =>
      conTope(store.postergarLooks(id, hasta), PARA_CERRAR_MS).catch((error: unknown) => registrar('postergar los looks', error));
    try {
      const encontrada = await wikimedia.getPersona(id);
      if (!encontrada) {
        // Ya no pasa la revisión (por ejemplo, se corrigió su edad): no falló nada, así que no hay qué reintentar.
        await postergar(now());
        return conLooks([], null, null);
      }
      const { looks, proximoIntento, ficha } = await buscarYElegir(deLooks, encontrada.persona, inicio, HASTA_LA_IA_MS, anteriores);
      if (!looks) {
        await postergar(proximoIntento);
        return conLooks([], null, proximoIntento);
      }
      const fila = await store.guardarLooks(id, { looks, proximoIntento }, ficha && aEstilo(ficha));
      if (fila) return conLooks(looks, ficha && fila, proximoIntento);
      const losDeOtro = await store.getLooks(id); // la reserva venció y otra persona los completó antes: valen los de ella
      return conLooks(losDeOtro?.looks ?? [], losDeOtro?.ficha ?? null, losDeOtro ? losDeOtro.proximoIntento : now());
    } catch (error) {
      registrar('looks', error);
      const proximoIntento = esperaDesde(now(), ESPERA_SI_FALLA_MS);
      await postergar(proximoIntento);
      return conLooks(anteriores ?? [], null, proximoIntento);
    }
  }

  /** Se eligen una sola vez por persona y no cuentan en el límite diario: no pasan por la reserva de fichas. */
  async function completarLooks(id: string, inicio: number): Promise<RespuestaDelManejador> {
    for (let esperado = 0; ; esperado += ENTRE_CONSULTAS_MS) {
      const guardados = await store.getLooks(id);
      if (!guardados) return fallo('no_encontrado');
      const { looks, proximoIntento, ficha } = guardados;
      const ahora = now();
      const hayQueEsperar = proximoIntento !== null && proximoIntento > ahora && !esEsperaVieja(proximoIntento, ahora);
      const deLooks = herramientas();
      // Los que hay se ven enseguida, también mientras alguien los completa. Van con la ficha: quien esperó a que otro los
      // eligiera también tiene que ver el texto nuevo.
      if (looks && (!proximoIntento || hayQueEsperar || !deLooks)) return conLooks(looks, ficha, proximoIntento);
      if (!elegirLooks) {
        registrar('looks', { code: 'sin clave', message: 'Falta el secreto GEMINI_API_KEY.' });
        return fallo('no_disponible');
      }
      if (!deLooks) return conLooks([], null, ahora); // no se posterga: el día que se cargue la clave, se completan al abrirlas
      if (hayQueEsperar && !estaEnCurso(proximoIntento, ahora)) return conLooks([], null, proximoIntento); // falló hace poco

      const transcurrido = Math.max(esperado, pasaron(inicio));
      if (!hayQueEsperar) {
        if (transcurrido > HASTA_EMPEZAR_LOOKS_MS) return looks ? conLooks(looks, ficha, proximoIntento) : fallo('error', 503);
        await comprobarTablasDeLooks();
        if (await store.reservarLooks(id, guardados, reservaDesde(ahora))) return elegirYGuardarLooks(id, looks, deLooks, inicio);
        if (looks) return conLooks(looks, ficha, proximoIntento); // los empezó a completar otra persona justo antes
      }
      // Los está eligiendo otra persona. Se vuelve a mirar hasta que estén.
      if (transcurrido >= HASTA_LA_IA_MS) return fallo('error', 503);
      await sleep(ENTRE_CONSULTAS_MS);
    }
  }

  async function atender({ token, body, signal }: PedidoAlManejador, inicio: number): Promise<RespuestaDelManejador> {
    const cronometro = crearCronometro(now);
    const userId = token ? await cronometro.medir('cuenta', () => autenticar(token)) : null;
    if (!userId) return fallo('no_autorizado');
    const pedido = leerPedido(body);
    switch (pedido?.accion) {
      case 'buscar':
        return buscar(pedido, userId, cronometro, signal);
      case 'ficha':
        return armarFicha(userId, pedido.id, inicio);
      case 'looks':
        return completarLooks(pedido.id, inicio);
      case 'puede_elegir':
        return versiones.puedeElegir();
      case 'candidatas':
        return versiones.candidatas(pedido.id, inicio);
      case 'mas_candidatas':
        return versiones.masCandidatas(pedido.id, inicio);
      case 'version':
        return versiones.version(userId, pedido.id, pedido.fotos, inicio);
      case 'prendas':
        return prendas(userId, pedido.id, pedido.foto, inicio);
      default:
        return fallo('pedido_invalido');
    }
  }

  return async (pedido) => {
    try {
      return await conTope(atender(pedido, now().getTime()), TIEMPO_MAXIMO_MS);
    } catch (error) {
      registrar('pedido', error);
      return faltaLaMigracion(error) ? fallo('no_disponible') : fallo('error', estadoDelError(error));
    }
  };
}
