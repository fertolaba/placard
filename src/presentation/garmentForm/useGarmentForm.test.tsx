import { act } from 'react';
import { createRoot } from 'test-renderer';
import type { Garment } from '../../domain/entities/Garment';
import type { DetectionResult } from '../../domain/services/CategoryDetector';
import type { Punta } from '../../domain/services/orientacion';
import { useGarmentForm, type GarmentFormController } from './useGarmentForm';

const mockAnotados = new Map<string, string>();
let mockPunta: Punta | null = 'izquierda';
let mockModelo: string | null = null;
let mockElegida = 'file:///cache/nueva.jpg';
const mockDetectar = jest.fn(
  async (_uri: string): Promise<DetectionResult> => ({
    status: 'ok',
    detection: {
      type: mockModelo ?? 'Zapatilla',
      category: 'calzado',
      sleeve: null,
      grosor: null,
      seasons: ['verano'],
      cut: null,
      croppedEnDuda: false,
      modelo: mockModelo,
      punta: mockPunta,
      calzadoTipo: 'baja',
      sporty: false,
      classic: false,
      estampado: 'liso',
      formalidad: 'casual',
      subtipo: 'zapatilla',
      material: 'lona',
      dominantColor: { name: 'Verde', hex: '#2E7D32' },
      secondaryColors: [],
    },
  }),
);

jest.mock('../../core/di/container', () => ({
  container: {
    orientacionDelCalzado: {
      estaDecidida: async ({ id, photoRef }: Garment) => ['no', photoRef].includes(mockAnotados.get(id) ?? ''),
      dijoQueNo: async (id: string) => mockAnotados.get(id) === 'no',
      anotarQueNo: async (id: string) => void mockAnotados.set(id, 'no'),
    },
    detectGarmentColor: { execute: async () => null },
  },
}));
jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));
jest.mock('../hooks/useSePuedeGuardarDetalle', () => ({ useSePuedeGuardarDetalle: () => true }));
jest.mock('../hooks/usePhotoPicker', () => ({ usePhotoPicker: () => ({ pick: async () => mockElegida, error: null }) }));
jest.mock('../hooks/useCategoryDetection', () => ({
  useCategoryDetection: () => ({ detect: mockDetectar, retrying: false, available: true }),
}));
jest.mock('../hooks/useBackgroundRemoval', () => ({
  useBackgroundRemoval: () => ({ review: null, removing: false, available: false, notice: null, start: async () => undefined, dismiss: () => undefined }),
}));

const ZAPATILLA: Garment = {
  id: 'verdes',
  name: 'Zapatillas verdes',
  category: 'calzado',
  colorHex: '#2E7D32',
  colorName: 'Verde',
  secondaryColors: [],
  seasons: ['verano'],
  sporty: false,
  classic: false,
  photoRef: 'ana/a.jpg',
  imageUri: 'https://nube/a.jpg',
  createdAt: new Date(0),
};
const ESPEJADA = { espejada: true, giros: 0 };
const TAL_CUAL = { espejada: false, giros: 0 };

/** El formulario de verdad, con la cámara, la IA y lo anotado de mentira. Sin `prenda`, es una nueva. */
async function abrir(prenda?: Garment) {
  let form!: GarmentFormController;
  function Ficha({ guardada }: { guardada?: Garment }) {
    form = useGarmentForm(guardada);
    return null;
  }
  const root = createRoot();
  const dibujar = (guardada?: Garment) => act(async () => root.render(<Ficha guardada={guardada} />));
  await dibujar(prenda);
  return {
    form: () => form,
    hacer: (algo: (form: GarmentFormController) => unknown) => act(async () => void (await algo(form))),
    /** Como la ficha después de guardar: la prenda nueva y, si cambió, el archivo que quedó. */
    guardada: async (nueva: Garment, archivo: string | null) => {
      await act(async () => form.markSaved(nueva, archivo));
      await dibujar(nueva);
    },
  };
}
const analizar = (form: GarmentFormController) => form.analyzeAgain();
const deshacer = (form: GarmentFormController) => form.dispatch({ type: 'deshacerVuelta' });

beforeEach(() => {
  mockAnotados.clear();
  mockDetectar.mockClear();
  mockPunta = 'izquierda';
  mockModelo = null;
  mockElegida = 'file:///cache/nueva.jpg';
});

it('una foto nueva con la punta a la izquierda se ve espejada y con el aviso; a la derecha o sin saber, tal cual', async () => {
  for (const punta of ['izquierda', 'derecha', null] as const) {
    mockPunta = punta;
    const { form, hacer } = await abrir();
    await hacer((ficha) => ficha.choosePhoto('camera'));
    expect(form().foto).toEqual({ uri: mockElegida, orientacion: punta === 'izquierda' ? ESPEJADA : TAL_CUAL });
    expect(form().state.foto.seDioVueltaSola).toBe(punta === 'izquierda');
  }
});

it('"Deshacer" se anota en el momento y vale al volver a analizar, con otra foto, después de guardar y al reabrir', async () => {
  const { form, hacer, guardada } = await abrir(ZAPATILLA);
  await hacer(analizar);
  expect(form().foto?.orientacion).toEqual(ESPEJADA);
  expect(form().isDirty).toBe(true);
  await hacer(deshacer);
  expect(mockAnotados.get('verdes')).toBe('no');
  expect(form().foto?.orientacion).toEqual(TAL_CUAL);

  await hacer(analizar);
  expect(form().foto?.orientacion).toEqual(TAL_CUAL);
  await hacer((ficha) => ficha.choosePhoto('library'));
  expect(form().foto).toEqual({ uri: mockElegida, orientacion: TAL_CUAL });
  const conOtra = { ...ZAPATILLA, photoRef: 'ana/b.jpg', imageUri: 'https://nube/b.jpg' };
  await guardada(conOtra, mockElegida);
  await hacer(analizar);
  expect(form().foto?.orientacion).toEqual(TAL_CUAL);

  const reabierta = await abrir(conOtra);
  await reabierta.hacer(analizar);
  expect(reabierta.form().foto?.orientacion).toEqual(TAL_CUAL);
  expect(reabierta.form().state.foto.seDioVueltaSola).toBe(false);
});

it('una foto que ya se acomodó no se da vuelta sola al volver a analizarla; otra foto sí', async () => {
  mockAnotados.set('verdes', 'ana/a.jpg');
  const { form, hacer } = await abrir(ZAPATILLA);
  await hacer(analizar);
  expect(form().foto?.orientacion).toEqual(TAL_CUAL);
  await hacer((ficha) => ficha.choosePhoto('library'));
  expect(form().foto?.orientacion).toEqual(ESPEJADA);
});

it('la IA mira siempre el archivo sin tocar, y espejar no la vuelve a llamar ni cambia ningún dato', async () => {
  const { form, hacer } = await abrir(ZAPATILLA);
  const { draft } = form().state;
  await hacer((ficha) => ficha.dispatch({ type: 'espejar' }));
  await hacer((ficha) => ficha.dispatch({ type: 'girar' }));
  expect(form().state.draft).toBe(draft);
  expect(mockDetectar).not.toHaveBeenCalled();
  await hacer(analizar);
  expect(mockDetectar.mock.calls).toEqual([['https://nube/a.jpg']]);
});

it('después de guardar se ve igual, y la próxima edición parte del archivo nuevo', async () => {
  const { form, hacer, guardada } = await abrir(ZAPATILLA);
  await hacer((ficha) => ficha.dispatch({ type: 'espejar' }));
  const seVeia = form().foto;
  expect(form().fichaAGuardar()).toMatchObject({ archivo: 'https://nube/a.jpg', refGuardada: 'ana/a.jpg', foto: { orientacion: ESPEJADA } });

  await guardada({ ...ZAPATILLA, photoRef: 'ana/b.jpg', imageUri: 'https://nube/b.jpg' }, 'file:///cache/espejada.jpg');
  expect(form().foto).toEqual(seVeia);
  expect(form().isDirty).toBe(false);
  await hacer((ficha) => ficha.dispatch({ type: 'espejar' }));
  expect(form().foto).toEqual({ uri: 'https://nube/a.jpg', orientacion: TAL_CUAL }); // la segunda vez se ve como la primera foto
  expect(form().fichaAGuardar()).toMatchObject({ archivo: 'file:///cache/espejada.jpg', refGuardada: 'ana/b.jpg', foto: { orientacion: ESPEJADA } });
});

it('al guardar se sabe si el nombre lo puso la IA o lo escribió la persona', async () => {
  mockModelo = 'Nike SB Dunk Low';
  const { hacer } = await abrir();
  const aGuardar: unknown[] = [];
  await hacer((ficha) => ficha.choosePhoto('camera'));
  await hacer((ficha) => aGuardar.push(ficha.fichaAGuardar()));
  await hacer((ficha) => ficha.dispatch({ type: 'rename', name: 'Las del rec' }));
  await hacer((ficha) => aGuardar.push(ficha.fichaAGuardar()));
  expect(aGuardar).toMatchObject([
    { values: { name: 'Nike SB Dunk Low' }, origenDelNombre: { nombreAMano: false, modelo: 'Nike SB Dunk Low' } },
    { values: { name: 'Las del rec' }, origenDelNombre: { nombreAMano: true } },
  ]);
});

it('si otra pantalla cambió la foto, se sigue desde esa: al guardar otro dato o al no poder guardar', async () => {
  const cambiada = { ...ZAPATILLA, photoRef: 'ana/perfil.jpg', imageUri: 'https://nube/perfil.jpg' };
  const { form, hacer, guardada } = await abrir(ZAPATILLA);
  await guardada({ ...cambiada, name: 'Otro nombre' }, null);
  expect(form().foto).toEqual({ uri: cambiada.imageUri, orientacion: TAL_CUAL });

  await hacer((ficha) => ficha.dispatch({ type: 'espejar' }));
  await hacer((ficha) => ficha.tomarFoto('https://nube/otra.jpg'));
  expect(form().foto).toEqual({ uri: 'https://nube/otra.jpg', orientacion: TAL_CUAL });
  expect(form().isDirty).toBe(false);
});
