import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../auth/AuthProvider';
import { useAppState } from '../hooks/useAppState';
import { olvidarAvisos, useAvisoDeTodaLaApp, useTapaAvisos } from '../state/avisosDeTodaLaApp';
import { Toast } from './Toast';

/** Deja libres "Atrás", los tres puntos y "Cancelar", y no pisa un aviso propio de Outfits. Abajo taparía sus botones o las pestañas. */
const DEBAJO_DE_LA_BARRA = 64;

/**
 * Donde se ven los avisos de toda la app. Va uno en la raíz y otro dentro de cada pantalla que se abre como modal, que en iPhone tapa todo
 * lo que se dibuja en la raíz. Lo muestra solo el que está más arriba.
 */
export function AvisosDeTodaLaApp({ enModal = false }: { enModal?: boolean }) {
  const insets = useSafeAreaInsets();
  const aviso = useAvisoDeTodaLaApp(!enModal);
  const margen = enModal && Platform.OS === 'ios' ? 0 : insets.top; // el modal del iPhone ya arranca debajo de la barra de estado
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {enModal ? null : <CuidaLosAvisos />}
      {aviso ? (
        <Toast key={aviso.id} message={aviso.texto} action={aviso.accion} placement="top" offset={margen + DEBAJO_DE_LA_BARRA} announced />
      ) : null}
    </View>
  );
}

/** Con la app atrás los avisos esperan, y los de una cuenta no se ven en otra. */
function CuidaLosAvisos() {
  const cuenta = useAuth().user?.id ?? null;
  useTapaAvisos(useAppState() === 'background');
  useEffect(() => olvidarAvisos, [cuenta]);
  return null;
}
