import type { ColorSecundario, Garment, GarmentCategory } from '../entities/Garment';
import { colorNamed } from '../services/garmentColors';

/** Las prendas de las pruebas del mazo, que también usan las de Guardados y "Por estilo": 6 remeras, 2 bermudas y 6 zapatillas. */

/** `colors`: el principal y después los secundarios, por su nombre en la lista de colores. */
export function garment(id: string, name: string, category: GarmentCategory, colors: string[], extra: Partial<Garment> = {}): Garment {
  const [main, ...secondary] = colors.map((color) => colorNamed(color)!);
  return {
    id,
    name,
    category,
    colorHex: main.hex,
    colorName: main.name,
    secondaryColors: secondary,
    seasons: ['verano'],
    sporty: false,
    classic: false,
    formalidad: 'casual',
    photoRef: null,
    imageUri: null,
    createdAt: new Date(0),
    ...extra,
  };
}
export const remera = (id: string, name: string, colors: string[]) =>
  garment(id, name, 'arriba', colors, { corte: 'regular', estampado: colors.length > 1 ? 'grafico' : 'liso' });
export const zapatillas = (id: string, name: string, colors: string[]) => garment(id, name, 'calzado', colors, { calzadoTipo: 'baja' });
/** La misma prenda después de completar sus datos: todos sus secundarios son detalles. */
export const conZona = (item: Garment, zona: ColorSecundario['zona']): Garment => ({
  ...item,
  secondaryColors: item.secondaryColors.map((color) => ({ ...color, zona })),
});

export const roja = remera('roja', 'Remera roja', ['Rojo', 'Blanco']);
export const verde = remera('verde', 'Remera verde', ['Verde', 'Rojo', 'Azul']);
export const bermudaDeJean = garment('jean', 'Bermuda de jean clara', 'abajo', ['Celeste'], { corte: 'straight' });
export const bermudaNegra = garment('bermuda-negra', 'Bermuda negra', 'abajo', ['Negro'], { corte: 'straight' });
export const rojas = zapatillas('z-rojas', 'Zapatillas rojas y blancas', ['Rojo', 'Blanco']);
export const negras = zapatillas('z-negras', 'Zapatillas negras', ['Negro']);
export const blancas = zapatillas('z-blancas', 'Zapatillas blancas', ['Blanco']);
/** La IA guarda el verde agua como menta o como turquesa, según la foto. */
export const verdeAgua = (color: 'Menta' | 'Turquesa') => zapatillas('z-verde-agua', 'Zapatillas verde agua', [color, 'Naranja', 'Rojo']);

/** No entran en ningún outfit, tengan el color que tengan. */
export const cincoAccesorios = [
  garment('a-gorra', 'Gorra verde', 'accesorio', ['Verde'], { subtipo: 'gorra' }),
  garment('a-lentes', 'Lentes negros', 'accesorio', ['Negro'], { subtipo: 'lentes' }),
  garment('a-medias', 'Medias rojas', 'accesorio', ['Rojo'], { subtipo: 'medias' }),
  garment('a-bolso', 'Bolso azul', 'accesorio', ['Azul', 'Blanco'], { subtipo: 'bolso' }),
  garment('a-rara', 'Zapatillas de colgar', 'accesorio', ['Blanco']), // sin subtipo y con nombre de calzado
];

/** Los cuatro placares con las 14 prendas. */
export const placares = (['Menta', 'Turquesa'] as const).flatMap((color) => {
  const wardrobe = [
    roja,
    verde,
    remera('blanca', 'Remera blanca', ['Blanco']),
    remera('negra', 'Remera negra', ['Negro', 'Blanco']),
    remera('gris', 'Remera gris', ['Gris']),
    remera('azul', 'Remera azul', ['Azul', 'Blanco']),
    bermudaDeJean,
    bermudaNegra,
    rojas,
    negras,
    blancas,
    verdeAgua(color),
    zapatillas('z-azules', 'Zapatillas azules', ['Azul', 'Blanco']),
    zapatillas('z-beige', 'Zapatillas beige', ['Beige']),
  ];
  return [
    { name: `verde agua ${color}, prendas viejas`, wardrobe },
    { name: `verde agua ${color}, con zonas`, wardrobe: wardrobe.map((item) => conZona(item, 'detalle')) },
  ];
});

/** Siempre los mismos números: un generador con semilla fija. */
export function azar(seed: number): () => number {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}
