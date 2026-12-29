/**
 * El corazón de la Edge Function `referentes`: qué se contesta a cada pedido. No sabe de HTTP ni de Deno (eso está en
 * supabase/functions/referentes/entry.ts) y recibe todo lo de afuera por parámetro, así se puede probar entero.
 */
import type { FichaEstilo } from '../../domain/entities/FichaEstilo';
import { esIdDeWikidata, type FotoReferente, type LookReferente } from '../../domain/entities/Referente';
import { MIN_LETRAS_BUSQUEDA } from '../../domain/usecases/BuscarReferentes';
import { BuscadorDeFotosError, type BuscadorDeFotos } from './buscadorDeFotos';
import { busquedasDeLooks, prepararCandidatas, type ResultadoDeBusqueda } from './candidatasLooks';
import {
  LIMITE_FICHAS_POR_DIA,
  MAX_LOOKS,
  MIN_LOOKS_PARA_FICHA,
  type CandidataLook,
  type CodigoError,
  type ElegirLooksYFicha,
  type FilaReferente,
  type GenerarEstilo,
  type LooksYFicha,
  type PedidoReferentes,
  type PersonaPublica,
  type RespuestaReferentes,
} from './contract';
import { bajarMiniaturas } from './miniaturas';
import { faltaLaMigracion, type CierreDeReserva, type EstadoDeLooks, type EstiloDeFila, type ReferentesStore } from './store';
import type { Wikimedia } from './wikimedia';

export interface DependenciasReferentes {
  /** El id de la cuenta del token, o null si el token no es de una cuenta. */
  autenticar(token: string): Promise<string | null>;
  store: ReferentesStore;
  wikimedia: Wikimedia;
  /** null = falta el secreto con la clave de Gemini. */
  generarEstilo: GenerarEstilo | null;
  /** null = falta el secreto con la clave de Gemini. */
  elegirLooks: ElegirLooksYFicha | null;
  /** null = falta el secreto con la clave del buscador: las fichas van sin fotos. */
  buscadorDeFotos: BuscadorDeFotos | null;
  /** Para bajar las miniaturas. */
  fetchImpl?: typeof fetch;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
}

export interface RespuestaDelManejador {
  status: number;
  body: RespuestaReferentes;
}

export type ManejadorReferentes = (pedido: { token: string | null; body: unknown }) => Promise<RespuestaDelManejador>;

const MAX_LETRAS_BUSQUEDA = 80;

// Todos los "hasta" se cuentan desde que llegó el pedido.
// iOS corta los pedidos a los 60 segundos: se contesta antes, con margen para el viaje.
const TIEMPO_MAXIMO_MS = 54_000;
/** Hasta cuándo se espera a la IA: lo que falta para el máximo es para guardar y cerrar. */
const HASTA_LA_IA_MS = 48_000;
/** Hasta cuándo se espera la ficha que está armando otra persona. Si el otro falla, queda tiempo para armarla acá. */
const HASTA_OTRO_PEDIDO_MS = 36_000;
const ENTRE_CONSULTAS_MS = 1_500;
const PARA_CERRAR_MS = 4_000;
/** Con menos que esto no se empieza: se gastaría una consulta que no llega a contestar. */
const MINIMO_PARA_UN_PASO_MS = 5_000;

// Los looks, paso a paso: buscar las fotos, bajar las miniaturas y que la IA elija. Cada uno tiene su hora de terminar.
/** Pasado esto no se arranca. */
const HASTA_EMPEZAR_LOOKS_MS = 10_000;
const HASTA_LAS_BUSQUEDAS_MS = 17_000;
const HASTA_LAS_MINIATURAS_MS = 23_000;
/** En una ficha nueva. Si la IA no eligió para entonces, queda tiempo para armarla sin las fotos. */
const HASTA_ELEGIR_EN_FICHA_MS = 38_000;
/** Cuánto dura la reserva de quien los está eligiendo. Si se corta por el camino, vence sola. */
const RESERVA_LOOKS_MS = 2 * 60_000;
/** Hasta qué fecha se toma como una reserva. El margen es porque los relojes de dos servidores pueden no coincidir. */
const LOOKS_EN_CURSO_MS = RESERVA_LOOKS_MS + 30_000;
const HORA_MS = 60 * 60_000;
/** Si algo falla se prueba al otro día. Son 20 horas y no 24 para que alcance con abrir la ficha a la misma hora. */
const ESPERA_SI_FALLA_MS = 20 * HORA_MS;
/** Cuánto sirven las fotos encontradas si la IA falló: pasado un mes, sus miniaturas ya no están. */
const VIDA_CANDIDATAS_MS = 25 * 24 * HORA_MS;

// Nunca un 404: para la app, un 404 quiere decir que la función no está publicada.
const ESTADO_HTTP: Record<CodigoError, number> = {
  no_autorizado: 401,
  pedido_invalido: 400,
  no_encontrado: 422,
  sin_informacion: 422,
  limite_diario: 429,
  no_disponible: 503,
  error: 500,
};

const fallo = (error: CodigoError, status = ESTADO_HTTP[error]): RespuestaDelManejador => ({ status, body: { error } });
const conLooks = (looks: LookReferente[], ficha: FilaReferente | null): RespuestaDelManejador => ({ status: 200, body: { looks, ficha } });
/** No hay fotos para mostrar, y no es un error: la ficha se ve igual. */
const sinLooks = () => conLooks([], null);

class TiempoAgotado extends Error {
  readonly code = 'tiempo';
}

/** Falló una parte y con el resto no alcanza: no se puede dar por hecho que esa persona no tiene fotos. */
class LooksAMedias extends Error {
  readonly code = 'a_medias';
}

/** Lo que dure `tarea`, pero no más de `ms`. La tarea sigue sola: por eso cada una cierra lo que abrió. */
async function conTope<T>(tarea: Promise<T>, ms: number): Promise<T> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  const tope = new Promise<never>((_, rechazar) => {
    reloj = setTimeout(() => rechazar(new TiempoAgotado('Se acabó el tiempo del pedido.')), Math.max(0, ms));
  });
  try {
    return await Promise.race([tarea, tope]);
  } finally {
    clearTimeout(reloj);
  }
}

/** Para lo que gasta un cupo: si ya no hay tiempo para que conteste, ni se pide. */
async function siHayTiempo<T>(tarea: () => Promise<T>, ms: number): Promise<T> {
  if (ms < MINIMO_PARA_UN_PASO_MS) throw new TiempoAgotado('No queda tiempo para otro paso.');
  return conTope(tarea(), ms);
}

/** Solo el código y el mensaje del error: nunca el token, una clave ni datos de la cuenta. */
function registrar(donde: string, error: unknown): void {
  const { code, status, message } = (error ?? {}) as { code?: unknown; status?: unknown; message?: unknown };
  const texto = String(message ?? '')
    // Algunos errores de Google citan la clave, y la del buscador de fotos viaja en la dirección del pedido.
    .replace(/api_key(?::|=|%3D)[^\s'"&]+|AIza[\w-]+/gi, '[clave]')
    .slice(0, 200);
  console.error(`[referentes] ${donde}:`, String(code ?? status ?? 'sin código'), texto);
}

/** Un buscador solo falla con sus propios errores. Cualquier otro puede traer la dirección, con la clave: no se lee. */
const fallaDelBuscador = (error: unknown): Error =>
  error instanceof BuscadorDeFotosError || error instanceof TiempoAgotado
    ? error
    : new BuscadorDeFotosError('proveedor', 'El buscador de fotos falló sin decir por qué.');

function leerPedido(body: unknown): PedidoReferentes | null {
  const { accion, texto, id } = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>;
  switch (accion) {
    case 'ficha':
    case 'looks':
      return esIdDeWikidata(id) ? { accion, id } : null;
    case 'buscar': {
      const limpio = typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ') : '';
      return limpio.length < MIN_LETRAS_BUSQUEDA || limpio.length > MAX_LETRAS_BUSQUEDA ? null : { accion, texto: limpio };
    }
    default:
      return null;
  }
}

const aEstilo = (ficha: FichaEstilo): EstiloDeFila => ({
  descripcion: ficha.resumen,
  estilo: ficha.estilo,
  estilos: ficha.etiquetas,
  paleta: ficha.paleta,
  cortes: ficha.cortes,
  prendas: ficha.prendasClave,
  claves: ficha.claves,
  formalidad: ficha.formality ?? null,
  formalidad_min: ficha.formalityRange?.[0] ?? null,
  formalidad_max: ficha.formalityRange?.[1] ?? null,
  tolerancia_estampas: ficha.graphics ?? null,
  confianza: ficha.confianza,
});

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

/** El título queda afuera: sirvió para saber de quién es la foto. */
const aLook = ({ url, miniatura, paginaUrl, sitio }: CandidataLook): LookReferente => ({ url, miniatura, paginaUrl, sitio });

/** La IA no contestó: si fue por saturación o por la red, conviene reintentar en un rato (503). */
function estadoDelError(error: unknown): number {
  const { name, saturated, network } = (error ?? {}) as { name?: unknown; saturated?: unknown; network?: unknown };
  if (saturated === true || network === true || error instanceof TiempoAgotado) return 503;
  return name === 'GeminiApiError' || name === 'WikimediaError' ? 502 : 500;
}

/** Lo que hace falta para los looks: quién busca las fotos y quién las elige. */
interface HerramientasDeLooks {
  buscador: BuscadorDeFotos;
  elegir: ElegirLooksYFicha;
}

interface LooksElegidos {
  looks: LookReferente[]; // vacío = se buscó bien y ninguna sirve
  ficha: FichaEstilo | null; // null = no alcanzan para saber cómo se viste
}

export function createManejador({
  autenticar,
  store,
  wikimedia,
  generarEstilo,
  elegirLooks,
  buscadorDeFotos,
  fetchImpl = fetch,
  now = () => new Date(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: DependenciasReferentes): ManejadorReferentes {
  // Se comprueban una vez mientras la función siga viva.
  let tablasListas = false;
  let tablasDeLooksListas = false;

  const pasaron = (inicio: number) => now().getTime() - inicio;
  const quedan = (inicio: number, hasta: number) => hasta - pasaron(inicio);
  /** La fecha de dentro de `ms`; con un número negativo, la de antes. */
  const fechaA = (ms: number) => new Date(now().getTime() + ms);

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

  async function buscar(texto: string): Promise<RespuestaDelManejador> {
    const [resultados] = await Promise.all([wikimedia.buscarPersonas(texto), comprobarTablas()]);
    return { status: 200, body: { resultados } };
  }

  // Los looks: el paso que comparten las fichas nuevas y las que ya existen -------------------------------------------

  /** Las que quedaron de un intento anterior o, si no hay, las que encuentre el buscador. */
  async function encontrarCandidatas(
    buscador: BuscadorDeFotos,
    persona: PersonaPublica,
    inicio: number,
  ): Promise<{ candidatas: CandidataLook[]; faltaAlguna: boolean }> {
    const guardadas = await store.getCandidatas(persona.id, fechaA(-VIDA_CANDIDATAS_MS));
    if (guardadas) return { candidatas: guardadas, faltaAlguna: false };

    const tiempo = quedan(inicio, HASTA_LAS_BUSQUEDAS_MS);
    const busquedas = busquedasDeLooks(persona);
    const respuestas = await Promise.allSettled(busquedas.map(({ consulta }) => siHayTiempo(() => buscador.buscar(consulta), tiempo)));
    const resultados: ResultadoDeBusqueda[] = [];
    const fallas: Error[] = [];
    respuestas.forEach((respuesta, i) => {
      const { origen } = busquedas[i];
      if (respuesta.status === 'fulfilled') {
        resultados.push({ origen, fotos: respuesta.value });
      } else {
        fallas.push(fallaDelBuscador(respuesta.reason));
        registrar(`búsqueda de fotos (${origen})`, fallas[fallas.length - 1]);
      }
    });
    if (resultados.length === 0) throw fallas[0] ?? new LooksAMedias('No se hizo ninguna búsqueda.');

    const candidatas = prepararCandidatas(persona, resultados);
    if (fallas.length === 0) {
      // Se guardan ya: si después falla la IA, el próximo intento no gasta otras búsquedas.
      await conTope(store.guardarCandidatas(persona.id, candidatas, now()), PARA_CERRAR_MS).catch((error: unknown) =>
        registrar('guardar las fotos encontradas', error),
      );
    }
    return { candidatas, faltaAlguna: fallas.length > 0 };
  }

  /** Lo que devuelve es definitivo y se guarda para todos. Si algo falló y no alcanza para decidir, lanza un error. */
  async function buscarYElegir(
    { buscador, elegir }: HerramientasDeLooks,
    persona: PersonaPublica,
    inicio: number,
    hastaElegir: number,
  ): Promise<LooksElegidos> {
    const { candidatas, faltaAlguna } = await encontrarCandidatas(buscador, persona, inicio);
    const miniaturas = await bajarMiniaturas(
      candidatas.map(({ miniatura }) => miniatura),
      { esPropia: (direccion) => buscador.esMiniaturaPropia(direccion), quedanMs: quedan(inicio, HASTA_LAS_MINIATURAS_MS), fetchImpl },
    );
    // La IA contesta con el lugar de cada foto en la lista que recibió: la que no se pudo bajar no está en esa lista.
    const mostradas = candidatas.flatMap((candidata, i) => {
      const miniatura = miniaturas[i];
      return miniatura ? [{ candidata, miniatura }] : [];
    });

    let eleccion: LooksYFicha = { elegidas: [], ficha: null };
    if (mostradas.length > 0) {
      const { nombre, alias, instagram } = persona;
      const paraLaIA = mostradas.map(({ candidata: { titulo, sitio }, miniatura }) => ({ titulo, sitio, miniatura }));
      eleccion = await siHayTiempo(() => elegir({ nombre, alias, instagram }, paraLaIA), quedan(inicio, hastaElegir));
    }
    const looks = [...new Set(eleccion.elegidas)]
      .flatMap((lugar) => (mostradas[lugar] ? [aLook(mostradas[lugar].candidata)] : []))
      .slice(0, MAX_LOOKS);

    const alcanzan = looks.length >= MIN_LOOKS_PARA_FICHA;
    const aMedias = faltaAlguna || mostradas.length * 2 < candidatas.length;
    if (aMedias && !alcanzan) {
      const bajadas = `se bajaron ${mostradas.length} de ${candidatas.length} miniaturas`;
      throw new LooksAMedias(`Falló una parte: ${bajadas} y quedaron ${looks.length} fotos buenas.`);
    }
    return { looks, ficha: alcanzan ? eleccion.ficha : null };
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
      const { looks, ficha } = await buscarYElegir(deLooks, persona, inicio, HASTA_ELEGIR_EN_FICHA_MS);
      return { estado: { looks, proximoIntento: null }, ficha };
    } catch (error) {
      registrar('looks de una ficha nueva', error);
      return { estado: { looks: null, proximoIntento: fechaA(ESPERA_SI_FALLA_MS) }, ficha: null };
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

  /** Con la reserva ya ganada. Si algo falla, la ficha queda como estaba y se prueba otro día: no es un error para nadie. */
  async function elegirYGuardarLooks(id: string, deLooks: HerramientasDeLooks, inicio: number): Promise<RespuestaDelManejador> {
    let guardados = false;
    try {
      const encontrada = await wikimedia.getPersona(id);
      if (!encontrada) return sinLooks(); // ya no pasa la revisión (por ejemplo, se corrigió su edad)
      const { looks, ficha } = await buscarYElegir(deLooks, encontrada.persona, inicio, HASTA_LA_IA_MS);
      const fila = await store.guardarLooks(id, looks, ficha && aEstilo(ficha));
      guardados = true;
      if (fila) return conLooks(looks, ficha && fila);
      const losDeOtro = await store.getLooks(id); // la reserva venció y otra persona llegó antes: valen los de ella
      return losDeOtro?.looks ? conLooks(losDeOtro.looks, losDeOtro.ficha) : sinLooks();
    } catch (error) {
      registrar('looks', error);
      return sinLooks();
    } finally {
      if (!guardados) {
        await conTope(store.postergarLooks(id, fechaA(ESPERA_SI_FALLA_MS)), PARA_CERRAR_MS).catch((error: unknown) =>
          registrar('postergar los looks', error),
        );
      }
    }
  }

  /** Se eligen una sola vez por persona y no cuentan en el límite diario: no pasan por la reserva de fichas. */
  async function completarLooks(id: string, inicio: number): Promise<RespuestaDelManejador> {
    for (let esperado = 0; ; esperado += ENTRE_CONSULTAS_MS) {
      const guardados = await store.getLooks(id);
      if (!guardados) return fallo('no_encontrado');
      // Va con la ficha: quien esperó a que otro los eligiera también tiene que ver el texto nuevo.
      if (guardados.looks) return conLooks(guardados.looks, guardados.ficha);
      if (!elegirLooks) {
        registrar('looks', { code: 'sin clave', message: 'Falta el secreto GEMINI_API_KEY.' });
        return fallo('no_disponible');
      }
      const deLooks = herramientas();
      if (!deLooks) return sinLooks(); // no se posterga: el día que se cargue la clave, se completan al abrirlas

      const transcurrido = Math.max(esperado, pasaron(inicio));
      const ahora = now();
      const falta = (guardados.proximoIntento?.getTime() ?? 0) - ahora.getTime();
      if (falta > LOOKS_EN_CURSO_MS) return sinLooks(); // falló hace poco: se prueba otro día
      if (falta <= 0) {
        if (transcurrido > HASTA_EMPEZAR_LOOKS_MS) return fallo('error', 503);
        await comprobarTablasDeLooks();
        if (await store.reservarLooks(id, ahora, fechaA(RESERVA_LOOKS_MS))) return elegirYGuardarLooks(id, deLooks, inicio);
      }
      // Una fecha tan cercana es una reserva: los está eligiendo otra persona. Se vuelve a mirar hasta que estén.
      if (transcurrido >= HASTA_LA_IA_MS) return fallo('error', 503);
      await sleep(ENTRE_CONSULTAS_MS);
    }
  }

  async function atender(token: string | null, body: unknown, inicio: number): Promise<RespuestaDelManejador> {
    const userId = token ? await autenticar(token) : null;
    if (!userId) return fallo('no_autorizado');
    const pedido = leerPedido(body);
    switch (pedido?.accion) {
      case 'buscar':
        return buscar(pedido.texto);
      case 'ficha':
        return armarFicha(userId, pedido.id, inicio);
      case 'looks':
        return completarLooks(pedido.id, inicio);
      default:
        return fallo('pedido_invalido');
    }
  }

  return async ({ token, body }) => {
    try {
      return await conTope(atender(token, body, now().getTime()), TIEMPO_MAXIMO_MS);
    } catch (error) {
      registrar('pedido', error);
      return faltaLaMigracion(error) ? fallo('no_disponible') : fallo('error', estadoDelError(error));
    }
  };
}
