import type { SupabaseClient } from '@supabase/supabase-js';
import { SupabaseFotosPropiasRepository } from './SupabaseFotosPropiasRepository';

jest.mock('../supabase/readPhotoBytes', () => ({
  readPhotoBytes: async (uri: string) => {
    if (uri.includes('rota')) throw new Error('no se puede leer');
    return new ArrayBuffer(3);
  },
}));

interface Fila {
  id: string;
  user_id: string;
  referente_id: string;
  photo_path: string;
}
interface Falla {
  code?: string;
  message: string;
  status?: number;
}
type Operacion = 'select' | 'insert' | 'delete' | 'upload' | 'sign' | 'remove';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
const SIN_BUCKET: Falla = { message: 'Bucket not found', status: 400 };
const SIN_TABLA: Falla = { code: 'PGRST205', message: "Could not find the table 'public.user_referente_fotos'", status: 404 };
const SIN_RED: Falla = { message: 'Network request failed' };

/**
 * Un Supabase de mentira con una sesión. Con `rls` cumple las políticas de la migración (cada cuenta ve y toca solo lo
 * suyo); sin eso devuelve todo lo que pida la consulta, para comprobar que el repositorio filtra por su cuenta.
 */
function supabaseDePrueba({ rls = true } = {}) {
  const sesion = { userId: ANA as string | null };
  let filas: Fila[] = []; // de la más vieja a la más nueva
  const archivos = new Set<string>();
  const operaciones: { operacion: Operacion; datos: unknown }[] = [];
  const fallas: Partial<Record<Operacion, Falla>> = {};
  const antes: Partial<Record<Operacion, () => void>> = {}; // algo que pasa justo antes, como que cambie la cuenta
  let ultimoId = 0;

  const empezar = (operacion: Operacion, datos: unknown): Falla | null => {
    operaciones.push({ operacion, datos });
    antes[operacion]?.();
    return fallas[operacion] ?? null;
  };
  const esSuya = (dueno: string) => !rls || dueno === sesion.userId;
  const carpeta = (ruta: string) => ruta.split('/')[0];

  const client = {
    from() {
      const filtros: [string, unknown][] = [];
      let operacion: 'select' | 'insert' | 'delete' = 'select';
      let nueva: Omit<Fila, 'id'> | null = null;
      const contestar = () => {
        const falla = empezar(operacion, nueva ?? Object.fromEntries(filtros));
        if (falla) return { data: null, error: { code: falla.code, message: falla.message }, status: falla.status ?? 0 };
        if (nueva) {
          if (!esSuya(nueva.user_id)) return { data: null, error: { code: '42501', message: 'new row violates row-level security policy' }, status: 403 };
          const fila = { ...nueva, id: `00000000-0000-4000-8000-${String(++ultimoId).padStart(12, '0')}` };
          filas.push(fila);
          return { data: fila, error: null, status: 201 };
        }
        const elegidas = filas.filter((fila) => esSuya(fila.user_id) && filtros.every(([columna, valor]) => fila[columna as keyof Fila] === valor));
        if (operacion === 'delete') filas = filas.filter((fila) => !elegidas.includes(fila));
        return { data: elegidas.reverse(), error: null, status: 200 };
      };
      const consulta: Record<string, unknown> = {
        insert: (fila: Omit<Fila, 'id'>) => ((operacion = 'insert'), (nueva = fila), consulta),
        delete: () => ((operacion = 'delete'), consulta),
        eq: (columna: string, valor: unknown) => (filtros.push([columna, valor]), consulta),
        then: (resolve: (valor: unknown) => unknown, reject: (error: unknown) => unknown) => Promise.resolve().then(contestar).then(resolve, reject),
      };
      for (const metodo of ['select', 'order', 'single']) consulta[metodo] = () => consulta;
      return consulta;
    },
    storage: {
      from: (bucket: string) => ({
        async upload(ruta: string, _bytes: ArrayBuffer, opciones: unknown) {
          const falla = empezar('upload', { bucket, ruta, opciones });
          if (falla) return { data: null, error: falla };
          if (!esSuya(carpeta(ruta))) return { data: null, error: { message: 'new row violates row-level security policy', status: 400 } };
          archivos.add(ruta);
          return { data: { path: ruta }, error: null };
        },
        async createSignedUrls(rutas: string[]) {
          const falla = empezar('sign', rutas);
          if (falla) return { data: null, error: falla };
          const firmar = (path: string) =>
            archivos.has(path) && esSuya(carpeta(path)) ? { path, signedUrl: `https://firmada/${path}?token=x`, error: null } : { path, signedUrl: null, error: 'Either the object does not exist' };
          return { data: rutas.map(firmar), error: null };
        },
        async remove(rutas: string[]) {
          const falla = empezar('remove', rutas);
          if (falla) return { data: null, error: falla };
          rutas.filter((ruta) => esSuya(carpeta(ruta))).forEach((ruta) => archivos.delete(ruta));
          return { data: [], error: null };
        },
      }),
    },
  };

  const repository = new SupabaseFotosPropiasRepository(client as unknown as SupabaseClient, async () => {
    if (!sesion.userId) throw new Error('No hay una sesión iniciada.');
    return sesion.userId;
  });
  /** Lo que pasa en la app cuando sale una cuenta y entra otra. */
  const entrar = (userId: string | null) => {
    sesion.userId = userId;
    repository.clear();
  };
  const veces = (operacion: Operacion) => operaciones.filter((una) => una.operacion === operacion).length;
  return { repository, sesion, entrar, archivos, operaciones, fallas, antes, veces, filas: () => filas };
}

let warn: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => warn.mockRestore());

describe('fotos propias', () => {
  it('sube el archivo a la carpeta de la cuenta y después guarda la fila', async () => {
    const { repository, operaciones, filas } = supabaseDePrueba();
    const foto = await repository.agregar('asap-rocky', 'file:///tmp/look.png');
    const [fila] = filas();
    expect(foto).toEqual({ id: fila.id, referenteId: 'asap-rocky', uri: `https://firmada/${fila.photo_path}?token=x` });
    expect(fila).toMatchObject({ user_id: ANA, referente_id: 'asap-rocky' });
    expect(fila.photo_path).toMatch(new RegExp(`^${ANA}/[^/]+\\.png$`));
    expect(operaciones.map(({ operacion }) => operacion)).toEqual(['upload', 'insert', 'sign']);
    expect(operaciones[0].datos).toMatchObject({ bucket: 'referente-fotos', opciones: { contentType: 'image/png', upsert: false } });
  });

  it('se leen por referente, de la más nueva a la más vieja', async () => {
    const { repository } = supabaseDePrueba();
    const primera = await repository.agregar('Q615', 'file:///1.jpg');
    const segunda = await repository.agregar('Q615', 'file:///2.jpg');
    await repository.agregar('drake', 'file:///3.jpg');
    await expect(repository.getDe('Q615')).resolves.toEqual([segunda, primera]);
    await expect(repository.getDe('asap-rocky')).resolves.toEqual([]);
  });

  it('las direcciones ya firmadas no se piden de nuevo, hasta cerrar sesión', async () => {
    const { repository, veces, entrar } = supabaseDePrueba();
    await repository.agregar('Q615', 'file:///1.jpg');
    await repository.getDe('Q615');
    await repository.getDe('Q615');
    expect(veces('sign')).toBe(1);
    entrar(ANA);
    await repository.getDe('Q615');
    expect(veces('sign')).toBe(2);
  });

  it('quitar borra la fila y después el archivo; si ya no existe, no falla', async () => {
    const { repository, archivos, filas, operaciones } = supabaseDePrueba();
    const foto = await repository.agregar('Q615', 'file:///1.jpg');
    operaciones.length = 0;
    await repository.quitar(foto);
    expect(operaciones.map(({ operacion }) => operacion)).toEqual(['delete', 'remove']);
    expect(filas()).toEqual([]);
    expect(archivos.size).toBe(0);
    await expect(repository.quitar(foto)).resolves.toBeUndefined();
    await expect(repository.quitar({ ...foto, id: 'nueva-1' })).resolves.toBeUndefined();
  });

  it('si no se borra la fila es un error y la foto queda entera; si falla solo el archivo, no', async () => {
    const { repository, archivos, fallas } = supabaseDePrueba();
    const foto = await repository.agregar('Q615', 'file:///1.jpg');
    fallas.delete = SIN_RED;
    await expect(repository.quitar(foto)).rejects.toMatchObject({ motivo: 'sin-conexion' });
    expect(archivos.size).toBe(1);
    delete fallas.delete;
    fallas.remove = SIN_RED;
    await expect(repository.quitar(foto)).resolves.toBeUndefined();
    await expect(repository.getDe('Q615')).resolves.toEqual([]);
  });
});

describe('cada cuenta ve solo las suyas', () => {
  it.each([true, false])('las fotos de una cuenta no aparecen en otra (con las políticas de la base: %s)', async (rls) => {
    const { repository, entrar, operaciones, filas, archivos } = supabaseDePrueba({ rls });
    const deAna = await repository.agregar('Q615', 'file:///1.jpg');
    entrar(BETO);
    await expect(repository.getDe('Q615')).resolves.toEqual([]);
    const deBeto = await repository.agregar('Q615', 'file:///2.jpg');
    await expect(repository.getDe('Q615')).resolves.toEqual([deBeto]);
    await repository.quitar(deAna); // no toca la de la otra cuenta
    expect(filas()).toHaveLength(2);
    expect(archivos.size).toBe(2);
    entrar(ANA);
    await expect(repository.getDe('Q615')).resolves.toEqual([deAna]);
    for (const { operacion, datos } of operaciones) if (operacion === 'select' || operacion === 'delete') expect(datos).toHaveProperty('user_id');
  });

  it('si la cuenta cambia mientras se lee, no se muestra nada de la anterior', async () => {
    const { repository, entrar, antes } = supabaseDePrueba({ rls: false });
    await repository.agregar('Q615', 'file:///1.jpg');
    antes.select = () => entrar(BETO);
    await expect(repository.getDe('Q615')).resolves.toEqual([]);
  });

  it('si la cuenta cambia mientras se sube, la foto no queda en ninguna', async () => {
    const { repository, entrar, antes, filas, veces } = supabaseDePrueba({ rls: false });
    antes.upload = () => entrar(BETO);
    await expect(repository.agregar('Q615', 'file:///1.jpg')).rejects.toMatchObject({ name: 'ReferentesError', motivo: 'error' });
    expect(veces('insert')).toBe(0);
    expect(filas()).toEqual([]);
    await expect(repository.getDe('Q615')).resolves.toEqual([]);
  });

  it('sin sesión no se pide nada', async () => {
    const { repository, entrar, operaciones } = supabaseDePrueba();
    entrar(null);
    await expect(repository.getDe('Q615')).rejects.toMatchObject({ motivo: 'error' });
    await expect(repository.agregar('Q615', 'file:///1.jpg')).rejects.toMatchObject({ motivo: 'error' });
    expect(operaciones).toEqual([]);
  });
});

describe('cuando algo falla', () => {
  it.each(['PGRST205', '42P01', '42501'])('sin la tabla (%s) no están disponibles, y avisa una sola vez', async (code) => {
    const { repository, fallas } = supabaseDePrueba();
    fallas.select = { ...SIN_TABLA, code };
    await expect(repository.getDe('Q615')).resolves.toBeNull();
    await expect(repository.getDe('Q615')).resolves.toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('20261228010000_referentes_looks.sql');
  });

  it('sin el bucket tampoco', async () => {
    const { repository, fallas } = supabaseDePrueba();
    fallas.upload = SIN_BUCKET;
    await expect(repository.agregar('Q615', 'file:///1.jpg')).rejects.toMatchObject({ motivo: 'no-disponible' });
    delete fallas.upload;
    await repository.agregar('Q615', 'file:///1.jpg');
    repository.clear();
    fallas.sign = SIN_BUCKET;
    await expect(repository.getDe('Q615')).resolves.toBeNull();
  });

  it('sin internet, falla con "sin conexión" y no como si no hubiera fotos', async () => {
    const { repository, fallas } = supabaseDePrueba();
    await repository.agregar('Q615', 'file:///1.jpg');
    repository.clear();
    fallas.sign = SIN_RED;
    await expect(repository.getDe('Q615')).rejects.toMatchObject({ motivo: 'sin-conexion' });
    fallas.select = SIN_RED;
    await expect(repository.getDe('Q615')).rejects.toMatchObject({ motivo: 'sin-conexion' });
  });

  it('si la fila no se guarda, se borra el archivo', async () => {
    const { repository, fallas, archivos, filas } = supabaseDePrueba();
    fallas.insert = { code: '23514', message: 'violates check constraint', status: 400 };
    await expect(repository.agregar('Q615', 'file:///1.jpg')).rejects.toMatchObject({ motivo: 'error' });
    expect(archivos.size).toBe(0);
    expect(filas()).toEqual([]);
  });

  it('si la respuesta de la fila se pierde pero se había guardado, tampoco queda la fila', async () => {
    const { repository, fallas, antes, filas, archivos } = supabaseDePrueba();
    const ruta = { valor: '' };
    antes.insert = () => {
      ruta.valor = [...archivos][0];
      filas().push({ id: 'x', user_id: ANA, referente_id: 'Q615', photo_path: ruta.valor });
    };
    fallas.insert = SIN_RED;
    await expect(repository.agregar('Q615', 'file:///1.jpg')).rejects.toMatchObject({ motivo: 'sin-conexion' });
    expect(ruta.valor).not.toBe('');
    expect(filas()).toEqual([]);
    expect(archivos.size).toBe(0);
  });

  it('si no se puede leer la foto elegida no se sube nada; si no se puede firmar, se muestra la del teléfono', async () => {
    const { repository, fallas, operaciones } = supabaseDePrueba();
    await expect(repository.agregar('Q615', 'file:///rota.jpg')).rejects.toMatchObject({ motivo: 'error' });
    expect(operaciones).toEqual([]);
    fallas.sign = SIN_RED;
    await expect(repository.agregar('Q615', 'file:///1.jpg')).resolves.toMatchObject({ uri: 'file:///1.jpg' });
  });

  it('una fila cuyo archivo ya no está no se muestra, y las demás sí', async () => {
    const { repository, archivos, filas } = supabaseDePrueba();
    await repository.agregar('Q615', 'file:///1.jpg');
    const queda = await repository.agregar('Q615', 'file:///2.jpg');
    archivos.delete(filas()[0].photo_path);
    repository.clear();
    await expect(repository.getDe('Q615')).resolves.toEqual([queda]);
  });
});
