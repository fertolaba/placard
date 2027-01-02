import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import { claveDeCombinacion, filasDeRopa, leerCombinacion, SIN_REPETIR, type FilasDeRopa } from '../../domain/services/armarOutfit';
import { accesoriosElegidos } from '../../domain/services/accesoriosDelLook';
import {
  combinacionDe,
  empezarConFijada,
  empezarDesde,
  empezarDePropio,
  empezarNuevo,
  filasParaArmar,
  nombreALaVista,
  nombreMientrasSeEscribe,
  nombreParaGuardar,
  paramsConFijada,
  pedidoDeArmar,
  ponerAlDia,
  prendasDe,
  prendasParaGuardar,
  reducirArmado,
  sePuedeArmar,
  sePuedeMezclar,
  seRecuerda,
  type Armado,
} from './armado';

function prenda(id: string, category: GarmentCategory, colorHex: string, colorName: string, resto: Partial<Garment> = {}): Garment {
  return {
    id,
    name: id,
    category,
    colorHex,
    colorName,
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    formalidad: 'casual',
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...resto,
  };
}

const blanca = prenda('remera blanca', 'arriba', '#F2F2F2', 'Blanco');
const roja = prenda('remera roja', 'arriba', '#C8202B', 'Rojo');
const negra = prenda('remera negra', 'arriba', '#26262B', 'Negro');
const jean = prenda('jean', 'abajo', '#5B7AA0', 'Azul jean', { corte: 'straight' });
const beige = prenda('bermuda', 'abajo', '#CDB99A', 'Beige');
const zapas = prenda('zapas blancas', 'calzado', '#F2F2F2', 'Blanco');
const rojas = prenda('zapas rojas', 'calzado', '#C8202B', 'Rojo');

const placard = [blanca, roja, negra, jean, beige, zapas, rojas];
const filas = filasDeRopa(placard, 'masculino');
const random = () => 0;

const armado = (cambios: Partial<Armado> = {}): Armado => ({
  eleccion: { arriba: blanca.id, abajo: jean.id, calzado: zapas.id },
  fijas: [],
  vistas: [],
  nombre: null,
  accesorios: {},
  cambio: false,
  ...cambios,
});
const ids = (uno: Armado, conFilas: FilasDeRopa = filas) => prendasDe(combinacionDe(uno.eleccion, conFilas));

it('al volver a entrar, uno nuevo sigue como estaba aunque no se haya tocado; al editar, solo si se cambió algo', () => {
  expect(seRecuerda(armado(), false)).toBe(true);
  expect(seRecuerda(armado(), true)).toBe(false);
  expect(seRecuerda(armado({ cambio: true }), true)).toBe(true);
  expect(seRecuerda(null, false)).toBe(false);
});

describe('elegir', () => {
  it('cambia la fila y anota la combinación', () => {
    const nuevo = reducirArmado(armado(), { tipo: 'elegir', fila: 'arriba', id: negra.id }, filas);
    expect(ids(nuevo)).toEqual([negra.id, jean.id, zapas.id]);
    expect(nuevo.vistas).toEqual([claveDeCombinacion(combinacionDe(nuevo.eleccion, filas))]);
    expect(nuevo.cambio).toBe(true);
  });

  it('"Sin calzado" es una opción más', () => {
    const nuevo = reducirArmado(armado(), { tipo: 'elegir', fila: 'calzado', id: null }, filas);
    expect(ids(nuevo)).toEqual([blanca.id, jean.id]);
  });

  it('una fila fijada no cambia, y elegir la misma no cuenta como un cambio', () => {
    const fijada = armado({ fijas: ['arriba'] });
    expect(reducirArmado(fijada, { tipo: 'elegir', fila: 'arriba', id: negra.id }, filas)).toBe(fijada);
    const uno = armado();
    expect(reducirArmado(uno, { tipo: 'elegir', fila: 'arriba', id: blanca.id }, filas)).toBe(uno);
  });

  it('una prenda que ya se borró no se puede elegir', () => {
    const uno = armado();
    expect(reducirArmado(uno, { tipo: 'elegir', fila: 'abajo', id: 'borrada' }, filas)).toBe(uno);
  });
});

describe('mezclar', () => {
  it('solo mueve las filas libres, aunque la idea traiga otra cosa', () => {
    const idea = { arriba: negra, abajo: beige, calzado: rojas };
    const nuevo = reducirArmado(armado({ fijas: ['abajo'] }), { tipo: 'mezcla', combinacion: idea }, filas);
    expect(ids(nuevo)).toEqual([negra.id, jean.id, rojas.id]);
  });

  it('recuerda la que se ve y las cinco de antes, sin repetidas', () => {
    let uno = armado();
    const pasos = [negra, roja, blanca, negra].flatMap((arriba) => [jean, beige].map((abajo) => ({ arriba, abajo, calzado: zapas })));
    for (const combinacion of pasos) uno = reducirArmado(uno, { tipo: 'mezcla', combinacion }, filas);
    expect(uno.vistas).toHaveLength(SIN_REPETIR + 1);
    expect(new Set(uno.vistas).size).toBe(SIN_REPETIR + 1);
    expect(uno.vistas.at(-1)).toBe(claveDeCombinacion(pasos.at(-1)!));
  });

  it('se apaga con las tres fijas, o si en las libres no hay otra cosa', () => {
    expect(sePuedeMezclar([], filas)).toBe(true);
    expect(sePuedeMezclar(['arriba', 'abajo', 'calzado'], filas)).toBe(false);
    const una = filasDeRopa([blanca, jean], 'masculino');
    expect(sePuedeMezclar([], una)).toBe(false); // sin calzado cargado, en esa fila solo está "Sin calzado"
    const conCalzado = filasDeRopa([blanca, jean, zapas], 'masculino');
    expect(sePuedeMezclar([], conCalzado)).toBe(true);
    expect(sePuedeMezclar(['calzado'], conCalzado)).toBe(false);
  });
});

it('el candado fija y suelta', () => {
  const fijada = reducirArmado(armado(), { tipo: 'candado', fila: 'calzado' }, filas);
  expect(fijada.fijas).toEqual(['calzado']);
  expect(reducirArmado(fijada, { tipo: 'candado', fila: 'calzado' }, filas).fijas).toEqual([]);
});

describe('cuando cambia el placard', () => {
  it('si no falta nada elegido, queda igual', () => {
    const uno = armado();
    expect(ponerAlDia(uno, filasDeRopa([prenda('nueva', 'arriba', '#26262B', 'Negro'), ...placard], 'masculino'))).toBe(uno);
  });

  it('la prenda borrada se reemplaza y su fila se suelta; las demás siguen fijas', () => {
    const sinBlanca = filasDeRopa(placard.filter((item) => item !== blanca), 'masculino');
    const uno = ponerAlDia(armado({ fijas: ['arriba', 'abajo'] }), sinBlanca);
    expect(ids(uno, sinBlanca)).toEqual([roja.id, jean.id, zapas.id]);
    expect(uno.fijas).toEqual(['abajo']);
  });

  it('el calzado borrado queda "Sin calzado"', () => {
    const sinZapas = filasDeRopa(placard.filter((item) => item !== zapas), 'masculino');
    expect(ids(ponerAlDia(armado(), sinZapas), sinZapas)).toEqual([blanca.id, jean.id]);
  });
});

describe('empezar uno nuevo', () => {
  it('abre con una idea que combina, con calzado si hay', () => {
    const combinacion = combinacionDe(empezarNuevo(filas, { random }).eleccion, filas);
    expect(leerCombinacion(combinacion).aviso).toBeNull();
    expect(combinacion.calzado).not.toBeNull();
  });

  it('sin calzado cargado, y con una sola prenda por fila', () => {
    const una = filasDeRopa([blanca, jean], 'masculino');
    expect(ids(empezarNuevo(una, { random }), una)).toEqual([blanca.id, jean.id]);
    const conCalzado = filasDeRopa([blanca, jean, zapas], 'masculino');
    expect(ids(empezarNuevo(conCalzado, { random }), conCalzado)).toEqual([blanca.id, jean.id, zapas.id]);
  });

  it('necesita una de arriba y una de abajo', () => {
    expect(sePuedeArmar(filas)).toBe(true);
    expect(sePuedeArmar(filasDeRopa([blanca, zapas], 'masculino'))).toBe(false);
    expect(sePuedeArmar(filasDeRopa([], null))).toBe(false);
  });
});

describe('los accesorios', () => {
  const gorra = prenda('gorra', 'accesorio', '#3E7B4F', 'Verde', { subtipo: 'gorra' });
  const piluso = prenda('piluso', 'accesorio', '#26262B', 'Negro', { subtipo: 'piluso' });
  const medias = prenda('medias', 'accesorio', '#EDEAE4', 'Blanco', { subtipo: 'medias' });
  const conAccesorios = [...placard, gorra, piluso, medias];
  const puestos = (uno: Armado) => accesoriosElegidos(uno.accesorios, conAccesorios).map(({ id }) => id);

  it('uno por lugar: el piluso reemplaza a la gorra, y "Ninguna" lo saca', () => {
    const poner = (uno: Armado, id: string | null) => reducirArmado(uno, { tipo: 'accesorio', lugar: 'cabeza', id }, filas);
    const conMedias = reducirArmado(poner(armado(), gorra.id), { tipo: 'accesorio', lugar: 'medias', id: medias.id }, filas);
    expect(puestos(conMedias)).toEqual(['gorra', 'medias']);
    expect(puestos(poner(conMedias, piluso.id))).toEqual(['piluso', 'medias']);
    expect(puestos(poner(conMedias, null))).toEqual(['medias']);
    expect(conMedias.cambio).toBe(true);
  });

  it('"Mezclar" no los cambia', () => {
    const antes = armado({ accesorios: { cabeza: gorra.id } });
    const mezclado = reducirArmado(antes, { tipo: 'mezcla', combinacion: { arriba: roja, abajo: beige, calzado: null } }, filas);
    expect(ids(mezclado)).toEqual([roja.id, beige.id]);
    expect(mezclado.accesorios).toEqual(antes.accesorios);
  });

  it('al editar vuelven los guardados; el que se borró no, y uno viejo abre sin ninguno', () => {
    const viejo: SavedOutfit = { id: 'propio-1', garmentIds: [roja.id, jean.id], styleId: null, propioDesde: '2026-12-31T12:00:00.000Z' };
    const abrir = (propio: SavedOutfit) => puestos(empezarDePropio(propio, filas, { random }, conAccesorios));
    expect(abrir({ ...viejo, accesorioIds: ['medias', 'gorra', 'borrado'] })).toEqual(['gorra', 'medias']);
    expect(abrir(viejo)).toEqual([]);
  });
});

describe('editar uno propio', () => {
  const propio = (garmentIds: string[], title?: string): SavedOutfit => ({
    id: 'propio-1',
    garmentIds,
    styleId: null,
    propioDesde: '2026-12-31T12:00:00.000Z',
    ...(title ? { title } : {}),
  });

  it('abre con sus prendas, con o sin calzado', () => {
    expect(ids(empezarDePropio(propio([roja.id, beige.id, rojas.id]), filas, { random }))).toEqual([roja.id, beige.id, rojas.id]);
    expect(ids(empezarDePropio(propio([roja.id, beige.id]), filas, { random }))).toEqual([roja.id, beige.id]);
  });

  it('si se borró una, arranca con las que quedan', () => {
    const [, abajo, calzado] = ids(empezarDePropio(propio(['borrada', jean.id, zapas.id]), filas, { random }));
    expect([abajo, calzado]).toEqual([jean.id, zapas.id]);
    expect(ids(empezarDePropio(propio([roja.id, beige.id, 'borradas']), filas, { random }))).toEqual([roja.id, beige.id]);
  });

  it('una prenda que cambió de categoría aparece en su fila nueva', () => {
    const otras = filasDeRopa([blanca, { ...roja, category: 'abajo' }, zapas], 'masculino');
    expect(ids(empezarDePropio(propio([roja.id, jean.id]), otras, { random }), otras)).toEqual([blanca.id, roja.id]);
  });

  it('conserva el nombre que eligió la persona; el que puso la app sigue al título', () => {
    expect(empezarDePropio(propio([roja.id, beige.id, rojas.id], 'Cumple de Juli'), filas).nombre).toBe('Cumple de Juli');
    expect(empezarDePropio(propio([roja.id, beige.id, rojas.id], 'Rojo de arriba a abajo'), filas).nombre).toBeNull();
  });
});

describe('"Cambiar algo" en un guardado', () => {
  const gorra = prenda('gorra', 'accesorio', '#26262B', 'Negro', { subtipo: 'gorra' });
  const todo = [...placard, gorra];
  const deFoto: SavedOutfit = { id: 'f', garmentIds: [roja.id, blanca.id, jean.id, zapas.id], styleId: null, title: 'Look', referente: 'X', accesorioIds: ['gorra'] };
  const abierto = empezarDesde(deFoto, filas, { random }, todo);

  it('abre con su ropa y sus accesorios, sin candados y con el nombre siguiendo al título', () => {
    expect(pedidoDeArmar({ desde: 'f' })).toEqual({ propioId: null, fijada: null, desdeId: 'f' });
    expect(ids(abierto)).toEqual([roja.id, jean.id, zapas.id]); // la primera capa, la que muestra Guardados
    expect(abierto).toMatchObject({ fijas: [], nombre: null, accesorios: { cabeza: 'gorra' } });
  });

  it('con la misma ropa se guarda con todas sus capas; con otra, o si se le borró una, solo lo que se ve', () => {
    const guarda = (uno: Armado, suyo = todo) => prendasParaGuardar(combinacionDe(uno.eleccion, filas), deFoto, suyo);
    expect(guarda(abierto)).toEqual(deFoto.garmentIds);
    expect(guarda(reducirArmado(abierto, { tipo: 'elegir', fila: 'calzado', id: null }, filas))).toEqual([roja.id, jean.id]);
    expect(guarda(abierto, todo.filter(({ id }) => id !== blanca.id))).toEqual([roja.id, jean.id, zapas.id]);
  });
});

describe('con una prenda fijada', () => {
  /** Lo que hace la pantalla con los parámetros que recibe. */
  const abrir = (params: ReturnType<typeof paramsConFijada>, ropa = placard, azar = random) => {
    const { fijada } = pedidoDeArmar(params);
    const suyas = filasParaArmar(ropa, 'masculino', fijada);
    const uno = empezarConFijada(fijada!, suyas, { random: azar });
    return { ids: ids(uno, suyas), fijas: uno.fijas, suyas, uno };
  };

  it.each([
    ['de arriba', roja, 'arriba'],
    ['de abajo', beige, 'abajo'],
    ['de calzado', rojas, 'calzado'],
  ] as const)('"Cambiar algo" abre con ese outfit y el candado en la prenda %s', (_, elegida, fila) => {
    const { ids: abre, fijas } = abrir(paramsConFijada(elegida.id, [roja, beige, rojas]));
    expect(abre).toEqual([roja.id, beige.id, rojas.id]);
    expect(fijas).toEqual([fila]);
  });

  it('"Cambiar algo" con un outfit sin calzado abre "Sin calzado", aunque haya', () => {
    const { ids: abre, fijas } = abrir(paramsConFijada(beige.id, [roja, beige]));
    expect(abre).toEqual([roja.id, beige.id]);
    expect(fijas).toEqual(['abajo']);
  });

  it.each([
    ['de arriba', negra, 'arriba'],
    ['de abajo', beige, 'abajo'],
    ['de calzado', rojas, 'calzado'],
  ] as const)('"Armarlo a mano" abre con la prenda %s y otras que la acompañan', (_, elegida, fila) => {
    for (const azar of [() => 0, () => 0.5, () => 0.99]) {
      const { ids: abre, fijas } = abrir(paramsConFijada(elegida.id), placard, azar);
      expect(abre).toContain(elegida.id);
      expect(abre).toHaveLength(3);
      expect(fijas).toEqual([fila]);
    }
  });

  it('"Armarlo a mano" abre igual si con esa prenda todo choca, o si no hay calzado', () => {
    const smoking = prenda('camisa de vestir', 'arriba', '#F2F2F2', 'Blanco', { formalidad: 'clasico', classic: true });
    const futbol = prenda('short de fútbol', 'abajo', '#C8202B', 'Rojo', { formalidad: 'deportivo', sporty: true });
    const { ids: abre, fijas, suyas, uno } = abrir(paramsConFijada(smoking.id), [smoking, futbol]);
    expect(leerCombinacion(combinacionDe(uno.eleccion, suyas)).aviso).not.toBeNull();
    expect(abre).toEqual([smoking.id, futbol.id]);
    expect(fijas).toEqual(['arriba']);
  });

  it('"Mezclar" la respeta', () => {
    const { uno, suyas } = abrir(paramsConFijada(roja.id, [roja, beige, rojas]));
    const otra = reducirArmado(uno, { tipo: 'mezcla', combinacion: { arriba: negra, abajo: jean, calzado: zapas } }, suyas);
    expect(ids(otra, suyas)).toEqual([roja.id, jean.id, zapas.id]);
  });

  it('un top o una pollera que el perfil no ofrece igual están en su fila; las demás que no ofrece, no', () => {
    const top = prenda('top', 'top', '#26262B', 'Negro');
    const pollera = prenda('pollera', 'pollera', '#26262B', 'Negro');
    const ropa = [prenda('otro top', 'top', '#26262B', 'Negro'), ...placard, top, pollera];
    expect(abrir(paramsConFijada(top.id, [top, pollera, zapas]), ropa)).toMatchObject({ ids: [top.id, pollera.id, zapas.id], fijas: ['arriba'] });
    const { ids: abre, suyas } = abrir(paramsConFijada(pollera.id), ropa);
    expect(abre).toContain(pollera.id);
    expect(suyas.arriba).toEqual([blanca, roja, negra]);
    expect(filasParaArmar(ropa, 'masculino', null)).toEqual(filasDeRopa(ropa, 'masculino'));
  });

  it('si la prenda se borró, abre sin candado; si se borró otra, la reemplaza', () => {
    const sinRoja = placard.filter((item) => item !== roja);
    expect(abrir(paramsConFijada(roja.id), sinRoja).fijas).toEqual([]);
    const conOutfit = abrir(paramsConFijada(roja.id, [roja, beige, rojas]), sinRoja);
    expect(conOutfit.fijas).toEqual([]);
    expect(conOutfit.ids.slice(1)).toEqual([beige.id, rojas.id]);
    const sinBeige = abrir(paramsConFijada(roja.id, [roja, beige, rojas]), placard.filter((item) => item !== beige));
    expect(sinBeige).toMatchObject({ ids: [roja.id, jean.id, rojas.id], fijas: ['arriba'] });
  });

  it('sin `fija` es uno nuevo, y con `id` se edita ese', () => {
    expect(pedidoDeArmar({})).toEqual({ propioId: null, fijada: null });
    expect(pedidoDeArmar({ prendas: 'a,b' })).toEqual({ propioId: null, fijada: null });
    expect(pedidoDeArmar({ id: 'propio-1', fija: 'a' })).toEqual({ propioId: 'propio-1', fijada: null });
    expect(pedidoDeArmar({ fija: 'a' })).toEqual({ propioId: null, fijada: { id: 'a', outfit: [] } });
  });
});

describe('el nombre', () => {
  const TITULO = 'Rojo de arriba a abajo';

  it('sigue al título hasta que la persona lo toca', () => {
    expect(nombreALaVista(armado(), TITULO)).toBe(TITULO);
    const suyo = reducirArmado(armado(), { tipo: 'nombre', nombre: 'Para el sábado' }, filas);
    expect(nombreALaVista(suyo, TITULO)).toBe('Para el sábado');
    expect(nombreParaGuardar(suyo, TITULO)).toBe('Para el sábado');
  });

  it('mientras lo borra se ve vacío, pero no se guarda sin nombre', () => {
    const vacio = armado({ nombre: '  ' });
    expect(nombreALaVista(vacio, TITULO)).toBe('  ');
    expect(nombreParaGuardar(vacio, TITULO)).toBe(TITULO);
  });

  it('no deja pasar las 40 letras, y deja escribir el espacio entre dos palabras', () => {
    expect(nombreMientrasSeEscribe('Para ')).toBe('Para ');
    expect(nombreMientrasSeEscribe('a'.repeat(41))).toBe('a'.repeat(40));
  });
});
