import { ESTAMPADOS, GARMENT_CUTS, MATERIALES, MAX_SECONDARY_COLORS } from '../../domain/entities/Garment';
import {
  MAX_LARGO_NOMBRE_DE_PRENDA,
  MAX_PRENDAS_DE_FOTO,
  MIN_PRENDAS_DE_FOTO,
  SUBTIPOS_DE_TIPO,
  TIPOS_DE_PRENDA,
  type PrendaDeFoto,
} from '../../domain/entities/PrendaDeFoto';
import { REFERENTE_IMAGES } from './referenteImages';
import { PRENDAS_DE_FOTOS } from './prendasDeFotos';

const cortesDe = ({ lugar, tipo }: PrendaDeFoto): readonly string[] => {
  if (lugar === 'abajo') return tipo === 'pollera' ? GARMENT_CUTS.pollera : GARMENT_CUTS.abajo;
  return lugar === 'calzado' ? [] : GARMENT_CUTS.arriba;
};

const FOTOS = Object.entries(PRENDAS_DE_FOTOS).flatMap(([id, fotos]) =>
  fotos.map((prendas, indice) => [`${id}, foto ${indice + 1}`, prendas] as const),
);

describe('las prendas de las fotos que vienen con la app', () => {
  it('hay una lista por cada foto de cada referente', () => {
    const cuantas = (fotos: Record<string, readonly unknown[]>) => Object.fromEntries(Object.entries(fotos).map(([id, lista]) => [id, lista.length]));
    const looks = Object.fromEntries(Object.entries(REFERENTE_IMAGES).map(([id, imagenes]) => [id, imagenes.looks]));
    expect(cuantas(PRENDAS_DE_FOTOS)).toEqual(cuantas(looks));
    expect(FOTOS).toHaveLength(27);
  });

  it.each(FOTOS)('%s: usa solo los valores que conoce la app', (_, prendas) => {
    expect(prendas.length).toBeGreaterThanOrEqual(MIN_PRENDAS_DE_FOTO);
    expect(prendas.length).toBeLessThanOrEqual(MAX_PRENDAS_DE_FOTO);
    for (const prenda of prendas) {
      expect(TIPOS_DE_PRENDA[prenda.lugar] as readonly string[]).toContain(prenda.tipo);
      expect(prenda.nombre.length).toBeLessThanOrEqual(MAX_LARGO_NOMBRE_DE_PRENDA);
      expect(prenda.secundarios.length).toBeLessThanOrEqual(MAX_SECONDARY_COLORS);
      if (prenda.corte !== undefined) expect(cortesDe(prenda)).toContain(prenda.corte);
      if (prenda.estampado !== undefined) expect(ESTAMPADOS).toContain(prenda.estampado);
      expect(SUBTIPOS_DE_TIPO[prenda.tipo]).toContain(prenda.subtipo); // en estas fotos se distingue siempre
      if (prenda.material !== undefined) expect(MATERIALES).toContain(prenda.material);
      if (prenda.lugar !== 'calzado') expect(prenda.calzadoTipo).toBeUndefined();
    }
  });

  it('la campera de A$AP Rocky con la capucha roja es de cuero', () => {
    const [campera, buzo] = PRENDAS_DE_FOTOS['asap-rocky'][0];
    expect(campera).toMatchObject({ subtipo: 'campera_de_cuero', material: 'cuero', color: { name: 'Negro' } });
    expect(buzo).toMatchObject({ subtipo: 'buzo_con_capucha', color: { name: 'Rojo' } });
  });
});
