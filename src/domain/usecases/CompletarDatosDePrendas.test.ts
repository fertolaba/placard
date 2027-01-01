import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { ColorSecundario, DetalleDePrenda, GarmentCategory, NewGarment, ZonaDeColor } from '../entities/Garment';
import type { DetalleResult, DetalleVisto } from '../services/CategoryDetector';
import { CompletarDatosDePrendas, SePuedeGuardarDetalle, type AvanceDeCompletar } from './CompletarDatosDePrendas';

const CAMPERA: NewGarment = {
  name: 'Campera de siempre',
  category: 'arriba',
  colorHex: '#26262B',
  colorName: 'Negro',
  secondaryColors: [{ name: 'Blanco', hex: '#EDEAE4', zona: 'detalle' }],
  seasons: ['invierno'],
  sporty: false,
  classic: true,
  corte: 'boxy',
  estampado: 'logo',
  formalidad: 'clasico',
  photoRef: 'campera.jpg',
};
const DE_CUERO: DetalleDePrenda = { subtipo: 'campera_de_cuero', material: 'cuero' };
const ok = (detalle: DetalleVisto): DetalleResult => ({ status: 'ok', detalle });

/** Un placard de verdad (el de memoria), una IA que contesta por foto y lo que se recuerda en el teléfono. */
function montar(respuestas: Record<string, DetalleResult | (() => Promise<DetalleResult>)> = {}) {
  const repository = new InMemoryGarmentRepository(async () => 'ana');
  const update = jest.spyOn(repository, 'update');
  const completar = jest.spyOn(repository, 'completarDetalle');
  const detallar = jest.fn(async (foto: string, _categoria: GarmentCategory, _colores: readonly string[]): Promise<DetalleResult> => {
    const respuesta = respuestas[foto] ?? ok(DE_CUERO);
    return typeof respuesta === 'function' ? respuesta() : respuesta;
  });
  const miradas = new Map<string, string>();
  const sinDetalle = { getAll: async () => miradas, agregar: jest.fn(async (id: string, foto: string) => void miradas.set(id, foto)) };
  const coloresMirados = new Map<string, string>();
  const sinZonas = { getAll: async () => coloresMirados, agregar: jest.fn(async (id: string, mirado: string) => void coloresMirados.set(id, mirado)) };
  const caso = new CompletarDatosDePrendas(repository, { detallar }, sinDetalle, sinZonas);
  const avances: AvanceDeCompletar[] = [];
  return {
    repository,
    update,
    completar,
    detallar,
    sinDetalle,
    sinZonas,
    caso,
    avances,
    /** Carga una prenda por foto. Se miran desde la última, que es la más nueva. */
    cargar: async (...fotos: string[]) => {
      const ids: Record<string, string> = {};
      for (const foto of fotos) ids[foto] = (await repository.add({ ...CAMPERA, photoRef: foto })).id;
      return ids;
    },
    correr: (sigue: () => boolean = () => true) => caso.execute({ sigue, onAvance: (avance) => avances.push(avance) }),
  };
}

describe('completar datos', () => {
  it('no pisa nada que haya cargado el usuario', async () => {
    const { repository, update, detallar, caso, correr } = montar();
    const completa = await repository.add({ ...CAMPERA, subtipo: 'blazer', material: 'lana' });
    const conTela = await repository.add({ ...CAMPERA, material: 'gamuza' });
    const conTipo = await repository.add({ ...CAMPERA, subtipo: 'campera_bomber' });
    const vacia = await repository.add(CAMPERA);

    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 3, faltan: 0 });
    // La IA dijo "campera de cuero, de cuero" en todas: solo entra donde no había nada, y el resto de la prenda queda idéntico.
    await expect(repository.getById(completa.id)).resolves.toEqual(completa);
    await expect(repository.getById(conTela.id)).resolves.toEqual({ ...conTela, subtipo: 'campera_de_cuero' });
    await expect(repository.getById(conTipo.id)).resolves.toEqual({ ...conTipo, material: 'cuero' });
    await expect(repository.getById(vacia.id)).resolves.toEqual({ ...vacia, ...DE_CUERO });
    expect(detallar).toHaveBeenCalledTimes(3);
    expect(update).not.toHaveBeenCalled();
    await expect(caso.pendientes()).resolves.toBe(0);
  });

  it('tampoco lo que cargue mientras la IA mira', async () => {
    const ids: Record<string, string> = {};
    const { repository, completar, cargar, correr } = montar({
      'campera.jpg': async () => {
        await repository.update(ids['campera.jpg'], { ...CAMPERA, name: 'La de Berlín', material: 'gamuza' });
        return ok(DE_CUERO);
      },
    });
    Object.assign(ids, await cargar('campera.jpg'));
    await expect(correr()).resolves.toMatchObject({ motivo: 'listo', completadas: 1 });
    await expect(repository.getById(ids['campera.jpg'])).resolves.toMatchObject({ name: 'La de Berlín', material: 'gamuza', subtipo: 'campera_de_cuero' });
    expect(completar.mock.calls).toEqual([[ids['campera.jpg'], 'arriba', { subtipo: 'campera_de_cuero' }]]);
  });

  it('ni lo que cargue justo antes de guardar', async () => {
    const { repository, completar, cargar, correr } = montar();
    const { 'campera.jpg': id } = await cargar('campera.jpg');
    const guardar = completar.getMockImplementation()!;
    completar.mockImplementationOnce(async (...datos) => {
      await repository.update(id, { ...CAMPERA, subtipo: 'blazer' });
      return guardar.apply(repository, datos);
    });
    await correr();
    await expect(repository.getById(id)).resolves.toMatchObject({ subtipo: 'blazer', material: 'cuero' });
  });

  it('si mientras tanto cambió la foto o la categoría, la respuesta no se usa y la prenda queda pendiente', async () => {
    for (const cambio of [{ photoRef: 'otra.jpg' }, { category: 'top' as const }]) {
      const ids: Record<string, string> = {};
      const { repository, completar, cargar, correr, caso } = montar({
        'campera.jpg': async () => {
          await repository.update(ids['campera.jpg'], { ...CAMPERA, ...cambio });
          return ok(DE_CUERO);
        },
      });
      Object.assign(ids, await cargar('campera.jpg'));
      await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 0, faltan: 1 });
      expect(completar).not.toHaveBeenCalled();
      await expect(caso.pendientes()).resolves.toBe(1);
    }
  });

  it('si la persona la completó o la borró antes de que le toque, no se gasta IA en ella', async () => {
    const ids: Record<string, string> = {};
    const { repository, detallar, cargar, correr } = montar({
      'c.jpg': async () => {
        await repository.update(ids['b.jpg'], { ...CAMPERA, photoRef: 'b.jpg', subtipo: 'blazer', material: 'lana' });
        await repository.remove(ids['a.jpg']);
        return ok(DE_CUERO);
      },
    });
    Object.assign(ids, await cargar('a.jpg', 'b.jpg', 'c.jpg'));
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 1, faltan: 0 });
    expect(detallar.mock.calls).toEqual([['c.jpg', 'arriba', []]]);
  });
});

describe('la zona de los colores', () => {
  const ROJO: ColorSecundario = { name: 'Rojo', hex: '#C0392B' };
  const AZUL: ColorSecundario = { name: 'Azul', hex: '#2F5FA8' };
  const zonas = (lista: Record<string, ZonaDeColor>) => new Map(Object.entries(lista));
  /** Una remera verde con letras que ya tiene la tela y el subtipo: solo le falta la zona de sus colores. */
  const REMERA: NewGarment = { ...CAMPERA, subtipo: 'remera', material: 'algodon', photoRef: 'verde.jpg', secondaryColors: [ROJO, AZUL] };

  it('se completa sin cambiar los colores, el corte ni nada más; una zona que ya estaba no se pregunta ni se pisa', async () => {
    const { repository, update, completar, detallar, caso, correr } = montar({
      'verde.jpg': ok({ ...DE_CUERO, zonas: zonas({ Rojo: 'detalle', Azul: 'grande', Verde: 'grande' }) }),
    });
    const remera = await repository.add({ ...REMERA, secondaryColors: [ROJO, { ...AZUL, zona: 'detalle' }] });
    await expect(caso.pendientes()).resolves.toBe(1);
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 1, faltan: 0 });
    expect(detallar.mock.calls).toEqual([['verde.jpg', 'arriba', ['Rojo']]]);
    await expect(repository.getById(remera.id)).resolves.toEqual({
      ...remera,
      secondaryColors: [{ ...ROJO, zona: 'detalle' }, { ...AZUL, zona: 'detalle' }],
    });
    expect(update).not.toHaveBeenCalled();
    expect(completar).not.toHaveBeenCalled();
  });

  it('una prenda lisa no la necesita', async () => {
    const { repository, caso } = montar();
    await repository.add({ ...REMERA, secondaryColors: [] });
    await expect(caso.pendientes()).resolves.toBe(0);
  });

  it('si no se distingue no se vuelve a preguntar, hasta que cambie la foto o se sume otro color', async () => {
    const { repository, detallar, sinDetalle, caso, correr } = montar({ 'verde.jpg': ok({ zonas: zonas({ Azul: 'detalle' }) }) });
    const { id } = await repository.add(REMERA);
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 1, faltan: 0 });
    await expect(caso.pendientes()).resolves.toBe(0);
    expect(sinDetalle.agregar).not.toHaveBeenCalled(); // la tela y el subtipo ya estaban
    expect(detallar).toHaveBeenCalledTimes(1);

    await repository.update(id, { ...REMERA, photoRef: 'otra.jpg' });
    await expect(caso.pendientes()).resolves.toBe(1);
    await repository.update(id, { ...REMERA, secondaryColors: [ROJO, { name: 'Blanco', hex: '#EDEAE4' }] });
    await expect(caso.pendientes()).resolves.toBe(1);
  });

  it('espejar la foto no la deja pendiente de nuevo: lo que no se distinguió sigue sin distinguirse', async () => {
    const { repository, detallar, caso, correr } = montar({ 'verde.jpg': ok({}) });
    const { id } = await repository.add({ ...REMERA, material: undefined });
    await correr();
    const espejada = await repository.update(id, { ...REMERA, material: undefined, photoRef: 'espejada.jpg' });
    await caso.fotoOrientada(espejada, 'verde.jpg');
    await expect(caso.pendientes()).resolves.toBe(0);

    // Lo anotado era de otra foto: no dice nada de esta.
    const nueva = await repository.update(id, { ...REMERA, material: undefined, photoRef: 'nueva.jpg' });
    await caso.fotoOrientada(nueva, 'otra.jpg');
    await expect(caso.pendientes()).resolves.toBe(1);
    expect(detallar).toHaveBeenCalledTimes(1);
  });

  it('si el teléfono no deja leer lo anotado, espejar no falla', async () => {
    const { sinDetalle, caso } = montar();
    sinDetalle.getAll = () => Promise.reject(new Error('sin espacio'));
    await expect(caso.fotoOrientada({ id: 'a', photoRef: 'espejada.jpg' }, 'verde.jpg')).resolves.toBeUndefined();
  });

  it('una foto donde ya no se había distinguido la tela vuelve a estar pendiente por sus colores', async () => {
    const { repository, sinDetalle, caso } = montar();
    const { id } = await repository.add({ ...REMERA, material: undefined });
    await sinDetalle.agregar(id, 'verde.jpg'); // de antes de que existiera la zona
    await expect(caso.pendientes()).resolves.toBe(1);
  });

  it('un color que la persona carga mientras la IA mira queda como está y pendiente', async () => {
    const ids: string[] = [];
    const BLANCO: ColorSecundario = { name: 'Blanco', hex: '#EDEAE4' };
    const { repository, caso, correr } = montar({
      'verde.jpg': async () => {
        await repository.update(ids[0], { ...REMERA, secondaryColors: [ROJO, BLANCO] });
        return ok({ zonas: zonas({ Rojo: 'detalle', Azul: 'detalle' }) });
      },
    });
    ids.push((await repository.add(REMERA)).id);
    await correr();
    await expect(repository.getById(ids[0])).resolves.toMatchObject({ secondaryColors: [{ ...ROJO, zona: 'detalle' }, BLANCO] });
    expect((await repository.getById(ids[0]))?.secondaryColors[1].zona).toBeUndefined();
    await expect(caso.pendientes()).resolves.toBe(1);
  });
});

describe('qué cuenta como pendiente', () => {
  it('las que tienen foto y les falta algún dato', async () => {
    const { repository, caso } = montar();
    await repository.add({ ...CAMPERA, photoRef: null });
    await repository.add({ ...CAMPERA, subtipo: 'blazer', material: 'lana' });
    await expect(caso.pendientes()).resolves.toBe(0);
    await repository.add({ ...CAMPERA, subtipo: 'blazer' });
    await repository.add(CAMPERA);
    await expect(caso.pendientes()).resolves.toBe(2);
  });

  it('una foto que no se distingue no se vuelve a mirar, hasta que cambie', async () => {
    const { repository, detallar, cargar, correr, caso } = montar({ 'a.jpg': ok({}), 'b.jpg': ok({ material: 'cuero' }) });
    const ids = await cargar('a.jpg', 'b.jpg');
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 1, faltan: 0 });
    await expect(repository.getById(ids['b.jpg'])).resolves.toMatchObject({ material: 'cuero', subtipo: undefined });
    await expect(caso.pendientes()).resolves.toBe(0);
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 0, faltan: 0 });
    expect(detallar).toHaveBeenCalledTimes(2);

    await repository.update(ids['a.jpg'], { ...CAMPERA, photoRef: 'nueva.jpg' });
    await expect(caso.pendientes()).resolves.toBe(1);
    await expect(correr()).resolves.toMatchObject({ completadas: 1, faltan: 0 });
  });

  it('un subtipo de otra categoría es como no distinguirlo', async () => {
    const { repository, cargar, correr } = montar({ 'a.jpg': ok({ subtipo: 'jogger' }) });
    const ids = await cargar('a.jpg');
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 0, faltan: 0 });
    expect((await repository.getById(ids['a.jpg']))?.subtipo).toBeUndefined();
  });

  it('ninguna si la base no guarda el detalle: no se lee ni se mira nada', async () => {
    const { repository, detallar, cargar, correr, caso, avances } = montar();
    await cargar('a.jpg');
    jest.spyOn(repository, 'guardaDetalle').mockResolvedValue(false);
    const leer = jest.spyOn(repository, 'getAll');
    await expect(caso.pendientes()).resolves.toBe(0);
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 0, faltan: 0 });
    expect(avances).toEqual([{ van: 0, total: 0 }]);
    expect(leer).not.toHaveBeenCalled();
    expect(detallar).not.toHaveBeenCalled();
  });
});

describe('la vuelta', () => {
  it('va de a una y avisa cómo viene', async () => {
    let enCurso = 0;
    let aLaVez = 0;
    const lenta = async () => {
      aLaVez = Math.max(aLaVez, ++enCurso);
      await new Promise((resolver) => setTimeout(resolver, 1));
      enCurso -= 1;
      return ok(DE_CUERO);
    };
    const { cargar, correr, avances } = montar({ 'a.jpg': lenta, 'b.jpg': lenta, 'c.jpg': lenta });
    await cargar('a.jpg', 'b.jpg', 'c.jpg');
    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 3, faltan: 0 });
    expect(avances).toEqual([0, 1, 2, 3].map((van) => ({ van, total: 3 })));
    expect(aLaVez).toBe(1);
  });

  it('se puede cortar y seguir después: lo que ya había contestado la IA se guarda', async () => {
    let sigue = true;
    const { repository, detallar, cargar, correr, caso } = montar({
      'b.jpg': async () => {
        sigue = false; // corta mientras la IA mira la segunda
        return ok(DE_CUERO);
      },
    });
    const ids = await cargar('a.jpg', 'b.jpg', 'c.jpg');
    await expect(correr(() => sigue)).resolves.toEqual({ motivo: 'cortado', completadas: 2, faltan: 1 });
    await expect(repository.getById(ids['b.jpg'])).resolves.toMatchObject(DE_CUERO);
    await expect(caso.pendientes()).resolves.toBe(1);

    await expect(correr()).resolves.toEqual({ motivo: 'listo', completadas: 1, faltan: 0 });
    expect(detallar.mock.calls.map(([foto]) => foto)).toEqual(['c.jpg', 'b.jpg', 'a.jpg']); // ninguna dos veces
  });

  it('si ya se cortó, no mira ninguna', async () => {
    const { detallar, cargar, correr } = montar();
    await cargar('a.jpg');
    await expect(correr(() => false)).resolves.toEqual({ motivo: 'cortado', completadas: 0, faltan: 1 });
    expect(detallar).not.toHaveBeenCalled();
  });

  it('con la IA saturada corta ahí, sin dar por mirada la prenda', async () => {
    const { detallar, sinDetalle, cargar, correr, caso } = montar({ 'b.jpg': { status: 'saturated' } });
    await cargar('a.jpg', 'b.jpg', 'c.jpg');
    await expect(correr()).resolves.toEqual({ motivo: 'saturada', completadas: 1, faltan: 2 });
    expect(detallar).toHaveBeenCalledTimes(2);
    expect(sinDetalle.agregar).not.toHaveBeenCalled();
    await expect(caso.pendientes()).resolves.toBe(2);
  });

  it('una falla suelta no corta; dos seguidas, sí', async () => {
    const failed: DetalleResult = { status: 'failed' };
    const suelta = montar({ 'b.jpg': failed, 'd.jpg': failed });
    await suelta.cargar('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg');
    await expect(suelta.correr()).resolves.toEqual({ motivo: 'listo', completadas: 2, faltan: 2 });
    expect(suelta.avances.at(-1)).toEqual({ van: 4, total: 4 });
    await expect(suelta.caso.pendientes()).resolves.toBe(2);

    const seguidas = montar({ 'b.jpg': failed, 'c.jpg': failed });
    await seguidas.cargar('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg');
    await expect(seguidas.correr()).resolves.toEqual({ motivo: 'falla', completadas: 1, faltan: 3 });
    expect(seguidas.detallar).toHaveBeenCalledTimes(3);
  });

  it('dos fotos rotas no traban al resto: en la vuelta siguiente van al final', async () => {
    const failed: DetalleResult = { status: 'failed' };
    const { detallar, cargar, correr } = montar({ 'c.jpg': failed, 'd.jpg': failed });
    await cargar('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg');
    await expect(correr()).resolves.toEqual({ motivo: 'falla', completadas: 0, faltan: 4 });
    await expect(correr()).resolves.toEqual({ motivo: 'falla', completadas: 2, faltan: 2 });
    expect(detallar.mock.calls.map(([foto]) => foto)).toEqual(['d.jpg', 'c.jpg', 'b.jpg', 'a.jpg', 'd.jpg', 'c.jpg']);
  });

  it('si la única que había no se pudo mirar, es una falla', async () => {
    const { cargar, correr } = montar({ 'a.jpg': { status: 'failed' } });
    await cargar('a.jpg');
    await expect(correr()).resolves.toEqual({ motivo: 'falla', completadas: 0, faltan: 1 });
  });

  it('si la persona cortó y encima falló, para ella está cortado', async () => {
    let sigue = true;
    const { cargar, correr } = montar({
      'b.jpg': async () => {
        sigue = false;
        return { status: 'saturated' };
      },
    });
    await cargar('a.jpg', 'b.jpg');
    await expect(correr(() => sigue)).resolves.toEqual({ motivo: 'cortado', completadas: 0, faltan: 2 });
  });

  it('una foto sin dirección para verla es una falla, no una foto que no se distingue', async () => {
    const { repository, detallar, sinDetalle, cargar, correr } = montar();
    await cargar('a.jpg');
    const leer = repository.getById.bind(repository);
    jest.spyOn(repository, 'getById').mockImplementation(async (id) => ({ ...(await leer(id))!, imageUri: null }));
    await expect(correr()).resolves.toMatchObject({ motivo: 'falla', faltan: 1 });
    expect(detallar).not.toHaveBeenCalled();
    expect(sinDetalle.agregar).not.toHaveBeenCalled();
  });

  it('si no se puede leer o guardar, es una falla y no lanza; lo que quedaba sigue pendiente', async () => {
    const { repository, completar, cargar, correr, caso } = montar();
    await cargar('a.jpg', 'b.jpg');
    completar.mockRejectedValueOnce(new Error('sin red'));
    await expect(correr()).resolves.toEqual({ motivo: 'falla', completadas: 0, faltan: 2 });
    jest.spyOn(repository, 'getAll').mockRejectedValueOnce(new Error('sin red'));
    await expect(correr()).resolves.toEqual({ motivo: 'falla', completadas: 0, faltan: 2 });
    jest.spyOn(repository, 'guardaDetalle').mockRejectedValueOnce(new Error('sin red'));
    await expect(caso.pendientes()).rejects.toThrow('sin red');
  });

  it('dos a la vez no corren: la segunda espera y mira solo lo que haya quedado', async () => {
    const { detallar, cargar, correr } = montar();
    await cargar('a.jpg', 'b.jpg');
    let sigue = true;
    const primera = correr(() => sigue);
    detallar.mockImplementationOnce(async () => {
      sigue = false;
      return ok(DE_CUERO);
    });
    await expect(Promise.all([primera, correr()])).resolves.toEqual([
      { motivo: 'cortado', completadas: 1, faltan: 1 },
      { motivo: 'listo', completadas: 1, faltan: 0 },
    ]);
    expect(detallar.mock.calls.map(([foto]) => foto)).toEqual(['b.jpg', 'a.jpg']);
  });
});

it('ante cualquier duda, el detalle no se puede guardar', async () => {
  const con = (guardaDetalle: () => Promise<boolean>) => new SePuedeGuardarDetalle({ guardaDetalle }).execute();
  await expect(con(async () => true)).resolves.toBe(true);
  await expect(con(async () => false)).resolves.toBe(false);
  await expect(con(() => Promise.reject(new Error('sin red')))).resolves.toBe(false);
});
