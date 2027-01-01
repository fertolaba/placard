import { readdirSync, readFileSync, statSync } from 'fs';
import { basename, join } from 'path';

const ROOT = join(__dirname, '..', '..');
const SCANNED = [join(ROOT, 'src', 'presentation'), join(ROOT, 'src', 'app')];

/** Imágenes que no son prendas del placard: avatares y fotos de referentes, con su propio encuadre. */
const NOT_GARMENTS = [
  'Avatar.tsx',
  'MascotAvatar.tsx',
  'ReferenteAvatar.tsx',
  'DestacadoCard.tsx',
  'LookCard.tsx',
  'FotoEntera.tsx',
  'FotoElegible.tsx',
  'VisorDeLook.tsx',
  'FotoDelLook.tsx',
  'FondoDeFoto.tsx',
];

function componentFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return componentFiles(path);
    return /\.tsx$/.test(name) ? [path] : [];
  });
}

const count = (source: string, pattern: RegExp) => source.match(pattern)?.length ?? 0;

describe('fotos de prendas', () => {
  it('se ven siempre enteras: cada <Image> de una prenda lleva contentFit="contain" (sin él, expo-image usa "cover")', () => {
    const files = SCANNED.flatMap(componentFiles)
      .filter((file) => !NOT_GARMENTS.includes(basename(file)))
      .map((file) => ({ name: basename(file), source: readFileSync(file, 'utf8') }))
      .filter(({ source }) => /<Image\b/.test(source));

    expect(files.map(({ name }) => name).sort()).toEqual([
      'FotoFundida.tsx',
      'GarmentPhotoCard.tsx',
      'GarmentSwatch.tsx',
      'OutfitDeck.tsx',
      'SavedOutfitCollage.tsx',
      'StyleGarmentsRow.tsx',
      'TuRopaArmada.tsx',
    ]);
    for (const { name, source } of files) {
      expect([name, count(source, /contentFit="contain"/g)]).toEqual([name, count(source, /<Image\b/g)]);
    }
  });
});
