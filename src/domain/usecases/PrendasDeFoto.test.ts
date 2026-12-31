import type { PrendaDeFoto } from '../entities/PrendaDeFoto';
import { idDeFoto } from '../services/idDeFoto';
import { GetPrendasAnalizadas, MirarPrendasDeFoto } from './PrendasDeFoto';

const look = (nombre: string) => [{ lugar: 'arriba', tipo: 'remera', nombre }] as PrendaDeFoto[];
const FOTO = idDeFoto('https://i.pinimg.com/originals/a.jpg');

function montar() {
  const repository = { getAnalizadas: jest.fn(async () => new Map([[FOTO, look('de la web')]])), mirar: jest.fn(async () => look('mirada')) };
  const analizadas = new GetPrendasAnalizadas(repository, { 'bad-bunny': [look('primera'), look('segunda')] });
  return { repository, analizadas, mirar: new MirarPrendasDeFoto(repository, analizadas) };
}

it('las de un referente cargado a mano salen del proyecto, sin red', async () => {
  const { repository, analizadas, mirar } = montar();
  await expect(analizadas.execute('bad-bunny')).resolves.toEqual(new Map([['proyecto-0', look('primera')], ['proyecto-1', look('segunda')]]));
  await expect(analizadas.execute('sin-fotos')).resolves.toEqual(new Map());
  await expect(mirar.execute('bad-bunny', 'proyecto-1')).resolves.toEqual(look('segunda'));
  await expect(mirar.execute('bad-bunny', 'proyecto-2')).rejects.toMatchObject({ motivo: 'no-encontrado' });
  expect(repository.getAnalizadas).not.toHaveBeenCalled();
  expect(repository.mirar).not.toHaveBeenCalled();
});

it('las de uno del buscador se le piden al repositorio, siempre por su id', async () => {
  const { repository, analizadas, mirar } = montar();
  expect(analizadas.delProyecto('Q15935')).toBeNull();
  await expect(analizadas.execute('Q15935')).resolves.toEqual(new Map([[FOTO, look('de la web')]]));
  await expect(mirar.execute('Q15935', FOTO)).resolves.toEqual(look('mirada'));
  expect(repository.mirar).toHaveBeenCalledWith('Q15935', FOTO);
});

it.each(['https://i.pinimg.com/originals/a.jpg', 'proyecto-0', ''])('con "%s" en lugar de un id no se manda nada', async (foto) => {
  const { repository, mirar } = montar();
  await expect(mirar.execute('Q15935', foto)).rejects.toMatchObject({ motivo: 'no-encontrado' });
  expect(repository.mirar).not.toHaveBeenCalled();
});
