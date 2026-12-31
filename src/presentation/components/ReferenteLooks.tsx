import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Platform, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { esIdDeWikidata } from '../../domain/entities/Referente';
import type { VersionReferente } from '../../domain/entities/VersionReferente';
import { useAnnouncement } from '../hooks/useAnnouncement';
import { usePhotoPicker } from '../hooks/usePhotoPicker';
import { usePulso } from '../hooks/usePulso';
import { vistaDeLooks, type TarjetaDeLooks } from '../referentes/carruselLooks';
import { claveDeFoto, sourceDePropia, type TarjetaConFoto } from '../referentes/fotosDeLaFicha';
import {
  avisoDeBorrado,
  avisoDeReintento,
  avisoDeSubida,
  BUSCANDO_LOOKS,
  COMO_BORRAR_FOTO,
  LLEGARON_LOOKS,
  TODAVIA_NO_HAY_LOOKS,
} from '../referentes/mensajes';
import { busquedaEnPinterest } from '../referentes/pinterest';
import type { FotosPropias } from '../state/fotosPropias';
import type { LooksDeLaFicha } from '../state/looksReferente';
import { abrirAfuera } from '../utils/abrirEnlace';
import { confirmDestructive } from '../utils/confirm';
import { LookCard } from './looks/LookCard';
import { LookEnEspera } from './looks/LookEnEspera';
import { LooksCaidosCard } from './looks/LooksCaidosCard';
import { LookWebCard } from './looks/LookWebCard';
import { altoConSitio, LOOK_GAP, LOOK_WIDTH, SUMAR_SIZE } from './looks/medidas';
import { SumarFotoCard } from './looks/SumarFotoCard';
import { TituloDeLooks } from './looks/TituloDeLooks';
import { contentPositionOf, getReferenteImages } from './referenteImages';

const LOOK_INTERVAL = LOOK_WIDTH + LOOK_GAP;
const DEMORA_MS = 250; // lo que tarda en verse la espera: si las fotos llegan antes, no hay parpadeo
const ES_WEB = Platform.OS === 'web';
const OCULTO = { opacity: 0 };

interface Props {
  referenteId: string;
  nombre: string;
  sidePadding: number; // el carrusel llega hasta los bordes de la pantalla
  propias: FotosPropias;
  looks: LooksDeLaFicha; // los de la web, si es del buscador: los de todos o los de la versión de la cuenta
  version: VersionReferente | null;
  armando: boolean; // se está armando una versión
  onElegir: (() => void) | null; // null = no se ofrece elegir las fotos
  yaEsperaba: boolean; // venía de FichaPlaceholder, que ya mostraba la espera
  onAviso: (mensaje: string) => void;
}

/**
 * Los looks de un referente, cargado a mano o del buscador: primero las fotos propias, después las suyas y al final la
 * tarjeta para sumar más. Sin el SQL de las fotos propias no se ofrece sumar y, si tampoco hay looks, no se muestra.
 */
export function ReferenteLooks({ referenteId, nombre, sidePadding, propias, looks, version, armando, onElegir, yaEsperaba, onAviso }: Props) {
  const reducedMotion = useReducedMotion();
  const { fontScale } = useWindowDimensions();
  const { pickMany } = usePhotoPicker();
  const router = useRouter();
  const lista = useRef<FlatList<TarjetaDeLooks>>(null);

  const vista = vistaDeLooks({ propias: propias.estado, proyecto: getReferenteImages(referenteId), web: looks.estado });
  const tarjetas = vista.tipo === 'carrusel' ? vista.tarjetas : [];

  const [seVeLaEspera, setSeVeLaEspera] = useState(yaEsperaba);
  useEffect(() => {
    const timer = setTimeout(() => setSeVeLaEspera(true), DEMORA_MS);
    return () => clearTimeout(timer);
  }, []);
  // Al armar una versión, o al volver a la original, son otras fotos: se empieza por la primera.
  useEffect(() => lista.current?.scrollToOffset({ offset: 0, animated: false }), [version]);
  const [alReintentar, setAlReintentar] = useState<string | null>(null);
  useAnnouncement(alReintentar);
  const pulso = usePulso(seVeLaEspera && tarjetas.some(({ tipo }) => tipo === 'espera'));

  if (vista.tipo === 'nada') return null;

  const sumar = async () => {
    const { uris, error } = await pickMany();
    if (error) onAviso(error);
    if (uris.length === 0) return;
    const subida = propias.agregar(uris);
    // Van al principio y la tarjeta de sumar está al final: sin esto no se verían.
    lista.current?.scrollToOffset({ offset: 0, animated: !reducedMotion });
    const { fallaron, motivo } = await subida;
    onAviso(avisoDeSubida(uris.length, fallaron, motivo, ES_WEB ? COMO_BORRAR_FOTO.web : COMO_BORRAR_FOTO.telefono));
  };

  const borrar = async (clave: string) => {
    if (!(await confirmDestructive('¿Borrar esta foto?', 'No se puede deshacer.', 'Borrar'))) return;
    const motivo = await propias.quitar(clave);
    if (motivo) onAviso(avisoDeBorrado(motivo));
  };

  // navigate y no push: con dos toques seguidos se abre una sola vez.
  const abrir = (tarjeta: TarjetaConFoto) =>
    router.navigate({ pathname: '/look/[id]', params: { id: referenteId, foto: claveDeFoto(tarjeta), nombre } });

  const reintentar = async () => {
    const quedo = await looks.reintentar();
    if (!quedo) return;
    if (quedo.falla) onAviso(avisoDeReintento(quedo.falla.motivo, quedo.falla.proximoIntento));
    else setAlReintentar(quedo.lugares.length > 0 ? LLEGARON_LOOKS : TODAVIA_NO_HAY_LOOKS); // el cambio se ve solo
  };

  const buscarEnPinterest = async () => {
    if (!(await abrirAfuera(busquedaEnPinterest(nombre)))) onAviso('No pudimos abrir Pinterest. Probá de nuevo.');
  };

  const tarjetaDeSumar = (sola: boolean) => (
    <SumarFotoCard
      nombre={nombre}
      sola={sola}
      falla={propias.estado.fase === 'falla'}
      onSumar={() => void sumar()}
      onReintentar={propias.reintentar}
      onPinterest={() => void buscarEnPinterest()}
    />
  );

  const cuantasPropias = propias.estado.fotos.length;
  const etiquetaDe = (tarjeta: TarjetaConFoto) => {
    const lugar = tarjetas.indexOf(tarjeta) + 1;
    if (tarjeta.tipo === 'propia') return `Ver tu foto ${lugar} de ${cuantasPropias}`;
    const look = `Ver el look ${lugar - cuantasPropias} de ${nombre}`;
    return tarjeta.tipo === 'web' ? `${look}. Foto de ${tarjeta.look.sitio}` : look;
  };
  const sePuedeBorrar = (tarjeta: TarjetaConFoto) => tarjeta.tipo === 'propia' && tarjeta.foto.foto !== null;

  const renderTarjeta = ({ item }: { item: TarjetaDeLooks }) => {
    switch (item.tipo) {
      case 'sumar':
        return tarjetaDeSumar(false);
      case 'caidas':
        return <LooksCaidosCard revisarInternet={item.revisarInternet} onReintentar={() => void reintentar()} />;
      case 'espera': {
        const primera = item === tarjetas.find(({ tipo }) => tipo === 'espera');
        return (
          <View
            accessible={primera} // VoiceOver lo dice una sola vez
            accessibilityLabel={BUSCANDO_LOOKS}
            style={!seVeLaEspera && OCULTO}
          >
            <LookEnEspera pulso={pulso} conTexto={primera} />
          </View>
        );
      }
      case 'web':
        return (
          <LookWebCard
            look={item.look}
            version={item.version}
            etiqueta={etiquetaDe(item)}
            onPress={() => abrir(item)}
            onCaida={(version) => looks.caido(item.look.url, version)}
          />
        );
      case 'propia':
      case 'proyecto':
        return (
          <LookCard
            source={item.tipo === 'propia' ? sourceDePropia(item.foto) : item.miniatura.source}
            encuadre={item.tipo === 'propia' ? 'top' : contentPositionOf(item.miniatura)}
            etiqueta={etiquetaDe(item)}
            subiendo={item.tipo === 'propia' && item.foto.foto === null}
            onPress={() => abrir(item)}
            onBorrar={sePuedeBorrar(item) ? () => void borrar(item.clave) : undefined}
          />
        );
    }
  };

  return (
    <>
      <TituloDeLooks
        esTuVersion={version !== null}
        armando={armando}
        onElegir={onElegir}
        oculto={vista.tipo === 'carrusel' && !vista.seSabeQueVa && !seVeLaEspera}
      />
      {vista.tipo === 'vacia' ? (
        tarjetaDeSumar(true)
      ) : (
        <FlatList
          ref={lista}
          horizontal
          data={tarjetas}
          keyExtractor={({ clave }) => clave}
          renderItem={renderTarjeta}
          ItemSeparatorComponent={LookGap}
          getItemLayout={(_, index) => ({
            length: tarjetas[index]?.tipo === 'sumar' ? SUMAR_SIZE : LOOK_WIDTH, // va última: las demás no se corren
            offset: sidePadding + LOOK_INTERVAL * index,
            index,
          })}
          initialNumToRender={2}
          maxToRenderPerBatch={2}
          windowSize={3}
          showsHorizontalScrollIndicator={false}
          snapToInterval={LOOK_INTERVAL}
          snapToAlignment="start"
          decelerationRate="fast"
          style={{ marginHorizontal: -sidePadding }}
          contentContainerStyle={{
            alignItems: 'flex-start',
            minHeight: esIdDeWikidata(referenteId) ? altoConSitio(fontScale) : undefined,
            paddingHorizontal: sidePadding,
          }}
        />
      )}
    </>
  );
}

function LookGap() {
  return <View style={{ width: LOOK_GAP }} />;
}
