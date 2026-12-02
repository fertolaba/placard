import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  CALZADO_TIPO_LABELS,
  CALZADO_TIPOS,
  ESTAMPADO_LABELS,
  ESTAMPADOS,
  MAX_SECONDARY_COLORS,
  type CalzadoTipo,
  type Estampado,
  type GarmentCategory,
} from '../../domain/entities/Garment';
import type { Season } from '../../domain/entities/Season';
import type { DetectionResult, GarmentTypeDetection } from '../../domain/services/CategoryDetector';
import { closestAllowedCategory, cutsFor } from '../../domain/services/garmentCatalog';
import { GARMENT_COLORS, type GarmentColor } from '../../domain/services/garmentColors';
import { useAuth } from '../auth/AuthProvider';
import { CATEGORY_LABELS, categoryOptionsFor } from '../categoryUi';
import { useBackgroundRemoval, type PhotoChoice } from '../hooks/useBackgroundRemoval';
import { useCategoryDetection } from '../hooks/useCategoryDetection';
import { useColorDetection } from '../hooks/useColorDetection';
import { usePhotoPicker, type PhotoSource } from '../hooks/usePhotoPicker';
import { SEASON_UI } from '../seasonUi';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';
import { confirmDestructive } from '../utils/confirm';
import { FORMALIDAD_LABELS, FORMALIDADES, type Formalidad } from '../../domain/entities/Formality';
import { CheckerboardBackground } from './CheckerboardBackground';
import { ColorPicker } from './ColorPicker';
import { CutPicker } from './CutPicker';
import { analysisProblemOf, analyzingLabel, type AnalysisProblem } from './garmentAnalysisStatus';
import { FormGroup, SwitchRow, TextRow } from './FormGroup';
import { SeasonPicker } from './SeasonPicker';
import { SegmentedControl } from './SegmentedControl';

const MAX_CONTENT_WIDTH = 480;
const SPORTY_HELP = 'Solo para camisetas de fútbol con mangas: se usan en el estilo Blokecore. Musculosas y camisetas de otros deportes no van acá.';

const PHOTO_CHOICES: readonly { value: PhotoChoice; label: string }[] = [
  { value: 'original', label: 'Original' },
  { value: 'cutout', label: 'Sin fondo' },
];

function seasonsLabel(values: readonly Season[]): string {
  return values.map((season) => SEASON_UI[season].label).join(', ');
}

const sameSeasons = (a: readonly Season[], b: readonly Season[]) => a.join(',') === b.join(',');

/** De dónde salen las épocas sugeridas: el largo de manga, o el tipo de prenda si no tiene mangas. */
function seasonsSource(detection: GarmentTypeDetection): string {
  return detection.sleeve ? `manga ${detection.sleeve}` : detection.type.toLowerCase();
}

export interface GarmentFormValues {
  name: string;
  category: GarmentCategory;
  seasons: Season[];
  corte?: string;
  calzadoTipo?: CalzadoTipo; // solo calzado
  estampado?: Estampado;
  formalidad?: Formalidad;
  sporty: boolean;
  classic: boolean;
  color: GarmentColor;
  secondaryColors: GarmentColor[];
  newPhotoUri: string | null; // null = no se eligió una foto nueva
}

export interface GarmentFormInitial {
  name: string;
  category: GarmentCategory;
  colorHex: string;
  colorName: string;
  secondaryColors: GarmentColor[];
  seasons: Season[];
  corte?: string;
  calzadoTipo?: CalzadoTipo;
  estampado?: Estampado;
  formalidad?: Formalidad;
  sporty: boolean;
  classic: boolean;
  imageUri: string | null;
}

interface Props {
  title: string;
  submitLabel: string;
  busyLabel?: string;
  initial?: GarmentFormInitial;
  submitting: boolean;
  error: string | null;
  onSubmit: (values: GarmentFormValues) => void;
  onCancel: () => void;
  children?: ReactNode; // acciones extra al final (por ejemplo, "Borrar prenda")
}

/** Formulario que comparten "Nueva prenda" y "Editar prenda". */
export function GarmentForm({
  title,
  submitLabel,
  busyLabel = 'Guardando…',
  initial,
  submitting,
  error,
  onSubmit,
  onCancel,
  children,
}: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { pick, error: pickerError } = usePhotoPicker();
  const { detect, detecting } = useColorDetection();
  const { detect: detectType, analyzing: analyzingType, retrying } = useCategoryDetection();
  const removal = useBackgroundRemoval(Boolean(initial?.imageUri));
  const sex = useAuth().user?.sex ?? null;

  // Las categorías según el sexo del perfil. Al editar, la de la prenda se muestra igual aunque no corresponda.
  const allowedOptions = categoryOptionsFor(sex);
  const categoryOptions =
    initial && !allowedOptions.some((option) => option.value === initial.category)
      ? [...allowedOptions, { value: initial.category, label: CATEGORY_LABELS[initial.category] }]
      : allowedOptions;
  const isAllowedCategory = (value: GarmentCategory) => categoryOptions.some((option) => option.value === value);

  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState<GarmentCategory>(initial?.category ?? categoryOptions[0].value);
  const [seasons, setSeasons] = useState<Season[]>(initial?.seasons ?? []);
  const [corte, setCorte] = useState<string | undefined>(initial?.corte);
  const [calzadoTipo, setCalzadoTipo] = useState<CalzadoTipo | undefined>(initial?.calzadoTipo);
  const [estampado, setEstampado] = useState<Estampado | undefined>(initial?.estampado);
  const [formalidad, setFormalidad] = useState<Formalidad | undefined>(initial?.formalidad);
  const [reanalysisNotice, setReanalysisNotice] = useState<string | null>(null);
  // La IA no pudo analizar la foto (saturada o sin conexión): se explica y se ofrece reintentar, sin perder lo cargado.
  // "photo" vuelve a analizar la foto nueva; "reanalyze" repite "Volver a analizar con IA" sobre la guardada.
  const [analysisProblem, setAnalysisProblem] = useState<(AnalysisProblem & { retry: 'photo' | 'reanalyze' }) | null>(null);
  const [sporty, setSporty] = useState(initial?.sporty ?? false);
  const [classic, setClassic] = useState(initial?.classic ?? false);
  const [classicFromAi, setClassicFromAi] = useState(false); // el valor actual lo puso la IA y nadie lo tocó
  const [color, setColor] = useState<GarmentColor | null>(
    initial ? { name: initial.colorName, hex: initial.colorHex } : null,
  );
  const [secondaryColors, setSecondaryColors] = useState<GarmentColor[]>(initial?.secondaryColors ?? []);
  const [newPhotoUri, setNewPhotoUri] = useState<string | null>(null);
  const [detected, setDetected] = useState<GarmentColor | null>(null);
  const [detectedType, setDetectedType] = useState<GarmentTypeDetection | null>(null);
  // Si la persona ya eligió una categoría a mano (o está editando una prenda), la detección no se la pisa.
  const categoryTouched = useRef(Boolean(initial));
  const seasonsTouched = useRef(Boolean(initial)); // lo mismo con las épocas
  const corteTouched = useRef(Boolean(initial)); // y con el corte
  const calzadoTipoTouched = useRef(Boolean(initial)); // y con el tipo de calzado
  const estampadoTouched = useRef(Boolean(initial)); // y con el estampado
  const formalidadTouched = useRef(Boolean(initial)); // y con la formalidad
  const sportyTouched = useRef(Boolean(initial)); // y con "deportiva"
  const classicTouched = useRef(Boolean(initial)); // y con "clásica"
  const secondaryTouched = useRef(Boolean(initial)); // y con los colores secundarios
  const latestRequest = useRef(0); // para ignorar resultados de una foto anterior

  // Los colores que no están en la lista (el de la prenda guardada y el detectado en la foto) van primero.
  const colorOptions = useMemo<readonly GarmentColor[]>(() => {
    const isKnown = (hex: string) => GARMENT_COLORS.some((option) => option.hex.toLowerCase() === hex.toLowerCase());
    const extras: GarmentColor[] = [];
    if (initial && !isKnown(initial.colorHex)) extras.push({ name: initial.colorName, hex: initial.colorHex });
    if (detected && !isKnown(detected.hex) && !extras.some((extra) => extra.hex.toLowerCase() === detected.hex.toLowerCase())) {
      extras.push(detected);
    }
    return [...extras, ...GARMENT_COLORS];
  }, [initial, detected]);

  // Los secundarios nunca repiten el dominante: si se elige como dominante uno que estaba de secundario, se oculta.
  const shownSecondary = secondaryColors.filter((item) => item.hex !== color?.hex);
  const secondaryOptions = useMemo<readonly GarmentColor[]>(() => {
    const extras = (initial?.secondaryColors ?? []).filter(
      (item) => !GARMENT_COLORS.some((option) => option.hex.toLowerCase() === item.hex.toLowerCase()),
    );
    return [...extras, ...GARMENT_COLORS].filter((item) => item.hex !== color?.hex);
  }, [initial, color]);
  const detectedSecondary = detectedType?.secondaryColors ?? [];
  const sameSecondary =
    detectedSecondary.length === shownSecondary.length && detectedSecondary.every((item) => shownSecondary.some((s) => s.hex === item.hex));

  // Los cortes según la categoría y el sexo del perfil. Al editar, el corte guardado se muestra igual aunque no corresponda.
  // Si cambia la categoría, un corte que no le corresponde no se muestra ni se guarda (vuelve si se elige la categoría de nuevo).
  const allowedCuts = cutsFor(category, sex);
  const keepInitialCut = initial?.corte !== undefined && initial.category === category && !allowedCuts.includes(initial.corte);
  const cutOptions = keepInitialCut ? [...allowedCuts, initial.corte!] : allowedCuts;
  // Un corte detectado en la foto que no se ofrece (por ejemplo, "cropped" en un perfil masculino) no se sugiere.
  const detectedCut = detectedType?.cut && detectedType.category === category && cutOptions.includes(detectedType.cut) ? detectedType.cut : null;
  const shownCorte = corte !== undefined && cutOptions.includes(corte) ? corte : undefined;
  // El tipo de calzado solo se muestra y se guarda en calzado (vuelve si se elige calzado de nuevo).
  const isCalzado = category === 'calzado';
  const shownCalzadoTipo = isCalzado ? calzadoTipo : undefined;
  const detectedCalzadoTipo = isCalzado && detectedType?.category === 'calzado' ? detectedType.calzadoTipo : null;
  const detectedEstampado = detectedType?.estampado ?? null;
  const detectedFormalidad = detectedType?.formalidad ?? null;

  const showingCutout = removal.review?.selected === 'cutout';
  const shownPhoto = showingCutout ? removal.review!.cutoutUri : (newPhotoUri ?? initial?.imageUri ?? null);
  // Foto nueva: si no toca nada, va el recorte. Foto ya guardada: se reemplaza solo si la persona lo confirma con un botón.
  const photoToSave = showingCutout ? removal.review!.cutoutUri : newPhotoUri;
  const reviewingSavedPhoto = removal.review !== null && newPhotoUri === null;
  const canSave = name.trim() !== '' && seasons.length > 0 && color !== null && !submitting && !removal.removing && !reviewingSavedPhoto;
  const missing = [
    name.trim() === '' ? 'un nombre' : null,
    seasons.length === 0 ? 'al menos una época' : null,
    color === null ? 'un color' : null,
    removal.removing ? 'que termine de quitarse el fondo' : null,
    reviewingSavedPhoto ? 'elegir qué foto usar' : null,
  ].filter((item): item is string => item !== null);
  const shownError = error ?? pickerError;
  const analyzing = detecting || analyzingType;

  const chooseCategory = (value: GarmentCategory) => {
    categoryTouched.current = true;
    setCategory(value);
  };

  const chooseSeasons = (value: Season[]) => {
    seasonsTouched.current = true;
    setSeasons(value);
  };

  const chooseCorte = (value: string | undefined) => {
    corteTouched.current = true;
    setCorte(value);
  };

  const chooseCalzadoTipo = (value: CalzadoTipo | undefined) => {
    calzadoTipoTouched.current = true;
    setCalzadoTipo(value);
  };

  const chooseEstampado = (value: Estampado | undefined) => {
    estampadoTouched.current = true;
    setEstampado(value);
  };

  const chooseFormalidad = (value: Formalidad | undefined) => {
    formalidadTouched.current = true;
    setFormalidad(value);
  };

  const chooseSecondary = (value: GarmentColor[]) => {
    secondaryTouched.current = true;
    setSecondaryColors(value);
  };

  // Tocar un color lo agrega o lo quita; con MAX_SECONDARY_COLORS elegidos, no se agregan más.
  const toggleSecondary = (value: GarmentColor) => {
    if (shownSecondary.some((item) => item.hex === value.hex)) {
      chooseSecondary(shownSecondary.filter((item) => item.hex !== value.hex));
    } else if (shownSecondary.length < MAX_SECONDARY_COLORS) {
      chooseSecondary([...shownSecondary, value]);
    }
  };

  const chooseSporty = (value: boolean) => {
    sportyTouched.current = true;
    setSporty(value);
  };

  const chooseClassic = (value: boolean) => {
    classicTouched.current = true;
    setClassicFromAi(false);
    setClassic(value);
  };

  const choosePhoto = async (source: PhotoSource) => {
    const uri = await pick(source);
    if (!uri) return;
    const requestId = ++latestRequest.current;
    setNewPhotoUri(uri);
    setDetected(null);
    setDetectedType(null);
    setReanalysisNotice(null);
    setAnalysisProblem(null);
    setClassicFromAi(false);
    void removal.start(uri); // en paralelo: no demora el análisis

    // El color y el tipo de prenda se analizan a la vez, siempre sobre la foto ORIGINAL y no sobre el recorte:
    // el recorte puede comerse partes de la prenda y su fondo transparente alteraría la lectura de los colores.
    const [foundColor, result] = await Promise.all([detect(uri), detectType(uri)]);
    if (requestId !== latestRequest.current) return; // mientras tanto eligió otra foto
    applyPhotoAnalysis(foundColor, result);
  };

  /** Vuelve a pedirle a la IA el análisis de la foto nueva. La foto y lo que ya se cargó se mantienen. */
  const retryPhotoAnalysis = async () => {
    const uri = newPhotoUri;
    if (!uri) return;
    const requestId = ++latestRequest.current;
    setAnalysisProblem(null);
    const result = await detectType(uri);
    if (requestId !== latestRequest.current) return; // mientras tanto eligió otra foto
    applyPhotoAnalysis(detected, result); // el color de los píxeles ya está: se reusa
  };

  /** Completa el formulario con lo que vio la IA, sin pisar lo que la persona eligió a mano. */
  const applyPhotoAnalysis = (foundColor: GarmentColor | null, result: DetectionResult) => {
    const problem = analysisProblemOf(result);
    setAnalysisProblem(problem ? { ...problem, retry: 'photo' } : null);
    const foundType = result.status === 'ok' ? result.detection : null;

    // El dominante de la IA mira solo la prenda (no el fondo); si coincide con el de los píxeles, se usa el tono exacto de la foto.
    const fromAi = foundType?.dominantColor ?? null;
    const dominant = fromAi && foundColor?.name !== fromAi.name ? fromAi : foundColor;
    setDetected(dominant);
    if (dominant) setColor((current) => current ?? dominant); // si todavía no hay color elegido, se propone el detectado
    setDetectedType(foundType);
    if (foundType && !secondaryTouched.current) setSecondaryColors(foundType.secondaryColors);
    if (foundType) {
      // Si la IA ve una categoría que el perfil no tiene (un top en un perfil masculino), se usa la de la misma parte del cuerpo.
      const categoryAllowed = isAllowedCategory(foundType.category);
      const fallback = closestAllowedCategory(foundType.category, sex);
      if (!categoryTouched.current && fallback) setCategory(fallback);
      setName((current) => (current.trim() === '' ? foundType.type : current)); // solo si el nombre está vacío
      // El corte deducido de la silueta se aplica solo si la persona no eligió uno a mano y se ofrece para su perfil.
      if (foundType.cut && !corteTouched.current && categoryAllowed && cutsFor(foundType.category, sex).includes(foundType.cut)) {
        setCorte(foundType.cut);
      }
      if (foundType.calzadoTipo && !calzadoTipoTouched.current) setCalzadoTipo(foundType.calzadoTipo);
      if (foundType.estampado && !estampadoTouched.current) setEstampado(foundType.estampado);
      if (foundType.formalidad && !formalidadTouched.current) setFormalidad(foundType.formalidad);
      if (!sportyTouched.current) setSporty(foundType.sporty);
      if (!classicTouched.current) {
        setClassic(foundType.classic);
        setClassicFromAi(true);
      }
    }

    // Las épocas deducidas de la foto (largo de manga y tipo de prenda) se aplican solo si la persona no las eligió a mano.
    const deducedSeasons = foundType?.seasons ?? null;
    const applySeasons = deducedSeasons !== null && !seasonsTouched.current;
    if (applySeasons) setSeasons(deducedSeasons);
    if (__DEV__) {
      const reason = deducedSeasons ? 'ya se habían elegido a mano' : 'no se pudo deducir de la foto';
      console.log(
        '[detección de prenda] temporada final:',
        applySeasons ? seasonsLabel(deducedSeasons) : `${seasonsLabel(seasons) || '(ninguna)'} (sin cambios: ${reason})`,
      );
    }
  };

  /**
   * Vuelve a mirar la foto guardada con la IA y completa SOLO los campos vacíos (estampado, formalidad, corte, tipo de
   * calzado y colores secundarios): lo que la persona ya cargó o editó no se toca. Lo demás queda como sugerencia con "Usar".
   */
  const reanalyze = async () => {
    const photo = initial?.imageUri;
    if (!photo) return;
    const requestId = ++latestRequest.current;
    setReanalysisNotice(null);
    setAnalysisProblem(null);
    const result = await detectType(photo);
    if (requestId !== latestRequest.current) return; // mientras tanto eligió otra foto
    if (result.status !== 'ok') {
      const problem = analysisProblemOf(result);
      if (problem) setAnalysisProblem({ ...problem, retry: 'reanalyze' });
      return;
    }
    const found = result.detection;
    if (!found) {
      setReanalysisNotice('La IA no reconoció una prenda en la foto. Podés completar los datos a mano.');
      return;
    }
    setDetectedType(found);
    const filled: string[] = [];
    if (estampado === undefined && found.estampado) {
      setEstampado(found.estampado);
      filled.push('estampado');
    }
    if (formalidad === undefined && found.formalidad) {
      setFormalidad(found.formalidad);
      filled.push('formalidad');
    }
    if (shownCorte === undefined && found.cut && found.category === category && cutOptions.includes(found.cut)) {
      setCorte(found.cut);
      filled.push('corte');
    }
    if (isCalzado && calzadoTipo === undefined && found.category === 'calzado' && found.calzadoTipo) {
      setCalzadoTipo(found.calzadoTipo);
      filled.push('tipo de calzado');
    }
    const foundSecondary = found.secondaryColors.filter((item) => item.hex !== color?.hex);
    if (shownSecondary.length === 0 && foundSecondary.length > 0) {
      setSecondaryColors(foundSecondary);
      filled.push('colores secundarios');
    }
    setReanalysisNotice(
      filled.length > 0
        ? `Se completó: ${filled.join(', ')}. Se guarda al tocar “${submitLabel}”.`
        : 'No había campos vacíos para completar: lo que ya tenía la prenda no se cambió.',
    );
  };

  const retryAnalysis = () => {
    if (analysisProblem?.retry === 'reanalyze') void reanalyze();
    else void retryPhotoAnalysis();
  };

  const chooseCutout = () => {
    setNewPhotoUri(removal.review!.cutoutUri);
    removal.dismiss();
  };

  // Hay algo cargado o editado que se perdería al cancelar.
  const sameHexes = (a: readonly GarmentColor[], b: readonly GarmentColor[]) =>
    a.length === b.length && a.every((item, index) => item.hex === b[index].hex);
  const isDirty =
    newPhotoUri !== null ||
    removal.review !== null ||
    name.trim() !== (initial?.name ?? '').trim() ||
    category !== (initial?.category ?? categoryOptions[0].value) ||
    seasons.join() !== (initial?.seasons ?? []).join() ||
    corte !== initial?.corte ||
    calzadoTipo !== initial?.calzadoTipo ||
    estampado !== initial?.estampado ||
    formalidad !== initial?.formalidad ||
    sporty !== (initial?.sporty ?? false) ||
    classic !== (initial?.classic ?? false) ||
    (color?.hex ?? null) !== (initial?.colorHex ?? null) ||
    !sameHexes(secondaryColors, initial?.secondaryColors ?? []);

  // Una sola pregunta para cualquier forma de salir con cambios: "Cancelar" o bajar el modal con el gesto.
  // Mientras se guarda o se borra (submitting) no se bloquea: al terminar bien, la pantalla se cierra sola.
  usePreventRemove(isDirty && !submitting, ({ repeat }) => {
    void confirmDestructive(
      initial ? '¿Descartar los cambios?' : '¿Descartar la prenda?',
      'Se pierde lo que cargaste.',
      'Descartar',
    ).then((confirmed) => {
      if (confirmed) repeat();
    });
  });

  const submit = () => {
    if (!canSave || !color) return;
    onSubmit({ name, category, seasons, corte: shownCorte, calzadoTipo: shownCalzadoTipo, estampado, formalidad, sporty, classic, color, secondaryColors: shownSecondary, newPhotoUri: photoToSave });
  };
  const saveHint = !canSave && !submitting ? `Para guardar, falta: ${missing.join(', ')}.` : undefined;

  return (
    <View style={styles.screen}>
      {/* La barra queda fija arriba: "Guardar" se ve siempre, sin bajar hasta el final del formulario. */}
      <View style={[styles.topBarFrame, { paddingTop: Math.max(insets.top, 12) }]}>
        <View style={styles.topBar}>
          <Pressable onPress={onCancel} accessibilityRole="button" hitSlop={8} style={styles.sideSlot}>
            <Text style={styles.cancel}>Cancelar</Text>
          </Pressable>
          <Text style={styles.topTitle} accessibilityRole="header" numberOfLines={1}>
            {title}
          </Text>
          <Pressable
            onPress={submit}
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityLabel={submitting ? busyLabel : submitLabel}
            accessibilityHint={saveHint}
            accessibilityState={{ disabled: !canSave, busy: submitting }}
            hitSlop={8}
            style={[styles.sideSlot, styles.sideSlotEnd]}
          >
            <Text style={[styles.topSave, !canSave && styles.topSaveDisabled]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {submitting ? busyLabel : 'Guardar'}
            </Text>
          </Pressable>
        </View>
      </View>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >

        <View style={styles.photoBox}>
          {showingCutout ? <CheckerboardBackground /> : null}
          {shownPhoto ? (
            <Image source={{ uri: shownPhoto }} style={styles.photo} resizeMode="cover" accessibilityLabel="Foto de la prenda" />
          ) : (
            <>
              <Ionicons name="shirt-outline" size={44} color={colors.textMuted} />
              <Text style={styles.photoHint}>Sacá una foto de la prenda</Text>
              <Text style={styles.photoSubHint}>Recortala ajustada a la prenda · es opcional</Text>
            </>
          )}
        </View>
        {removal.removing ? (
          <View style={styles.removal}>
            <View style={styles.analyzing} accessibilityLiveRegion="polite">
              <ActivityIndicator size="small" color={colors.link} />
              <Text style={styles.analyzingText}>
                {removal.slow ? 'Quitando el fondo… puede tardar unos segundos' : 'Quitando el fondo…'}
              </Text>
            </View>
            <Pressable onPress={removal.dismiss} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
              <Text style={styles.suggestionAction}>Usar la original</Text>
            </Pressable>
          </View>
        ) : null}
        {removal.review ? (
          <View style={styles.removal}>
            <SegmentedControl options={PHOTO_CHOICES} value={removal.review.selected} onChange={removal.select} />
            <View style={styles.choiceButtons}>
              <Pressable
                onPress={removal.dismiss}
                accessibilityRole="button"
                style={({ pressed }) => [styles.photoButton, pressed && styles.photoButtonPressed]}
              >
                <Text style={styles.photoButtonLabel}>Usar la original</Text>
              </Pressable>
              <Pressable
                onPress={chooseCutout}
                accessibilityRole="button"
                style={({ pressed }) => [styles.photoButton, pressed && styles.photoButtonPressed]}
              >
                <Text style={styles.photoButtonLabel}>Usar sin fondo</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {removal.notice ? (
          <Text style={styles.removalNotice} accessibilityLiveRegion="polite">
            {removal.notice}
          </Text>
        ) : null}
        {initial?.imageUri && removal.available && newPhotoUri === null && !removal.removing && !removal.review ? (
          <Pressable
            onPress={() => removal.start(initial.imageUri!)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.removeBackground, pressed && styles.photoButtonPressed]}
          >
            <Ionicons name="cut-outline" size={20} color={colors.link} />
            <Text style={styles.photoButtonLabel}>Quitar fondo</Text>
          </Pressable>
        ) : null}
        {initial?.imageUri && newPhotoUri === null ? (
          <Pressable
            onPress={reanalyze}
            disabled={analyzing}
            accessibilityRole="button"
            accessibilityHint="Completa con la foto actual los datos que la prenda todavía no tiene"
            style={({ pressed }) => [styles.removeBackground, (pressed || analyzing) && styles.photoButtonPressed]}
          >
            <Ionicons name="sparkles-outline" size={20} color={colors.link} />
            <Text style={styles.photoButtonLabel}>Volver a analizar con IA</Text>
          </Pressable>
        ) : null}
        {reanalysisNotice && !analyzing ? (
          <Text style={styles.removalNotice} accessibilityLiveRegion="polite">
            {reanalysisNotice}
          </Text>
        ) : null}
        {initial && newPhotoUri !== null && !removal.review ? (
          <Text style={styles.removalNotice}>La foto nueva se guarda al tocar “{submitLabel}”.</Text>
        ) : null}
        <View style={styles.photoActions}>
          <Pressable
            onPress={() => choosePhoto('camera')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.photoButton, pressed && styles.photoButtonPressed]}
          >
            <Ionicons name="camera-outline" size={20} color={colors.link} />
            <Text style={styles.photoButtonLabel}>Cámara</Text>
          </Pressable>
          <Pressable
            onPress={() => choosePhoto('library')}
            accessibilityRole="button"
            style={({ pressed }) => [styles.photoButton, pressed && styles.photoButtonPressed]}
          >
            <Ionicons name="images-outline" size={20} color={colors.link} />
            <Text style={styles.photoButtonLabel}>Galería</Text>
          </Pressable>
        </View>

        {analyzing ? (
          <View style={styles.analyzing} accessibilityLiveRegion="polite">
            <ActivityIndicator size="small" color={colors.link} />
            <Text style={styles.analyzingText}>{analyzingLabel(retrying)}</Text>
          </View>
        ) : null}
        {analysisProblem && !analyzing ? (
          <View style={styles.analysisProblem} accessibilityLiveRegion="polite">
            <Text style={styles.analysisProblemText}>{analysisProblem.message}</Text>
            <Pressable
              onPress={retryAnalysis}
              accessibilityRole="button"
              accessibilityHint="Vuelve a mandar la foto a la IA; lo que ya cargaste se mantiene"
              style={({ pressed }) => [styles.removeBackground, pressed && styles.photoButtonPressed]}
            >
              <Ionicons name="refresh-outline" size={20} color={colors.link} />
              <Text style={styles.photoButtonLabel}>{analysisProblem.actionLabel}</Text>
            </Pressable>
          </View>
        ) : null}

        <FormGroup>
          <TextRow label="Nombre" value={name} onChangeText={setName} maxLength={40} placeholder="Ej: Remera negra" />
        </FormGroup>

        <Text style={styles.groupLabel} accessibilityRole="header">
          Categoría
        </Text>
        <View style={styles.section}>
          <SegmentedControl options={categoryOptions} value={category} onChange={chooseCategory} />
          {!analyzing && detectedType && detectedType.category === category ? (
            <Text style={styles.detectHint}>Detectado de la foto: {detectedType.type}</Text>
          ) : null}
          {!analyzing && detectedType && detectedType.category !== category && isAllowedCategory(detectedType.category) ? (
            <View style={styles.suggestion}>
              <Text style={styles.suggestionText}>
                Parece ser: {detectedType.type} ({CATEGORY_LABELS[detectedType.category]})
              </Text>
              <Pressable onPress={() => chooseCategory(detectedType.category)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                <Text style={styles.suggestionAction}>Usar</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <Text style={styles.groupLabel} accessibilityRole="header">
          Clima
        </Text>
        <View style={styles.section}>
          <SeasonPicker value={seasons} onChange={chooseSeasons} />
          {!analyzing && detectedType?.seasons && sameSeasons(detectedType.seasons, seasons) ? (
            <Text style={styles.detectHint}>Deducido de la foto: {seasonsSource(detectedType)}</Text>
          ) : null}
          {!analyzing && detectedType?.seasons && !sameSeasons(detectedType.seasons, seasons) ? (
            <View style={styles.suggestion}>
              <Text style={styles.suggestionText}>
                Por la foto ({seasonsSource(detectedType)}): {seasonsLabel(detectedType.seasons)}
              </Text>
              <Pressable onPress={() => chooseSeasons(detectedType.seasons!)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                <Text style={styles.suggestionAction}>Usar</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.seasonHint}>Elegí todas las épocas en las que la usarías.</Text>
        </View>

        {cutOptions.length > 0 ? (
          <>
            <Text style={styles.groupLabel} accessibilityRole="header">
              Corte
            </Text>
            <View style={styles.section}>
              <CutPicker options={cutOptions} value={shownCorte} onChange={chooseCorte} />
              {!analyzing && detectedCut && detectedCut === shownCorte ? (
                <Text style={styles.detectHint}>Deducido de la silueta en la foto</Text>
              ) : null}
              {!analyzing && detectedCut && detectedCut !== shownCorte ? (
                <View style={styles.suggestion}>
                  <Text style={styles.suggestionText}>Por la silueta de la foto: {detectedCut}</Text>
                  <Pressable onPress={() => chooseCorte(detectedCut)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                    <Text style={styles.suggestionAction}>Usar</Text>
                  </Pressable>
                </View>
              ) : null}
              <Text style={styles.seasonHint}>Opcional.</Text>
            </View>
          </>
        ) : null}

        {isCalzado ? (
          <>
            <Text style={styles.groupLabel} accessibilityRole="header">
              Tipo de calzado
            </Text>
            <View style={styles.section}>
              <CutPicker
                options={CALZADO_TIPOS}
                value={shownCalzadoTipo}
                onChange={chooseCalzadoTipo}
                labelFor={(option) => CALZADO_TIPO_LABELS[option]}
              />
              {!analyzing && detectedCalzadoTipo && detectedCalzadoTipo === shownCalzadoTipo ? (
                <Text style={styles.detectHint}>Detectado de la foto</Text>
              ) : null}
              {!analyzing && detectedCalzadoTipo && detectedCalzadoTipo !== shownCalzadoTipo ? (
                <View style={styles.suggestion}>
                  <Text style={styles.suggestionText}>Por la foto: {CALZADO_TIPO_LABELS[detectedCalzadoTipo]}</Text>
                  <Pressable onPress={() => chooseCalzadoTipo(detectedCalzadoTipo)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                    <Text style={styles.suggestionAction}>Usar</Text>
                  </Pressable>
                </View>
              ) : null}
              <Text style={styles.seasonHint}>Opcional. Decide en qué estilos entra: un mocasín va como Baja y clásica.</Text>
            </View>
          </>
        ) : null}

        <Text style={styles.groupLabel} accessibilityRole="header">
          Estampado
        </Text>
        <View style={styles.section}>
          <CutPicker
            options={ESTAMPADOS}
            value={estampado}
            onChange={chooseEstampado}
            labelFor={(option) => ESTAMPADO_LABELS[option]}
          />
          {!analyzing && detectedEstampado && detectedEstampado === estampado ? (
            <Text style={styles.detectHint}>Detectado de la foto</Text>
          ) : null}
          {!analyzing && detectedEstampado && detectedEstampado !== estampado ? (
            <View style={styles.suggestion}>
              <Text style={styles.suggestionText}>Por la foto: {ESTAMPADO_LABELS[detectedEstampado]}</Text>
              <Pressable onPress={() => chooseEstampado(detectedEstampado)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                <Text style={styles.suggestionAction}>Usar</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.seasonHint}>Opcional. Los referentes de estilo liso no proponen prendas con estampa grande.</Text>
        </View>

        <Text style={styles.groupLabel} accessibilityRole="header">
          Formalidad
        </Text>
        <View style={styles.section}>
          <CutPicker
            options={FORMALIDADES}
            value={formalidad}
            onChange={chooseFormalidad}
            labelFor={(option) => FORMALIDAD_LABELS[option]}
          />
          {!analyzing && detectedFormalidad && detectedFormalidad === formalidad ? (
            <Text style={styles.detectHint}>Detectada de la foto</Text>
          ) : null}
          {!analyzing && detectedFormalidad && detectedFormalidad !== formalidad ? (
            <View style={styles.suggestion}>
              <Text style={styles.suggestionText}>Por la foto: {FORMALIDAD_LABELS[detectedFormalidad]}</Text>
              <Pressable onPress={() => chooseFormalidad(detectedFormalidad)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                <Text style={styles.suggestionAction}>Usar</Text>
              </Pressable>
            </View>
          ) : null}
          <Text style={styles.seasonHint}>Opcional. Una prenda clásica y una deportiva nunca se proponen juntas.</Text>
        </View>

        <Text style={styles.groupLabel} accessibilityRole="header">
          Color
        </Text>
        <View style={styles.colorCard}>
          <ColorPicker options={colorOptions} selectedHexes={color ? [color.hex] : []} onSelect={setColor} />
          <Text style={styles.colorName}>{color ? `Color: ${color.name}` : 'Elegí el color de la prenda'}</Text>
          {!detecting && detected && color?.hex === detected.hex ? (
            <Text style={styles.detectHint}>Color detectado de la foto</Text>
          ) : null}
          {!detecting && detected && color?.hex !== detected.hex ? (
            <View style={styles.suggestion}>
              <View style={[styles.suggestionDot, { backgroundColor: detected.hex }]} />
              <Text style={styles.suggestionText}>Detectamos {detected.name} en la foto</Text>
              <Pressable onPress={() => setColor(detected)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                <Text style={styles.suggestionAction}>Usar</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <Text style={styles.groupLabel} accessibilityRole="header">
          Colores secundarios
        </Text>
        <View style={styles.colorCard}>
          <ColorPicker options={secondaryOptions} selectedHexes={shownSecondary.map((item) => item.hex)} onSelect={toggleSecondary} />
          <Text style={styles.colorName}>
            {shownSecondary.length > 0
              ? `Detalles: ${shownSecondary.map((item) => item.name).join(', ')}`
              : `Opcional: los colores de rayas, estampas, logos o costuras (hasta ${MAX_SECONDARY_COLORS}).`}
          </Text>
          {!analyzing && detectedSecondary.length > 0 && sameSecondary ? (
            <Text style={styles.detectHint}>Detectados en la foto</Text>
          ) : null}
          {!analyzing && detectedSecondary.length > 0 && !sameSecondary ? (
            <View style={styles.suggestion}>
              {detectedSecondary.map((item) => (
                <View key={item.hex} style={[styles.suggestionDot, { backgroundColor: item.hex }]} />
              ))}
              <Text style={styles.suggestionText}>En la foto: {detectedSecondary.map((item) => item.name).join(', ')}</Text>
              <Pressable onPress={() => chooseSecondary(detectedSecondary)} accessibilityRole="button" hitSlop={8} style={styles.suggestionButton}>
                <Text style={styles.suggestionAction}>Usar</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <FormGroup
          footer={
            !analyzing && detectedType && detectedType.sporty === sporty
              ? `Detectado de la foto. ${SPORTY_HELP}`
              : SPORTY_HELP
          }
        >
          <SwitchRow
            label="Prenda clásica"
            subtitle={classicFromAi ? 'Detectada automáticamente' : 'Se usa en Old Money; no se mezcla con Streetwear'}
            value={classic}
            onValueChange={chooseClassic}
          />
          <SwitchRow label="Camiseta de fútbol" value={sporty} onValueChange={chooseSporty} />
        </FormGroup>

        {shownError ? (
          <Text style={styles.error} accessibilityRole="alert">
            {shownError}
          </Text>
        ) : null}
        <Pressable
          onPress={submit}
          disabled={!canSave}
          accessibilityRole="button"
          style={[styles.save, !canSave && styles.saveDisabled]}
        >
          <Text style={styles.saveLabel}>{submitting ? busyLabel : submitLabel}</Text>
        </Pressable>
        {saveHint ? <Text style={styles.saveHint}>{saveHint}</Text> : null}

        {children}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 40 },
  topBarFrame: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: 20 },
  topBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: 44 },
  sideSlot: { minWidth: 80, minHeight: 44, justifyContent: 'center' },
  sideSlotEnd: { alignItems: 'flex-end' },
  cancel: { fontSize: 17, color: colors.link },
  topTitle: { flexShrink: 1, fontSize: 17, fontWeight: '600', color: colors.text },
  topSave: { fontSize: 17, fontWeight: '600', color: colors.link },
  topSaveDisabled: { opacity: 0.4 },
  photoBox: {
    aspectRatio: 1,
    width: '100%',
    maxWidth: 320,
    alignSelf: 'center',
    marginTop: 12,
    borderRadius: 20,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  photo: { width: '100%', height: '100%' },
  photoHint: { fontSize: 16, fontWeight: '600', color: colors.text, marginTop: 10 },
  photoSubHint: { fontSize: 13, color: colors.textMuted, marginTop: 2, paddingHorizontal: 16, textAlign: 'center' },
  photoActions: { flexDirection: 'row', gap: 10, marginTop: 12, marginBottom: 20 },
  removal: { marginTop: 12, gap: 10, alignItems: 'stretch' },
  choiceButtons: { flexDirection: 'row', gap: 10 },
  removalNotice: { fontSize: 13, color: colors.textMuted, marginTop: 10, paddingHorizontal: 4, textAlign: 'center' },
  removeBackground: {
    height: 44,
    marginTop: 12,
    borderRadius: 12,
    backgroundColor: colors.primaryFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  photoButton: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.primaryFill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  photoButtonPressed: { opacity: 0.6 }, // respuesta inmediata al toque, antes de que aparezca el selector
  photoButtonLabel: { fontSize: 16, fontWeight: '600', color: colors.link },
  groupLabel: { fontSize: 13, color: colors.textMuted, textTransform: 'uppercase', marginBottom: 6, paddingHorizontal: 16 },
  section: { marginBottom: 20 },
  seasonHint: { fontSize: 13, color: colors.textMuted, marginTop: 6, paddingHorizontal: 4 },
  colorCard: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, marginBottom: 20 },
  colorName: { fontSize: 14, color: colors.textMuted, marginTop: 10, paddingHorizontal: 4 },
  analyzing: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14, paddingHorizontal: 4 },
  analyzingText: { fontSize: 14, color: colors.textMuted },
  analysisProblem: { marginBottom: 14, gap: 4 },
  analysisProblemText: { fontSize: 14, color: colors.textMuted, paddingHorizontal: 4, textAlign: 'center' },
  detectHint: { fontSize: 13, color: colors.textMuted, marginTop: 6, paddingHorizontal: 4 },
  suggestion: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingHorizontal: 4 },
  suggestionDot: { width: 16, height: 16, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.swatchBorder },
  suggestionText: { flex: 1, fontSize: 14, color: colors.text },
  suggestionButton: { minHeight: 44, paddingHorizontal: 8, justifyContent: 'center' },
  suggestionAction: { fontSize: 15, fontWeight: '600', color: colors.link },
  error: { fontSize: 14, color: colors.danger, marginBottom: 8 },
  save: { height: 50, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  saveDisabled: { opacity: 0.4 },
  saveLabel: { fontSize: 17, fontWeight: '600', color: colors.onPrimary },
  saveHint: { fontSize: 13, color: colors.textMuted, textAlign: 'center', marginTop: 10 },
}));