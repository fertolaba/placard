import type { Garment } from '../../../domain/entities/Garment';
import type { PasoDeCalzado, Revisada, Terminada } from '../../state/acomodarCalzado';
import { avanceDelPaso, avisoDeQueFaltan, calzadoEnVoz, textosDeCalzado, textosDeLaTarjeta } from './textosDeCalzado';

const prendas = (cuantas: number) => Array.from({ length: cuantas }, (_, i) => ({ id: `${i}` }) as Garment);
const revisada = (cuantas: number, cambios: Partial<Revisada> = {}): Revisada => ({
  tipo: 'revisada',
  motivo: 'listo',
  prendas: prendas(cuantas),
  desmarcadas: new Set(),
  faltan: 0,
  ...cambios,
});
const terminada = (dadas: number, fallaron = 0, faltan = 0): Terminada => ({ tipo: 'terminada', dadas, fallaron: prendas(fallaron), faltan });
const revisando = (cortando: boolean): PasoDeCalzado => ({ tipo: 'revisando', van: 3, total: 12, cortando });

describe('la propuesta', () => {
  it('el botón cuenta las marcadas', () => {
    expect(textosDeCalzado(revisada(4))).toMatchObject({ titulo: 'Hay 4 para dar vuelta', boton: { texto: 'Dar vuelta 4', accion: 'dar-vuelta' } });
    expect(textosDeCalzado(revisada(4, { desmarcadas: new Set(['0', '2', '3']) })).boton?.texto).toBe('Dar vuelta 1');
  });

  it('sin ninguna marcada también se puede confirmar', () => {
    expect(textosDeCalzado(revisada(2, { desmarcadas: new Set(['0', '1']) })).boton).toEqual({ texto: 'Dejarlas como están', accion: 'dar-vuelta' });
    expect(textosDeCalzado(revisada(1, { desmarcadas: new Set(['0']) })).boton?.texto).toBe('Dejarla como está');
  });

  it('avisa que las desmarcadas no se vuelven a ofrecer', () => {
    expect(textosDeCalzado(revisada(4)).detalle).toContain('no te las volvemos a ofrecer');
    expect(textosDeCalzado(revisada(1)).detalle).toContain('no te la volvemos a ofrecer');
  });

  it('si no se miraron todas, dice cuántas faltan', () => {
    expect(avisoDeQueFaltan(revisada(4))).toBeNull();
    expect(avisoDeQueFaltan(revisada(4, { motivo: 'cortado', faltan: 1 }))).toBe('Te queda 1 sin revisar.');
    expect(avisoDeQueFaltan(revisada(4, { motivo: 'saturada', faltan: 8 }))).toBe('La IA está saturada. Te quedan 8 sin revisar.');
    expect(avisoDeQueFaltan(revisada(4, { motivo: 'falla', faltan: 8 }))).toBe('No pudimos seguir. Te quedan 8 sin revisar.');
  });

  it('cada tarjeta se escucha entera', () => {
    expect(calzadoEnVoz('Zapatillas verdes', true)).toBe('Zapatillas verdes, se da vuelta, marcada');
    expect(calzadoEnVoz('Zapatillas verdes', false)).toBe('Zapatillas verdes, queda como está, desmarcada');
  });
});

describe('sin ninguna para dar vuelta', () => {
  it('no promete que todas miren para el mismo lado: puede haber fotos de frente o de arriba', () => {
    const { titulo, detalle, boton } = textosDeCalzado(revisada(0));
    expect(`${titulo} ${detalle}`).not.toMatch(/mismo lado/);
    expect(detalle).toContain('de frente o de arriba');
    expect(boton).toEqual({ texto: 'Volver', accion: 'volver' });
  });

  it('si no se pudo terminar, dice por qué, cuántas faltan y cómo seguir', () => {
    expect(textosDeCalzado(revisada(0, { motivo: 'saturada', faltan: 8 }))).toEqual({
      titulo: 'La IA está saturada',
      detalle: 'Te quedan 8 sin revisar. Probá de nuevo en un rato.',
      boton: { texto: 'Reintentar', accion: 'revisar' },
    });
    expect(textosDeCalzado(revisada(0, { motivo: 'falla' })).detalle).toBe('Revisá tu conexión a internet y probá de nuevo.'); // no se pudo ni leer
    expect(textosDeCalzado(revisada(0, { motivo: 'cortado', faltan: 1 }))).toMatchObject({
      detalle: 'Hasta ahora no hay ninguna para dar vuelta. Te queda 1 sin revisar.',
      boton: { texto: 'Seguir revisando', accion: 'revisar' },
    });
    expect(textosDeCalzado(revisada(0, { faltan: 1 }))).toMatchObject({ titulo: 'Quedaron fotos sin mirar', boton: { accion: 'revisar' } });
  });
});

describe('al terminar', () => {
  it('dice cuántas se dieron vuelta', () => {
    expect(textosDeCalzado(terminada(4))).toEqual({
      titulo: 'Listo, dimos vuelta 4',
      detalle: 'Ya miran para la derecha en toda la app.',
      boton: { texto: 'Volver', accion: 'volver' },
    });
    expect(textosDeCalzado(terminada(1)).detalle).toBe('Ya mira para la derecha en toda la app.');
  });

  it('si alguna falló, cuántas quedaron como estaban, y se reintentan', () => {
    const boton = { texto: 'Reintentar', accion: 'dar-vuelta' };
    expect(textosDeCalzado(terminada(4, 2))).toMatchObject({
      titulo: 'Dimos vuelta 4',
      detalle: expect.stringMatching(/^2 quedaron como estaban\./),
      boton,
    });
    expect(textosDeCalzado(terminada(0, 1))).toMatchObject({
      titulo: 'No pudimos dar vuelta ninguna',
      detalle: expect.stringMatching(/^1 quedó como estaba\./),
      boton,
    });
  });

  it('si quedaron sin revisar, se puede seguir', () => {
    expect(textosDeCalzado(terminada(4, 0, 8))).toMatchObject({
      detalle: 'Ya miran para la derecha en toda la app. Te quedan 8 sin revisar.',
      boton: { texto: 'Seguir revisando', accion: 'revisar' },
    });
  });

  it('si no se dio vuelta ninguna, dice cómo cambiar de idea', () => {
    expect(textosDeCalzado(terminada(0))).toMatchObject({
      titulo: 'Listo, no cambiamos ninguna foto',
      detalle: 'No te lo volvemos a ofrecer. Si cambiás de idea, podés espejar la foto desde la ficha.',
    });
  });
});

describe('en marcha', () => {
  it('la revisión se puede cortar', () => {
    expect(avanceDelPaso(revisando(false))).toEqual({ van: 3, total: 12 });
    expect(textosDeCalzado(revisando(false)).boton).toEqual({ texto: 'Cortar', accion: 'cortar' });
    expect(textosDeCalzado(revisando(true))).toMatchObject({ detalle: 'Termina la foto que está mirando y para.', boton: { accion: 'cortando' } });
  });

  it('mientras se dan vuelta no hay nada para tocar', () => {
    expect(textosDeCalzado({ tipo: 'dando-vuelta', van: 1, total: 4 }).boton).toBeNull();
    expect(avanceDelPaso({ tipo: 'dando-vuelta', van: 0, total: 0 })).toBeNull();
  });
});

describe('la tarjeta de Perfil', () => {
  it('no aparece si no hay nada para acomodar o no se sabe', () => {
    expect(textosDeLaTarjeta({ pendientes: null, paso: { tipo: 'nada' } })).toBeNull();
    expect(textosDeLaTarjeta({ pendientes: 0, paso: { tipo: 'nada' } })).toBeNull();
  });

  it('dice cuántos son, y después cómo va', () => {
    expect(textosDeLaTarjeta({ pendientes: 12, paso: { tipo: 'nada' } })).toMatchObject({
      titulo: 'Acomodar mi calzado (12)',
      boton: { texto: 'Empezar', accion: 'revisar' },
    });
    expect(textosDeLaTarjeta({ pendientes: 12, paso: revisando(false) })?.boton).toEqual({ texto: 'Ver cómo va', accion: null });
    expect(textosDeLaTarjeta({ pendientes: 4, paso: revisada(4) })).toMatchObject({
      titulo: 'Hay 4 para dar vuelta',
      boton: { texto: 'Ver cuáles', accion: null },
    });
  });

  it('con el resultado a la vista solo queda un botón si hay algo por hacer', () => {
    expect(textosDeLaTarjeta({ pendientes: 0, paso: terminada(4) })).toMatchObject({ titulo: 'Listo, dimos vuelta 4', boton: null });
    expect(textosDeLaTarjeta({ pendientes: 2, paso: terminada(4, 2) })?.boton).toEqual({ texto: 'Reintentar', accion: 'dar-vuelta' });
    expect(textosDeLaTarjeta({ pendientes: 8, paso: revisada(0, { motivo: 'saturada', faltan: 8 }) })?.boton?.accion).toBe('revisar');
  });
});
