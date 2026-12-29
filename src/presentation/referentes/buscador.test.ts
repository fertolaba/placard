import type { ResultadoReferente } from '../../domain/entities/Referente';
import { ReferentesError } from '../../domain/repositories/ReferenteCatalogRepository';
import { crearBuscador, ESPERA_BUSQUEDA_MS } from './buscador';

const persona = (nombre: string): ResultadoReferente => ({ id: `Q${nombre.length}`, nombre, ocupacion: 'cantante', fotoUrl: null });

/** Un buscador cuyas respuestas llegan cuando el test lo decide. */
function preparar() {
  const pedidos: { texto: string; responder: (nombres: string[]) => Promise<void>; fallar: (error: Error) => Promise<void> }[] = [];
  const buscar = jest.fn(
    (texto: string) =>
      new Promise<ResultadoReferente[]>((resolve, reject) => {
        const avisar = async () => {
          for (let i = 0; i < 5; i += 1) await Promise.resolve();
        };
        pedidos.push({
          texto,
          responder: (nombres) => {
            resolve(nombres.map(persona));
            return avisar();
          },
          fallar: (error) => {
            reject(error);
            return avisar();
          },
        });
      }),
  );
  const buscador = crearBuscador(buscar);
  const nombres = () => buscador.estado().resultados.map(({ nombre }) => nombre);
  const escribirYEsperar = (texto: string) => {
    buscador.escribir(texto);
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
  };
  return { buscador, buscar, pedidos, nombres, escribirYEsperar };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('buscador de referentes', () => {
  it('con menos de 3 letras no busca, aunque tenga espacios', () => {
    const { buscador, buscar, escribirYEsperar } = preparar();
    expect(buscador.estado().fase).toBe('inicial');
    escribirYEsperar('ba');
    expect(buscador.estado().fase).toBe('corto');
    escribirYEsperar('  ba  ');
    buscador.buscarYa();
    expect(buscar).not.toHaveBeenCalled();
  });

  it('espera 400 ms desde la última letra y busca una sola vez', () => {
    const { buscador, buscar } = preparar();
    buscador.escribir('bad');
    expect(buscador.estado().fase).toBe('buscando');
    jest.advanceTimersByTime(399);
    buscador.escribir('bad b');
    jest.advanceTimersByTime(399);
    expect(buscar).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(buscar.mock.calls).toEqual([['bad b']]);
  });

  it('una respuesta vieja no pisa a una más nueva', async () => {
    const { buscador, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('rosa');
    escribirYEsperar('rosalia');
    await pedidos[1].responder(['Rosalía']);
    await pedidos[0].responder(['Rosa Montero']);
    expect(nombres()).toEqual(['Rosalía']);
    expect(buscador.estado().fase).toBe('listo');
  });

  it('una respuesta que llega después de borrar el texto no aparece', async () => {
    const { buscador, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('rosa');
    buscador.escribir('');
    await pedidos[0].responder(['Rosa Montero']);
    expect(buscador.estado().fase).toBe('inicial');
    expect(nombres()).toEqual([]);
  });

  it('no repite la búsqueda si el texto no cambió o solo cambiaron los espacios', async () => {
    const { buscador, buscar, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('bad bunny');
    await pedidos[0].responder(['Bad Bunny']);
    escribirYEsperar('bad  bunny ');
    buscador.buscarYa();
    // Una letra de más, borrada enseguida: vuelve la respuesta que ya estaba.
    buscador.escribir('bad bunnyy');
    escribirYEsperar('bad bunny');
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscador.estado().fase).toBe('listo');
    expect(nombres()).toEqual(['Bad Bunny']);
  });

  it('mientras busca deja los resultados anteriores', async () => {
    const { buscador, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('rosa');
    await pedidos[0].responder(['Rosa Montero']);
    escribirYEsperar('rosal');
    expect(buscador.estado().fase).toBe('buscando');
    expect(nombres()).toEqual(['Rosa Montero']);
    await pedidos[1].responder([]);
    expect(buscador.estado()).toEqual({ fase: 'listo', resultados: [], motivo: null });
  });

  it('el botón Buscar del teclado no espera los 400 ms ni busca dos veces', () => {
    const { buscador, buscar } = preparar();
    buscador.escribir('drake');
    buscador.buscarYa();
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('si falla dice por qué, y Reintentar vuelve a buscar lo mismo', async () => {
    const { buscador, buscar, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('drake');
    await pedidos[0].fallar(new ReferentesError('sin-conexion'));
    expect(buscador.estado()).toEqual({ fase: 'error', resultados: [], motivo: 'sin-conexion' });

    buscador.reintentar();
    expect(buscador.estado().fase).toBe('buscando');
    await pedidos[1].responder(['Drake']);
    expect(buscar.mock.calls).toEqual([['drake'], ['drake']]);
    expect(nombres()).toEqual(['Drake']);
  });

  it('si el buscador no está disponible, no insiste con cada letra', async () => {
    const { buscador, buscar, pedidos, escribirYEsperar } = preparar();
    escribirYEsperar('drake');
    await pedidos[0].fallar(new ReferentesError('no-disponible'));
    escribirYEsperar('drake y');
    expect(buscar).toHaveBeenCalledTimes(1);
    expect(buscador.estado().motivo).toBe('no-disponible');
  });

  it('al cerrar la pantalla no sale la búsqueda que estaba en espera', () => {
    const { buscador, buscar } = preparar();
    const cerrar = buscador.suscribir(() => undefined);
    buscador.escribir('drake');
    cerrar();
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
    expect(buscar).not.toHaveBeenCalled();
  });
});
