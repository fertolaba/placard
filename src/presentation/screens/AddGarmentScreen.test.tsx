import { act } from 'react';
import { createRoot } from 'test-renderer';
import type { Garment } from '../../domain/entities/Garment';
import type { FichaAGuardar } from '../garmentForm/guardarConFoto';
import { COMO_ESTABA } from '../garmentForm/orientacionDeLaFoto';
import { AddGarmentScreen } from './AddGarmentScreen';

const mockAlGuardar = jest.fn((_prenda: Garment, _origen: FichaAGuardar['origenDelNombre']) => new Promise<null>(() => undefined)); // nunca termina
let mockCargadas = 0;
const mockAgregar = jest.fn(async (datos: Partial<Garment>) => ({ ...datos, id: `prenda-${(mockCargadas += 1)}` }) as Garment);

jest.mock('../../core/di/container', () => ({
  container: {
    addGarmentWithPhoto: { execute: (...datos: Parameters<typeof mockAgregar>) => mockAgregar(...datos) },
    reconocerCalzado: { alGuardar: (...datos: Parameters<typeof mockAlGuardar>) => mockAlGuardar(...datos) },
    getSession: { subscribe: () => () => undefined },
  },
}));
jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: { id: 'ana' } }) }));
jest.mock('expo-router', () => ({
  useNavigation: () => ({ isFocused: () => true }),
  useRouter: () => ({ canGoBack: () => true, back: () => undefined }),
}));
jest.mock('../components/AvisosDeTodaLaApp', () => ({ AvisosDeTodaLaApp: () => null }));
jest.mock('../components/garmentForm/GarmentForm', () => ({
  GarmentForm: (props: object) => jest.requireActual('react').createElement('Formulario', props),
}));
jest.mock('../components/ficha/RecienCargada', () => ({
  RecienCargada: (props: object) => jest.requireActual('react').createElement('YaEsta', props),
}));

const ficha = (origenDelNombre: FichaAGuardar['origenDelNombre']): FichaAGuardar => ({
  values: {
    name: 'Nike SB Dunk Low',
    category: 'calzado',
    seasons: ['verano'],
    sporty: false,
    classic: false,
    color: { name: 'Negro', hex: '#000000' },
    secondaryColors: [],
    newPhotoUri: null,
    espejada: false,
  },
  archivo: null,
  foto: COMO_ESTABA,
  refGuardada: null,
  archivoEspejado: false,
  origenDelNombre,
});

it('"ya está" aparece sin esperar a que se reconozca el modelo, y enseguida se puede cargar otra', async () => {
  const root = createRoot();
  const ver = (tipo: string) => root.container.queryAll(({ type }) => type === tipo)[0]?.props;
  await act(async () => root.render(<AddGarmentScreen />));

  const origenes = [
    { nombreAMano: false, modelo: 'Nike SB Dunk Low' },
    { nombreAMano: true, modelo: null },
  ];
  for (const origen of origenes) {
    await act(async () => ver('Formulario').onSubmit(ficha(origen)));
    expect(ver('YaEsta').prenda.name).toBe('Nike SB Dunk Low');
    await act(async () => ver('YaEsta').onOtra());
    expect(ver('Formulario').submitting).toBe(false);
  }
  expect(mockAlGuardar.mock.calls.map(([{ id }, origen]) => [id, origen])).toEqual([
    ['prenda-1', origenes[0]],
    ['prenda-2', origenes[1]],
  ]);
  await act(async () => root.unmount());
});

it('si no se pudo guardar, no se busca nada', async () => {
  mockAlGuardar.mockClear();
  mockAgregar.mockRejectedValueOnce(new Error('sin conexión'));
  const root = createRoot();
  await act(async () => root.render(<AddGarmentScreen />));
  const formulario = () => root.container.queryAll(({ type }) => type === 'Formulario')[0].props;
  await act(async () => formulario().onSubmit(ficha({ nombreAMano: false, modelo: null })));
  expect(formulario().error).toBe('No pudimos guardar la prenda. Probá de nuevo.');
  expect(mockAlGuardar).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});
