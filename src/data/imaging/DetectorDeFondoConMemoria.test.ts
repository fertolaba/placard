import type { FondoDeFoto } from '../../domain/services/FondoDeFoto';
import { DetectorDeFondoConMemoria } from './DetectorDeFondoConMemoria';

const mockGuardado = new Map<string, string>();
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async (key: string) => mockGuardado.get(key) ?? null),
  setItem: jest.fn(async (key: string, value: string) => void mockGuardado.set(key, value)),
}));

const foto = (photoRef: string | null, imageUri: string | null = 'https://firmada') => ({ id: 'g', photoRef, imageUri });
const CLARO: FondoDeFoto = { tipo: 'claro', luz: 0.93, prenda: null };
const MEDIDO: FondoDeFoto = { tipo: 'claro', luz: 1, prenda: { x: 0.1, y: 0.2, ancho: 0.5, alto: 0.6 } };

describe('DetectorDeFondoConMemoria', () => {
  let cuenta = 'ana';
  const detectar = jest.fn(async (): Promise<FondoDeFoto | null> => CLARO);
  const nuevo = () => new DetectorDeFondoConMemoria({ detectar }, async () => cuenta);

  beforeEach(() => {
    mockGuardado.clear();
    cuenta = 'ana';
    detectar.mockClear();
  });

  it('mira cada foto una sola vez, también después de reabrir la app', async () => {
    const detector = nuevo();
    expect(await detector.detectar(foto('a.jpg'))).toEqual(CLARO);
    expect(await detector.detectar(foto('a.jpg', 'https://firmada-manana'))).toEqual(CLARO);
    expect(await nuevo().detectar(foto('a.jpg'))).toEqual(CLARO);
    expect(detectar).toHaveBeenCalledTimes(1);
    await detector.detectar(foto('b.jpg'));
    expect(detectar).toHaveBeenCalledTimes(2);
  });

  it('lo recordado se sabe sin abrir la foto', async () => {
    expect(await nuevo().recordado(foto('a.jpg'))).toBeNull();
    await nuevo().detectar(foto('a.jpg'));
    detectar.mockClear();
    expect(await nuevo().recordado(foto('a.jpg'))).toEqual(CLARO);
    expect(await nuevo().recordado(foto(null, null))).toBeNull();
    expect(detectar).not.toHaveBeenCalled();
  });

  it('recuerda los tres fondos y dónde está la prenda', async () => {
    const fondos: FondoDeFoto[] = [CLARO, MEDIDO, { tipo: 'transparente' }, { tipo: 'otro' }];
    for (const [i, fondo] of fondos.entries()) {
      detectar.mockResolvedValueOnce(fondo);
      await nuevo().detectar(foto(`${i}.jpg`));
      expect(await nuevo().detectar(foto(`${i}.jpg`))).toEqual(fondo);
    }
    expect(detectar).toHaveBeenCalledTimes(4);
  });

  it('lo guardado antes de medir la prenda sirve enseguida, y se vuelve a mirar una sola vez', async () => {
    mockGuardado.set('placard.fondosDeFotos.ana', '{"a.jpg":0.93,"b.jpg":"o","c.jpg":"t"}');
    expect(await nuevo().recordado(foto('a.jpg'))).toEqual({ tipo: 'claro', luz: 0.93 });
    for (const otra of ['b.jpg', 'c.jpg']) await nuevo().detectar(foto(otra));
    expect(detectar).not.toHaveBeenCalled();
    detectar.mockResolvedValueOnce(MEDIDO);
    expect(await nuevo().detectar(foto('a.jpg'))).toEqual(MEDIDO);
    expect(await nuevo().detectar(foto('a.jpg'))).toEqual(MEDIDO);
    expect(detectar).toHaveBeenCalledTimes(1);
  });

  it('si no se pudo medir, sigue valiendo lo que se sabía', async () => {
    mockGuardado.set('placard.fondosDeFotos.ana', '{"a.jpg":0.93}');
    detectar.mockResolvedValueOnce(null);
    expect(await nuevo().detectar(foto('a.jpg'))).toEqual({ tipo: 'claro', luz: 0.93 });
  });

  it('lo que no se pudo leer no se guarda, y una prenda sin foto no se mira', async () => {
    detectar.mockResolvedValueOnce(null);
    expect(await nuevo().detectar(foto('a.jpg'))).toBeNull();
    expect(await nuevo().detectar(foto('a.jpg'))).toEqual(CLARO);
    expect(await nuevo().detectar(foto(null, null))).toBeNull();
    expect(detectar).toHaveBeenCalledTimes(2);
  });

  it('una foto recién sacada se mira, pero no queda en el teléfono: tampoco cuando después se guarda otra', async () => {
    const detector = nuevo();
    const local = foto(null, 'file:///cache/nueva.jpg');
    expect(await detector.detectar(local)).toEqual(CLARO);
    expect(await detector.recordado(local)).toBeNull();
    expect(mockGuardado.size).toBe(0);
    await detector.detectar(foto('a.jpg'));
    expect([...mockGuardado.values()]).toEqual(['{"a.jpg":[0.93]}']);
  });

  it('cada cuenta tiene lo suyo, y algo dañado no rompe', async () => {
    const detector = nuevo();
    await detector.detectar(foto('a.jpg'));
    cuenta = 'beto';
    await detector.detectar(foto('a.jpg'));
    expect(detectar).toHaveBeenCalledTimes(2);
    expect([...mockGuardado.keys()].sort()).toEqual(['placard.fondosDeFotos.ana', 'placard.fondosDeFotos.beto']);
    mockGuardado.set('placard.fondosDeFotos.ana', '{"a.jpg": 7, "b.jpg"');
    cuenta = 'ana';
    expect(await nuevo().detectar(foto('a.jpg'))).toEqual(CLARO);
  });
});
