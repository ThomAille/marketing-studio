// Entrée du rendu d'un montage propre à un projet : scripts/render-video.mjs fait pointer
// '@studio/montage' sur son fichier (config/games/<projet>/montages/<nom>.tsx).
import { registerRoot } from 'remotion';
import Montage from '@studio/montage';
import { makeRoot } from './Root';

registerRoot(makeRoot(Montage));
