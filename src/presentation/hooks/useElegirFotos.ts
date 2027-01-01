import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import { container } from '../../core/di/container';
import { esIdDeWikidata } from '../../domain/entities/Referente';
import type { FotoCandidata } from '../../domain/entities/VersionReferente';
import type { MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { esSeleccionValida } from '../../domain/services/versionReferente';
import { useAuth } from '../auth/AuthProvider';
import type { Medidas, VersionDeLook } from '../referentes/lugaresDeLooks';
import { avisoDeArmar, avisoDeBuscarMas, avisoDeVolver, motivoDe, YA_HAY_SEIS } from '../referentes/mensajes';
import {
  cargaronLasElegidas,
  cargo,
  cayo,
  direccionesElegidas,
  empezar,
  estaLlena,
  nuevas,
  puestas,
  SIN_FOTOS,
  sumar,
  tardo,
  tocar,
} from '../referentes/seleccionDeFotos';
import { useVersionPersonal, versionesSnapshot } from '../state/versionesReferente';

/**
 * Un pedido de las candidatas. `marcadas`: qué direcciones dejar elegidas; null = las de la última versión que no se pudo
 * armar o, si no hay, las de la que ya tenga.
 */
interface Pedido {
  marcadas: readonly string[] | null;
}

/**
 * "Elegir fotos" sin el dibujo: trae las candidatas, lleva la selección (ver seleccionDeFotos) y arma la versión o vuelve a la
 * original. `alTerminar` es cuando una de las dos salió bien; si falla, avisa y queda todo como estaba.
 */
export function useElegirFotos(id: string, avisar: (texto: string) => void, alTerminar: () => void) {
  const cuenta = useAuth().user?.id ?? null;
  const personal = useVersionPersonal(esIdDeWikidata(id) ? id : null);
  const seSabeSiHayVersion = personal.version !== undefined;

  const [pedido, setPedido] = useState<Pedido>({ marcadas: null });
  const [respuesta, setRespuesta] = useState<{ pedido: Pedido; motivo: MotivoReferentes | null } | null>(null);
  const [seleccion, setSeleccion] = useState(SIN_FOTOS);
  const [puedeBuscarMas, setPuedeBuscarMas] = useState(false);
  const [buscandoMas, setBuscandoMas] = useState(false);
  const [sumadas, setSumadas] = useState<readonly FotoCandidata[]>([]); // las que trajo "Buscar más fotos"
  const [tarea, setTarea] = useState<'armando' | 'volviendo' | null>(null);
  const mandado = useRef(false); // dos toques seguidos mandan una sola vez

  useEffect(() => {
    if (!seSabeSiHayVersion) return; // primero hay que saber cuáles vienen marcadas
    let cancelled = false;
    container.getCandidatasReferente.execute(id).then(
      (candidatas) => {
        if (cancelled) return;
        const { versiones, fallidas } = versionesSnapshot(cuenta);
        const deLaFallida = fallidas.get(id)?.fotos.flatMap((elegida) => candidatas.fotos.find((foto) => foto.id === elegida)?.url ?? []);
        const deLaVersion = versiones.get(id)?.looks.map(({ url }) => url);
        setSeleccion(empezar(candidatas.fotos, pedido.marcadas ?? deLaFallida ?? deLaVersion ?? []));
        setPuedeBuscarMas(candidatas.puedeBuscarMas);
        setRespuesta({ pedido, motivo: null });
      },
      (error: unknown) => {
        if (!cancelled) setRespuesta({ pedido, motivo: motivoDe(error) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [cuenta, id, pedido, seSabeSiHayVersion]);

  const llena = estaLlena(seleccion);
  // Las tarjetas son memo: esto cambia solo al llegar a 6 o al bajar de 6, no con cada toque.
  const alTocar = useCallback(
    (foto: string, elegida: boolean) => {
      if (llena && !elegida) return avisar(YA_HAY_SEIS);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      setSeleccion((actual) => tocar(actual, foto));
    },
    [llena, avisar],
  );
  const alCargar = useCallback(
    (foto: string, version: VersionDeLook, imagen: Medidas) => setSeleccion((actual) => cargo(actual, foto, version, imagen)),
    [],
  );
  const alCaer = useCallback((foto: string, version: VersionDeLook) => setSeleccion((actual) => cayo(actual, foto, version)), []);
  const alTardar = useCallback((foto: string) => setSeleccion((actual) => tardo(actual, foto)), []);

  const reintentar = () => setPedido({ marcadas: null });

  const buscarMas = async () => {
    setBuscandoMas(true);
    try {
      const candidatas = await container.getCandidatasReferente.buscarMas(id);
      const llegaron = nuevas(seleccion, candidatas.fotos);
      setSeleccion((actual) => sumar(actual, candidatas.fotos));
      setPuedeBuscarMas(candidatas.puedeBuscarMas);
      setSumadas(llegaron);
      if (llegaron.length === 0) avisar(avisoDeBuscarMas(null));
    } catch (error) {
      avisar(avisoDeBuscarMas(motivoDe(error)));
    }
    setBuscandoMas(false);
  };

  const mandar = async (cual: 'armando' | 'volviendo', ejecutar: () => Promise<MotivoReferentes | null>) => {
    if (mandado.current) return null;
    mandado.current = true;
    setTarea(cual);
    const motivo = await ejecutar();
    // Si salió bien, `tarea` queda así mientras se cierra la pantalla: el botón no vuelve a aparecer un instante.
    if (motivo === null) alTerminar();
    else {
      mandado.current = false;
      setTarea(null);
    }
    return motivo;
  };

  const armar = async () => {
    const motivo = await mandar('armando', () => personal.armar(seleccion.elegidas));
    if (motivo === null) return;
    avisar(avisoDeArmar(motivo));
    // Alguna ya no es candidata: se traen de nuevo y quedan marcadas las que siguen estando.
    if (motivo === 'no-encontrado') setPedido({ marcadas: direccionesElegidas(seleccion) });
  };

  const volverALaOriginal = async () => {
    const motivo = await mandar('volviendo', personal.volverALaOriginal);
    if (motivo !== null) avisar(avisoDeVolver(motivo));
  };

  const cargando = respuesta?.pedido !== pedido;
  const motivo = cargando ? null : respuesta.motivo;
  return {
    cargando,
    motivo,
    seleccion,
    alTocar,
    alCargar,
    alCaer,
    alTardar,
    reintentar,
    puedeBuscarMas,
    buscandoMas,
    hayMas: puestas(seleccion).some(({ foto }) => sumadas.includes(foto)), // de las sumadas, alguna ya está en la grilla
    buscarMas,
    // Las que venían marcadas primero tienen que cargar: si no, en "Looks" aparecerían menos de las elegidas.
    sePuedeArmar: !cargando && motivo === null && esSeleccionValida(seleccion.elegidas) && cargaronLasElegidas(seleccion),
    armar,
    hayVersion: Boolean(personal.version) || tarea === 'volviendo',
    volverALaOriginal,
    /** También si se cerró la pantalla y se volvió a abrir antes de que terminara. */
    tarea: tarea ?? (personal.armando ? 'armando' : null),
  };
}
