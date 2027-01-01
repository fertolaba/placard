import { Text, useWindowDimensions, View } from 'react-native';
import type { LecturaDeCombinacion } from '../../../domain/services/armarOutfit';
import { NO_COMBINAN, textoDeMatch } from '../../combinar/match';
import { conCuantosAccesorios } from '../../outfits/accesoriosEnFrase';
import { makeStyles } from '../../theme/makeStyles';

interface Props {
  lectura: LecturaDeCombinacion;
  match: number | null; // null = las prendas chocan
  accesorios?: number; // cuántos lleva: no cambian el porcentaje
}

/** Debajo del lienzo: el título del look y qué lo explica, con el porcentaje grande a la derecha. */
export function TextoDelLook({ lectura, match, accesorios = 0 }: Props) {
  const styles = useStyles();
  const { fontScale } = useWindowDimensions();
  return (
    <>
      <View style={styles.fila}>
        <View style={styles.izquierda}>
          {/* En un renglón, para que no haga falta deslizar; con letra grande, mejor dos que achicarla. */}
          <Text style={styles.titulo} numberOfLines={fontScale > 1.2 ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.7}>
            {lectura.titulo}
          </Text>
          {accesorios > 0 ? <Text style={styles.detalle}>{conCuantosAccesorios(accesorios)}</Text> : null}
          <Text style={styles.detalle}>{lectura.detalle}</Text>
        </View>
        {match === null ? (
          <Text style={styles.noCombinan} maxFontSizeMultiplier={1.4}>
            {NO_COMBINAN}
          </Text>
        ) : (
          <View accessible accessibilityLabel={textoDeMatch(match)} style={styles.match}>
            <Text style={styles.porcentaje} maxFontSizeMultiplier={1.4}>
              {match}%
            </Text>
            <Text style={styles.palabra} maxFontSizeMultiplier={1.4}>
              match
            </Text>
          </View>
        )}
      </View>
      {lectura.aviso ? <Text style={styles.aviso}>{lectura.aviso}</Text> : null}
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  fila: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  izquierda: { flex: 1 },
  titulo: { fontSize: 22, lineHeight: 28, fontWeight: '700', color: colors.text },
  detalle: { fontSize: 15, lineHeight: 20, color: colors.textMuted, marginTop: 2 },
  aviso: { fontSize: 15, lineHeight: 20, fontWeight: '600', color: colors.link, marginTop: 2 },
  match: { alignItems: 'flex-end' },
  porcentaje: { fontSize: 28, lineHeight: 32, fontWeight: '700', color: colors.text },
  palabra: { fontSize: 13, lineHeight: 16, color: colors.textMuted },
  noCombinan: { fontSize: 15, lineHeight: 28, fontWeight: '700', color: colors.text },
}));
