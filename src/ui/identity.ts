import { open as chooseFile } from '@tauri-apps/plugin-dialog';
import { paint, painted } from './atelierState';
import { ensureCss } from './carouselCanvas';
import { initBlueprints, loadBlueprints, renderBlueprints, repaintBlueprints } from './identityBlueprints';
import { boardHead, boardTiles, initBoard, paintBoardTabs } from './identityBoard';
import { styleCard, toneCard } from './identityCharter';
import {
  ADD_LABEL, addFormat, addFormatsCard, famTabs, familyOf, onFamiliesClick, onFamiliesInput, publishes, setFamily, videoLink, videoSizes, type Family,
} from './identityFamilies';
import { destroyPlayer, initStage, onStageClick, previewProps, renderMoments, renderStage, resetStage } from './identityStage';
import { initVideoStyles, loadVideoStyles } from './identityVideoStyles';
import { makesVideos } from './kinds';
import { backdropsCard, initSlides, onSlidesClick, onSlidesInput, paintBackdropThumbs, resetSlides, sizesBlock } from './identitySlides';
import {
  api, cardsTiles, colorOf, colorsAndFonts, family, logoCard, ROLES, skeleton, videoColumn,
  type Charter, type ColorKey, type Colors, type EndSlot, type FontRole, type Identity, type Look, type Picker, type Samples,
} from './identityView';
import { app, currentProject, loadCore, rerender, toast } from './state';

/**
 * Page Identité d'un projet : la charte de tout ce qu'il publie, par famille de formats (identityFamilies.ts),
 * avec la galerie de ses modèles. Chaque réglage s'enregistre tout seul (couleurs, polices et écran de fin dans
 * `identity_save`, le reste dans `identity_save_charter`) ; l'aperçu des formats et la vidéo d'exemple suivent,
 * les couleurs avant même l'enregistrement.
 */

const I = {
  project: null as string | null,
  data: null as Identity | null,
  /** Les réglages affichés : ceux enregistrés, plus les changements pas encore envoyés. */
  look: null as Look | null,
  charter: null as Charter | null,
  samples: null as Samples | null,
  mounted: null as string | null,
  allFonts: new Set<FontRole>(),
  picker: null as Picker | null,
  /** Les couleurs d'avant « Tirer les couleurs d'une image », et le nom de l'image. */
  undo: null as { label: string; look: Colors } | null,
  timer: 0,
  charterTimer: 0,
  samplesTimer: 0,
  samplesSeq: 0,
  /** Un changement attend d'être enregistré (la réponse d'un enregistrement précédent ne doit pas l'effacer). */
  pending: false,
  charterPending: false,
  /** Un format est en train d'être ajouté au projet. */
  adding: false,
  /** Relit les projets et leurs contenus (donné par initIdentity). */
  reload: async () => {},
};

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

const famNow = (): Family => {
  const p = currentProject();
  return p ? familyOf(p) : 'slides';
};
/** Ce que règlent Couleurs et Polices : dans l'onglet Vidéos, l'identité des vidéos quand elles ont la leur. */
const target = (): Colors | null => (I.look?.video && famNow() === 'video' ? I.look.video : I.look);
const COLOR_KEYS = ['gold', 'accent', 'ink', 'parchment', 'shade'] as const;
const colorsOf = (c: Colors) => Object.fromEntries(COLOR_KEYS.map((k) => [k, c[k]])) as Pick<Colors, (typeof COLOR_KEYS)[number]>;

// ---------------------------------------------------------------- chargement, enregistrement, aperçu

async function load(project: string) {
  try {
    const d = await api.load(project);
    if (I.project !== project) return;
    Object.assign(I, { data: d, look: structuredClone(d.look), charter: structuredClone(d.charter), pending: false, charterPending: false });
  } catch (e) {
    toast(String(e), 'error');
  }
  renderIdentity();
  void refreshSamples();
}

/** L'aperçu des diapositives, posts et stories avec les réglages affichés ; une réponse dépassée est ignorée. */
async function refreshSamples() {
  const project = I.project;
  if (!project || !I.look || !I.charter) return;
  const seq = ++I.samplesSeq;
  try {
    const s = await api.samples(project, structuredClone(I.look), structuredClone(I.charter));
    if (seq !== I.samplesSeq || I.project !== project) return;
    I.samples = s;
    ensureCss(s.css);
    renderBoard();
    paintBackdropThumbs(s.backdrops);
    repaintBlueprints();
  } catch (e) {
    if (seq === I.samplesSeq) toast(String(e), 'error');
  }
}

/** Pendant qu'on fait glisser une couleur : l'aperçu suit, au plus toutes les 120 ms. */
function refreshSoon() {
  if (I.samplesTimer) return;
  I.samplesTimer = window.setTimeout(() => {
    I.samplesTimer = 0;
    void refreshSamples();
  }, 120);
}

async function save() {
  const project = I.project;
  const look = I.look;
  if (!project || !look) return;
  window.clearTimeout(I.timer);
  I.pending = false;
  const logoBefore = I.data?.look.icon ?? null;
  try {
    const r = await api.save(project, structuredClone(look));
    // Un nouveau logo : le rail et les en-têtes le montrent tout de suite.
    if ((r.look.icon ?? null) !== logoBefore) void loadCore().then(rerender).catch(() => {});
    if (I.project !== project || !I.data) return;
    I.data = { ...I.data, look: r.look, preview: r.preview, previewError: r.previewError };
    if (!I.pending) I.look = structuredClone(r.look);
  } catch (e) {
    toast(String(e), 'error');
    if (!I.pending) await load(project);
    return;
  }
  renderIdentity();
  void refreshSamples();
  void loadBlueprints(true);
}

const later = (ms = 400) => {
  I.pending = true;
  window.clearTimeout(I.timer);
  I.timer = window.setTimeout(() => void save(), ms);
};

function change(mutate: (look: Look) => void) {
  if (!I.look) return;
  mutate(I.look);
  renderIdentity();
  void save();
}

async function saveCharter() {
  const project = I.project;
  const charter = I.charter;
  if (!project || !charter) return;
  window.clearTimeout(I.charterTimer);
  I.charterPending = false;
  try {
    const r = await api.saveCharter(project, structuredClone(charter));
    if (I.project !== project) return;
    if (!I.charterPending) I.charter = r;
  } catch (e) {
    toast(String(e), 'error');
  }
  renderIdentity();
  void refreshSamples();
  void loadBlueprints(true);
}

/** Un réglage de la charte : la page et l'aperçu suivent, l'enregistrement part après `ms`. */
function charterChange(mutate: (c: Charter) => void, ms = 0) {
  if (!I.charter) return;
  mutate(I.charter);
  I.charterPending = true;
  window.clearTimeout(I.charterTimer);
  I.charterTimer = window.setTimeout(() => void saveCharter(), ms);
  renderIdentity();
  refreshSoon();
}

/** Les couleurs pendant qu'on les règle : la palette, les champs et l'aperçu suivent sans redessiner le formulaire. */
function liveColor(key: ColorKey, value: string) {
  const t = target();
  if (!t || !I.data) return;
  if (key === 'shade') t.shade = value;
  else t[key] = value;
  const swatch = document.querySelectorAll<HTMLElement>('#identity-form .palette span')[ROLES.findIndex((r) => r.key === key)];
  if (swatch) swatch.style.background = value;
  document.querySelectorAll<HTMLInputElement>(`[data-hex="${key}"], [data-color="${key}"]`).forEach((el) => {
    if (el !== document.activeElement) el.value = value;
  });
  renderStage();
  refreshSoon();
  later();
}

// ---------------------------------------------------------------- rendu

function renderBoard() {
  const p = currentProject();
  if (!p || I.mounted !== p.id) return;
  paint($('#identity-board-head'), boardHead(p));
  paint($('#identity-tiles'), boardTiles(p, I.samples));
  paintBoardTabs(p, I.samples);
}

/** Page Identité du projet affiché (appelée à chaque rendu de l'app). */
export function renderIdentity() {
  const root = $('#view-identity');
  const p = currentProject();
  if (!root || !p) return;
  if (I.project !== p.id) {
    resetStage();
    Object.assign(I, { project: p.id, data: null, look: null, charter: null, samples: null, mounted: null, picker: null, undo: null });
    resetSlides();
    void load(p.id);
  }
  if (I.mounted !== p.id) {
    destroyPlayer();
    painted.delete(root);
    root.innerHTML = skeleton(p);
    I.mounted = p.id;
  }
  renderBoard();
  if (!I.data || !I.look || !I.charter) return;
  // Un champ en cours de saisie (ou un sélecteur de couleur ouvert) disparaîtrait s'il était redessiné.
  const editing = document.activeElement?.matches?.('#identity-form input, #identity-form textarea');
  const o = { family, allFonts: I.allFonts, picker: I.picker, undo: I.undo?.label ?? null };
  const fam = familyOf(p);
  const shown = publishes(p, fam);
  if (!editing) {
    const [l, c, d] = [I.look, I.charter, I.data];
    const cols = (left: string, right: string) => `<div class="id-cols"><div class="id-col">${left}</div><div class="id-col">${right}</div></div>`;
    const named = { clair: l.parchment, sombre: l.shade ?? l.ink, vive: l.gold, accent: l.accent };
    const body = fam !== 'commun' && !shown
      ? addFormatsCard(p, fam, I.adding)
      : fam === 'slides'
      ? cols(colorsAndFonts(p, d, l, o, sizesBlock(c)), backdropsCard(p, c, I.samples?.backdrops, named))
      : fam === 'video'
      ? `${videoLink(l)}${cols(l.video ? colorsAndFonts(p, d, l.video, o, videoSizes(l.video)) : colorsAndFonts(p, d, l, { ...o, picker: null, undo: null }, '', true), videoColumn(p, l, c, I.picker, cardsTiles(l, d.defaultShade)))}`
      : cols(logoCard(p, l, c, d.defaultHandle, I.picker), `${styleCard(p, c, I.picker)}${toneCard(c)}`);
    paint($('#identity-form'), `${famTabs(p, fam)}${body}<div id="identity-blueprints"></div>`);
  }
  renderBlueprints(fam === 'commun' || !shown ? null : fam);
  if (makesVideos(p.formats)) void loadVideoStyles();
  renderStage();
  renderMoments();
}

/** En quittant la page : ce qui attend part, le lecteur s'arrête, et la page se recharge à la prochaine visite. */
export function identityRouteChanged() {
  const r = app.route;
  if (r.view === 'project' && r.page === 'identity') return;
  if (I.pending) void save();
  if (I.charterPending) void saveCharter();
  destroyPlayer();
  I.project = null;
  I.mounted = null;
}

// ---------------------------------------------------------------- évènements

async function addFont(role: FontRole) {
  const project = I.project;
  const path = await chooseFile({ title: 'Ajouter une police', filters: [{ name: 'Polices', extensions: ['ttf', 'otf', 'woff', 'woff2'] }] });
  if (!project || typeof path !== 'string') return;
  try {
    const source = await api.addFont(project, path);
    const t = target();
    if (!t) return;
    t[role] = source;
    await save();
    await load(project);
  } catch (e) {
    toast(String(e), 'error');
  }
}

async function extractPalette(image: string) {
  const project = I.project;
  if (!project || !I.look) return;
  try {
    const c = await api.palette(project, image);
    if (I.project !== project || !I.look) return;
    const label = currentProject()?.media.find((m) => m.id === image)?.description.split(/[.,;:]/)[0]?.trim() || image;
    const t = target();
    if (!t) return;
    I.undo = { label: label.length > 40 ? `${label.slice(0, 40)}…` : label, look: structuredClone(t) };
    I.picker = null;
    change(() => Object.assign(t, { gold: c.gold, accent: c.accent, ink: c.ink, parchment: c.parchment, shade: c.shade }));
  } catch (e) {
    toast(String(e), 'error');
  }
}

/** Les onglets des familles et l'identité des vidéos (identityFamilies.ts). */
const families = {
  formatsChanged: async (format: string) => {
    const p = currentProject();
    if (!p || I.adding) return;
    I.adding = true;
    renderIdentity();
    try {
      await addFormat(p.id, format);
      await I.reload();
      toast(`${ADD_LABEL[format]?.[1] ?? format} le projet.`);
    } catch (e) {
      toast(String(e), 'error');
    }
    I.adding = false;
    // L'aperçu (la vidéo d'exemple, les formats montrés) dépend des formats : la page se remonte.
    I.mounted = null;
    void load(p.id);
  },
  look: () => I.look,
  charter: () => I.charter,
  change: (mutate: (l: Look) => void) => change(mutate),
  show: (f: Family) => {
    const p = currentProject();
    if (!p) return;
    setFamily(p.id, f);
    Object.assign(I, { picker: null, undo: null });
    renderIdentity();
  },
};

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

function onClick(t: HTMLElement) {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  if (onStageClick(t) || onFamiliesClick(t, families)) return null;
  const into = target();
  if (t.closest('[data-shade-reset]')) return change(() => into && (into.shade = null));
  const font = data('data-font');
  if (font) {
    const [role, source] = [font.slice(0, font.indexOf('|')), font.slice(font.indexOf('|') + 1)] as [FontRole, string];
    return change(() => into && (into[role] = source));
  }
  const all = data('data-fonts-all') as FontRole | null;
  if (all) {
    if (I.allFonts.has(all)) I.allFonts.delete(all);
    else I.allFonts.add(all);
    return renderIdentity();
  }
  const add = data('data-font-add') as FontRole | null;
  if (add) return void addFont(add);
  const style = data('data-card-style');
  if (style) return change((l) => (l.cardStyle = style === 'dark' ? 'dark' : 'light'));
  const pick = data('data-pick') as Picker | null;
  if (pick) {
    I.picker = I.picker === pick ? null : pick;
    return renderIdentity();
  }
  const end = data('data-end-pick');
  if (end !== null && (I.picker === 'icon' || I.picker === 'backdrop')) {
    const slot: EndSlot = I.picker;
    I.picker = null;
    return change((l) => (l[slot] = end || null));
  }
  const from = data('data-palette-from');
  if (from) return void extractPalette(from);
  if (t.closest('[data-palette-undo]') && I.undo && into) {
    const before = I.undo.look;
    I.undo = null;
    return change(() => Object.assign(into, colorsOf(before)));
  }
  const p = currentProject();
  if (p && onSlidesClick(p, t)) return null;
  const place = data('data-logo-on');
  if (place) return charterChange((c) => (c.logoOn = toggle(c.logoOn, place)));
  const ref = data('data-ref-toggle') ?? data('data-ref-remove');
  if (ref) return charterChange((c) => (c.style.refs = toggle(c.style.refs, ref)));
  const address = data('data-address');
  if (address !== null) return charterChange((c) => (c.rules.address = address === 'tu' || address === 'vous' ? address : undefined));
  const emojis = data('data-emojis');
  if (emojis !== null) return charterChange((c) => (c.rules.emojis = emojis === '' ? undefined : Number(emojis)));
  const remove = data('data-word-remove');
  if (remove) {
    const [key, i] = remove.split('|') as ['words' | 'avoid', string];
    return charterChange((c) => c.rules[key].splice(Number(i), 1));
  }
  return null;
}

/** Les champs de texte de la charte, enregistrés quand on les quitte. */
function charterField(t: HTMLInputElement | HTMLTextAreaElement) {
  const key = t.dataset.charter;
  if (!key || !I.charter) return;
  const v = t.value;
  charterChange((c) => {
    if (key === 'tone') c.tone = v;
    else if (key === 'style.text') c.style.text = v;
    else if (key === 'style.avoid') c.style.avoid = v;
    else if (key === 'hashtags') c.hashtags = v.split(/[\s,;]+/).filter(Boolean);
    else if (key === 'endTitle') c.endTitle = v;
    else if (key === 'endLines') c.endLines = v.split('\n').map((x) => x.trim()).filter(Boolean);
  });
}

/** Pendant qu'on fait glisser un curseur de la charte : l'aperçu suit, l'enregistrement attend la fin du geste. */
function charterLive(mutate: (c: Charter) => void) {
  if (!I.charter) return;
  mutate(I.charter);
  I.charterPending = true;
  window.clearTimeout(I.charterTimer);
  I.charterTimer = window.setTimeout(() => void saveCharter(), 900);
  refreshSoon();
}

/** `refresh` : relit les projets et leurs contenus (un brouillon vient d'être créé). */
export function initIdentity(refresh: () => Promise<void>) {
  const root = $('#view-identity')!;
  I.reload = refresh;
  initStage({ preview: () => I.data?.preview ?? null, error: () => I.data?.previewError ?? null, look: () => I.look, charter: () => I.charter });
  initBlueprints(root, {
    reload: refresh,
    freedom: () => I.samples?.freedom,
    refresh: () => void refreshSamples(),
    // Le style des nouvelles vidéos change la vidéo d'exemple de la page.
    restyled: () => void (I.project ? load(I.project) : undefined),
  });
  initSlides({ charter: () => I.charter, change: charterChange, live: charterLive, rerender: renderIdentity });
  root.addEventListener('click', (ev) => onClick(ev.target as HTMLElement));
  initVideoStyles(root, {
    preview: () => (I.data?.preview && I.look ? { pv: I.data.preview, props: previewProps(I.data.preview) } : null),
    repaint: repaintBlueprints,
  });
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (onFamiliesInput(t, false, families) || onSlidesInput(t, false)) return;
    if (t.dataset.color) liveColor(t.dataset.color as ColorKey, t.value);
    else if (t.dataset.charterHandle !== undefined && I.charter) {
      I.charter.handle = t.value;
      I.charterPending = true;
      window.clearTimeout(I.charterTimer);
      I.charterTimer = window.setTimeout(() => void saveCharter(), 700);
      refreshSoon();
    }
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (onFamiliesInput(t, true, families) || onSlidesInput(t, true)) return;
    if (t.dataset.charter) return charterField(t);
    const key = (t.dataset.color ?? t.dataset.hex) as ColorKey | undefined;
    const into = target();
    if (!key || !into || !I.data) return;
    const value = t.value.trim();
    if (!HEX.test(value)) {
      toast('Couleur au format #rrggbb, par exemple #e3a83a', 'error');
      t.value = colorOf(into, key, I.data.defaultShade);
      t.blur();
      return;
    }
    const hex = value.startsWith('#') ? value.toLowerCase() : `#${value.toLowerCase()}`;
    liveColor(key, hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex);
    t.blur();
    void save();
  });
  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (ev.key !== 'Enter') return;
    if (t.dataset.hex || t.dataset.charterHandle !== undefined || t.dataset.bkName !== undefined || (t.dataset.charter && t.tagName === 'INPUT')) return t.blur();
    const key = t.dataset.wordAdd as 'words' | 'avoid' | undefined;
    if (key && t.value.trim()) {
      ev.preventDefault();
      const word = t.value.trim();
      t.value = '';
      t.blur();
      charterChange((c) => (c.rules[key] = [...c.rules[key], word]));
      window.setTimeout(() => $<HTMLInputElement>(`[data-word-add="${key}"]`)?.focus(), 0);
    }
  });
  root.addEventListener('focusout', (ev) => {
    if ((ev.target as HTMLElement).matches('input, textarea')) window.setTimeout(renderIdentity, 0);
  });
  initBoard(root, renderBoard);
}
