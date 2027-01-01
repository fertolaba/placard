import { InMemoryGarmentRepository } from '../../data/repositories/InMemoryGarmentRepository';
import type { Garment, NewGarment } from '../entities/Garment';
import type { ModeloEncontrado, RespuestaAlModelo } from '../entities/ModeloDeCalzado';
import { ModeloError } from '../repositories/ModeloDeCalzadoRepository';
import { ReconocerCalzado } from './ReconocerCalzado';

const RODEO = 'Nike SB Dunk Low Rodeo';
const SEGURA: ModeloEncontrado = { resultado: 'segura', nombre: RODEO, respuesta: null };
const DUDOSA: ModeloEncontrado = { resultado: 'dudosa', nombre: RODEO, respuesta: null };
const NADA: ModeloEncontrado = { resultado: 'nada', nombre: null, respuesta: null };
const DE_LA_IA = { nombreAMano: false, modelo: 'Nike SB Dunk Low' };

async function placard(encontrado: ModeloEncontrado | ModeloError, cambios: Partial<NewGarment> = {}) {
  const garments = new InMemoryGarmentRepository(async () => 'ana');
  const prenda = await garments.add({
    name: 'Nike SB Dunk Low',
    category: 'calzado',
    colorHex: '#7B5B3F',
    colorName: 'Marrón',
    secondaryColors: [],
    seasons: ['verano'],
    sporty: false,
    classic: false,
    photoRef: 'ana/foto.jpg',
    ...cambios,
  });
  let guardado: ModeloEncontrado | null = null;
  const pasos: string[] = [];
  const buscar = jest.fn(async (_id: string) => {
    pasos.push('buscar');
    if (encontrado instanceof ModeloError) throw encontrado;
    return (guardado ??= encontrado);
  });
  const modelos = {
    get: jest.fn(async () => guardado),
    buscar,
    responder: jest.fn(async (_id: string, respuesta: RespuestaAlModelo) => void (guardado = guardado && { ...guardado, respuesta })),
  };
  const copias = { dejar: jest.fn(async () => void pasos.push('dejar')), quitar: jest.fn(async () => void pasos.push('quitar')) };
  const reconocer = new ReconocerCalzado(garments, modelos, copias);
  const ahora = async () => (await garments.getById(prenda.id)) as Garment;
  return { garments, prenda, modelos, copias, reconocer, pasos, ahora, respuesta: () => guardado?.respuesta };
}

describe('al guardar un calzado', () => {
  it('con muchas coincidencias cambia el nombre, y "Deshacer" vuelve al de antes para siempre', async () => {
    const { prenda, reconocer, ahora, respuesta } = await placard(SEGURA);
    const puesto = await reconocer.alGuardar(prenda, DE_LA_IA);
    expect(puesto).toEqual({ prenda: { ...prenda, name: RODEO }, anterior: 'Nike SB Dunk Low' });
    expect(respuesta()).toBe('puesto');
    expect(await reconocer.enLaFicha(await ahora())).toEqual({ pregunta: null, sePuedePedir: false });

    expect((await reconocer.deshacer(puesto!))?.name).toBe('Nike SB Dunk Low');
    expect(respuesta()).toBe('no');
    expect(await reconocer.enLaFicha(await ahora())).toEqual({ pregunta: null, sePuedePedir: false });
  });

  it('sin que la IA supiera el modelo, también lo cambia', async () => {
    const { prenda, reconocer, ahora } = await placard(SEGURA, { name: 'Zapatilla' });
    await reconocer.alGuardar(prenda, { nombreAMano: false, modelo: null });
    expect((await ahora()).name).toBe(RODEO);
  });

  it('un nombre escrito a mano no se pisa, ni gasta una búsqueda', async () => {
    const { prenda, reconocer, modelos, ahora } = await placard(SEGURA, { name: 'Las de siempre' });
    expect(await reconocer.alGuardar(prenda, { nombreAMano: true, modelo: 'Nike SB Dunk Low' })).toBeNull();
    expect(modelos.buscar).not.toHaveBeenCalled();
    expect((await ahora()).name).toBe('Las de siempre');
  });

  it('si la persona le pone su nombre mientras se busca, queda el suyo y no se le pregunta', async () => {
    const { garments, prenda, reconocer, modelos, ahora, respuesta } = await placard(SEGURA);
    modelos.buscar.mockImplementationOnce(async (id) => {
      await garments.cambiarNombre(id, 'Mis Dunk', prenda.name);
      return SEGURA;
    });
    await modelos.buscar(prenda.id); // deja el resultado guardado
    modelos.buscar.mockClear();
    expect(await reconocer.alGuardar(prenda, DE_LA_IA)).toBeNull();
    expect((await ahora()).name).toBe('Mis Dunk');
    expect(modelos.responder).toHaveBeenCalledWith(prenda.id, 'no');
    expect(respuesta()).toBe('no');
  });

  it.each([
    ['hay pocas coincidencias', DUDOSA, 'Nike SB Dunk Low'],
    ['lo encontrado no es lo que vio la IA', SEGURA, 'Adidas Samba'],
  ])('si %s, no cambia nada y lo pregunta la ficha', async (_, encontrado, modelo) => {
    const { prenda, reconocer, ahora } = await placard(encontrado, { name: modelo });
    expect(await reconocer.alGuardar(prenda, { nombreAMano: false, modelo })).toBeNull();
    expect((await ahora()).name).toBe(modelo);
    expect(await reconocer.enLaFicha(prenda)).toEqual({ pregunta: RODEO, sePuedePedir: false });
  });

  it('si solo encontró lo que ya decía el nombre, no avisa ni pregunta', async () => {
    const { prenda, reconocer } = await placard({ ...SEGURA, nombre: 'Nike Dunk Low' });
    expect(await reconocer.alGuardar(prenda, DE_LA_IA)).toBeNull();
    expect(await reconocer.enLaFicha({ ...prenda, name: 'Marrones' })).toEqual({ pregunta: null, sePuedePedir: false });
  });

  it.each([
    ['no encontró nada', NADA],
    ['falló', new ModeloError('error')],
    ['falta el SQL', new ModeloError('no-disponible')],
  ])('si %s, no dice nada y queda el nombre que tenía', async (_, encontrado) => {
    const { prenda, reconocer, ahora } = await placard(encontrado);
    expect(await reconocer.alGuardar(prenda, DE_LA_IA)).toBeNull();
    expect((await ahora()).name).toBe('Nike SB Dunk Low');
    expect((await reconocer.enLaFicha(prenda)).pregunta).toBeNull();
  });

  it.each<Partial<NewGarment>>([{ category: 'arriba' }, { category: 'top' }, { category: 'abajo' }, { category: 'pollera' }, { photoRef: null }])(
    'con %j no se busca nunca',
    async (cambios) => {
      const { prenda, reconocer, modelos } = await placard(SEGURA, cambios);
      expect(await reconocer.alGuardar(prenda, DE_LA_IA)).toBeNull();
      expect(await reconocer.pedir(prenda)).toEqual({ tipo: 'nada' });
      expect(await reconocer.enLaFicha(prenda)).toEqual({ pregunta: null, sePuedePedir: false });
      expect(modelos.buscar).not.toHaveBeenCalled();
      expect(modelos.get).not.toHaveBeenCalled();
    },
  );
});

describe('una foto espejada', () => {
  it('se busca con una copia al derecho, que se borra al terminar', async () => {
    const { prenda, reconocer, copias, pasos } = await placard(SEGURA, { photoRef: 'ana/foto-espejada.jpg' });
    await reconocer.alGuardar(prenda, DE_LA_IA);
    expect(pasos).toEqual(['dejar', 'buscar', 'quitar']);
    expect(copias.quitar).toHaveBeenCalledWith(prenda.id);
  });

  it('la copia se borra también si la búsqueda falla, y sin copia no se busca', async () => {
    const falla = await placard(new ModeloError('error'), { photoRef: 'ana/foto-espejada.jpg' });
    await falla.reconocer.alGuardar(falla.prenda, DE_LA_IA);
    expect(falla.pasos).toEqual(['dejar', 'buscar', 'quitar']);

    const sinCopia = await placard(SEGURA, { photoRef: 'ana/foto-espejada.jpg' });
    sinCopia.copias.dejar.mockRejectedValueOnce(new Error('sin red'));
    expect(await sinCopia.reconocer.alGuardar(sinCopia.prenda, DE_LA_IA)).toBeNull();
    expect(sinCopia.pasos).toEqual(['quitar']);
  });

  it('se mira la foto de ahora, no la que tenía la ficha: "Acomodar mi calzado" la pudo dar vuelta', async () => {
    const { garments, prenda, reconocer, copias } = await placard(SEGURA);
    await garments.cambiarFoto(prenda.id, 'ana/otra-espejada.jpg', 'ana/foto.jpg');
    expect(await reconocer.pedir({ ...prenda, name: 'Zapatilla' })).toEqual({ tipo: 'pregunta', nombre: RODEO });
    expect(copias.dejar).toHaveBeenCalledWith(expect.objectContaining({ id: prenda.id, photoRef: 'ana/otra-espejada.jpg' }));
  });

  it('una en su sentido original no necesita la copia', async () => {
    const { prenda, reconocer, pasos } = await placard(SEGURA);
    await reconocer.alGuardar(prenda, DE_LA_IA);
    expect(pasos).toEqual(['buscar']);
  });
});

describe('"Reconocer modelo" en una ya cargada', () => {
  it('se puede pedir una vez, y siempre pregunta: no se sabe quién escribió el nombre', async () => {
    const { prenda, reconocer, ahora } = await placard(SEGURA, { name: 'Zapatilla' });
    expect(await reconocer.enLaFicha(prenda)).toEqual({ pregunta: null, sePuedePedir: true });
    expect(await reconocer.pedir(prenda)).toEqual({ tipo: 'pregunta', nombre: RODEO });
    expect((await ahora()).name).toBe('Zapatilla');
    expect(await reconocer.enLaFicha(prenda)).toEqual({ pregunta: RODEO, sePuedePedir: false });
  });

  it('con "Sí" queda ese nombre; con "No" queda el que tenía, y no se vuelve a preguntar', async () => {
    const si = await placard(DUDOSA, { name: 'Zapatilla' });
    await si.reconocer.pedir(si.prenda);
    expect((await si.reconocer.decirQueSi(si.prenda, RODEO))?.name).toBe(RODEO);
    expect(si.respuesta()).toBe('si');

    const no = await placard(DUDOSA, { name: 'Zapatilla' });
    await no.reconocer.pedir(no.prenda);
    await no.reconocer.decirQueNo(no.prenda.id);
    expect((await no.ahora()).name).toBe('Zapatilla');
    expect(await no.reconocer.enLaFicha(no.prenda)).toEqual({ pregunta: null, sePuedePedir: false });
  });

  it('dice por qué no hay nada para preguntar', async () => {
    const pedir = async (encontrado: ModeloEncontrado | ModeloError, name: string) => {
      const { prenda, reconocer } = await placard(encontrado, { name });
      return reconocer.pedir(prenda);
    };
    expect(await pedir(NADA, 'Zapatilla')).toEqual({ tipo: 'nada' });
    expect(await pedir(SEGURA, 'Mis Nike SB Dunk Low "Rodeo"')).toEqual({ tipo: 'ya-lo-dice' });
    expect(await pedir(new ModeloError('limite'), 'Zapatilla')).toEqual({ tipo: 'falla', motivo: 'limite' });
  });

  it('después de una falla se puede volver a pedir', async () => {
    const { prenda, reconocer } = await placard(new ModeloError('error'));
    await reconocer.pedir(prenda);
    expect((await reconocer.enLaFicha(prenda)).sePuedePedir).toBe(true);
  });
});
