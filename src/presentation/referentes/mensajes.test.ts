import { ReferentesError, type MotivoReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import {
  avisoDeBorrado,
  avisoDeCambio,
  avisoDeOcultar,
  avisoDeSubida,
  COMO_BORRAR_FOTO,
  ETIQUETA_ACCION,
  mensajeDeCambio,
  MENSAJES_BUSQUEDA,
  MENSAJES_FICHA,
  motivoDe,
  SIN_RESULTADOS,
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
    expect(SIN_RESULTADOS.titulo).toBe('No encontramos a nadie con ese nombre');
    expect(MENSAJES_FICHA['no-encontrado'].titulo).toBe('No encontramos este referente');
  });

  it('todos tienen título y detalle, y ninguno muestra palabras técnicas', () => {
    for (const mensajes of [MENSAJES_BUSQUEDA, MENSAJES_FICHA]) {
      for (const motivo of MOTIVOS) {
        const { titulo, detalle } = mensajes[motivo];
        expect(titulo).not.toBe('');
        expect(detalle).not.toBe('');
        expect(`${titulo} ${detalle}`).not.toMatch(/error|servidor|función|supabase|gemini|wikidata|404|500/i);
      }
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

  it('avisa qué cambio no se pudo hacer', () => {
    expect(mensajeDeCambio('agregar', 'error')).toBe('No se pudo agregar a tus referentes. Probá de nuevo.');
    expect(mensajeDeCambio('quitar', 'sin-conexion')).toBe('No se pudo quitar de tus referentes. Revisá tu internet.');
    expect(mensajeDeCambio('agregar', 'no-disponible')).toBe('No disponible por ahora. Probá más adelante.');
  });
});
