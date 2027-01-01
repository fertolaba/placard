import type { AuthUser } from '../../domain/entities/AuthUser';
import type { DataSource } from '../config/env';

let mockDataSource: DataSource = 'local';
const mockPrenda = { id: 'de-ahora', name: 'Remera', category: 'arriba', colorHex: '#000000', colorName: 'Negro', imageUri: null, createdAt: '2026-12-31' };
const mockGuardados = JSON.stringify([{ id: 'de-verdad', garmentIds: ['una', 'otra'], styleId: null }]);

jest.mock('@shopify/react-native-skia', () => ({})); // no corre en las pruebas
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => mockGuardados }));
jest.mock('../../data/http/HttpClient', () => ({ HttpClient: jest.fn(() => ({ get: async () => [mockPrenda] })) }));
/** Un Supabase con la sesión de Ana y esa única prenda. */
const mockSupabase = () => {
  const consulta = { select: () => consulta, eq: () => consulta, order: () => consulta, then: (listo: (respuesta: object) => void) => listo(mockRespuesta) };
  return {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'ana', email: '', user_metadata: {} } } }, error: null }) },
    from: () => consulta,
  };
};
const mockRespuesta = { data: [{ id: 'de-ahora', name: 'Remera', category: 'arriba', seasons: [], photo_path: null, created_at: '2026-12-31' }], error: null };
jest.mock('../../data/supabase/supabaseClient', () => ({
  createSupabaseClient: () => (mockDataSource === 'supabase' ? mockSupabase() : null),
}));
jest.mock('../config/env', () => ({
  env: {
    dataSource: mockDataSource,
    apiUrl: 'http://servidor',
    geminiApiKey: '',
    geminiModel: '',
    geminiFallbackModel: '',
    supabaseUrl: '',
    supabaseAnonKey: '',
    bgRemoverUrl: '',
  },
}));

/** El contenedor de verdad, con las prendas de ahí y la sesión de Ana. */
function contenedor(dataSource: DataSource): typeof import('./container').container {
  mockDataSource = dataSource;
  let armado!: typeof import('./container');
  jest.isolateModules(() => {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { UnconfiguredAuthRepository } = require('../../data/repositories/UnconfiguredAuthRepository');
    jest.spyOn(UnconfiguredAuthRepository.prototype, 'getSession').mockResolvedValue({ id: 'ana' } as AuthUser);
    armado = require('./container');
    /* eslint-enable @typescript-eslint/no-require-imports */
  });
  return armado.container;
}

it('la limpieza de guardados anda con las prendas de Supabase, y nunca con las de prueba, las del teléfono ni las de otro servidor', async () => {
  const local = contenedor('local');
  await expect(local.getSavedOutfits.execute()).resolves.toHaveLength(1);
  await expect(local.getGarments.execute()).resolves.not.toHaveLength(0);
  await expect(local.limpiarGuardados.sinPrendas()).resolves.toBeNull();
  await expect(contenedor('sqlite').limpiarGuardados.sinPrendas()).resolves.toBeNull();
  const api = contenedor('api');
  await expect(api.getGarments.execute()).resolves.toHaveLength(1);
  await expect(api.limpiarGuardados.sinPrendas()).resolves.toBeNull();
  await expect(contenedor('supabase').limpiarGuardados.sinPrendas()).resolves.toMatchObject({ cuenta: 'ana', outfits: [{ id: 'de-verdad' }] });
});
