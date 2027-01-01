import { useCallback, useEffect, useEffectEvent, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { Garment } from '../../domain/entities/Garment';
import type { ModeloEnLaFicha, ModeloPuesto, OrigenDelNombre, ResultadoDePedir } from '../../domain/usecases/ReconocerCalzado';
import { avisarEnTodaLaApp, cambiarAviso, type AvisoGeneral } from './avisosDeTodaLaApp';
import { notifyDataChanged } from './dataVersion';
import { mientrasSigaLaCuenta } from './mientrasSigaLaCuenta';

/** Lo que se sabe del modelo de un calzado. Queda acá y no en su ficha: la búsqueda sigue aunque se la cierre. */
export interface ModeloALaVista extends ModeloEnLaFicha {
  buscando: 'sola' | 'pedida' | null; // 'sola' = recién cargada, sin que nadie lo pida
  respondiendo: boolean; // se está guardando el nombre al que se le dijo que sí
}

const SIN_MIRAR: ModeloALaVista = { pregunta: null, sePuedePedir: false, buscando: null, respondiendo: false };
const modelos = new Map<string, ModeloALaVista>();
const contestadas = new Set<string>(); // no se pregunta de nuevo, aunque no se haya podido anotar en la base
const listeners = new Set<() => void>();

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export const modeloSnapshot = (id: string): ModeloALaVista => modelos.get(id) ?? SIN_MIRAR;

function cambiar(id: string, cambios: Partial<ModeloALaVista>): void {
  modelos.set(id, { ...modeloSnapshot(id), ...cambios });
  listeners.forEach((listener) => listener());
}

type OyenteDeNombre = (nombre: string) => void;
const oyentes = new Map<string, Set<OyenteDeNombre>>();

/** Avisa si el nombre de una prenda cambia sin pasar por "Guardar cambios": hay que decírselo a su ficha, si está abierta. */
export function escucharNombre(id: string, oyente: OyenteDeNombre): () => void {
  const suyos = oyentes.get(id) ?? new Set<OyenteDeNombre>();
  oyentes.set(id, suyos.add(oyente));
  return () => {
    suyos.delete(oyente);
    if (suyos.size === 0 && oyentes.get(id) === suyos) oyentes.delete(id);
  };
}

function cambioElNombre({ id, name }: Garment): void {
  oyentes.get(id)?.forEach((oyente) => oyente(name));
  notifyDataChanged();
}

function avisarQueLaReconocimos(puesto: ModeloPuesto): void {
  const { id, name } = puesto.prenda;
  let deshaciendo = false; // el segundo de dos toques seguidos llega antes de que el botón se vaya
  const deshacer = async () => {
    if (deshaciendo) return;
    deshaciendo = true;
    cambiarAviso(aviso, { texto: 'Deshaciendo…', fijo: true });
    try {
      const comoAntes = await container.reconocerCalzado.deshacer(puesto);
      contestadas.add(id);
      if (comoAntes) cambioElNombre(comoAntes);
      cambiarAviso(aviso, { texto: comoAntes ? 'Listo, quedó como estaba' : 'Esa prenda ya cambió' });
    } catch {
      deshaciendo = false;
      cambiarAviso(aviso, conDeshacer('No pudimos deshacerlo'));
    }
  };
  const conDeshacer = (texto: string): AvisoGeneral => ({
    texto,
    accion: { label: 'Deshacer', accessibilityLabel: 'Deshacer: volver al nombre de antes', onPress: () => void deshacer() },
  });
  const aviso = avisarEnTodaLaApp(conDeshacer(`La reconocimos: ${name}`));
}

/** Para una prenda recién guardada. No hay que esperarla: puede tardar 20 segundos y sigue aunque se cierre la pantalla. */
export async function reconocerAlGuardar(cuenta: string | null, prenda: Garment, origen: OrigenDelNombre): Promise<void> {
  const sesion = mientrasSigaLaCuenta(cuenta);
  cambiar(prenda.id, { buscando: 'sola' });
  const puesto = await container.reconocerCalzado.alGuardar(prenda, origen); // nunca falla
  sesion.dejarDeEscuchar();
  cambiar(prenda.id, { buscando: null });
  if (!puesto || sesion.otraCuenta()) return;
  cambioElNombre(puesto.prenda);
  avisarQueLaReconocimos(puesto);
}

/** Al abrir la ficha. Con una búsqueda en marcha no hace falta: al terminar se sabe. */
export async function mirarModelo(prenda: Garment): Promise<void> {
  const { id } = prenda;
  if (modeloSnapshot(id).buscando) return;
  const { pregunta, sePuedePedir } = await container.reconocerCalzado.enLaFicha(prenda);
  if (modeloSnapshot(id).buscando) return; // se pidió mientras se leía
  cambiar(id, { pregunta: contestadas.has(id) ? null : pregunta, sePuedePedir });
}

/** "Reconocer modelo". null = ya se estaba buscando. */
export async function pedirModelo(prenda: Garment): Promise<ResultadoDePedir | null> {
  const { id } = prenda;
  if (modeloSnapshot(id).buscando) return null;
  cambiar(id, { buscando: 'pedida' });
  const resultado = await container.reconocerCalzado.pedir(prenda);
  cambiar(id, {
    buscando: null,
    pregunta: resultado.tipo === 'pregunta' ? resultado.nombre : null,
    sePuedePedir: resultado.tipo === 'falla' && resultado.motivo !== 'no-disponible',
  });
  return resultado;
}

export type ResultadoDelSi = 'cambiada' | 'ya-cambio' | 'falla';

/** Le pone el nombre por el que se preguntó. null = no había nada para contestar, o ya se estaba guardando. */
export async function decirQueSi(prenda: Garment): Promise<ResultadoDelSi | null> {
  const { id } = prenda;
  const { pregunta, respondiendo } = modeloSnapshot(id);
  if (pregunta === null || respondiendo) return null;
  cambiar(id, { respondiendo: true });
  try {
    const renombrada = await container.reconocerCalzado.decirQueSi(prenda, pregunta);
    cambiar(id, { respondiendo: false, pregunta: null });
    if (!renombrada) return 'ya-cambio';
    contestadas.add(id);
    cambioElNombre(renombrada);
    return 'cambiada';
  } catch {
    cambiar(id, { respondiendo: false });
    return 'falla';
  }
}

/** La pregunta se va en el momento y no vuelve. */
export function decirQueNo(id: string): void {
  contestadas.add(id);
  cambiar(id, { pregunta: null });
  void container.reconocerCalzado.decirQueNo(id); // nunca falla
}

function suscribir(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** El modelo de la prenda de la ficha abierta, que es como quedó la última vez que se guardó. */
export function useModeloDeCalzado(prenda: Garment): ModeloALaVista {
  const { id, category, photoRef } = prenda;
  const leer = useCallback(() => modeloSnapshot(id), [id]);
  const modelo = useSyncExternalStore(suscribir, leer, leer);
  const buscandoSola = modelo.buscando === 'sola';
  const mirar = useEffectEvent(() => void mirarModelo(prenda));
  // Con el nombre no se vuelve a leer: lo que cambia por él ya se sabe acá.
  useEffect(() => {
    if (!buscandoSola) mirar();
  }, [id, category, photoRef, buscandoSola]);
  return modelo;
}
