import type { Garment } from '../entities/Garment';
import type { ModeloEncontrado } from '../entities/ModeloDeCalzado';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import { ModeloError, type ModeloDeCalzadoRepository, type MotivoSinModelo } from '../repositories/ModeloDeCalzadoRepository';
import type { CopiaParaBuscar } from '../services/CopiaParaBuscar';
import { esEspejada } from '../services/fotoEspejada';
import { diceElModelo, esElMismoModelo, nombreParaPreguntar } from '../services/modeloDeCalzado';

/** De dónde salió el nombre con el que se guardó la prenda. */
export interface OrigenDelNombre {
  nombreAMano: boolean; // lo escribió la persona: no se cambia nunca
  modelo: string | null; // la marca y la línea que vio la IA en la foto, si estaba segura
}

/** El nombre se cambió solo. */
export interface ModeloPuesto {
  prenda: Garment; // ya con el nombre nuevo
  anterior: string; // el que tenía, para "Deshacer"
}

/** Lo que hay para mostrar en la ficha de un calzado. */
export interface ModeloEnLaFicha {
  pregunta: string | null; // "¿Son las …?"
  sePuedePedir: boolean; // si va "Reconocer modelo" en el menú
}

/** Lo que pasó al pedirlo desde el menú. 'ya-lo-dice' = la prenda ya se llama así. */
export type ResultadoDePedir = { tipo: 'pregunta'; nombre: string } | { tipo: 'nada' | 'ya-lo-dice' } | { tipo: 'falla'; motivo: MotivoSinModelo };

const NADA_PARA_MOSTRAR: ModeloEnLaFicha = { pregunta: null, sePuedePedir: false };

const sePuedeBuscar = ({ category, photoRef }: Garment): boolean => category === 'calzado' && photoRef !== null;

/** Busca el modelo exacto de un calzado con su foto. La prenda ya está guardada: nada de esto la puede romper. */
export class ReconocerCalzado {
  constructor(
    private readonly garments: Pick<GarmentRepository, 'getById' | 'cambiarNombre'>,
    private readonly modelos: ModeloDeCalzadoRepository,
    private readonly copias: CopiaParaBuscar,
  ) {}

  /**
   * Para una prenda recién cargada, en segundo plano. Le cambia el nombre solo si hay muchas coincidencias, van con lo que vio la IA y el
   * nombre sigue siendo el que puso la app. Si no, lo que se encontró queda para preguntarlo en la ficha. Nunca lanza; null = nada que avisar.
   */
  async alGuardar(prenda: Garment, { nombreAMano, modelo }: OrigenDelNombre): Promise<ModeloPuesto | null> {
    if (!sePuedeBuscar(prenda) || nombreAMano) return null; // no se gasta una búsqueda en un nombre que no se puede cambiar
    try {
      const { resultado, nombre, respuesta } = await this.buscar(prenda);
      if (nombre === null || respuesta !== null) return null;
      const ahora = await this.garments.getById(prenda.id);
      if (!ahora) return null;
      if (ahora.name !== prenda.name) return await this.cerrar(prenda.id, 'no'); // mientras se buscaba, la persona le puso el suyo
      if (diceElModelo(ahora.name, nombre)) return await this.cerrar(prenda.id, 'puesto');
      if (resultado !== 'segura' || (modelo !== null && !esElMismoModelo(modelo, nombre))) return null;
      const renombrada = await this.garments.cambiarNombre(prenda.id, nombre, prenda.name);
      if (!renombrada) return await this.cerrar(prenda.id, 'no');
      await this.cerrar(prenda.id, 'puesto');
      return { prenda: renombrada, anterior: prenda.name };
    } catch {
      return null;
    }
  }

  /** Al abrir la ficha: no gasta búsquedas. Nunca lanza: sin el SQL o sin internet, la ficha queda como siempre. */
  async enLaFicha(prenda: Garment): Promise<ModeloEnLaFicha> {
    if (!sePuedeBuscar(prenda)) return NADA_PARA_MOSTRAR;
    return this.modelos.get(prenda.id).then(
      (encontrado) => ({ pregunta: nombreParaPreguntar(prenda.name, encontrado), sePuedePedir: encontrado === null }),
      () => NADA_PARA_MOSTRAR,
    );
  }

  /** "Reconocer modelo". De una prenda ya cargada no se sabe quién escribió el nombre: siempre se pregunta. Nunca lanza. */
  async pedir(prenda: Garment): Promise<ResultadoDePedir> {
    if (!sePuedeBuscar(prenda)) return { tipo: 'nada' };
    try {
      const encontrado = await this.buscar(prenda);
      const nombre = nombreParaPreguntar(prenda.name, encontrado);
      if (nombre !== null) return { tipo: 'pregunta', nombre };
      return { tipo: encontrado.nombre !== null && diceElModelo(prenda.name, encontrado.nombre) ? 'ya-lo-dice' : 'nada' };
    } catch (error) {
      return { tipo: 'falla', motivo: error instanceof ModeloError ? error.motivo : 'error' };
    }
  }

  /** Le pone el nombre que se preguntó. null = no se cambió: ya no existe o tiene otro nombre. Lanza un error si no se pudo. */
  async decirQueSi({ id, name }: Pick<Garment, 'id' | 'name'>, nombre: string): Promise<Garment | null> {
    const renombrada = await this.garments.cambiarNombre(id, nombre, name);
    if (renombrada) await this.cerrar(id, 'si');
    return renombrada;
  }

  /** No se le pregunta más. Nunca lanza. */
  async decirQueNo(id: string): Promise<void> {
    await this.cerrar(id, 'no');
  }

  /** Vuelve al nombre de antes, si nadie lo cambió después, y no se le pregunta más. Lanza un error si no se pudo. */
  async deshacer({ prenda, anterior }: ModeloPuesto): Promise<Garment | null> {
    const comoAntes = await this.garments.cambiarNombre(prenda.id, anterior, prenda.name);
    await this.cerrar(prenda.id, 'no');
    return comoAntes;
  }

  /** Si no se pudo anotar, a lo sumo se pregunta una vez más. */
  private async cerrar(id: string, respuesta: 'puesto' | 'si' | 'no'): Promise<null> {
    await this.modelos.responder(id, respuesta).catch(() => undefined);
    return null;
  }

  /** Espejada, el buscador no la reconoce bien: se le deja una copia al derecho mientras busca. */
  private async buscar({ id }: Garment): Promise<ModeloEncontrado> {
    // La de ahora: con la ficha abierta, "Acomodar mi calzado" pudo dar vuelta la foto.
    const prenda = await this.garments.getById(id);
    if (!prenda || !sePuedeBuscar(prenda)) throw new ModeloError('error');
    if (!esEspejada(prenda.photoRef)) return this.modelos.buscar(id);
    try {
      await this.copias.dejar(prenda);
      return await this.modelos.buscar(id);
    } finally {
      await this.copias.quitar(id).catch(() => undefined);
    }
  }
}
