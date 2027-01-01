import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { GarmentCategory, NewGarment } from '../entities/Garment';
import type { OutfitFeedback } from '../entities/OutfitFeedback';
import type { OutfitFeedbackRepository } from '../repositories/OutfitFeedbackRepository';
import { colorNamed } from '../services/garmentColors';
import { feedbackFromOutfit } from '../services/outfitPreferences';
import { CombinarPrenda } from './CombinarPrenda';
import { SuggestOutfits } from './SuggestOutfits';
import { UpdateGarment } from './UpdateGarment';

const datos = (name: string, category: GarmentCategory, color: string): NewGarment => ({
  name,
  category,
  colorHex: colorNamed(color)!.hex,
  colorName: color,
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  photoRef: null,
});

/** Una remera azul, una bermuda y tres zapatillas, con el editar y el motor de verdad. */
async function abrirPlacard() {
  const repository = new InMemoryGarmentRepository(async () => 'ana');
  for (const { id } of await repository.getAll()) await repository.remove(id); // las prendas de prueba
  const remera = await repository.add(datos('Remera', 'arriba', 'Azul'));
  for (const prenda of [
    datos('Bermuda de jean clara', 'abajo', 'Celeste'),
    datos('Zapatillas blancas', 'calzado', 'Blanco'),
    datos('Zapatillas azules', 'calzado', 'Azul'),
    datos('Zapatillas verdes', 'calzado', 'Verde'),
  ]) {
    await repository.add(prenda);
  }
  const swipes: OutfitFeedback[] = [];
  const feedback = { listRecent: async () => swipes } as unknown as OutfitFeedbackRepository;
  const combinar = new CombinarPrenda(new SuggestOutfits(repository, feedback));
  const calzados = async () => (await combinar.execute(remera.id))!.opciones.map(({ garments }) => garments[2].name);
  const editar = async (cambios: Partial<NewGarment>) => {
    const { id, createdAt: _createdAt, imageUri: _imageUri, photoRef: _photoRef, ...actual } = (await repository.getById(remera.id))!;
    const update = new UpdateGarment(repository, { save: async (uri) => uri, remove: async () => undefined });
    await update.execute({ ...actual, ...cambios, id, detalleAlAbrir: {}, newPhotoUri: null });
  };
  return { remera, swipes, combinar, calzados, editar };
}

it('editar el color de la remera y guardar cambia las opciones', async () => {
  const { remera, combinar, calzados, editar } = await abrirPlacard();
  expect((await calzados())[0]).toBe('Zapatillas azules');

  await editar({ colorHex: colorNamed('Verde')!.hex, colorName: 'Verde' });
  expect((await calzados())[0]).toBe('Zapatillas verdes');
  expect((await combinar.execute(remera.id))?.prenda.colorName).toBe('Verde');
});

it('editarla para que sea un pantalón: ahora falta algo de arriba', async () => {
  const { remera, combinar, editar } = await abrirPlacard();
  await editar({ category: 'abajo' });
  expect(await combinar.execute(remera.id)).toMatchObject({ opciones: [], falta: ['torso'] });
});

it('la que se descartó en el mazo pasa al final', async () => {
  const { remera, swipes, combinar, calzados } = await abrirPlacard();
  const [mejor] = (await combinar.execute(remera.id))!.opciones;
  swipes.push(feedbackFromOutfit(mejor, 'dislike', 'swipe', new Date()));
  const despues = await calzados();
  expect(despues.length).toBeGreaterThan(1);
  expect(despues[despues.length - 1]).toBe('Zapatillas azules');
});

it('si la prenda ya no está en el placard, null', async () => {
  const { combinar } = await abrirPlacard();
  await expect(combinar.execute('borrada')).resolves.toBeNull();
});
