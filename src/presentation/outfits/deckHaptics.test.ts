import { ImpactFeedbackStyle } from 'expo-haptics';
import { createDeckHaptics } from './deckHaptics';

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Soft: 'soft', Rigid: 'rigid' },
  impactAsync: jest.fn(() => Promise.resolve()),
}));

describe('háptica del mazo', () => {
  it('guardar es un impacto medio y descartar uno leve', () => {
    const impact = jest.fn(() => Promise.resolve());
    const haptics = createDeckHaptics('ios', impact);
    haptics.decision('save');
    haptics.decision('skip');
    expect(impact.mock.calls).toEqual([[ImpactFeedbackStyle.Medium], [ImpactFeedbackStyle.Light]]);
  });

  it('cruzar el umbral es un toque leve', () => {
    const impact = jest.fn(() => Promise.resolve());
    createDeckHaptics('android', impact).threshold();
    expect(impact).toHaveBeenCalledWith(ImpactFeedbackStyle.Light);
  });

  it('en web no hace nada', () => {
    const impact = jest.fn(() => Promise.resolve());
    const haptics = createDeckHaptics('web', impact);
    haptics.decision('save');
    haptics.decision('skip');
    haptics.threshold();
    expect(impact).not.toHaveBeenCalled();
  });

  it('si el dispositivo no puede vibrar, no rompe', async () => {
    const impact = jest.fn(() => Promise.reject(new Error('sin motor háptico')));
    expect(() => createDeckHaptics('ios', impact).decision('save')).not.toThrow();
    await Promise.resolve(); // la promesa rechazada queda atrapada: Jest no ve un rechazo sin manejar
  });
});
