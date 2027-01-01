import AsyncStorage from '@react-native-async-storage/async-storage';
import { AsyncStorageFotosSinDetalleRepository } from '../../data/repositories/AsyncStorageFotosSinDetalleRepository';
import { AsyncStorageSavedOutfitRepository } from '../../data/repositories/AsyncStorageSavedOutfitRepository';
import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { Garment, NewGarment } from '../entities/Garment';
import type { SavedOutfit } from '../entities/SavedOutfit';
import type { PuntaResult } from '../services/CategoryDetector';
import type { Orientacion, Punta } from '../services/orientacion';
import { AcomodarCalzado, type AvanceDeCalzado } from './AcomodarCalzado';
import { OrientacionDelCalzado } from './OrientacionDelCalzado';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);
beforeEach(() => AsyncStorage.clear());

const ana = async () => 'ana';
/** Una zapatilla vieja: sin tipo, formalidad, subtipo ni material. */
const ZAPATILLA: NewGarment = {
  name: 'Zapatillas de siempre',
  category: 'calzado',
  colorHex: '#EDEAE4',
  colorName: 'Blanco',
  secondaryColors: [],
  seasons: ['verano', 'entretiempo'],
  sporty: true,
  classic: false,
  photoRef: 'zapatilla.jpg',
};
const apunta = (punta: Punta | null): PuntaResult => ({ status: 'ok', punta });
type Respuesta = PuntaResult | (() => Promise<PuntaResult>);

/** Un placard de memoria, una IA que contesta por foto (si no se dice otra cosa, a la izquierda) y lo anotado en el teléfono. */
function montar(respuestas: Record<string, Respuesta> = {}) {
  const repository = new InMemoryGarmentRepository(ana);
  const mirarPunta = jest.fn(async (foto: string): Promise<PuntaResult> => {
    const respuesta = respuestas[foto] ?? apunta('izquierda');
    return typeof respuesta === 'function' ? respuesta() : respuesta;
  });
  const orientar = jest.fn(async (foto: string, _orientacion: Orientacion) => `espejada-${foto}`);
  const photos = { save: jest.fn(async (uri: string, _espejada?: boolean) => `subida-${uri}`), remove: jest.fn(async (_ref: string) => undefined) };
  const orientacion = new OrientacionDelCalzado(new AsyncStorageFotosSinDetalleRepository(ana, 'calzadoAcomodado'));
  const fotoOrientada = jest.fn(async (_prenda: Pick<Garment, 'id' | 'photoRef'>, _anterior: string) => undefined);
  const caso = new AcomodarCalzado(repository, { mirarPunta }, { orientar }, photos, orientacion, { fotoOrientada });
  const avances: AvanceDeCalzado[] = [];
  return {
    repository,
    mirarPunta,
    orientar,
    photos,
    orientacion,
    fotoOrientada,
    caso,
    avances,
    /** Carga un calzado por foto. Se revisan desde el último, que es el más nuevo. */
    cargar: async (...fotos: string[]) => {
      const ids: Record<string, string> = {};
      for (const foto of fotos) ids[foto] = (await repository.add({ ...ZAPATILLA, photoRef: foto })).id;
      return ids;
    },
    revisar: async (sigue: () => boolean = () => true) => {
      const { paraDarVuelta, ...resto } = await caso.revisar({ sigue, onAvance: (avance) => avances.push(avance) });
      return { ...resto, fotos: paraDarVuelta.map(({ photoRef }) => photoRef), paraDarVuelta };
    },
    darVuelta: (marcadas: readonly Garment[], desmarcadas: readonly Garment[] = []) =>
      caso.darVuelta(marcadas, desmarcadas, (avance) => avances.push(avance)),
    miradas: () => mirarPunta.mock.calls.map(([foto]) => foto),
  };
}

describe('revisar', () => {
  it('ofrece los que apuntan a la izquierda; a la derecha o no se sabe, no. Ninguna foto cambia', async () => {
    const { repository, photos, orientar, caso, avances, cargar, revisar } = montar({ 'der.jpg': apunta('derecha'), 'arriba.jpg': apunta(null) });
    await cargar('izq.jpg', 'der.jpg', 'arriba.jpg');
    const antes = await repository.getAll();
    await expect(revisar()).resolves.toMatchObject({ motivo: 'listo', fotos: ['izq.jpg'], faltan: 0 });
    expect(avances).toEqual([0, 1, 2, 3].map((van) => ({ van, total: 3 })));
    await expect(repository.getAll()).resolves.toEqual(antes);
    expect(orientar).not.toHaveBeenCalled();
    expect(photos.save).not.toHaveBeenCalled();
    await expect(caso.pendientes()).resolves.toBe(1); // hasta que la persona confirme, sigue pendiente
  });

  it('cuenta solo el calzado con foto; el viejo sin nada anotado queda pendiente y se ve igual', async () => {
    const { repository, caso, mirarPunta, revisar } = montar();
    const vieja = await repository.add(ZAPATILLA);
    await repository.add({ ...ZAPATILLA, photoRef: null });
    await repository.add({ ...ZAPATILLA, category: 'arriba', photoRef: 'campera.jpg' });
    await expect(caso.pendientes()).resolves.toBe(1);
    await expect(repository.getById(vieja.id)).resolves.toEqual({ ...ZAPATILLA, id: vieja.id, createdAt: vieja.createdAt, imageUri: 'zapatilla.jpg' });
    await expect(revisar()).resolves.toMatchObject({ paraDarVuelta: [vieja] });
    expect(mirarPunta).toHaveBeenCalledTimes(1);
  });

  it('una foto acomodada no se vuelve a mirar, pero otra foto de la misma prenda sí', async () => {
    const { repository, caso, cargar, revisar, miradas } = montar({ 'der.jpg': apunta('derecha') });
    const { 'der.jpg': id } = await cargar('der.jpg');
    await revisar();
    await expect(caso.pendientes()).resolves.toBe(0);
    await repository.update(id, { ...ZAPATILLA, photoRef: 'otra.jpg' });
    await expect(caso.pendientes()).resolves.toBe(1);
    await expect(revisar()).resolves.toMatchObject({ fotos: ['otra.jpg'] });
    expect(miradas()).toEqual(['der.jpg', 'otra.jpg']);
  });

  it('si se corta devuelve los que ya encontró, y después no le pregunta de nuevo a la IA por ellos', async () => {
    let sigue = true;
    const { cargar, revisar, miradas } = montar({
      'b.jpg': async () => {
        sigue = false; // corta mientras la IA mira la segunda
        return apunta('izquierda');
      },
      'a.jpg': { status: 'saturated' },
    });
    await cargar('a.jpg', 'b.jpg', 'c.jpg');
    await expect(revisar(() => sigue)).resolves.toMatchObject({ motivo: 'cortado', fotos: ['c.jpg', 'b.jpg'], faltan: 1 });
    // Van primero: aunque la IA no dé más, se ofrecen igual.
    await cargar('d.jpg');
    await expect(revisar()).resolves.toMatchObject({ motivo: 'saturada', fotos: ['c.jpg', 'b.jpg', 'd.jpg'], faltan: 1 });
    expect(miradas()).toEqual(['c.jpg', 'b.jpg', 'd.jpg', 'a.jpg']);
  });

  it('una falla suelta no corta y dos seguidas sí; en la vuelta siguiente van al final', async () => {
    const failed: PuntaResult = { status: 'failed' };
    const suelta = montar({ 'b.jpg': failed });
    await suelta.cargar('a.jpg', 'b.jpg', 'c.jpg');
    await expect(suelta.revisar()).resolves.toMatchObject({ motivo: 'listo', fotos: ['c.jpg', 'a.jpg'], faltan: 1 });

    const seguidas = montar({ 'c.jpg': failed, 'd.jpg': failed });
    await seguidas.cargar('a.jpg', 'b.jpg', 'c.jpg', 'd.jpg');
    await expect(seguidas.revisar()).resolves.toMatchObject({ motivo: 'falla', fotos: [], faltan: 4 });
    await expect(seguidas.revisar()).resolves.toMatchObject({ motivo: 'falla', fotos: ['b.jpg', 'a.jpg'], faltan: 2 });
    expect(seguidas.miradas()).toEqual(['d.jpg', 'c.jpg', 'b.jpg', 'a.jpg', 'd.jpg', 'c.jpg']);
  });

  it('si la persona cortó y encima falló, para ella está cortado', async () => {
    let sigue = true;
    const { cargar, revisar } = montar({
      'a.jpg': async () => {
        sigue = false;
        return { status: 'failed' };
      },
    });
    await cargar('a.jpg');
    await expect(revisar(() => sigue)).resolves.toMatchObject({ motivo: 'cortado', faltan: 1 });
  });

  it('lo que cambió mientras la IA miraba no se ofrece', async () => {
    const ids: Record<string, string> = {};
    const { repository, orientacion, caso, cargar, revisar } = montar({
      'otraFoto.jpg': async () => {
        await repository.update(ids['otraFoto.jpg'], { ...ZAPATILLA, photoRef: 'nueva.jpg' });
        return apunta('izquierda');
      },
      'borrada.jpg': async () => {
        await repository.remove(ids['borrada.jpg']);
        return apunta('izquierda');
      },
      'dijoQueNo.jpg': async () => {
        await orientacion.anotarQueNo(ids['dijoQueNo.jpg']);
        return apunta('izquierda');
      },
      'movida.jpg': async () => {
        await repository.update(ids['movida.jpg'], { ...ZAPATILLA, category: 'arriba', photoRef: 'movida.jpg' });
        return apunta('derecha');
      },
    });
    Object.assign(ids, await cargar('otraFoto.jpg', 'borrada.jpg', 'dijoQueNo.jpg', 'movida.jpg'));
    await expect(revisar()).resolves.toMatchObject({ motivo: 'listo', fotos: [], faltan: 1 });
    await expect(caso.pendientes()).resolves.toBe(1); // la de la foto nueva, que todavía nadie miró
  });

  it('una foto sin dirección para verla es una falla, no una que no se sabe', async () => {
    const { repository, caso, mirarPunta, cargar, revisar } = montar();
    await cargar('a.jpg');
    const leer = repository.getById.bind(repository);
    jest.spyOn(repository, 'getById').mockImplementation(async (id) => ({ ...(await leer(id))!, imageUri: null }));
    await expect(revisar()).resolves.toMatchObject({ motivo: 'falla', faltan: 1 });
    expect(mirarPunta).not.toHaveBeenCalled();
    await expect(caso.pendientes()).resolves.toBe(1);
  });

  it('si no se puede leer el placard no lanza, y contar los pendientes sí', async () => {
    const { repository, caso, cargar, revisar } = montar();
    await cargar('a.jpg');
    await caso.pendientes();
    jest.spyOn(repository, 'getAll').mockRejectedValue(new Error('sin red'));
    await expect(revisar()).resolves.toMatchObject({ motivo: 'falla', fotos: [], faltan: 1 });
    await expect(caso.pendientes()).rejects.toThrow('sin red');
  });

  it('dos vueltas a la vez no corren: la segunda espera a la primera', async () => {
    const { cargar, revisar, miradas } = montar({ 'a.jpg': apunta('derecha') });
    await cargar('a.jpg', 'b.jpg');
    const [primera, segunda] = await Promise.all([revisar(), revisar()]);
    expect([primera.fotos, segunda.fotos]).toEqual([['b.jpg'], ['b.jpg']]);
    expect(miradas()).toEqual(['b.jpg', 'a.jpg']);
  });
});

describe('dar vuelta', () => {
  it('cambia solo la foto: ni los colores, ni el tipo, ni el id, y los outfits guardados siguen igual', async () => {
    const { repository, orientar, caso, cargar, revisar, darVuelta } = montar();
    const completa = await repository.add({
      ...ZAPATILLA,
      secondaryColors: [{ name: 'Rojo', hex: '#C0392B', zona: 'detalle' }],
      calzadoTipo: 'gruesa',
      estampado: 'grafico',
      formalidad: 'deportivo',
      subtipo: 'zapatilla',
      material: 'lona',
      photoRef: 'completa.jpg',
    });
    const { 'vieja.jpg': vieja } = await cargar('vieja.jpg');
    const antes = await repository.getAll();
    const guardados = new AsyncStorageSavedOutfitRepository(ana);
    const outfit: SavedOutfit = { id: 'look', garmentIds: ['remera', 'jean', completa.id], styleId: null, title: 'Rojo con neutros' };
    await guardados.setAll([outfit]);

    await expect(darVuelta((await revisar()).paraDarVuelta)).resolves.toEqual({ dadas: [vieja, completa.id], fallaron: [] });

    const nueva = { photoRef: 'subida-espejada-completa.jpg', imageUri: 'subida-espejada-completa.jpg' };
    const despues = await repository.getAll();
    expect(despues.find(({ id }) => id === completa.id)).toEqual({ ...completa, ...nueva });
    const sinLaFoto = ({ photoRef: _photoRef, imageUri: _imageUri, ...ficha }: Garment) => ficha;
    expect(despues.map(sinLaFoto)).toEqual(antes.map(sinLaFoto));
    await expect(guardados.getAll()).resolves.toEqual([outfit]);
    expect(orientar.mock.calls).toContainEqual(['completa.jpg', { espejada: true, giros: 0 }]);
    await expect(caso.pendientes()).resolves.toBe(0);
  });

  it('la desmarcada conserva su foto y no se vuelve a ofrecer nunca, tampoco con otra foto', async () => {
    const { repository, photos, caso, avances, cargar, revisar, darVuelta } = montar();
    const ids = await cargar('si.jpg', 'no.jpg');
    const [no, si] = (await revisar()).paraDarVuelta;
    avances.length = 0;
    await expect(darVuelta([si], [no])).resolves.toEqual({ dadas: [ids['si.jpg']], fallaron: [] });
    expect(avances).toEqual([{ van: 0, total: 1 }, { van: 1, total: 1 }]);
    await expect(repository.getById(no.id)).resolves.toEqual(no);
    expect(photos.save.mock.calls).toEqual([['espejada-si.jpg', true]]);
    await repository.update(no.id, { ...ZAPATILLA, photoRef: 'otra.jpg' });
    await expect(caso.pendientes()).resolves.toBe(0);
    await expect(revisar()).resolves.toMatchObject({ motivo: 'listo', fotos: [], faltan: 0 });
  });

  it('la que la persona deshizo en la ficha tampoco, ni después de reabrir la app', async () => {
    const { repository, orientacion, cargar } = montar();
    const { 'a.jpg': id } = await cargar('a.jpg');
    await orientacion.anotarQueNo(id);
    await repository.update(id, { ...ZAPATILLA, photoRef: 'b.jpg' });
    const reabierta = new OrientacionDelCalzado(new AsyncStorageFotosSinDetalleRepository(ana, 'calzadoAcomodado'));
    const sinUsar = { mirarPunta: jest.fn(), orientar: jest.fn(), save: jest.fn(), remove: jest.fn(), fotoOrientada: jest.fn() };
    const caso = new AcomodarCalzado(repository, sinUsar, sinUsar, sinUsar, reabierta, sinUsar);
    await expect(caso.pendientes()).resolves.toBe(0);
  });

  it('si una falla conserva su foto, sigue pendiente y las demás se dan vuelta igual', async () => {
    const { repository, photos, orientar, fotoOrientada, caso, cargar, revisar, darVuelta, miradas } = montar();
    const ids = await cargar('a.jpg', 'sinSubir.jpg', 'sinEditar.jpg', 'd.jpg');
    const { paraDarVuelta } = await revisar();
    orientar.mockImplementation(async (foto) => (foto === 'sinEditar.jpg' ? Promise.reject(new Error('dañada')) : `espejada-${foto}`));
    photos.save.mockImplementation(async (uri) => (uri.includes('sinSubir') ? Promise.reject(new Error('sin red')) : `subida-${uri}`));
    await expect(darVuelta(paraDarVuelta)).resolves.toEqual({
      dadas: [ids['d.jpg'], ids['a.jpg']],
      fallaron: [ids['sinEditar.jpg'], ids['sinSubir.jpg']],
    });
    for (const foto of ['sinEditar.jpg', 'sinSubir.jpg']) await expect(repository.getById(ids[foto])).resolves.toMatchObject({ photoRef: foto });
    expect(photos.remove.mock.calls).toEqual([['d.jpg'], ['a.jpg']]);
    // Solo las que cambiaron avisan que es la misma prenda en otro archivo: "Completar datos" no las vuelve a mirar.
    expect(fotoOrientada.mock.calls.map(([{ id, photoRef }, anterior]) => [id, photoRef, anterior])).toEqual([
      [ids['d.jpg'], 'subida-espejada-d.jpg', 'd.jpg'],
      [ids['a.jpg'], 'subida-espejada-a.jpg', 'a.jpg'],
    ]);
    await expect(caso.pendientes()).resolves.toBe(2);
    await expect(revisar()).resolves.toMatchObject({ fotos: ['sinEditar.jpg', 'sinSubir.jpg'] });
    expect(miradas()).toHaveLength(4); // para reintentar no hace falta preguntarle de nuevo a la IA
  });

  it('la foto queda marcada como espejada; dar vuelta una que ya lo estaba la deja como se sacó', async () => {
    const { photos, caso, cargar, repository } = montar();
    await cargar('una.jpg', 'otra-espejada.jpg');
    await caso.darVuelta(await repository.getAll(), [], () => undefined);
    expect(Object.fromEntries(photos.save.mock.calls)).toEqual({ 'espejada-una.jpg': true, 'espejada-otra-espejada.jpg': false });
  });

  it('si mientras tanto cambió de foto o se borró, no se toca ni cuenta como falla', async () => {
    const { repository, photos, orientar, cargar, revisar, darVuelta } = montar();
    const ids = await cargar('borrada.jpg', 'cambiada.jpg', 'enElMedio.jpg');
    const { paraDarVuelta } = await revisar();
    await repository.remove(ids['borrada.jpg']);
    await repository.update(ids['cambiada.jpg'], { ...ZAPATILLA, photoRef: 'nueva.jpg' });
    orientar.mockImplementation(async (foto) => {
      await repository.update(ids['enElMedio.jpg'], { ...ZAPATILLA, photoRef: 'deLaPersona.jpg' });
      return `espejada-${foto}`;
    });
    await expect(darVuelta(paraDarVuelta)).resolves.toEqual({ dadas: [], fallaron: [] });
    await expect(repository.getById(ids['cambiada.jpg'])).resolves.toMatchObject({ photoRef: 'nueva.jpg' });
    await expect(repository.getById(ids['enElMedio.jpg'])).resolves.toMatchObject({ photoRef: 'deLaPersona.jpg' });
    expect(photos.save.mock.calls).toEqual([['espejada-enElMedio.jpg', true]]); // la única que se llegó a subir, y se borró
    expect(photos.remove).toHaveBeenCalledWith('subida-espejada-enElMedio.jpg');
  });

  it('si tocaron "Deshacer" en su ficha antes de que le toque, queda como está aunque estuviera marcada', async () => {
    const { repository, photos, orientacion, cargar, revisar, darVuelta } = montar();
    const ids = await cargar('a.jpg', 'deshecha.jpg');
    const { paraDarVuelta } = await revisar();
    await orientacion.anotarQueNo(ids['deshecha.jpg']);
    await expect(darVuelta(paraDarVuelta)).resolves.toEqual({ dadas: [ids['a.jpg']], fallaron: [] });
    await expect(repository.getById(ids['deshecha.jpg'])).resolves.toMatchObject({ photoRef: 'deshecha.jpg' });
    expect(photos.save).toHaveBeenCalledTimes(1);
  });

  it('confirmar dos veces no la da vuelta de nuevo', async () => {
    const { orientar, cargar, revisar, darVuelta } = montar();
    await cargar('a.jpg');
    const { paraDarVuelta } = await revisar();
    const [primera, segunda] = await Promise.all([darVuelta(paraDarVuelta), darVuelta(paraDarVuelta)]);
    expect([primera.dadas.length, segunda.dadas.length]).toEqual([1, 0]);
    expect(orientar).toHaveBeenCalledTimes(1);
  });
});
