import { parseSavedOutfits } from '../../data/storage/savedOutfitsStorage';
import type { Garment, GarmentCategory } from '../../domain/entities/Garment';
import type { SavedOutfit } from '../../domain/entities/SavedOutfit';
import type { GarmentRepository } from '../../domain/repositories/GarmentRepository';
import { leerCombinacion } from '../../domain/services/armarOutfit';
import { opcionesPara } from '../../domain/services/combinarPrenda';
import { NO_PREFERENCES } from '../../domain/services/outfitPreferences';
import { placares } from '../../domain/testing/catorcePrendas';
import { GuardarOutfitPropio } from '../../domain/usecases/GuardarOutfitPropio';
import { SuggestOutfits } from '../../domain/usecases/SuggestOutfits';
import { conAccesorios } from './accesoriosEnFrase';
import { matchesSavedFilter, savedOutfitDetail, savedOutfitView } from './savedOutfitView';

function garment(id: string, category: GarmentCategory, colorHex: string): Garment {
  return {
    id,
    name: id,
    category,
    colorHex,
    colorName: id,
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
  };
}

const wardrobe = new Map(
  [garment('t', 'top', '#26262B'), garment('p', 'pollera', '#CDB99A'), garment('z', 'calzado', '#F2F2F2')].map((item) => [item.id, item]),
);

describe('savedOutfitView', () => {
  it('ubica cada prenda por zona, sin colores de fondo propios del look', () => {
    const view = savedOutfitView({ id: 'x', garmentIds: ['t', 'p', 'z'], styleId: 'y2k' }, wardrobe);
    expect(view?.variant).toMatchObject({ complete: true, top: { id: 't' }, bottom: { id: 'p' }, shoe: { id: 'z' } });
    // La carta usa fondos lisos del tema: la vista ya no arma un degradé por estilo ni por color.
    expect(view).not.toHaveProperty('gradient');
  });

  it('marca incompleto un look sin calzado', () => {
    expect(savedOutfitView({ id: 'x', garmentIds: ['t', 'p'], styleId: null }, wardrobe)?.variant.complete).toBe(false);
  });

  it('conserva el look incompleto si se borró una prenda', () => {
    const view = savedOutfitView({ id: 'x', garmentIds: ['t', 'borrada', 'z'], styleId: null }, wardrobe);
    expect(view?.variant).toMatchObject({ complete: false, top: { id: 't' }, bottom: null, shoe: { id: 'z' } });
  });

  it('nombra el look con la prenda que queda si solo sobrevive el calzado', () => {
    expect(savedOutfitView({ id: 'x', garmentIds: ['borrada', 'z'], styleId: null }, wardrobe)?.title).toBe('z');
  });

  it('descarta el look si se borraron todas sus prendas', () => {
    expect(savedOutfitView({ id: 'x', garmentIds: ['borrada'], styleId: null }, wardrobe)).toBeNull();
  });
});

describe('un look con accesorios', () => {
  const gorra: Garment = { ...garment('gorra', 'accesorio', '#3E7B4F'), subtipo: 'gorra' };
  const piluso: Garment = { ...garment('piluso', 'accesorio', '#26262B'), subtipo: 'piluso' };
  const medias: Garment = { ...garment('medias', 'accesorio', '#EDEAE4'), subtipo: 'medias' };
  const closet = new Map([...wardrobe, ...[gorra, piluso, medias].map((item) => [item.id, item] as const)]);
  const sin: SavedOutfit = { id: 'a', garmentIds: ['t', 'p', 'z'], styleId: null, propioDesde: '2026-12-31T12:00:00.000Z' };
  const con: SavedOutfit = { ...sin, accesorioIds: ['medias', 'gorra', 'piluso'] };

  it('muestra uno por lugar, y el resto queda igual que sin ellos', () => {
    const view = savedOutfitView(con, closet)!;
    expect(view.accesorios).toEqual([gorra, medias]);
    expect(conAccesorios(view.accesorios)).toBe('Con gorra y medias');
    expect({ ...view, saved: sin, accesorios: [] }).toEqual(savedOutfitView(sin, closet));
  });

  it('borrar la gorra no lo deja incompleto', () => {
    const sinGorra = new Map([...closet].filter(([id]) => id !== 'gorra' && id !== 'piluso'));
    const view = savedOutfitView(con, sinGorra)!;
    expect(view.accesorios).toEqual([medias]);
    expect(view.variant.complete).toBe(true);
  });

  it('si solo le quedan accesorios, está vacío', () => {
    expect(savedOutfitView(con, new Map([[gorra.id, gorra]]))).toBeNull();
  });
});

describe('Guardados', () => {
  const fromDeck = savedOutfitView({ id: 'c', garmentIds: ['t', 'p'], styleId: null, title: 'Base neutra' }, wardrobe)!;
  const fromStyle = savedOutfitView({ id: 'e', garmentIds: ['t', 'p', 'z'], styleId: 'techwear' }, wardrobe)!;

  it('nombra cada look según su origen', () => {
    expect(fromDeck).toMatchObject({ title: 'Base neutra', origin: 'Por color' });
    expect(fromStyle).toMatchObject({ title: 't + p', origin: 'Techwear' });
  });

  it('filtra por origen', () => {
    expect(matchesSavedFilter(fromDeck, 'color')).toBe(true);
    expect(matchesSavedFilter(fromDeck, 'estilo')).toBe(false);
    expect(matchesSavedFilter(fromStyle, 'estilo')).toBe(true);
    expect(matchesSavedFilter(fromStyle, 'todos')).toBe(true);
  });

  it('arma el detalle de "Ver por qué"', () => {
    expect(savedOutfitDetail(fromStyle)).toMatchObject({ id: 'e', title: 't + p', summary: 't + p + z' });
  });
});

describe('parseSavedOutfits', () => {
  it('tolera datos dañados', () => {
    expect(parseSavedOutfits('no es json')).toEqual([]);
    expect(parseSavedOutfits('[{"id":1},{"id":"a","garmentIds":["t"],"styleId":"inventado"}]')).toEqual([
      { id: 'a', garmentIds: ['t'], styleId: null },
    ]);
    expect(parseSavedOutfits('[{"id":"b","garmentIds":[],"styleId":null,"title":"Base"}]')[0].title).toBe('Base');
  });
});

describe('un look de "Recreá este look"', () => {
  const prendas = [garment('campera', 'arriba', '#26262B'), garment('remera', 'arriba', '#EDEAE4'), garment('jean', 'abajo', '#9CC3E6'), garment('zapas', 'calzado', '#EDEAE4')];
  const closet = new Map(prendas.map((item) => [item.id, item]));
  const guardado = { id: 'f', garmentIds: prendas.map(({ id }) => id), styleId: null, referente: 'Central Cee' };

  it('con cuatro prendas está completo y las muestra todas', () => {
    const view = savedOutfitView(guardado, closet)!;
    expect(view.variant).toMatchObject({ complete: true, top: { id: 'campera' }, bottom: { id: 'jean' }, shoe: { id: 'zapas' } });
    expect(view.extras.map(({ id }) => id)).toEqual(['remera']);
    expect(view.origin).toBe('Look de Central Cee');
  });

  it('si se borra una prenda queda incompleto', () => {
    const sinRemera = new Map([...closet].filter(([id]) => id !== 'remera'));
    expect(savedOutfitView(guardado, sinRemera)!.variant.complete).toBe(false);
  });

  it('de una foto de medio cuerpo, dos de arriba también están completas', () => {
    expect(savedOutfitView({ ...guardado, garmentIds: ['campera', 'remera'] }, closet)!.variant.complete).toBe(true);
  });

  it('nunca lleva el aviso "Ya no combina": es fiel a la foto', () => {
    const tech = { ...garment('tech', 'arriba', '#26262B'), name: 'Campera negra', formalidad: 'deportivo' as const };
    const sastrero = { ...garment('sastrero', 'abajo', '#26262B'), name: 'Pantalón negro', formalidad: 'clasico' as const };
    const view = savedOutfitView({ ...guardado, garmentIds: ['tech', 'sastrero'] }, new Map([tech, sastrero].map((item) => [item.id, item])))!;
    expect(view.conflict).toBeNull();
  });

  it('está en "Todos", y no en "Por color" ni en "Por estilo"', () => {
    const view = savedOutfitView(guardado, closet)!;
    expect((['todos', 'color', 'estilo'] as const).map((filter) => matchesSavedFilter(view, filter))).toEqual([true, false, false]);
  });

  it('se lee igual que se guardó', () => {
    expect(parseSavedOutfits(JSON.stringify([guardado]))).toEqual([guardado]);
  });
});

describe('Guardados con las reglas actuales', () => {
  const tech: Garment = { ...garment('tech', 'arriba', '#26262B'), name: 'Campera negra', formalidad: 'deportivo' };
  const sastrero: Garment = { ...garment('sastrero', 'abajo', '#26262B'), name: 'Pantalón negro', formalidad: 'clasico' };
  const zapas: Garment = { ...garment('zapas', 'calzado', '#F2F2F2'), name: 'Zapatillas blancas' };
  const closet = new Map([tech, sastrero, zapas].map((item) => [item.id, item]));
  // Guardado con el corazón antes de la regla de formalidad: el dato guardado no cambia.
  const viejo = Object.freeze({ id: 'viejo', garmentIds: ['tech', 'sastrero', 'zapas'], styleId: null, title: 'Base neutra' });

  it('un outfit guardado viejo con conflicto se marca "Ya no combina" y no se borra', () => {
    const view = savedOutfitView(viejo, closet);
    expect(view).not.toBeNull();
    expect(view!.saved).toBe(viejo);
    expect(view!.conflict).toBe('Prenda deportiva (Campera negra) con prenda clásica (Pantalón negro)');
    expect(view!.variant.complete).toBe(true);
  });

  it('el % match se recalcula con la coherencia: ya no muestra 100%', () => {
    expect(savedOutfitView(viejo, closet)!.variant.matchPercent).toBeLessThan(60);
  });

  it('el detalle de "Por qué combinan" lleva el motivo en lugar del estilo', () => {
    const detail = savedOutfitDetail(savedOutfitView(viejo, closet)!);
    expect(detail.conflict).toContain('Prenda deportiva');
  });

  it('un guardado que sigue combinando no lleva aviso y muestra la formalidad del look', () => {
    const remera: Garment = { ...garment('remera', 'arriba', '#EDEAE4'), name: 'Remera blanca', formalidad: 'casual' };
    const jean: Garment = { ...garment('jean', 'abajo', '#5B7AA0'), name: 'Jean', formalidad: 'casual', corte: 'straight' };
    const view = savedOutfitView({ id: 'ok', garmentIds: ['remera', 'jean', 'zapas'], styleId: null }, new Map([remera, jean, zapas].map((item) => [item.id, item])))!;
    expect(view.conflict).toBeNull();
    expect(savedOutfitDetail(view).lookFormality).toBe('Look casual');
  });
});

describe('uno que armó la persona', () => {
  const tech: Garment = { ...garment('tech', 'arriba', '#26262B'), name: 'Campera negra', formalidad: 'deportivo' };
  const sastrero: Garment = { ...garment('sastrero', 'abajo', '#26262B'), name: 'Pantalón negro', formalidad: 'clasico' };
  const zapas: Garment = { ...garment('zapas', 'calzado', '#F2F2F2'), name: 'Zapatillas blancas' };
  const closet = new Map([tech, sastrero, zapas].map((item) => [item.id, item]));

  /** Lo guarda de verdad, con el caso de uso, sobre una lista en memoria. */
  async function guardar(garmentIds: string[], nombre = 'Para salir'): Promise<SavedOutfit> {
    let lista: SavedOutfit[] = [];
    const repository = {
      getAll: async () => lista,
      setAll: async (outfits: SavedOutfit[]) => {
        lista = outfits;
      },
    };
    const { estado, outfit } = await new GuardarOutfitPropio(repository, () => '1').execute({ garmentIds, nombre });
    expect(estado).toBe('guardado');
    expect(lista).toEqual([outfit]);
    return outfit;
  }

  it('guardar una combinación que choca funciona, y en Guardados no aparece como conflicto', async () => {
    expect(leerCombinacion({ arriba: tech, abajo: sastrero, calzado: zapas }).aviso).not.toBeNull(); // choca de verdad
    const view = savedOutfitView(await guardar(['tech', 'sastrero', 'zapas']), closet)!;
    expect(view.rating?.conflict).not.toBeNull();
    expect(view).toMatchObject({ propio: true, conflict: null, origin: 'Tuyo', title: 'Para salir', variant: { complete: true } });

    const detail = savedOutfitDetail(view);
    expect(detail).not.toHaveProperty('conflict');
    expect(detail.explanation.ruleText).not.toMatch(/arriesgad|no combina|choca/i);
  });

  it('una mezcla de colores sin regla tampoco se cuenta como arriesgada', async () => {
    const rojo: Garment = { ...garment('rojo', 'arriba', '#C8202B'), colorName: 'Rojo' };
    const amarillo: Garment = { ...garment('amarillo', 'abajo', '#E8C52E'), colorName: 'Amarillo' };
    const ropa = new Map([rojo, amarillo].map((item) => [item.id, item]));
    const view = savedOutfitView(await guardar(['rojo', 'amarillo']), ropa)!;
    expect(savedOutfitDetail(view).explanation.ruleText).not.toMatch(/arriesgad/i);
    // El mismo look del mazo se sigue explicando como siempre.
    const delMazo = savedOutfitView({ id: 'm', garmentIds: ['rojo', 'amarillo'], styleId: null }, ropa)!;
    expect(savedOutfitDetail(delMazo).explanation.ruleText).toMatch(/arriesgad/i);
  });

  it('también dice a qué combinación de Wada se parece', async () => {
    const colores = { rojo: ['arriba', '#C0392B'], gris: ['abajo', '#8E8E93'], rosa: ['calzado', '#E3A1B5'] } as const;
    const ropa = new Map(Object.entries(colores).map(([id, [category, hex]]) => [id, garment(id, category, hex)]));
    const propio = savedOutfitDetail(savedOutfitView(await guardar(Object.keys(colores)), ropa)!);
    const delMazo = savedOutfitDetail(savedOutfitView({ id: 'm', garmentIds: Object.keys(colores), styleId: null }, ropa)!);
    expect(propio.explanation.wada).toMatchObject({ numero: 97 });
    expect(delMazo.explanation.wada).toEqual(propio.explanation.wada);
  });

  it('sin calzado está completo; queda incompleto solo si se borra una de sus prendas', async () => {
    const sinCalzado = await guardar(['tech', 'sastrero']);
    expect(savedOutfitView(sinCalzado, closet)!.variant.complete).toBe(true);
    const roto = savedOutfitView(sinCalzado, new Map([['tech', tech]]))!;
    expect(roto).toMatchObject({ propio: true, conflict: null, variant: { complete: false, bottom: null } });
    expect(savedOutfitDetail(roto).explanation).toMatchObject({ ruleName: 'Incompleto' });
    expect(savedOutfitView(sinCalzado, new Map())).toBeNull(); // sin ninguna, no se muestra: como los demás
  });

  it('está en "Todos" y en "Tuyos", y no en "Por color" ni en "Por estilo"', async () => {
    const filtros = ['todos', 'tuyos', 'color', 'estilo'] as const;
    const propio = savedOutfitView(await guardar(['tech', 'sastrero']), closet)!;
    expect(filtros.map((filter) => matchesSavedFilter(propio, filter))).toEqual([true, true, false, false]);
    const delMazo = savedOutfitView({ id: 'm', garmentIds: ['tech', 'zapas'], styleId: null }, closet)!;
    expect(filtros.map((filter) => matchesSavedFilter(delMazo, filter))).toEqual([true, false, true, false]);
  });
});

describe('el mismo outfit muestra el mismo porcentaje en el mazo, en Guardados y en "¿Con qué la combino?"', () => {
  it.each(placares)('con las 14 prendas ($name)', async ({ wardrobe: prendas }) => {
    const mazo = await new SuggestOutfits({ getAll: async () => prendas } as unknown as GarmentRepository).execute(30);
    const closet = new Map(prendas.map((item) => [item.id, item]));
    const enElMazo = new Map(mazo.map(({ id, matchPercent }) => [id, matchPercent]));
    for (const { id, garments, matchPercent } of mazo) {
      const view = savedOutfitView({ id, garmentIds: garments.map((item) => item.id), styleId: null }, closet)!;
      expect([id, view.variant.matchPercent, savedOutfitDetail(view).matchPercent]).toEqual([id, matchPercent, matchPercent]);
    }

    const enOpciones = prendas.flatMap((prenda) => opcionesPara(prenda, prendas, NO_PREFERENCES).opciones).filter(({ id }) => enElMazo.has(id));
    for (const { id, matchPercent } of enOpciones) expect([id, matchPercent]).toEqual([id, enElMazo.get(id)]);
    // Entre las que se ven en las tres están las que repiten el color, con la suba: 98% y no 94%.
    expect(new Set(enOpciones.map(({ id }) => id)).size).toBeGreaterThan(10);
    expect(enOpciones.find(({ id }) => id === 'roja-jean-z-rojas')?.matchPercent).toBe(98);
  });
});
