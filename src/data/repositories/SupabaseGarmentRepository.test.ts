import type { SupabaseClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GARMENT_CATEGORIES, GARMENT_SUBTIPOS, MATERIALES, type NewGarment } from '../../domain/entities/Garment';
import { SupabaseGarmentRepository } from './SupabaseGarmentRepository';

interface Pedido {
  accion: 'select' | 'insert' | 'update' | 'delete';
  columnas?: string;
  datos?: Record<string, unknown>;
  filtros: [string, string, unknown][];
}
type Respuesta = { data: unknown; error: { code?: string; message?: string } | null };

/** Un cliente de Supabase de mentira: anota cada pedido y contesta lo que diga `responder`. */
function clienteDePrueba(responder: (pedido: Pedido) => Respuesta) {
  const pedidos: Pedido[] = [];
  const from = (tabla: string) => {
    expect(tabla).toBe('garments');
    const pedido: Pedido = { accion: 'select', filtros: [] };
    const cadena = {
      select: (columnas: string) => Object.assign(pedido, { columnas }) && cadena,
      insert: (datos: Record<string, unknown>) => Object.assign(pedido, { accion: 'insert', datos }) && cadena,
      update: (datos: Record<string, unknown>) => Object.assign(pedido, { accion: 'update', datos }) && cadena,
      delete: () => Object.assign(pedido, { accion: 'delete' }) && cadena,
      eq: (columna: string, valor: unknown) => pedido.filtros.push([columna, 'eq', valor]) && cadena,
      is: (columna: string, valor: unknown) => pedido.filtros.push([columna, 'is', valor]) && cadena,
      or: (condicion: string) => pedido.filtros.push(['', 'or', condicion]) && cadena,
      order: () => cadena,
      limit: () => cadena,
      single: () => cadena,
      maybeSingle: () => cadena,
      then: (resolver: (respuesta: Respuesta) => unknown, rechazar: (error: unknown) => unknown) => {
        pedidos.push(pedido);
        return Promise.resolve()
          .then(() => responder(pedido))
          .then(resolver, rechazar);
      },
    };
    return cadena;
  };
  return { client: { from } as unknown as SupabaseClient, pedidos };
}

const ANA = '11111111-1111-4111-8111-111111111111';
const ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMO_ANTES =
  'id, name, category, color_hex, color_name, secondary_colors, seasons, sporty, classic, corte, calzado_tipo, estampado, formalidad, photo_path, created_at';
const CON_DETALLE = `${COMO_ANTES}, subtipo, material`;

const FILA = {
  id: ID,
  name: 'Campera negra',
  category: 'arriba',
  color_hex: '#26262B',
  color_name: 'Negro',
  secondary_colors: [],
  seasons: ['invierno'],
  sporty: false,
  classic: false,
  corte: null,
  calzado_tipo: null,
  estampado: 'liso',
  formalidad: 'casual',
  photo_path: null,
  created_at: '2026-12-01T10:00:00.000Z',
};
const PRENDA: NewGarment = {
  name: 'Campera negra',
  category: 'arriba',
  colorHex: '#26262B',
  colorName: 'Negro',
  secondaryColors: [],
  seasons: ['invierno'],
  sporty: false,
  classic: false,
  estampado: 'liso',
  formalidad: 'casual',
  subtipo: 'campera_de_cuero',
  material: 'cuero',
  photoRef: null,
};
const FILA_COMO_ANTES = {
  name: 'Campera negra',
  category: 'arriba',
  color_hex: '#26262B',
  color_name: 'Negro',
  secondary_colors: [],
  seasons: ['invierno'],
  sporty: false,
  classic: false,
  corte: null,
  calzado_tipo: null,
  estampado: 'liso',
  formalidad: 'casual',
  photo_path: null,
};

const SIN_COLUMNA = {
  '42703': { code: '42703', message: 'column garments.subtipo does not exist' },
  PGRST204: { code: 'PGRST204', message: "Could not find the 'material' column of 'garments' in the schema cache" },
};
const SIN_RED = { code: '', message: 'TypeError: Network request failed' };

const pideDetalle = ({ columnas = '', datos = {} }: Pedido) => /subtipo|material/.test(columnas + Object.keys(datos).join());
const repositorio = (client: SupabaseClient) => new SupabaseGarmentRepository(client, async () => ANA);
/** Una fila sola o una lista, según lo que se pidió. */
const filas = (pedido: Pedido, fila: object) => (pedido.accion === 'select' && !pedido.filtros.some(([columna]) => columna === 'id') ? [fila] : fila);

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('sin las columnas subtipo y material', () => {
  const baseVieja = (error: Respuesta['error']) =>
    clienteDePrueba((pedido) => (pideDetalle(pedido) ? { data: null, error } : { data: filas(pedido, FILA), error: null }));

  it.each(Object.values(SIN_COLUMNA))('$code: lee, guarda y edita como antes, con un solo reintento en total', async (error) => {
    const { client, pedidos } = baseVieja(error);
    const repository = repositorio(client);

    const [leida] = await repository.getAll();
    expect(leida).toMatchObject({ id: ID, name: 'Campera negra', estampado: 'liso', formalidad: 'casual', subtipo: undefined, material: undefined });
    expect(pedidos.map(({ columnas }) => columnas)).toEqual([CON_DETALLE, COMO_ANTES]);

    pedidos.length = 0;
    await expect(repository.getById(ID)).resolves.toMatchObject({ id: ID });
    await expect(repository.add(PRENDA)).resolves.toMatchObject({ id: ID, subtipo: undefined });
    await expect(repository.update(ID, PRENDA)).resolves.toMatchObject({ id: ID });
    expect(pedidos).toEqual([
      { accion: 'select', columnas: COMO_ANTES, filtros: [['id', 'eq', ID], ['user_id', 'eq', ANA]] },
      { accion: 'insert', columnas: COMO_ANTES, datos: { ...FILA_COMO_ANTES, user_id: ANA }, filtros: [] },
      { accion: 'update', columnas: COMO_ANTES, datos: FILA_COMO_ANTES, filtros: [['id', 'eq', ID], ['user_id', 'eq', ANA]] },
    ]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('20261231000000_garment_material_subtipo.sql');
  });

  it.each(Object.values(SIN_COLUMNA))('$code: si lo primero es guardar o editar, también se repite sin ellas', async (error) => {
    for (const guardar of [
      (repository: SupabaseGarmentRepository) => repository.add(PRENDA),
      (repository: SupabaseGarmentRepository) => repository.update(ID, PRENDA),
    ]) {
      const { client, pedidos } = baseVieja(error);
      await expect(guardar(repositorio(client))).resolves.toMatchObject({ id: ID });
      expect(pedidos.map(pideDetalle)).toEqual([true, false]);
      expect(pedidos[1].datos).toMatchObject(FILA_COMO_ANTES);
    }
  });

  it('cerrar la sesión no lo olvida: las columnas son las mismas para todas las cuentas', async () => {
    const { client, pedidos } = baseVieja(SIN_COLUMNA['42703']);
    const repository = repositorio(client);
    await repository.getAll();
    repository.clear();
    await repository.getAll();
    expect(pedidos.map(pideDetalle)).toEqual([true, false, false]);
  });

  it('si la que falta es otra columna, falla como hoy: un solo pedido y sin dar por perdido el detalle', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: { code: '42703', message: 'column garments.formalidad does not exist' } }));
    const repository = repositorio(client);
    await expect(repository.getAll()).rejects.toThrow('No pudimos cargar tus prendas');
    await expect(repository.add(PRENDA)).rejects.toThrow('No pudimos guardar la prenda');
    expect(pedidos.map(pideDetalle)).toEqual([true, true]);
  });

  it('si además falta otra, el reintento falla y no se sigue probando', async () => {
    const { client, pedidos } = clienteDePrueba((pedido) => ({
      data: null,
      error: pideDetalle(pedido) ? SIN_COLUMNA['42703'] : { code: '42703', message: 'column garments.formalidad does not exist' },
    }));
    await expect(repositorio(client).getAll()).rejects.toThrow('No pudimos cargar tus prendas');
    expect(pedidos).toHaveLength(2);
  });

  it('cualquier otro error sigue como hoy, sin reintento', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: SIN_RED }));
    const repository = repositorio(client);
    await expect(repository.getAll()).rejects.toThrow('No pudimos cargar tus prendas');
    await expect(repository.update(ID, PRENDA)).rejects.toThrow('No pudimos guardar la prenda');
    expect(pedidos).toHaveLength(2);
  });
});

describe('con las columnas', () => {
  const baseNueva = (fila: object = FILA) => clienteDePrueba((pedido) => ({ data: filas(pedido, fila), error: null }));

  it('lee y guarda los dos datos, y nunca repite un pedido', async () => {
    const { client, pedidos } = baseNueva({ ...FILA, subtipo: 'campera_de_cuero', material: 'cuero' });
    const repository = repositorio(client);
    await expect(repository.getAll()).resolves.toMatchObject([{ subtipo: 'campera_de_cuero', material: 'cuero' }]);
    await repository.add(PRENDA);
    await repository.update(ID, { ...PRENDA, subtipo: undefined, material: undefined }); // la persona los sacó
    expect(pedidos.map(({ columnas }) => columnas)).toEqual([CON_DETALLE, CON_DETALLE, CON_DETALLE]);
    expect(pedidos[1].datos).toEqual({ ...FILA_COMO_ANTES, subtipo: 'campera_de_cuero', material: 'cuero', user_id: ANA });
    expect(pedidos[2].datos).toEqual({ ...FILA_COMO_ANTES, subtipo: null, material: null });
  });

  it.each([
    ['vacíos', { subtipo: null, material: null }],
    ['fuera de la lista', { subtipo: 'poncho', material: 'papel' }],
    ['de otra categoría', { subtipo: 'jogger', material: 7 }],
  ])('%s se leen como sin valor y la prenda se sigue viendo', async (_caso, detalle) => {
    const { client } = baseNueva({ ...FILA, ...detalle });
    const [leida] = await repositorio(client).getAll();
    expect(leida).toMatchObject({ id: ID, name: 'Campera negra' });
    expect([leida.subtipo, leida.material]).toEqual([undefined, undefined]);
  });
});

describe('guardaDetalle', () => {
  it('contesta lo que ya se sabe por haber leído, sin otro pedido', async () => {
    for (const [error, esperado] of [[null, true], [SIN_COLUMNA['42703'], false]] as const) {
      const { client, pedidos } = clienteDePrueba((pedido) => (error && pideDetalle(pedido) ? { data: null, error } : { data: [], error: null }));
      const repository = repositorio(client);
      await repository.getAll();
      const hechos = pedidos.length;
      await expect(repository.guardaDetalle()).resolves.toBe(esperado);
      expect(pedidos).toHaveLength(hechos);
    }
  });

  it('si no se leyó nada lo averigua con un pedido mínimo, y le sirve a la lectura que sigue', async () => {
    const { client, pedidos } = clienteDePrueba((pedido) => (pideDetalle(pedido) ? { data: null, error: SIN_COLUMNA['42703'] } : { data: [], error: null }));
    const repository = repositorio(client);
    await expect(repository.guardaDetalle()).resolves.toBe(false);
    await expect(repository.guardaDetalle()).resolves.toBe(false);
    await repository.getAll();
    expect(pedidos.map(({ columnas }) => columnas)).toEqual(['subtipo, material', COMO_ANTES]);
  });

  it('si falla la red lanza un error y no lo recuerda', async () => {
    const red = { anda: false };
    const { client } = clienteDePrueba(() => (red.anda ? { data: [], error: null } : { data: null, error: SIN_RED }));
    const repository = repositorio(client);
    await expect(repository.guardaDetalle()).rejects.toThrow();
    red.anda = true;
    await expect(repository.guardaDetalle()).resolves.toBe(true);
  });
});

describe('completarDetalle', () => {
  const soloSiEstaVacia = (columna: string) => [
    ['id', 'eq', ID],
    ['user_id', 'eq', ANA],
    ['category', 'eq', 'arriba'],
    // Un subtipo que quedó de otra categoría también es vacío: así se lee.
    columna === 'subtipo' ? ['', 'or', `subtipo.is.null,subtipo.not.in.(${GARMENT_SUBTIPOS.arriba.join(',')})`] : [columna, 'is', null],
  ];

  it('manda cada dato por separado, solo su columna y solo si sigue vacía', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: null })); // no cambió ninguna fila: no es un error
    await repositorio(client).completarDetalle(ID, 'arriba', { subtipo: 'campera_de_cuero', material: 'cuero' });
    expect(pedidos).toEqual([
      { accion: 'update', datos: { subtipo: 'campera_de_cuero' }, filtros: soloSiEstaVacia('subtipo') },
      { accion: 'update', datos: { material: 'cuero' }, filtros: soloSiEstaVacia('material') },
    ]);
  });

  it('lo que no vino o no es de la lista no se manda', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: null }));
    const repository = repositorio(client);
    await repository.completarDetalle(ID, 'arriba', { subtipo: 'jogger', material: 'lana' }); // un jogger no es de "arriba"
    await repository.completarDetalle(ID, 'arriba', {});
    await repository.completarDetalle('1', 'arriba', { material: 'lana' }); // un id que no es de esta tabla
    expect(pedidos).toEqual([{ accion: 'update', datos: { material: 'lana' }, filtros: soloSiEstaVacia('material') }]);
  });

  it('sin las columnas no hace nada; con otro error, avisa', async () => {
    const vieja = clienteDePrueba(() => ({ data: null, error: SIN_COLUMNA.PGRST204 }));
    const repository = repositorio(vieja.client);
    for (let i = 0; i < 2; i++) await repository.completarDetalle(ID, 'arriba', { subtipo: 'blazer', material: 'lana' });
    expect(vieja.pedidos).toHaveLength(1);

    const sinRed = clienteDePrueba(() => ({ data: null, error: SIN_RED }));
    await expect(repositorio(sinRed.client).completarDetalle(ID, 'arriba', { material: 'lana' })).rejects.toThrow('No pudimos guardar la prenda');
  });
});

describe('completarZonas', () => {
  // Como quedó guardado: con un dato que la app no conoce y un color dañado, que no se tocan.
  const GUARDADOS = [{ hex: '#C0392B', name: 'Rojo', origen: 'v1' }, { name: 'Azul', hex: '#2F5FA8', zona: 'grande' }, { name: 'roto' }];

  it('suma la zona que falta a lo que hay guardado, solo si no cambió desde que se leyó', async () => {
    const { client, pedidos } = clienteDePrueba(({ accion }) => ({ data: accion === 'select' ? { secondary_colors: GUARDADOS } : null, error: null }));
    await repositorio(client).completarZonas(ID, new Map([['#C0392B', 'detalle'], ['#2F5FA8', 'detalle']]));
    const suya = [['id', 'eq', ID], ['user_id', 'eq', ANA]];
    expect(pedidos).toEqual([
      { accion: 'select', columnas: 'secondary_colors', filtros: suya },
      {
        accion: 'update',
        datos: { secondary_colors: [{ ...GUARDADOS[0], zona: 'detalle' }, GUARDADOS[1], GUARDADOS[2]] },
        filtros: [...suya, ['secondary_colors', 'eq', JSON.stringify(GUARDADOS)]],
      },
    ]);
  });

  it('si no hay nada para sumar, o la prenda se borró, no escribe', async () => {
    for (const data of [{ secondary_colors: [GUARDADOS[1]] }, { secondary_colors: [] }, null]) {
      const { client, pedidos } = clienteDePrueba(() => ({ data, error: null }));
      await repositorio(client).completarZonas(ID, new Map([['#2F5FA8', 'detalle']]));
      expect(pedidos.map(({ accion }) => accion)).toEqual(['select']);
    }
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: null }));
    await repositorio(client).completarZonas('1', new Map([['#2F5FA8', 'detalle']]));
    expect(pedidos).toEqual([]);
  });

  it('si falla la red, avisa', async () => {
    const alLeer = clienteDePrueba(() => ({ data: null, error: SIN_RED }));
    await expect(repositorio(alLeer.client).completarZonas(ID, new Map([['#C0392B', 'detalle']]))).rejects.toThrow('No pudimos cargar');
    const alGuardar = clienteDePrueba(({ accion }) => (accion === 'select' ? { data: { secondary_colors: GUARDADOS }, error: null } : { data: null, error: SIN_RED }));
    await expect(repositorio(alGuardar.client).completarZonas(ID, new Map([['#C0392B', 'detalle']]))).rejects.toThrow('No pudimos guardar');
  });
});

it('editar sin decir nada de la foto no manda esa columna', async () => {
  const { client, pedidos } = clienteDePrueba(() => ({ data: FILA, error: null }));
  const { photoRef: _photoRef, ...sinFoto } = PRENDA;
  await repositorio(client).update(ID, sinFoto);
  expect(pedidos[0].datos).toMatchObject({ name: PRENDA.name });
  expect(Object.keys(pedidos[0].datos as object)).not.toContain('photo_path');
});

describe('remove', () => {
  it('borra solo la de esa cuenta', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: [{ id: ID }], error: null }));
    await expect(repositorio(client).remove(ID)).resolves.toBeUndefined();
    expect(pedidos).toEqual([{ accion: 'delete', columnas: 'id', filtros: [['id', 'eq', ID], ['user_id', 'eq', ANA]] }]);
  });

  it('si no borró ninguna, o falla la red, avisa: nadie puede darla por borrada', async () => {
    for (const respuesta of [{ data: [], error: null }, { data: null, error: SIN_RED }]) {
      const { client } = clienteDePrueba(() => respuesta);
      await expect(repositorio(client).remove(ID)).rejects.toThrow('No pudimos borrar la prenda');
    }
  });
});

describe('cambiarFoto', () => {
  const NUEVA = `${ANA}/nueva.jpg`;
  const ANTERIOR = `${ANA}/anterior.jpg`;
  const ESA_FOTO = [['id', 'eq', ID], ['user_id', 'eq', ANA], ['photo_path', 'eq', ANTERIOR]];
  /** El bucket solo firma: subir y borrar no son cosa del repositorio. */
  const conBucket = (client: SupabaseClient) =>
    Object.assign(client, {
      storage: { from: () => ({ createSignedUrls: async ([path]: string[]) => ({ data: [{ path, signedUrl: `https://firmada/${path}` }], error: null }) }) },
    });

  it('manda solo la columna de la foto, y solo si sigue siendo la anterior', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: { ...FILA, photo_path: NUEVA }, error: null }));
    await expect(repositorio(conBucket(client)).cambiarFoto(ID, NUEVA, ANTERIOR)).resolves.toMatchObject({
      id: ID,
      photoRef: NUEVA,
      imageUri: `https://firmada/${NUEVA}`,
    });
    expect(pedidos).toEqual([{ accion: 'update', columnas: CON_DETALLE, datos: { photo_path: NUEVA }, filtros: ESA_FOTO }]);
  });

  it('sin las columnas del detalle anda igual', async () => {
    const { client, pedidos } = clienteDePrueba((pedido) =>
      pideDetalle(pedido) ? { data: null, error: SIN_COLUMNA['42703'] } : { data: { ...FILA, photo_path: NUEVA }, error: null },
    );
    await expect(repositorio(conBucket(client)).cambiarFoto(ID, NUEVA, ANTERIOR)).resolves.toMatchObject({ photoRef: NUEVA });
    expect(pedidos.map(({ datos, filtros }) => ({ datos, filtros }))).toEqual(Array(2).fill({ datos: { photo_path: NUEVA }, filtros: ESA_FOTO }));
  });

  it('si ya no existe o tiene otra foto, null; si falla la red, avisa', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: null }));
    await expect(repositorio(client).cambiarFoto(ID, NUEVA, ANTERIOR)).resolves.toBeNull();
    await expect(repositorio(client).cambiarFoto('1', NUEVA, ANTERIOR)).resolves.toBeNull(); // un id que no es de esta tabla
    expect(pedidos).toHaveLength(1);
    const sinRed = clienteDePrueba(() => ({ data: null, error: SIN_RED }));
    await expect(repositorio(sinRed.client).cambiarFoto(ID, NUEVA, ANTERIOR)).rejects.toThrow('No pudimos guardar la prenda');
  });
});

it('editar sin mandar el nombre no lo toca', async () => {
  const { client, pedidos } = clienteDePrueba(() => ({ data: FILA, error: null }));
  const datos = { category: 'calzado', colorHex: '#26262B', colorName: 'Negro', secondaryColors: [], seasons: ['verano'], sporty: false, classic: false } as const;
  await repositorio(client).update(ID, { ...datos, secondaryColors: [], seasons: ['verano'] });
  expect(pedidos[0].datos).toMatchObject({ category: 'calzado' });
  expect(pedidos[0].datos).not.toHaveProperty('name');
});

describe('cambiarNombre', () => {
  const NUEVO = 'Nike SB Dunk Low Rodeo';
  const CON_ESE_NOMBRE = [['id', 'eq', ID], ['user_id', 'eq', ANA], ['name', 'eq', 'Zapatilla']];

  it('manda solo el nombre, y solo si sigue siendo el anterior', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: { ...FILA, name: NUEVO }, error: null }));
    await expect(repositorio(client).cambiarNombre(ID, NUEVO, 'Zapatilla')).resolves.toMatchObject({ id: ID, name: NUEVO });
    expect(pedidos).toEqual([{ accion: 'update', columnas: CON_DETALLE, datos: { name: NUEVO }, filtros: CON_ESE_NOMBRE }]);
  });

  it('si ya no existe o la persona le puso otro, null; si falla la red, avisa', async () => {
    const { client, pedidos } = clienteDePrueba(() => ({ data: null, error: null }));
    await expect(repositorio(client).cambiarNombre(ID, NUEVO, 'Zapatilla')).resolves.toBeNull();
    await expect(repositorio(client).cambiarNombre('1', NUEVO, 'Zapatilla')).resolves.toBeNull(); // un id que no es de esta tabla
    expect(pedidos).toHaveLength(1);
    const sinRed = clienteDePrueba(() => ({ data: null, error: SIN_RED }));
    await expect(repositorio(sinRed.client).cambiarNombre(ID, NUEVO, 'Zapatilla')).rejects.toThrow('No pudimos guardar la prenda');
  });
});

const migracion = (archivo: string) => readFileSync(join(__dirname, '../../../supabase/migrations', archivo), 'utf8').replace(/--.*$/gm, '');

describe('las migraciones de subtipo, material y accesorios', () => {
  const sql = migracion('20261231000000_garment_material_subtipo.sql');
  const conAccesorios = migracion('20270101000000_garment_accesorios.sql');
  const sentencias = sql.split(';').map((sentencia) => sentencia.trim().replace(/\s+/g, ' ')).filter(Boolean);
  const lista = (columna: string, de = sql) => {
    const valores = new RegExp(`check \\((?:${columna} is null or )?${columna} in \\(([^)]*)\\)`).exec(de)?.[1] ?? '';
    return [...valores.matchAll(/'([^']*)'/g)].map(([, valor]) => valor);
  };

  it('las listas son exactamente las del código', () => {
    expect(lista('subtipo', conAccesorios)).toEqual(Object.values(GARMENT_SUBTIPOS).flat());
    expect(lista('category', conAccesorios)).toEqual([...GARMENT_CATEGORIES]);
    expect(lista('subtipo', conAccesorios)).toEqual(expect.arrayContaining(lista('subtipo'))); // no saca ninguno
    expect(lista('material')).toEqual([...MATERIALES]);
  });

  it('solo suma las dos columnas opcionales con su validación, y se puede correr más de una vez', () => {
    expect(sentencias.map((sentencia) => sentencia.replace(/ check \(.*/, ''))).toEqual([
      'alter table public.garments add column if not exists subtipo text',
      'alter table public.garments add column if not exists material text',
      'alter table public.garments drop constraint if exists garments_subtipo_check',
      'alter table public.garments add constraint garments_subtipo_check',
      'alter table public.garments drop constraint if exists garments_material_check',
      'alter table public.garments add constraint garments_material_check',
    ]);
  });
});
