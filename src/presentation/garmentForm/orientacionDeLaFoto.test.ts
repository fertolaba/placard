import { hayCambios, SIN_CAMBIOS, type Orientacion, type Punta } from '../../domain/services/orientacion';
import {
  acomodarSola,
  COMO_ESTABA,
  deshacerVuelta,
  empezarDeNuevo,
  espejarAMano,
  fotoEnVoz,
  fotoParaMostrar,
  girarAMano,
  queAnotar,
  type FotoGuardada,
  type OrientacionDeLaFoto,
} from './orientacionDeLaFoto';

const mirar = (foto: OrientacionDeLaFoto, punta: Punta | null = 'izquierda', yaDecidida = false) => acomodarSola(foto, punta, yaDecidida);
const ESPEJADA: Orientacion = { espejada: true, giros: 0 };

describe('un calzado se acomoda solo', () => {
  it('punta a la izquierda: queda espejado y con el aviso', () => {
    expect(mirar(COMO_ESTABA)).toMatchObject({ orientacion: ESPEJADA, seDioVueltaSola: true });
  });

  it.each(['derecha', null] as const)('punta %s: queda igual y sin aviso', (punta) => {
    expect(mirar(COMO_ESTABA, punta)).toEqual({ ...COMO_ESTABA, seMiro: true });
  });

  it('volver a analizar una que ya se dio vuelta sola no la da vuelta otra vez', () => {
    const sola = mirar(COMO_ESTABA);
    for (const punta of ['izquierda', 'derecha', null] as const) expect(mirar(sola, punta)).toEqual(sola);
  });

  it('no toca una que ya estaba decidida', () => {
    expect(mirar(COMO_ESTABA, 'izquierda', true).orientacion).toEqual(SIN_CAMBIOS);
  });

  it('lo que tocó la persona antes de que llegue el análisis manda, también si la dejó como estaba', () => {
    for (const tocada of [espejarAMano(COMO_ESTABA), girarAMano(COMO_ESTABA), espejarAMano(espejarAMano(COMO_ESTABA))]) {
      expect(mirar(tocada)).toEqual({ ...tocada, seMiro: true });
    }
  });
});

describe('deshacer', () => {
  const deshecha = deshacerVuelta(mirar(COMO_ESTABA));

  it('la deja como estaba y saca el aviso', () => {
    expect(deshecha).toMatchObject({ orientacion: SIN_CAMBIOS, seDioVueltaSola: false, dijoQueNo: true });
  });

  it('dos toques seguidos no la vuelven a dar vuelta', () => expect(deshacerVuelta(deshecha)).toBe(deshecha));

  it('tocar "Espejar" con el aviso a la vista es lo mismo', () => expect(espejarAMano(mirar(COMO_ESTABA))).toEqual(deshecha));

  it('vale para siempre: con otro análisis, con otra foto y después de guardar', () => {
    expect(mirar(deshecha).orientacion).toEqual(SIN_CAMBIOS);
    const otraFoto = empezarDeNuevo(deshecha);
    expect(mirar(otraFoto)).toMatchObject({ orientacion: SIN_CAMBIOS, seDioVueltaSola: false });
  });

  it('girar con el aviso gira lo que se ve, saca el aviso y no cuenta como un "no"', () => {
    const girada = girarAMano(mirar(COMO_ESTABA));
    expect(girada).toMatchObject({ orientacion: { espejada: true, giros: 1 }, seDioVueltaSola: false, dijoQueNo: false });
    expect(mirar(empezarDeNuevo(girada)).seDioVueltaSola).toBe(true); // en otra foto se vuelve a acomodar sola
  });
});

describe('a mano', () => {
  it('espejar dos veces, o girar cuatro, la deja como estaba y sin cambios', () => {
    expect(hayCambios(espejarAMano(COMO_ESTABA).orientacion)).toBe(true);
    expect(hayCambios(espejarAMano(espejarAMano(COMO_ESTABA)).orientacion)).toBe(false);
    expect(hayCambios([1, 2, 3, 4].reduce(girarAMano, COMO_ESTABA).orientacion)).toBe(false);
  });

  it('otra foto arranca sin cambios', () => expect(empezarDeNuevo(girarAMano(COMO_ESTABA))).toEqual(COMO_ESTABA));
});

describe('qué se anota al guardar', () => {
  it('el "no" va siempre; que está acomodada, solo si es un calzado que se miró o que la persona acomodó', () => {
    const deshecha = deshacerVuelta(mirar(COMO_ESTABA));
    expect(queAnotar(empezarDeNuevo(deshecha), 'calzado')).toBe('no');
    expect(queAnotar(mirar(COMO_ESTABA), 'calzado')).toBe('acomodada');
    expect(queAnotar(mirar(COMO_ESTABA, null), 'calzado')).toBe('acomodada');
    expect(queAnotar(girarAMano(COMO_ESTABA), 'calzado')).toBe('acomodada');
    expect(queAnotar(girarAMano(COMO_ESTABA), 'arriba')).toBeNull();
  });

  it('si el análisis falló y nadie la tocó, nada: la ofrece "Acomodar mi calzado"', () => {
    expect(queAnotar(COMO_ESTABA, 'calzado')).toBeNull();
  });
});

describe('qué foto se muestra', () => {
  const guardada: FotoGuardada = { archivo: 'vieja.jpg', aLaVista: { uri: 'vieja.jpg', orientacion: SIN_CAMBIOS } };

  it('la nueva o el recorte tapan a la guardada, con la misma orientación', () => {
    expect(fotoParaMostrar(null, null, SIN_CAMBIOS)).toBeNull();
    expect(fotoParaMostrar(null, guardada, ESPEJADA)).toEqual({ uri: 'vieja.jpg', orientacion: ESPEJADA });
    expect(fotoParaMostrar('recorte.png', guardada, ESPEJADA)).toEqual({ uri: 'recorte.png', orientacion: ESPEJADA });
  });

  it('al guardar no cambia nada en la pantalla, y lo que se toca después se suma a lo que se ve', () => {
    const girada = girarAMano(COMO_ESTABA);
    const antes = fotoParaMostrar(null, guardada, girada.orientacion)!;
    const despues: FotoGuardada = { archivo: 'girada.jpg', aLaVista: antes };
    expect(fotoParaMostrar(null, despues, empezarDeNuevo(girada).orientacion)).toEqual(antes);
    // Lo mismo que tocar los dos botones sin guardar en el medio.
    expect(fotoParaMostrar(null, despues, espejarAMano(COMO_ESTABA).orientacion)?.orientacion).toEqual(espejarAMano(girada).orientacion);
  });
});

it('VoiceOver lee cómo quedó, con un texto distinto en cada paso', () => {
  expect(fotoEnVoz(COMO_ESTABA)).toBeNull();
  expect(fotoEnVoz(mirar(COMO_ESTABA))).toBe('La dimos vuelta para que coincida con las demás. Podés tocar Deshacer.');
  expect(fotoEnVoz(deshacerVuelta(mirar(COMO_ESTABA)))).toBe('Foto como estaba');
  expect(fotoEnVoz(espejarAMano(COMO_ESTABA))).toBe('Foto espejada');
  expect(fotoEnVoz(girarAMano(espejarAMano(COMO_ESTABA)))).toBe('Foto espejada y girada 90 grados');
  expect([1, 2, 3].map((veces) => fotoEnVoz(Array.from({ length: veces }).reduce<OrientacionDeLaFoto>(girarAMano, COMO_ESTABA)))).toEqual([
    'Foto girada 90 grados',
    'Foto girada 180 grados',
    'Foto girada 270 grados',
  ]);
});
