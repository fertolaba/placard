import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { env } from '../../../core/config/env';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { useOutfitsTheme } from '../../outfits/outfitsTheme';
import { useCompletarDatos } from '../../state/completarDatos';
import { avanceDe, textosDeCompletar } from './textosDeCompletar';

const AVANCE_TRANSITION = { transitionProperty: ['width', 'backgroundColor'], transitionDuration: 350 };

/** Completa con la IA el tipo, la tela y qué colores son solo un detalle en las prendas que ya estaban cargadas. Sin IA configurada, o sin nada que completar, no está. */
export function CompletarDatosCard() {
  return env.geminiApiKey === '' ? null : <Tarjeta />;
}

function Tarjeta() {
  const { tokens, transition, reducedMotion } = useOutfitsTheme();
  const { estado, empezar, cortar } = useCompletarDatos();
  const { enCurso, resultado } = estado;
  const textos = textosDeCompletar(estado);

  // El avance no se anuncia: VoiceOver lo lee al pararse en la barra. Se dice cuando se corta y cómo terminó.
  useAnnouncement(textos && (resultado || enCurso?.cortando) ? `${textos.titulo}. ${textos.detalle}` : null);

  if (!textos) return null;
  const cortando = enCurso?.cortando ?? false;
  return (
    <Animated.View style={[styles.card, { backgroundColor: tokens.card, borderColor: tokens.cardBorder }, transition]}>
      <Animated.Text style={[styles.titulo, { color: tokens.text }, transition]} accessibilityRole="header" accessibilityLiveRegion="polite">
        {textos.titulo}
      </Animated.Text>
      {enCurso ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel="Avance"
          accessibilityValue={{ min: 0, max: enCurso.total, now: enCurso.van, text: avanceDe(enCurso) }}
          style={styles.avance}
        >
          <Animated.View style={[styles.pista, { backgroundColor: tokens.soft }, transition]}>
            <Animated.View
              style={[
                styles.barra,
                { width: `${enCurso.total > 0 ? (enCurso.van / enCurso.total) * 100 : 0}%`, backgroundColor: tokens.accent },
                reducedMotion ? null : AVANCE_TRANSITION,
              ]}
            />
          </Animated.View>
          <Animated.Text style={[styles.cuenta, { color: tokens.text }, transition]}>{avanceDe(enCurso)}</Animated.Text>
        </View>
      ) : null}
      <Animated.Text style={[styles.detalle, { color: tokens.sub }, transition]}>{textos.detalle}</Animated.Text>
      {textos.accion ? (
        // El mismo botón empieza y corta: VoiceOver no pierde el lugar al tocarlo.
        <Pressable
          onPress={enCurso ? cortar : empezar}
          disabled={cortando}
          accessibilityRole="button"
          accessibilityState={{ disabled: cortando, busy: cortando }}
          style={({ pressed }) => [
            styles.boton,
            enCurso ? { borderColor: tokens.line } : { borderColor: tokens.primary, backgroundColor: tokens.primary },
            pressed && styles.pressed,
          ]}
        >
          <Text style={[styles.accion, { color: enCurso ? tokens.text : tokens.onPrimary }]}>{textos.accion}</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: 10, borderRadius: 24, padding: 16, borderWidth: 1 },
  titulo: { fontSize: 17, fontWeight: '600' },
  avance: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  pista: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  barra: { height: '100%', borderRadius: 4 },
  cuenta: { fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  detalle: { fontSize: 14, lineHeight: 19, marginTop: 6 },
  boton: { minHeight: 44, marginTop: 14, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  accion: { fontSize: 15, fontWeight: '600' },
  pressed: { opacity: 0.7 },
});
