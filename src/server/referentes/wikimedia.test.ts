import { MAX_RESULTADOS } from './contract';
import { crearWikimediaDePrueba, type MundoDePrueba, type PersonaDePrueba } from './testing/wikimediaDePrueba';
import { agenteWikimedia, createWikimedia, nombreCoincide } from './wikimedia';

const HOY = () => new Date('2026-12-28T15:00:00Z');
const CC = { licencia: 'CC BY-SA 4.0', autor: 'Ana', licenciaUrl: 'https://creativecommons.org/licenses/by-sa/4.0' };

const MESSI: PersonaDePrueba = {
  id: 'Q615',
  nombre: 'Lionel Messi',
  alias: ['Leo Messi', 'La Pulga'],
  instagram: 'leomessi',
  nacimiento: '1987-06-24',
  ocupaciones: ['Q937857'],
  foto: CC,
};
const BAD_BUNNY: PersonaDePrueba = { id: 'Q44333953', nombre: 'Bad Bunny', nacimiento: '1994-03-10', ocupaciones: ['Q2252262', 'Q177220'] };
const ROSALIA: PersonaDePrueba = { id: 'Q28843759', nombre: 'Rosalía', nacimiento: '1992-09-25', genero: 'Q6581072' };
const LOMBARDO: PersonaDePrueba = { id: 'Q286587', nombre: 'Rosalía Lombardo', nacimiento: '1918-12-13', muerte: '1920-12-06' };
const MENOR: PersonaDePrueba = { id: 'Q900', nombre: 'Menor', nacimiento: '2010-05-05' };
const SIN_FECHA: PersonaDePrueba = { id: 'Q901', nombre: 'Sin Fecha' };
const POLITICO: PersonaDePrueba = { id: 'Q902', nombre: 'Político', nacimiento: '1960-01-01', ocupaciones: ['Q82955'] };
const DISCO: PersonaDePrueba = { id: 'Q903', nombre: 'Un Disco', nacimiento: '1990-01-01', esPersona: false };

function crear(mundo: MundoDePrueba) {
  const { fetchImpl, pedidos } = crearWikimediaDePrueba(mundo);
  return { wikimedia: createWikimedia({ fetchImpl, now: HOY, sleep: async () => undefined }), pedidos };
}
const sitios = (pedidos: { sitio: string }[]) => pedidos.map(({ sitio }) => sitio);

describe('buscarPersonas', () => {
  it('un menor de edad, alguien sin fecha de nacimiento y alguien que murió de chico no aparecen', async () => {
    const { wikimedia } = crear({ personas: [MENOR, ROSALIA, SIN_FECHA, LOMBARDO, POLITICO, DISCO] });
    expect((await wikimedia.buscarPersonas('rosalia')).map(({ id }) => id)).toEqual([ROSALIA.id]);
  });

  it('devuelve nombre, ocupación y foto, en el orden de Wikipedia', async () => {
    const { wikimedia, pedidos } = crear({ personas: [MESSI, BAD_BUNNY, ROSALIA] });
    expect(await wikimedia.buscarPersonas('algo')).toEqual([
      { id: 'Q615', nombre: 'Lionel Messi', ocupacion: 'futbolista', fotoUrl: expect.stringMatching(/^https:\/\/thumb\.wikimedia\.org\/.+\.jpg$/) },
      { id: 'Q44333953', nombre: 'Bad Bunny', ocupacion: 'rapero y cantante', fotoUrl: null },
      { id: 'Q28843759', nombre: 'Rosalía', ocupacion: 'cantante', fotoUrl: null },
    ]);
    expect(sitios(pedidos)).not.toContain('en.wikipedia.org'); // con 3 alcanza
    expect(sitios(pedidos).filter((sitio) => sitio === 'commons.wikimedia.org')).toHaveLength(1);
  });

  it('una foto sin licencia no se muestra, pero la persona sí', async () => {
    const { wikimedia } = crear({ personas: [{ ...MESSI, foto: { autor: 'Ana' } }] });
    expect(await wikimedia.buscarPersonas('messi')).toMatchObject([{ id: 'Q615', fotoUrl: null }]);
  });

  it('si en español hay pocas personas, completa con la Wikipedia en inglés sin repetir', async () => {
    const { wikimedia, pedidos } = crear({ personas: [BAD_BUNNY, MESSI, POLITICO], es: ['Q44333953', 'Q902'], en: ['Q44333953', 'Q615'] });
    expect((await wikimedia.buscarPersonas('algo')).map(({ id }) => id)).toEqual(['Q44333953', 'Q615']);
    const entidades = pedidos.filter(({ parametros }) => parametros.get('props')?.startsWith('claims'));
    expect(entidades.map(({ parametros }) => parametros.get('ids'))).toEqual(['Q44333953|Q902', 'Q615']);
  });

  it('si una de las dos Wikipedias está caída alcanza con la otra; si fallan las dos, avisa', async () => {
    const mundo = { personas: [MESSI], en: ['Q615'] };
    await expect(crear({ ...mundo, caidos: ['es.wikipedia.org'] }).wikimedia.buscarPersonas('messi')).resolves.toHaveLength(1);
    await expect(crear({ ...mundo, caidos: ['en.wikipedia.org'] }).wikimedia.buscarPersonas('messi')).resolves.toHaveLength(1);
    await expect(
      crear({ ...mundo, caidos: ['es.wikipedia.org', 'en.wikipedia.org'] }).wikimedia.buscarPersonas('messi'),
    ).rejects.toMatchObject({ code: 'red' });
  });

  it('si Commons no contesta, los resultados van sin foto', async () => {
    const { wikimedia } = crear({ personas: [MESSI], caidos: ['commons.wikimedia.org'] });
    expect(await wikimedia.buscarPersonas('messi')).toMatchObject([{ id: 'Q615', fotoUrl: null }]);
  });

  it(`como mucho ${MAX_RESULTADOS}; sin coincidencias, una lista vacía`, async () => {
    const muchas = Array.from({ length: 12 }, (_, i) => ({ ...MESSI, id: `Q${i + 1}`, nombre: `Persona ${i + 1}` }));
    expect(await crear({ personas: muchas }).wikimedia.buscarPersonas('persona')).toHaveLength(MAX_RESULTADOS);
    expect(await crear({ personas: [] }).wikimedia.buscarPersonas('zzz')).toEqual([]);
  });

  it('se presenta con el nombre de la app en todos los pedidos', async () => {
    const { wikimedia, pedidos } = crear({ personas: [MESSI] });
    await wikimedia.buscarPersonas('messi');
    expect(pedidos.length).toBeGreaterThan(3);
    for (const { headers } of pedidos) expect(headers['User-Agent']).toBe(agenteWikimedia());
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

  it('si quien se busca ya está en español, no se pregunta en inglés', async () => {
    const { wikimedia, pedidos } = crear({ personas: [MESSI, BAD_BUNNY], es: ['Q615'], en: ['Q44333953'] });
    expect((await wikimedia.buscarPersonas('mess')).map(({ id }) => id)).toEqual(['Q615']);
    expect(pedidos).toHaveLength(4); // buscar, personas, ocupaciones y fotos
  });

  it('lo escrito coincide con un nombre si cada palabra empieza una del nombre', () => {
    expect(nombreCoincide('Bad Bunny', 'bad bun')).toBe(true);
    expect(nombreCoincide('Rosalía', 'ROSALIA')).toBe(true);
    expect(nombreCoincide('Lionel Messi', 'messi')).toBe(true);
    expect(nombreCoincide('Debra Messing', 'leo messi')).toBe(false);
    expect(nombreCoincide('Central Español', 'central cee')).toBe(false);
  });

  it('repetir una búsqueda o abrir un resultado no vuelve a pedir lo que ya se sabe', async () => {
    const { wikimedia, pedidos } = crear({ personas: [MESSI] });
    const resultados = await wikimedia.buscarPersonas('Messi');
    const gastados = pedidos.length;
    expect(await wikimedia.buscarPersonas(' messi ')).toEqual(resultados);
    expect(pedidos).toHaveLength(gastados);
    expect((await wikimedia.getPersona('Q615'))?.foto?.autor).toBe('Ana');
    expect(pedidos.slice(gastados).map(({ parametros }) => parametros.get('prop'))).toEqual(['extracts']);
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

  it('los nombres de las ocupaciones se piden una sola vez', async () => {
    const { wikimedia, pedidos } = crear({ personas: [MESSI] });
    await wikimedia.buscarPersonas('messi');
    await wikimedia.buscarPersonas('messi');
    expect(pedidos.filter(({ parametros }) => parametros.get('props') === 'labels')).toHaveLength(1);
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
    expect((await sinWikipedia.wikimedia.getPersona('Q615'))?.persona.resumenWikipedia).toBe('descripción de Lionel Messi');
    const sinWikidata = crear({ personas: [MESSI], caidos: ['www.wikidata.org'] });
    await expect(sinWikidata.wikimedia.getPersona('Q615')).rejects.toMatchObject({ code: 'red' });
  });
});
