import { Text } from 'react-native';
import type { Sex } from '../../../domain/entities/Sex';
import type { DraftField, GarmentDraft } from '../../garmentForm/garmentDraft';
import type { SheetSuggestion } from '../../garmentForm/garmentFormState';
import type { SheetId } from '../../garmentForm/garmentSummary';
import { makeStyles } from '../../theme/makeStyles';
import { SeasonPicker } from '../SeasonPicker';
import { ColorsSheetContent } from './ColorsSheetContent';
import { EditSheet } from './EditSheet';
import { PhotoSuggestion } from './SheetSection';
import { StyleSheetContent } from './StyleSheetContent';
import { TypeSheetContent } from './TypeSheetContent';

const TEXTS: Record<SheetId, { title: string; subtitle: string }> = {
  colores: { title: 'Colores', subtitle: 'El principal es el que más se ve en la prenda.' },
  tipo: { title: 'Tipo', subtitle: 'Decide en qué estilos entra y con qué se combina.' },
  clima: { title: 'Clima', subtitle: 'Elegí todas las épocas en las que la usarías.' },
  estilo: { title: 'Estilo', subtitle: 'Evitamos mezclar lo clásico con lo deportivo.' },
};

export interface SheetContentProps {
  draft: GarmentDraft; // la copia de la hoja
  saved: GarmentDraft; // cómo estaba la prenda al abrir la ficha
  sex: Sex | null;
  suggestion: SheetSuggestion | null;
  detected: readonly DraftField[]; // lo que completó la IA y nadie cambió
  conDetalle: boolean; // la base guarda qué prenda es exactamente y la tela
  onChange: (draft: GarmentDraft) => void;
}

interface Props extends SheetContentProps {
  id: SheetId;
  onDone: () => void;
  onClosed: () => void;
}

/** La hoja de una fila del resumen. */
export function GarmentSheet({ id, onDone, onClosed, ...content }: Props) {
  const styles = useStyles();
  const { draft, suggestion, onChange } = content;
  // En Colores la sugerencia va al lado de la muestra del principal. En Estilo, lo detectado se marca en cada sección.
  const suggestionOnTop = id !== 'colores' && !(id === 'estilo' && suggestion?.applied);
  const noSeason = id === 'clima' && draft.seasons.length === 0;
  return (
    <EditSheet {...TEXTS[id]} {...(id === 'tipo' && draft.category === 'accesorio' ? { subtitle: 'Por ahora no entra en los outfits.' } : {})} doneDisabled={noSeason} onDone={onDone} onClosed={onClosed}>
      {suggestionOnTop ? <PhotoSuggestion suggestion={suggestion} onUse={() => suggestion && onChange(suggestion.draft)} /> : null}
      {id === 'colores' ? <ColorsSheetContent {...content} /> : null}
      {id === 'tipo' ? <TypeSheetContent {...content} /> : null}
      {id === 'estilo' ? <StyleSheetContent {...content} /> : null}
      {id === 'clima' ? <SeasonPicker value={draft.seasons} onChange={(seasons) => onChange({ ...draft, seasons })} /> : null}
      {noSeason ? (
        <Text style={styles.warning} accessibilityLiveRegion="polite">
          Elegí al menos una.
        </Text>
      ) : null}
    </EditSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  warning: { fontSize: 14, color: colors.danger },
}));
