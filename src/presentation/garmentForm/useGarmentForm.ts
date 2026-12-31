import { useReducer, useRef, useState } from 'react';
import { container } from '../../core/di/container';
import { useAuth } from '../auth/AuthProvider';
import { useBackgroundRemoval } from '../hooks/useBackgroundRemoval';
import { useCategoryDetection } from '../hooks/useCategoryDetection';
import { useSePuedeGuardarDetalle } from '../hooks/useSePuedeGuardarDetalle';
import { usePhotoPicker, type PhotoSource } from '../hooks/usePhotoPicker';
import { sameFields, shownFields, type GarmentFormInitial } from './garmentDraft';
import { asksCropped, createFormState, detectedFields, garmentFormReducer, hintOf, sheetSuggestion } from './garmentFormState';

/** Une el estado de la ficha con la cámara, la IA y el recorte del fondo. */
export function useGarmentForm(initial: GarmentFormInitial | undefined) {
  const sex = useAuth().user?.sex ?? null;
  const [state, dispatch] = useReducer(garmentFormReducer, initial, createFormState);
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);
  const { pick, error: pickerError } = usePhotoPicker();
  const { detect, retrying, available: aiAvailable } = useCategoryDetection();
  const conDetalle = useSePuedeGuardarDetalle();
  const removal = useBackgroundRemoval(Boolean(initial?.imageUri));
  const latestRequest = useRef(0); // para ignorar el resultado de una foto anterior o de una espera cortada

  const savedPhotoUri = initial?.imageUri ?? null;
  // Con el fondo quitado, va el recorte salvo que se elija la original; es lo mismo que se ve en el cuadro.
  const showingCutout = removal.review?.selected === 'cutout';
  const photoToSave = showingCutout ? removal.review!.cutoutUri : newPhotoUri;

  const analyze = async (uri: string, newPhoto: boolean) => {
    const requestId = ++latestRequest.current;
    const isCurrent = () => requestId === latestRequest.current;
    dispatch({ type: 'startAnalysis', newPhoto });
    // El color y el tipo se analizan a la vez, siempre sobre la foto ORIGINAL y no sobre el recorte: el recorte puede
    // comerse partes de la prenda y su fondo transparente alteraría la lectura de los colores.
    const readColor = async () => {
      if (!newPhoto) return; // en un reintento ya está leído, y en la foto guardada alcanza con lo que diga la IA
      const color = await container.detectGarmentColor.execute(uri);
      if (isCurrent()) dispatch({ type: 'pixelColor', color });
    };
    const [result] = await Promise.all([detect(uri), readColor()]);
    if (isCurrent()) dispatch({ type: 'finishAnalysis', result, sex, aiAvailable });
  };

  const choosePhoto = async (source: PhotoSource) => {
    const uri = await pick(source);
    if (!uri) return;
    setNewPhotoUri(uri);
    void removal.start(uri); // en paralelo: no demora el análisis
    await analyze(uri, true);
  };

  /** Reintenta sobre la foto nueva o vuelve a mirar la guardada: completa lo vacío, sin tocar lo ya cargado. */
  const analyzeAgain = () => {
    const uri = newPhotoUri ?? savedPhotoUri;
    if (uri) void analyze(uri, false);
  };

  const skipAnalysis = () => {
    latestRequest.current += 1;
    dispatch({ type: 'skipAnalysis', sex });
  };

  const photoUri = photoToSave ?? savedPhotoUri;
  return {
    state,
    dispatch,
    sex,
    retrying,
    aiAvailable,
    conDetalle,
    pickerError,
    removal,
    photoUri,
    photoToSave,
    showingCutout,
    canRemoveBackground: savedPhotoUri !== null && newPhotoUri === null && removal.available && !removal.removing && !removal.review,
    removeBackground: () => {
      if (savedPhotoUri) void removal.start(savedPhotoUri);
    },
    choosePhoto,
    analyzeAgain,
    skipAnalysis,
    isDirty: photoToSave !== null || !sameFields(state.draft, state.baseline, shownFields(conDetalle)),
    hint: hintOf(state, { editing: initial !== undefined, aiAvailable, hasPhoto: photoUri !== null, conDetalle }),
    asksCropped: asksCropped(state, sex),
    suggestion: sheetSuggestion(state, sex, conDetalle),
    detected: detectedFields(state, sex),
  };
}

export type GarmentFormController = ReturnType<typeof useGarmentForm>;
