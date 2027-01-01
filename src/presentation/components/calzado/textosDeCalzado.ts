import type { EstadoDeCalzado, PasoDeCalzado, Revisada, Terminada } from '../../state/acomodarCalzado';

/** Qué hace el botón. `cortando` = ya se tocó: falta que termine la foto en curso. */
export type Accion = 'revisar' | 'cortar' | 'cortando' | 'dar-vuelta' | 'volver';

export interface TextosDeCalzado {
  titulo: string;
  detalle: string;
  boton: { texto: string; accion: Accion } | null; // null = solo queda esperar
}

const TITULO = 'Acomodar mi calzado';
const QUE_HACE = 'Miramos tus fotos y te mostramos cuáles dar vuelta, para que todas miren para el mismo lado.';
const MIENTRAS = 'Dejá la app abierta y la pantalla prendida. Mientras tanto la podés usar.';
const SIN_CAMBIAR = 'Listo, no cambiamos ninguna foto';
const SIN_CONEXION = 'Revisá tu conexión a internet y probá de nuevo.';

const REINTENTAR = { texto: 'Reintentar', accion: 'revisar' } as const;

const sinRevisar = (cuantas: number) => (cuantas === 1 ? 'Te queda 1 sin revisar.' : `Te quedan ${cuantas} sin revisar.`);
const juntar = (...frases: (string | false)[]) => frases.filter(Boolean).join(' ');

function sinNadaParaDarVuelta({ motivo, faltan }: Revisada): TextosDeCalzado {
  const quedan = faltan > 0 && sinRevisar(faltan);
  switch (motivo) {
    case 'saturada':
      return { titulo: 'La IA está saturada', detalle: juntar(quedan, 'Probá de nuevo en un rato.'), boton: REINTENTAR };
    case 'falla':
      return { titulo: 'No pudimos seguir', detalle: juntar(quedan, SIN_CONEXION), boton: REINTENTAR };
    case 'cortado':
      return {
        titulo: 'Lo dejamos acá',
        detalle: juntar('Hasta ahora no hay ninguna para dar vuelta.', quedan),
        boton: { texto: 'Seguir revisando', accion: 'revisar' },
      };
    case 'listo':
      return quedan
        ? { titulo: 'Quedaron fotos sin mirar', detalle: juntar(quedan, 'Probá de nuevo.'), boton: REINTENTAR }
        : {
            titulo: 'No hay ninguna para dar vuelta',
            // No se sabe cuántas son de frente o de arriba: no se puede decir que todas miran para el mismo lado.
            detalle: 'Las fotos de frente o de arriba quedan como están. Si alguna no te convence, espejala desde su ficha.',
            boton: { texto: 'Volver', accion: 'volver' },
          };
  }
}

function alTerminar({ dadas, fallaron, faltan }: Terminada): TextosDeCalzado {
  if (fallaron.length > 0) {
    const quedaron = fallaron.length === 1 ? '1 quedó como estaba.' : `${fallaron.length} quedaron como estaban.`;
    return {
      titulo: dadas > 0 ? `Dimos vuelta ${dadas}` : 'No pudimos dar vuelta ninguna',
      detalle: juntar(quedaron, SIN_CONEXION),
      boton: { texto: 'Reintentar', accion: 'dar-vuelta' },
    };
  }
  const comoQuedo =
    dadas === 0
      ? 'No te lo volvemos a ofrecer. Si cambiás de idea, podés espejar la foto desde la ficha.'
      : `Ya ${dadas === 1 ? 'mira' : 'miran'} para la derecha en toda la app.`;
  return {
    titulo: dadas === 0 ? SIN_CAMBIAR : `Listo, dimos vuelta ${dadas}`,
    detalle: juntar(comoQuedo, faltan > 0 && sinRevisar(faltan)),
    boton: faltan > 0 ? { texto: 'Seguir revisando', accion: 'revisar' } : { texto: 'Volver', accion: 'volver' },
  };
}

/** Lo que dice la pantalla en cada paso. */
export function textosDeCalzado(paso: PasoDeCalzado): TextosDeCalzado {
  switch (paso.tipo) {
    case 'nada':
      return { titulo: TITULO, detalle: QUE_HACE, boton: { texto: 'Empezar', accion: 'revisar' } };
    case 'revisando':
      return paso.cortando
        ? { titulo: 'Revisando tu calzado', detalle: 'Termina la foto que está mirando y para.', boton: { texto: 'Cortando…', accion: 'cortando' } }
        : { titulo: 'Revisando tu calzado', detalle: MIENTRAS, boton: { texto: 'Cortar', accion: 'cortar' } };
    case 'revisada': {
      if (paso.prendas.length === 0) return sinNadaParaDarVuelta(paso);
      const marcadas = paso.prendas.filter(({ id }) => !paso.desmarcadas.has(id)).length;
      const unaSola = paso.prendas.length === 1;
      const dejarlas = unaSola ? 'Dejarla como está' : 'Dejarlas como están';
      return {
        titulo: `Hay ${paso.prendas.length} para dar vuelta`,
        detalle: unaSola
          ? 'Si preferís dejarla como está, desmarcala: no te la volvemos a ofrecer.'
          : 'Desmarcá las que prefieras dejar como están: no te las volvemos a ofrecer.',
        boton: { texto: marcadas > 0 ? `Dar vuelta ${marcadas}` : dejarlas, accion: 'dar-vuelta' },
      };
    }
    case 'dando-vuelta':
      // Sin ninguna marcada solo se anota y dura un instante: ya dice cómo termina.
      return { titulo: paso.total > 0 ? 'Dando vuelta tus fotos' : SIN_CAMBIAR, detalle: paso.total > 0 ? MIENTRAS : '', boton: null };
    case 'terminada':
      return alTerminar(paso);
  }
}

/** Por cuál va. null = no está en marcha, o todavía no se sabe cuántas son. */
export const avanceDelPaso = (paso: PasoDeCalzado): { van: number; total: number } | null =>
  (paso.tipo === 'revisando' || paso.tipo === 'dando-vuelta') && paso.total > 0 ? { van: paso.van, total: paso.total } : null;

/** En la propuesta, si no se llegaron a mirar todas. null = se miraron todas. */
export function avisoDeQueFaltan({ motivo, faltan }: Revisada): string | null {
  if (faltan === 0) return null;
  return juntar(motivo === 'saturada' && 'La IA está saturada.', motivo === 'falla' && 'No pudimos seguir.', sinRevisar(faltan));
}

/** La marca va también en palabras: así se escucha entera, "Zapatillas verdes, se da vuelta, marcada". */
export const calzadoEnVoz = (nombre: string, marcada: boolean): string =>
  marcada ? `${nombre}, se da vuelta, marcada` : `${nombre}, queda como está, desmarcada`;

export interface TextosDeLaTarjeta {
  titulo: string;
  detalle: string;
  /** Además de abrir la pantalla, `accion` es lo que hay que hacer. null = no queda nada por hacer. */
  boton: { texto: string; accion: 'revisar' | 'dar-vuelta' | null } | null;
}

/** Lo que dice la tarjeta de Perfil. null = no hay nada para acomodar, o no se sabe: no se muestra. */
export function textosDeLaTarjeta({ pendientes, paso }: EstadoDeCalzado): TextosDeLaTarjeta | null {
  const { titulo, detalle, boton } = textosDeCalzado(paso);
  switch (paso.tipo) {
    case 'nada':
      return pendientes ? { titulo: `${titulo} (${pendientes})`, detalle, boton: { texto: 'Empezar', accion: 'revisar' } } : null;
    case 'revisando':
    case 'dando-vuelta':
      return { titulo, detalle, boton: { texto: 'Ver cómo va', accion: null } };
    case 'revisada':
      if (paso.prendas.length > 0) {
        return { titulo, detalle: 'Todavía no cambiamos ninguna foto: falta que confirmes.', boton: { texto: 'Ver cuáles', accion: null } };
      }
  }
  // Con el resultado a la vista, el mismo botón que en la pantalla. "Volver" acá no va: ya se está en Perfil.
  if (boton?.accion === 'revisar' || boton?.accion === 'dar-vuelta') return { titulo, detalle, boton: { texto: boton.texto, accion: boton.accion } };
  return { titulo, detalle, boton: null };
}
