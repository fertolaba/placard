import type { ResultadoReferente } from '../../domain/entities/Referente';
import type { BusquedaDeReferentes, MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { enPalabras, esElMismoNombre, nombreCoincide } from '../../domain/services/nombreCoincide';
import {
  buscarEntreConocidos,
  buscarParecidos,
  cambioDeLugar,
  primeroLosExactos,
  reconocer,
  seAdelantoAlguien,
  unirResultados,
} from '../../domain/services/resultadosReferentes';
import { MIN_LETRAS_BUSQUEDA } from '../../domain/usecases/BuscarReferentes';
import { motivoDe } from './mensajes';

/** Lo que se espera después de la última letra antes de buscar en internet. */
export const ESPERA_BUSQUEDA_MS = 400;
/** Cuando alguien queda donde se veía a otro, lo que se ignoran los toques: el dedo iba a quien estaba ahí antes. */
export const PAUSA_TOQUES_MS = 300;

export interface EstadoBusqueda {
  /**
   * 'corto' = faltan letras para buscar en internet. 'conocidos' = ya se ve alguien que la app conoce y coincide: en internet
   * se busca recién si lo piden (ver buscarYa).
   */
  fase: 'inicial' | 'corto' | 'conocidos' | 'buscando' | 'listo' | 'error';
  /** Los que la app ya conoce y, debajo, los de internet. En cualquier fase puede haber alguien para mostrar. */
  resultados: readonly ResultadoReferente[];
  motivo: MotivoReferentes | null; // solo con fase 'error'
  nadieMas: boolean; // se pidieron más artistas y en internet no había ninguno que no se viera ya
}

interface Respuesta extends BusquedaDeReferentes {
  texto: string;
  nadieMas: boolean;
}

const INICIAL: EstadoBusqueda = { fase: 'inicial', resultados: [], motivo: null, nadieMas: false };
const SIN_RESPUESTA: Respuesta = { texto: '', resultados: [], exactos: [], parecidas: false, nadieMas: false };

const limpiar = (texto: string) => texto.trim().replace(/\s+/g, ' ');

const tiene = (lista: readonly ResultadoReferente[], { id }: ResultadoReferente) => lista.some((uno) => uno.id === id);

/** Si uno es el otro con letras de más o de menos: "rosal" y "Rosalía" son la misma búsqueda, "rosa" y "drake" no. */
function esLaMismaBusqueda(uno: string, otro: string): boolean {
  const a = enPalabras(uno).join(' ');
  const b = enPalabras(otro).join(' ');
  return a !== '' && b !== '' && (a.startsWith(b) || b.startsWith(a));
}

/**
 * Busca mientras se escribe, sin saber nada de React (ver useBuscarReferentes):
 * - los que la app ya conoce aparecen con cada letra, sin esperar a nadie, en el orden de buscarEntreConocidos;
 * - si coincide alguno, no sale a internet hasta que lo pidan: lo que llegue va abajo y no mueve a los que se ven;
 * - si no coincide ninguno, muestra los parecidos, por si fue un error de tipeo, y busca en internet solo. De esa búsqueda,
 *   quien se llama exactamente como lo escrito va primero, aunque la lista se mueva (ver valeElToque);
 * - para buscar solo espera a que se deje de escribir y no lo hace con pocas letras;
 * - al cambiar el texto corta la búsqueda en camino: lo que conteste después no cuenta;
 * - si se vuelve al texto de la última respuesta, la usa y no busca de nuevo.
 */
export function crearBuscador(buscar: (texto: string, signal: AbortSignal) => Promise<BusquedaDeReferentes>) {
  let estado = INICIAL;
  let actual = ''; // lo escrito, sin espacios de más
  let conocidos: readonly ResultadoReferente[] = [];
  // De los conocidos, los que van con lo escrito y, si no va ninguno, los que se escriben casi igual.
  let coinciden: readonly ResultadoReferente[] = [];
  let parecidos: readonly ResultadoReferente[] = [];
  let respuesta = SIN_RESPUESTA; // la última que salió bien
  let noDisponible = false; // no va a aparecer mientras se escribe: no se insiste con cada letra
  let enCamino: AbortController | null = null;
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  let sinToquesHasta = 0;
  let dedoApoyadoEnLaPausa = false;
  const oyentes = new Set<() => void>();

  const publicar = (siguiente: EstadoBusqueda) => {
    estado = siguiente;
    oyentes.forEach((oyente) => oyente());
  };

  /** Una sola vez por cambio, en lo escrito o en los conocidos: son cientos. */
  const mirarLosConocidos = () => {
    coinciden = buscarEntreConocidos(conocidos, actual);
    parecidos = coinciden.length > 0 ? [] : buscarParecidos(conocidos, actual);
  };

  const mostrar = (
    fase: EstadoBusqueda['fase'],
    lista: readonly ResultadoReferente[],
    { motivo = null, alEscribir = false }: { motivo?: EstadoBusqueda['motivo']; alEscribir?: boolean } = {},
  ) => {
    const buscado = { texto: actual, exactos: esElMismoNombre(respuesta.texto, actual) ? respuesta.exactos : [] };
    // Si coincide alguien que la app conoce, ya viene ordenada: ninguno de internet se le adelanta.
    const resultados = coinciden.length > 0 ? lista : primeroLosExactos(lista, buscado);
    // Al escribir se espera que la lista cambie; si cambia sola, el dedo puede estar yendo a cualquier fila.
    const seMovio = alEscribir ? seAdelantoAlguien(estado.resultados, resultados, buscado) : cambioDeLugar(estado.resultados, resultados);
    if (seMovio) sinToquesHasta = Date.now() + PAUSA_TOQUES_MS;
    publicar({ fase, resultados, motivo, nadieMas: fase === 'listo' && respuesta.nadieMas });
  };

  const enPausa = () => Date.now() < sinToquesHasta;

  const cortar = () => {
    clearTimeout(temporizador);
    enCamino?.abort();
    enCamino = null;
  };

  const vaConLoEscrito = ({ nombre }: ResultadoReferente) => nombreCoincide(nombre, actual);

  /** Los que la app conoce y van con lo escrito, y los de internet que ya se veían y siguen yendo. */
  const paraLoEscrito = (visibles: readonly ResultadoReferente[]) => {
    const ultimos = reconocer(respuesta.resultados, conocidos);
    // Los parecidos son para cuando no coincide nadie.
    const sirvenLosAnteriores = esLaMismaBusqueda(actual, respuesta.texto) && !(respuesta.parecidas && coinciden.length > 0);
    const sigue = (uno: ResultadoReferente) => {
      if (actual.length < MIN_LETRAS_BUSQUEDA) return false;
      const deInternet = tiene(ultimos, uno) || !tiene(conocidos, uno);
      return deInternet && (sirvenLosAnteriores || vaConLoEscrito(uno));
    };
    const deInternet = visibles.filter(sigue);
    const deLaApp = coinciden.length > 0 ? coinciden : deInternet.some(vaConLoEscrito) ? [] : parecidos;
    return { deLaApp, deInternet };
  };

  /** Lo que contestó internet, debajo de los que ya se ven. */
  const conLaRespuesta = (visibles: readonly ResultadoReferente[], { resultados, parecidas }: BusquedaDeReferentes): ResultadoReferente[] => {
    const llegaron = reconocer(resultados, conocidos);
    if (coinciden.length > 0) return parecidas ? [...visibles] : unirResultados(visibles, llegaron);
    if (parecidas && visibles.some(vaConLoEscrito)) return visibles.filter(vaConLoEscrito);
    // Si en internet hay alguien que sí se llama así, no era un error de tipeo: los parecidos de la app se van.
    const quedanLosParecidos = parecidas || llegaron.length === 0;
    return unirResultados(
      visibles.filter((uno) => tiene(llegaron, uno) || vaConLoEscrito(uno) || (quedanLosParecidos && tiene(parecidos, uno))),
      llegaron,
    );
  };

  const pedir = () => {
    cortar();
    noDisponible = false;
    const corte = new AbortController();
    enCamino = corte;
    const texto = actual;
    if (estado.fase !== 'buscando') mostrar('buscando', estado.resultados);
    buscar(texto, corte.signal).then(
      (busqueda) => {
        if (enCamino !== corte) return; // se cortó
        enCamino = null;
        const resultados = conLaRespuesta(estado.resultados, busqueda);
        respuesta = { texto, ...busqueda, nadieMas: coinciden.length > 0 && resultados.length === estado.resultados.length };
        mostrar('listo', resultados);
      },
      (error: unknown) => {
        if (enCamino !== corte) return;
        enCamino = null;
        const motivo = motivoDe(error);
        noDisponible = motivo === 'no-disponible';
        mostrar('error', conLaRespuesta(estado.resultados, SIN_RESPUESTA), { motivo });
      },
    );
  };

  const pedirEnUnRato = () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(pedir, ESPERA_BUSQUEDA_MS);
  };

  return {
    estado: () => estado,

    suscribir(oyente: () => void): () => void {
      // La pantalla se había tapado a mitad de una búsqueda, que se cortó: se retoma.
      if (oyentes.size === 0 && estado.fase === 'buscando' && !enCamino) pedirEnUnRato();
      oyentes.add(oyente);
      return () => {
        oyentes.delete(oyente);
        if (oyentes.size === 0) cortar(); // se cerró la pantalla: no hace falta buscar
      };
    },

    /** Los que la app ya conoce (ver conocidosDelBuscador). Pueden llegar cuando ya hay una lista: se suman abajo. */
    conocer(siguientes: readonly ResultadoReferente[]): void {
      conocidos = siguientes;
      if (actual === '') return;
      mirarLosConocidos();
      const visibles = reconocer(estado.resultados, conocidos);
      const { deLaApp, deInternet } = paraLoEscrito(visibles);
      const lista = unirResultados(
        visibles.filter((uno) => tiene(deLaApp, uno) || tiene(deInternet, uno)),
        deLaApp,
      );
      // Estaba por buscar porque no coincidía nadie, y ahora sí: ya no hace falta.
      const yaNoHaceFalta = estado.fase === 'buscando' && !enCamino && coinciden.length > 0;
      if (yaNoHaceFalta) cortar();
      const fase = yaNoHaceFalta ? 'conocidos' : estado.fase;
      mostrar(fase, fase === 'listo' ? conLaRespuesta(lista, respuesta) : lista, { motivo: estado.motivo });
    },

    escribir(texto: string): void {
      const siguiente = limpiar(texto);
      if (siguiente === actual) return;
      actual = siguiente;
      cortar();
      mirarLosConocidos();

      const { deLaApp, deInternet } = paraLoEscrito(estado.resultados);
      const resultados = unirResultados(deLaApp, deInternet);
      const alEscribir = true;
      if (noDisponible) mostrar('error', resultados, { motivo: 'no-disponible', alEscribir });
      else if (actual === '') publicar(INICIAL);
      else if (actual.length < MIN_LETRAS_BUSQUEDA) mostrar('corto', resultados, { alEscribir });
      else if (actual === respuesta.texto) mostrar('listo', conLaRespuesta(resultados, respuesta), { alEscribir });
      else if (coinciden.length > 0) mostrar('conocidos', resultados, { alEscribir });
      else {
        mostrar('buscando', resultados, { alEscribir });
        pedirEnUnRato();
      }
    },

    /** Al apoyar el dedo en una fila. Quien toca sin apoyarlo, con el lector de pantalla, no pasa por acá. */
    apoyarElDedo(): void {
      dedoApoyadoEnLaPausa = enPausa();
    },

    /** Al soltarlo: false = la lista se acababa de mover cuando se apoyó o se soltó, y puede ser un toque equivocado. */
    valeElToque(): boolean {
      const vale = !dedoApoyadoEnLaPausa && !enPausa();
      dedoApoyadoEnLaPausa = false;
      return vale;
    },

    /** "Ver más artistas" y el botón "Buscar" del teclado: a internet, sin esperar. Si ya se está buscando o salió bien, no repite. */
    buscarYa(): void {
      if (actual.length >= MIN_LETRAS_BUSQUEDA && !enCamino && estado.fase !== 'listo') pedir();
    },

    reintentar(): void {
      if (actual.length >= MIN_LETRAS_BUSQUEDA) pedir();
    },
  };
}
