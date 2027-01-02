import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { container } from '../../core/di/container';
import type { Garment, LugarDeAccesorio } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { accesoriosDelGuardado, accesoriosElegidos } from '../../domain/services/accesoriosDelLook';
import {
  leerCombinacion,
  mezclar,
  type Combinacion,
  type Fila,
  type FilasDeRopa,
  type LecturaDeCombinacion,
} from '../../domain/services/armarOutfit';
import type { OutfitPreferences } from '../../domain/services/outfitPreferences';
import { cambianLosAccesorios, esPropio, guardadoConEsaRopa, guardadoConEstasPrendas } from '../../domain/services/outfitsPropios';
import { useAuth } from '../auth/AuthProvider';
import {
  combinacionDe,
  empezarConFijada,
  empezarDesde,
  empezarDePropio,
  empezarNuevo,
  filasParaArmar,
  nombreParaGuardar,
  ponerAlDia,
  prendasParaGuardar,
  reducirArmado,
  sePuedeArmar,
  sePuedeMezclar,
  seRecuerda,
  type AccionDeArmado,
  type Armado,
  type PedidoDeArmar,
} from '../outfits/armado';
import { cualBorrador, escribirBorrador, leerBorrador, olvidarBorrador, useBorradorDeOutfit } from '../state/borradorDeOutfit';
import { guardarOutfitPropio, useSavedOutfits, type ResultadoDeGuardar } from '../state/savedOutfits';
import { useEsperaLarga } from './useEsperaLarga';
import { useGarments } from './useGarments';

/** Los guardados se leen del teléfono: si en este rato no aparece el que se quería editar, es que ya no está. */
const ESPERA_AL_PROPIO_MS = 2500;

interface Listo {
  fase: 'listo';
  filas: FilasDeRopa;
  armado: Armado;
  combinacion: Combinacion;
  lectura: LecturaDeCombinacion;
  accesorios: Garment[]; // los elegidos, uno por lugar
  placard: readonly Garment[];
  repetido: SavedOutfit | null; // otro guardado que ya tiene justo estas prendas
  cambiaAccesorios: boolean; // a ese se le van a cambiar los accesorios: es lo único que hay para guardar
}
/** 'no-esta' = el outfit que se quería editar o cambiar ya no existe. */
export type PantallaDeArmar = Listo | { fase: 'cargando' | 'falla' | 'no-esta' | 'faltan-prendas' };

/**
 * "Armá tu outfit": uno nuevo, el propio que se edita, uno con una prenda fijada o el que sale de un guardado. Lo que se va haciendo queda en el borrador de la
 * sesión. `pedido` tiene que ser siempre el mismo objeto mientras la pantalla está abierta.
 */
export function useArmarOutfit({ propioId, fijada, desdeId }: PedidoDeArmar) {
  const { user } = useAuth();
  const cuenta = user?.id ?? null;
  const sex = user?.sex ?? null;
  const { garments, status, reload } = useGarments('todo');
  const guardados = useSavedOutfits();
  // Con una prenda fijada, o desde un guardado, cada vez que se entra es uno nuevo y se olvida al salir: no toca el de "+ Armar".
  const entrada = useId();
  const cual = cualBorrador({ propioId, fijada, desdeId }, entrada);
  const borrador = useBorradorDeOutfit(cuenta, cual);

  const desde = useMemo(() => guardados.find(({ id }) => id === desdeId) ?? null, [guardados, desdeId]);
  const filas = useMemo(() => filasParaArmar(garments, sex, fijada, desde?.garmentIds), [garments, sex, fijada, desde]);
  // Si falla una relectura, se sigue con la ropa que ya estaba.
  const hayPlacard = status === 'ready' || garments.length > 0;
  const alcanza = hayPlacard && sePuedeArmar(filas);

  const propio = propioId === null ? null : (guardados.find((outfit) => outfit.id === propioId && esPropio(outfit)) ?? null);
  const buscandolo = (propioId !== null && propio === null) || (desdeId !== undefined && desde === null);
  const noEsta = useEsperaLarga(buscandolo, ESPERA_AL_PROPIO_MS);

  // Lo aprendido, para "Mezclar". No se espera: hasta que llega, mezcla sin eso.
  const preferencias = useRef<OutfitPreferences | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    container.suggestOutfits
      .preferencias()
      .then((leidas) => {
        if (!cancelled) preferencias.current = leidas;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [cuenta]);

  const empieza = alcanza && !buscandolo && borrador === null;
  useEffect(() => {
    if (!empieza) return;
    const azar = { preferencias: preferencias.current };
    const inicial = propio
      ? empezarDePropio(propio, filas, azar, garments)
      : desde
        ? empezarDesde(desde, filas, azar, garments)
        : fijada
          ? empezarConFijada(fijada, filas, azar)
          : empezarNuevo(filas, azar);
    escribirBorrador(cuenta, cual, inicial);
  }, [empieza, cuenta, cual, propio, desde, fijada, filas, garments]);

  // Lo guardado se olvida recién al salir: antes, la pantalla quedaría vacía al irse.
  const guardado = useRef(false);
  const editando = propioId !== null;
  const deUnaVez = fijada !== null || desdeId !== undefined;
  useEffect(() => {
    guardado.current = false;
    return () => {
      if (deUnaVez || guardado.current || !seRecuerda(leerBorrador(cuenta, cual), editando)) olvidarBorrador(cuenta, cual);
    };
  }, [cuenta, cual, editando, deUnaVez]);

  const armado = useMemo(() => (borrador && alcanza ? ponerAlDia(borrador, filas) : null), [borrador, alcanza, filas]);
  const eleccion = armado?.eleccion ?? null;
  const combinacion = useMemo(() => (eleccion && alcanza ? combinacionDe(eleccion, filas) : null), [eleccion, alcanza, filas]);
  const lectura = useMemo(() => combinacion && leerCombinacion(combinacion), [combinacion]);
  const elegidos = armado?.accesorios ?? null;
  const accesorios = useMemo(() => (elegidos ? accesoriosElegidos(elegidos, garments) : []), [elegidos, garments]);
  const prendas = useMemo(() => combinacion && prendasParaGuardar(combinacion, desde, garments), [combinacion, desde, garments]);
  const repetido = useMemo(() => {
    if (!prendas) return null;
    return propioId === null ? guardadoConEsaRopa(guardados, prendas, desdeId) : guardadoConEstasPrendas(guardados, prendas, propioId);
  }, [prendas, guardados, propioId, desdeId]);
  // Contra los que se ven: uno que se borró del placard no cuenta como un cambio.
  const cambiaAccesorios = useMemo(() => {
    if (!repetido || propioId !== null) return false;
    const suyos = accesoriosDelGuardado(repetido, new Map(garments.map((garment) => [garment.id, garment])));
    return cambianLosAccesorios(suyos.map(({ id }) => id), accesorios.map(({ id }) => id), repetido.id === desdeId);
  }, [repetido, propioId, desdeId, accesorios, garments]);

  // Siempre sobre lo último, y no sobre lo que se dibujó: el freno de una fila puede llegar junto con otro toque.
  const actuar = useCallback(
    (accion: AccionDeArmado) => {
      const actual = leerBorrador(cuenta, cual);
      if (actual && alcanza) escribirBorrador(cuenta, cual, reducirArmado(ponerAlDia(actual, filas), accion, filas));
    },
    [cuenta, cual, alcanza, filas],
  );
  const elegir = useCallback((fila: Fila, id: string | null) => actuar({ tipo: 'elegir', fila, id }), [actuar]);
  const alternarCandado = useCallback((fila: Fila) => actuar({ tipo: 'candado', fila }), [actuar]);
  const ponerAccesorio = useCallback(
    (lugar: LugarDeAccesorio, id: string | null) => actuar({ tipo: 'accesorio', lugar, id }),
    [actuar],
  );
  const nombrar = useCallback((nombre: string | null) => actuar({ tipo: 'nombre', nombre }), [actuar]);

  const [mezclas, setMezclas] = useState(0);
  /** false = con lo que está fijo no hay otra combinación. */
  const otraIdea = (): boolean => {
    const actual = leerBorrador(cuenta, cual);
    if (!actual || !alcanza) return false;
    const { eleccion: ahora, fijas, vistas } = ponerAlDia(actual, filas);
    const idea = mezclar({
      filas,
      actual: combinacionDe(ahora, filas),
      fijas: new Set(fijas),
      ultimas: vistas,
      preferencias: preferencias.current,
    });
    if (!idea) return false;
    actuar({ tipo: 'mezcla', combinacion: idea });
    setMezclas((van) => van + 1);
    return true;
  };

  const guardar = async (): Promise<ResultadoDeGuardar> => {
    if (!armado || !prendas || !lectura) return { estado: 'error' };
    const resultado = await guardarOutfitPropio({
      ...(propioId === null ? {} : { id: propioId }),
      ...(desdeId === undefined ? {} : { desde: desdeId }),
      garmentIds: prendas,
      nombre: nombreParaGuardar(armado, lectura.titulo),
      accesorioIds: accesorios.map(({ id }) => id),
    });
    if (resultado.estado === 'guardado') guardado.current = true;
    return resultado;
  };

  const pantalla: PantallaDeArmar =
    noEsta
      ? { fase: 'no-esta' }
      : status === 'error' && !hayPlacard
        ? { fase: 'falla' }
        : hayPlacard && !alcanza
          ? { fase: 'faltan-prendas' }
          : armado && combinacion && lectura && !buscandolo
            ? { fase: 'listo', filas, armado, combinacion, lectura, repetido, cambiaAccesorios, accesorios, placard: garments }
            : { fase: 'cargando' };

  return {
    pantalla,
    mezclas,
    puedeMezclar: armado !== null && sePuedeMezclar(armado.fijas, filas),
    reintentar: reload,
    elegir,
    alternarCandado,
    ponerAccesorio,
    nombrar,
    otraIdea,
    guardar,
  };
}
