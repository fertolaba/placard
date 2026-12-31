import AsyncStorage from '@react-native-async-storage/async-storage';
import type { CurrentUserId } from '../../domain/repositories/AuthRepository';
import type { DetectorDeFondo, FondoDeFoto } from '../../domain/services/FondoDeFoto';

type FotoDePrenda = Parameters<DetectorDeFondo['detectar']>[0];

/** Como se guarda cada foto: 't' transparente, 'o' otro, o la luz de un fondo claro. */
type Guardado = 't' | 'o' | number;

const aGuardar = (fondo: FondoDeFoto): Guardado => (fondo.tipo === 'claro' ? fondo.luz : fondo.tipo === 'transparente' ? 't' : 'o');

function desdeGuardado(valor: unknown): FondoDeFoto | null {
  if (valor === 't') return { tipo: 'transparente' };
  if (valor === 'o') return { tipo: 'otro' };
  return typeof valor === 'number' && valor > 0 && valor <= 1 ? { tipo: 'claro', luz: valor } : null;
}

function parseFondos(raw: string | null): Map<string, FondoDeFoto> {
  try {
    const fondos: unknown = JSON.parse(raw ?? '{}');
    if (typeof fondos !== 'object' || fondos === null) return new Map();
    return new Map(Object.entries(fondos).flatMap(([foto, valor]) => (desdeGuardado(valor) ? [[foto, desdeGuardado(valor)!]] : [])));
  } catch {
    return new Map();
  }
}

/**
 * Abrir una foto entera para mirarle el borde es lento, y su fondo no cambia: se mira una vez y se recuerda en el teléfono. Una clave
 * por cuenta, terminada en su id: se borra al eliminar la cuenta. Lo que no se pudo leer no se guarda.
 */
export class DetectorDeFondoConMemoria implements DetectorDeFondo {
  private readonly leidos = new Map<string, Promise<Map<string, FondoDeFoto>>>();

  constructor(
    private readonly detector: DetectorDeFondo,
    private readonly currentUserId: CurrentUserId,
  ) {}

  private async fondos(): Promise<{ clave: string; fondos: Map<string, FondoDeFoto> }> {
    const clave = `placard.fondosDeFotos.${await this.currentUserId()}`;
    const leidos = this.leidos.get(clave) ?? AsyncStorage.getItem(clave).then(parseFondos, () => new Map<string, FondoDeFoto>());
    this.leidos.set(clave, leidos);
    return { clave, fondos: await leidos };
  }

  /** El de una foto que ya se miró, sin abrirla: es rápido. null si todavía no se miró. */
  async recordado({ photoRef, imageUri }: FotoDePrenda): Promise<FondoDeFoto | null> {
    const foto = photoRef ?? imageUri;
    return foto === null ? null : ((await this.fondos()).fondos.get(foto) ?? null);
  }

  async detectar(garment: FotoDePrenda): Promise<FondoDeFoto | null> {
    const foto = garment.photoRef ?? garment.imageUri;
    if (foto === null) return null;
    const { clave, fondos } = await this.fondos();
    const conocido = fondos.get(foto);
    if (conocido) return conocido;
    const fondo = await this.detector.detectar(garment);
    if (!fondo) return null;
    fondos.set(foto, fondo);
    const guardados = Object.fromEntries([...fondos].map(([cada, valor]) => [cada, aGuardar(valor)]));
    // Si no se puede escribir, a lo sumo se vuelve a mirar la próxima vez.
    await AsyncStorage.setItem(clave, JSON.stringify(guardados)).catch(() => undefined);
    return fondo;
  }
}
