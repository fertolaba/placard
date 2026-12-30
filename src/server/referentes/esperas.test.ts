import { BuscadorDeFotosError, type MotivoBuscador } from './buscadorDeFotos';
import { bloqueoDe, conOtroIntento, MAX_INTENTOS_POR_DIA, proximoIntentoTras, SIN_INTENTOS, type ControlDeBusquedas } from './esperas';
import { esEsperaVieja, esperaDesde, estaEnCurso, proximaMedianoche, reservaDesde, TiempoAgotado } from './tiempos';

const AHORA = new Date('2026-12-28T15:00:00Z'); // mediodía en Argentina
const MEDIANOCHE = new Date('2026-12-29T03:00:00Z');
const MINUTO = 60_000;
const HORA = 60 * MINUTO;
const dentroDe = (ms: number, desde = AHORA) => new Date(desde.getTime() + ms);
const falla = (motivo: MotivoBuscador) => new BuscadorDeFotosError(motivo, 'Falló.');
const control = (cambios: Partial<ControlDeBusquedas> = {}): ControlDeBusquedas => ({ ...SIN_INTENTOS, dia: '2026-12-28', intentos: 1, ...cambios });

describe('proximoIntentoTras', () => {
  it('si no falló nada, no hay que esperar', () => {
    expect(proximoIntentoTras([], control(), AHORA)).toBeNull();
    expect(proximoIntentoTras([], control({ intentos: MAX_INTENTOS_POR_DIA }), AHORA)).toBeNull();
  });

  it.each<[string, unknown]>([
    ['la red o una demora', falla('red')],
    ['el proveedor', falla('proveedor')],
    ['no quedaba tiempo', new TiempoAgotado('x')],
    ['cualquier otra cosa', new TypeError('x')],
  ])('%s: a los 10 minutos', (_, error) => {
    expect(proximoIntentoTras([error], control(), AHORA)).toEqual(dentroDe(10 * MINUTO));
    expect(proximoIntentoTras([error], control({ intentos: 2 }), AHORA)).toEqual(dentroDe(10 * MINUTO));
  });

  it('sin cupo o con una clave inválida: a las 20 horas, aunque las otras hayan fallado por otra cosa', () => {
    expect(proximoIntentoTras([falla('sin_cupo')], control(), AHORA)).toEqual(dentroDe(20 * HORA));
    expect(proximoIntentoTras([falla('red'), falla('clave')], control(), AHORA)).toEqual(dentroDe(20 * HORA));
  });

  it('si falló el tercero del día, recién al otro día; nunca antes de lo que tocaba esperar', () => {
    const tercero = control({ intentos: 3 });
    expect(proximoIntentoTras([falla('red')], tercero, AHORA)).toEqual(MEDIANOCHE);
    expect(proximoIntentoTras([falla('sin_cupo')], tercero, AHORA)).toEqual(dentroDe(20 * HORA)); // pasa la medianoche
    const casiMedianoche = dentroDe(-3 * MINUTO, MEDIANOCHE);
    expect(proximoIntentoTras([falla('red')], tercero, casiMedianoche)).toEqual(dentroDe(7 * MINUTO, MEDIANOCHE));
  });

  it('un tercero que empezó antes de la medianoche y falló después no bloquea todo el día nuevo', () => {
    const anotado = conOtroIntento(control({ intentos: 2 }), dentroDe(-8_000, MEDIANOCHE));
    expect(anotado.intentos).toBe(3);
    const fallo = dentroDe(4_000, MEDIANOCHE);
    expect(proximoIntentoTras([falla('red')], anotado, fallo)).toEqual(dentroDe(10 * MINUTO, fallo));
  });
});

describe('los intentos del día', () => {
  it('se cuentan de a uno y vuelven a empezar a la medianoche de Argentina, no a la de Greenwich', () => {
    const uno = conOtroIntento(SIN_INTENTOS, AHORA);
    expect(uno).toEqual({ faltan: [], dia: '2026-12-28', intentos: 1, proximo: reservaDesde(AHORA) });
    const alas22 = new Date('2026-12-29T01:00:00Z'); // en Greenwich ya es otro día
    expect(conOtroIntento(uno, alas22)).toMatchObject({ dia: '2026-12-28', intentos: 2 });
    expect(conOtroIntento(uno, MEDIANOCHE)).toMatchObject({ dia: '2026-12-29', intentos: 1 });
  });

  it('anotar uno no olvida qué búsquedas faltan ni con qué se piden', () => {
    const falta = { faltan: ['pinterest_2' as const], siguiente: 'Y2JV', respaldoUsado: true as const };
    expect(conOtroIntento(control(falta), AHORA)).toMatchObject(falta);
  });
});

describe('bloqueoDe', () => {
  it('se puede buscar si nunca se buscó, o si ya pasó la espera', () => {
    expect(bloqueoDe(SIN_INTENTOS, AHORA)).toBeNull();
    expect(bloqueoDe(control({ intentos: 2, proximo: AHORA }), AHORA)).toBeNull();
  });

  it('durante la espera no, y dice hasta cuándo; tampoco cuando falta poco', () => {
    for (const falta of [10 * MINUTO, 2 * MINUTO, 1_000]) {
      expect(bloqueoDe(control({ proximo: dentroDe(falta) }), AHORA)).toEqual({ motivo: 'espera', hasta: dentroDe(falta) });
    }
  });

  it('con 3 en el día no hay un cuarto hasta la medianoche, aunque hayan salido bien', () => {
    expect(bloqueoDe(control({ intentos: 3 }), AHORA)).toEqual({ motivo: 'tope', hasta: MEDIANOCHE });
    expect(bloqueoDe(control({ intentos: 3, proximo: dentroDe(20 * HORA) }), AHORA)).toEqual({ motivo: 'tope', hasta: dentroDe(20 * HORA) });
    expect(bloqueoDe(control({ intentos: 3 }), MEDIANOCHE)).toBeNull();
  });

  it('si las está buscando alguien es otra cosa: conviene esperar su resultado, también en el tercero', () => {
    for (const intentos of [1, 3]) {
      expect(bloqueoDe(conOtroIntento(control({ intentos: intentos - 1 }), AHORA), AHORA)?.motivo).toBe('en_curso');
    }
  });
});

describe('reservas y esperas', () => {
  it('se distinguen aunque les falte lo mismo; una reserva vence a los 2 minutos', () => {
    for (const ahora of [AHORA, dentroDe(1), dentroDe(999)]) {
      const [reserva, espera] = [reservaDesde(ahora), esperaDesde(ahora, 2 * MINUTO)];
      expect(Math.abs(reserva.getTime() - espera.getTime())).toBeLessThan(1_001);
      expect(estaEnCurso(reserva, ahora)).toBe(true);
      expect(estaEnCurso(espera, ahora)).toBe(false);
      expect(estaEnCurso(reserva, dentroDe(2 * MINUTO + 2, ahora))).toBe(false);
    }
    expect(estaEnCurso(null, AHORA)).toBe(false);
  });

  it('una espera vieja es la que no termina en un segundo justo, si no puede ser una reserva', () => {
    expect(esEsperaVieja(dentroDe(19 * HORA + 437), AHORA)).toBe(true);
    expect(esEsperaVieja(dentroDe(2 * MINUTO + 437), AHORA)).toBe(false); // quizás la está buscando la función anterior
    for (const nueva of [esperaDesde(dentroDe(437), 20 * HORA), reservaDesde(dentroDe(437)), MEDIANOCHE]) {
      expect(esEsperaVieja(nueva, AHORA)).toBe(false);
    }
  });

  it('la medianoche es siempre la que viene', () => {
    expect(proximaMedianoche(new Date('2026-12-29T02:59:59Z'))).toEqual(MEDIANOCHE);
    expect(proximaMedianoche(MEDIANOCHE)).toEqual(new Date('2026-12-30T03:00:00Z'));
    expect(proximaMedianoche(new Date('2027-01-01T02:00:00Z'))).toEqual(new Date('2027-01-01T03:00:00Z')); // en Argentina es 31
  });
});
