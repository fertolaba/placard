/** Las tablas y el bucket en memoria para los tests, con las mismas reglas que la función SQL que reserva. */
import type { ModeloEncontrado } from '../../../domain/entities/ModeloDeCalzado';
import { StoreError } from '../../referentes/store';
import type { CalzadoStore, CierreDeBusqueda, PrendaDeLaCuenta } from '../store';

interface Busqueda {
  id: string;
  userId: string;
  garmentId: string;
  estado: 'en_curso' | CierreDeBusqueda;
}

/** `prendas` y `store` se pueden cambiar después: cada test arma su caso. */
export function calzadoEnMemoria(prendas: Record<string, PrendaDeLaCuenta & { userId: string }>, fotos: string[]) {
  const modelos = new Map<string, ModeloEncontrado>();
  const busquedas: Busqueda[] = [];
  const bucket = new Set(fotos);
  const firmadas: { ruta: string; segundos: number }[] = [];
  const copiasSueltas: { ruta: string; subida: Date }[] = [];
  const dejarSuelta = (ruta: string, subida: Date) => {
    bucket.add(ruta);
    copiasSueltas.push({ ruta, subida });
  };
  const suya = (userId: string, id: string) => (prendas[id]?.userId === userId ? prendas[id] : null);

  const store: CalzadoStore = {
    async getPrenda(userId, id) {
      const prenda = suya(userId, id);
      return prenda && { category: prenda.category, photo_path: prenda.photo_path };
    },
    getModelo: async (userId, id) => (suya(userId, id) && modelos.get(id)) ?? null,
    async reservar(userId, garmentId, limite) {
      const prenda = suya(userId, garmentId);
      if (prenda?.category !== 'calzado' || prenda.photo_path === null) return { estado: 'no_corresponde' };
      if (modelos.has(garmentId)) return { estado: 'lista' };
      if (busquedas.some((una) => una.garmentId === garmentId && una.estado === 'en_curso')) return { estado: 'en_curso' };
      if (busquedas.filter((una) => una.userId === userId && una.estado !== 'sin_gastar').length >= limite) return { estado: 'limite' };
      const id = `reserva-${busquedas.length + 1}`;
      busquedas.push({ id, userId, garmentId, estado: 'en_curso' });
      return { estado: 'ok', id };
    },
    async guardar(_userId, garmentId, { resultado, nombre }) {
      const modelo: ModeloEncontrado = { resultado, nombre, respuesta: null };
      modelos.set(garmentId, modelo);
      return modelo;
    },
    cerrar: async (reserva, cierre) => void (busquedas.find(({ id }) => id === reserva)!.estado = cierre),
    async firmarFoto(ruta, segundos) {
      if (!bucket.has(ruta)) throw new StoreError('firmar', 'No se pudo firmar la foto.');
      firmadas.push({ ruta, segundos });
      return `https://nube.supabase.co/sign/${ruta}?token=token-del-link`;
    },
    borrarFoto: async (ruta) => void bucket.delete(ruta),
    borrarCopiasViejas: async (userId, antesDe) => {
      for (const { ruta, subida } of copiasSueltas) if (ruta.startsWith(`${userId}/`) && subida < antesDe) bucket.delete(ruta);
    },
  };
  return { store, prendas, modelos, busquedas, bucket, firmadas, dejarSuelta };
}
