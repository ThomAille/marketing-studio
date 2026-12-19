import type { MediaItem, Project } from './api';
import type { Detail, Post } from './atelierApi';
import { $, A, hooks, inModel, painted } from './atelierState';
import { BLOCKS_MAX, blocksOf, curEl, isBlock, loadStyles, sceneIndex, screenOf, styled } from './atelierStyle';
import { modelSection } from './atelierFollow';
import { backgroundGroup, blockRows, elName, elSections, layerRows, vautPour } from './atelierStyleView';
import { seekScreen } from './atelierStage';
import { sceneStart, showOffset, thumbOf } from './atelierView';
import { setClipWindow } from './atelierEdit';
import { ZONE_COLORS } from './atelierMedia';
import { onTrim, trimHead, trimView } from './clipTrim';
import { voiceBlock, voiceLine } from './atelierVoice';
import { setAbout } from './editorAsk';
import { edSec, scopeClose, scopeHead, type Crumb } from './editorScope';
import { esc } from './format';
import { icon, type IconName } from './icons';
import { templateName, templates, transitions } from './templates';

/**
 * L'éditeur d'une vidéo à trois niveaux, comme le carrousel (docs/maquette/editeur) : toute la vidéo (son modèle,
 * son style, l'accroche, la voix, ses scènes), une scène (son visuel, son texte, sa durée, sa mise en page), un calque.
 * L'état reste celui de l'Atelier : A.tab « scenes » est la vidéo entière, « style » une scène (A.screen dit laquelle :
 * l'accroche, une scène, l'écran de fin), A.el un calque ou un bloc de texte ; « texts » la Publication. Un visuel se
 * choisit dans la fenêtre Médiathèque (atelierPick.ts), se recadre sur l'aperçu (atelierCrop.ts).
 */

export const counter = (text: string | null | undefined, max: number) => {
  const n = [...(text ?? '')].length;
  return `<span class="counter ${n > max ? 'over' : ''}">${n}/${max}</span>`;
};

type Unit = number | 'end';

/** La scène réglée : l'accroche (0), une scène, ou l'écran de fin. */
export const unitNow = (post: Post): Unit => (A.screen === 'end' ? 'end' : A.screen === 'hook' ? 0 : sceneIndex(post));
// Dans un modèle, l'écran « Scène » vaut pour chaque scène : il n'a pas de numéro.
const unitName = (u: Unit) => (u === 'end' ? 'Écran de fin' : inModel() ? (u === 0 ? 'Accroche' : 'Scène') : u === 0 ? 'Accroche · scène 1' : `Scène ${u + 1}`);
export const unitShort = (u: Unit) => (u === 'end' ? 'Écran de fin' : inModel() ? (u === 0 ? 'Accroche' : 'Scène') : `Scène ${u + 1}`);
const plain = (t: string | null | undefined) => (t ?? '').replace(/\*/g, '').trim();

const videoCrumb = (): Crumb => (inModel() ? { label: 'Tout le modèle', icon: 'layers', attr: 'data-side-tab="scenes"' } : { label: 'Toute la vidéo', icon: 'clapper', attr: 'data-side-tab="scenes"' });

/** Va au niveau d'une scène (ou de l'écran de fin) ; `seek` : montre l'image où tout y est apparu. */
export function goScene(u: Unit, seek = true) {
  const post = A.detail?.post;
  if (!post) return;
  Object.assign(A, { tab: 'style', el: null, crop: false });
  if (u === 'end') Object.assign(A, { screen: 'end', selected: null });
  else Object.assign(A, { screen: u === 0 ? 'hook' : 'scene', selected: Math.min(u, post.scenes.length - 1) });
  if (!A.styles) void loadStyles();
  if (seek) seekScreen();
  hooks.render();
}

/** Les clics propres aux niveaux. Une case de la frise garde son saut dans la vidéo (data-seek) : on change de niveau, puis elle saute. */
export function onLevelClick(t: HTMLElement): boolean {
  const go = t.closest<HTMLElement>('[data-ve-go]');
  if (go) {
    const v = go.dataset.veGo!;
    goScene(v === 'end' ? 'end' : Number(v), !go.hasAttribute('data-seek'));
    return !go.hasAttribute('data-seek');
  }
  if (t.closest('[data-ve-desel]')) {
    A.el = null;
    hooks.render();
    return true;
  }
  return false;
}

/** Échap remonte d'un niveau : calque › scène › toute la vidéo ; le recadrage se termine d'abord. */
export function levelUp(): boolean {
  // Une vidéo ouverte et montée seulement : un carrousel ou un post texte peut occuper l'Atelier.
  if (!A.open || !A.detail || !A.mounted) return false;
  if (A.tab === 'style' && A.crop) A.crop = false;
  else if (A.tab === 'style' && A.el) A.el = null;
  else if (A.tab === 'style') A.tab = 'scenes';
  else return false;
  hooks.render();
  return true;
}

// ---------------------------------------------------------------- toute la vidéo

/** Le modèle de montage ; ceux que la stratégie de contenu donne au pilier sont marqués. */
export const templatePicker = (post: Post, advised: string[], montage: string | null) => {
  if (!templates.length) return '';
  const current = typeof post.template === 'string' ? post.template : 'classique';
  const chosen = templates.find((t) => t.id === current);
  return `<div class="template-field">
    <div class="template-chips">${templates
      .map((t) => `<button class="template-chip ${t.id === current ? 'on' : ''}" data-template="${esc(t.id)}" title="${esc(t.summary)}">${esc(t.name)}${advised.includes(t.id) ? `<i title="Conseillé pour ce pilier par la stratégie de contenu">${icon('sparkles', 11)}</i>` : ''}</button>`)
      .join('')}</div>
    ${chosen ? `<p class="muted small-text">${esc(chosen.summary)}<br /><span class="template-source">Format OpenClaudia : ${esc(chosen.source)}</span></p>` : ''}
    ${montage ? `<p class="muted small-text">Montage du projet : « ${esc(montage)} » (dossier montages/ du projet). L’aperçu et la vidéo montée l’utilisent tous deux.</p>` : ''}
  </div>`;
};

function sceneRows(p: Project, d: Detail) {
  const post = d.post!;
  const secs = (i: number) => (d.preview ? `${Math.round((d.preview.scenes[i] / d.preview.fps) * 10) / 10} s` : '');
  const rows = post.scenes.map((s, i) => {
    const text = plain(i === 0 ? post.hook : s.text) || (i === 0 ? 'Pas encore d’accroche' : 'Pas de texte');
    return `<button type="button" class="ed-srow" data-ve-go="${i}"><span class="atelier-thumb ed-vthumb">${thumbOf(p, s.image)}</span>
      <span class="ed-srow-t"><b>${unitName(i)}</b><small>${esc(text)}${secs(i) ? ` · ${secs(i)}` : ''}</small></span></button>`;
  });
  rows.push(`<button type="button" class="ed-srow" data-ve-go="end"><span class="atelier-thumb ed-vthumb end">${icon('star', 16)}</span>
    <span class="ed-srow-t"><b>Écran de fin</b><small>Celui du projet (Identité), pour toutes ses vidéos</small></span></button>`);
  return `<div class="ed-srows">${rows.join('')}</div>
    ${post.scenes.length < 6 ? `<button class="small add-scene" data-pick-for="new">${icon('plus', 14)} Ajouter une scène</button>` : ''}`;
}

export function wholeLevel(p: Project, d: Detail, advised: string[], naming: boolean) {
  const post = d.post!;
  const sec = d.preview ? Math.round(d.preview.frames / d.preview.fps) : null;
  const head = scopeHead('whole', [{ label: 'Vidéo', icon: 'clapper' }], 'clapper',
    `Toute la vidéo <span class="muted">· ${post.scenes.length} scène${post.scenes.length > 1 ? 's' : ''}${sec !== null ? `, ${sec} s` : ''}</span>`,
    'Ce que tu règles ici vaut pour toute la vidéo : son modèle, l’accroche, la voix. Clique une scène (ici ou sur la frise) pour la régler seule.');
  return `<div class="ed-top">${head}</div><div class="side-body">
    ${edSec('Scènes', sceneRows(p, d))}
    ${edSec('Accroche', `<label class="hook-field"><textarea rows="2" data-post-field="hook" aria-label="Accroche">${esc(post.hook)}</textarea>
      <span class="muted small-text">Elle s’affiche sur la scène 1 · *mot* pour le mettre en couleur</span></label>`, counter(post.hook, 70))}
    ${edSec('Modèle', modelSection(d, advised, naming))}
    ${voiceBlock(d) ? edSec('Voix off', voiceBlock(d)) : ''}
    ${edSec('Visuels', `<div class="row"><button class="small" data-pick-for="any">${icon('folder', 13)} Ouvrir la médiathèque</button><button class="ghost small" data-atelier-ask-visual>${icon('sparkles', 13)} Demander un visuel à Iris</button></div>`)}
  </div>`;
}

// ---------------------------------------------------------------- une scène

/** La scène (non l'écran de fin) que règle le panneau. */
const sceneNow = (post: Post): number | null => {
  const u = unitNow(post);
  return A.tab === 'style' && u !== 'end' && post.scenes[u] ? u : null;
};

/** Le passage d'un clip que montre une scène, en secondes du clip : celui de l'aperçu, sinon ce que dit la scène. */
function clipPart(d: Detail, i: number, clip: NonNullable<MediaItem['video']>) {
  const s = d.post!.scenes[i];
  const speed = s.speed ?? 1;
  const moment = clip.moments.find((x) => x.name === s.moment) ?? (s.start == null && !s.moment ? clip.moments[0] : undefined);
  const shown = d.preview?.props.scenes[i];
  const start = shown?.video?.start ?? s.start ?? moment?.start ?? 0;
  const kept = shown && d.preview ? (shown.frames / d.preview.fps) * speed : s.seconds ? s.seconds * speed : moment ? moment.end - moment.start : 4;
  return { start, end: Math.min(clip.duration, start + kept), speed, moment: s.start == null ? moment ?? null : null };
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const times = (v: number) => `×${v.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}`;

/** Une scène tirée d'un clip : son passage sur la pellicule, sa vitesse, son son. */
function clipSection(p: Project, d: Detail, i: number, m: MediaItem) {
  const clip = m.video!;
  const s = d.post!.scenes[i];
  const { start, end, speed, moment } = clipPart(d, i, clip);
  const speeds = [...new Set([...SPEEDS, speed])].sort((a, b) => a - b);
  const bar = trimView({ id: 'scene', game: p.id, image: m.id, duration: clip.duration, start, end, speed, moments: clip.moments, moment: moment?.name ?? null });
  return edSec('Passage du clip', `${bar}
    <p class="muted small-text">Tire le début ou la fin, ou glisse le passage le long du clip : l’aperçu suit.</p>
    <div class="clip-speed"><span>Vitesse</span><div class="vs-seg wide" role="group" aria-label="Vitesse du clip">${speeds
      .map((v) => `<button class="${v === speed ? 'on' : ''}" data-scene-speed="${i}|${v}" title="${v === 1 ? 'La vitesse du clip' : v < 1 ? 'Au ralenti : le même passage dure plus longtemps' : 'En accéléré : le même passage dure moins longtemps'}">${times(v)}</button>`)
      .join('')}</div></div>
    ${clip.audio ? `<label class="check"><input type="checkbox" data-scene-field="${i}|sound" ${s.sound ? 'checked' : ''} /><span>Son du clip${s.sound && speed !== 1 ? ' <span class="muted">· à la vitesse du clip</span>' : ''}</span></label>` : ''}`);
}

/** Comment la scène arrive après la précédente : comme le veut le modèle (le volet de l'Avant / après), ou autrement. */
function transitionSection(post: Post, i: number) {
  if (!transitions.length) return '';
  const template = post.template ?? 'classique';
  const base = templates.find((t) => t.id === template)?.transition ?? 'fondu';
  const own = post.scenes[i].transition;
  const on = own && transitions.some((t) => t.id === own) ? own : base;
  const name = (id: string) => transitions.find((t) => t.id === id)?.name.toLowerCase() ?? id;
  const says = on === base
    ? `Celle du modèle ${templateName(template)}, pour chaque scène qui n’en choisit pas d’autre.`
    : `Cette scène seulement : le modèle ${templateName(template)} met un ${name(base)}.`;
  return edSec('Transition', `<div class="scene-transition"><div class="vs-seg wide" role="group" aria-label="Transition depuis la scène ${i}">${transitions
    .map((t) => `<button class="${t.id === on ? 'on' : ''}" data-scene-transition="${i}|${t.id}" title="${esc(t.does)}${t.id === base ? ' C’est celle du modèle.' : ''}">${esc(t.name)}</button>`)
    .join('')}</div>
    <p class="muted small-text">${esc(transitions.find((t) => t.id === on)?.does ?? '')} ${esc(says)}</p></div>`, `<span class="muted small-text">depuis la scène ${i}</span>`);
}

/** Ce que l'écran garde du visuel : un cadrage de la médiathèque, ou le sien, fait sur l'aperçu. */
function cropSection(s: Post['scenes'][number], i: number, m: MediaItem | undefined) {
  const zones = m?.zoneDefs ?? [];
  if (!zones.length) return '';
  const on = s.crop ? null : s.zone ?? zones[0].name;
  const chips = zones.length > 1 || s.crop
    ? `<div class="row">${zones.map((z, k) => `<button class="zone-chip ${z.name === on ? 'on' : ''}" data-scene-zone="${esc(z.name)}" style="--zone:${ZONE_COLORS[k % ZONE_COLORS.length]}">${esc(z.name)} <span class="muted">${z.fit === 'contain' ? 'image entière' : 'plein cadre'}</span></button>`).join('')}</div>`
    : '';
  if (inModel()) return chips ? edSec('Cadrage', chips) : '';
  const state = s.crop ? `<span class="muted small-text">recadré à la main${s.crop.zoom > 1 ? `, ${times(s.crop.zoom)}` : ''}</span>` : '';
  return edSec('Cadrage', `${chips}<div class="row"><button class="small ${A.crop ? 'on' : ''}" data-crop-toggle>${icon('crop', 13)} ${A.crop ? 'Terminer le cadrage' : 'Recadrer sur l’aperçu'}</button>
    ${s.crop ? `<button class="ghost small" data-crop-drop="${i}">${icon('undo', 13)} Cadrage d’origine</button>` : ''}</div>`, state);
}

/** Les textes que la scène a en plus du sien, posés où on veut sur l'aperçu. */
function blocksSection(d: Detail) {
  const n = blocksOf(d.post!).length;
  return edSec('Blocs de texte', `${n ? blockRows(blocksOf(d.post!)) : '<p class="muted small-text">D’autres textes sur cette scène, en plus du sien : un prix, une légende, une étape… Chacun se place, se règle et s’anime seul.</p>'}
    ${n < BLOCKS_MAX ? `<div class="row"><button class="small" data-vs-add="block">${icon('plus', 13)} Ajouter un bloc de texte</button></div>` : ''}`, n ? `<span class="counter">${n}/${BLOCKS_MAX}</span>` : '');
}

/** Le visuel, le texte et la durée d'une scène (l'accroche pour la première). */
function sceneFields(p: Project, d: Detail, i: number) {
  const post = d.post!;
  const s = post.scenes[i];
  const m = p.media.find((x) => x.id === s.image);
  const clip = m?.video ?? null;
  const part = clip ? clipPart(d, i, clip) : null;
  const natural = part ? Math.round(((part.end - part.start) / part.speed) * 10) / 10 : 2.8;
  // Avec un style vidéo, c'est la mise en page qui place le texte : « en haut / en bas » ne servirait à rien.
  const placed = !!A.styles && styled(post, A.styles);
  const text = i === 0
    ? `<label class="hook-field">Accroche ${counter(post.hook, 70)}<textarea rows="2" data-post-field="hook">${esc(post.hook)}</textarea><span class="muted small-text">Elle vaut pour toute la vidéo · *mot* pour le mettre en couleur</span></label>`
    : `<label>Texte ${counter(s.text, 90)}<textarea rows="2" data-scene-field="${i}|text">${esc(s.text ?? '')}</textarea></label>`;
  return `<div class="scene-top">
      <button class="atelier-thumb scene-thumb" data-pick-for="${i}" title="Changer le visuel : ${esc(m?.description ?? s.image)}">${thumbOf(p, s.image)}<span class="scene-n">${i + 1}</span></button>
      <div class="scene-fields">
        ${text}
        <div class="scene-row">
          <label>Durée<input type="number" min="1.2" max="${clip ? 10 : 5}" step="0.1" value="${s.seconds ?? natural}" data-scene-field="${i}|seconds" /></label>
          ${i === 0 || placed ? '' : `<label>Texte<select data-scene-field="${i}|position"><option value="top" ${s.position !== 'bottom' ? 'selected' : ''}>en haut</option><option value="bottom" ${s.position === 'bottom' ? 'selected' : ''}>en bas</option></select></label>`}
        </div>
        ${inModel() ? '' : voiceLine(d, i)}
      </div>
    </div>`;
}

/** La mise en page de l'écran réglé : son fond, « vaut pour », ses calques ; sans style, de quoi en prendre un. */
function layoutSections(d: Detail, u: Unit) {
  const post = d.post!;
  const cat = A.styles;
  if (!cat) return edSec('Mise en page', '<p class="muted small-text">Chargement…</p>');
  if (!styled(post, cat))
    return edSec('Mise en page', `<p class="muted small-text">La vidéo garde les écrans de son montage : l’accroche et le texte des scènes ne se déplacent pas (les blocs de texte, si). Prends un modèle dans « Toute la vidéo », ou retouche-les à la main.</p>
      <div class="row"><button class="small" data-vs-act="start">${icon('hand', 13)} Retoucher à la main</button><button class="ghost small" data-side-tab="scenes">Choisir un modèle</button></div>`);
  const screen = screenOf(post, cat);
  const where = u === 'end' ? 'de l’écran de fin' : u === 0 ? 'de l’accroche' : inModel() ? 'de l’écran « Scène »' : `de la scène ${u + 1}`;
  return `${edSec('Mise en page', `${vautPour(post)}${backgroundGroup(cat, screen, A.screen)}`)}
    ${edSec(`Calques <span class="muted">· ${screen.elements.length}</span>`, `${layerRows(cat, screen, A.screen, post, d)}
      <p class="muted small-text">Clique un calque (ici ou sur l’aperçu) pour le régler seul ${where}. ⌘Z annule.</p>`, '<span class="muted small-text">le premier est devant</span>')}`;
}

const mediaOf = (p: Project, post: Post, u: number) => p.media.find((x) => x.id === post.scenes[u]?.image);
const clipOf = (p: Project, post: Post, u: number) => {
  const m = mediaOf(p, post, u);
  return m?.video ? m : null;
};

export function sceneLevel(p: Project, d: Detail) {
  const post = d.post!;
  const e = A.styles ? curEl() : null;
  if (e) return layerLevel(d, e);
  const u = unitNow(post);
  const model = inModel();
  const says = model
    ? u === 'end'
      ? 'Le dernier écran de chaque vidéo faite avec ce modèle ; son titre et ses lignes viennent d’Identité. Clique un calque pour le régler.'
      : u === 0
      ? 'Le premier écran de chaque vidéo faite avec ce modèle : l’accroche, sur le visuel de la scène 1. Clique un calque pour le régler.'
      : 'L’écran de chaque scène : chaque vidéo faite avec ce modèle y met son visuel et son texte. Clique un calque pour le régler.'
    : u === 'end'
    ? 'Son titre et ses lignes viennent d’Identité, pour toutes les vidéos du projet. Ici : sa mise en page dans cette vidéo.'
    : `Ne touche que ${u === 0 ? 'la scène 1, celle de l’accroche' : `la scène ${u + 1}`} : son visuel, son texte, sa durée. Clique un calque sur l’aperçu pour le régler seul.`;
  const head = scopeHead('unit', [videoCrumb(), { label: unitShort(u) }], u === 'end' ? 'star' : 'image', esc(unitName(u)), says,
    { close: scopeClose('data-side-tab="scenes"', model ? 'Revenir à tout le modèle' : 'Revenir à toute la vidéo') });
  const n = post.scenes.length;
  const foot = u === 'end' || model ? '' : `<footer class="ed-foot"><span class="muted small-text">Place</span>
    <button class="icon-btn" data-scene-move="${u}|-1" ${u === 0 ? 'disabled' : ''} title="Avancer d’une place" aria-label="Avancer d’une place">${icon('left', 14)}</button>
    <button class="icon-btn" data-scene-move="${u}|1" ${u === n - 1 ? 'disabled' : ''} title="Reculer d’une place" aria-label="Reculer d’une place">${icon('right', 14)}</button>
    <span class="bar-spacer"></span><button class="small" data-pick-for="${u}">${icon('image', 13)} Changer le visuel</button>
    <button class="icon-btn danger" data-scene-remove="${u}" ${n <= 2 ? 'disabled' : ''} title="${n <= 2 ? 'Une vidéo garde au moins 2 scènes' : `Retirer la scène ${u + 1}`}" aria-label="Retirer la scène">${icon('trash', 14)}</button></footer>`;
  return `<div class="ed-top">${head}</div><div class="side-body">
    ${u === 'end' ? '' : model
      ? edSec('Exemple', `${sceneFields(p, d, u)}<p class="muted small-text">Le visuel et le texte d’exemple : ils servent à voir l’écran, ils ne vont pas dans le modèle.</p>`)
      : edSec('La scène', sceneFields(p, d, u))}
    ${u === 'end' || u === 0 || model ? '' : transitionSection(post, u)}
    ${u === 'end' ? '' : `${clipOf(p, post, u) ? clipSection(p, d, u, clipOf(p, post, u)!) : ''}${cropSection(post.scenes[u], u, mediaOf(p, post, u))}${model ? '' : blocksSection(d)}`}
    ${layoutSections(d, u)}
  </div>${foot}`;
}

// ---------------------------------------------------------------- un calque

const LAYER_ICON: Record<string, IconName> = { text: 'type', image: 'image', decor: 'leaf', shape: 'shapes' };

function layerLevel(d: Detail, e: NonNullable<ReturnType<typeof curEl>>) {
  const post = d.post!;
  const cat = A.styles!;
  const u = unitNow(post);
  const block = isBlock(A.el);
  const name = block ? 'bloc de texte' : elName(e, A.screen, cat);
  const kind = e.type === 'text' ? 'Texte' : e.type === 'shape' ? 'Forme' : 'Image';
  const quote = e.type === 'text' ? plain(e.role === 'title' && u === 0 ? post.hook : e.role === 'text' && typeof u === 'number' ? post.scenes[u]?.text : e.text) : '';
  const all = !block && A.screen === 'scene' && post.scenes.length >= 2 && !A.only && !post.layout?.only?.[String(sceneIndex(post))];
  const says = block
    ? `Ne touche que ce bloc, sur la scène ${Number(u) + 1}. Glisse-le sur l’aperçu, tire ses poignées ; *mot* pour le faire ressortir.`
    : inModel()
    ? `Ne touche que ce calque (${esc(name)}) de l’écran « ${esc(unitShort(u))} », dans chaque vidéo faite avec ce modèle.`
    : all
    ? `Ce calque est le même sur toutes les scènes : ce que tu changes ici vaut pour toutes, sauf si tu choisis « Scène ${u === 'end' ? '' : Number(u) + 1} seulement ».`
    : `Ne touche que ce calque (${esc(name)}), ${u === 'end' ? 'sur l’écran de fin' : u === 0 ? 'sur l’accroche' : `sur la scène ${Number(u) + 1}`}.`;
  const head = scopeHead('layer', [videoCrumb(), { label: unitShort(u), attr: 'data-ve-desel' }, { label: name }], LAYER_ICON[e.type] ?? 'type',
    `${kind}${quote ? ` <q>${esc(quote.slice(0, 36))}</q>` : ` <span class="muted">· ${esc(name)}</span>`}`, says,
    { close: scopeClose('data-ve-desel', 'Revenir à la scène') });
  const vaut = block ? '' : vautPour(post);
  return `<div class="ed-top">${head}</div><div class="side-body">
    ${vaut ? `<div class="ed-vaut-box">${vaut}</div>` : ''}
    ${elSections(cat, e, A.screen, post)}
  </div>
  <footer class="ed-foot"><span class="bar-spacer"></span>
    <button class="icon-btn" data-vs-act="dup" title="Dupliquer ce calque" aria-label="Dupliquer ce calque">${icon('duplicate', 14)}</button>
    <button class="icon-btn danger" data-vs-act="delete" title="Retirer ce calque (Suppr)" aria-label="Retirer ce calque">${icon('trash', 14)}</button></footer>`;
}

/** Sur l'aperçu : la scène réglée a un cadre blanc et son nom ; toute la vidéo, son nom seul. */
export function stageMarks() {
  const box = document.getElementById('atelier-stage-box');
  const tag = document.getElementById('ve-scope-tag');
  const post = A.detail?.post;
  if (!box || !tag) return;
  const scope = !post || A.tab === 'texts' ? '' : A.tab === 'scenes' ? 'whole' : A.el ? 'layer' : 'unit';
  box.dataset.scope = scope;
  tag.hidden = !scope || scope === 'layer';
  tag.textContent = scope === 'whole' ? (inModel() ? 'Tout le modèle' : 'Toute la vidéo') : post && scope === 'unit' ? unitShort(unitNow(post)) : '';
  const e = A.styles && scope === 'layer' ? curEl() : null;
  const unit = post && (scope === 'unit' || scope === 'layer') ? unitShort(unitNow(post)).toLowerCase() : null;
  setAbout(unit && e && A.styles ? `${unit} › ${isBlock(A.el) ? 'bloc de texte' : elName(e, A.screen, A.styles)}` : unit);
}

// ---------------------------------------------------------------- le curseur du clip et l'aperçu

/** Sur la pellicule : l'instant du clip que montre l'aperçu. */
export function clipHead() {
  const d = A.detail;
  const pv = d?.preview;
  const i = d?.post ? sceneNow(d.post) : null;
  const video = i === null ? null : pv?.props.scenes[i]?.video;
  if (!d || !pv || i === null || !video) return trimHead('scene', null);
  const f = A.frame - sceneStart(d, i);
  trimHead('scene', f < 0 || f >= pv.scenes[i] ? null : video.start + (f / pv.fps) * (video.speed ?? 1));
}

/** Pendant qu'on tire le passage, l'aperçu montre l'image tenue ; au relâché, il entre dans la scène. */
export function initSceneTrim() {
  onTrim('scene', {
    live: (start, end, edge) => {
      const d = A.detail;
      const pv = d?.preview;
      const i = d?.post ? sceneNow(d.post) : null;
      const scene = i === null ? null : pv?.props.scenes[i];
      if (!d || !pv || i === null || !scene?.video || !A.player) return;
      // Une image où la scène est déjà entière (elle entre en fondu) : le clip s'y cale sur l'instant voulu.
      const off = showOffset(i, pv.scenes[i]);
      scene.video.start = Math.max(0, (edge === 'end' ? end - 0.05 : start) - (off / pv.fps) * (scene.video.speed ?? 1));
      A.player.pause();
      hooks.stage();
      A.player.seek(sceneStart(d, i) + off);
    },
    done: (start, end) => {
      const d = A.detail;
      const i = d?.post ? sceneNow(d.post) : null;
      if (i === null) return;
      // Le geste a déplacé le curseur sans redessiner le panneau.
      const side = $('#atelier-side');
      if (side) painted.delete(side);
      void setClipWindow(i, start, end).then(() => {
        // Pas enregistré : l'aperçu reprend le passage de la scène.
        if (A.detail === d) void hooks.loadDetail();
      });
    },
  });
}
