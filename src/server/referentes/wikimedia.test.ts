import type { BusquedaDeReferentes } from '../../domain/repositories/ReferenteCatalogRepository';
import { MAX_PERSONAS_POR_BUSQUEDA } from './contract';
import { crearCronometro } from './cronometro';
import { crearWikimediaDePrueba, pasosSeguidos, type MundoDePrueba, type PedidoDePrueba, type PersonaDePrueba } from './testing/wikimediaDePrueba';
import { agenteWikimedia, createWikimedia, ESPERA_FOTOS_MS, ESPERA_OTRA_WIKI_MS, type OpcionesDeBusqueda } from './wikimedia';

const HOY = () => new Date('2026-12-28T15:00:00Z');
const CC = { licencia: 'CC BY-SA 4.0', autor: 'Ana', licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0' };

const MESSI: PersonaDePrueba = {
  id: 'Q615',
  nombre: 'Lionel Messi',
  alias: ['Leo Messi', 'La Pulga'],
  instagram: 'leomessi',
  nacimiento: '1987-06-24',
  ocupaciones: ['Q937857'],
  descripcion: 'futbolista argentino',
  foto: CC,
};
const ALGUIEN = { nacimiento: '1990-01-01' };
const RAUW: PersonaDePrueba = { ...ALGUIEN, id: 'Q61586861', nombre: 'Rauw Alejandro', descripcion: 'cantante puertorriqueño', foto: CC };
const SESION_DE_RAUW: PersonaDePrueba = {
  ...ALGUIEN,
  id: 'Q119800523',
  nombre: 'Rauw Alejandro: BZRP Music Sessions, Vol. 56',
  descripcion: 'sencillo de Bizarrap y Rauw Alejandro de 2023',
  esPersona: false,
};
const CACERES: PersonaDePrueba = { ...ALGUIEN, id: 'Q3930827', nombre: 'Raúl Alejandro Cáceres', descripcion: 'futbolista paraguayo', ocupaciones: ['Q937857'] };
const RAE: PersonaDePrueba = { ...ALGUIEN, id: 'Q16301948', nombre: 'Alejandro Rae', descripcion: 'actor de cine español-canadiense', ocupaciones: ['Q33999'] };
const APOLD: PersonaDePrueba = { ...ALGUIEN, id: 'Q2892656', nombre: 'Raúl Apold', redirecciones: ['Raúl Alejandro Apold'], descripcion: 'político argentino', ocupaciones: ['Q82955'] };
const BAD_BUNNY: PersonaDePrueba = {
  id: 'Q44333953',
  nombre: 'Bad Bunny',
  nacimiento: '1994-03-10',
  descripcion: 'cantante puertorriqueño',
  ocupaciones: ['Q2252262', 'Q177220'],
};
const ROSALIA: PersonaDePrueba = { id: 'Q28843759', nombre: 'Rosalía', nacimiento: '1992-09-25', genero: 'Q6581072', descripcion: 'cantante española' };
const LOMBARDO: PersonaDePrueba = { id: 'Q286587', nombre: 'Rosalía Lombardo', nacimiento: '1918-12-13', muerte: '1920-12-06' };
const MENOR: PersonaDePrueba = { id: 'Q900', nombre: 'Menor', nacimiento: '2010-05-05' };
const SIN_FECHA: PersonaDePrueba = { id: 'Q901', nombre: 'Sin Fecha' };
const POLITICO: PersonaDePrueba = { id: 'Q902', nombre: 'Político', nacimiento: '1960-01-01', ocupaciones: ['Q82955'] };
const DISCO: PersonaDePrueba = { id: 'Q903', nombre: 'Un Disco', nacimiento: '1990-01-01', esPersona: false };

function crear(mundo: MundoDePrueba) {
  const { fetchImpl, pedidos } = crearWikimediaDePrueba(mundo);
  const wikimedia = createWikimedia({ fetchImpl, now: HOY, sleep: async () => undefined });
  const buscar = (texto: string, opciones?: OpcionesDeBusqueda) => wikimedia.buscarPersonas(texto, opciones);
  return { wikimedia, buscar, pedidos };
}
const sitios = (pedidos: PedidoDePrueba[]) => pedidos.map(({ sitio }) => sitio);
const ids = ({ resultados }: BusquedaDeReferentes) => resultados.map(({ id }) => id);
const idsPedidos = (pedidos: PedidoDePrueba[], props: string) =>
  pedidos.filter(({ parametros }) => parametros.get('props')?.startsWith(props)).flatMap(({ parametros }) => parametros.get('ids')!.split('|'));
/** A quiénes se les pidió todo a Wikidata. */
const revisados = (pedidos: PedidoDePrueba[]) => idsPedidos(pedidos, 'claims');
const ocupacionesPedidas = (pedidos: PedidoDePrueba[]) => idsPedidos(pedidos, 'labels');

describe('a quién muestra el buscador', () => {
  it('"Rauw Alejandro" trae solo a Rauw Alejandro, y a Wikidata va solo su id', async () => {
    const { buscar, pedidos } = crear({ personas: [RAUW, SESION_DE_RAUW, CACERES, RAE, APOLD] });
    expect(await buscar('Rauw Alejandro')).toEqual({
      resultados: [{ id: RAUW.id, nombre: 'Rauw Alejandro', ocupacion: 'cantante', fotoUrl: expect.stringMatching(/^https:\/\/thumb\.wikimedia\.org\/.+\.jpg$/) }],
      exactos: [RAUW.id],
      parecidas: false,
    });
    expect(revisados(pedidos)).toEqual([RAUW.id]);
  });

  it('con un error de tipeo aparece igual, como parecida', async () => {
    const { buscar, pedidos } = crear({ personas: [RAUW, SESION_DE_RAUW, CACERES, APOLD] });
    expect(await buscar('rauw alejndro')).toMatchObject({ resultados: [{ id: RAUW.id }], exactos: [], parecidas: true });
    expect(revisados(pedidos)).toEqual([RAUW.id]);
  });

  it('un futbolista no aparece, ni se muestran parecidos si se escribió su nombre; su ficha se completa igual', async () => {
    const { buscar, wikimedia, pedidos } = crear({ personas: [MESSI, RAE], en: [MESSI.id] });
    expect(await buscar('Lionel Messi')).toEqual({ resultados: [], exactos: [], parecidas: false });
    expect(revisados(pedidos)).toEqual([]);
    expect(await buscar('messi')).toEqual({ resultados: [expect.objectContaining({ id: RAE.id })], exactos: [], parecidas: true });
    expect(await wikimedia.getPersona(MESSI.id)).toMatchObject({ persona: { nombre: 'Lionel Messi', ocupacion: 'futbolista' }, foto: { autor: 'Ana' } });
  });

  it('un deportista del que Wikipedia no dice nada tampoco: lo descarta Wikidata, y su ficha sigue abriendo', async () => {
    const { buscar, wikimedia } = crear({ personas: [{ ...MESSI, descripcion: undefined }] });
    expect(await buscar('messi')).toEqual({ resultados: [], exactos: [], parecidas: false });
    expect((await wikimedia.getPersona(MESSI.id))?.persona.ocupacion).toBe('futbolista');
  });

  it('un director que también actúa no aparece, y un actor que también dirige sí', async () => {
    const director: PersonaDePrueba = { ...ALGUIEN, id: 'Q3772', nombre: 'Quentin Tarantino', ocupaciones: ['Q33999'], descripcion: 'director de cine, guionista, productor y actor estadounidense' };
    expect((await crear({ personas: [director] }).buscar('quentin tarantino')).resultados).toEqual([]);
    const actor = { ...director, descripcion: 'actor, director y guionista estadounidense' };
    expect((await crear({ personas: [actor] }).buscar('quentin tarantino')).resultados).toHaveLength(1);
  });

  it('quien fue deportista y es actor aparece si su descripción dice actor, y no si dice futbolista', async () => {
    const johnson: PersonaDePrueba = { ...ALGUIEN, id: 'Q10738', nombre: 'Dwayne Johnson', ocupaciones: ['Q937857', 'Q33999', 'Q183945'] };
    const buscarCon = (descripcion: string) => crear({ personas: [{ ...johnson, descripcion }] }).buscar('dwayne johnson');
    expect((await buscarCon('actor y exfutbolista estadounidense')).resultados).toMatchObject([{ ocupacion: 'actor y productor discográfico' }]);
    expect((await buscarCon('futbolista y actor estadounidense')).resultados).toEqual([]);
  });

  it.each<[string, Partial<PersonaDePrueba>]>([
    ['por una redirección de Wikipedia', { redirecciones: ['Benito Martínez Ocasio'] }],
    ['por un alias de Wikidata', { alias: ['Benito Antonio Martínez Ocasio'] }],
  ])('un apodo cuenta como su nombre: %s', async (_, conApodo) => {
    const otro: PersonaDePrueba = { ...ALGUIEN, id: 'Q7', nombre: 'Berto Martín', descripcion: 'actor español', ocupaciones: ['Q33999'] };
    const { buscar } = crear({ personas: [otro, { ...BAD_BUNNY, ...conApodo }] });
    expect(await buscar('benito martinez')).toEqual({ resultados: [expect.objectContaining({ id: BAD_BUNNY.id, nombre: 'Bad Bunny' })], exactos: [], parecidas: false });
  });

  it('el nombre exacto va primero, también si es uno artístico: dice cuáles son y pone antes a quien se llama así', async () => {
    const actriz = (id: string, nombre: string): PersonaDePrueba => ({ ...ALGUIEN, id, nombre, descripcion: 'actriz', ocupaciones: ['Q33999'], enIngles: true, foto: CC });
    const mernes: PersonaDePrueba = { ...actriz('Q3', 'Emilia Mernes'), alias: ['Emilia'], enIngles: false, foto: undefined };
    const { buscar } = crear({ personas: [actriz('Q1', 'Emilia Clarke'), { ...RAUW, id: 'Q2', nombre: 'Emilia Canta' }, mernes, { ...mernes, id: 'Q4', nombre: 'Emilia', alias: [] }] });
    expect(ids(await buscar('emili'))).toEqual(['Q2', 'Q1', 'Q3', 'Q4']);
    const emilia = await buscar('emilia');
    expect(ids(emilia)).toEqual(['Q4', 'Q3', 'Q2', 'Q1']);
    expect(emilia.exactos).toEqual(['Q4', 'Q3']);
  });

  it('la aclaración del título no es parte del nombre', async () => {
    const { buscar } = crear({ personas: [{ ...ROSALIA, titulo: 'Rosalía (cantante)' }] });
    expect((await buscar('cantante')).parecidas).toBe(true);
    expect((await buscar('rosalia')).parecidas).toBe(false);
  });

  it('un menor de edad, alguien sin fecha de nacimiento y alguien que murió de chico no aparecen', async () => {
    const { buscar } = crear({ personas: [MENOR, ROSALIA, SIN_FECHA, LOMBARDO, POLITICO, DISCO] });
    expect(ids(await buscar('rosalia'))).toEqual([ROSALIA.id]);
    for (const { id, nombre } of [MENOR, SIN_FECHA, LOMBARDO]) expect(ids(await buscar(nombre))).not.toContain(id);
  });

  it('sin una descripción que alcance no se descarta a nadie: decide Wikidata', async () => {
    const { buscar, pedidos } = crear({ personas: [{ ...BAD_BUNNY, descripcion: undefined }, { ...RAE, nombre: 'Bad Actor', descripcion: 'celebridad' }] });
    expect(ids(await buscar('bad'))).toEqual([BAD_BUNNY.id, RAE.id]);
    expect(revisados(pedidos)).toEqual([BAD_BUNNY.id, RAE.id]);
  });

  it('orden: nombre exacto, música, modelos y actores; a igualdad, los dos idiomas, la foto y el orden de Wikipedia', async () => {
    const una = (id: string, nombre: string, rubro: 'actor' | 'cantante' | 'modelo', extra: Partial<PersonaDePrueba> = {}): PersonaDePrueba => ({
      ...ALGUIEN,
      id,
      nombre,
      descripcion: rubro,
      ocupaciones: [{ actor: 'Q33999', cantante: 'Q177220', modelo: 'Q4610556' }[rubro]],
      ...extra,
    });
    const personas = [
      una('Q1', 'Ana Actriz', 'actor'),
      una('Q2', 'Ana Modelo', 'modelo'),
      una('Q3', 'Ana Canta', 'cantante'),
      una('Q4', 'Ana Canta Con Foto', 'cantante', { foto: CC }),
      una('Q5', 'Ana Canta En Inglés', 'cantante', { enIngles: true }),
      una('Q6', 'Ana', 'actor'),
    ];
    const orden = ['Q6', 'Q5', 'Q4', 'Q3', 'Q2', 'Q1'];
    expect(ids(await crear({ personas }).buscar('ana'))).toEqual(orden);
    // Que Commons no conteste no los cambia de lugar.
    expect(ids(await crear({ personas, caidos: ['commons.wikimedia.org'] }).buscar('ana'))).toEqual(orden);
  });

  describe('los más leídos', () => {
    const una = (id: string, nombre: string, lecturas?: number, extra: Partial<PersonaDePrueba> = {}): PersonaDePrueba => ({
      ...ALGUIEN,
      id,
      nombre,
      lecturas,
      descripcion: 'cantante',
      ...extra,
    });

    it('van primero, detrás del nombre exacto, y las lecturas vienen en la misma consulta', async () => {
      const actriz = una('Q3', 'Ana Actriz', 900, { descripcion: 'actriz', ocupaciones: ['Q33999'] });
      const { buscar, pedidos } = crear({ personas: [una('Q1', 'Ana Poco', 5), una('Q2', 'Ana Mucho', 700), actriz, una('Q4', 'Ana', 1)] });
      expect(ids(await buscar('ana'))).toEqual(['Q4', 'Q3', 'Q2', 'Q1']);
      expect(sitios(pedidos).filter((sitio) => sitio.endsWith('wikipedia.org'))).toHaveLength(2); // una por idioma, como siempre
    });

    it('se suman las de las dos Wikipedias', async () => {
      const personas = [una('Q1', 'Ana Una', 60), una('Q2', 'Ana Dos', 40, { enIngles: true, descripcionEn: 'singer' })];
      expect(ids(await crear({ personas, en: ['Q2'] }).buscar('ana'))).toEqual(['Q2', 'Q1']);
    });

    it('si faltan las de alguien no se compara: queda el orden de siempre', async () => {
      const personas = [una('Q1', 'Ana Poco', 5), una('Q2', 'Ana Sin Dato'), una('Q3', 'Ana Mucho', 700)];
      expect(ids(await crear({ personas }).buscar('ana'))).toEqual(['Q1', 'Q2', 'Q3']);
    });

    it('con más de 6 que coinciden, se revisa a los más leídos', async () => {
      const personas = Array.from({ length: 8 }, (_, i) => una(`Q${i + 1}`, `Ana ${i + 1}`, i + 1));
      expect(ids(await crear({ personas }).buscar('ana'))).toEqual(['Q8', 'Q7', 'Q6', 'Q5', 'Q4', 'Q3']);
    });
  });

  it(`a Wikidata se le piden como mucho ${MAX_PERSONAS_POR_BUSQUEDA}, primero las que prometen; sin nadie, una lista vacía`, async () => {
    const sinDescripcion = Array.from({ length: 5 }, (_, i) => ({ ...ALGUIEN, id: `Q${i + 1}`, nombre: `Persona ${i + 1}` }));
    const cantantes = Array.from({ length: 7 }, (_, i) => ({ ...ALGUIEN, id: `Q${i + 11}`, nombre: `Persona ${i + 11}`, descripcion: 'cantante' }));
    const { buscar, pedidos } = crear({ personas: [...sinDescripcion, ...cantantes.slice(0, 4)] });
    expect((await buscar('persona')).resultados).toHaveLength(MAX_PERSONAS_POR_BUSQUEDA);
    expect(revisados(pedidos)).toEqual(['Q11', 'Q12', 'Q13', 'Q14', 'Q1', 'Q2']);
    expect((await crear({ personas: cantantes }).buscar('persona')).resultados).toHaveLength(6);
    expect(await crear({ personas: [] }).buscar('zzz')).toEqual({ resultados: [], exactos: [], parecidas: false });
  });

  it('un artista que está solo en inglés aparece aunque en español haya otro con un nombre parecido', async () => {
    const martha: PersonaDePrueba = { ...ALGUIEN, id: 'Q1', nombre: 'Martha Raye', descripcion: 'actriz y cantante estadounidense', ocupaciones: ['Q33999', 'Q177220'] };
    const raye: PersonaDePrueba = { ...ALGUIEN, id: 'Q2', nombre: 'Raye', titulo: 'Raye (singer)', descripcionEn: 'English singer', sinArticulo: true, enIngles: true };
    const { buscar, pedidos } = crear({ personas: [martha, raye], es: ['Q1'], en: ['Q2', 'Q1'] });
    expect(await buscar('raye')).toMatchObject({ resultados: [{ id: 'Q2' }, { id: 'Q1' }], exactos: ['Q2'], parecidas: false });
    expect(revisados(pedidos)).toEqual(['Q2', 'Q1']); // cada una una sola vez, aunque Martha esté en las dos
  });

  it('con más de 6, a Wikidata van primero los exactos, después los que coinciden en parte y al final los parecidos', async () => {
    const una = (n: number, nombre: string, extra: Partial<PersonaDePrueba> = {}): PersonaDePrueba => ({ ...ALGUIEN, id: `Q${n}`, nombre, ...extra });
    const enParte = [1, 2, 3, 4, 5, 6].map((n) => una(n, `Ana ${n}`, { descripcion: 'cantante' }));
    const exacta = una(9, 'Ana', { descripcionEn: 'singer' });
    const enIngles = una(10, 'Ana Smith', { descripcionEn: 'actress' });
    const cantantes = crear({ personas: [...enParte, exacta, enIngles], es: enParte.map(({ id }) => id), en: ['Q10', 'Q9'] });
    await cantantes.buscar('ana');
    expect(revisados(cantantes.pedidos)).toEqual(['Q9', 'Q1', 'Q10', 'Q2', 'Q3', 'Q4']); // los de los dos idiomas se intercalan

    // Sin una descripción que alcance, nadie es seguro: van también los parecidos, pero al final.
    const dudosos = crear({ personas: [una(1, 'Otra'), una(2, 'Ana Pérez'), una(3, 'Ana'), una(4, 'Hana')], es: ['Q1', 'Q2', 'Q4'], en: ['Q3'] });
    await dudosos.buscar('ana');
    expect(revisados(dudosos.pedidos)).toEqual(['Q3', 'Q2', 'Q1', 'Q4']);
  });
});

describe('cuántos pedidos hace', () => {
  const LENTOS = { 'es.wikipedia.org': 15, 'en.wikipedia.org': 15, 'www.wikidata.org': 15, 'commons.wikimedia.org': 15 };

  it('una búsqueda común son como mucho 3 pasos seguidos: las fotos y las ocupaciones que faltan van a la vez', async () => {
    const conocida = crear({ personas: [RAUW, CACERES], demoras: LENTOS });
    await conocida.buscar('rauw alejandro');
    expect(sitios(conocida.pedidos)).toEqual(['es.wikipedia.org', 'en.wikipedia.org', 'www.wikidata.org', 'commons.wikimedia.org']);
    expect(pasosSeguidos(conocida.pedidos)).toBe(3);

    const conOtroOficio = crear({ personas: [{ ...RAUW, ocupaciones: ['Q177220', 'Q82955'] }], demoras: LENTOS });
    await conOtroOficio.buscar('rauw alejandro');
    expect(conOtroOficio.pedidos).toHaveLength(5);
    expect(pasosSeguidos(conOtroOficio.pedidos)).toBe(3);
  });

  it.each<[string, string, Partial<MundoDePrueba>]>([
    ['con un error de tipeo', 'rauw alejndro', {}],
    ['de alguien que está solo en inglés', 'rauw alejandro', { es: [CACERES.id], en: [RAUW.id] }],
  ])('una búsqueda %s también son 3 pasos', async (_, texto, mundo) => {
    const { buscar, pedidos } = crear({ personas: [{ ...RAUW, ocupaciones: ['Q177220', 'Q82955'] }, CACERES], demoras: LENTOS, ...mundo });
    expect(ids(await buscar(texto))).toEqual([RAUW.id]);
    expect(pedidos).toHaveLength(5);
    expect(pasosSeguidos(pedidos)).toBe(3);
  });

  it('si una persona sale en las dos Wikipedias, vale su descripción en español', async () => {
    const { buscar } = crear({ personas: [{ ...ALGUIEN, id: 'Q8', nombre: 'Juan Pérez', descripcion: 'futbolista', descripcionEn: 'Argentine singer' }], en: ['Q8'] });
    expect((await buscar('juan perez')).resultados).toEqual([]);
  });

  it('las ocupaciones comunes no se piden nunca; las demás, una sola vez', async () => {
    const { wikimedia, buscar, pedidos } = crear({ personas: [RAUW, { ...MESSI, descripcion: undefined }] });
    await buscar('rauw');
    expect(ocupacionesPedidas(pedidos)).toEqual([]);
    await wikimedia.getPersona(MESSI.id);
    await buscar('messi');
    expect(ocupacionesPedidas(pedidos)).toEqual(['Q937857']);
  });

  it('repetir una búsqueda o abrir un resultado no vuelve a pedir lo que ya se sabe', async () => {
    const { wikimedia, buscar, pedidos } = crear({ personas: [RAUW] });
    const primera = await buscar('Rauw');
    const gastados = pedidos.length;
    expect(await buscar(' rauw ')).toEqual(primera);
    expect(pedidos).toHaveLength(gastados);
    expect((await wikimedia.getPersona(RAUW.id))?.foto?.autor).toBe('Ana');
    expect(pedidos.slice(gastados).map(({ parametros }) => parametros.get('prop'))).toEqual(['extracts']);
  });

  it('al escribir otra letra, a quien ya se revisó no se lo pide de nuevo, tampoco si no se muestra', async () => {
    const { buscar, pedidos } = crear({ personas: [ROSALIA, LOMBARDO] });
    await buscar('rosal');
    const gastados = pedidos.length;
    expect(ids(await buscar('rosali'))).toEqual([ROSALIA.id]);
    expect(sitios(pedidos.slice(gastados))).toEqual(['es.wikipedia.org', 'en.wikipedia.org']);
  });

  it('se presenta con el nombre de la app en todos los pedidos', async () => {
    const { buscar, pedidos } = crear({ personas: [RAUW] });
    await buscar('rauw');
    expect(pedidos.length).toBeGreaterThanOrEqual(3);
    for (const { headers } of pedidos) expect(headers['User-Agent']).toBe(agenteWikimedia());
  });
});

describe('cuando algo tarda o falla', () => {
  it('si una de las dos Wikipedias está caída alcanza con la otra y no se recuerda; si fallan las dos, avisa', async () => {
    const mundo = { personas: [RAUW], en: [RAUW.id] };
    const sinEspanol = crear({ ...mundo, caidos: ['es.wikipedia.org'] });
    expect(ids(await sinEspanol.buscar('rauw'))).toEqual([RAUW.id]);
    const gastados = sinEspanol.pedidos.length;
    await sinEspanol.buscar('rauw');
    expect(sinEspanol.pedidos.length).toBeGreaterThan(gastados);
    expect(ids(await crear({ ...mundo, caidos: ['en.wikipedia.org'] }).buscar('rauw'))).toEqual([RAUW.id]);
    await expect(crear({ ...mundo, caidos: ['es.wikipedia.org', 'en.wikipedia.org'] }).buscar('rauw')).rejects.toMatchObject({ code: 'red' });
  });

  it('si no se encontró a nadie y falló una de las dos, avisa: no se sabe si está', async () => {
    await expect(crear({ personas: [RAUW], es: [], caidos: ['en.wikipedia.org'] }).buscar('rauw')).rejects.toMatchObject({ code: 'red' });
  });

  it('si una falla y la otra encontró a alguien, no se la prueba de nuevo ni se la espera; si no encontró a nadie, sí', async () => {
    const enIngles = (pedidos: PedidoDePrueba[]) => sitios(pedidos).filter((sitio) => sitio === 'en.wikipedia.org').length;
    const conAlguien = crear({ personas: [RAUW], caidos: ['en.wikipedia.org'], demoras: { 'es.wikipedia.org': 15 } });
    const resumen = crearCronometro();
    expect(ids(await conAlguien.buscar('rauw', { cronometro: resumen }))).toEqual([RAUW.id]);
    expect(resumen.resumen()).toContain('sin una Wikipedia');
    const sinNadie = crear({ personas: [MESSI], caidos: ['en.wikipedia.org'] });
    await expect(sinNadie.buscar('messi')).rejects.toMatchObject({ code: 'red' });
    expect(enIngles(sinNadie.pedidos)).toBe(2);
  });

  describe('una Wikipedia que tarda', () => {
    beforeEach(() => void jest.useFakeTimers({ now: HOY() }));
    afterEach(() => void jest.useRealTimers());
    /** Cuánto tardó en contestar, en milisegundos. */
    const cuantoTarda = async (busqueda: Promise<BusquedaDeReferentes>) => {
      const desde = Date.now();
      let hasta = NaN;
      void busqueda.finally(() => (hasta = Date.now()));
      await jest.advanceTimersByTimeAsync(20_000);
      return hasta - desde;
    };

    it.each([
      ['en.wikipedia.org', 'es.wikipedia.org'],
      ['es.wikipedia.org', 'en.wikipedia.org'],
    ])('si %s no contesta, a los ' + ESPERA_OTRA_WIKI_MS + ' ms la búsqueda sale igual con la otra, y no se recuerda', async (lenta) => {
      const { buscar, pedidos } = crear({ personas: [RAUW], en: [RAUW.id], demoras: { [lenta]: 60_000 } });
      const busqueda = buscar('rauw');
      expect(await cuantoTarda(busqueda)).toBe(ESPERA_OTRA_WIKI_MS);
      expect(await busqueda).toMatchObject({ resultados: [{ id: RAUW.id, fotoUrl: expect.stringMatching(/^https:/) }], parecidas: false });
      expect(pedidos.filter(({ cortado }) => cortado).map(({ sitio }) => sitio)).toEqual([lenta]);
      const gastados = pedidos.length;
      const otraVez = buscar('rauw');
      await cuantoTarda(otraVez);
      expect(pedidos.length).toBeGreaterThan(gastados);
    });

    it('si las dos tardan, sigue con la primera que encuentre a alguien', async () => {
      const { buscar } = crear({ personas: [RAUW], en: [RAUW.id], demoras: { 'es.wikipedia.org': 1_500, 'en.wikipedia.org': 4_000 } });
      expect(await cuantoTarda(buscar('rauw'))).toBe(1_500);
    });

    it('si la que contestó no encontró a nadie, espera a la otra: puede estar solo ahí', async () => {
      const { buscar } = crear({ personas: [RAUW, MESSI], es: [MESSI.id], en: [RAUW.id], demoras: { 'en.wikipedia.org': 3_000 } });
      const busqueda = buscar('rauw');
      expect(await cuantoTarda(busqueda)).toBe(3_000);
      expect(ids(await busqueda)).toEqual([RAUW.id]);
    });

    it('si contestan las dos antes, no espera de más', async () => {
      const { buscar } = crear({ personas: [RAUW], en: [RAUW.id], demoras: { 'es.wikipedia.org': 200, 'en.wikipedia.org': 300 } });
      expect(await cuantoTarda(buscar('rauw'))).toBe(300);
    });
  });

  it('una foto sin licencia no se muestra, pero la persona sí', async () => {
    expect((await crear({ personas: [{ ...RAUW, foto: { autor: 'Ana' } }] }).buscar('rauw')).resultados).toMatchObject([{ id: RAUW.id, fotoUrl: null }]);
  });

  it('si Commons no contesta, los resultados van sin foto', async () => {
    const { buscar } = crear({ personas: [RAUW], caidos: ['commons.wikimedia.org'] });
    expect((await buscar('rauw')).resultados).toMatchObject([{ id: RAUW.id, fotoUrl: null }]);
  });

  describe('las fotos que tardan', () => {
    beforeEach(() => void jest.useFakeTimers({ now: HOY() }));
    afterEach(() => void jest.useRealTimers());

    it(`los nombres salen igual a los ${ESPERA_FOTOS_MS} ms, y la próxima vez ya están las fotos`, async () => {
      const { buscar, wikimedia, pedidos } = crear({ personas: [RAUW], demoras: { 'commons.wikimedia.org': 3_000 } });
      const listo = jest.fn();
      const primera = buscar('rauw').finally(listo);
      await jest.advanceTimersByTimeAsync(ESPERA_FOTOS_MS - 1);
      expect(listo).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(listo).toHaveBeenCalled();
      expect(await primera).toMatchObject({ resultados: [{ nombre: 'Rauw Alejandro', fotoUrl: null }], parecidas: false });

      await jest.advanceTimersByTimeAsync(3_000); // llegaron cuando ya se había contestado
      const gastados = pedidos.length;
      expect((await buscar('rauw')).resultados[0].fotoUrl).toMatch(/^https:/);
      expect(sitios(pedidos.slice(gastados))).toEqual(['es.wikipedia.org', 'en.wikipedia.org']);
      expect((await wikimedia.getPersona(RAUW.id))?.foto).toMatchObject({ autor: 'Ana' });
    });

    it('abrir la ficha antes de que lleguen no la deja sin foto: las espera', async () => {
      const { buscar, wikimedia } = crear({ personas: [RAUW], demoras: { 'commons.wikimedia.org': 3_000 } });
      const busqueda = buscar('rauw');
      await jest.advanceTimersByTimeAsync(ESPERA_FOTOS_MS);
      await busqueda;
      const persona = wikimedia.getPersona(RAUW.id);
      await jest.advanceTimersByTimeAsync(3_000);
      expect((await persona)?.foto).toMatchObject({ autor: 'Ana' });
    });

    it('que se corte la búsqueda después de contestar no corta las fotos que faltaban', async () => {
      const { buscar, pedidos } = crear({ personas: [RAUW], demoras: { 'commons.wikimedia.org': 3_000 } });
      const corte = new AbortController();
      const busqueda = buscar('rauw', { signal: corte.signal });
      await jest.advanceTimersByTimeAsync(ESPERA_FOTOS_MS);
      await busqueda;
      corte.abort(); // Supabase avisa recién cuando la función contesta
      await jest.advanceTimersByTimeAsync(3_000);
      expect(pedidos.some(({ cortado }) => cortado)).toBe(false);
      expect((await buscar('rauw')).resultados[0].fotoUrl).toMatch(/^https:/);
    });

    it('un pedido de fotos que falla tarde no rompe nada', async () => {
      const { buscar } = crear({ personas: [RAUW], demoras: { 'commons.wikimedia.org': 3_000 }, caidos: ['commons.wikimedia.org'] });
      const busqueda = buscar('rauw');
      await jest.advanceTimersByTimeAsync(ESPERA_FOTOS_MS);
      await expect(busqueda).resolves.toMatchObject({ resultados: [{ fotoUrl: null }] });
      await jest.advanceTimersByTimeAsync(10_000);
    });
  });

  it('el contacto es solo el que se configura: sin eso, o con algo que no es un contacto, no lleva ninguno', () => {
    expect(agenteWikimedia()).toMatch(/^Pilchapp\//);
    expect(agenteWikimedia()).not.toMatch(/@|https?:/);
    expect(agenteWikimedia(' https://ejemplo.org/app\n')).toBe('Pilchapp/1.0 (https://ejemplo.org/app) Supabase-Edge-Function');
    expect(agenteWikimedia('app@ejemplo.org')).toContain('(app@ejemplo.org)');
    for (const malo of ['mi app', 'http://ejemplo.org', 'https://ejemplo.org/a\r\nX-Otro: 1', 'app@ejemplo.org) otro (', 'https://ñandú.org']) {
      expect(agenteWikimedia(malo)).toBe(agenteWikimedia());
    }
  });

  it('si Wikimedia pide esperar mucho, no insiste ni manda más pedidos hasta que pase', async () => {
    let hora = HOY().getTime();
    const { fetchImpl } = crearWikimediaDePrueba({ personas: [MESSI] });
    const frenado = jest.fn(fetchImpl).mockResolvedValueOnce({ ok: false, status: 429, headers: new Headers({ 'Retry-After': '40' }) } as Response);
    const esperas: number[] = [];
    const sleep = async (ms: number) => void esperas.push(ms);
    const wikimedia = createWikimedia({ fetchImpl: frenado, now: () => new Date(hora), sleep });
    await expect(wikimedia.getPersona('Q615')).rejects.toMatchObject({ code: 'http_429' });
    await expect(wikimedia.getPersona('Q615')).rejects.toMatchObject({ code: 'http_429' });
    expect(frenado).toHaveBeenCalledTimes(1);
    expect(esperas).toEqual([]);
    hora += 41_000;
    expect((await wikimedia.getPersona('Q615'))?.persona.nombre).toBe('Lionel Messi');
  });

  it('si pide esperar poco, espera lo que pide y prueba una vez más', async () => {
    const { fetchImpl } = crearWikimediaDePrueba({ personas: [MESSI] });
    const frenado = jest.fn(fetchImpl).mockResolvedValueOnce({ ok: false, status: 429, headers: new Headers({ 'Retry-After': '3' }) } as Response);
    let hora = HOY().getTime();
    const esperas: number[] = [];
    const sleep = async (ms: number) => {
      esperas.push(ms);
      hora += ms;
    };
    const wikimedia = createWikimedia({ fetchImpl: frenado, now: () => new Date(hora), sleep });
    expect((await wikimedia.getPersona('Q615'))?.persona.nombre).toBe('Lionel Messi');
    expect(esperas).toEqual([3_000]);
  });

  it('si Wikimedia frena un pedido, prueba una vez más; si lo rechaza, no', async () => {
    const { fetchImpl } = crearWikimediaDePrueba({ personas: [MESSI] });
    const buscarCon = async (status: number) => {
      const frenado = jest.fn(fetchImpl).mockResolvedValueOnce({ ok: false, status } as Response);
      const wikimedia = createWikimedia({ fetchImpl: frenado, now: HOY, sleep: async () => undefined });
      const persona = await wikimedia.getPersona('Q615').catch((error: { code: string }) => error.code);
      return typeof persona === 'string' ? persona : persona?.persona.nombre;
    };
    expect(await buscarCon(429)).toBe('Lionel Messi');
    expect(await buscarCon(503)).toBe('Lionel Messi');
    expect(await buscarCon(403)).toBe('http_403');
  });

  it('un pedido que no contesta se corta solo', async () => {
    const fetchImpl = ((_: string, { signal }: RequestInit) =>
      new Promise((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    await expect(createWikimedia({ fetchImpl, timeoutMs: 5 }).buscarPersonas('messi')).rejects.toMatchObject({ code: 'red' });
  });
});

describe('cancelar una búsqueda', () => {
  const hastaQue = async (listo: () => boolean) => {
    while (!listo()) await new Promise((resolve) => setImmediate(resolve));
  };

  it('en el medio de Wikidata: corta ese pedido, no sale ninguno más y no queda nada en memoria', async () => {
    const mundo = { personas: [RAUW, { ...BAD_BUNNY, descripcion: undefined }], en: [BAD_BUNNY.id], demoras: { 'www.wikidata.org': 20 } };
    for (const texto of ['rauw', 'bad bunny']) {
      const { buscar, pedidos } = crear(mundo);
      const corte = new AbortController();
      const busqueda = buscar(texto, { signal: corte.signal });
      await hastaQue(() => sitios(pedidos).includes('www.wikidata.org'));
      const gastados = pedidos.length;
      corte.abort();
      await expect(busqueda).rejects.toMatchObject({ name: 'WikimediaError', code: 'cancelada' });
      await new Promise((resolve) => setTimeout(resolve, 40));
      expect(pedidos).toHaveLength(gastados);
      expect(pedidos[gastados - 1]).toMatchObject({ sitio: 'www.wikidata.org', cortado: true });

      expect((await buscar(texto)).resultados).toHaveLength(1);
      expect(sitios(pedidos.slice(gastados))).toContain('www.wikidata.org');
    }
  });

  it('en el medio de Wikipedia corta las dos y no pasa a Wikidata, y mientras se esperan las fotos no las sigue esperando', async () => {
    const wikis = ['es.wikipedia.org', 'en.wikipedia.org'];
    for (const lentos of [wikis, ['commons.wikimedia.org']]) {
      const { buscar, pedidos } = crear({ personas: [RAUW], en: [RAUW.id], demoras: Object.fromEntries(lentos.map((sitio) => [sitio, 5_000])) });
      const corte = new AbortController();
      const busqueda = buscar('rauw', { signal: corte.signal });
      await hastaQue(() => lentos.every((sitio) => sitios(pedidos).includes(sitio)));
      corte.abort();
      await expect(busqueda).rejects.toMatchObject({ code: 'cancelada' });
      expect(sitios(pedidos.filter(({ cortado }) => cortado))).toEqual(lentos);
      expect(sitios(pedidos).slice(-lentos.length)).toEqual(lentos);
    }
  });

  it('en la pausa antes de reintentar no reintenta', async () => {
    const { fetchImpl } = crearWikimediaDePrueba({ personas: [RAUW] });
    const caido = jest.fn(fetchImpl).mockResolvedValue({ ok: false, status: 503 } as Response);
    const corte = new AbortController();
    const wikimedia = createWikimedia({ fetchImpl: caido, now: HOY, sleep: () => new Promise(() => corte.abort()) });
    await expect(wikimedia.buscarPersonas('rauw', { signal: corte.signal })).rejects.toMatchObject({ code: 'cancelada' });
    expect(caido).toHaveBeenCalledTimes(2); // una vez cada Wikipedia
  });

  it('una señal que ya venía cortada no gasta ningún pedido, aunque la búsqueda esté en memoria', async () => {
    const { buscar, pedidos } = crear({ personas: [RAUW] });
    await expect(buscar('rauw', { signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'cancelada' });
    expect(pedidos).toEqual([]);
    await buscar('rauw');
    await expect(buscar('rauw', { signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'cancelada' });
  });

  it('al terminar suelta la señal', async () => {
    const corte = new AbortController();
    const sumar = jest.spyOn(corte.signal, 'addEventListener');
    const sacar = jest.spyOn(corte.signal, 'removeEventListener');
    await crear({ personas: [RAUW] }).buscar('rauw', { signal: corte.signal });
    expect(sumar).toHaveBeenCalled();
    expect(sacar).toHaveBeenCalledTimes(sumar.mock.calls.length);
  });
});

describe('getPersona', () => {
  it('trae lo que necesita la IA y la foto con su crédito', async () => {
    const { wikimedia } = crear({ personas: [MESSI] });
    expect(await wikimedia.getPersona('Q615')).toEqual({
      persona: {
        id: 'Q615',
        nombre: 'Lionel Messi',
        alias: ['Leo Messi', 'La Pulga'],
        instagram: 'leomessi',
        ocupacion: 'futbolista',
        genero: 'male',
        resumenWikipedia: 'Resumen de Lionel Messi.',
      },
      foto: expect.objectContaining({ autor: 'Ana', licencia: 'CC BY-SA 4.0' }),
    });
  });

  it('sin alias ni Instagram en Wikidata, van vacíos', async () => {
    const { wikimedia, pedidos } = crear({ personas: [ROSALIA] });
    expect((await wikimedia.getPersona(ROSALIA.id))?.persona).toMatchObject({ alias: [], instagram: null });
    expect(pedidos[0].parametros.get('props')).toContain('aliases'); // sin pedirlos, Wikidata no los manda
  });

  it('si Commons no contesta, falla: la ficha se guarda una vez y quedaría sin foto para siempre', async () => {
    const { wikimedia } = crear({ personas: [MESSI], caidos: ['commons.wikimedia.org'] });
    await wikimedia.buscarPersonas('messi');
    await expect(wikimedia.getPersona('Q615')).rejects.toMatchObject({ code: 'red' });
  });

  it('vuelve a revisar quién es: un menor, alguien sin artículo o un id que no existe dan null', async () => {
    const { wikimedia } = crear({ personas: [MENOR, { ...MESSI, id: 'Q904', sinArticulo: true }] });
    expect(await wikimedia.getPersona(MENOR.id)).toBeNull();
    expect(await wikimedia.getPersona('Q904')).toBeNull();
    expect(await wikimedia.getPersona('Q999999')).toBeNull();
  });

  it('si Wikipedia no contesta usa la descripción de Wikidata; si no contesta Wikidata, falla', async () => {
    const sinWikipedia = crear({ personas: [MESSI], caidos: ['es.wikipedia.org'] });
    expect((await sinWikipedia.wikimedia.getPersona('Q615'))?.persona.resumenWikipedia).toBe('futbolista argentino');
    const sinWikidata = crear({ personas: [MESSI], caidos: ['www.wikidata.org'] });
    await expect(sinWikidata.wikimedia.getPersona('Q615')).rejects.toMatchObject({ code: 'red' });
  });
});
