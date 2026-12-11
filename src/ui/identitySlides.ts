import type { Project } from './api';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { mediaFor, mediaGrid, sec, type Backdrop, type BackdropSwatch, type Charter } from './identityView';

/**
 * Réglages des visuels dans la page Identité : la taille des titres et des textes (section Polices), et les fonds
 * du projet (photos, fonds déjà composés, couleurs avec un effet), dont un par défaut pour les diapositives.
 * Enregistrés avec la charte (`identity_save_charter`) ; l'aperçu et les vignettes suivent.
 */

export const EFFECTS: [string, string][] = [
  ['degrade', 'Dégradé'], ['halo', 'Halo'], ['grain', 'Grain'], ['papier', 'Papier'], ['formes', 'Formes'], ['points', 'Points'], ['lignes', 'Lignes'],
];
const NAMED: [string, string][] = [['clair', 'Papier'], ['sombre', 'Fond sombre'], ['vive', 'Couleur vive'], ['accent', 'Mise en avant']];
const NEW = '<span class="id-new">Nouveau</span>';

type Hooks = {
  charter: () => Charter | null;
  /** Un changement qui redessine la page, enregistré après `ms`. */
  change: (mutate: (c: Charter) => void, ms?: number) => void;
  /** Un changement pendant qu'on fait glisser : l'aperçu suit, la page ne se redessine pas. */
  live: (mutate: (c: Charter) => void) => void;
  rerender: () => void;
};

const S = {
  /** Le fond ouvert pour le régler. */
  open: null as string | null,
  /** La grille de la médiathèque : pour un nouveau fond, ou pour changer l'image du fond ouvert. */
  picking: null as 'new' | 'image' | null,
  hooks: null as Hooks | null,
};

// ---------------------------------------------------------------- taille des textes

const pct = (v: number) => `${Math.round(v * 100)} %`;

function sizeRow(key: 'titleScale' | 'textScale', label: string, v: number) {
  return `<div class="id-size"><span class="font-role">${label}</span>
    <button class="icon-btn ghost" data-scale-step="${key}|-0.1" aria-label="Plus petit">${icon('minus', 13)}</button>
    <input type="range" min="60" max="160" step="5" value="${Math.round(v * 100)}" data-scale="${key}" aria-label="${label}" />
    <button class="icon-btn ghost" data-scale-step="${key}|0.1" aria-label="Plus grand">${icon('plus', 13)}</button>
    <span class="cs-mono" data-scale-out="${key}">${pct(v)}</span>
    ${Math.abs(v - 1) > 0.001 ? `<button class="ghost small" data-scale-reset="${key}">Normale</button>` : '<span></span>'}</div>`;
}

/** Dans la section Polices : la taille des titres et des textes de tous les visuels. */
export const sizesBlock = (c: Charter) => `<div class="font-block"><p class="font-role">Taille ${NEW} <span class="muted">· de tous les carrousels, posts image et stories ; un bloc se retouche aussi seul dans l’éditeur</span></p>
  ${sizeRow('titleScale', 'Titres', c.titleScale ?? 1)}${sizeRow('textScale', 'Textes', c.textScale ?? 1)}</div>`;

// ---------------------------------------------------------------- fonds

function thumb(id: string, swatches: BackdropSwatch[] | undefined) {
  const s = swatches?.find((x) => x.id === id);
  return `<div class="bk-thumb" data-bk-thumb="${esc(id)}"><div class="bk-scale">${s?.html ?? ''}</div></div>`;
}

/** Les couleurs de la charte en cours, par nom : clair, sombre, vive, accent. */
type Named = Record<string, string>;

function colorPick(named: Named, attr: string, current: string | null | undefined, auto?: string) {
  const hex = current && current.startsWith('#') ? current : '#ffffff';
  return `<div class="id-chips">${auto !== undefined ? `<button class="id-seg ${current ? '' : 'on'}" ${attr}="">${auto}</button>` : ''}${NAMED.map(
    ([n, label]) => `<button class="cs-swatch ${current === n ? 'on' : ''}" style="--c:${esc(named[n] ?? '#888')}" ${attr}="${n}" title="${label}"></button>`,
  ).join('')}<label class="bk-hex ${current?.startsWith('#') ? 'on' : ''}" title="Une autre couleur"><input type="color" value="${esc(hex)}" ${attr}-hex /></label></div>`;
}

function editor(p: Project, b: Backdrop, isDefault: boolean, named: Named) {
  const m = b.image ? p.media.find((x) => x.id === b.image) : null;
  const imageRow = `<div class="end-slot"><span class="end-thumb">${m?.thumb ? `<img src="${fileUrl(m.thumb)}" alt="" />` : b.image ? `<span class="muted small-text">${esc(b.image)}</span>` : '<span class="muted small-text">Aucune</span>'}</span>
    <div class="color-text"><strong>Image</strong><span class="muted">${b.image ? 'Une photo ou un fond déjà composé, en plein cadre' : 'Sans image : la couleur et son effet'}</span></div>
    <span class="row"><button class="small" data-bk-pick>${S.picking === 'image' ? 'Fermer' : b.image ? 'Changer' : 'Choisir'}</button>${b.image ? '<button class="ghost small" data-bk-noimage>Retirer</button>' : ''}</span></div>
    ${S.picking === 'image' ? mediaGrid(mediaFor(p, false), 'data-bk-image', b.image ? [b.image] : []) : ''}`;
  const veil = b.veil ?? null;
  const imageSettings = `<div class="id-field"><span class="font-role">Voile <span class="muted">· garde le texte lisible ; automatique : le plus léger qui suffit</span></span>
    <div class="bk-veil"><span class="muted small-text">Clair</span><input type="range" min="-85" max="85" step="5" value="${Math.round((veil ?? 0) * 100)}" data-bk-veil aria-label="Voile" /><span class="muted small-text">Sombre</span>
    <button class="id-seg ${veil === null ? 'on' : ''}" data-bk-veil-auto>Auto</button></div></div>`;
  const effect = b.effect ?? '';
  const colorSettings = `<div class="id-field"><span class="font-role">Couleur</span>${colorPick(named, 'data-bk-color', b.color)}</div>
    <div class="id-field"><span class="font-role">Effet</span><div class="id-segs">${[['', 'Uni'], ...EFFECTS].map(([id, label]) => `<button class="id-seg ${effect === id ? 'on' : ''}" data-bk-effect="${id}">${label}</button>`).join('')}</div></div>
    ${effect === 'degrade' || effect === 'formes' ? `<div class="id-field"><span class="font-role">Seconde couleur</span>${colorPick(named, 'data-bk-color2', b.color2, 'Auto')}</div>` : ''}`;
  return `<div class="bk-edit">
    <label class="id-field"><span class="font-role">Nom</span><input data-bk-name value="${esc(b.name)}" placeholder="Aquarelle bleue, Photo de classe…" /></label>
    ${imageRow}
    ${b.image ? imageSettings : colorSettings}
    <div class="row"><button class="chip-btn ${isDefault ? 'on' : ''}" data-bk-default>${isDefault ? icon('check', 12) : ''}Fond par défaut des diapositives</button>
      <button class="ghost small danger" data-bk-delete>${icon('trash', 13)} Supprimer ce fond</button></div>
  </div>`;
}

/** La section « Fonds des visuels ». */
export function backdropsCard(p: Project, c: Charter, swatches: BackdropSwatch[] | undefined, named: Named) {
  const list = c.backgrounds ?? [];
  const open = list.find((b) => b.id === S.open) ?? null;
  const tiles = list
    .map((b) => `<button class="bk-tile ${b.id === S.open ? 'on' : ''}" data-bk-open="${esc(b.id)}" title="${esc(b.name)}">${thumb(b.id, swatches)}
      <span class="bk-name">${c.background === b.id ? `${icon('star', 11)} ` : ''}${esc(b.name || b.id)}</span></button>`)
    .join('');
  return sec('palette', `Fonds des visuels ${NEW}`, `
    <p class="muted small-text">Une photo, un fond déjà composé (Canva…) ou une couleur avec un effet, pour les carrousels, posts image et stories. Le fond par défaut ${icon('star', 11)} va sur chaque diapositive qui n’en choisit pas ; les autres se choisissent diapositive par diapositive. Le texte prend la couleur la plus lisible.</p>
    <div class="bk-grid">${tiles}
      <button class="bk-tile add ${S.picking === 'new' ? 'on' : ''}" data-bk-add="image">${icon('image', 16)}<span>Une image</span></button>
      <button class="bk-tile add" data-bk-add="color">${icon('palette', 16)}<span>Une couleur avec un effet</span></button></div>
    ${S.picking === 'new' ? `<p class="muted small-text">Choisis l’image du nouveau fond :</p>${mediaGrid(mediaFor(p, false), 'data-bk-new', [])}` : ''}
    ${open ? editor(p, open, c.background === open.id, named) : ''}`);
}

/** Après un nouvel aperçu : les vignettes des fonds, sans redessiner la page. */
export function paintBackdropThumbs(swatches: BackdropSwatch[] | undefined) {
  for (const s of swatches ?? []) {
    const el = document.querySelector<HTMLElement>(`[data-bk-thumb="${CSS.escape(s.id)}"] .bk-scale`);
    if (el && el.innerHTML !== s.html) el.innerHTML = s.html;
  }
}

// ---------------------------------------------------------------- évènements

/** Un id libre pour un nouveau fond. */
function freeId(list: Backdrop[], base: string) {
  const slug = base.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'fond';
  let id = slug;
  for (let n = 2; list.some((b) => b.id === id); n++) id = `${slug}-${n}`;
  return id;
}

function shortName(p: Project, image: string) {
  const d = p.media.find((m) => m.id === image)?.description.split(/[.,;:]/)[0]?.trim();
  return d ? (d.length > 32 ? `${d.slice(0, 32)}…` : d) : 'Fond image';
}

function add(c: Charter, b: Backdrop) {
  c.backgrounds = [...(c.backgrounds ?? []), b];
  if (!c.background) c.background = b.id;
  S.open = b.id;
}

/** Les clics de la page qui touchent à la taille ou aux fonds ; `true` s'il en était un. */
export function onSlidesClick(p: Project, t: HTMLElement): boolean {
  const h = S.hooks;
  if (!h) return false;
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const step = data('data-scale-step');
  if (step) {
    const [key, by] = step.split('|') as ['titleScale' | 'textScale', string];
    h.change((c) => (c[key] = Math.min(1.6, Math.max(0.6, Math.round(((c[key] ?? 1) + Number(by)) * 100) / 100))), 300);
    return true;
  }
  const reset = data('data-scale-reset') as 'titleScale' | 'textScale' | null;
  if (reset) return h.change((c) => (c[reset] = 1)), true;
  const kind = data('data-bk-add');
  if (kind === 'image') {
    S.picking = S.picking === 'new' ? null : 'new';
    return h.rerender(), true;
  }
  if (kind === 'color') {
    h.change((c) => {
      const n = (c.backgrounds ?? []).length + 1;
      add(c, { id: freeId(c.backgrounds ?? [], `couleur-${n}`), name: `Couleur ${n}`, color: 'clair', effect: 'degrade' });
    });
    S.picking = null;
    return true;
  }
  const fresh = data('data-bk-new');
  if (fresh) {
    S.picking = null;
    h.change((c) => add(c, { id: freeId(c.backgrounds ?? [], shortName(p, fresh)), name: shortName(p, fresh), image: fresh, color: '' }));
    return true;
  }
  const open = data('data-bk-open');
  if (open) {
    S.open = S.open === open ? null : open;
    S.picking = null;
    return h.rerender(), true;
  }
  const id = S.open;
  if (!id) return false;
  const edit = (mutate: (b: Backdrop, c: Charter) => void, ms = 0) =>
    h.change((c) => {
      const b = c.backgrounds?.find((x) => x.id === id);
      if (b) mutate(b, c);
    }, ms);
  if (t.closest('[data-bk-pick]')) {
    S.picking = S.picking === 'image' ? null : 'image';
    return h.rerender(), true;
  }
  const image = data('data-bk-image');
  if (image) {
    S.picking = null;
    return edit((b) => (b.image = image)), true;
  }
  if (t.closest('[data-bk-noimage]')) return edit((b) => ((b.image = null), (b.color ||= 'clair'))), true;
  const color = data('data-bk-color');
  if (color) return edit((b) => (b.color = color)), true;
  const color2 = data('data-bk-color2');
  if (color2 !== null) return edit((b) => (b.color2 = color2 || null)), true;
  const effect = data('data-bk-effect');
  if (effect !== null) return edit((b) => (b.effect = effect || null)), true;
  if (t.closest('[data-bk-veil-auto]')) return edit((b) => (b.veil = null)), true;
  if (t.closest('[data-bk-default]')) return edit((b, c) => (c.background = c.background === b.id ? null : b.id)), true;
  if (t.closest('[data-bk-delete]')) {
    S.open = null;
    h.change((c) => {
      c.backgrounds = (c.backgrounds ?? []).filter((b) => b.id !== id);
      if (c.background === id) c.background = null;
    });
    return true;
  }
  return false;
}

/** Les curseurs et champs : la taille et le voile suivent en direct ; la couleur libre et le nom, quand on les quitte. */
export function onSlidesInput(t: HTMLInputElement, done: boolean): boolean {
  const h = S.hooks;
  if (!h) return false;
  const key = t.dataset.scale as 'titleScale' | 'textScale' | undefined;
  if (key) {
    const v = Number(t.value) / 100;
    const out = document.querySelector(`[data-scale-out="${key}"]`);
    if (out) out.textContent = pct(v);
    if (done) h.change((c) => (c[key] = v), 300);
    else h.live((c) => (c[key] = v));
    return true;
  }
  const id = S.open;
  const live = (mutate: (b: Backdrop) => void) => {
    const f = (c: Charter) => {
      const b = c.backgrounds?.find((x) => x.id === id);
      if (b) mutate(b);
    };
    if (done) h.change(f, 300);
    else h.live(f);
  };
  if (t.dataset.bkVeil !== undefined) return live((b) => (b.veil = Number(t.value) / 100)), true;
  if (t.hasAttribute('data-bk-color-hex')) return done && live((b) => (b.color = t.value)), true;
  if (t.hasAttribute('data-bk-color2-hex')) return done && live((b) => (b.color2 = t.value)), true;
  if (t.dataset.bkName !== undefined) return done && live((b) => (b.name = t.value.trim() || b.name)), true;
  return false;
}

export function initSlides(hooks: Hooks) {
  S.hooks = hooks;
}

/** En changeant de projet : rien d'ouvert. */
export function resetSlides() {
  S.open = null;
  S.picking = null;
}
