import {
  esCategoriaDeRopa,
  isMaterial,
  isSubtipoDe,
  isZonaDeColor,
  type ColorSecundario,
  type DetalleDePrenda,
  type Garment,
  type GarmentCategory,
} from '../entities/Garment';
import type { FotosSinDetalleRepository } from '../repositories/FotosSinDetalleRepository';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { DetalleResult, DetalleVisto } from '../services/CategoryDetector';
import { conZonas } from '../services/garmentRules';

export interface AvanceDeCompletar {
  van: number; // prendas ya miradas en esta vuelta
  total: number;
}

export interface ResultadoDeCompletar {
  motivo: 'listo' | 'cortado' | 'saturada' | 'falla'; // saturada = la IA no da más por ahora; falla = red, foto o base
  completadas: number; // prendas a las que se les sumó algún dato
  faltan: number; // las que quedan pendientes
}

/** Mira en la foto la tela, el subtipo y la zona de esos colores. Nunca lanza, y espera sola su turno y la pausa entre una y otra. */
export interface DetectorDeDetalle {
  detallar(photoUri: string, category: GarmentCategory, colores: readonly string[]): Promise<DetalleResult>;
}

/** Con esta cantidad de fallas seguidas ya no es una foto: se corta para no fallar una por una. */
const MAX_FALLAS_SEGUIDAS = 2;

/** Cómo quedó una prenda: con algún dato nuevo, sin nada más que hacer, para la próxima vuelta, o por qué no se la pudo mirar. */
type Paso = 'completada' | 'resuelta' | 'pendiente' | 'saturated' | 'failed';

/** De un accesorio no se guarda la tela. */
const leFaltaDetalle = ({ category, subtipo, material }: DetalleDePrenda & Pick<Garment, 'category'>): boolean =>
  subtipo === undefined || (material === undefined && esCategoriaDeRopa(category));
const sinZona = (colores: readonly ColorSecundario[]) => colores.filter(({ zona }) => zona === undefined);
const leFaltaAlgo = (prenda: Garment): boolean => leFaltaDetalle(prenda) || sinZona(prenda.secondaryColors).length > 0;

/** Qué foto y qué colores se miraron: con otra foto, o con un color nuevo, hay que volver a preguntar. */
const huellaDeZonas = (photoRef: string | null, colores: readonly ColorSecundario[]): string =>
  `${photoRef}|${sinZona(colores).map(({ hex }) => hex).join()}`;

/** Lo que vio la IA de los colores que todavía no tienen zona, por hex. */
function zonasNuevas(colores: readonly ColorSecundario[], { zonas }: DetalleVisto) {
  return new Map(
    sinZona(colores).flatMap(({ name, hex }) => {
      const zona = zonas?.get(name);
      return isZonaDeColor(zona) ? [[hex.toUpperCase(), zona] as const] : [];
    }),
  );
}

/**
 * Completa con la IA lo que les falta a las prendas ya cargadas: el subtipo, el material y si cada color secundario es una zona grande
 * o un detalle. No toca nada más.
 */
export class CompletarDatosDePrendas {
  private enCurso: Promise<unknown> = Promise.resolve();
  private ultimas = 0; // las pendientes de la última lectura, por si la próxima falla
  private readonly fallaron = new Set<string>(); // van al final de la próxima vuelta: si no, dos fotos rotas la cortarían siempre ahí

  constructor(
    private readonly repository: Pick<GarmentRepository, 'getAll' | 'getById' | 'guardaDetalle' | 'completarDetalle' | 'completarZonas'>,
    private readonly detector: DetectorDeDetalle,
    private readonly sinDetalle: FotosSinDetalleRepository,
    private readonly sinZonas: FotosSinDetalleRepository,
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

  /**
   * Una foto espejada o girada es otro archivo con la misma prenda: lo que ya se miró en la `anterior` sin distinguirlo no se vuelve a
   * preguntar. Nunca falla: a lo sumo se mira otra vez.
   */
  async fotoOrientada({ id, photoRef }: Pick<Garment, 'id' | 'photoRef'>, anterior: string): Promise<void> {
    try {
      const [sinDetalle, sinZonas] = await Promise.all([this.sinDetalle.getAll(), this.sinZonas.getAll()]);
      if (photoRef !== null && sinDetalle.get(id) === anterior) await this.sinDetalle.agregar(id, photoRef);
      const huella = sinZonas.get(id);
      if (huella?.startsWith(`${anterior}|`)) await this.sinZonas.agregar(id, `${photoRef}${huella.slice(anterior.length)}`);
    } catch {
      // sin poder leer o escribir en el teléfono, esa foto queda pendiente
    }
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
      const [prendas, sinDetalle, sinZonas] = await Promise.all([this.repository.getAll(), this.sinDetalle.getAll(), this.sinZonas.getAll()]);
      pendientes = prendas.filter((prenda) => {
        const { id, photoRef, secondaryColors } = prenda;
        if (photoRef === null) return false;
        if (leFaltaDetalle(prenda) && sinDetalle.get(id) !== photoRef) return true;
        return sinZona(secondaryColors).length > 0 && sinZonas.get(id) !== huellaDeZonas(photoRef, secondaryColors);
      });
    }
    this.ultimas = pendientes.length;
    return pendientes;
  }

  /** La prenda se lee de nuevo antes y después de mirarla: la vuelta dura minutos y la persona puede estar usando la app. */
  private async completar(id: string): Promise<Paso> {
    const antes = await this.repository.getById(id);
    if (!antes || antes.photoRef === null || !leFaltaAlgo(antes)) return 'resuelta';
    if (antes.imageUri === null) return 'failed'; // tiene foto, pero no se consiguió su dirección

    const preguntados = sinZona(antes.secondaryColors).map(({ name }) => name);
    const resultado = await this.detector.detallar(antes.imageUri, antes.category, preguntados);
    if (resultado.status !== 'ok') return resultado.status;

    const ahora = await this.repository.getById(id);
    if (!ahora) return 'resuelta';
    if (ahora.photoRef !== antes.photoRef || ahora.category !== antes.category) return 'pendiente'; // la respuesta es de otra foto u otra categoría
    const { subtipo, material } = resultado.detalle;
    const nuevo: DetalleDePrenda = {
      ...(ahora.subtipo === undefined && isSubtipoDe(ahora.category, subtipo) && { subtipo }),
      ...(ahora.material === undefined && esCategoriaDeRopa(ahora.category) && isMaterial(material) && { material }),
    };
    const zonas = zonasNuevas(ahora.secondaryColors, resultado.detalle);
    const hayDetalle = Object.keys(nuevo).length > 0;
    if (hayDetalle) await this.repository.completarDetalle(id, ahora.category, nuevo);
    if (zonas.size > 0) await this.repository.completarZonas(id, zonas);

    // Lo que no se distingue en esta foto no se vuelve a preguntar. Un color cargado mientras tanto todavía no se preguntó.
    if (leFaltaDetalle({ ...ahora, ...nuevo })) await this.sinDetalle.agregar(id, antes.photoRef);
    const siguenSinZona = sinZona(conZonas(ahora.secondaryColors, zonas));
    if (siguenSinZona.length > 0 && siguenSinZona.every(({ name }) => preguntados.includes(name))) {
      await this.sinZonas.agregar(id, huellaDeZonas(antes.photoRef, siguenSinZona));
    }
    return hayDetalle || zonas.size > 0 ? 'completada' : 'resuelta';
  }
}

export class SePuedeGuardarDetalle {
  constructor(private readonly repository: Pick<GarmentRepository, 'guardaDetalle'>) {}

  /** Si la base tiene dónde guardar el subtipo y el material. Ante cualquier duda (sin red, sin sesión) contesta que no. Nunca falla. */
  execute(): Promise<boolean> {
    return this.repository.guardaDetalle().catch(() => false);
  }
}
