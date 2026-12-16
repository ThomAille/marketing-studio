import type { MediaItem } from './api';

/** Les genres des visuels, et ce que chaque cadrage garde d'une image dans une vidéo verticale. */

export type ZoneDef = MediaItem['zoneDefs'][number];

export const KIND_LABEL: Record<string, string> = {
  capture: 'Capture', photo: 'Photo', illustration: 'Illustration', maquette: 'Maquette', asset: 'Élément graphique', marketing: 'Visuel marketing',
};

export const ZONE_COLORS = ['#f5c542', '#4cc9f0', '#f72585', '#80ed99'];

/** La partie de l'image que montre la vidéo verticale pour ce cadrage (même calcul que ShortVideo). */
export function zoneRect(z: ZoneDef, w: number, h: number) {
  const [vw, vh] = z.fit === 'contain' ? [1000, Math.min(1180, (1000 * h) / w)] : [1080, 1920];
  const scale = Math.max(vw / w, vh / h) * Math.max(1, z.zoom);
  const fw = Math.min(1, vw / scale / w);
  const fh = Math.min(1, vh / scale / h);
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return { x: clamp(z.x - fw / 2, 1 - fw), y: clamp(z.y - fh / 2, 1 - fh), w: fw, h: fh };
}
