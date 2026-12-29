import { Pressable, Text, View } from 'react-native';
import type { Referente } from '../../domain/entities/Referente';
import { creditoDeFoto } from '../referentes/fotoReferente';
import { makeStyles } from '../theme/makeStyles';
import { abrirEnlace } from '../utils/abrirEnlace';

/** Al pie de la ficha, chico: que la armó la IA y de quién es la foto. En los cargados a mano no muestra nada. */
export function FichaCreditos({ referente }: { referente: Referente }) {
  const styles = useStyles();
  const credito = referente.foto ? creditoDeFoto(referente.foto) : null;
  if (!referente.generadaConIA && !credito) return null;
  return (
    <View style={styles.container}>
      {referente.generadaConIA ? <Text style={styles.text}>Ficha generada con IA</Text> : null}
      {credito ? (
        <View style={styles.photo}>
          <Text style={styles.text}>Foto: </Text>
          <Enlace texto={credito.autor} url={credito.autorUrl} hint="Abre la página de la foto" shrink />
          <Text style={styles.text}> · </Text>
          <Enlace texto={credito.licencia} url={credito.licenciaUrl} hint="Abre la licencia de la foto" />
        </View>
      ) : null}
    </View>
  );
}

/** Texto chico con zona táctil de 44 pt; sin dirección, queda como texto. */
function Enlace({ texto, url, hint, shrink = false }: { texto: string; url: string | null; hint: string; shrink?: boolean }) {
  const styles = useStyles();
  if (url === null) return <Text style={[styles.text, shrink && styles.shrink]}>{texto}</Text>;
  return (
    <Pressable
      onPress={() => abrirEnlace(url)}
      accessibilityRole="link"
      accessibilityHint={hint}
      style={({ pressed }) => [styles.link, shrink && styles.shrink, pressed && styles.pressed]}
    >
      <Text style={[styles.text, styles.linkLabel]} numberOfLines={2}>
        {texto}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { marginTop: 12 },
  photo: { flexDirection: 'row', alignItems: 'center', minHeight: 44 },
  text: { fontSize: 12, color: colors.textMuted },
  link: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  linkLabel: { color: colors.link, textDecorationLine: 'underline' },
  shrink: { flexShrink: 1 },
  pressed: { opacity: 0.7 },
}));
