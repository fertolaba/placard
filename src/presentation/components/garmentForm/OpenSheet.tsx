import type { GarmentFormController } from '../../garmentForm/useGarmentForm';
import { GarmentSheet } from './GarmentSheet';

/** La hoja de la fila que se tocó, si hay una abierta. */
export function OpenSheet({ form }: { form: GarmentFormController }) {
  const { state, dispatch } = form;
  const { sheet, baseline } = state;
  if (!sheet) return null;
  return (
    <GarmentSheet
      key={sheet.id}
      id={sheet.id}
      draft={sheet.draft}
      saved={baseline}
      sex={form.sex}
      suggestion={form.suggestion}
      detected={form.detected}
      conDetalle={form.conDetalle}
      onChange={(draft) => dispatch({ type: 'editSheet', draft })}
      onDone={() => dispatch({ type: 'commitSheet' })}
      onClosed={() => dispatch({ type: 'closeSheet' })}
    />
  );
}
