import { contrastRatio } from '../../core/utils/color';
import { toastColors } from './toastColors';

describe.each(['light', 'dark'] as const)('toast en modo %s', (scheme) => {
  it('el mensaje y "Deshacer" se leen sobre el fondo del toast', () => {
    const colors = toastColors(scheme);
    expect(contrastRatio(colors.text, colors.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(colors.action, colors.background)).toBeGreaterThanOrEqual(4.5);
  });
});
