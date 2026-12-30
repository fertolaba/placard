import type { ImperativeRouter } from 'expo-router';
import { Keyboard } from 'react-native';
import type { ReferenteReciente } from '../../domain/entities/ReferenteReciente';

/**
 * Abre la ficha de alguien del buscador, sea un resultado o un reciente, y lo anota en los recientes. No busca nada: con lo
 * que ya se sabe de él alcanza.
 */
export function abrirFicha(router: Pick<ImperativeRouter, 'push'>, persona: ReferenteReciente, anotar: (persona: ReferenteReciente) => void): void {
  const { id, nombre, fotoUrl } = persona;
  Keyboard.dismiss(); // si no, el teclado vuelve a aparecer al volver de la ficha
  // El nombre y la foto viajan con la ruta: se ven al instante, mientras se arma la ficha.
  router.push({ pathname: '/inspiracion/[id]', params: fotoUrl ? { id, nombre, foto: fotoUrl } : { id, nombre } });
  anotar(persona);
}
