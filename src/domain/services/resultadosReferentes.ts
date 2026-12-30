/**
 * La lista del buscador: primero lo que la app ya conoce, que aparece al instante, y debajo lo que llega de internet.
 * Cada persona sale una sola vez, venga de la lista de artistas, de los de la app, de la cuenta o de internet. Son
 * funciones puras.
 */
import { esIdDeWikidata, type Referente, type ResultadoReferente } from '../entities/Referente';
import type { ReferenteReciente } from '../entities/ReferenteReciente';
import type { Sex } from '../entities/Sex';
import { enPalabras, esElMismoNombre, nombreCoincide } from './nombreCoincide';
import { erroresDeTipeo } from './nombreParecido';
import { referentesParaPerfil } from './referentesParaPerfil';

/** Cuántos se muestran cuando no coincide nadie y puede ser un error de tipeo. */
export const MAX_PARECIDOS = 3;

/** Quién es, sin importar por dónde llegó: Rauw Alejandro es el mismo como "rauw" (el de la app) y como "Q61586861". */
const quienEs = ({ id, wikidataId }: ResultadoReferente): string => wikidataId ?? id;

export interface FuentesDelBuscador {
  artistas: readonly ResultadoReferente[]; // la lista de la app: su orden es el de los resultados
  cargadosAMano: readonly Referente[];
  agregados: readonly Referente[]; // los que la cuenta sumó a Inspiración
  recientes: readonly ReferenteReciente[];
}

/**
 * Todos los que el buscador encuentra sin internet: la lista de artistas, en su orden, y detrás los de la cuenta que no estén
 * en ella. Haberlo abierto antes no sube a nadie: los de la cuenta van por nombre.
 *
 * Los cargados a mano pasan por el filtro del perfil: la ficha de los que no se le muestran no abre, así que de esos queda el
 * de la lista, que abre la de internet.
 */
export function conocidosDelBuscador({ artistas, cargadosAMano, agregados, recientes }: FuentesDelBuscador, sex: Sex | null): ResultadoReferente[] {
  const deLaApp = referentesParaPerfil(cargadosAMano, sex).map(({ id, nombre, enWikidata }): ResultadoReferente => ({
    id,
    nombre,
    ocupacion: enWikidata?.ocupacion ?? '',
    fotoUrl: null, // usan la de su carpeta (ver ReferenteAvatar)
    ...(enWikidata ? { wikidataId: enWikidata.id } : {}),
  }));
  const porPersona = new Map(deLaApp.map((uno) => [quienEs(uno), uno]));
  const enLaLista = artistas.map((artista) => ({ ...artista, ...porPersona.get(quienEs(artista)) })); // con sus apodos
  const deLaCuenta: ResultadoReferente[] = [
    ...recientes.filter(({ id }) => esIdDeWikidata(id)), // los demás son cargados a mano: ya están
    ...agregados.map(({ id, nombre, foto }) => ({ id, nombre, ocupacion: '', fotoUrl: foto?.url ?? null })),
  ].sort((a, b) => a.nombre.localeCompare(b.nombre));
  return unirResultados([...enLaLista, ...deLaApp], deLaCuenta);
}

/** Lo escrito y, si internet ya contestó por eso mismo, a quiénes les dicen exactamente así (ver BusquedaDeReferentes.exactos). */
export interface NombreBuscado {
  texto: string;
  exactos?: readonly string[];
}

/** 0 = su nombre es exactamente lo escrito; 1 = un nombre artístico suyo; 2 = coincide en parte o es parecido. */
function cuantoCoincide(uno: ResultadoReferente, { texto, exactos = [] }: NombreBuscado): 0 | 1 | 2 {
  if (esElMismoNombre(uno.nombre, texto)) return 0;
  return exactos.includes(quienEs(uno)) ? 1 : 2;
}

/** Quien se llama exactamente así pasa adelante. Los demás no cambian de orden entre sí. */
export const primeroLosExactos = (lista: readonly ResultadoReferente[], buscado: NombreBuscado): ResultadoReferente[] =>
  [0, 1, 2].flatMap((cuanto) => lista.filter((uno) => cuantoCoincide(uno, buscado) === cuanto));

/** Si alguien que se llama exactamente así quedó donde se veía a otra persona: quien iba a tocar a una tocaría a la otra. */
export const seAdelantoAlguien = (antes: readonly ResultadoReferente[], ahora: readonly ResultadoReferente[], buscado: NombreBuscado): boolean =>
  ahora.some((uno, i) => i < antes.length && quienEs(antes[i]) !== quienEs(uno) && cuantoCoincide(uno, buscado) < 2);

/** Si alguien quedó donde se veía a otra persona. */
export const cambioDeLugar = (antes: readonly ResultadoReferente[], ahora: readonly ResultadoReferente[]): boolean =>
  ahora.some((uno, i) => i < antes.length && quienEs(antes[i]) !== quienEs(uno));

const susNombres = ({ nombre, apodos = [] }: ResultadoReferente) => [nombre, ...apodos];

/** Los conocidos que van con lo escrito: el de nombre exacto, el de apodo exacto, los que empiezan así y el resto. */
export function buscarEntreConocidos(conocidos: readonly ResultadoReferente[], texto: string): ResultadoReferente[] {
  const escrito = enPalabras(texto).join(' ');
  const lugar = (uno: ResultadoReferente) => {
    if (esElMismoNombre(uno.nombre, texto)) return 0;
    if (susNombres(uno).some((nombre) => esElMismoNombre(nombre, texto))) return 1;
    return enPalabras(uno.nombre).join(' ').startsWith(escrito) ? 2 : 3;
  };
  const coinciden = conocidos.filter((uno) => susNombres(uno).some((nombre) => nombreCoincide(nombre, texto)));
  const porLugar = coinciden.map((uno) => ({ uno, lugar: lugar(uno) }));
  return porLugar.sort((a, b) => a.lugar - b.lugar).map(({ uno }) => uno);
}

/** Los conocidos que se escriben casi igual, por si fue un error de tipeo: el que menos se aleja, primero. */
export function buscarParecidos(conocidos: readonly ResultadoReferente[], texto: string): ResultadoReferente[] {
  const parecidos = conocidos.flatMap((uno) => {
    const errores = susNombres(uno).flatMap((nombre) => erroresDeTipeo(nombre, texto) ?? []);
    return errores.length === 0 ? [] : [{ uno, errores: Math.min(...errores) }];
  });
  return parecidos.sort((a, b) => a.errores - b.errores).slice(0, MAX_PARECIDOS).map(({ uno }) => uno);
}

/** Lo que llegó de internet, cambiando a cada uno que la app ya conoce por el de la app: abre su ficha de siempre. */
export function reconocer(deInternet: readonly ResultadoReferente[], conocidos: readonly ResultadoReferente[]): ResultadoReferente[] {
  const porPersona = new Map(conocidos.map((conocido) => [quienEs(conocido), conocido]));
  return deInternet.map((resultado) => {
    const conocido = porPersona.get(quienEs(resultado));
    return conocido && conocido.id !== resultado.id ? conocido : resultado;
  });
}

/** Los nuevos van debajo de los que ya se ven y sin repetir a nadie. A uno que se veía sin foto se le suma la que llegó. */
export function unirResultados(visibles: readonly ResultadoReferente[], nuevos: readonly ResultadoReferente[]): ResultadoReferente[] {
  const unidos = new Map<string, ResultadoReferente>();
  for (const resultado of [...visibles, ...nuevos]) {
    const visto = unidos.get(quienEs(resultado));
    if (!visto) unidos.set(quienEs(resultado), resultado);
    else if (visto.id === resultado.id && visto.fotoUrl === null && resultado.fotoUrl !== null) {
      unidos.set(quienEs(resultado), { ...visto, fotoUrl: resultado.fotoUrl });
    }
  }
  return [...unidos.values()];
}
