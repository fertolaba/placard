import { isMaterial, isSubtipoDe, type DetalleDePrenda, type Garment, type GarmentCategory } from '../entities/Garment';
import type { FotosSinDetalleRepository } from '../repositories/FotosSinDetalleRepository';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { DetalleResult } from '../services/CategoryDetector';

export interface AvanceDeCompletar {
  van: number; // prendas ya miradas en esta vuelta
  total: number;
}

export interface ResultadoDeCompletar {
  motivo: 'listo' | 'cortado' | 'saturada' | 'falla'; // saturada = la IA no da más por ahora; falla = red, foto o base
  completadas: number; // prendas a las que se les sumó algún dato
  faltan: number; // las que quedan pendientes
}

/** Mira la tela y el subtipo en la foto de una prenda. Nunca lanza, y espera sola su turno y la pausa entre una y otra. */
export interface DetectorDeDetalle {
  detallar(photoUri: string, category: GarmentCategory): Promise<DetalleResult>;
}

/** Con esta cantidad de fallas seguidas ya no es una foto: se corta para no fallar una por una. */
const MAX_FALLAS_SEGUIDAS = 2;

/** Cómo quedó una prenda: con algún dato nuevo, sin nada más que hacer, para la próxima vuelta, o por qué no se la pudo mirar. */
type Paso = 'completada' | 'resuelta' | 'pendiente' | 'saturated' | 'failed';

const leFaltaAlgo = ({ subtipo, material }: DetalleDePrenda): boolean => subtipo === undefined || material === undefined;

/** Completa con la IA el subtipo y el material de las prendas ya cargadas que no los tienen. No toca nada más. */
export class CompletarDatosDePrendas {
  private enCurso: Promise<unknown> = Promise.resolve();
  private ultimas = 0; // las pendientes de la última lectura, por si la próxima falla
  private readonly fallaron = new Set<string>(); // van al final de la próxima vuelta: si no, dos fotos rotas la cortarían siempre ahí

  constructor(
    private readonly repository: Pick<GarmentRepository, 'getAll' | 'getById' | 'guardaDetalle' | 'completarDetalle'>,
    private readonly detector: DetectorDeDetalle,
    private readonly sinDetalle: FotosSinDetalleRepository,
  ) {}

  /** Cuántas se pueden completar; 0 si la base no guarda el detalle. Lanza un error si no se pudieron leer. */
  async pendientes(): Promise<number> {
    return (await this.buscar()).length;
  }

  /** De a una, hasta terminar o hasta que `sigue` diga que no. Nunca lanza. Si ya hay una vuelta en curso, espera a que termine. */
  execute(opciones: { sigue: () => boolean; onAvance: (avance: AvanceDeCompletar) => void }): Promise<ResultadoDeCompletar> {
    const vuelta = this.enCurso.then(() => this.recorrer(opciones.sigue, opciones.onAvance));
    this.enCurso = vuelta;
    return vuelta;
  }

  private async recorrer(sigue: () => boolean, onAvance: (avance: AvanceDeCompletar) => void): Promise<ResultadoDeCompletar> {
    let completadas = 0;
    let faltan = this.ultimas;
    const fin = (motivo: ResultadoDeCompletar['motivo']): ResultadoDeCompletar => ({ motivo, completadas, faltan });
    try {
      const prendas = (await this.buscar()).sort((a, b) => Number(this.fallaron.has(a.id)) - Number(this.fallaron.has(b.id)));
      const total = prendas.length;
      faltan = total;
      onAvance({ van: 0, total });
      let fallasSeguidas = 0;
      for (const [indice, { id }] of prendas.entries()) {
        if (!sigue()) return fin('cortado');
        const paso = await this.completar(id);
        if (paso === 'saturated' || paso === 'failed') {
          if (!sigue()) return fin('cortado'); // ya la había cortado la persona: no es un problema que haya que contarle
          if (paso === 'saturated') return fin('saturada');
          this.fallaron.add(id);
          fallasSeguidas += 1;
          if (fallasSeguidas === MAX_FALLAS_SEGUIDAS || total === 1) return fin('falla');
        } else {
          this.fallaron.delete(id);
          fallasSeguidas = 0;
          if (paso === 'completada') completadas += 1;
          if (paso !== 'pendiente') faltan -= 1;
        }
        onAvance({ van: indice + 1, total });
      }
      return fin('listo');
    } catch {
      return fin('falla');
    }
  }

  private async buscar(): Promise<Garment[]> {
    let pendientes: Garment[] = [];
    if (await this.repository.guardaDetalle()) {
      const [prendas, miradas] = await Promise.all([this.repository.getAll(), this.sinDetalle.getAll()]);
      pendientes = prendas.filter((prenda) => prenda.photoRef !== null && leFaltaAlgo(prenda) && miradas.get(prenda.id) !== prenda.photoRef);
    }
    this.ultimas = pendientes.length;
    return pendientes;
  }

  /** La prenda se lee de nuevo antes y después de mirarla: la vuelta dura minutos y la persona puede estar usando la app. */
  private async completar(id: string): Promise<Paso> {
    const antes = await this.repository.getById(id);
    if (!antes || antes.photoRef === null || !leFaltaAlgo(antes)) return 'resuelta';
    if (antes.imageUri === null) return 'failed'; // tiene foto, pero no se consiguió su dirección

    const resultado = await this.detector.detallar(antes.imageUri, antes.category);
    if (resultado.status !== 'ok') return resultado.status;

    const ahora = await this.repository.getById(id);
    if (!ahora) return 'resuelta';
    if (ahora.photoRef !== antes.photoRef || ahora.category !== antes.category) return 'pendiente'; // la respuesta es de otra foto u otra categoría
    const { subtipo, material } = resultado.detalle;
    const nuevo: DetalleDePrenda = {
      ...(ahora.subtipo === undefined && isSubtipoDe(ahora.category, subtipo) && { subtipo }),
      ...(ahora.material === undefined && isMaterial(material) && { material }),
    };
    const hayAlgo = Object.keys(nuevo).length > 0;
    if (hayAlgo) await this.repository.completarDetalle(id, ahora.category, nuevo);
    if (leFaltaAlgo({ ...ahora, ...nuevo })) await this.sinDetalle.agregar(id, antes.photoRef); // no se distingue en esta foto
    return hayAlgo ? 'completada' : 'resuelta';
  }
}

export class SePuedeGuardarDetalle {
  constructor(private readonly repository: Pick<GarmentRepository, 'guardaDetalle'>) {}

  /** Si la base tiene dónde guardar el subtipo y el material. Ante cualquier duda (sin red, sin sesión) contesta que no. Nunca falla. */
  execute(): Promise<boolean> {
    return this.repository.guardaDetalle().catch(() => false);
  }
}
