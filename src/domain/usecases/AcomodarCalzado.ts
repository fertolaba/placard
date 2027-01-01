import type { Garment } from '../entities/Garment';
import type { GarmentRepository } from '../repositories/GarmentRepository';
import type { DetectionFailure, PuntaResult } from '../services/CategoryDetector';
import type { EditorDeFoto } from '../services/EditorDeFoto';
import { esEspejada } from '../services/fotoEspejada';
import { DADA_VUELTA, hayQueDarVuelta } from '../services/orientacion';
import type { PhotoStorage } from '../services/PhotoStorage';
import type { CompletarDatosDePrendas } from './CompletarDatosDePrendas';
import type { OrientacionDelCalzado } from './OrientacionDelCalzado';
import { reemplazarFoto } from './reemplazarFoto';

export interface AvanceDeCalzado {
  van: number;
  total: number;
}

export interface ResultadoDeRevisar {
  motivo: 'listo' | 'cortado' | 'saturada' | 'falla'; // saturada = la IA no da más por ahora; falla = red, foto o base
  paraDarVuelta: readonly Garment[]; // las que apuntan a la izquierda, también si se cortó antes de terminar
  faltan: number; // las que quedaron sin revisar
}

/** Las que cambiaron de foto o se borraron mientras tanto no se tocan y no están en ninguna de las dos: no hay nada que contar. */
export interface ResultadoDeDarVuelta {
  dadas: readonly string[]; // ids de las que ya tienen la foto nueva
  fallaron: readonly string[]; // ids de las que conservan la de antes
}

/** Mira hacia dónde apunta un calzado ya cargado. Nunca lanza, y espera sola su turno y la pausa entre uno y otro. */
export interface DetectorDePunta {
  mirarPunta(photoUri: string): Promise<PuntaResult>;
}

/** Con esta cantidad de fallas seguidas ya no es una foto: se corta para no fallar una por una. */
const MAX_FALLAS_SEGUIDAS = 2;

/** Cómo quedó un calzado al revisarlo: para dar vuelta (la prenda), sin nada que hacer, para la próxima, o por qué no se lo pudo mirar. */
type Paso = Garment | 'resuelto' | 'pendiente' | DetectionFailure;

const esCalzadoConFoto = ({ category, photoRef }: Garment): boolean => category === 'calzado' && photoRef !== null;

/** "Acomodar mi calzado": revisa las fotos del calzado ya cargado y da vuelta las que la persona confirma. */
export class AcomodarCalzado {
  private enCurso: Promise<unknown> = Promise.resolve();
  private ultimos = 0; // los pendientes de la última lectura, por si la próxima falla
  private readonly fallaron = new Set<string>(); // van al final de la próxima vuelta: si no, dos fotos rotas la cortarían siempre ahí
  private readonly aLaIzquierda = new Set<string>(); // fotos ya miradas que esperan la confirmación: no se le vuelve a preguntar a la IA

  constructor(
    private readonly repository: Pick<GarmentRepository, 'getAll' | 'getById' | 'cambiarFoto'>,
    private readonly detector: DetectorDePunta,
    private readonly editor: EditorDeFoto,
    private readonly photos: PhotoStorage,
    private readonly orientacion: OrientacionDelCalzado,
    private readonly completar: Pick<CompletarDatosDePrendas, 'fotoOrientada'>,
  ) {}

  /** Cuántos calzados con foto faltan acomodar. Lanza un error si no se pudieron leer. */
  async pendientes(): Promise<number> {
    return (await this.buscar()).length;
  }

  /**
   * De a uno, hasta terminar o hasta que `sigue` diga que no. No cambia ninguna foto. Los que ya miran a la derecha y los que no se sabe
   * quedan anotados: no se vuelven a revisar. Nunca lanza. Si ya hay una vuelta en curso, espera a que termine.
   */
  revisar(opciones: { sigue: () => boolean; onAvance: (avance: AvanceDeCalzado) => void }): Promise<ResultadoDeRevisar> {
    return this.deAUna(() => this.recorrer(opciones.sigue, opciones.onAvance));
  }

  /**
   * Da vuelta las `marcadas`, de a una: sube la foto nueva, comprueba que quedó bien, la cambia en la prenda y recién ahí borra la de
   * antes. Si algo falla, esa prenda conserva su foto y se sigue con las demás. A las `desmarcadas` no se las vuelve a ofrecer nunca.
   * Nunca lanza.
   */
  darVuelta(
    marcadas: readonly Garment[],
    desmarcadas: readonly Garment[],
    onAvance: (avance: AvanceDeCalzado) => void,
  ): Promise<ResultadoDeDarVuelta> {
    return this.deAUna(async () => {
      for (const { id } of desmarcadas) await this.orientacion.anotarQueNo(id);
      const dadas: string[] = [];
      const fallaron: string[] = [];
      const total = marcadas.length;
      onAvance({ van: 0, total });
      for (const [indice, prenda] of marcadas.entries()) {
        try {
          if (await this.voltear(prenda)) dadas.push(prenda.id);
        } catch {
          fallaron.push(prenda.id);
        }
        onAvance({ van: indice + 1, total });
      }
      return { dadas, fallaron };
    });
  }

  private deAUna<T>(tarea: () => Promise<T>): Promise<T> {
    const vuelta = this.enCurso.then(tarea);
    this.enCurso = vuelta.catch(() => undefined);
    return vuelta;
  }

  private async recorrer(sigue: () => boolean, onAvance: (avance: AvanceDeCalzado) => void): Promise<ResultadoDeRevisar> {
    const paraDarVuelta: Garment[] = [];
    let faltan = this.ultimos;
    const fin = (motivo: ResultadoDeRevisar['motivo']): ResultadoDeRevisar => ({ motivo, paraDarVuelta, faltan });
    try {
      const calzado = (await this.buscar()).sort((a, b) => this.turno(a) - this.turno(b));
      const total = calzado.length;
      faltan = total;
      onAvance({ van: 0, total });
      let fallasSeguidas = 0;
      for (const [indice, { id }] of calzado.entries()) {
        if (!sigue()) return fin('cortado');
        const paso = await this.mirar(id);
        if (paso === 'saturated' || paso === 'failed') {
          if (!sigue()) return fin('cortado'); // ya la había cortado la persona: no es un problema que haya que contarle
          if (paso === 'saturated') return fin('saturada');
          this.fallaron.add(id);
          fallasSeguidas += 1;
          if (fallasSeguidas === MAX_FALLAS_SEGUIDAS || total === 1) return fin('falla');
        } else {
          this.fallaron.delete(id);
          fallasSeguidas = 0;
          if (typeof paso === 'object') paraDarVuelta.push(paso);
          if (paso !== 'pendiente') faltan -= 1;
        }
        onAvance({ van: indice + 1, total });
      }
      return fin('listo');
    } catch {
      return fin('falla');
    }
  }

  /** Primero las que ya se sabe que miran a la izquierda, que no gastan IA: así se ofrecen aunque la vuelta se corte. */
  private turno({ id, photoRef }: Garment): number {
    if (photoRef !== null && this.aLaIzquierda.has(photoRef)) return 0;
    return this.fallaron.has(id) ? 2 : 1;
  }

  private async buscar(): Promise<Garment[]> {
    const pendientes = await this.orientacion.sinDecidir((await this.repository.getAll()).filter(esCalzadoConFoto));
    this.ultimos = pendientes.length;
    return pendientes;
  }

  /** La prenda como está ahora; null si ya no hay nada que revisarle (se borró, cambió de categoría o la persona ya decidió). */
  private async pendiente(id: string): Promise<Garment | null> {
    const prenda = await this.repository.getById(id);
    return prenda && esCalzadoConFoto(prenda) && !(await this.orientacion.estaDecidida(prenda)) ? prenda : null;
  }

  /** Se lee de nuevo antes y después de mirarla: la vuelta dura minutos y la persona puede estar usando la app. */
  private async mirar(id: string): Promise<Paso> {
    const antes = await this.pendiente(id);
    if (!antes || antes.photoRef === null) return 'resuelto';
    if (this.aLaIzquierda.has(antes.photoRef)) return antes;
    if (antes.imageUri === null) return 'failed'; // tiene foto, pero no se consiguió su dirección

    const resultado = await this.detector.mirarPunta(antes.imageUri);
    if (resultado.status !== 'ok') return resultado.status;
    const darVuelta = hayQueDarVuelta(resultado.punta);
    if (darVuelta) this.aLaIzquierda.add(antes.photoRef);

    const ahora = await this.pendiente(id);
    if (!ahora) return 'resuelto';
    if (ahora.photoRef !== antes.photoRef) return 'pendiente'; // la respuesta es de otra foto
    if (darVuelta) return ahora;
    await this.orientacion.anotarAcomodada(ahora);
    return 'resuelto';
  }

  /** false = no se tocó: ya no existe, tiene otra foto que la confirmada o en su ficha tocaron "Deshacer". Lanza un error si no se pudo. */
  private async voltear({ id, photoRef }: Garment): Promise<boolean> {
    const ahora = await this.repository.getById(id);
    if (!ahora || photoRef === null || ahora.photoRef !== photoRef || (await this.orientacion.dijoQueNo(id))) return false;
    if (ahora.imageUri === null) throw new Error('No se consiguió la dirección de la foto.');
    const uri = await this.editor.orientar(ahora.imageUri, DADA_VUELTA);
    const alReves = { uri, espejada: !esEspejada(photoRef) }; // dar vuelta una espejada la deja como se sacó
    const dada = await reemplazarFoto(id, alReves, (nueva) => this.repository.cambiarFoto(id, nueva, photoRef), this.repository, this.photos);
    if (!dada) return false;
    await this.orientacion.anotarAcomodada(dada);
    await this.completar.fotoOrientada(dada, photoRef);
    return true;
  }
}
