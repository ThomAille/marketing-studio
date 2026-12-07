import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { open as chooseFile } from '@tauri-apps/plugin-dialog';
import type { VideoProps } from '../video/types';
import type { Preview } from './atelierApi';
import { mountPlayer, playerProps, type PlayerHandle } from './atelierPlayer';
import { paint, painted } from './atelierState';
import { esc } from './format';
import {
  colorOf, formView, momentsView, ROLES, skeleton,
  type ColorKey, type EndSlot, type FontChoice, type FontRole, type Identity, type Look,
} from './identityView';
import { app, currentProject, toast } from './state';

/**
 * Page Identité visuelle d'un projet : chaque réglage s'enregistre tout seul dans game.json
 * et l'aperçu (la composition Remotion jouée dans l'app) suit ; les couleurs, avant même l'enregistrement.
 */

type Saved = { look: Look; preview: Preview | null; previewError: string | null };

const api = {
  load: (gameId: string) => invoke<Identity>('identity_load', { gameId }),
  save: (gameId: string, look: Look) => invoke<Saved>('identity_save', { gameId, look }),
  addFont: (gameId: string, path: string) => invoke<string>('identity_add_font', { gameId, path }),
};

const I = {
  project: null as string | null,
  data: null as Identity | null,
  /** Les réglages affichés : ceux enregistrés, plus les changements pas encore envoyés. */
  look: null as Look | null,
  mounted: null as string | null,
  player: null as PlayerHandle | null,
  playerKey: '',
  playing: false,
  moment: 'hook' as string,
  allFonts: new Set<FontRole>(),
  endOpen: null as EndSlot | null,
  timer: 0,
  /** Un changement attend d'être enregistré (la réponse d'un enregistrement précédent ne doit pas l'effacer). */
  pending: false,
};

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T | null;
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

// ---------------------------------------------------------------- polices montrées dans la page

const families = new Map<string, string>();
function family(f: FontChoice) {
  let name = families.get(f.path);
  if (!name) {
    name = `identity-font-${families.size}`;
    families.set(f.path, name);
    const face = new FontFace(name, `url("${convertFileSrc(f.path)}")`);
    document.fonts.add(face);
    void face.load().catch(() => {});
  }
  return name;
}

// ---------------------------------------------------------------- chargement et enregistrement

async function load(project: string) {
  try {
    const d = await api.load(project);
    if (I.project !== project) return;
    I.data = d;
    I.look = structuredClone(d.look);
    I.pending = false;
  } catch (e) {
    toast(String(e), 'error');
  }
  renderIdentity();
}

async function save() {
  const project = I.project;
  const look = I.look;
  if (!project || !look) return;
  window.clearTimeout(I.timer);
  I.pending = false;
  try {
    const r = await api.save(project, structuredClone(look));
    if (I.project !== project || !I.data) return;
    I.data = { ...I.data, look: r.look, preview: r.preview, previewError: r.previewError };
    if (!I.pending) I.look = structuredClone(r.look);
  } catch (e) {
    toast(String(e), 'error');
    if (!I.pending) await load(project);
    return;
  }
  renderIdentity();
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

// ---------------------------------------------------------------- aperçu

/** Les props de l'aperçu, avec les couleurs en cours de réglage. */
function previewProps(pv: Preview): VideoProps {
  const p = playerProps(pv);
  const l = I.look!;
  p.brand = { ...p.brand, gold: l.gold, accent: l.accent, ink: l.ink, parchment: l.parchment, cardStyle: l.cardStyle };
  if (l.shade) p.brand.shade = l.shade;
  else delete p.brand.shade;
  return p;
}

/** Le moment de la vidéo d'exemple où se voit chaque partie. */
function momentFrame(pv: Preview, id: string) {
  const start = (i: number) => pv.scenes.slice(0, i).reduce((a, b) => a + b, 0);
  if (id === 'top') return start(1) + 24;
  if (id === 'bottom') return start(2) + 24;
  if (id === 'end') return start(pv.scenes.length) + 50;
  return 12;
}

function momentAt(pv: Preview, frame: number) {
  const start = (i: number) => pv.scenes.slice(0, i).reduce((a, b) => a + b, 0);
  if (frame >= start(pv.scenes.length)) return 'end';
  if (frame >= start(2)) return 'bottom';
  if (frame >= start(1)) return 'top';
  return 'hook';
}

function destroyPlayer() {
  I.player?.destroy();
  I.player = null;
  I.playerKey = '';
  I.playing = false;
}

const renderMoments = () => paint($('#identity-moments'), I.data?.preview ? momentsView(I.playing, I.moment) : '');

function renderStage() {
  const pv = I.data?.preview;
  const message = $('#identity-message');
  if (!pv || !I.look) {
    destroyPlayer();
    paint(message, `<p>${I.data?.previewError ? `Aperçu impossible : ${esc(I.data.previewError)}` : 'Chargement de l’aperçu…'}</p>`);
    return;
  }
  paint(message, '');
  const props = previewProps(pv);
  const key = JSON.stringify(props) + pv.frames;
  const el = $('#identity-player');
  if (!I.player && el) {
    I.player = mountPlayer(el, props, pv.frames, pv.fps, {
      frame: (f) => {
        const m = momentAt(pv, f);
        if (m !== I.moment) {
          I.moment = m;
          renderMoments();
        }
      },
      state: (playing) => {
        I.playing = playing;
        renderMoments();
      },
      error: (msg) => paint($('#identity-message'), `<p>Aperçu impossible : ${esc(msg)}</p>`),
    });
  } else if (I.player && key !== I.playerKey) {
    I.player.update(props, pv.frames);
  }
  I.playerKey = key;
}

/** Les couleurs pendant qu'on les règle : la palette et les champs suivent sans redessiner le formulaire. */
function liveColor(key: ColorKey, value: string) {
  if (!I.look || !I.data) return;
  if (key === 'shade') I.look.shade = value;
  else I.look[key] = value;
  const i = ROLES.findIndex((r) => r.key === key);
  const swatch = document.querySelectorAll<HTMLElement>('.palette span')[i];
  if (swatch) swatch.style.background = value;
  document.querySelectorAll<HTMLInputElement>(`[data-hex="${key}"], [data-color="${key}"]`).forEach((el) => {
    if (el !== document.activeElement) el.value = value;
  });
  renderStage();
  later();
}

// ---------------------------------------------------------------- rendu

/** Page Identité visuelle du projet affiché (appelée à chaque rendu de l'app). */
export function renderIdentity() {
  const root = $('#view-identity');
  const p = currentProject();
  if (!root || !p) return;
  if (I.project !== p.id) {
    destroyPlayer();
    Object.assign(I, { project: p.id, data: null, look: null, mounted: null, endOpen: null, moment: 'hook' });
    void load(p.id);
  }
  if (I.mounted !== p.id) {
    destroyPlayer();
    painted.delete(root);
    root.innerHTML = skeleton(p);
    I.mounted = p.id;
  }
  if (!I.data || !I.look) return;
  // Un sélecteur de couleur ouvert disparaîtrait si son champ était redessiné.
  const editing = document.activeElement?.matches?.('#identity-form [data-color]');
  if (!editing) paint($('#identity-form'), formView(p, I.data, I.look, { family, allFonts: I.allFonts, endOpen: I.endOpen }));
  renderStage();
  renderMoments();
}

/** En quittant la page : le lecteur s'arrête, et la page se recharge à la prochaine visite. */
export function identityRouteChanged() {
  const r = app.route;
  if (r.view === 'project' && r.page === 'identity') return;
  if (I.pending) void save();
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
    if (!I.look) return;
    I.look[role] = source;
    await save();
    await load(project);
  } catch (e) {
    toast(String(e), 'error');
  }
}

function onClick(t: HTMLElement) {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  if (t.closest('[data-identity-play]')) return I.player?.toggle();
  const moment = data('data-moment');
  if (moment && I.data?.preview) {
    I.player?.pause();
    I.moment = moment;
    I.player?.seek(momentFrame(I.data.preview, moment));
    return renderMoments();
  }
  if (t.closest('[data-shade-reset]')) return change((l) => (l.shade = null));
  const font = data('data-font');
  if (font) {
    const [role, source] = [font.slice(0, font.indexOf('|')), font.slice(font.indexOf('|') + 1)] as [FontRole, string];
    return change((l) => (l[role] = source));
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
  const open = data('data-end-open') as EndSlot | null;
  if (open) {
    I.endOpen = I.endOpen === open ? null : open;
    return renderIdentity();
  }
  const pick = data('data-end-pick');
  if (pick !== null) {
    const [slot, id] = pick.split('|') as [EndSlot, string];
    I.endOpen = null;
    return change((l) => (l[slot] = id || null));
  }
  return null;
}

export function initIdentity() {
  const root = $('#view-identity')!;
  root.addEventListener('click', (ev) => onClick(ev.target as HTMLElement));
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.dataset.color) liveColor(t.dataset.color as ColorKey, t.value);
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    const key = (t.dataset.color ?? t.dataset.hex) as ColorKey | undefined;
    if (!key || !I.look || !I.data) return;
    const value = t.value.trim();
    if (!HEX.test(value)) {
      toast('Couleur au format #rrggbb, par exemple #e3a83a', 'error');
      t.value = colorOf(I.look, key, I.data.defaultShade);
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
    if (t.dataset.hex && ev.key === 'Enter') t.blur();
  });
  root.addEventListener('focusout', (ev) => {
    if ((ev.target as HTMLElement).matches('[data-color], [data-hex]')) window.setTimeout(renderIdentity, 0);
  });
}

