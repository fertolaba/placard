import { useCallback } from 'react';
import { FlatList, Text, useWindowDimensions, View } from 'react-native';
import type { Garment } from '../../../domain/entities/Garment';
import type { Revisada } from '../../state/acomodarCalzado';
import { makeStyles } from '../../theme/makeStyles';
import { FormFooter } from '../garmentForm/FormFooter';
import { TextAction } from '../garmentForm/TextAction';
import { CalzadoParaElegir } from './CalzadoParaElegir';
import { avisoDeQueFaltan } from './textosDeCalzado';

const MAX_CONTENT_WIDTH = 480;
const LADO = 16;

const claveDe = ({ id }: Garment) => id;
const SEPARACION = { height: 12 };
const Separacion = () => <View style={SEPARACION} />;

interface Props {
  revisada: Revisada;
  titulo: string;
  detalle: string;
  boton: string;
  onTocar: (id: string) => void;
  onSeguir: () => void; // revisa las que faltaron; las marcas quedan
  onConfirmar: () => void;
}

/** Las que habría que dar vuelta, para elegir cuáles sí. */
export function PropuestaDeCalzado({ revisada, titulo, detalle, boton, onTocar, onSeguir, onConfirmar }: Props) {
  const styles = useStyles();
  const { prendas, desmarcadas } = revisada;
  const ancho = Math.min(useWindowDimensions().width, MAX_CONTENT_WIDTH) - LADO * 2;
  const aviso = avisoDeQueFaltan(revisada);
  const renderCalzado = useCallback(
    ({ item }: { item: Garment }) => <CalzadoParaElegir garment={item} marcada={!desmarcadas.has(item.id)} ancho={ancho} onTocar={onTocar} />,
    [desmarcadas, ancho, onTocar],
  );
  return (
    <>
      <FlatList
        data={prendas}
        keyExtractor={claveDe}
        renderItem={renderCalzado}
        ItemSeparatorComponent={Separacion}
        // Cada una son dos fotos: se dibujan pocas de más.
        initialNumToRender={4}
        maxToRenderPerBatch={3}
        windowSize={5}
        ListHeaderComponent={
          <View style={styles.encabezado}>
            <Text style={styles.titulo} accessibilityRole="header" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.8}>
              {titulo}
            </Text>
            <Text style={styles.detalle}>{detalle}</Text>
            {aviso ? (
              <View style={styles.aviso}>
                <Text style={styles.avisoTexto}>{aviso}</Text>
                <TextAction label="Seguir revisando" onPress={onSeguir} />
              </View>
            ) : null}
          </View>
        }
        style={styles.lista}
        contentContainerStyle={styles.contenido}
      />
      <FormFooter error={null} label={boton} disabled={false} onPress={onConfirmar} />
    </>
  );
}

const useStyles = makeStyles((colors) => ({
  lista: { flex: 1 },
  contenido: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center', paddingHorizontal: LADO, paddingBottom: 16 },
  encabezado: { paddingTop: 4, paddingBottom: 16 },
  titulo: { fontSize: 28, fontWeight: '700', color: colors.text },
  detalle: { fontSize: 15, lineHeight: 21, color: colors.textMuted, marginTop: 4 },
  aviso: { marginTop: 14, paddingHorizontal: 14, paddingTop: 12, borderRadius: 16, backgroundColor: colors.soft },
  avisoTexto: { fontSize: 15, lineHeight: 20, color: colors.text },
}));
