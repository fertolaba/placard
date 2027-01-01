import { useEffect, useReducer, useRef, useState } from 'react';
import { container } from '../../core/di/container';
import type { Garment } from '../../domain/entities/Garment';
import { esEspejada } from '../../domain/services/fotoEspejada';
import { hayCambios } from '../../domain/services/orientacion';
import { useAuth } from '../auth/AuthProvider';
import { useBackgroundRemoval } from '../hooks/useBackgroundRemoval';
import { useCategoryDetection } from '../hooks/useCategoryDetection';
import { useSePuedeGuardarDetalle } from '../hooks/useSePuedeGuardarDetalle';
import { usePhotoPicker, type PhotoSource } from '../hooks/usePhotoPicker';
import { initialOf, sameFields, shownFields, valuesOf } from './garmentDraft';
import {
  asksCropped,
  createFormState,
  detectedFields,
  garmentFormReducer,
  hintOf,
  saveBlockerOf,
  sheetSuggestion,
} from './garmentFormState';
import type { FichaAGuardar } from './guardarConFoto';
import { fotoParaMostrar, talCual, type FotoGuardada } from './orientacionDeLaFoto';

/** Une el estado de la ficha con la cámara, la IA y el recorte del fondo. `prenda` es como está guardada; sin ella, es una nueva. */
export function useGarmentForm(prenda?: Garment) {
  const sex = useAuth().user?.sex ?? null;
  const [state, dispatch] = useReducer(garmentFormReducer, prenda && initialOf(prenda), createFormState);
  const [savedPhoto, setSavedPhoto] = useState<FotoGuardada | null>(() => (prenda?.imageUri ? talCual(prenda.imageUri) : null));
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);
  const [photoTouched, setPhotoTouched] = useState(false); // desde que se abrió o se tocó guardar: un aviso de antes ya no va
  const [triedToSave, setTriedToSave] = useState(false);
  const { pick, error: pickerError } = usePhotoPicker();
  const { detect, retrying, available: aiAvailable } = useCategoryDetection();
  const conDetalle = useSePuedeGuardarDetalle();
  const removal = useBackgroundRemoval(savedPhoto !== null);
  const latestRequest = useRef(0); // para ignorar el resultado de una foto anterior o de una espera cortada

  // Con el fondo quitado, va el recorte salvo que se elija la original; es lo mismo que se ve en el cuadro.
  const showingCutout = removal.review?.selected === 'cutout';
  const photoToSave = showingCutout ? removal.review!.cutoutUri : newPhotoUri;
  const { orientacion, dijoQueNo } = state.foto;
  const foto = fotoParaMostrar(photoToSave, savedPhoto, orientacion);
  const saveBlocker = saveBlockerOf(state.draft, removal.removing);

  // En una prenda guardada, el "no" se anota en el momento: puede no quedar ningún cambio para guardar.
  const prendaId = prenda?.id;
  useEffect(() => {
    if (prendaId !== undefined && dijoQueNo) void container.orientacionDelCalzado.anotarQueNo(prendaId);
  }, [prendaId, dijoQueNo]);

  /** Si ya se sabía que esa foto no se espeja sola. */
  const estabaDecidida = async (uri: string): Promise<boolean> => {
    if (!prenda) return false;
    const { orientacionDelCalzado } = container;
    return uri === savedPhoto?.archivo ? orientacionDelCalzado.estaDecidida(prenda) : orientacionDelCalzado.dijoQueNo(prenda.id);
  };

  const analyze = async (uri: string, newPhoto: boolean) => {
    const requestId = ++latestRequest.current;
    const isCurrent = () => requestId === latestRequest.current;
    dispatch({ type: 'startAnalysis', newPhoto });
    // El color y el tipo se analizan a la vez, siempre sobre la foto ORIGINAL y no sobre el recorte: el recorte puede
    // comerse partes de la prenda y su fondo transparente alteraría la lectura de los colores. Tampoco sobre la foto espejada o girada.
    const readColor = async () => {
      if (!newPhoto) return; // en un reintento ya está leído, y en la foto guardada alcanza con lo que diga la IA
      const color = await container.detectGarmentColor.execute(uri);
      if (isCurrent()) dispatch({ type: 'pixelColor', color });
    };
    const [result, fotoDecidida] = await Promise.all([detect(uri), estabaDecidida(uri), readColor()]);
    if (isCurrent()) dispatch({ type: 'finishAnalysis', result, sex, aiAvailable, fotoDecidida });
  };

  const choosePhoto = async (source: PhotoSource) => {
    setPhotoTouched(true);
    const uri = await pick(source);
    if (!uri) return;
    setNewPhotoUri(uri);
    void removal.start(uri); // en paralelo: no demora el análisis
    await analyze(uri, true);
  };

  /** Reintenta sobre la foto nueva o vuelve a mirar la guardada: completa lo vacío, sin tocar lo ya cargado. */
  const analyzeAgain = () => {
    const uri = newPhotoUri ?? savedPhoto?.archivo;
    if (uri) void analyze(uri, false);
  };

  const skipAnalysis = () => {
    latestRequest.current += 1;
    dispatch({ type: 'skipAnalysis', sex });
  };

  /** Lo que hay para guardar; null si falta algo, y desde ese momento `problemToShow` dice qué. */
  const fichaAGuardar = (): FichaAGuardar | null => {
    const values = saveBlocker === null ? valuesOf(state.draft, photoToSave) : null;
    setTriedToSave(values === null);
    if (values) setPhotoTouched(false);
    if (values === null) return null;
    const ref = prenda?.photoRef ?? null;
    return {
      values,
      archivo: photoToSave ?? savedPhoto?.archivo ?? null,
      foto: state.foto,
      refGuardada: photoToSave === null ? ref : null,
      archivoEspejado: newPhotoUri === null && esEspejada(ref), // el recorte de la foto guardada está para el mismo lado que ella
      origenDelNombre: { nombreAMano: state.touched.has('name'), modelo: state.detection?.modelo ?? null },
    };
  };

  /**
   * Ya se guardó y la ficha sigue abierta: lo guardado es el nuevo punto de partida. En la pantalla queda la foto que se ve, como se ve,
   * sin cambiarla por la de la nube ni por `fotoNueva`: es la misma, y mientras carga se vería un rectángulo vacío o la de antes al revés.
   */
  const markSaved = (saved: Garment, fotoNueva: string | null) => {
    latestRequest.current += 1;
    dispatch({ type: 'saved', initial: initialOf(saved) });
    if (foto && fotoNueva) setSavedPhoto({ archivo: fotoNueva, aLaVista: foto });
    else if (saved.imageUri && saved.photoRef !== prenda?.photoRef) setSavedPhoto(talCual(saved.imageUri)); // la cambió otra pantalla
    setNewPhotoUri((ahora) => (ahora === newPhotoUri ? null : ahora)); // si eligió otra mientras se guardaba, queda sin guardar
    removal.dismiss();
    setTriedToSave(false);
  };

  /** La foto de la prenda cambió desde otra pantalla y la que se estaba viendo ya no existe: se sigue con la de ahora, tal cual. */
  const tomarFoto = (uri: string | null) => {
    dispatch({ type: 'fotoCambiada' });
    setSavedPhoto(uri === null ? null : talCual(uri));
  };

  return {
    state,
    dispatch,
    sex,
    analyzing: state.phase === 'running',
    retrying,
    aiAvailable,
    conDetalle,
    removal: { ...removal, notice: photoTouched ? removal.notice : null },
    foto,
    fotoNueva: newPhotoUri !== null, // sin guardar: la prenda todavía tiene la de antes
    showingCutout,
    canRemoveBackground: savedPhoto !== null && newPhotoUri === null && removal.available && !removal.removing && !removal.review,
    removeBackground: () => {
      if (!savedPhoto) return;
      setPhotoTouched(true);
      void removal.start(savedPhoto.archivo);
    },
    choosePhoto,
    analyzeAgain,
    skipAnalysis,
    fichaAGuardar,
    markSaved,
    tomarFoto,
    problemToShow: (photoTouched ? pickerError : null) ?? (triedToSave ? saveBlocker : null),
    isDirty: photoToSave !== null || hayCambios(orientacion) || !sameFields(state.draft, state.baseline, shownFields(conDetalle)),
    renamed: !sameFields(state.draft, state.baseline, ['name']),
    hint: hintOf(state, { editing: prenda !== undefined, aiAvailable, hasPhoto: foto !== null, conDetalle }),
    asksCropped: asksCropped(state, sex),
    suggestion: sheetSuggestion(state, sex, conDetalle),
    detected: detectedFields(state, sex),
  };
}

export type GarmentFormController = ReturnType<typeof useGarmentForm>;
