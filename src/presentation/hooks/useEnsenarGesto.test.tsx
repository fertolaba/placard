import { act, useEffect } from 'react';
import { createRoot } from 'test-renderer';
import { GestoDelMazo } from '../../domain/usecases/GestoDelMazo';
import { useEnsenarGesto } from './useEnsenarGesto';

let mockReducido = false;
let mockLector = false;
let visto = false;
const mockGesto = new GestoDelMazo({ yaSeVio: async () => visto, anotar: async () => void (visto = true) });
jest.mock('../../core/di/container', () => ({
  container: {
    get gestoDelMazo() {
      return mockGesto;
    },
  },
}));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => mockReducido }));
jest.mock('./useLectorDePantalla', () => ({ useLectorDePantalla: () => mockLector }));

let ultimo: ReturnType<typeof useEnsenarGesto>;
const anotarUltimo = (valor: typeof ultimo) => void (ultimo = valor);
function Prueba({ sePuede }: { sePuede: boolean }) {
  const valor = useEnsenarGesto(sePuede);
  useEffect(() => anotarUltimo(valor));
  return null;
}
async function abrir(sePuede = true) {
  const root = createRoot();
  await act(async () => root.render(<Prueba sePuede={sePuede} />));
  const ensena = ultimo[0];
  const termina = () => act(async () => ultimo[1]());
  return { ensena, termina, cerrar: () => act(async () => root.unmount()) };
}

beforeEach(() => {
  [mockReducido, mockLector, visto] = [false, false, false];
});

it('se enseña la primera vez y no se repite', async () => {
  const primera = await abrir();
  expect(primera.ensena).toBe(true);
  await primera.termina();
  expect(ultimo[0]).toBe(false);
  await primera.cerrar();
  const segunda = await abrir();
  expect(segunda.ensena).toBe(false);
  await segunda.cerrar();
});

it('con "Reducir movimiento", VoiceOver o la pantalla tapada no se hace, y queda para otra vez', async () => {
  for (const preparar of [() => (mockReducido = true), () => (mockLector = true)]) {
    preparar();
    const pantalla = await abrir();
    expect(pantalla.ensena).toBe(false);
    await pantalla.cerrar();
    [mockReducido, mockLector] = [false, false];
  }
  const tapada = await abrir(false);
  expect(tapada.ensena).toBe(false);
  await tapada.cerrar();
  expect(visto).toBe(false);
});
