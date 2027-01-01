import { NO_DAR_VUELTA, OrientacionDelCalzado } from './OrientacionDelCalzado';

const ZAPATILLA = { id: 'zapatilla', photoRef: 'a.jpg' };
const CON_OTRA_FOTO = { ...ZAPATILLA, photoRef: 'b.jpg' };

/** Como la del teléfono: cada vez se lee y se escribe la lista entera. */
function listaDePrueba() {
  let guardada = new Map<string, string>();
  const falla = { leer: false, guardar: false };
  const espera = () => new Promise((resolver) => setTimeout(resolver, 1));
  return {
    falla,
    getAll: async (): Promise<ReadonlyMap<string, string>> => {
      if (falla.leer) throw new Error('no se puede leer');
      return guardada;
    },
    agregar: async (id: string, valor: string) => {
      const copia = new Map(guardada).set(id, valor);
      await espera();
      if (falla.guardar) throw new Error('sin espacio');
      guardada = copia;
    },
  };
}

it('un calzado del que no se anotó nada no está decidido', async () => {
  const orientacion = new OrientacionDelCalzado(listaDePrueba());
  await expect(orientacion.estaDecidida(ZAPATILLA)).resolves.toBe(false);
  await expect(orientacion.dijoQueNo(ZAPATILLA.id)).resolves.toBe(false);
});

it('una foto acomodada vale solo mientras sea esa', async () => {
  const orientacion = new OrientacionDelCalzado(listaDePrueba());
  await orientacion.anotarAcomodada(ZAPATILLA);
  await expect(orientacion.estaDecidida(ZAPATILLA)).resolves.toBe(true);
  await expect(orientacion.estaDecidida(CON_OTRA_FOTO)).resolves.toBe(false);
  await expect(orientacion.dijoQueNo(ZAPATILLA.id)).resolves.toBe(false);
  await expect(orientacion.sinDecidir([ZAPATILLA, { id: 'bota', photoRef: 'a.jpg' }])).resolves.toEqual([{ id: 'bota', photoRef: 'a.jpg' }]);
});

it('el "no" de la persona vale para cualquier foto y nada lo pisa', async () => {
  const lista = listaDePrueba();
  const orientacion = new OrientacionDelCalzado(lista);
  await orientacion.anotarAcomodada(ZAPATILLA);
  // A la vez, como cuando guarda la ficha mientras se revisa el calzado.
  await Promise.all([
    orientacion.anotarQueNo(ZAPATILLA.id),
    orientacion.anotarAcomodada(CON_OTRA_FOTO),
    orientacion.anotarAcomodada({ id: 'bota', photoRef: 'c.jpg' }),
  ]);
  await expect(lista.getAll()).resolves.toEqual(new Map([[ZAPATILLA.id, NO_DAR_VUELTA], ['bota', 'c.jpg']]));
  await expect(orientacion.dijoQueNo(ZAPATILLA.id)).resolves.toBe(true);
  await expect(orientacion.estaDecidida(CON_OTRA_FOTO)).resolves.toBe(true);
  await expect(orientacion.sinDecidir([ZAPATILLA, CON_OTRA_FOTO])).resolves.toEqual([]);
});

it('si el teléfono no deja leer o guardar no lanza, y ante la duda la foto no se toca', async () => {
  const lista = listaDePrueba();
  const orientacion = new OrientacionDelCalzado(lista);
  lista.falla.guardar = true;
  await orientacion.anotarQueNo(ZAPATILLA.id);
  lista.falla.guardar = false;
  await orientacion.anotarQueNo('bota'); // la falla anterior no traba lo que sigue
  await expect(orientacion.dijoQueNo('bota')).resolves.toBe(true);
  lista.falla.leer = true;
  await orientacion.anotarAcomodada(ZAPATILLA);
  await expect(orientacion.estaDecidida(ZAPATILLA)).resolves.toBe(true);
  await expect(orientacion.dijoQueNo(ZAPATILLA.id)).resolves.toBe(true);
  await expect(orientacion.sinDecidir([ZAPATILLA])).rejects.toThrow('no se puede leer');
});

it('una prenda sin foto no se anota', async () => {
  const lista = listaDePrueba();
  await new OrientacionDelCalzado(lista).anotarAcomodada({ id: 'bota', photoRef: null });
  await expect(lista.getAll()).resolves.toEqual(new Map());
});
