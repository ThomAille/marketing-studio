import type { MediaItem, Project } from './api';
import type { Detail, Note, Post, Talk } from './atelierApi';
import { mediaTab } from './atelierMedia';
import { chatHandle, sideHandle } from './columns';
import { clipTime, dateShort, esc, fileUrl, hookHtml, PILLAR_LABEL, plainHook } from './format';
import { icon } from './icons';
import { templates } from './templates';
import { voiceBlock, voiceLine } from './atelierVoice';
import { edBar, item, validateMenu, whenOption } from './editorBar';
import { netName } from './posts';
import { checksGroup, howBox, type Check } from './publishTab';
import { musicGroup, type MusicTarget } from './musicPick';
import { VIDEO_NETS } from './kinds';
import { styleTab } from './atelierStyleView';
import { coverGroup } from './atelierCover';
import { A } from './atelierState';
import { styled } from './atelierStyle';
import type { StyleCatalog } from './atelierApi';

/** Les morceaux de l'Atelier en HTML : la liste des vidéos, et l'espace de travail d'une vidéo. */

export type SideTab = 'scenes' | 'style' | 'texts' | 'media';

export const thumbOf = (p: Project, image: string | null) => {
  const m = image ? p.media.find((x) => x.id === image) : null;
  const url = m ? fileUrl(m.thumb) : null;
  const badge = m?.video ? `<span class="clip-mark">${icon('play', 10)}</span>` : '';
  return url ? `<img src="${url}" alt="" loading="lazy" />${badge}` : `<span class="thumb-empty">${icon('clapper', 22)}</span>`;
};

export const clock = (frame: number, fps: number) => {
  const s = frame / fps;
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};

// ---------------------------------------------------------------- espace de travail

/** Squelette posé une fois par vidéo ouverte : le lecteur et le chat y restent montés. */
export const workView = (p: Project) => `
  <div class="atelier-work" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="atelier-bar"></div>
    <div class="atelier-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation de la vidéo"><div id="atelier-chat-note"></div></section>
      ${chatHandle}
      <section class="atelier-stage" aria-label="Aperçu">
        <div class="stage-box" id="atelier-stage-box">
          <div class="stage-frame" id="atelier-frame">
            <div class="stage-player" id="atelier-player"></div>
            <div class="stage-pins" id="atelier-pins" title="Clique sur la vidéo à l'arrêt pour commenter cet endroit"></div>
            <div class="stage-vedit" id="atelier-vedit" aria-label="Mise en page : clique un élément, glisse-le, tire ses poignées"></div>
            <div class="stage-message" id="atelier-message"></div>
          </div>
        </div>
        <div class="transport" id="atelier-transport"></div>
        <div class="notes" id="atelier-notes"></div>
      </section>
      ${sideHandle}
      <aside class="atelier-side" id="atelier-side" aria-label="Scènes, textes et visuels"></aside>
    </div>
  </div>`;

/** Étape d'une vidéo : publiée, dans le calendrier, modifiée depuis, prête ou en cours. */
export const videoStep = (d: Detail) =>
  d.sent ? 'publie' as const
  : d.awaiting ? 'valider' as const
  : d.postId && d.inSync ? 'programme' as const
  : d.postId || (d.post?.hook && d.post.scenes.length) ? 'valider' as const
  : 'brouillon' as const;

/** La barre de la vidéo : « Valider ▾ » la met au prochain créneau libre ou à la fin de la file d'attente. */
export const barView = (p: Project, d: Detail, confirmRemove: boolean, queued: number) => {
  const post = d.post;
  const versions = d.versions
    .slice()
    .reverse()
    .map((v) => `<option value="${v.n}" ${v.n === d.current ? 'selected' : ''}>v${v.n} · ${v.by === 'claude' ? 'Claude' : v.by === 'toi' ? 'toi' : 'calendrier'} · ${esc(dateShort(v.at))}${v.label ? ` · ${esc(v.label)}` : ''}</option>`)
    .join('');
  const ready = !!post && !d.problems.length && !d.previewError;
  const blocked = d.problems.length || d.previewError
    ? `<span class="ed-blocked">${d.problems.length || 1} point${d.problems.length > 1 ? 's' : ''} à régler d’abord : <button class="link-btn" data-side-tab="texts">voir Publication</button></span>`
    : '';
  const off = ready ? '' : 'disabled';
  const validate = d.sent || (d.postId && d.inSync && !d.awaiting)
    ? ''
    : d.awaiting
      ? `<button class="primary small" data-atelier-calendar="approve" ${off} title="Rien ne part sans ton accord : une fois validée, elle entre dans la file d’attente">${icon('check', 14)} Valider</button>${blocked}`
    : d.postId
      ? `<button class="primary small" data-atelier-calendar="update" ${off} title="Le calendrier a une version plus ancienne">${icon('check', 14)} Mettre à jour le calendrier</button>`
      : validateMenu(`${whenOption(`data-atelier-calendar="next" ${off}`, 'Au prochain créneau libre', 'elle passe avant les vidéos de la file d’attente')}
          ${whenOption(`data-atelier-calendar="end" ${off}`, 'À la fin de la file', queued ? `elle attend son tour, après ${queued} vidéo${queued > 1 ? 's' : ''}` : 'la file est vide : elle prend le prochain créneau')}${blocked}`, !post);
  const step = videoStep(d);
  return edBar({
    back: 'data-atelier-back',
    titleAttr: null,
    title: post?.hook ? hookHtml(post.hook) : '<span class="muted">Nouvelle vidéo</span>',
    format: 'video',
    nets: p.platforms.filter((n) => VIDEO_NETS.has(n)),
    step,
    stepDetail: d.awaiting ? 'proposée' : d.postId && !d.inSync && !d.sent ? 'modifiée depuis' : '',
    versions: d.versions.length ? `<select class="version-select" data-atelier-version title="Revenir à une version (la version actuelle reste dans la liste)">${d.current === null ? '<option selected>Version en cours</option>' : ''}${versions}</select>` : '',
    more: `${d.postId ? item('data-go="planning"', 'calendar', 'Voir dans le Planning') : ''}
      ${item('data-atelier-remove', 'trash', confirmRemove ? 'Vraiment retirer ? (le calendrier la garde)' : 'Retirer des contenus', 'danger')}`,
    openMenu: confirmRemove ? 'more' : undefined,
    validate,
  });
};

export const transportView = (d: Detail, frame: number, playing: boolean) => {
  const pv = d.preview;
  if (!pv) return '';
  const total = pv.frames;
  let start = 0;
  const segs = [...pv.scenes.map((f, i) => ({ f, label: String(i + 1) })), { f: pv.endFrames, label: 'Fin' }]
    .map((s, i) => {
      const html = `<button class="seg" data-seek="${start + showOffset(i, s.f, s.label === 'Fin')}" style="flex:${s.f}" title="${s.label === 'Fin' ? 'Écran de fin' : `Scène ${s.label}`}">${s.label}</button>`;
      start += s.f;
      return html;
    })
    .join('');
  const marks = d.notes
    .map((n) => `<span class="mark ${n.sent ? 'sent' : ''}" style="left:${(n.frame / total) * 100}%" title="${esc(n.text)}"></span>`)
    .join('');
  return `
    <button class="icon-btn play-btn" data-atelier-play aria-label="${playing ? 'Pause' : 'Lecture'}">${icon(playing ? 'pause' : 'play', 16)}</button>
    <span class="time mono"><span id="atelier-time">${clock(frame, pv.fps)}</span> / ${clock(total, pv.fps)}</span>
    <div class="timeline" id="atelier-timeline">${segs}<div class="marks">${marks}</div><div class="playhead" id="atelier-playhead" style="left:${(frame / total) * 100}%"></div></div>
    <button class="small" data-atelier-note-here title="Commenter tout ce moment (sans viser un endroit)">${icon('notePlus', 14)} Commenter</button>`;
};

/** Scène (1…n) ou écran de fin à cette image. */
export const sceneAt = (d: Detail, frame: number): number | null => {
  let start = 0;
  for (const [i, f] of (d.preview?.scenes ?? []).entries()) {
    if (frame < start + f) return i + 1;
    start += f;
  }
  return null;
};

export const sceneStart = (d: Detail, index: number) => (d.preview?.scenes ?? []).slice(0, index).reduce((a, b) => a + b, 0);

/**
 * Où tomber en cliquant sur une scène : les scènes 2 et suivantes entrent en fondu depuis le noir
 * (≈ 9 images), l'écran de fin fait apparaître son texte pendant ≈ 25 images.
 */
export const showOffset = (index: number, frames: number, end = false) =>
  Math.min(frames - 1, end ? 30 : index === 0 ? 0 : 12);

const where = (n: Note) => {
  if (n.x == null || n.y == null) return '';
  const v = n.y < 0.33 ? 'en haut' : n.y > 0.66 ? 'en bas' : '';
  const h = n.x < 0.33 ? 'à gauche' : n.x > 0.66 ? 'à droite' : '';
  return [v, h].filter(Boolean).join(' ') || 'au centre';
};

/** Repère d'un commentaire, tel que Claude le lit : « 0:04 · scène 2 · en haut à gauche ». */
export const noteTag = (d: Detail, n: Note) => {
  const fps = d.preview?.fps ?? 30;
  const scene = sceneAt(d, n.frame);
  return [clock(n.frame, fps), scene ? `scène ${scene}` : 'écran de fin', where(n)].filter(Boolean).join(' · ');
};

export const notesView = (d: Detail, draft: { frame: number } | null) => {
  const open = d.notes.filter((n) => !n.sent);
  const sent = d.notes.filter((n) => n.sent);
  const row = (n: Note, i: number | null) => `<div class="note ${n.sent ? 'sent' : ''}">
      <button class="note-tag mono" data-seek="${n.frame}">${i !== null ? `<b>${i + 1}</b>` : ''}${esc(noteTag(d, n))}</button>
      <span class="note-text">${esc(n.text)}</span>
      ${n.sent ? '<span class="muted">envoyé</span>' : `<button class="ghost icon-btn" data-note-remove="${esc(n.id)}" aria-label="Supprimer">${icon('x', 12)}</button>`}
    </div>`;
  return `
    <div class="notes-head">
      <strong>Retours</strong>
      <span class="muted">${open.length ? `${open.length} prêt${open.length > 1 ? 's' : ''}` : draft ? '' : 'Mets en pause et clique sur la vidéo pour commenter un endroit.'}</span>
      <span class="bar-spacer"></span>
      ${open.length ? `<button class="primary small" data-notes-send>${icon('send', 13)} Envoyer à Claude</button>` : ''}
    </div>
    <div class="notes-list">${open.map((n, i) => row(n, i)).join('')}${sent.length ? `<details><summary class="muted">${sent.length} déjà envoyé${sent.length > 1 ? 's' : ''}</summary>${sent.map((n) => row(n, null)).join('')}</details>` : ''}</div>`;
};

/** Pastilles des commentaires visibles à ce moment, et la bulle de saisie. */
export const pinsView = (d: Detail, frame: number, draft: { frame: number; x: number | null; y: number | null } | null) => {
  const open = d.notes.filter((n) => !n.sent);
  const near = open
    .map((n, i) => ({ n, i }))
    .filter(({ n }) => n.x != null && n.y != null && Math.abs(n.frame - frame) <= 15)
    .map(({ n, i }) => `<span class="pin" style="left:${n.x! * 100}%;top:${n.y! * 100}%" title="${esc(n.text)}">${i + 1}</span>`)
    .join('');
  if (!draft) return near;
  const x = draft.x ?? 0.5;
  const y = draft.y ?? 0.12;
  const flip = x > 0.55 ? 'flip' : '';
  return `${near}${draft.x != null ? `<span class="pin new" style="left:${x * 100}%;top:${y * 100}%">+</span>` : ''}
    <form class="pin-form ${flip}" data-pin-form style="left:${x * 100}%;top:${y * 100}%">
      <textarea rows="2" placeholder="Ton retour sur ${draft.x != null ? 'cet endroit' : 'ce moment'}… (Entrée pour ajouter)" data-pin-text></textarea>
      <div class="row"><button class="primary small">Ajouter</button><button type="button" class="ghost small" data-pin-cancel>Annuler</button></div>
    </form>`;
};

// ---------------------------------------------------------------- panneau de droite

const counter = (text: string | null | undefined, max: number) => {
  const n = [...(text ?? '')].length;
  return `<span class="counter ${n > max ? 'over' : ''}">${n}/${max}</span>`;
};

/** Une scène tirée d'un clip : son passage et son son. */
const clipFields = (i: number, s: Post['scenes'][number], clip: NonNullable<MediaItem['video']>, chosen: string | null) => {
  const options = clip.moments.map((mo) => `<option value="${esc(mo.name)}" ${mo.name === chosen ? 'selected' : ''}>${clipTime(mo.start, true)} – ${clipTime(mo.end, true)} · ${esc(mo.description || mo.name)}</option>`);
  if (s.start != null) options.unshift(`<option value="" selected>à partir de ${clipTime(s.start, true)}</option>`);
  return `<div class="scene-row">
      ${options.length ? `<label class="grow">Passage<select data-scene-field="${i}|moment">${options.join('')}</select></label>` : ''}
      ${clip.audio ? `<label class="toggle"><input type="checkbox" data-scene-field="${i}|sound" ${s.sound ? 'checked' : ''} /> Son du clip</label>` : ''}
    </div>`;
};

const sceneCard = (p: Project, d: Detail, i: number, selected: boolean) => {
  const s = d.post!.scenes[i];
  const m = p.media.find((x) => x.id === s.image);
  const zones = m?.zones ?? [];
  const clip = m?.video ?? null;
  const moment = clip ? (clip.moments.find((x) => x.name === s.moment) ?? (s.start == null && !s.moment ? clip.moments[0] : undefined)) : undefined;
  const natural = moment ? Math.round((moment.end - moment.start) * 10) / 10 : clip ? 4 : 2.8;
  // Avec un style vidéo, c'est la mise en page qui place le texte : « en haut / en bas » ne servirait à rien.
  const placed = !!A.styles && styled(d.post!, A.styles);
  return `<div class="scene-card ${selected ? 'selected' : ''}" data-scene="${i}">
    <div class="scene-top">
      <button class="atelier-thumb scene-thumb" data-seek-scene="${i}" title="${esc(m?.description ?? s.image)}">${thumbOf(p, s.image)}<span class="scene-n">${i + 1}</span></button>
      <div class="scene-fields">
        ${i === 0 ? '<p class="muted small-text">L’accroche s’affiche sur cette scène.</p>' : `<label>Texte ${counter(s.text, 90)}<textarea rows="2" data-scene-field="${i}|text">${esc(s.text ?? '')}</textarea></label>`}
        <div class="scene-row">
          <label>Durée<input type="number" min="1.2" max="${clip ? 10 : 5}" step="0.1" value="${s.seconds ?? natural}" data-scene-field="${i}|seconds" /></label>
          ${i === 0 || placed ? '' : `<label>Texte<select data-scene-field="${i}|position"><option value="top" ${s.position !== 'bottom' ? 'selected' : ''}>en haut</option><option value="bottom" ${s.position === 'bottom' ? 'selected' : ''}>en bas</option></select></label>`}
          ${zones.length > 1 ? `<label>Cadrage<select data-scene-field="${i}|zone">${zones.map((z) => `<option ${s.zone === z ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select></label>` : ''}
        </div>
        ${clip ? clipFields(i, s, clip, moment?.name ?? null) : ''}
        ${voiceLine(d, i)}
      </div>
    </div>
    <div class="scene-actions">
      <button class="ghost small" data-pick-for="${i}">${icon('image', 13)} Changer le visuel</button>
      <span class="bar-spacer"></span>
      <button class="ghost icon-btn" data-scene-move="${i}|-1" ${i === 0 ? 'disabled' : ''} aria-label="Monter">${icon('arrowUp', 13)}</button>
      <button class="ghost icon-btn" data-scene-move="${i}|1" ${i === d.post!.scenes.length - 1 ? 'disabled' : ''} aria-label="Descendre">${icon('arrowDown', 13)}</button>
      <button class="ghost icon-btn" data-scene-remove="${i}" ${d.post!.scenes.length <= 2 ? 'disabled' : ''} aria-label="Retirer la scène">${icon('x', 13)}</button>
    </div>
  </div>`;
};

/** Le modèle de montage ; ceux que la stratégie de contenu donne au pilier sont marqués. */
const templatePicker = (post: Post, advised: string[], montage: string | null) => {
  if (!templates.length) return '';
  const current = typeof post.template === 'string' ? post.template : 'classique';
  const chosen = templates.find((t) => t.id === current);
  return `<div class="template-field"><span>Modèle</span>
    <div class="template-chips">${templates
      .map((t) => `<button class="template-chip ${t.id === current ? 'on' : ''}" data-template="${esc(t.id)}" title="${esc(t.summary)}">${esc(t.name)}${advised.includes(t.id) ? `<i title="Conseillé pour ce pilier par la stratégie de contenu">${icon('sparkles', 11)}</i>` : ''}</button>`)
      .join('')}</div>
    ${chosen ? `<p class="muted small-text">${esc(chosen.summary)}<br /><span class="template-source">Format OpenClaudia : ${esc(chosen.source)}</span></p>` : ''}
    ${montage ? `<p class="muted small-text">Montage du projet : « ${esc(montage)} » (dossier montages/ du projet). L’aperçu et la vidéo montée l’utilisent tous deux.</p>` : ''}
  </div>`;
};

const scenesTab = (p: Project, d: Detail, selected: number | null, advised: string[]) => {
  const post = d.post!;
  return `
    ${templatePicker(post, advised, d.preview?.montage?.name ?? null)}
    ${voiceBlock(d)}
    <label class="hook-field">Accroche ${counter(post.hook, 70)}<textarea rows="2" data-post-field="hook">${esc(post.hook)}</textarea>
      <span class="muted small-text">*mot* pour le mettre en couleur</span></label>
    ${post.scenes.map((_, i) => sceneCard(p, d, i, selected === i)).join('')}
    ${post.scenes.length < 6 ? `<button class="small add-scene" data-pick-for="new">${icon('plus', 14)} Ajouter une scène</button>` : ''}`;
};

/** L'onglet Publication de la vidéo : où, quand, ses textes, son pilier, comment elle part, ce qui est vérifié. */
/** Le morceau de la vidéo, sur ses réseaux vidéo (brouillon Instagram ou TikTok, fini dans l'app du réseau). */
export const videoMusic = (p: Project, d: Detail): MusicTarget => ({ gameId: p.id, contentId: d.id, nets: p.platforms.filter((n) => VIDEO_NETS.has(n)), pick: d.music });

const pubTab = (p: Project, d: Detail, pillars: string[]) => {
  const post = d.post!;
  const list = [...new Set([...pillars, post.pillar])];
  const nets = p.platforms.filter((n) => VIDEO_NETS.has(n));
  const sec = d.preview ? Math.round(d.preview.frames / d.preview.fps) : null;
  const checks: Check[] = [
    ...(sec !== null ? [{ ok: sec <= 60, label: 'Durée', text: `${sec} s${sec > 15 ? ' : plus courte, elle se regarde jusqu’au bout (7 à 15 s)' : ''}` }] : []),
    ...(d.previewError ? [{ ok: false, label: 'Aperçu', text: d.previewError }] : []),
    ...d.problems.map((x) => ({ ok: false, label: x, text: '' })),
  ];
  const when = d.sent ? 'Déjà publiée.'
    : d.awaiting ? 'Proposée, pas encore validée : rien ne part sans ton accord. Une fois validée, elle entre dans la file d’attente et prend le prochain créneau libre.'
    : d.postId ? 'Dans le calendrier : elle part à son créneau (voir le Planning).'
    : 'Tu choisis en validant : au prochain créneau libre, ou à la fin de la file d’attente.';
  return `
    <div class="pub-group"><span class="new-label">Où</span><div class="pub-nets">${nets.map((n) => `<span class="chip">${esc(netName(n))}</span>`).join('') || '<span class="muted small-text">Aucun réseau vidéo choisi dans les réglages du projet.</span>'}</div></div>
    <div class="pub-group"><span class="new-label">Quand</span><p class="muted small-text">${when}</p></div>
    <div class="pub-group"><span class="new-label">Texte</span>
      <label>Légende ${counter(post.caption, 700)}<textarea rows="6" data-post-field="caption">${esc(post.caption)}</textarea></label>
      <label>Titre YouTube ${counter(post.youtubeTitle, 90)}<input data-post-field="youtubeTitle" value="${esc(post.youtubeTitle)}" /></label>
      <label>Question pour les commentaires<input data-post-field="question" value="${esc(post.question ?? '')}" /></label>
      <label>Hashtags (5 au plus)<input data-post-field="hashtags" value="${esc(post.hashtags.join(' '))}" placeholder="#exemple #autre" /></label>
      <p class="muted small-text">Les traductions des autres langues sont refaites toutes seules après un changement de texte.</p></div>
    ${nets.includes('instagram') ? coverGroup(p, d) : ''}
    ${musicGroup(videoMusic(p, d), { alone: false, done: d.sent })}
    <label>Pilier<select data-post-field="pillar">${list.map((x) => `<option value="${esc(x)}" ${x === post.pillar ? 'selected' : ''}>${esc(PILLAR_LABEL[x] ?? x)}</option>`).join('')}</select></label>
    ${howBox(true, 'Part toute seule à son créneau sur les réseaux reliés du projet, une fois validée : le passage du matin la programme.')}
    ${checksGroup(checks)}`;
};

export type SideOpts = {
  selected: number | null; pickFor: number | 'new' | null; filter: string; pillars: string[];
  sheet: string | null; zone: string | null; moment: string | null; all: boolean;
  /** Les modèles que la stratégie de contenu donne au pilier de la vidéo. */
  advised: string[];
  /** Les styles vidéo du projet (onglet Mise en page), et le nom d'un nouveau style en cours de saisie. */
  styles: StyleCatalog | null;
  naming: boolean;
};

export const sideView = (p: Project, d: Detail, tab: SideTab, opts: SideOpts) => {
  if (!d.post) {
    return `<div class="side-empty"><p>Pas encore de vidéo.</p><p class="muted">Décris-la à Claude dans la conversation : il l’écrit, et l’aperçu apparaît au centre.</p></div>`;
  }
  const tabs: [SideTab, string][] = [['scenes', `Scènes ${d.post.scenes.length}`], ['style', 'Mise en page'], ['texts', 'Publication'], ['media', 'Médiathèque']];
  const problems = '';
  const body = tab === 'scenes' ? scenesTab(p, d, opts.selected, opts.advised)
    : tab === 'style' ? styleTab(d, opts.styles, { naming: opts.naming })
    : tab === 'texts' ? pubTab(p, d, opts.pillars)
    : mediaTab(p, { ...opts, scenes: d.post.scenes.length });
  return `<div class="side-tabs">${tabs.map(([id, label]) => `<button class="side-tab ${tab === id ? 'active' : ''}" data-side-tab="${id}">${esc(label)}</button>`).join('')}</div>
    ${problems}
    <div class="side-body">${body}</div>`;
};

/** Les conversations d'avant sur cette vidéo : une copie s'ouvre avec la sienne, vide. */
const talksView = (talks: Talk[]) =>
  talks.length
    ? `<div class="chat-talks"><p class="muted">Conversations précédentes sur cette vidéo :</p>${talks
        .map((t) => `<button class="suggestion" data-atelier-open="${esc(t.id)}">${icon('message', 13)} ${t.origin ? 'Vidéo d’origine' : 'Copie'}${t.updated ? ` · ${esc(dateShort(t.updated))}` : ''} · ${t.messages} message${t.messages > 1 ? 's' : ''}</button>`)
        .join('')}</div>`
    : '';

export const emptyChat = (post: Post | null, talks: Talk[] = []) => {
  const ideas = post
    ? ['Rends l’accroche plus forte, propose-m’en 3', 'Raccourcis la vidéo à 8 secondes environ', 'Fais-en une variante avec d’autres visuels']
    : ['Propose-moi une vidéo pour cette semaine, d’après la stratégie de contenu', 'Fais une vidéo qui montre ce qui rend le projet unique', 'Une vidéo courte et drôle, à partir des meilleurs visuels'];
  return `<div class="chat-empty">
    <p>${post ? `Dis à Claude ce qu’il faut changer dans « ${esc(plainHook(post.hook))} », ou commente la vidéo directement sur l’aperçu.` : 'Décris la vidéo que tu veux : Claude l’écrit avec les visuels de la médiathèque, et tu la vois tout de suite à côté.'}</p>
    ${talksView(talks)}
    <div class="suggestions">${ideas.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>`;
};
