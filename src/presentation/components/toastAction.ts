export interface ToastAction {
  label: string; // "Deshacer"
  accessibilityLabel: string; // qué hace, para VoiceOver: "Deshacer: volver a mostrar la idea descartada"
  onPress: () => void;
}

/** Lo que lee VoiceOver cuando aparece un aviso. */
export const toastEnVoz = (message: string, action?: ToastAction): string => (action ? `${message}. Podés tocar ${action.label}.` : message);
