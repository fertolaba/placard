import type { GarmentCategory } from '../../../domain/entities/Garment';
import type { Sex } from '../../../domain/entities/Sex';
import { cutsFor } from '../../../domain/services/garmentCatalog';
import { CATEGORY_LABELS, categoryOptionsFor } from '../../categoryUi';
import { changeCategory, type GarmentDraft } from '../../garmentForm/garmentDraft';
import { CutPicker } from '../CutPicker';
import { FormGroup, SwitchRow } from '../FormGroup';
import { SegmentedControl } from '../SegmentedControl';
import { CalzadoTypeTiles } from './CalzadoTypeTiles';
import type { SheetContentProps } from './GarmentSheet';
import { SheetSection } from './SheetSection';

/** Las opciones del perfil; la categoría o el corte de una prenda ya guardada se ofrecen aunque hoy no correspondan. */
function optionsFor(draft: GarmentDraft, saved: GarmentDraft, sex: Sex | null) {
  const categories = categoryOptionsFor(sex);
  if (saved.category && !categories.some((option) => option.value === saved.category)) {
    categories.push({ value: saved.category, label: CATEGORY_LABELS[saved.category] });
  }
  const cuts = draft.category ? [...cutsFor(draft.category, sex)] : [];
  if (saved.corte && saved.category === draft.category && !cuts.includes(saved.corte)) cuts.push(saved.corte);
  return { categories, cuts };
}

export function TypeSheetContent({ draft, saved, sex, onChange }: SheetContentProps) {
  const { categories, cuts } = optionsFor(draft, saved, sex);
  return (
    <>
      <SegmentedControl<GarmentCategory>
        options={categories}
        value={draft.category}
        onChange={(category) => onChange(changeCategory(draft, category))}
      />
      {draft.category === 'calzado' ? (
        <SheetSection title="Tipo de calzado" help="Un mocasín o un zapato de vestir va como Baja.">
          <CalzadoTypeTiles value={draft.calzadoTipo} onChange={(calzadoTipo) => onChange({ ...draft, calzadoTipo })} />
        </SheetSection>
      ) : null}
      {cuts.length > 0 ? (
        <SheetSection title="Corte">
          <CutPicker options={cuts} value={draft.corte} onChange={(corte) => onChange({ ...draft, corte })} />
        </SheetSection>
      ) : null}
      {draft.category === 'arriba' ? (
        <FormGroup>
          <SwitchRow
            label="Camiseta de fútbol"
            subtitle="Con mangas, de un club o selección. Se usa en Blokecore."
            value={draft.sporty}
            onValueChange={(sporty) => onChange({ ...draft, sporty })}
          />
        </FormGroup>
      ) : null}
    </>
  );
}
