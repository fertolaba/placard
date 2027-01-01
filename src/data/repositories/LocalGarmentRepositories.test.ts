import type { SQLiteDatabase } from 'expo-sqlite';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { NewGarment } from '../../domain/entities/Garment';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { LATEST_VERSION, runMigrations } from '../database/migrations';
import type { HttpClient } from '../http/HttpClient';
import { ApiGarmentRepository } from './ApiGarmentRepository';
import { InMemoryGarmentRepository } from './InMemoryGarmentRepository';
import { SqliteGarmentRepository } from './SqliteGarmentRepository';

/** Una base SQLite de verdad, con lo que la app usa de expo-sqlite. */
function baseDePrueba() {
  const base = new DatabaseSync(':memory:');
  const db = {
    execAsync: async (sql: string) => base.exec(sql),
    runAsync: async (sql: string, ...valores: SQLInputValue[]) => base.prepare(sql).run(...valores),
    getFirstAsync: async (sql: string, ...valores: SQLInputValue[]) => base.prepare(sql).get(...valores) ?? null,
    getAllAsync: async (sql: string, ...valores: SQLInputValue[]) => base.prepare(sql).all(...valores),
    withTransactionAsync: async (tarea: () => Promise<void>) => tarea(),
  };
  return { base, db: db as unknown as SQLiteDatabase };
}

const CAMPERA: NewGarment = {
  name: 'Campera negra',
  category: 'arriba',
  colorHex: '#26262B',
  colorName: 'Negro',
  secondaryColors: [{ name: 'Blanco', hex: '#EDEAE4' }],
  seasons: ['invierno'],
  sporty: false,
  classic: true,
  corte: 'boxy',
  estampado: 'logo',
  formalidad: 'casual',
  photoRef: 'foto.jpg',
};

const sesion = { cuenta: 'ana' };
beforeEach(() => {
  sesion.cuenta = 'ana';
});
const cuentaActual = async () => sesion.cuenta;

async function sqlite(): Promise<GarmentRepository> {
  const { db } = baseDePrueba();
  await runMigrations(db);
  return new SqliteGarmentRepository(async () => db, (ref) => ref, cuentaActual);
}

describe.each([
  ['SQLite', sqlite],
  ['memoria', async (): Promise<GarmentRepository> => new InMemoryGarmentRepository(cuentaActual)],
])('en %s', (_nombre, crear) => {
  it('el subtipo y el material se guardan, se editan y se pueden sacar', async () => {
    const repository = await crear();
    await expect(repository.guardaDetalle()).resolves.toBe(true);
    const { id } = await repository.add({ ...CAMPERA, subtipo: 'campera_de_cuero', material: 'cuero' });
    await expect(repository.getById(id)).resolves.toMatchObject({ ...CAMPERA, subtipo: 'campera_de_cuero', material: 'cuero' });
    await repository.update(id, { ...CAMPERA, subtipo: 'blazer', material: undefined });
    const editada = await repository.getById(id);
    expect([editada?.subtipo, editada?.material]).toEqual(['blazer', undefined]);
  });

  it('completar suma solo lo que falta, cada dato por separado, sin tocar nada más', async () => {
    const repository = await crear();
    const { id } = await repository.add({ ...CAMPERA, material: 'lana' });
    const antes = await repository.getById(id);
    await repository.completarDetalle(id, 'arriba', { subtipo: 'campera_bomber', material: 'cuero' });
    await expect(repository.getById(id)).resolves.toEqual({ ...antes, subtipo: 'campera_bomber', material: 'lana' });
    await repository.completarDetalle(id, 'arriba', { subtipo: 'blazer', material: 'cuero' });
    await expect(repository.getById(id)).resolves.toEqual({ ...antes, subtipo: 'campera_bomber', material: 'lana' });
  });

  it('no completa si cambió la categoría, si es de otra cuenta, ni con algo fuera de las listas', async () => {
    const repository = await crear();
    const { id } = await repository.add(CAMPERA);
    await repository.completarDetalle(id, 'top', { subtipo: 'body', material: 'punto' });
    await repository.completarDetalle(id, 'arriba', { subtipo: 'jogger', material: 'papel' as never });
    sesion.cuenta = 'beto';
    await repository.completarDetalle(id, 'arriba', { subtipo: 'blazer', material: 'lana' });
    sesion.cuenta = 'ana';
    const igual = await repository.getById(id);
    expect([igual?.subtipo, igual?.material]).toEqual([undefined, undefined]);
  });

  it('la zona de los colores se guarda, y completar suma solo la que falta, en la cuenta que es', async () => {
    const repository = await crear();
    const ROJO = { name: 'Rojo', hex: '#C0392B' };
    const BLANCO = { name: 'Blanco', hex: '#EDEAE4' };
    const { id } = await repository.add({ ...CAMPERA, secondaryColors: [{ ...ROJO, zona: 'grande' }, BLANCO] });
    const antes = await repository.getById(id);
    expect(antes?.secondaryColors).toEqual([{ ...ROJO, zona: 'grande' }, BLANCO]);
    sesion.cuenta = 'beto';
    await repository.completarZonas(id, new Map([[BLANCO.hex, 'grande']]));
    sesion.cuenta = 'ana';
    await expect(repository.getById(id)).resolves.toEqual(antes);
    await repository.completarZonas(id, new Map([[ROJO.hex, 'detalle'], [BLANCO.hex, 'detalle'], ['#2F5FA8', 'grande']]));
    await expect(repository.getById(id)).resolves.toEqual({ ...antes, secondaryColors: [{ ...ROJO, zona: 'grande' }, { ...BLANCO, zona: 'detalle' }] });
  });

  it('editar sin decir nada de la foto no la toca; diciendo que no tiene, la saca', async () => {
    const repository = await crear();
    const { id } = await repository.add(CAMPERA);
    const { photoRef: _photoRef, ...sinFoto } = CAMPERA;
    await expect(repository.update(id, { ...sinFoto, name: 'Otra' })).resolves.toMatchObject({ name: 'Otra', photoRef: 'foto.jpg' });
    await expect(repository.update(id, { ...sinFoto, photoRef: null })).resolves.toMatchObject({ photoRef: null });
  });

  it('cambiar la foto cambia solo la foto, y solo si es la que se creía, en la cuenta que es', async () => {
    const repository = await crear();
    const antes = await repository.add({ ...CAMPERA, subtipo: 'campera_de_cuero', material: 'cuero' });
    const otra = await repository.add(CAMPERA); // con la misma referencia: tampoco se toca
    await expect(repository.cambiarFoto(antes.id, 'nueva.jpg', 'otra.jpg')).resolves.toBeNull();
    await expect(repository.cambiarFoto('no-existe', 'nueva.jpg', 'foto.jpg')).resolves.toBeNull();
    sesion.cuenta = 'beto';
    await expect(repository.cambiarFoto(antes.id, 'nueva.jpg', 'foto.jpg')).resolves.toBeNull();
    sesion.cuenta = 'ana';
    await expect(repository.getById(antes.id)).resolves.toMatchObject({ photoRef: 'foto.jpg' });

    const cambiada = { ...antes, photoRef: 'nueva.jpg', imageUri: 'nueva.jpg' };
    await expect(repository.cambiarFoto(antes.id, 'nueva.jpg', 'foto.jpg')).resolves.toEqual(cambiada);
    await expect(repository.getById(antes.id)).resolves.toEqual(cambiada);
    await expect(repository.getById(otra.id)).resolves.toMatchObject({ photoRef: 'foto.jpg' });
  });

  it('editar sin mandar el nombre deja el que tiene', async () => {
    const repository = await crear();
    const antes = await repository.add(CAMPERA);
    const { name: _name, photoRef: _photoRef, ...datos } = CAMPERA;
    await expect(repository.update(antes.id, { ...datos, material: 'cuero' })).resolves.toMatchObject({ name: CAMPERA.name, material: 'cuero' });
  });

  it('cambiar el nombre cambia solo el nombre, y solo si es el que se creía, en la cuenta que es', async () => {
    const repository = await crear();
    const antes = await repository.add({ ...CAMPERA, subtipo: 'campera_de_cuero', material: 'cuero' });
    await expect(repository.cambiarNombre(antes.id, 'Nueva', 'La que le puso la persona')).resolves.toBeNull();
    await expect(repository.cambiarNombre('no-existe', 'Nueva', CAMPERA.name)).resolves.toBeNull();
    sesion.cuenta = 'beto';
    await expect(repository.cambiarNombre(antes.id, 'Nueva', CAMPERA.name)).resolves.toBeNull();
    sesion.cuenta = 'ana';
    await expect(repository.getById(antes.id)).resolves.toEqual(antes);

    await expect(repository.cambiarNombre(antes.id, 'Nueva', CAMPERA.name)).resolves.toEqual({ ...antes, name: 'Nueva' });
    await expect(repository.getById(antes.id)).resolves.toEqual({ ...antes, name: 'Nueva' });
  });
});

it('una base de la versión 12 conserva sus prendas, con los dos datos vacíos', async () => {
  const { base, db } = baseDePrueba();
  await runMigrations(db);
  base.exec(`
    ALTER TABLE garments DROP COLUMN subtipo;
    ALTER TABLE garments DROP COLUMN material;
    INSERT INTO garments (id, user_id, name, category, color_hex, color_name, created_at) VALUES ('vieja', 'ana', 'Jean', 'abajo', '#5B7AA0', 'Azul denim', '2026-11-01T10:00:00.000Z');
    PRAGMA user_version = 12;
  `);
  await runMigrations(db);
  await runMigrations(db); // ya está al día: no hace nada
  expect(base.prepare('PRAGMA user_version').get()).toEqual({ user_version: LATEST_VERSION });
  const repository = new SqliteGarmentRepository(async () => db, (ref) => ref, cuentaActual);
  const [vieja] = await repository.getAll();
  await repository.remove((await repository.add({ ...CAMPERA, category: 'accesorio', subtipo: 'gorra' })).id); // la base los acepta
  expect(vieja).toMatchObject({ id: 'vieja', name: 'Jean' });
  expect([vieja.subtipo, vieja.material]).toEqual([undefined, undefined]);

  base.exec("UPDATE garments SET subtipo = 'poncho', material = 'papel'"); // de una lista que ya no es
  const [danada] = await repository.getAll();
  expect([danada.subtipo, danada.material]).toEqual([undefined, undefined]);
});

it('la API no guarda el detalle: no se ofrece y completar no hace nada; si un servidor lo manda, se lee', async () => {
  const dto = { id: '1', name: 'Jean', category: 'abajo', colorHex: '#5B7AA0', colorName: 'Azul', imageUri: null, createdAt: '2026-11-01T10:00:00.000Z' };
  const http = { get: jest.fn(async () => [dto, { ...dto, subtipo: 'jean', material: 'jean' }, { ...dto, subtipo: 'buzo', material: 3 }]), post: jest.fn() };
  const repository = new ApiGarmentRepository(http as unknown as HttpClient);
  await expect(repository.guardaDetalle()).resolves.toBe(false);
  await repository.completarDetalle('1', 'abajo', { subtipo: 'jean' });
  expect(http.get).not.toHaveBeenCalled();
  expect(http.post).not.toHaveBeenCalled();
  expect((await repository.getAll()).map(({ subtipo, material }) => [subtipo, material])).toEqual([
    [undefined, undefined],
    ['jean', 'jean'],
    [undefined, undefined],
  ]);
});
