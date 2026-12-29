import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { makeStyles } from '../theme/makeStyles';
import { ReferenteAvatar } from './ReferenteAvatar';

interface Props {
  referenteId: string;
  nombre: string;
  iniciales: string;
  color: string;
  foto?: string | null;
  children?: ReactNode;
}

/** Arriba de la ficha: foto y nombre. Lo comparten la ficha y sus placeholders, así nada se mueve cuando llega. */
export function ReferenteHero({ referenteId, nombre, iniciales, color, foto, children }: Props) {
  const styles = useStyles();
  return (
    <View style={styles.hero}>
      <ReferenteAvatar referenteId={referenteId} iniciales={iniciales} color={color} foto={foto} size={96} />
      <Text style={styles.name} accessibilityRole="header">
        {nombre}
      </Text>
      {children}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  hero: { alignItems: 'center', gap: 10, paddingTop: 4 },
  name: { fontSize: 28, fontWeight: '700', color: colors.text, textAlign: 'center' },
}));
