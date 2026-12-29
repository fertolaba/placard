import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { ON_PHOTO, PHOTO_SCRIM } from '../../../core/theme/palettes';

/** Una línea chica arriba de una foto, con su fondo para que se lea sobre cualquier color. */
export function EtiquetaSobreFoto({ children }: { children: ReactNode }) {
  return <View style={styles.etiqueta}>{children}</View>;
}

const styles = StyleSheet.create({
  etiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
    backgroundColor: PHOTO_SCRIM,
  },
});

/** El texto de adentro. */
export const textoSobreFoto = { fontSize: 11, fontWeight: '500', color: ON_PHOTO } as const;
/** Con letra grande crece, pero no tanto como para tapar la foto. */
export const MAX_ESCALA_SOBRE_FOTO = 1.5;
