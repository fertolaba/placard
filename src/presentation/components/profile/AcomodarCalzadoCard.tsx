import { useIsFocused, useNavigation, useRouter } from 'expo-router';
import { env } from '../../../core/config/env';
import { useAnnouncement } from '../../hooks/useAnnouncement';
import { useAcomodarCalzado, useCalzadoAlDia } from '../../state/acomodarCalzado';
import { avanceDelPaso, textosDeLaTarjeta, type TextosDeLaTarjeta } from '../calzado/textosDeCalzado';
import { TarjetaDeTarea } from './TarjetaDeTarea';

/** Entrada a "Acomodar mi calzado", con cuántos faltan o cómo va lo que ya se empezó. Sin IA configurada, o sin nada que acomodar, no está. */
export function AcomodarCalzadoCard() {
  return env.geminiApiKey === '' ? null : <Tarjeta />;
}

function Tarjeta() {
  const router = useRouter();
  const navigation = useNavigation();
  const enfocada = useIsFocused();
  useCalzadoAlDia();
  const { estado, revisar, darVuelta } = useAcomodarCalzado();
  const { paso } = estado;
  const textos = textosDeLaTarjeta(estado);

  // Con la pantalla abierta encima, lo dice ella.
  const termino = paso.tipo === 'revisada' || paso.tipo === 'terminada';
  useAnnouncement(enfocada && termino && textos ? `${textos.titulo}. ${textos.detalle}` : null);

  if (!textos) return null;
  const abrir = ({ accion }: NonNullable<TextosDeLaTarjeta['boton']>) => {
    if (!navigation.isFocused()) return; // el segundo de dos toques seguidos: la pantalla ya se está abriendo
    if (accion === 'revisar') revisar();
    if (accion === 'dar-vuelta') darVuelta();
    router.push('/acomodar-calzado');
  };
  const { titulo, detalle, boton } = textos;
  const enMarcha = paso.tipo === 'revisando' || paso.tipo === 'dando-vuelta';
  return (
    <TarjetaDeTarea
      titulo={titulo}
      detalle={detalle}
      avance={avanceDelPaso(paso)}
      boton={boton && { texto: boton.texto, onPress: () => abrir(boton), secundario: enMarcha }}
    />
  );
}
