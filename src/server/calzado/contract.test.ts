import { leerModeloEncontrado } from './contract';

const RODEO = { resultado: 'segura', nombre: 'Nike SB Dunk Low Rodeo', respuesta: null };

it.each([
  RODEO,
  { ...RODEO, resultado: 'dudosa', respuesta: 'no' },
  { ...RODEO, respuesta: 'puesto' },
  { resultado: 'nada', nombre: null, respuesta: null },
  { ...RODEO, nombre: 'x'.repeat(40) },
])('entiende %j, y no deja pasar otros datos', (modelo) => {
  expect(leerModeloEncontrado({ ...modelo, user_id: 'ana' })).toEqual(modelo);
});

it.each([
  null,
  undefined,
  'segura',
  {},
  { ...RODEO, resultado: 'otra' },
  { ...RODEO, respuesta: 'quizás' },
  { ...RODEO, respuesta: undefined },
  { ...RODEO, nombre: null },
  { ...RODEO, nombre: ' ' },
  { ...RODEO, nombre: 'x'.repeat(41) },
  { ...RODEO, resultado: 'nada' },
])('%j no es un modelo', (valor) => {
  expect(leerModeloEncontrado(valor)).toBeNull();
});
