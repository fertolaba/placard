/** Las tablas en memoria para los tests, con las mismas reglas que las funciones SQL y los updates con condiciones. */
import type { FilaPrendasDeFoto, FilaReferente, FilaVersion } from '../contract';
import {
  conControl,
  SIN_FOTOS,
  sinControl,
  type CierreDeReserva,
  type EstadoDeLooks,
  type FilaDeBusquedas,
  type FotosGuardadas,
  type ReferentesStore,
} from '../store';

interface Pedida {
  id: string;
  userId: string;
  persona: string;
  estado: 'en_curso' | CierreDeReserva;
}

interface FotoPedida extends Pedida {
  foto: string;
}

/** Como en la tabla: el control va mezclado con las fotos, y al leer hay que separarlo. */
type Busquedas = FilaDeBusquedas & Pick<FotosGuardadas, 'extra' | 'fechaExtra' | 'reservadaHasta'>;

export function storeEnMemoria() {
  const catalogo = new Map<string, FilaReferente>();
  const looks = new Map<string, EstadoDeLooks>();
  const busquedas = new Map<string, Busquedas>();
  const generaciones: Pedida[] = [];
  const versiones = new Map<string, FilaVersion>(); // por cuenta y referente: "ana Q300"
  const versionesPedidas: Pedida[] = [];
  const prendas = new Map<string, FilaPrendasDeFoto>(); // por referente y foto: "Q300 0123456789abcd"
  const fotosPedidas: FotoPedida[] = [];
  const looksDe = (id: string) => looks.get(id) ?? { looks: null, proximoIntento: null };
  const fotosDe = (id: string): FotosGuardadas | undefined => {
    const fila = busquedas.get(id);
    return fila && { ...sinControl(fila), extra: fila.extra, fechaExtra: fila.fechaExtra, reservadaHasta: fila.reservadaHasta };
  };
  const crearVacia = (id: string) => {
    const vacia: Busquedas = { candidatas: [], created_at: SIN_FOTOS.fecha.toISOString(), extra: null, fechaExtra: null, reservadaHasta: null };
    if (!busquedas.has(id)) busquedas.set(id, vacia);
  };
  const gastadas = (pedidas: Pedida[], userId: string) => pedidas.filter((una) => una.userId === userId && una.estado !== 'fallida').length;
  const cerrarEn = (pedidas: Pedida[], reserva: string, cierre: CierreDeReserva) => {
    pedidas.find(({ id }) => id === reserva)!.estado = cierre;
  };
  const reservarBusqueda = (id: string, ahora: Date, hasta: Date, cumple: (fila: FotosGuardadas) => boolean) => {
    const fila = fotosDe(id);
    if (!fila || (fila.reservadaHasta && fila.reservadaHasta > ahora) || !cumple(fila)) return false;
    busquedas.get(id)!.reservadaHasta = hasta;
    return true;
  };

  const store: ReferentesStore = {
    comprobar: async () => undefined,
    comprobarLooks: async () => undefined,
    getFicha: async (id) => catalogo.get(id) ?? null,
    async reservar(userId, persona, limite) {
      const suyas = generaciones.filter((una) => una.persona === persona);
      if (catalogo.has(persona)) return { estado: 'existe' };
      if (suyas.some(({ estado }) => estado === 'en_curso')) return { estado: 'en_curso' };
      if (suyas.some(({ estado }) => estado === 'sin_informacion')) return { estado: 'sin_informacion' };
      if (gastadas(generaciones, userId) >= limite) return { estado: 'limite' };
      const id = `reserva-${generaciones.length + 1}`;
      generaciones.push({ id, userId, persona, estado: 'en_curso' });
      return { estado: 'ok', id };
    },
    async guardar(fila, estado) {
      if (!catalogo.has(fila.wikidata_id)) {
        catalogo.set(fila.wikidata_id, fila);
        looks.set(fila.wikidata_id, estado);
      }
      return catalogo.get(fila.wikidata_id)!;
    },
    cerrar: async (reserva, cierre) => cerrarEn(generaciones, reserva, cierre),
    getLooks: async (id) => (catalogo.has(id) ? { ficha: catalogo.get(id)!, ...looksDe(id) } : null),
    async reservarLooks(id, leidos, hasta) {
      const { looks: guardados, proximoIntento } = looksDe(id);
      if (proximoIntento?.getTime() !== leidos.proximoIntento?.getTime() || (guardados && !proximoIntento)) return false;
      looks.set(id, { looks: guardados, proximoIntento: hasta });
      return true;
    },
    async guardarLooks(id, estado, estilo) {
      if (!looksDe(id).proximoIntento) return null;
      looks.set(id, estado);
      catalogo.set(id, { ...catalogo.get(id)!, ...estilo });
      return catalogo.get(id)!;
    },
    async postergarLooks(id, proximoIntento) {
      if (looksDe(id).proximoIntento) looks.set(id, { looks: looksDe(id).looks, proximoIntento });
    },
    async getCandidatas(id) {
      const { candidatas, fecha, control } = fotosDe(id) ?? SIN_FOTOS;
      return { candidatas, fecha, control };
    },
    async anotarIntento(id, { candidatas, control: leido }, nuevo) {
      if (leido.dia === '') crearVacia(id);
      const { dia, intentos } = (fotosDe(id) ?? SIN_FOTOS).control;
      if (!busquedas.has(id) || dia !== leido.dia || intentos !== leido.intentos) return false;
      busquedas.get(id)!.candidatas = conControl(candidatas, nuevo);
      return true;
    },
    async guardarCandidatas(id, { candidatas, fecha, control }) {
      crearVacia(id);
      Object.assign(busquedas.get(id)!, { candidatas: conControl(candidatas, control), created_at: fecha.toISOString() });
    },

    comprobarVersiones: async () => undefined,
    getFotosGuardadas: async (id) => fotosDe(id) ?? SIN_FOTOS,
    async reservarRenovacion(id, desde, ahora, hasta) {
      crearVacia(id);
      return reservarBusqueda(id, ahora, hasta, ({ fecha }) => fecha < desde);
    },
    reservarMasFotos: async (id, ahora, hasta) => reservarBusqueda(id, ahora, hasta, ({ extra }) => extra === null),
    guardarMasFotos: async (id, { candidatas, control }, extra, fechaExtra) =>
      void Object.assign(busquedas.get(id)!, { candidatas: conControl(candidatas, control), extra, fechaExtra }),
    soltarBusqueda: async (id) => void Object.assign(busquedas.get(id)!, { reservadaHasta: null }),
    async reservarVersion(userId, persona, limite) {
      if (gastadas(versionesPedidas, userId) >= limite) return null;
      const id = `version-${versionesPedidas.length + 1}`;
      versionesPedidas.push({ id, userId, persona, estado: 'en_curso' });
      return id;
    },
    cerrarVersion: async (reserva, cierre) => cerrarEn(versionesPedidas, reserva, cierre),
    guardarVersion: async (userId, version) => void versiones.set(`${userId} ${version.wikidata_id}`, version),
    getLooksDeVersion: async (userId, id) => versiones.get(`${userId} ${id}`)?.looks ?? [],

    comprobarPrendas: async () => undefined,
    getPrendas: async (id, foto) => prendas.get(`${id} ${foto}`)?.prendas ?? null,
    async reservarFoto(userId, persona, foto, limite) {
      if (prendas.has(`${persona} ${foto}`)) return { estado: 'lista' };
      const laMiraOtro = fotosPedidas.some((una) => una.persona === persona && una.foto === foto && una.estado === 'en_curso');
      if (laMiraOtro) return { estado: 'en_curso' };
      if (gastadas(fotosPedidas, userId) >= limite) return { estado: 'limite' };
      const id = `foto-${fotosPedidas.length + 1}`;
      fotosPedidas.push({ id, userId, persona, foto, estado: 'en_curso' });
      return { estado: 'ok', id };
    },
    cerrarFoto: async (reserva, cierre) => cerrarEn(fotosPedidas, reserva, cierre),
    async guardarPrendas(fila) {
      const clave = `${fila.wikidata_id} ${fila.foto_id}`;
      if (!prendas.has(clave)) prendas.set(clave, fila);
    },
  };
  return {
    store,
    catalogo,
    looksGuardados: looks,
    /** Las búsquedas de fotos, ya leídas. */
    candidatasGuardadas: { get: fotosDe },
    /** Las filas tal como quedan en la tabla. */
    filasDeBusquedas: busquedas,
    generaciones,
    estados: () => generaciones.map(({ estado }) => estado),
    versiones,
    versionesPedidas,
    prendas,
    fotosPedidas,
  };
}
