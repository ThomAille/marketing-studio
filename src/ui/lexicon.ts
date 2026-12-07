import { esc, shortDay } from './format';
import { icon } from './icons';

/**
 * Le vocabulaire commun à tous les écrans : un contenu passe par les mêmes étapes, quel que soit
 * son format (Idée · Brouillon · À valider · Programmé · Publié, ou Échec). « À la main » n'est pas
 * une étape : c'est la façon dont il part (⚡ tout seul, 📱 depuis ton téléphone).
 */

export type Step = 'idee' | 'brouillon' | 'valider' | 'programme' | 'publie' | 'echec';

export const STEP_LABEL: Record<Step, string> = {
  idee: 'Idée', brouillon: 'Brouillon', valider: 'À valider', programme: 'Programmé', publie: 'Publié', echec: 'Échec',
};

/** Pastille d'étape : « Programmé · mar. 8 18:00 ». */
export const stepChip = (s: Step, detail = '') => `<span class="stchip st-${s}">${STEP_LABEL[s]}${detail ? ` · ${esc(detail)}` : ''}</span>`;

/** Comment il part : tout seul, ou depuis ton téléphone. */
export const howChip = (auto: boolean, short = true) =>
  auto
    ? `<span class="how auto">${icon('zap', 12)} part tout seul</span>`
    : `<span class="how main">${icon('phone', 12)} ${short ? 'à la main' : 'à publier depuis ton téléphone'}</span>`;

type PostLike = { status: string; error?: string | null; format: string; body?: string; slides?: unknown[] };

/** Étape d'un post (texte, carrousel, image ou story) : vide, c'est un brouillon ; écrit, il attend ton clic. */
export function postStep(d: PostLike, filled?: boolean): Step {
  if (d.status === 'done') return 'publie';
  if (d.status === 'ready') return d.error ? 'echec' : 'programme';
  const has = filled ?? (d.format === 'text' ? !!(d.body ?? '').trim() : !!d.slides?.length);
  return has ? 'valider' : 'brouillon';
}

/** « mar. 8 déc. 18:00 », ou rien. */
export const whenOf = (d: { localDate: string | null; localTime: string | null }) => (d.localDate ? `${shortDay(d.localDate)} ${d.localTime ?? ''}`.trim() : '');

const NEW: Record<string, string> = { carousel: 'Nouveau carrousel', image: 'Nouvelle image', story: 'Nouvelle story', text: 'Nouveau post', video: 'Nouvelle vidéo' };

/** Les titres que l'app donnait par défaut commençaient par le format : « Carrousel · … » ; « Story · nouvelle » → « Nouvelle story ». */
export function cleanTitle(t: string, format = '') {
  const rest = t.replace(/^(Carrousel|Story|Post image|Post texte|Post|Image|Vidéo)\s*·\s*/i, '').trim();
  return /^nouve(au|lle)$/i.test(rest) ? (NEW[format] ?? rest) : rest || t;
}
