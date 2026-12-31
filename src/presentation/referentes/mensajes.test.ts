import { ReferentesError, type MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { LIMITE_FOTOS_POR_DIA } from '../../server/referentes/contract';
import {
  AVISOS_DEBAJO,
  avisoDeArmar,
  avisoDeBorrado,
  avisoDeBuscarMas,
  avisoDeCambio,
  avisoDeOcultar,
  avisoDeReintento,
  avisoDeSubida,
  avisoDeVolver,
  COMO_BORRAR_FOTO,
  ETIQUETA_ACCION,
  mensajeDeCambio,
  MENSAJES_BUSQUEDA,
  MENSAJES_CANDIDATAS,
  MENSAJES_FICHA,
  MENSAJES_PRENDAS,
  motivoDe,
  SIN_RESULTADOS,
  YA_HAY_SEIS,
} from './mensajes';

const MOTIVOS = Object.keys(MENSAJES_FICHA) as MotivoReferentes[];

describe('mensajes del buscador de referentes', () => {
  it('sin la función publicada, los dos dicen "No disponible por ahora"', () => {
    expect(MENSAJES_BUSQUEDA['no-disponible'].titulo).toBe('No disponible por ahora');
    expect(MENSAJES_FICHA['no-disponible'].titulo).toBe('No disponible por ahora');
  });

  it('lo que se arregla probando de nuevo ofrece "Reintentar"', () => {
    for (const motivo of ['sin-conexion', 'error'] as const) {
      expect(MENSAJES_BUSQUEDA[motivo].accion).toBe('reintentar');
      expect(MENSAJES_FICHA[motivo].accion).toBe('reintentar');
    }
    expect(ETIQUETA_ACCION.reintentar).toBe('Reintentar');
  });

  it('si la IA no conoce su estilo, lo dice e invita a buscar a otra persona', () => {
    expect(MENSAJES_FICHA['sin-informacion'].titulo).toBe('No tenemos suficiente información sobre su estilo');
    expect(MENSAJES_FICHA['sin-informacion'].accion).toBe('buscar-otra');
  });

  it('el límite diario aclara que mañana hay más y que las que ya existen se pueden ver', () => {
    const { detalle, accion } = MENSAJES_FICHA['limite-diario'];
    expect(detalle).toContain('Mañana');
    expect(detalle).toContain('ya existen');
    expect(accion).not.toBe('reintentar'); // hoy no va a cambiar
  });

  it('sin resultados y sin ficha dicen qué pasó', () => {
    expect(SIN_RESULTADOS.titulo).toBe('No encontramos a ese artista');
    expect(SIN_RESULTADOS.detalle).toBe('Probá con su nombre artístico.');
    expect(SIN_RESULTADOS.accion).toBe('buscar-otra');
    expect(MENSAJES_FICHA['no-encontrado'].titulo).toBe('No encontramos este referente');
  });

  it('todos tienen título y detalle, y ninguno muestra palabras técnicas', () => {
    for (const mensajes of [MENSAJES_BUSQUEDA, MENSAJES_FICHA, MENSAJES_CANDIDATAS]) {
      for (const motivo of MOTIVOS) {
        const { titulo, detalle } = mensajes[motivo];
        expect(titulo).not.toBe('');
        expect(detalle).not.toBe('');
        expect(`${titulo} ${detalle}`).not.toMatch(/error|servidor|función|supabase|gemini|wikidata|404|500/i);
      }
    }
  });

  it('los avisos de una línea tampoco muestran palabras técnicas, y todos tienen una acción', () => {
    for (const motivo of MOTIVOS) {
      expect(AVISOS_DEBAJO[motivo]).not.toBe('');
      expect(AVISOS_DEBAJO[motivo]).not.toMatch(/error|servidor|función|supabase|gemini|wikidata|404|500/i);
      expect(MENSAJES_BUSQUEDA[motivo].accion).toBeDefined();
    }
  });

  it('un error desconocido se trata como "error"', () => {
    expect(motivoDe(new ReferentesError('limite-diario'))).toBe('limite-diario');
    expect(motivoDe(new Error('otra cosa'))).toBe('error');
    expect(motivoDe(undefined)).toBe('error');
  });

  it('al agregar o quitar dice qué pasó y con quién', () => {
    expect(avisoDeCambio('agregar', 'Anuel AA')).toBe('Agregaste a Anuel AA a tus referentes.');
    expect(avisoDeCambio('quitar', 'Anuel AA')).toBe('Quitaste a Anuel AA de tus referentes.');
  });

  it('al subir fotos dice cómo salió y, si alguna falló, cuántas', () => {
    const { telefono } = COMO_BORRAR_FOTO;
    expect(avisoDeSubida(1, 0, null, telefono)).toBe('Foto agregada. Mantenela apretada para borrarla.');
    expect(avisoDeSubida(3, 0, null, telefono)).toBe('Agregaste 3 fotos.');
    expect(avisoDeSubida(1, 1, 'sin-conexion', telefono)).toBe('No se pudo subir la foto. Revisá tu internet.');
    expect(avisoDeSubida(5, 1, 'error', telefono)).toBe('No se pudo subir 1 de 5 fotos. Probá de nuevo.');
    expect(avisoDeSubida(5, 2, 'error', telefono)).toBe('No se pudieron subir 2 de 5 fotos. Probá de nuevo.');
    expect(avisoDeSubida(2, 2, 'error', telefono)).toBe('No se pudieron subir las fotos. Probá de nuevo.');
    expect(avisoDeSubida(2, 2, 'no-disponible', telefono)).toBe('No disponible por ahora. Probá más adelante.');
    expect(avisoDeBorrado('sin-conexion')).toBe('No se pudo borrar la foto. Revisá tu internet.');
  });

  it('al ocultar una foto confirma que no vuelve o dice por qué volvió', () => {
    expect(avisoDeOcultar(null)).toBe('Listo, esa foto no aparece más.');
    expect(avisoDeOcultar('sin-conexion')).toBe('No se pudo ocultar la foto. Revisá tu internet.');
    expect(avisoDeOcultar('error')).toBe('No se pudo ocultar la foto. Probá de nuevo.');
    expect(avisoDeOcultar('no-disponible')).toBe('No disponible por ahora. Probá más adelante.');
  });

  it('al elegir fotos: con 6 dice qué hacer, y si no se pudo armar dice por qué', () => {
    expect(YA_HAY_SEIS).toBe('Ya elegiste 6. Sacá una para sumar otra.');
    expect(avisoDeArmar('limite-diario')).toBe('Ya armaste 10 versiones hoy. Mañana podés armar más.');
    expect(avisoDeArmar('no-encontrado')).toBe('Esas fotos cambiaron. Fijate y elegí de nuevo.');
    expect(avisoDeArmar('sin-conexion')).toBe('No pudimos armar tu versión. Revisá tu internet.');
    expect(avisoDeArmar('error')).toBe('No pudimos armar tu versión. Probá de nuevo.');
    expect(avisoDeArmar('no-disponible')).toBe('No disponible por ahora. Probá más adelante.');
  });

  it('todas las fallas de "Elegir fotos" tienen salida y ninguna muestra palabras técnicas', () => {
    for (const motivo of MOTIVOS) {
      expect(MENSAJES_CANDIDATAS[motivo].accion).toBeDefined();
      for (const aviso of [avisoDeArmar(motivo), avisoDeBuscarMas(motivo), avisoDeVolver(motivo)]) {
        expect(aviso).not.toBe('');
        expect(aviso).not.toMatch(/error|servidor|función|supabase|gemini|wikidata|404|500/i);
      }
    }
    expect(MENSAJES_CANDIDATAS['sin-conexion'].accion).toBe('reintentar');
    expect(avisoDeBuscarMas(null)).toBe('No encontramos más fotos.');
    expect(avisoDeVolver('sin-conexion')).toBe('No pudimos volver a la original. Revisá tu internet.');
  });

  describe('al reintentar los looks', () => {
    const AHORA = new Date(2026, 11, 29, 15, 0); // hora del teléfono
    const enMinutos = (minutos: number) => new Date(AHORA.getTime() + minutos * 60_000);

    it('si falta menos de una hora, dice cuántos minutos', () => {
      expect(avisoDeReintento('error', enMinutos(8), AHORA)).toBe('Todavía no se puede. Probá de nuevo en 8 minutos.');
      expect(avisoDeReintento('error', enMinutos(7.2), AHORA)).toBe('Todavía no se puede. Probá de nuevo en 8 minutos.'); // antes no alcanza
      expect(avisoDeReintento('error', enMinutos(1), AHORA)).toBe('Todavía no se puede. Probá de nuevo en 1 minuto.');
      expect(avisoDeReintento('error', enMinutos(0.1), AHORA)).toBe('Todavía no se puede. Probá de nuevo en 1 minuto.');
      expect(avisoDeReintento('error', enMinutos(59), AHORA)).toBe('Todavía no se puede. Probá de nuevo en 59 minutos.');
    });

    it('si falta más, dice más adelante o mañana', () => {
      expect(avisoDeReintento('error', enMinutos(3 * 60), AHORA)).toBe('Todavía no se puede. Probá de nuevo más adelante.');
      expect(avisoDeReintento('error', enMinutos(20 * 60), AHORA)).toBe('Todavía no se puede. Probá de nuevo mañana.');
      expect(avisoDeReintento('error', enMinutos(3 * 24 * 60), AHORA)).toBe('Todavía no se puede. Probá de nuevo más adelante.');
    });

    it('sin nada que esperar, dice qué hacer', () => {
      expect(avisoDeReintento('error', enMinutos(-5), AHORA)).toBe('No pudimos cargar sus looks. Probá de nuevo.');
      expect(avisoDeReintento('error', null, AHORA)).toBe('No pudimos cargar sus looks. Probá de nuevo.');
      expect(avisoDeReintento('sin-conexion', null, AHORA)).toBe('No pudimos cargar sus looks. Revisá tu internet.');
    });

    it('no muestra palabras técnicas ni habla de cupos', () => {
      for (const motivo of MOTIVOS) {
        for (const proximo of [null, enMinutos(8), enMinutos(20 * 60)]) {
          expect(avisoDeReintento(motivo, proximo, AHORA)).not.toMatch(/error|servidor|función|cupo|intento|límite|serpapi|supabase/i);
        }
      }
    });
  });

  describe('qué lleva puesto', () => {
    it('el límite del día dice el mismo número que la función, y no invita a reintentar', () => {
      expect(MENSAJES_PRENDAS['limite-diario'].titulo).toBe(`Hoy ya miramos ${LIMITE_FOTOS_POR_DIA} fotos nuevas`);
      expect(MENSAJES_PRENDAS['limite-diario'].detalle).toBe('Mañana podés seguir.');
      expect(MENSAJES_PRENDAS['limite-diario'].accion).not.toBe('reintentar');
    });

    it('si falló, se puede reintentar', () => {
      expect(MENSAJES_PRENDAS.error.accion).toBe('reintentar');
      expect(MENSAJES_PRENDAS['sin-conexion'].accion).toBe('reintentar');
    });

    it('siempre dice algo, sin palabras técnicas', () => {
      for (const motivo of MOTIVOS) {
        const { titulo, detalle, accion } = MENSAJES_PRENDAS[motivo];
        expect(titulo).not.toBe('');
        expect(accion).toBeDefined();
        expect(`${titulo} ${detalle}`).not.toMatch(/error|servidor|función|cupo|límite|gemini|supabase|\bIA\b/i);
      }
    });
  });

  it('avisa qué cambio no se pudo hacer', () => {
    expect(mensajeDeCambio('agregar', 'error')).toBe('No se pudo agregar a tus referentes. Probá de nuevo.');
    expect(mensajeDeCambio('quitar', 'sin-conexion')).toBe('No se pudo quitar de tus referentes. Revisá tu internet.');
    expect(mensajeDeCambio('agregar', 'no-disponible')).toBe('No disponible por ahora. Probá más adelante.');
  });
});
