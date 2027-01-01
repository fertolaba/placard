import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { container } from '../../core/di/container';
import type { Garment } from '../../domain/entities/Garment';
import type { AvanceDeCalzado, ResultadoDeRevisar } from '../../domain/usecases/AcomodarCalzado';
import { useAuth } from '../auth/AuthProvider';
import { notifyDataChanged, useDataVersion } from './dataVersion';
import { mientrasSigaLaCuenta } from './mientrasSigaLaCuenta';

/** Lo que encontró la revisión. Queda hasta que la persona confirma, aunque cierre la pantalla. */
export interface Revisada {
  tipo: 'revisada';
  motivo: ResultadoDeRevisar['motivo'];
  prendas: readonly Garment[]; // las que apuntan para el otro lado; ninguna = no hay nada para elegir
  desmarcadas: ReadonlySet<string>; // se guardan estas para que todas arranquen marcadas
  faltan: number; // las que quedaron sin revisar
}

/** Cómo terminó la vuelta. Se olvida al cerrar Perfil después de verlo. */
export interface Terminada {
  tipo: 'terminada';
  dadas: number;
  fallaron: readonly Garment[]; // conservan la foto de antes: se pueden reintentar
  faltan: number;
}

export type PasoDeCalzado =
  | { tipo: 'nada' }
  /** `cortando` = se pidió cortar y falta que termine la foto en curso. */
  | ({ tipo: 'revisando'; cortando: boolean } & AvanceDeCalzado)
  | Revisada
  | ({ tipo: 'dando-vuelta' } & AvanceDeCalzado)
  | Terminada;

export interface EstadoDeCalzado {
  /** Calzados sin acomodar. null = no se sabe. */
  pendientes: number | null;
  paso: PasoDeCalzado;
}

const NADA: PasoDeCalzado = { tipo: 'nada' };
const SIN_DESMARCAR: ReadonlySet<string> = new Set();

/** Cada cuenta tiene el suyo: lo de una nunca se ve en otra, aunque llegue tarde. */
interface Cuaderno {
  estado: EstadoDeCalzado;
  lectura: object | null; // la que está en camino; si deja de ser la actual, su respuesta se descarta
  listeners: Set<() => void>;
}

const cuadernos = new Map<string, Cuaderno>();

function cuadernoDe(cuenta: string | null): Cuaderno {
  const clave = cuenta ?? '';
  const cuaderno = cuadernos.get(clave) ?? { estado: { pendientes: null, paso: NADA }, lectura: null, listeners: new Set() };
  cuadernos.set(clave, cuaderno);
  return cuaderno;
}

function publicar(cuaderno: Cuaderno, cambios: Partial<EstadoDeCalzado>): void {
  cuaderno.estado = { ...cuaderno.estado, ...cambios };
  cuaderno.listeners.forEach((listener) => listener());
}

const enMarcha = ({ tipo }: PasoDeCalzado): boolean => tipo === 'revisando' || tipo === 'dando-vuelta';

/** Las que siguen como cuando se las miró: mientras tanto se pudo borrar una, cambiarle la foto o decidir en su ficha. */
async function lasQueSiguen(prendas: readonly Garment[]): Promise<readonly Garment[]> {
  if (prendas.length === 0) return prendas;
  const calzado = await container.orientacionDelCalzado.sinDecidir(await container.getGarments.execute({ category: 'calzado' }));
  const ahora = new Map(calzado.map((garment) => [garment.id, garment]));
  return prendas.flatMap(({ id, photoRef }) => {
    const garment = ahora.get(id);
    return garment?.photoRef === photoRef ? [garment] : [];
  });
}

/** Cuenta las que faltan y saca de la propuesta las que cambiaron. Con algo en marcha no hace falta: al terminar se sabe. */
export async function ponerAlDia(cuenta: string | null): Promise<void> {
  const cuaderno = cuadernoDe(cuenta);
  const { paso } = cuaderno.estado;
  if (enMarcha(paso)) return;
  const esta = {};
  cuaderno.lectura = esta;
  const propuestas = paso.tipo === 'revisada' ? paso.prendas : [];
  const [pendientes, prendas] = await Promise.all([
    container.acomodarCalzado.pendientes().catch(() => null),
    lasQueSiguen(propuestas).catch(() => propuestas),
  ]);
  if (cuaderno.lectura !== esta) return;
  const { paso: actual } = cuaderno.estado; // mientras se leía se pudo desmarcar alguna
  if (actual.tipo !== 'revisada' || propuestas.length === 0) return publicar(cuaderno, { pendientes });
  publicar(cuaderno, { pendientes, paso: prendas.length > 0 ? { ...actual, prendas } : NADA });
}

/** Termina la foto que se está mirando y para. */
export function cortarRevision(cuenta: string | null): void {
  const cuaderno = cuadernoDe(cuenta);
  const { paso } = cuaderno.estado;
  if (paso.tipo === 'revisando' && !paso.cortando) publicar(cuaderno, { paso: { ...paso, cortando: true } });
}

/** Lo que queda cuando el resultado ya se vio. Las que fallaron se vuelven a ofrecer sin mirarlas de nuevo. */
function sinResultado(paso: PasoDeCalzado): PasoDeCalzado {
  if (paso.tipo === 'revisada') return paso.prendas.length > 0 ? paso : NADA;
  if (paso.tipo !== 'terminada') return paso;
  const { fallaron, faltan } = paso;
  return fallaron.length > 0 ? { tipo: 'revisada', motivo: 'listo', prendas: fallaron, desmarcadas: SIN_DESMARCAR, faltan } : NADA;
}

/** Mira de a uno los que faltan, sin cambiar ninguna foto. Sigue aunque se cierre la pantalla; si cambia la cuenta, se corta sola. */
export async function revisarCalzado(cuenta: string | null): Promise<void> {
  const cuaderno = cuadernoDe(cuenta);
  const { paso, pendientes } = cuaderno.estado;
  if (enMarcha(paso)) return;
  const antes = sinResultado(paso);
  cuaderno.lectura = null;
  publicar(cuaderno, { paso: { tipo: 'revisando', van: 0, total: pendientes ?? 0, cortando: false } });

  const sesion = mientrasSigaLaCuenta(cuenta, () => cortarRevision(cuenta));
  const cortando = () => cuaderno.estado.paso.tipo === 'revisando' && cuaderno.estado.paso.cortando;
  // Nunca falla: si algo salió mal, lo dice el resultado.
  const { motivo, paraDarVuelta, faltan: sinMirar } = await container.acomodarCalzado.revisar({
    sigue: () => !cortando(),
    onAvance: ({ van, total }) => publicar(cuaderno, { paso: { tipo: 'revisando', van, total, cortando: cortando() } }),
  });
  // Al seguir después de un corte, se suman a las que ya se habían encontrado, con sus marcas.
  const previa = antes.tipo === 'revisada' ? antes : null;
  const encontradas = [...new Map([...(previa?.prendas ?? []), ...paraDarVuelta].map((garment) => [garment.id, garment])).values()];
  // Si se cortó enseguida, entre las que faltaron pueden venir esas mismas, que ya se habían mirado.
  const faltan = Math.max(0, sinMirar - (encontradas.length - paraDarVuelta.length));
  const prendas = await lasQueSiguen(encontradas).catch(() => encontradas); // la revisión dura minutos y se puede seguir usando la app
  sesion.dejarDeEscuchar();
  if (sesion.otraCuenta()) return publicar(cuaderno, { paso: antes });
  publicar(cuaderno, {
    pendientes: prendas.length + faltan,
    paso: { tipo: 'revisada', motivo, prendas, desmarcadas: previa?.desmarcadas ?? SIN_DESMARCAR, faltan },
  });
}

/** Marca o desmarca una de la propuesta. */
export function tocarCalzado(cuenta: string | null, id: string): void {
  const cuaderno = cuadernoDe(cuenta);
  const { paso } = cuaderno.estado;
  if (paso.tipo !== 'revisada') return;
  const desmarcadas = new Set(paso.desmarcadas);
  if (!desmarcadas.delete(id)) desmarcadas.add(id);
  publicar(cuaderno, { paso: { ...paso, desmarcadas } });
}

/** Da vuelta las marcadas, y a las desmarcadas no las vuelve a ofrecer. Después de una falla, solo las que quedaron como estaban. */
export async function darVueltaCalzado(cuenta: string | null): Promise<void> {
  const cuaderno = cuadernoDe(cuenta);
  const { paso } = cuaderno.estado;
  if (paso.tipo !== 'revisada' && paso.tipo !== 'terminada') return;
  const propuesta = paso.tipo === 'revisada';
  const marcadas = propuesta ? paso.prendas.filter(({ id }) => !paso.desmarcadas.has(id)) : paso.fallaron;
  const desmarcadas = propuesta ? paso.prendas.filter(({ id }) => paso.desmarcadas.has(id)) : [];
  if (marcadas.length + desmarcadas.length === 0) return;
  cuaderno.lectura = null;
  publicar(cuaderno, { paso: { tipo: 'dando-vuelta', van: 0, total: marcadas.length } });

  const sesion = mientrasSigaLaCuenta(cuenta);
  const { dadas, fallaron } = await container.acomodarCalzado.darVuelta(marcadas, desmarcadas, ({ van, total }) =>
    publicar(cuaderno, { paso: { tipo: 'dando-vuelta', van, total } }),
  );
  sesion.dejarDeEscuchar();
  if (sesion.otraCuenta()) return publicar(cuaderno, { paso: NADA });

  publicar(cuaderno, {
    pendientes: fallaron.length + paso.faltan,
    paso: {
      tipo: 'terminada',
      dadas: dadas.length + (propuesta ? 0 : paso.dadas),
      fallaron: marcadas.filter(({ id }) => fallaron.includes(id)),
      faltan: paso.faltan,
    },
  });
  // Una sola vez al final: con cada foto se volverían a leer todas las pantallas.
  if (dadas.length > 0) notifyDataChanged();
}

function subscribe(cuenta: string | null, listener: () => void): () => void {
  const cuaderno = cuadernoDe(cuenta);
  cuaderno.listeners.add(listener);
  return () => {
    cuaderno.listeners.delete(listener);
    if (cuaderno.listeners.size === 0) cuaderno.estado = { ...cuaderno.estado, paso: sinResultado(cuaderno.estado.paso) };
  };
}

/** Lo que se está mostrando (para tests y para leerlo fuera de React). */
export const calzadoSnapshot = (cuenta: string | null): EstadoDeCalzado => cuadernoDe(cuenta).estado;

/** Para tests: suscribe sin React. */
export const subscribeCalzado = subscribe;

/** Acomodar el calzado ya cargado de la cuenta con sesión. */
export function useAcomodarCalzado() {
  const cuenta = useAuth().user?.id ?? null;
  const suscribir = useCallback((listener: () => void) => subscribe(cuenta, listener), [cuenta]);
  const mirar = useCallback(() => calzadoSnapshot(cuenta), [cuenta]);
  const estado = useSyncExternalStore(suscribir, mirar, mirar);
  const acciones = useMemo(
    () => ({
      revisar: () => void revisarCalzado(cuenta),
      cortar: () => cortarRevision(cuenta),
      tocar: (id: string) => tocarCalzado(cuenta, id),
      darVuelta: () => void darVueltaCalzado(cuenta),
    }),
    [cuenta],
  );
  return { estado, ...acciones };
}

/** Va en Perfil, que queda abierto debajo de la pantalla: así se lee una sola vez para las dos. */
export function useCalzadoAlDia(): void {
  const cuenta = useAuth().user?.id ?? null;
  const version = useDataVersion();
  useEffect(() => {
    void ponerAlDia(cuenta);
  }, [cuenta, version]);
}
