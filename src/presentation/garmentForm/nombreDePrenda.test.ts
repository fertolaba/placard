import type { Subtipo } from '../../domain/entities/Garment';
import { conQueCombina, nombreDePrenda } from './nombreDePrenda';

it.each<[Subtipo | undefined, string, string, string, string]>([
  ['zapatilla', 'las zapatillas', 'estas zapatillas', 'nuevas zapatillas', '¿Con qué las combino?'],
  ['remera', 'la remera', 'esta remera', 'nueva remera', '¿Con qué la combino?'],
  ['jean', 'el jean', 'este jean', 'nuevo jean', '¿Con qué lo combino?'],
  ['campera_puffer', 'la campera', 'esta campera', 'nueva campera', '¿Con qué la combino?'],
  [undefined, 'la prenda', 'esta prenda', 'nueva prenda', '¿Con qué la combino?'],
])('%s: %s', (subtipo, conLa, conEsta, conNueva, pregunta) => {
  expect(nombreDePrenda(subtipo)).toMatchObject({ conLa, conEsta, conNueva });
  expect(conQueCombina(subtipo)).toBe(pregunta);
});
