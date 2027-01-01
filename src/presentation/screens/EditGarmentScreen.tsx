import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { FichaDePrenda } from '../components/ficha/FichaDePrenda';
import { StateMessage } from '../components/StateMessage';
import { useGarment } from '../hooks/useGarment';
import { makeStyles } from '../theme/makeStyles';
import { useTheme } from '../theme/ThemeProvider';

/** La ficha de una prenda, al tocarla en Pilchapp. */
export function EditGarmentScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { garment, status, reload } = useGarment(id);
  const volver = () => (router.canGoBack() ? router.back() : router.replace('/'));

  if (garment && status === 'ready') return <FichaDePrenda key={garment.id} prenda={garment} onVolver={volver} />;
  return (
    <View style={styles.screen}>
      <BarraDeAtras onAtras={volver} />
      {status === 'loading' ? <ActivityIndicator style={styles.loader} color={colors.link} accessibilityLabel="Cargando la prenda" /> : null}
      {status === 'notFound' ? (
        <StateMessage title="Esta prenda ya no existe" detail="Puede que ya la hayas borrado." actionLabel="Volver" onAction={volver} />
      ) : null}
      {status === 'error' ? (
        <StateMessage
          title="No pudimos cargar la prenda"
          detail="Revisá tu conexión a internet y probá de nuevo."
          actionLabel="Reintentar"
          onAction={reload}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
  loader: { marginTop: 40 },
}));
