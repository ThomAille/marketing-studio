import { esc, shortDay } from './format';
import { icon } from './icons';

/**
 * Le vocabulaire commun à tous les écrans : un contenu passe par les mêmes étapes, quel que soit
 * son format (Idée · Brouillon · À valider · Programmé, ou En stock · Publié, ou Échec). « À la main » n'est pas
 * une étape : c'est qui le publie (Iris, ou toi).
 */

export type Step = 'idee' | 'brouillon' | 'valider' | 'stock' | 'programme' | 'publie' | 'echec';

export const STEP_LABEL: Record<Step, string> = {
  idee: 'Idée', brouillon: 'Brouillon', valider: 'À valider', stock: 'En stock', programme: 'Programmé', publie: 'Publié', echec: 'Échec',
};

/** Pastille d'étape : « Programmé · mar. 8 18:00 ». */
export const stepChip = (s: Step, detail = '') => `<span class="stchip st-${s}">${STEP_LABEL[s]}${detail ? ` · ${esc(detail)}` : ''}</span>`;

/** Qui le publie : Iris (violet), ou toi (ambre). */
export const howChip = (auto: boolean, short = true) =>
  auto
    ? `<span class="how auto"><span class="blob"></span> part seule</span>`
    : `<span class="how main">${icon('hand', 12)} ${short ? 'à poster toi-même' : 'à publier toi-même'}</span>`;

type PostLike = { status: string; when?: string | null; error?: string | null; format: string; body?: string; slides?: unknown[] };

/** Étape d'un post (texte, carrousel, image ou story) : vide, c'est un brouillon ; écrit, il attend ton clic ;
 * validé, il a sa date, ou reste en stock. */
export function postStep(d: PostLike, filled?: boolean): Step {
  if (d.status === 'done') return 'publie';
  if (d.status === 'ready') return d.error ? 'echec' : d.when === 'stock' ? 'stock' : 'programme';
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
