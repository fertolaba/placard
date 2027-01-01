import { botonDeLaFicha } from './botonDeLaFicha';

const quieta = { subtipo: undefined, cambios: false, analizando: false, ocupada: null };

it('sin cambios lleva a las combinaciones; con cambios, los guarda', () => {
  expect(botonDeLaFicha(quieta)).toEqual({ accion: 'combinar', texto: '¿Con qué la combino?', apagado: false });
  expect(botonDeLaFicha({ ...quieta, subtipo: 'zapatilla' }).texto).toBe('¿Con qué las combino?');
  expect(botonDeLaFicha({ ...quieta, cambios: true })).toEqual({ accion: 'guardar', texto: 'Guardar cambios', apagado: false });
});

it('mientras se analiza no se puede tocar, haya cambios o no', () => {
  for (const cambios of [true, false]) expect(botonDeLaFicha({ ...quieta, cambios, analizando: true }).apagado).toBe(true);
});

it('mientras se guarda o se borra dice qué está haciendo', () => {
  expect(botonDeLaFicha({ ...quieta, cambios: true, ocupada: 'guardando' })).toMatchObject({ texto: 'Guardando…', apagado: true });
  expect(botonDeLaFicha({ ...quieta, ocupada: 'borrando' })).toMatchObject({ texto: 'Borrando…', apagado: true });
});
