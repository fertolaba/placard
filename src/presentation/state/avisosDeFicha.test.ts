import { avisarEnLaFicha, escucharAvisosDeFicha } from './avisosDeFicha';

describe('los avisos de la ficha', () => {
  it('le llegan a la ficha de ese referente, también si salen de otra pantalla que ya se cerró', async () => {
    const deDrake = jest.fn();
    const deRosalia = jest.fn();
    const soltar = [escucharAvisosDeFicha('drake', deDrake), escucharAvisosDeFicha('Q1', deRosalia)];
    avisarEnLaFicha('Q1', 'Listo, esa foto no aparece más.');
    await Promise.resolve();
    avisarEnLaFicha('Q1', 'No se pudo ocultar la foto. Probá de nuevo.');
    expect(deRosalia.mock.calls).toEqual([['Listo, esa foto no aparece más.'], ['No se pudo ocultar la foto. Probá de nuevo.']]);
    expect(deDrake).not.toHaveBeenCalled();
    soltar.forEach((dejarDeEscuchar) => dejarDeEscuchar());
  });

  it('con la ficha cerrada no quedan guardados para la próxima', () => {
    const oyente = jest.fn();
    escucharAvisosDeFicha('drake', oyente)();
    avisarEnLaFicha('drake', 'tarde');
    const soltar = escucharAvisosDeFicha('drake', oyente);
    expect(oyente).not.toHaveBeenCalled();
    soltar();
  });
});
