import type { ResultadoReferente } from '../../domain/entities/Referente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { MIN_LETRAS_BUSQUEDA } from '../../domain/usecases/BuscarReferentes';
import { motivoDe } from './mensajes';

/** Lo que se espera después de la última letra antes de buscar. */
export const ESPERA_BUSQUEDA_MS = 400;

export interface EstadoBusqueda {
  /** 'corto' = faltan letras para buscar. */
  fase: 'inicial' | 'corto' | 'buscando' | 'listo' | 'error';
  resultados: readonly ResultadoReferente[]; // mientras busca, los de la búsqueda anterior
  motivo: MotivoReferentes | null; // solo con fase 'error'
}

const INICIAL: EstadoBusqueda = { fase: 'inicial', resultados: [], motivo: null };
const CORTO: EstadoBusqueda = { fase: 'corto', resultados: [], motivo: null };

const limpiar = (texto: string) => texto.trim().replace(/\s+/g, ' ');

/**
 * Busca mientras se escribe, sin saber nada de React (ver useBuscarReferentes):
 * - espera a que se deje de escribir y no busca con pocas letras;
 * - una respuesta vieja nunca pisa a una más nueva;
 * - si el texto no cambió (o solo cambiaron los espacios), no vuelve a buscar.
 */
export function crearBuscador(buscar: (texto: string) => Promise<ResultadoReferente[]>) {
  let estado = INICIAL;
  let actual = ''; // lo escrito, sin espacios de más
  let pedido: string | null = null; // el último texto que se buscó
  let respuesta: EstadoBusqueda | null = null; // lo que contestó ese pedido; null = todavía no contestó
  let turno = 0; // sube con cada pedido: solo cuenta la respuesta del último
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const oyentes = new Set<() => void>();

  const publicar = (siguiente: EstadoBusqueda) => {
    estado = siguiente;
    oyentes.forEach((oyente) => oyente());
  };
  const buscando = () => publicar({ fase: 'buscando', resultados: estado.resultados, motivo: null });

  const pedir = () => {
    clearTimeout(temporizador);
    turno += 1;
    const esteTurno = turno;
    const texto = actual;
    pedido = texto;
    respuesta = null;
    if (estado.fase !== 'buscando') buscando();
    const contestar = (siguiente: EstadoBusqueda) => {
      if (esteTurno !== turno) return;
      respuesta = siguiente;
      // Si ya se está escribiendo otra cosa, se sigue en 'buscando' con lo que había.
      if (texto === actual) publicar(siguiente);
    };
    buscar(texto).then(
      (resultados) => contestar({ fase: 'listo', resultados, motivo: null }),
      (error: unknown) => contestar({ fase: 'error', resultados: [], motivo: motivoDe(error) }),
    );
  };

  return {
    estado: () => estado,

    suscribir(oyente: () => void): () => void {
      oyentes.add(oyente);
      return () => {
        oyentes.delete(oyente);
        if (oyentes.size === 0) clearTimeout(temporizador); // se cerró la pantalla: no hace falta buscar
      };
    },

    escribir(texto: string): void {
      const siguiente = limpiar(texto);
      if (siguiente === actual) return;
      actual = siguiente;
      if (respuesta?.motivo === 'no-disponible') return; // no va a aparecer mientras se escribe: el aviso queda fijo
      clearTimeout(temporizador);

      if (siguiente.length < MIN_LETRAS_BUSQUEDA) {
        turno += 1; // lo que esté en camino ya no sirve
        pedido = null;
        respuesta = null;
        publicar(siguiente === '' ? INICIAL : CORTO);
        return;
      }
      if (siguiente === pedido) {
        // Se volvió a lo último que se buscó: alcanza con esa respuesta, haya llegado o no.
        if (respuesta) publicar(respuesta);
        return;
      }
      buscando();
      temporizador = setTimeout(pedir, ESPERA_BUSQUEDA_MS);
    },

    /** El botón "Buscar" del teclado: no espera los 400 ms. Si ya se buscó y salió bien, no repite. */
    buscarYa(): void {
      if (actual.length < MIN_LETRAS_BUSQUEDA) return;
      if (actual !== pedido || estado.fase === 'error') pedir();
    },

    reintentar(): void {
      if (actual.length >= MIN_LETRAS_BUSQUEDA) pedir();
    },
  };
}
