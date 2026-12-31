import type { ResultadoDeCompletar } from '../../../domain/usecases/CompletarDatosDePrendas';
import type { EstadoDeCompletar } from '../../state/completarDatos';
import { avanceDe, textosDeCompletar } from './textosDeCompletar';

const QUIETO: EstadoDeCompletar = { faltan: null, enCurso: null, resultado: null };
const terminada = (motivo: ResultadoDeCompletar['motivo'], completadas: number, faltan: number) =>
  textosDeCompletar({ faltan, enCurso: null, resultado: { motivo, completadas, faltan } });

describe('la tarjeta de Perfil', () => {
  it('no aparece si no hay nada para completar o no se sabe', () => {
    expect(textosDeCompletar(QUIETO)).toBeNull();
    expect(textosDeCompletar({ ...QUIETO, faltan: 0 })).toBeNull();
  });

  it('dice cuántas son, qué completa y que no cambia lo ya cargado', () => {
    const textos = textosDeCompletar({ ...QUIETO, faltan: 18 });
    expect(textos).toMatchObject({ titulo: 'Completar datos de mis prendas (18)', accion: 'Empezar' });
    expect(textos?.detalle).toContain('el tipo, la tela y qué colores son solo un detalle');
    expect(textos?.detalle).toContain('No cambia nada de lo que ya cargaste');
  });

  it('en marcha se puede cortar, y avisa que termina la prenda en curso', () => {
    const enCurso = { van: 7, total: 18, cortando: false };
    expect(avanceDe(enCurso)).toBe('7 de 18');
    expect(textosDeCompletar({ ...QUIETO, enCurso })).toMatchObject({ accion: 'Cortar' });
    expect(textosDeCompletar({ ...QUIETO, enCurso: { ...enCurso, cortando: true } })).toMatchObject({
      detalle: 'Termina la prenda que está mirando y para.',
      accion: 'Cortando…',
    });
  });

  it('al terminar no queda nada por tocar, aunque ya no falte ninguna', () => {
    expect(terminada('listo', 18, 0)).toMatchObject({ titulo: 'Listo, completamos 18 prendas', accion: null });
    expect(terminada('listo', 0, 0)).toMatchObject({ titulo: 'Listo, ya miramos todas', accion: null });
  });

  it('al terminar manda a la ficha solo por el tipo y la tela: lo de los colores no se elige ahí', () => {
    for (const completadas of [18, 0]) {
      const detalle = terminada('listo', completadas, 0)?.detalle;
      expect(detalle).toMatch(/el tipo (o|y) la tela.*ficha/i);
      expect(detalle).not.toMatch(/color/i);
    }
  });

  it('si queda algo, dice cuánto y cómo seguir', () => {
    expect(terminada('cortado', 7, 11)).toMatchObject({ detalle: 'Completamos 7 prendas. Te quedan 11. Seguí cuando quieras.', accion: 'Seguir' });
    expect(terminada('saturada', 1, 1)).toMatchObject({ detalle: 'Completamos 1 prenda. Te queda 1. Probá de nuevo en un rato.', accion: 'Reintentar' });
    expect(terminada('falla', 0, 3)).toMatchObject({ detalle: 'Te quedan 3. Revisá tu conexión a internet y probá de nuevo.', accion: 'Reintentar' });
    expect(terminada('listo', 16, 2)).toMatchObject({ detalle: 'Completamos 16 prendas. Te quedan 2. Probá de nuevo.', accion: 'Reintentar' });
  });
});
