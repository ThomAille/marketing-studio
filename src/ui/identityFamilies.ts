import { api, type Project } from './api';
import { icon } from './icons';
import { makesPosts, makesVideos } from './kinds';
import type { Charter, Look, VideoLook } from './identityView';

/**
 * Identité par famille de formats : les carrousels, posts image et stories d'un côté, les vidéos de l'autre (elles
 * reprennent l'identité des diapositives, ou ont la leur), et ce qui est commun à tout le projet (logo, signature,
 * style des visuels, ton). Chaque famille a son onglet, sa galerie de modèles et ses mises en page ou styles. Une
 * famille que le projet ne publie pas encore garde son onglet : on y ajoute ses formats au projet en un clic.
 */

export type Family = 'slides' | 'video' | 'commun';

export const familiesOf = (_p: Project): Family[] => ['slides', 'video', 'commun'];

/** Les formats de projet d'une famille (config::FORMATS) ; le post texte n'a pas de famille ici. */
const FORMATS_OF: Record<Exclude<Family, 'commun'>, string[]> = { slides: ['carousel', 'photo', 'story'], video: ['video'] };

/** Le nom d'un format de projet sur son bouton d'ajout, et le message une fois ajouté. */
export const ADD_LABEL: Record<string, [string, string]> = {
  carousel: ['Carrousel', 'Les carrousels rejoignent'], photo: ['Post image', 'Les posts image rejoignent'],
  story: ['Story', 'Les stories rejoignent'], video: ['Vidéo 9:16', 'Les vidéos rejoignent'],
};

/** Le projet publie-t-il cette famille ? */
export function publishes(p: Project, f: Family) {
  if (f === 'commun') return true;
  if (f === 'video') return makesVideos(p.formats);
  // Un projet de posts texte garde l'identité de ses visuels (l'image d'un post texte la suit).
  return makesPosts(p.formats) || !makesVideos(p.formats);
}

/** L'onglet d'une famille que le projet ne publie pas encore : en ajouter les formats, sans passer par les réglages. */
export function addFormatsCard(p: Project, f: Exclude<Family, 'commun'>, busy: boolean) {
  const instagram = !p.platforms.length || p.platforms.includes('instagram');
  const chips = FORMATS_OF[f]
    .map((x) => `<button class="chip-btn" data-id-add-format="${x}" ${busy ? 'disabled' : ''}>${icon('plus', 12)} ${ADD_LABEL[x][0]}</button>`)
    .join('');
  const what = f === 'video' ? 'de vidéos' : 'encore de carrousels, de posts image ni de stories';
  const after = f === 'video'
    ? 'L’app montera ses vidéos (montage, musique, voix) et leur identité se réglera ici.'
    : `Leur identité, leurs modèles et leurs mises en page se régleront ici.${instagram ? '' : ' Une story part sur Instagram : ajoute aussi Instagram au projet, dans Réglages du projet.'}`;
  return `<section class="card identity-card id-addfmt">
    <h3>${icon(f === 'video' ? 'clapper' : 'carousel', 15)} Ce projet ne publie pas ${what}</h3>
    <p class="muted small-text">Ajoute ceux que tu veux faire : ils rejoignent les formats du projet. ${after}</p>
    <div class="id-chips">${chips}</div>
    <p class="muted small-text">Les formats se changent aussi dans <button class="link-btn" data-page="settings">Réglages du projet</button>.</p>
  </section>`;
}

/** Ajoute un format au projet (son formulaire relu, puis enregistré tel quel avec ce format en plus). */
export async function addFormat(project: string, format: string) {
  const form = await api.projectForm(project);
  if (!form.formats.includes(format)) form.formats = [...form.formats, format];
  await api.projectSave(form);
}

const key = (project: string) => `identity-family:${project}`;

/** L'onglet affiché (gardé pour la session : on y revient en fermant un modèle). */
export function familyOf(p: Project): Family {
  const list = familiesOf(p);
  const saved = sessionStorage.getItem(key(p.id)) as Family | null;
  return saved && list.includes(saved) ? saved : (list.find((f) => publishes(p, f)) ?? 'commun');
}

export const setFamily = (project: string, f: Family) => sessionStorage.setItem(key(project), f);

const NAME: Record<Family, string> = { slides: 'Carrousels, images, stories', video: 'Vidéos', commun: 'Commun' };
const ICON = { slides: 'carousel', video: 'clapper', commun: 'folder' } as const;
const SAY: Record<Family, string> = {
  slides: 'Couleurs, polices, tailles et fonds de tous les carrousels, posts image et stories. Leurs modèles les suivent : change une couleur, ils changent avec.',
  video: 'L’identité des vidéos (celle des carrousels, ou la leur), l’écran de fin, la couverture, la voix et la musique ; puis leurs modèles, qui la suivent.',
  commun: 'Ce qui ne dépend pas du format : le logo et la signature, le style des visuels et le ton des textes. Iris s’en sert pour tout ce qu’elle écrit et dessine.',
};

export function famTabs(p: Project, fam: Family) {
  return `<div class="id-fams"><div class="pseg" role="tablist" aria-label="Identité de quels formats">${familiesOf(p)
    .map((f) => `<button role="tab" aria-selected="${f === fam}" class="${f === fam ? 'on' : ''} ${publishes(p, f) ? '' : 'off'}" data-id-fam="${f}" ${publishes(p, f) ? '' : 'title="Pas encore publié par ce projet : un clic pour l’ajouter"'}>${icon(publishes(p, f) ? ICON[f] : 'plus', 13)} ${NAME[f]}</button>`)
    .join('')}</div>
    <span class="id-fam-say">${SAY[fam]}</span></div>`;
}

/** « Les vidéos ont la même identité / leur propre identité ». */
export function videoLink(look: Look) {
  const own = !!look.video;
  return `<div class="id-vlink"><span>${icon('layers', 13)} Les vidéos ont</span>
    <div class="pseg"><button class="${own ? '' : 'on'}" data-vlink="same">La même identité</button><button class="${own ? 'on' : ''}" data-vlink="own">Leur propre identité</button></div>
    <span class="grow">${own
      ? 'Leurs couleurs, polices et tailles se règlent ici, à part des carrousels, images et stories.'
      : 'Couleurs, polices et tailles reprises des carrousels, images et stories. Choisis « Leur propre identité » pour les changer ici.'}</span></div>`;
}

/** L'identité des vidéos au moment où elles prennent la leur : celle des diapositives, recopiée. */
export const copyForVideo = (l: Look, c: Charter): VideoLook => ({
  gold: l.gold, accent: l.accent, ink: l.ink, parchment: l.parchment, shade: l.shade, font: l.font, titleFont: l.titleFont,
  titleScale: c.titleScale ?? 1, textScale: c.textScale ?? 1,
});

const pct = (v: number) => `${Math.round(v * 100)} %`;
type ScaleKey = 'titleScale' | 'textScale';

function sizeRow(k: ScaleKey, label: string, v: number) {
  return `<div class="id-size"><span class="font-role">${label}</span>
    <button class="icon-btn ghost" data-vscale-step="${k}|-0.1" aria-label="Plus petit">${icon('minus', 13)}</button>
    <input type="range" min="60" max="160" step="5" value="${Math.round(v * 100)}" data-vscale="${k}" aria-label="${label}" />
    <button class="icon-btn ghost" data-vscale-step="${k}|0.1" aria-label="Plus grand">${icon('plus', 13)}</button>
    <span class="cs-mono" data-vscale-out="${k}">${pct(v)}</span>
    ${Math.abs(v - 1) > 0.001 ? `<button class="ghost small" data-vscale-reset="${k}">Normale</button>` : '<span></span>'}</div>`;
}

/** Dans la section Polices des vidéos : la taille de leurs titres et de leurs textes. */
export const videoSizes = (v: VideoLook) => `<div class="font-block"><p class="font-role">Taille <span class="muted">· des textes posés par les styles des vidéos</span></p>
  ${sizeRow('titleScale', 'Titres', v.titleScale ?? 1)}${sizeRow('textScale', 'Textes', v.textScale ?? 1)}</div>`;

type Hooks = {
  /** Le projet a un format de plus : la page se recharge. */
  formatsChanged: (format: string) => Promise<void>;
  look: () => Look | null;
  charter: () => Charter | null;
  /** Change les réglages affichés, redessine la page et enregistre. */
  change: (mutate: (l: Look) => void) => void;
  /** Change d'onglet. */
  show: (f: Family) => void;
};

/** Les clics des onglets et de l'identité des vidéos ; vrai s'il a été traité. */
export function onFamiliesClick(t: HTMLElement, h: Hooks): boolean {
  const fam = t.closest<HTMLElement>('[data-id-fam]')?.dataset.idFam as Family | undefined;
  if (fam) return h.show(fam), true;
  const format = t.closest<HTMLElement>('[data-id-add-format]')?.dataset.idAddFormat;
  if (format) return void h.formatsChanged(format), true;
  const link = t.closest<HTMLElement>('[data-vlink]')?.dataset.vlink;
  if (link) {
    const look = h.look();
    const c = h.charter();
    if (!look || !c || (link === 'own') === !!look.video) return true;
    h.change((l) => (l.video = link === 'own' ? copyForVideo(l, c) : null));
    return true;
  }
  const step = t.closest<HTMLElement>('[data-vscale-step]')?.dataset.vscaleStep;
  const reset = t.closest<HTMLElement>('[data-vscale-reset]')?.dataset.vscaleReset as ScaleKey | undefined;
  if (step || reset) {
    const [k, by] = step ? (step.split('|') as [ScaleKey, string]) : [reset!, ''];
    h.change((l) => {
      if (!l.video) return;
      const v = reset ? 1 : (l.video[k] ?? 1) + Number(by);
      l.video[k] = Math.round(Math.min(1.6, Math.max(0.6, v)) * 100) / 100;
    });
    return true;
  }
  return false;
}

/** Le curseur de taille des vidéos : le chiffre suit pendant le geste, l'enregistrement part à la fin. */
export function onFamiliesInput(t: HTMLInputElement, done: boolean, h: Hooks): boolean {
  const k = t.dataset.vscale as ScaleKey | undefined;
  if (!k) return false;
  const v = Number(t.value) / 100;
  const out = document.querySelector(`[data-vscale-out="${k}"]`);
  if (out) out.textContent = pct(v);
  if (done) h.change((l) => l.video && (l.video[k] = v));
  return true;
}
