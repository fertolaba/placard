import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import { AddGarment } from './AddGarment';
import { AddGarmentWithPhoto, type GarmentDraft } from './AddGarmentWithPhoto';
import { UpdateGarment, type GarmentEdit } from './UpdateGarment';

const BORRADOR: GarmentDraft = {
  name: 'Campera negra',
  category: 'arriba',
  colorHex: '#26262B',
  colorName: 'Negro',
  secondaryColors: [],
  seasons: ['invierno'],
  sporty: false,
  classic: false,
  photoUri: null,
};

it('al cargar y al editar, el subtipo y el material llegan a la base; cambiar de categoría descarta solo el subtipo', async () => {
  const repository = new InMemoryGarmentRepository(async () => 'ana');
  const photos = { save: async (uri: string) => uri, remove: async () => undefined };
  const { photoUri: _photoUri, ...campos } = BORRADOR;

  const { id } = await new AddGarmentWithPhoto(new AddGarment(repository), photos, repository).execute({ ...BORRADOR, subtipo: 'campera_de_cuero', material: 'cuero' });
  await expect(repository.getById(id)).resolves.toMatchObject({ subtipo: 'campera_de_cuero', material: 'cuero' });

  const editar = new UpdateGarment(repository, photos);
  await editar.execute({ ...campos, id, subtipo: 'blazer', material: 'lana', detalleAlAbrir: { subtipo: 'campera_de_cuero', material: 'cuero' }, newPhotoUri: null });
  await expect(repository.getById(id)).resolves.toMatchObject({ subtipo: 'blazer', material: 'lana' });

  await editar.execute({ ...campos, id, category: 'top', subtipo: 'blazer', material: 'lana', detalleAlAbrir: { subtipo: 'blazer', material: 'lana' }, newPhotoUri: null });
  const movida = await repository.getById(id);
  expect([movida?.subtipo, movida?.material]).toEqual([undefined, 'lana']);
});

describe('una ficha abierta desde antes de "Completar datos de mis prendas"', () => {
  const abrir = async () => {
    const repository = new InMemoryGarmentRepository(async () => 'ana');
    const { photoUri: _photoUri, ...campos } = BORRADOR;
    const { id } = await repository.add({ ...campos, photoRef: 'campera.jpg' });
    await repository.completarDetalle(id, 'arriba', { subtipo: 'campera_de_cuero', material: 'cuero' }); // con la ficha ya abierta
    const editar = new UpdateGarment(repository, { save: async (uri) => uri, remove: async () => undefined });
    const guardar = (cambios: Partial<GarmentEdit>) => editar.execute({ ...campos, id, detalleAlAbrir: {}, newPhotoUri: null, ...cambios });
    return { guardar, repository, id };
  };

  it('al guardar otro cambio no borra lo que se completó', async () => {
    const { guardar } = await abrir();
    await expect(guardar({ name: 'La de Berlín' })).resolves.toMatchObject({ name: 'La de Berlín', subtipo: 'campera_de_cuero', material: 'cuero' });
  });

  it('si mientras tanto se reconoció el modelo, guardar otro cambio no pisa el nombre; uno escrito en la ficha gana', async () => {
    const { guardar, repository, id } = await abrir();
    const alAbrir = { name: BORRADOR.name, nombreAlAbrir: BORRADOR.name };
    await repository.cambiarNombre(id, 'Nike SB Dunk Low Rodeo', BORRADOR.name);
    await expect(guardar({ ...alAbrir, material: 'gamuza' })).resolves.toMatchObject({ name: 'Nike SB Dunk Low Rodeo', material: 'gamuza' });
    await expect(guardar({ ...alAbrir, name: 'Las marrones' })).resolves.toMatchObject({ name: 'Las marrones' });
  });

  it('tampoco lo pisa si el nombre nuevo llega justo cuando se está guardando', async () => {
    const { guardar, repository, id } = await abrir();
    const leer = repository.getById.bind(repository);
    jest.spyOn(repository, 'getById').mockImplementationOnce(async (cual) => {
      const leida = await leer(cual);
      await repository.cambiarNombre(id, 'Nike SB Dunk Low Rodeo', BORRADOR.name);
      return leida;
    });
    await expect(guardar({ nombreAlAbrir: BORRADOR.name, material: 'gamuza' })).resolves.toMatchObject({ name: 'Nike SB Dunk Low Rodeo', material: 'gamuza' });
  });

  it('lo que la persona eligió en la ficha gana, y lo que quitó queda vacío', async () => {
    const { guardar } = await abrir();
    await expect(guardar({ material: 'gamuza' })).resolves.toMatchObject({ subtipo: 'campera_de_cuero', material: 'gamuza' });
    const quitado = await guardar({ material: undefined, detalleAlAbrir: { subtipo: undefined, material: 'gamuza' } });
    expect([quitado.subtipo, quitado.material]).toEqual(['campera_de_cuero', undefined]);
  });

  it('un color que sigue estando conserva su zona; uno nuevo queda sin zona', async () => {
    const repository = new InMemoryGarmentRepository(async () => 'ana');
    const { photoUri: _photoUri, ...campos } = BORRADOR;
    const [rojo, azul, blanco] = [['Rojo', '#C0392B'], ['Azul', '#2F5FA8'], ['Blanco', '#EDEAE4']].map(([name, hex]) => ({ name, hex }));
    const { id } = await repository.add({ ...campos, secondaryColors: [rojo, azul], photoRef: 'campera.jpg' });
    await repository.completarZonas(id, new Map([[rojo.hex, 'detalle'], [azul.hex, 'grande']])); // con la ficha ya abierta
    const editar = new UpdateGarment(repository, { save: async (uri) => uri, remove: async () => undefined });
    const editada = await editar.execute({ ...campos, secondaryColors: [rojo, blanco], id, detalleAlAbrir: {}, newPhotoUri: null });
    expect(editada.secondaryColors).toEqual([{ ...rojo, zona: 'detalle' }, blanco]);
  });

  it('si cambió la categoría, el subtipo completado no va', async () => {
    const { guardar } = await abrir();
    const movida = await guardar({ category: 'top' });
    expect([movida.subtipo, movida.material]).toEqual([undefined, 'cuero']);
  });
});
