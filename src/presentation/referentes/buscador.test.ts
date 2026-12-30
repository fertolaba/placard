import { ARTISTAS } from '../../data/seed/artistas';
import { SAMPLE_REFERENTES } from '../../data/seed/referentes';
import type { ResultadoReferente } from '../../domain/entities/Referente';
import { ReferentesError, type BusquedaDeReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { conocidosDelBuscador } from '../../domain/services/resultadosReferentes';
import { crearBuscador, ESPERA_BUSQUEDA_MS, PAUSA_TOQUES_MS } from './buscador';

const persona = (nombre: string): ResultadoReferente => ({ id: `Q${nombre.length}`, nombre, ocupacion: 'cantante', fotoUrl: null });
const conId = (id: string, nombre: string): ResultadoReferente => ({ ...persona(nombre), id });

const RAUW_DE_INTERNET = { ...conId('Q61586861', 'Rauw Alejandro'), fotoUrl: 'https://upload.wikimedia.org/rauw.jpg' };
const BAD_BUNNY_DE_INTERNET = conId('Q44333953', 'Bad Bunny');
const SOLO_LOS_DE_LA_APP = { artistas: [], cargadosAMano: SAMPLE_REFERENTES, agregados: [], recientes: [] };
const DE_LA_APP = conocidosDelBuscador(SOLO_LOS_DE_LA_APP, null);
/** Lo que ve una cuenta nueva, que nunca abrió a nadie. */
const CUENTA_NUEVA = { ...SOLO_LOS_DE_LA_APP, artistas: ARTISTAS };
const CON_LA_LISTA = conocidosDelBuscador(CUENTA_NUEVA, null);

/** Un buscador cuyas respuestas llegan cuando el test lo decide. */
function preparar() {
  const pedidos: {
    texto: string;
    signal: AbortSignal;
    responder: (nombres: string[]) => Promise<void>;
    llegar: (resultados: ResultadoReferente[], parecidas?: boolean, exactos?: string[]) => Promise<void>;
    fallar: (error: Error) => Promise<void>;
  }[] = [];
  const buscar = jest.fn(
    (texto: string, signal: AbortSignal) =>
      new Promise<BusquedaDeReferentes>((resolve, reject) => {
        const avisar = async () => {
          for (let i = 0; i < 5; i += 1) await Promise.resolve();
        };
        const llegar = (resultados: ResultadoReferente[], parecidas = false, exactos: string[] = []) => {
          resolve({ resultados, exactos, parecidas });
          return avisar();
        };
        pedidos.push({
          texto,
          signal,
          responder: (nombres) => llegar(nombres.map(persona)),
          llegar,
          fallar: (error) => {
            reject(error);
            return avisar();
          },
        });
      }),
  );
  const buscador = crearBuscador(buscar);
  const nombres = () => buscador.estado().resultados.map(({ nombre }) => nombre);
  const ids = () => buscador.estado().resultados.map(({ id }) => id);
  const buscados = () => buscar.mock.calls.map(([texto]) => texto);
  const escribirYEsperar = (texto: string) => {
    buscador.escribir(texto);
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
  };
  return { buscador, buscar, buscados, pedidos, nombres, ids, escribirYEsperar };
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
    const { buscador, buscar, buscados } = preparar();
    buscador.escribir('bad');
    expect(buscador.estado().fase).toBe('buscando');
    jest.advanceTimersByTime(399);
    buscador.escribir('bad b');
    jest.advanceTimersByTime(399);
    expect(buscar).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(buscados()).toEqual(['bad b']);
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
    expect(buscador.estado()).toEqual({ fase: 'listo', resultados: [], motivo: null, nadieMas: false });
  });

  it('el botón Buscar del teclado no espera los 400 ms ni busca dos veces', () => {
    const { buscador, buscar } = preparar();
    buscador.escribir('drake');
    buscador.buscarYa();
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('si falla dice por qué, y Reintentar vuelve a buscar lo mismo', async () => {
    const { buscador, buscados, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('drake');
    await pedidos[0].fallar(new ReferentesError('sin-conexion'));
    expect(buscador.estado()).toEqual({ fase: 'error', resultados: [], motivo: 'sin-conexion', nadieMas: false });

    buscador.reintentar();
    expect(buscador.estado().fase).toBe('buscando');
    await pedidos[1].responder(['Drake']);
    expect(buscados()).toEqual(['drake', 'drake']);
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

describe('los que la app ya conoce', () => {
  it('"Rauw" aparece al instante, sin buscar, y al llegar de internet sigue siendo uno solo: el de la app', async () => {
    const { buscador, buscar, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    for (const texto of ['R', 'Ra', 'Rau', 'Rauw']) {
      buscador.escribir(texto);
      expect(ids()).toContain('rauw');
    }
    expect(ids()).toEqual(['rauw']);
    expect(buscar).not.toHaveBeenCalled();

    escribirYEsperar('Rauw Alejandro');
    expect(ids()).toEqual(['rauw']);
    buscador.buscarYa();
    await pedidos[0].llegar([RAUW_DE_INTERNET]);
    expect(ids()).toEqual(['rauw']);
    expect(buscador.estado().fase).toBe('listo');
  });

  it('con 1 o 2 letras se ven aunque todavía no se busque en internet', () => {
    const { buscador, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('dr');
    expect(buscador.estado().fase).toBe('corto');
    expect(ids()).toEqual(['drake']);
    escribirYEsperar('zz');
    expect(ids()).toEqual([]);
    buscador.escribir('');
    expect(buscador.estado()).toEqual({ fase: 'inicial', resultados: [], motivo: null, nadieMas: false });
  });

  it('si internet lo encuentra por un apodo, se muestra el de la app', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('benito');
    expect(ids()).toEqual([]);
    await pedidos[0].llegar([BAD_BUNNY_DE_INTERNET]);
    expect(ids()).toEqual(['bad-bunny']);
  });

  it('los de internet se suman abajo y los que ya se veían no cambian de lugar', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer([conId('Q1', 'Rosa López'), conId('Q2', 'Rosalía')]);
    escribirYEsperar('rosa');
    expect(ids()).toEqual(['Q1', 'Q2']);
    buscador.buscarYa();
    await pedidos[0].llegar([conId('Q3', 'Rosa Montero'), conId('Q2', 'Rosalía'), conId('Q4', 'Rosa Díaz')]);
    expect(ids()).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
  });

  it('los conocidos que llegan cuando ya hay lista van abajo, y reemplazan en su lugar al que ya se veía', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    escribirYEsperar('rau');
    await pedidos[0].llegar([RAUW_DE_INTERNET, conId('Q3', 'Raúl Pérez')]);
    buscador.conocer(conocidosDelBuscador({ ...SOLO_LOS_DE_LA_APP, recientes: [conId('Q4', 'Rau Silva')] }, null));
    expect(ids()).toEqual(['rauw', 'Q3', 'Q4']);
    expect(buscador.estado().fase).toBe('listo');
  });

  it('al escribir, el que se llama exactamente así pasa adelante', () => {
    const { buscador, ids } = preparar();
    buscador.conocer([conId('Q1', 'Rosalía'), conId('Q2', 'Rosa')]);
    buscador.escribir('ros');
    expect(ids()).toEqual(['Q1', 'Q2']);
    buscador.escribir('rosa');
    expect(ids()).toEqual(['Q2', 'Q1']);
  });

  it('cada letra los vuelve a ordenar: los que empiezan con lo escrito, antes que el resto', () => {
    const { buscador, ids } = preparar();
    buscador.conocer([conId('Q1', 'Zoe Martín'), conId('Q2', 'María'), conId('Q3', 'Mar')]);
    buscador.escribir('m');
    expect(ids()).toEqual(['Q2', 'Q3', 'Q1']);
    buscador.escribir('mar');
    expect(ids()).toEqual(['Q3', 'Q2', 'Q1']);
    buscador.escribir('mart');
    expect(ids()).toEqual(['Q1']);
  });

  it('un perfil que no ve a los artistas de la app los encuentra por internet', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(conocidosDelBuscador(SOLO_LOS_DE_LA_APP, 'femenino'));
    escribirYEsperar('rauw');
    expect(ids()).toEqual([]);
    await pedidos[0].llegar([RAUW_DE_INTERNET]);
    expect(ids()).toEqual(['Q61586861']);
  });
});

describe('la lista ordena, no limita', () => {
  const CRIS_MJ = 'Q111425015';
  const DEL_VALLE = conId('Q274069', 'Cristina del Valle');
  const AGUILERA = conId('Q41594', 'Cristina Aguilera');
  const CRIS = conId('Q77', 'Cris');

  /** Una cuenta nueva que escribe letra por letra, como en el teléfono. */
  const conLaLista = (conocidos = CON_LA_LISTA) => {
    const prueba = preparar();
    prueba.buscador.conocer(conocidos);
    const tipear = (texto: string) => {
      for (let i = 1; i <= texto.length; i += 1) prueba.buscador.escribir(texto.slice(0, i));
      jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
    };
    return { ...prueba, tipear };
  };

  it('"Cris": en una cuenta nueva aparece Cris MJ, sin salir a internet, y se puede pedir más', () => {
    const { buscador, buscar, ids, tipear } = conLaLista();
    tipear('Cris');
    jest.advanceTimersByTime(60_000);
    expect(ids()).toEqual([CRIS_MJ]);
    expect(buscador.estado().fase).toBe('conocidos');
    expect(buscar).not.toHaveBeenCalled();
  });

  it('al pedir más, los demás van abajo sin mover a nadie, aunque alguno se llame justo así', async () => {
    const { buscador, buscados, pedidos, ids, tipear } = conLaLista();
    tipear('Cris');
    buscador.buscarYa();
    expect(buscador.estado().fase).toBe('buscando');
    expect(ids()).toEqual([CRIS_MJ]);
    await pedidos[0].llegar([CRIS, AGUILERA, conId(CRIS_MJ, 'Cris MJ'), DEL_VALLE], false, [CRIS.id]);
    expect(buscados()).toEqual(['Cris']);
    expect(ids()).toEqual([CRIS_MJ, CRIS.id, AGUILERA.id, DEL_VALLE.id]);
    expect(buscador.estado()).toMatchObject({ fase: 'listo', nadieMas: false });
    expect(buscador.valeElToque()).toBe(true);
    buscador.buscarYa(); // el botón del teclado, después: ya están
    expect(buscados()).toEqual(['Cris']);
  });

  it('si no hay nadie más, lo dice', async () => {
    const { buscador, pedidos, ids, tipear } = conLaLista();
    tipear('Cris');
    buscador.buscarYa();
    await pedidos[0].llegar([conId(CRIS_MJ, 'Cris MJ')]);
    expect(ids()).toEqual([CRIS_MJ]);
    expect(buscador.estado().nadieMas).toBe(true);
    buscador.escribir('Cri');
    expect(buscador.estado().nadieMas).toBe(false);
  });

  it('"Cristina del Valle" aparece sola, sin tocar nada', async () => {
    const { buscados, pedidos, ids, tipear } = conLaLista();
    tipear('Cristina del Valle');
    expect(buscados()).toEqual(['Cristina del Valle']);
    expect(ids()).toEqual([]);
    await pedidos[0].llegar([DEL_VALLE], false, [DEL_VALLE.id]);
    expect(ids()).toEqual([DEL_VALLE.id]);
  });

  it.each([
    ['asap', 'A$AP Rocky'],
    ['carti', 'Playboi Carti'],
    ['rosalia', 'Rosalía'],
    ['conejo malo', 'Bad Bunny'],
  ])('"%s" encuentra a %s sin internet', (texto, nombre) => {
    const { buscar, nombres, tipear } = conLaLista();
    tipear(texto);
    expect(nombres()[0]).toBe(nombre);
    expect(buscar).not.toHaveBeenCalled();
  });

  it('"playboy carti": primero el parecido de la lista y después internet, sin repetirlo', async () => {
    const { buscados, pedidos, nombres, tipear } = conLaLista();
    tipear('playboy carti');
    expect(nombres()).toEqual(['Playboi Carti']);
    expect(buscados()).toEqual(['playboy carti']);
    await pedidos[0].llegar([conId('Q27671080', 'Playboi Carti')], false, ['Q27671080']);
    expect(nombres()).toEqual(['Playboi Carti']);
  });

  it('si en internet hay alguien que sí se llama así, el parecido se va y el toque que iba a él no abre a otro', async () => {
    const { buscador, pedidos, nombres, tipear } = conLaLista();
    tipear('Marina');
    expect(nombres()).toContain('María Becerra');
    await pedidos[0].llegar([conId('Q214582', 'Marina')], false, ['Q214582']);
    expect(nombres()).toEqual(['Marina']);
    expect(buscador.valeElToque()).toBe(false);
  });

  it('haberlo abierto antes no lo sube, y no se repite nadie entre la lista, los de la app, los de la cuenta e internet', async () => {
    const recientes = [DEL_VALLE, conId(CRIS_MJ, 'Cris MJ'), conId('rauw', 'Rauw Alejandro')];
    const agregados = [{ ...SAMPLE_REFERENTES[0], id: DEL_VALLE.id, nombre: DEL_VALLE.nombre, enWikidata: undefined }];
    const { buscador, pedidos, ids, tipear } = conLaLista(conocidosDelBuscador({ ...CUENTA_NUEVA, agregados, recientes }, null));
    tipear('Cris');
    expect(ids()).toEqual([CRIS_MJ, DEL_VALLE.id]);
    buscador.buscarYa();
    await pedidos[0].llegar([DEL_VALLE, AGUILERA, conId(CRIS_MJ, 'Cris MJ')]);
    expect(ids()).toEqual([CRIS_MJ, DEL_VALLE.id, AGUILERA.id]);

    // Abrir a uno de internet lo suma a los recientes: la lista no se mueve.
    buscador.conocer(conocidosDelBuscador({ ...CUENTA_NUEVA, agregados, recientes: [AGUILERA, ...recientes] }, null));
    expect(ids()).toEqual([CRIS_MJ, DEL_VALLE.id, AGUILERA.id]);

    buscador.escribir('rauw');
    buscador.buscarYa();
    await pedidos[1].llegar([RAUW_DE_INTERNET]);
    expect(ids()).toEqual(['rauw']);
  });

  it('al volver a un texto por el que ya se pidió más, están todos sin buscar de nuevo', async () => {
    const { buscador, buscar, pedidos, ids, tipear } = conLaLista();
    tipear('Cris');
    buscador.buscarYa();
    await pedidos[0].llegar([AGUILERA]);
    buscador.escribir('Cris M');
    expect(buscador.estado().fase).toBe('conocidos');
    buscador.escribir('Cris');
    expect(buscador.estado().fase).toBe('listo');
    expect(ids()).toEqual([CRIS_MJ, AGUILERA.id]);
    expect(buscar).toHaveBeenCalledTimes(1);
  });

  it('con 1 o 2 letras se ven, pero todavía no se puede pedir más', () => {
    const { buscador, buscar, nombres, tipear } = conLaLista();
    tipear('Cr');
    expect(nombres()).toContain('Cris MJ');
    expect(buscador.estado().fase).toBe('corto');
    buscador.buscarYa();
    expect(buscar).not.toHaveBeenCalled();
  });

  it('si los conocidos llegan mientras espera para buscar, ya no busca', () => {
    const { buscador, buscar, ids } = preparar();
    buscador.escribir('cris');
    buscador.conocer(CON_LA_LISTA);
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
    expect(ids()).toEqual([CRIS_MJ]);
    expect(buscador.estado().fase).toBe('conocidos');
    expect(buscar).not.toHaveBeenCalled();
  });
});

describe('los nombres parecidos', () => {
  const PARECIDO = conId('Q9', 'Raúl Cáceres');

  it('si ya se ve alguien que coincide, no se muestran', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('rauw');
    buscador.buscarYa();
    await pedidos[0].llegar([PARECIDO], true);
    expect(ids()).toEqual(['rauw']);
    expect(buscador.estado().nadieMas).toBe(true);
  });

  it('si no coincide nadie, se muestran: era un error de tipeo', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('rauw alejndro');
    expect(ids()).toEqual(['rauw']); // el de la app, sin esperar a internet
    await pedidos[0].llegar([RAUW_DE_INTERNET, PARECIDO], true);
    expect(ids()).toEqual(['rauw', 'Q9']);
  });

  it('se van si después aparece un conocido que coincide', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    escribirYEsperar('rauw');
    await pedidos[0].llegar([PARECIDO], true);
    expect(ids()).toEqual(['Q9']);
    buscador.conocer(DE_LA_APP);
    expect(ids()).toEqual(['rauw']);
  });
});

describe('al cambiar lo escrito', () => {
  it('corta la búsqueda anterior en el acto, y lo que conteste después no cambia nada', async () => {
    const { buscador, pedidos, escribirYEsperar } = preparar();
    escribirYEsperar('rauw');
    escribirYEsperar('rauw a');
    expect(pedidos[0].signal.aborted).toBe(true);
    expect(pedidos[1].signal.aborted).toBe(false);
    buscador.escribir('rauw al');
    expect(pedidos[1].signal.aborted).toBe(true); // sin esperar a que salga la nueva

    const antes = buscador.estado();
    await pedidos[0].llegar([conId('Q9', 'Rauw Otro')]);
    await pedidos[1].fallar(new Error('AbortError'));
    expect(buscador.estado()).toBe(antes);
    expect(antes.fase).toBe('buscando');
  });

  it('volver al texto de una búsqueda que se cortó sin contestar la pide de nuevo', async () => {
    const { buscador, buscados, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('bad bunny');
    buscador.escribir('bad bunnyy');
    escribirYEsperar('bad bunny');
    expect(buscados()).toEqual(['bad bunny', 'bad bunny']);
    await pedidos[1].responder(['Bad Bunny']);
    expect(nombres()).toEqual(['Bad Bunny']);
  });

  it('si ya había contestado usa esa respuesta, aunque la de la letra de más haya llegado a salir', async () => {
    const { buscador, buscados, pedidos, nombres, escribirYEsperar } = preparar();
    escribirYEsperar('bad bunny');
    await pedidos[0].responder(['Bad Bunny']);
    escribirYEsperar('bad bunnyy');
    escribirYEsperar('bad bunny');
    expect(pedidos[1].signal.aborted).toBe(true);
    expect(buscados()).toEqual(['bad bunny', 'bad bunnyy']);
    expect(buscador.estado().fase).toBe('listo');
    expect(nombres()).toEqual(['Bad Bunny']);
  });

  it('si es otra búsqueda, de los de internet quedan solo los que coinciden', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    escribirYEsperar('benito');
    await pedidos[0].llegar([BAD_BUNNY_DE_INTERNET, conId('Q3', 'Benito Martínez')]);
    buscador.escribir('benito m'); // sigue siendo la misma
    expect(ids()).toEqual(['Q44333953', 'Q3']);
    buscador.escribir('martinez');
    expect(ids()).toEqual(['Q3']);
    buscador.escribir('drake');
    expect(ids()).toEqual([]);
  });

  it('al llegar la respuesta salen los que ya no valen y el resto queda en su lugar', async () => {
    const { pedidos, ids, escribirYEsperar } = preparar();
    escribirYEsperar('ros');
    await pedidos[0].llegar([conId('Q1', 'Ross Lynch'), conId('Q2', 'Rosa Montero'), conId('Q3', 'Rosalía')]);
    escribirYEsperar('rosa');
    await pedidos[1].llegar([conId('Q4', 'Rosa'), conId('Q3', 'Rosalía')]);
    expect(ids()).toEqual(['Q4', 'Q2', 'Q3']); // Rosa Montero no vino, pero va con lo escrito; Rosa se llama justo así
  });
});

describe('quien se llama exactamente como lo escrito', () => {
  const CLARKE = conId('Q1', 'Emilia Clarke');
  const JONES = conId('Q2', 'Emilia Jones');
  const EMILIA = conId('Q3', 'Emilia');

  it('"emili" y después "emilia": Emilia pasa adelante sin esperar a internet, y los demás no cambian entre sí', async () => {
    const { pedidos, ids, escribirYEsperar, buscador } = preparar();
    escribirYEsperar('emili');
    await pedidos[0].llegar([CLARKE, JONES, EMILIA, conId('Q4', 'Emiliano Zapata')]);
    expect(ids()).toEqual(['Q1', 'Q2', 'Q3', 'Q4']);
    buscador.escribir('ÉMILIA'); // sin importar tildes ni mayúsculas
    expect(ids()).toEqual(['Q3', 'Q1', 'Q2', 'Q4']);
  });

  it('también si recién llega de internet, y entonces los que ya se veían bajan un lugar', async () => {
    const { pedidos, ids, escribirYEsperar } = preparar();
    escribirYEsperar('emili');
    await pedidos[0].llegar([CLARKE, JONES]);
    escribirYEsperar('emilia');
    expect(ids()).toEqual(['Q1', 'Q2']);
    await pedidos[1].llegar([EMILIA, JONES, CLARKE]);
    expect(ids()).toEqual(['Q3', 'Q1', 'Q2']);
  });

  it('vale el nombre artístico que dice la función, solo para esa búsqueda y detrás de quien se llama así', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    const MERNES = conId('Q5', 'Emilia Mernes');
    escribirYEsperar('emili');
    await pedidos[0].llegar([CLARKE, MERNES, EMILIA]);
    escribirYEsperar('emilia');
    await pedidos[1].llegar([EMILIA, MERNES, CLARKE], false, ['Q3', 'Q5']);
    expect(ids()).toEqual(['Q3', 'Q5', 'Q1']);
    buscador.escribir('emilia c');
    expect(ids()).toEqual(['Q3', 'Q5', 'Q1']); // ya no es exacto nadie: nadie se mueve
  });

  it('el de la app también pasa adelante por un nombre artístico que dijo la función', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('benito');
    await pedidos[0].llegar([conId('Q7', 'Benito Pérez'), BAD_BUNNY_DE_INTERNET], false, [BAD_BUNNY_DE_INTERNET.id]);
    expect(ids()).toEqual(['bad-bunny', 'Q7']);
  });

  describe(`los toques de los ${PAUSA_TOQUES_MS} ms siguientes`, () => {
    /** Emilia acaba de pasar al primer lugar. */
    const conLaListaMovida = async () => {
      const prueba = preparar();
      prueba.escribirYEsperar('emili');
      await prueba.pedidos[0].llegar([CLARKE, EMILIA]);
      expect(prueba.buscador.valeElToque()).toBe(true); // llegó una lista, pero no se movió nadie
      prueba.buscador.escribir('emilia');
      return prueba.buscador;
    };

    it('no abren a nadie; después, sí', async () => {
      const buscador = await conLaListaMovida();
      expect(buscador.valeElToque()).toBe(false);
      jest.advanceTimersByTime(PAUSA_TOQUES_MS - 1);
      expect(buscador.valeElToque()).toBe(false);
      jest.advanceTimersByTime(1);
      buscador.apoyarElDedo();
      expect(buscador.valeElToque()).toBe(true);
    });

    it('tampoco abre un toque que empezó en la pausa y terminó después, y no arrastra al siguiente', async () => {
      const buscador = await conLaListaMovida();
      jest.advanceTimersByTime(PAUSA_TOQUES_MS - 20);
      buscador.apoyarElDedo();
      jest.advanceTimersByTime(80);
      expect(buscador.valeElToque()).toBe(false);
      expect(buscador.valeElToque()).toBe(true); // el lector de pantalla no apoya el dedo
    });

    it('si se adelanta alguien que llega de internet, también; si ya estaba primero, no hay pausa', async () => {
      const { buscador, pedidos, escribirYEsperar } = preparar();
      escribirYEsperar('emilia');
      await pedidos[0].llegar([EMILIA, CLARKE]);
      expect(buscador.valeElToque()).toBe(true); // no había nadie a la vista
      escribirYEsperar('emilia jones');
      await pedidos[1].llegar([JONES]);
      expect(buscador.valeElToque()).toBe(false);
    });

    it('sumar gente abajo no frena los toques', async () => {
      const { buscador, pedidos, escribirYEsperar } = preparar();
      buscador.conocer([EMILIA]);
      escribirYEsperar('emilia');
      buscador.buscarYa();
      await pedidos[0].llegar([EMILIA, CLARKE, JONES]);
      expect(buscador.valeElToque()).toBe(true);
    });
  });
});

describe('cuando internet falla', () => {
  it('los conocidos se siguen viendo y buscando, y al escribir otra cosa se vuelve a intentar', async () => {
    const { buscador, buscar, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('rauw');
    buscador.buscarYa();
    await pedidos[0].fallar(new ReferentesError('sin-conexion'));
    expect(buscador.estado()).toMatchObject({ fase: 'error', motivo: 'sin-conexion' });
    expect(ids()).toEqual(['rauw']);
    escribirYEsperar('drake');
    expect(ids()).toEqual(['drake']);
    expect(buscador.estado()).toMatchObject({ fase: 'conocidos', motivo: null });
    escribirYEsperar('anitta');
    expect(buscar).toHaveBeenCalledTimes(2);
  });

  it('un error de tipeo se perdona igual: el parecido de la app queda', async () => {
    const { buscador, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('rauw alejndro');
    await pedidos[0].fallar(new ReferentesError('sin-conexion'));
    expect(ids()).toEqual(['rauw']);
  });

  it('si no está disponible no insiste con cada letra, pero los conocidos se siguen actualizando', async () => {
    const { buscador, buscar, pedidos, ids, escribirYEsperar } = preparar();
    buscador.conocer(DE_LA_APP);
    escribirYEsperar('rauw');
    buscador.buscarYa();
    await pedidos[0].fallar(new ReferentesError('no-disponible'));
    for (const [texto, esperados] of [['drake', ['drake']], ['dr', ['drake']], ['', []]] as const) {
      escribirYEsperar(texto);
      expect(ids()).toEqual(esperados);
      expect(buscador.estado().motivo).toBe('no-disponible');
    }
    expect(buscar).toHaveBeenCalledTimes(1);
  });
});

describe('al cerrar la pantalla', () => {
  it('corta la búsqueda en camino y, si se vuelve a ver, la retoma', async () => {
    const { buscador, buscar, pedidos, nombres, escribirYEsperar } = preparar();
    const cerrar = buscador.suscribir(() => undefined);
    escribirYEsperar('drake');
    cerrar();
    expect(pedidos[0].signal.aborted).toBe(true);
    await pedidos[0].fallar(new Error('AbortError'));
    expect(buscador.estado().fase).toBe('buscando'); // cortada no es un error

    buscador.suscribir(() => undefined);
    jest.advanceTimersByTime(ESPERA_BUSQUEDA_MS);
    expect(buscar).toHaveBeenCalledTimes(2);
    await pedidos[1].responder(['Drake']);
    expect(nombres()).toEqual(['Drake']);
  });
});
