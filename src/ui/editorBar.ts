import { esc } from './format';
import { icon, type IconName } from './icons';
import { stepChip, type Step } from './lexicon';
import { netName } from './posts';

/**
 * La barre du haut de l'éditeur, la même pour les cinq formats : ← Contenus · titre · format · réseaux ·
 * étape · versions · annuler/rétablir · ⋯ · « Valider ▾ ». Chaque éditeur garde ses propres actions
 * (ses attributs data-…) ; cette barre ne fait que les ranger au même endroit.
 */

export const FORMAT_CHIP: Record<string, [IconName, string]> = {
  video: ['clapper', 'Vidéo'], carousel: ['carousel', 'Carrousel'], image: ['image', 'Image'], story: ['phone', 'Story'], text: ['file', 'Post texte'],
};

export type Bar = {
  /** Attribut du bouton « ← Contenus ». */
  back: string;
  /** Champ du titre : son attribut (`data-cs-set="title"`), ou rien pour un titre fixe. */
  titleAttr: string | null;
  title: string;
  format: string;
  /** Les entrées du menu du format (formatSwitch.ts) : la puce devient un menu pour changer de format. */
  formatMenu?: string;
  nets: string[];
  step: Step;
  stepDetail?: string;
  /** Sélecteur de versions, boutons annuler/rétablir : déjà en HTML. */
  versions?: string;
  undo?: string;
  /** « Faire une story ▾ » (storyMenu) ; absent pour une story. */
  story?: string;
  /** Les entrées du menu ⋯ (boutons `.ed-item`). */
  more: string;
  /** La partie droite : le menu « Valider ▾ », ou « Repasser en brouillon ». */
  validate: string;
  /** Le menu à garder ouvert (une confirmation dedans). */
  openMenu?: string;
};

export function edBar(b: Bar) {
  const [ic, label] = FORMAT_CHIP[b.format] ?? ['file', b.format];
  const title = b.titleAttr
    ? `<input class="ed-title" ${b.titleAttr} value="${esc(b.title)}" aria-label="Titre" title="Le titre, pour toi : il ne part pas sur le réseau" />`
    : `<h1 class="ed-title static">${b.title}</h1>`;
  return `
    <button class="ghost small" ${b.back} title="Tous les contenus du projet">${icon('left', 15)} Contenus</button>
    ${title}
    ${
      b.formatMenu
        ? menu('format', `<span class="chip fmt-chip ed-fmt" title="Changer de format">${icon(ic, 12)} ${esc(label)} ${icon('chevronDown', 11)}</span>`, b.formatMenu, 'left')
        : `<span class="chip fmt-chip">${icon(ic, 12)} ${esc(label)}</span>`
    }
    ${b.nets.map((n) => `<span class="chip net-chip">${esc(netName(n))}</span>`).join('')}
    ${stepChip(b.step, b.stepDetail)}
    <span class="bar-spacer"></span>
    ${b.versions ?? ''}${b.undo ?? ''}
    ${b.story ?? ''}
    ${menu('more', `<span class="ghost icon-btn" title="Autres actions">${icon('more', 16)}</span>`, b.more, '', b.openMenu === 'more')}
    ${b.validate}`;
}

/** Un menu déroulant (`<details>`) : se ferme au clic dehors ou avec Échap. */
export const menu = (id: string, summary: string, body: string, cls = '', open = false) =>
  `<details class="ed-menu ${cls}" data-ed-menu="${id}" ${open ? 'open' : ''}><summary>${summary}</summary><div class="ed-pop">${body}</div></details>`;

/**
 * « Faire une story ▾ » d'un contenu : Iris la raconte (accroche, narration avec le post en partage, action), ou l'app
 * reprend le contenu tel quel, tout de suite (`asIs` dit ce que ça donne). `share` : il est sur Instagram, la story peut le
 * montrer en partage. `off` : pourquoi ce n'est pas encore possible.
 */
export const storyMenu = (key: string, asIs: string, share: boolean, off = '') =>
  off
    ? `<button class="ghost small ed-story" disabled title="${esc(off)}">${icon('phone', 14)} Faire une story</button>`
    : menu('story', `<span class="ghost small ed-story" title="Une story Instagram à partir de ce contenu, qui ne change pas">${icon('phone', 14)} Faire une story ${icon('chevronDown', 12)}</span>`,
        `<span class="ed-pop-label">À partir de ce contenu</span>
        ${whenOption(`data-story-from="${esc(key)}" data-story-tell="${share ? 'partage' : ''}"`, 'La raconter avec Iris', `une accroche, une petite histoire${share ? ' avec ton post en partage' : ''}, une action : elle l’écrit, tu retouches`)}
        ${whenOption(`data-story-from="${esc(key)}"`, 'Le reprendre tel quel', `${asIs} : tout de suite, sans Iris`)}`, 'right');

export const item = (attrs: string, ic: IconName, label: string, cls = '') => `<button class="ed-item ${cls}" ${attrs}>${icon(ic, 14)} ${esc(label)}</button>`;

/** Le bouton principal « Valider · 15 déc. 10:00 ▾ » (il dit quand ça part) ; son menu : les moments possibles (when.ts). */
export const validateMenu = (body: string, disabled = false, when = '') =>
  disabled
    ? `<button class="primary small" disabled>${icon('check', 14)} Valider</button>`
    : menu('validate', `<span class="primary small ed-validate">${icon('check', 14)} Valider${when ? `<span class="ed-validate-when"> · ${esc(when)}</span>` : ''} ${icon('chevronDown', 13)}</span>`, `<span class="ed-pop-label">Valider et programmer</span>${body}`, 'right');

/** Une option du menu Valider : un clic valide pour ce moment. `on` : celui choisi dans Publication. */
export const whenOption = (attrs: string, label: string, hint: string, on = false) =>
  `<button class="ed-when ${on ? 'on' : ''}" ${attrs}><strong>${esc(label)}</strong><span class="hint">${esc(hint)}</span></button>`;

/** « À une date précise » : un champ et son bouton. */
export const whenAt = (formAttr: string, value: string, button = 'Valider', extra = '', off = false, label = 'À une date précise') =>
  `<form class="ed-when ed-when-at" ${formAttr} novalidate><strong>${esc(label)}</strong>
    <span class="ed-when-row"><input type="datetime-local" name="at" value="${esc(value)}" ${extra} aria-label="Date et heure" /><button class="small ${button === 'Valider' ? 'primary' : ''}" type="submit" ${off ? 'disabled' : ''}>${icon('check', 13)} ${esc(button)}</button></span></form>`;

/** Ferme les menus ouverts au clic ailleurs, à Échap, et quand on choisit une entrée. */
export function initEdMenus() {
  const closeAll = (except?: Element | null) =>
    document.querySelectorAll<HTMLDetailsElement>('details.ed-menu[open]').forEach((d) => d !== except && d.removeAttribute('open'));
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    // L'éditeur vient de se redessiner (une confirmation dans le menu) : il garde ce qu'il a ouvert.
    if (!t.isConnected) return;
    const mine = t.closest('details.ed-menu');
    closeAll(mine);
    if (mine && t.closest('.ed-item, button.ed-when')) mine.removeAttribute('open');
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeAll();
  });
}
