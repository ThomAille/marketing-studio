import React from 'react';
import { staticFile } from 'remotion';
import type { Brand } from './types';

/** Ce que partagent les parties de la vidéo : format, chemins, typographie, couleurs. */

export const W = 1080;
export const H = 1920;
export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

// Chemin relatif au dossier public (rendu), ou adresse complète (lecteur de l'Atelier, dans l'app).
export const asset = (path: string) => (/^[a-z][a-z0-9+.-]*:/i.test(path) ? path : staticFile(path));

// Typographie française : pas de retour à la ligne avant ? ! : ; » ni après «.
export const frenchSpacing = (text: string) =>
  text.replace(/ ([?!:;»])/g, ' $1').replace(/« /g, '« ');

// « Le roi est *mort* » : les passages entre astérisques sont mis en couleur.
export const Highlighted: React.FC<{ text: string; color: string }> = ({ text, color }) => (
  <>
    {frenchSpacing(text).split('*').map((part, i) =>
      i % 2 === 1 ? (
        <span key={i} style={{ color }}>
          {part}
        </span>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      ),
    )}
  </>
);

// Une famille par fichier : changer de police dans l'aperçu de l'app ne réutilise pas l'ancienne.
export const family = (prefix: string, url: string) => {
  let h = 0;
  for (const c of url) h = (h * 31 + c.charCodeAt(0)) | 0;
  return `${prefix}-${(h >>> 0).toString(36)}`;
};
export const uiFont = (brand: Brand) => family('GameUI', brand.font);
export const titleFont = (brand: Brand) => family('GameTitle', brand.titleFont);

/** « #2b1745 » → « rgba(43, 23, 69, a) ». */
export const alpha = (hex: string, a: number) => {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? [...h].map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
};
