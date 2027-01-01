import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { BarraDeAtras } from '../components/BarraDeAtras';
import { MensajeDeCalzado } from '../components/calzado/MensajeDeCalzado';
import { PropuestaDeCalzado } from '../components/calzado/PropuestaDeCalzado';
import { avanceDelPaso, avisoDeQueFaltan, textosDeCalzado, type Accion } from '../components/calzado/textosDeCalzado';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { useAcomodarCalzado } from '../state/acomodarCalzado';
import { makeStyles } from '../theme/makeStyles';

/** "Acomodar mi calzado": revisa las fotos, muestra cuáles habría que dar vuelta y las cambia cuando la persona confirma. */
export function AcomodarCalzadoScreen() {
  const styles = useStyles();
  const router = useRouter();
  const { estado, revisar, cortar, tocar, darVuelta } = useAcomodarCalzado();
  const { paso } = estado;
  const { titulo, detalle, boton } = textosDeCalzado(paso);
  const propuesta = paso.tipo === 'revisada' && paso.prendas.length > 0 ? paso : null;

  // El avance no se anuncia: VoiceOver lo lee al pararse en la barra. Se dice cuando empieza, cuando se corta y cómo terminó.
  const aviso = propuesta && avisoDeQueFaltan(propuesta);
  useAnnouncement([`${titulo}.`, detalle, aviso].filter(Boolean).join(' '));

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/perfil'));
  const hacer: Record<Accion, () => void> = { revisar, cortar, cortando: () => undefined, 'dar-vuelta': darVuelta, volver };

  return (
    <View style={styles.screen}>
      <BarraDeAtras onAtras={volver} />
      {propuesta && boton ? (
        <PropuestaDeCalzado
          revisada={propuesta}
          titulo={titulo}
          detalle={detalle}
          boton={boton.texto}
          onTocar={tocar}
          onSeguir={revisar}
          onConfirmar={darVuelta}
        />
      ) : (
        <MensajeDeCalzado
          icono={paso.tipo === 'dando-vuelta' ? 'swap-horizontal' : boton?.accion === 'volver' ? 'checkmark' : 'footsteps-outline'}
          titulo={titulo}
          detalle={detalle}
          avance={avanceDelPaso(paso)}
          boton={
            boton && {
              texto: boton.texto,
              onPress: hacer[boton.accion],
              secundario: paso.tipo === 'revisando',
              ocupado: boton.accion === 'cortando',
            }
          }
        />
      )}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.background },
}));
