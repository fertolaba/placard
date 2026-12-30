/**
 * Las búsquedas de fotos con memoria: qué falta pedir de una persona, el intento anotado antes de gastar y qué queda guardado
 * después. Lo comparten las fichas nuevas, los looks de las que ya existen y "Elegir fotos". Una tanda entera es un intento.
 */
import { buscarCandidatas, type FotosNuevas, type ParaBuscar } from './buscarCandidatas';
import { unirCandidatas } from './candidatasLooks';
import type { CandidataLook } from './contract';
import { conOtroIntento, proximoIntentoTras, TODO_FALTA, type ControlDeBusquedas, type LoQueFalta } from './esperas';
import type { CandidatasGuardadas, ReferentesStore } from './store';
import { siHayTiempo, VIDA_CANDIDATAS_MS, VIDA_TANDA_SIN_FOTOS_MS } from './tiempos';

export interface TandaHecha {
  /** Lo guardado, como tiene que quedar. */
  guardadas: CandidatasGuardadas;
  /** Cuántas fotos trajo. */
  nuevas: number;
  fallas: Error[];
}

interface Pedido extends ParaBuscar {
  leidas: CandidatasGuardadas;
}

export function crearTandas(store: Pick<ReferentesStore, 'anotarIntento'>, now: () => Date) {
  const siguenVigentes = ({ fecha }: CandidatasGuardadas): boolean => fecha.getTime() >= now().getTime() - VIDA_CANDIDATAS_MS;

  /** Las guardadas que se pueden mostrar o mandar a la IA. */
  const vigentes = (leidas: CandidatasGuardadas): CandidataLook[] => (siguenVigentes(leidas) ? leidas.candidatas : []);

  /** Solo lo que falló o, si las fotos vencieron o nunca se buscaron, todo. null = no falta nada. */
  function pendientes(leidas: CandidatasGuardadas): LoQueFalta | null {
    const { faltan, siguiente, respaldoUsado, empezoSinFotos } = leidas.control;
    // Las búsquedas que salieron bien y no encontraron nada tampoco se repiten, si la tanda es reciente.
    const estaPorLaMitad = empezoSinFotos !== undefined && now().getTime() - Date.parse(empezoSinFotos) < VIDA_TANDA_SIN_FOTOS_MS;
    if (!siguenVigentes(leidas) && !estaPorLaMitad) return { ...TODO_FALTA, empezoSinFotos: now().toISOString() };
    return faltan.length > 0 ? { faltan, siguiente, respaldoUsado, empezoSinFotos } : null;
  }

  /**
   * Anota el intento, con lo que falta de la tanda por si se corta a la mitad, y recién ahí busca. null = alguien empezó otras
   * justo antes: hay que volver a mirar.
   */
  async function buscarContando<T extends FotosNuevas>(
    { persona, leidas, quedan }: Pedido,
    buscar: () => Promise<T>,
    { faltan, siguiente, respaldoUsado, empezoSinFotos }: LoQueFalta = leidas.control,
  ): Promise<(T & { control: ControlDeBusquedas }) | null> {
    const anotado = { ...conOtroIntento(leidas.control, now()), faltan, siguiente, respaldoUsado, empezoSinFotos };
    if (!(await siHayTiempo(() => store.anotarIntento(persona.id, leidas, anotado), quedan()))) return null;
    const encontradas = await buscar();
    return { ...encontradas, control: { ...anotado, proximo: proximoIntentoTras(encontradas.fallas, anotado, now()) } };
  }

  /** Pide lo pendiente y lo suma a lo que sirve de lo guardado. Hay que guardar lo que devuelve. */
  async function completar(pedido: Pedido): Promise<TandaHecha | null> {
    const { leidas } = pedido;
    const pendiente = pendientes(leidas);
    if (!pendiente) return { guardadas: leidas, nuevas: 0, fallas: [] };
    const yaEstan = vigentes(leidas);
    const hecha = await buscarContando(pedido, () => buscarCandidatas(pedido, pendiente, yaEstan), pendiente);
    if (!hecha) return null;
    const { nuevas, fallas, falta } = hecha;
    const { dia, intentos, proximo } = hecha.control;
    const control: ControlDeBusquedas = { ...falta, dia, intentos, proximo }; // lo que faltaba antes de esta ya no cuenta
    const candidatas = unirCandidatas(yaEstan, nuevas);
    // Nada que mostrar: quedan las vencidas, que las versiones personales todavía usan, y qué hay que repetir.
    if (candidatas.length === 0 && fallas.length > 0) {
      const { empezoSinFotos } = pendiente;
      return { guardadas: { ...leidas, control: { ...control, empezoSinFotos } }, nuevas: 0, fallas };
    }
    // Las que ya estaban no cambian de fecha: sus miniaturas vencen cuando iban a vencer.
    const fecha = siguenVigentes(leidas) ? leidas.fecha : now();
    return { guardadas: { candidatas, fecha, control }, nuevas: nuevas.length, fallas };
  }

  return { vigentes, pendientes, buscarContando, completar };
}
