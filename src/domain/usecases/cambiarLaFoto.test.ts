import type { SupabaseClient } from '@supabase/supabase-js';
import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import { SupabasePhotoStorage } from '../../data/supabase/SupabasePhotoStorage';
import type { Garment, NewGarment } from '../entities/Garment';
import { AcomodarCalzado } from './AcomodarCalzado';
import { AddGarment } from './AddGarment';
import { AddGarmentWithPhoto } from './AddGarmentWithPhoto';
import { DeleteGarment } from './DeleteGarment';
import { OrientacionDelCalzado } from './OrientacionDelCalzado';
import { UpdateGarment } from './UpdateGarment';

jest.mock('../../data/supabase/readPhotoBytes', () => ({ readPhotoBytes: async () => new ArrayBuffer(3000) }));

const VIEJA = 'ana/vieja.jpg';
const BOTA: NewGarment = {
  name: 'Botas de lluvia',
  category: 'calzado',
  colorHex: '#26262B',
  colorName: 'Negro',
  secondaryColors: [{ name: 'Rojo', hex: '#C0392B', zona: 'detalle' }],
  seasons: ['invierno'],
  sporty: false,
  classic: true,
  calzadoTipo: 'alta',
  estampado: 'logo',
  formalidad: 'casual',
  subtipo: 'bota',
  material: 'cuero',
  photoRef: VIEJA,
};

/** El placard de memoria con las fotos en un bucket de mentira, que anota en `pasos` lo que se le pide a cada uno. */
async function montar() {
  const pasos: string[] = [];
  const falla: { subir?: boolean; comprobar?: boolean; borrar?: boolean; base?: 'no guardó' | 'guardó igual'; releer?: boolean } = {};
  const archivos = new Map([[VIEJA, 2000]]);
  const bucket = {
    upload: async (ref: string, bytes: ArrayBuffer) => {
      pasos.push('sube');
      if (falla.subir) return { data: null, error: { message: 'Network request failed' } };
      archivos.set(ref, bytes.byteLength);
      return { data: { path: ref }, error: null };
    },
    info: async (ref: string) => {
      pasos.push('comprueba');
      return falla.comprobar ? { data: null, error: { message: 'Network request failed' } } : { data: { size: archivos.get(ref) }, error: null };
    },
    remove: async ([ref]: string[]) => {
      pasos.push(ref === VIEJA ? 'borra la anterior' : 'borra la nueva');
      if (falla.borrar) return { data: null, error: { message: 'Network request failed' } };
      archivos.delete(ref);
      return { data: [], error: null };
    },
  };
  const photos = new SupabasePhotoStorage({ storage: { from: () => bucket } } as unknown as SupabaseClient, async () => 'ana');

  const cuenta = { id: 'ana' };
  const repository = new InMemoryGarmentRepository(async () => cuenta.id);
  const antes = await repository.add(BOTA);
  for (const metodo of ['update', 'cambiarFoto'] as const) {
    const guardar = repository[metodo].bind(repository) as (...datos: unknown[]) => Promise<Garment>;
    jest.spyOn(repository, metodo).mockImplementation(async (...datos: unknown[]) => {
      pasos.push('cambia la prenda');
      if (falla.base === 'no guardó') throw new Error('sin red');
      const guardada = await guardar(...datos);
      if (falla.base) throw new Error('sin red');
      return guardada;
    });
  }
  const leer = repository.getById.bind(repository);
  jest.spyOn(repository, 'getById').mockImplementation(async (id) => {
    if (falla.releer && pasos.includes('cambia la prenda')) throw new Error('sin red');
    return leer(id);
  });
  return { cuenta, repository, photos, antes, pasos, falla, archivos, quedo: async () => (await leer(antes.id))! };
}
type Placard = Awaited<ReturnType<typeof montar>>;

/** Los dos caminos que cambian una foto. Cada uno dice si para la persona salió bien. */
const editar = async ({ repository, photos, antes }: Placard): Promise<boolean> => {
  const { photoRef: _photoRef, imageUri: _imageUri, createdAt: _createdAt, ...ficha } = antes;
  const guardada = new UpdateGarment(repository, photos).execute({ ...ficha, detalleAlAbrir: ficha, newPhotoUri: 'file:///cache/espejada.jpg' });
  return guardada.then(({ photoRef }) => photoRef !== VIEJA, () => false);
};
const acomodar = async ({ repository, photos, antes }: Placard): Promise<boolean> => {
  const orientacion = new OrientacionDelCalzado({ getAll: async () => new Map(), agregar: async () => undefined });
  const editor = { orientar: async () => 'file:///cache/espejada.jpg' };
  const caso = new AcomodarCalzado(repository, { mirarPunta: jest.fn() }, editor, photos, orientacion, { fotoOrientada: async () => undefined });
  const { dadas } = await caso.darVuelta([antes], [], () => undefined);
  return dadas.length === 1;
};

describe.each([
  ['editar la prenda', editar],
  ['acomodar el calzado', acomodar],
])('cambiar la foto al %s', (_nombre, cambiar) => {
  it('sube, comprueba, cambia la prenda y recién ahí borra la anterior; nada más de la ficha cambia', async () => {
    const placard = await montar();
    await expect(cambiar(placard)).resolves.toBe(true);
    expect(placard.pasos).toEqual(['sube', 'comprueba', 'cambia la prenda', 'borra la anterior']);
    const { photoRef, imageUri, ...ficha } = await placard.quedo();
    expect(photoRef).not.toBe(VIEJA);
    expect([...placard.archivos.keys()]).toEqual([photoRef]);
    expect({ ...ficha, photoRef: VIEJA, imageUri: VIEJA }).toEqual(placard.antes);
    expect(imageUri).toBe(photoRef);
  });

  it.each<[string, Placard['falla'], string[]]>([
    ['la subida', { subir: true }, ['sube', 'borra la nueva']],
    ['la comprobación', { comprobar: true }, ['sube', 'comprueba', 'borra la nueva']],
    ['la base', { base: 'no guardó' }, ['sube', 'comprueba', 'cambia la prenda', 'borra la nueva']],
  ])('si falla %s, la prenda conserva la foto anterior y no queda la nueva', async (_que, falla, pasos) => {
    const placard = await montar();
    Object.assign(placard.falla, falla);
    await expect(cambiar(placard)).resolves.toBe(false);
    expect(placard.pasos).toEqual(pasos);
    await expect(placard.quedo()).resolves.toEqual(placard.antes);
    expect([...placard.archivos.keys()]).toEqual([VIEJA]);
  });

  it('si la base contestó con un error pero guardó, la prenda queda con la nueva: es la que no se borra', async () => {
    const placard = await montar();
    placard.falla.base = 'guardó igual';
    await expect(cambiar(placard)).resolves.toBe(true);
    const { photoRef } = await placard.quedo();
    expect(photoRef).not.toBe(VIEJA);
    expect([...placard.archivos.keys()]).toEqual([photoRef]);
  });

  it.each(['no guardó', 'guardó igual'] as const)('si no se puede saber cuál quedó (la base %s), no se borra ninguna', async (base) => {
    const placard = await montar();
    Object.assign(placard.falla, { base, releer: true });
    await expect(cambiar(placard)).resolves.toBe(false);
    expect([...placard.archivos.keys()]).toEqual([VIEJA, expect.any(String)]);
    expect(placard.archivos.has((await placard.quedo()).photoRef!)).toBe(true);
  });

  it('que no se pueda borrar la anterior no es un error', async () => {
    const placard = await montar();
    placard.falla.borrar = true;
    await expect(cambiar(placard)).resolves.toBe(true);
    expect((await placard.quedo()).photoRef).not.toBe(VIEJA);
  });
});

describe('con otra cosa pasando a la vez', () => {
  /** Hace `algo` justo antes de que se suba la primera foto. */
  const alSubir = ({ photos }: Placard, algo: () => Promise<unknown>) => {
    const subir = photos.save.bind(photos);
    jest.spyOn(photos, 'save').mockImplementationOnce(async (uri) => {
      await algo();
      return subir(uri);
    });
  };
  const elegidaEnLaFicha = ({ antes: { photoRef: _photoRef, imageUri: _imageUri, createdAt: _createdAt, ...ficha } }: Placard, newPhotoUri: string | null) => ({
    ...ficha,
    name: 'Botas nuevas',
    detalleAlAbrir: ficha,
    newPhotoUri,
  });

  it('si la borraron mientras se subía la foto, no queda ninguna de las dos', async () => {
    const placard = await montar();
    alSubir(placard, () => new DeleteGarment(placard.repository, placard.photos).execute(placard.antes.id));
    const guardada = new UpdateGarment(placard.repository, placard.photos).execute(elegidaEnLaFicha(placard, 'file:///cache/otra.jpg'));
    await expect(guardada).rejects.toThrow('La prenda ya no existe');
    expect(placard.archivos.size).toBe(0);
  });

  it('guardar otro dato mientras Perfil da vuelta esa foto no le devuelve la de antes, que ya se borró', async () => {
    const placard = await montar();
    const { repository, photos, archivos } = placard;
    const guardar = repository.update.bind(repository);
    jest.spyOn(repository, 'update').mockImplementationOnce(async (...datos) => {
      await acomodar(placard); // el pedido de la ficha tardó en llegar
      return guardar(...datos);
    });
    await new UpdateGarment(repository, photos).execute(elegidaEnLaFicha(placard, null));
    const { name, photoRef } = await placard.quedo();
    expect(name).toBe('Botas nuevas');
    expect([...archivos.keys()]).toEqual([photoRef]);
    expect(photoRef).not.toBe(VIEJA);
  });

  it('una foto nueva en la ficha gana, y la que había puesto Perfil no queda suelta', async () => {
    const placard = await montar();
    alSubir(placard, () => acomodar(placard));
    const { photoRef } = await new UpdateGarment(placard.repository, placard.photos).execute(elegidaEnLaFicha(placard, 'file:///cache/otra.jpg'));
    expect((await placard.quedo()).photoRef).toBe(photoRef);
    expect([...placard.archivos.keys()]).toEqual([photoRef]);
  });

  it.each(['al subir', 'antes de guardar', 'después de guardar'])('si se cambia de cuenta %s, la prenda de la otra no queda sin foto', async (cuando) => {
    const placard = await montar();
    const { cuenta, repository, archivos } = placard;
    const otraCuenta = async () => void (cuenta.id = 'beto');
    if (cuando === 'al subir') alSubir(placard, otraCuenta);
    const guardar = repository.cambiarFoto.bind(repository);
    jest.spyOn(repository, 'cambiarFoto').mockImplementationOnce(async (...datos) => {
      if (cuando === 'antes de guardar') await otraCuenta();
      const guardada = await guardar(...datos);
      if (cuando === 'después de guardar') await otraCuenta();
      return guardada;
    });
    await acomodar(placard);
    cuenta.id = 'ana';
    const { photoRef } = await placard.quedo();
    expect(photoRef === VIEJA).toBe(cuando !== 'después de guardar');
    expect([...archivos.keys()]).toEqual([photoRef]);
  });
});

describe('al cargar una prenda', () => {
  const cargar = async (base: Placard['falla']['base'], releer = false) => {
    const placard = await montar();
    const { repository, photos, archivos } = placard;
    const agregar = repository.add.bind(repository);
    jest.spyOn(repository, 'add').mockImplementation(async (prenda) => {
      if (base === 'guardó igual') await agregar(prenda);
      throw new Error('sin red');
    });
    if (releer) jest.spyOn(repository, 'getAll').mockRejectedValue(new Error('sin red'));
    const { photoRef: _photoRef, ...ficha } = BOTA;
    const alta = new AddGarmentWithPhoto(new AddGarment(repository), photos, repository);
    const resultado = await alta.execute({ ...ficha, name: 'Recién cargada', photoUri: 'file:///cache/nueva.jpg' }).catch((error: Error) => error.message);
    return { resultado, archivos: [...archivos.keys()].filter((ref) => ref !== VIEJA) };
  };

  it('si la base contestó con un error pero guardó, quedó cargada y con su foto', async () => {
    const { resultado, archivos } = await cargar('guardó igual');
    expect(resultado).toMatchObject({ name: 'Recién cargada', photoRef: archivos[0] });
    expect(archivos).toHaveLength(1);
  });

  it('si no guardó, la foto no queda suelta; si no se puede saber, no se borra', async () => {
    await expect(cargar('no guardó')).resolves.toEqual({ resultado: 'sin red', archivos: [] });
    await expect(cargar('guardó igual', true)).resolves.toEqual({ resultado: 'sin red', archivos: [expect.any(String)] });
  });
});
