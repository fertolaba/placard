import { esMayorDeEdad, personaPublica, type EntidadWikidata } from './personas';
import type { NombresDeOcupacion } from './rubros';
import { afirmacion, entidad, fecha, OCUPACIONES } from './testing/wikimediaDePrueba';

const HOY = new Date('2026-12-28T15:00:00Z');
const NOMBRES = new Map<string, NombresDeOcupacion>(Object.entries(OCUPACIONES).map(([id, { es = '', en }]) => [id, { es, en }]));

const persona = (claims: NonNullable<EntidadWikidata['claims']>): EntidadWikidata => ({
  id: 'Q1',
  labels: { es: { value: 'Alguien', language: 'es' } },
  sitelinks: { eswiki: { title: 'Alguien' } },
  claims: { P31: [entidad('Q5')], P569: [fecha('1990-05-05')], P106: [entidad('Q177220')], ...claims },
});
const revisar = (claims: NonNullable<EntidadWikidata['claims']>) => personaPublica(persona(claims), NOMBRES, HOY);

describe('mayor de edad', () => {
  const mayor = (claims: NonNullable<EntidadWikidata['claims']>, ahora = HOY) => esMayorDeEdad({ claims }, ahora);

  it('cuenta los 18 cumplidos hoy, con el día de Argentina', () => {
    expect(mayor({ P569: [fecha('2008-12-28')] })).toBe(true);
    expect(mayor({ P569: [fecha('2008-12-29')] })).toBe(false);
    // En UTC ya es 29, pero acá todavía son las 22 del 28.
    expect(mayor({ P569: [fecha('2008-12-29')] }, new Date('2026-12-29T01:00:00Z'))).toBe(false);
    expect(mayor({ P569: [fecha('2008-12-29')] }, new Date('2026-12-29T03:00:00Z'))).toBe(true);
  });

  it('sin fecha de nacimiento, o con una más vaga que un año, no', () => {
    expect(mayor({})).toBe(false);
    expect(mayor({ P569: [{ rank: 'normal', mainsnak: {} }] })).toBe(false);
    expect(mayor({ P569: [{ rank: 'normal', mainsnak: { datavalue: { value: { time: '+1980-00-00T00:00:00Z', precision: 8 } } } }] })).toBe(false);
  });

  it('si solo se sabe el año o el mes, supone el último día', () => {
    expect(mayor({ P569: [fecha('2008')] })).toBe(false);
    expect(mayor({ P569: [fecha('2007')] })).toBe(true);
    expect(mayor({ P569: [fecha('2008-12')] })).toBe(false);
    expect(mayor({ P569: [fecha('2008-11')] })).toBe(true);
  });

  it('con varias fechas vale la que lo hace más joven; las equivocadas no cuentan y las preferidas mandan', () => {
    expect(mayor({ P569: [fecha('1990-01-01'), fecha('2010-01-01')] })).toBe(false);
    expect(mayor({ P569: [fecha('1990-01-01'), fecha('2010-01-01', 'deprecated')] })).toBe(true);
    expect(mayor({ P569: [fecha('1990-01-01', 'preferred'), fecha('2010-01-01')] })).toBe(true);
  });

  it('quien murió tiene que haber sido mayor de edad al morir', () => {
    expect(mayor({ P569: [fecha('1918-12-13')], P570: [fecha('1920-12-06')] })).toBe(false); // Rosalía Lombardo
    expect(mayor({ P569: [fecha('1907-07-06')], P570: [fecha('1954-07-13')] })).toBe(true); // Frida Kahlo
    expect(mayor({ P569: [fecha('1990-01-01')], P570: [{ rank: 'normal', mainsnak: {} }] })).toBe(false); // no se sabe cuándo
  });
});

describe('personaPublica', () => {
  it('solo muestra personas, con una ocupación pública y un artículo en Wikipedia', () => {
    expect(revisar({})).toMatchObject({ id: 'Q1', nombre: 'Alguien', ocupacion: 'cantante' });
    expect(revisar({ P31: [entidad('Q482994')] })).toBeNull(); // un disco
    expect(revisar({ P106: [entidad('Q82955'), entidad('Q189290')] })).toBeNull(); // solo político y militar
    expect(revisar({ P106: [entidad('Q82955'), entidad('Q177220', 'deprecated')] })).toBeNull();
    expect(revisar({ P106: [] })).toBeNull();
    expect(personaPublica({ ...persona({}), sitelinks: {} }, NOMBRES, HOY)).toBeNull();
  });

  it('nombra hasta dos ocupaciones, las principales primero, sin repetirlas y según el género', () => {
    const actriz = {
      P21: [entidad('Q6581072')],
      P106: [entidad('Q183945'), entidad('Q10798782', 'preferred'), entidad('Q10800557', 'preferred'), entidad('Q177220', 'preferred')],
    };
    expect(revisar(actriz)).toMatchObject({ ocupacion: 'actriz y cantante', genero: 'female' });
    expect(revisar({ ...actriz, P106: [entidad('Q183945')] })?.ocupacion).toBe('productora discográfica');
    expect(revisar({ P106: [entidad('Q82955'), entidad('Q2252262'), entidad('Q183945'), entidad('Q33999')] })?.ocupacion).toBe(
      'rapero y productor discográfico',
    );
    expect(revisar({ P106: [entidad('Q3665646')] })?.ocupacion).toBe('basketball player'); // no tiene nombre en español
  });

  describe('al buscar', () => {
    const buscar = (claims: NonNullable<EntidadWikidata['claims']>, es?: string, en?: string) =>
      personaPublica({ ...persona(claims), descriptions: { ...(es ? { es: { value: es } } : {}), ...(en ? { en: { value: en } } : {}) } }, NOMBRES, HOY);

    it('nombra solo las ocupaciones de los tres rubros, primero la que decidió; la que va a la IA no cambia', () => {
      const johnson = { P106: [entidad('Q937857'), entidad('Q183945'), entidad('Q10798782'), entidad('Q82955')] };
      expect(buscar(johnson, 'actor y exfutbolista estadounidense')).toMatchObject({
        ocupacion: 'futbolista y productor discográfico',
        busqueda: { rubro: 'actor', ocupacion: 'actor y productor discográfico' },
      });
    });

    it('un futbolista puede tener ficha, pero no aparece', () => {
      expect(buscar({ P106: [entidad('Q937857')] }, 'futbolista argentino')).toMatchObject({ ocupacion: 'futbolista', busqueda: null });
      expect(buscar({ P106: [entidad('Q4610556'), entidad('Q937857')] }, 'futbolista inglés')).toMatchObject({ busqueda: null });
    });

    it('sabe si tiene artículo en los dos idiomas', () => {
      expect(revisar({})?.enDosIdiomas).toBe(false);
      const enLosDos = { ...persona({}), sitelinks: { eswiki: { title: 'Alguien' }, enwiki: { title: 'Someone' } } };
      expect(personaPublica(enLosDos, NOMBRES, HOY)?.enDosIdiomas).toBe(true);
    });
  });

  it.each([
    ['Q6581097', 'male'],
    ['Q2449503', 'male'],
    ['Q6581072', 'female'],
    ['Q1052281', 'female'],
    ['Q48270', 'unisex'],
  ])('el género sale de Wikidata: %s → %s', (id, genero) => expect(revisar({ P21: [entidad(id)] })?.genero).toBe(genero));

  it('sin género en Wikidata se muestra a todos', () => expect(revisar({ P21: [] })?.genero).toBe('unisex'));

  it('los alias son los de Wikidata y el nombre en el otro idioma, sin repetir su nombre', () => {
    const ye: EntidadWikidata = {
      ...persona({}),
      labels: { es: { value: 'Kanye West', language: 'es' }, en: { value: 'Ye', language: 'en' } },
      aliases: { es: [{ value: 'kanye west' }, { value: 'Yeezy' }, { value: ' ' }], en: [{ value: 'Kanye Omari West' }, { value: 'YEEZY' }] },
    };
    expect(personaPublica(ye, NOMBRES, HOY)).toMatchObject({ nombre: 'Kanye West', alias: ['Ye', 'Yeezy', 'Kanye Omari West'] });
    expect(revisar({})?.alias).toEqual([]);
  });

  describe('Instagram', () => {
    const hasta = (snaktype: string) => ({ qualifiers: { P582: [{ snaktype }] } });
    const cuenta = (...P2003: NonNullable<EntidadWikidata['claims']>[string]) => revisar({ P2003 })?.instagram;

    it('es la cuenta oficial, sin la arroba; sin ninguna, null', () => {
      expect(cuenta(afirmacion('ye'))).toBe('ye');
      expect(cuenta(afirmacion(' @asap.rocky_ '))).toBe('asap.rocky_');
      expect(cuenta()).toBeNull();
      expect(revisar({})?.instagram).toBeNull();
    });

    it('con varias, la preferida; las que terminaron o están mal no cuentan', () => {
      expect(cuenta(afirmacion('una'), afirmacion('oficial', 'preferred'))).toBe('oficial');
      expect(cuenta({ ...afirmacion('vieja', 'preferred'), ...hasta('value') }, afirmacion('nueva'))).toBe('nueva');
      expect(cuenta({ ...afirmacion('vieja'), ...hasta('somevalue') }, afirmacion('equivocada', 'deprecated'))).toBeNull();
      expect(cuenta({ ...afirmacion('sigue'), ...hasta('novalue') })).toBe('sigue');
    });

    it('algo que no puede ser un usuario no llega a la búsqueda', () => {
      for (const malo of ['ye site:otro.com', 'https://instagram.com/ye', '', 'x'.repeat(31), 7]) expect(cuenta(afirmacion(malo === 7 ? { id: 'Q7' } : malo))).toBeNull();
    });
  });
});
