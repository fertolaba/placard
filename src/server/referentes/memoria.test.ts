import { crearMemoria } from './memoria';

describe('la memoria', () => {
  const conReloj = () => {
    const reloj = { hora: 0 };
    return { reloj, memoria: crearMemoria<number | null>(() => new Date(reloj.hora), 1_000) };
  };

  it('recuerda hasta que vence; null también es un valor', () => {
    const { reloj, memoria } = conReloj();
    memoria.guardar('a', 1);
    memoria.guardar('nada', null);
    reloj.hora = 999;
    expect([memoria.leer('a'), memoria.leer('nada'), memoria.leer('otra')]).toEqual([1, null, undefined]);
    reloj.hora = 1_000;
    expect(memoria.leer('a')).toBeUndefined();
  });

  it('se limpia sola: lo vencido se va, y llena olvida lo más viejo', () => {
    const { reloj, memoria } = conReloj();
    for (let i = 0; i < 400; i++) memoria.guardar(`v${i}`, i);
    expect(memoria.cantidad()).toBe(300);
    expect([memoria.leer('v99'), memoria.leer('v100'), memoria.leer('v399')]).toEqual([undefined, 100, 399]);
    reloj.hora = 5_000;
    memoria.guardar('nueva', 1);
    expect(memoria.cantidad()).toBe(1);
  });
});
