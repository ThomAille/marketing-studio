import type { Project } from './api';
import type { Detail, Note, Post, Talk } from './atelierApi';
import { chatHandle, sideHandle } from './columns';
import { askBar, talkClass, talkClose } from './editorAsk';
import { starfield } from './iris';
import { dateShort, esc, fileUrl, hookHtml, PILLAR_LABEL, plainHook } from './format';
import { icon } from './icons';
import { edBar, item } from './editorBar';
import { netName } from './posts';
import { netsText, videoLeaves, videoRoutes, whenGroup, whenMenu, type Moment } from './when';
import { checksGroup, howBox, type Check } from './publishTab';
import { musicGroup, type MusicTarget } from './musicPick';
import { VIDEO_NETS } from './kinds';
import { counter, sceneLevel, wholeLevel } from './atelierLevels';
import { editModes, pubHead } from './editorScope';
import { coverGroup } from './atelierCover';
import { modelBar, modelWhole } from './atelierModel';

/** Les morceaux de l'Atelier en HTML : la liste des vidéos, et l'espace de travail d'une vidéo. */

export type SideTab = 'scenes' | 'style' | 'texts';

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
  <div class="atelier-work ${talkClass()}" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="atelier-bar"></div>
    <div class="atelier-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation de la vidéo">${talkClose}<div id="atelier-chat-note"></div></section>
      ${chatHandle}
      <section class="atelier-stage" aria-label="Aperçu">${starfield(40, 3)}
        <div class="stage-box" id="atelier-stage-box"><span class="cs-scope-tag" id="ve-scope-tag" hidden></span>
          <div class="stage-frame" id="atelier-frame">
            <div class="stage-player" id="atelier-player"></div>
            <div class="stage-pins" id="atelier-pins" title="Clique sur la vidéo à l'arrêt pour commenter cet endroit"></div>
            <div class="stage-vedit" id="atelier-vedit" aria-label="Mise en page : clique un élément, glisse-le, tire ses poignées"></div>
            <div class="stage-crop" id="atelier-crop" aria-label="Recadrer : glisse l’image, molette pour grossir"></div>
            <button class="small stage-crop-btn" id="atelier-crop-btn" data-crop-toggle hidden title="Déplacer et grossir le visuel dans l’écran">${icon('crop', 13)} Recadrer</button>
            <div class="stage-message" id="atelier-message"></div>
          </div>
        </div>
        <div class="transport" id="atelier-transport"></div>
        <div class="notes" id="atelier-notes"></div>
      </section>
      ${sideHandle}
      <aside class="atelier-side" id="atelier-side" aria-label="Scènes, textes et visuels"></aside>
    </div>
    ${askBar('video', p.color)}
  </div>`;

/** Étape d'une vidéo : sa version en cours attend ta validation ; sinon, là où en est son post du calendrier. */
export const videoStep = (d: Detail) =>
  d.postId && d.inSync && !d.awaiting
    ? d.status === 'published' ? 'publie' as const : d.status === 'failed' ? 'echec' as const : d.status === 'stock' ? 'stock' as const : 'programme' as const
  : d.postId || (d.post?.hook && d.post.scenes.length) ? 'valider' as const
  : 'brouillon' as const;

/** Déjà sortie, et changée depuis : validée, cette version part à son tour. */
const again = (d: Detail) => d.status === 'published' && !d.inSync;

/** Le moment de la vidéo (when.ts). Là où l'app publie seule, elle a sa place dans la file d'attente. */
export function videoMoment(p: Project, d: Detail): Moment {
  const live = !!d.postId && d.inSync && !d.awaiting;
  const state = !live ? 'open' : d.status === 'published' ? 'done' : 'validated';
  const queue = p.validation === 'auto';
  return {
    gameId: p.id, id: d.id, format: 'video', state,
    when: state === 'open' ? d.when : d.status === 'stock' ? 'stock' : queue && d.status === 'planned' && !d.when ? null : (d.slot ?? d.when),
    free: d.free, last: queue ? d.last : null, queue,
    place: state === 'open' && queue && d.postId && !d.awaiting && !again(d) && !d.when ? d.slot : undefined,
    missed: d.missed, outside: d.outside,
    ...videoLeaves(p), back: !queue,
  };
}

/** La barre de la vidéo : versions, actions, et « Valider ▾ », le même que pour les autres formats (when.ts). */
export const barView = (p: Project, d: Detail, confirmRemove: boolean) => {
  if (d.model) return modelBar(d);
  const post = d.post;
  const versions = d.versions
    .slice()
    .reverse()
    .map((v) => `<option value="${v.n}" ${v.n === d.current ? 'selected' : ''}>v${v.n} · ${v.by === 'claude' ? 'Iris' : v.by === 'toi' ? 'toi' : 'calendrier'} · ${esc(dateShort(v.at))}${v.label ? ` · ${esc(v.label)}` : ''}${v.state === 'published' ? ' · ✓ publiée' : v.state === 'validated' ? ' · ✓ validée' : ''}</option>`)
    .join('');
  const ready = !!post && !d.problems.length && !d.previewError;
  const blocked = d.problems.length || d.previewError
    ? `<span class="ed-blocked">${d.problems.length || 1} point${d.problems.length > 1 ? 's' : ''} à régler d’abord : <button class="link-btn" data-side-tab="texts">voir Publication</button></span>`
    : '';
  const validate = whenMenu(videoMoment(p, d), { empty: !post, off: !ready, note: blocked });
  const step = videoStep(d);
  return edBar({
    back: 'data-atelier-back',
    titleAttr: null,
    title: post?.hook ? hookHtml(post.hook) : '<span class="muted">Nouvelle vidéo</span>',
    format: 'video',
    nets: p.platforms.filter((n) => VIDEO_NETS.has(n)),
    step,
    stepDetail: d.awaiting ? 'proposée' : d.postId && !d.inSync ? 'nouvelle version' : d.slot && (step === 'programme' || step === 'publie') ? `${d.outside ? `dans ${netsText(videoMoment(p, d).nets)} · ` : ''}${dateShort(d.slot)}` : '',
    versions: d.versions.length ? `<select class="version-select" data-atelier-version title="Choisis une version pour y aller. Rien ne s’ajoute à la liste tant que tu ne changes rien.">${d.current === null ? '<option selected>Version en cours</option>' : ''}${versions}</select>` : '',
    story: d.postId || d.publishedPost
      ? `data-story-from="${esc(`${p.id}|video:${p.id}/${d.postId ?? d.publishedPost}`)}" title="Une story Instagram avec la vidéo du calendrier, telle qu’elle est montée (60 s au plus) : elle s’ouvre à côté, à retoucher puis valider"`
      : 'disabled title="Mets d’abord la vidéo au calendrier (Valider) : la story reprend sa vidéo montée"',
    more: `${d.postId && d.inSync ? item(`data-video-download="${esc(d.postId)}"`, 'download', 'Télécharger la vidéo') : ''}
      ${d.postId && d.inSync && !d.awaiting ? item(`data-stock-phone="${esc(`${p.id}|${d.postId}`)}"`, 'phone', d.phone ? 'Renvoyer sur le téléphone' : 'Envoyer sur le téléphone') : ''}
      ${d.postId ? item('data-go="planning"', 'calendar', 'Voir dans le Planning') : ''}
      ${step === 'publie' ? '' : item('data-atelier-remove', 'trash', again(d)
        ? confirmRemove ? 'Vraiment l’abandonner ? (la vidéo publiée reste)' : 'Abandonner cette nouvelle version'
        : confirmRemove ? `Vraiment retirer ?${d.postId ? ' Elle ne partira pas' : ''} (corbeille)` : 'Retirer des contenus', 'danger')}`,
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
      const html = `<button class="seg" data-seek="${start + showOffset(i, s.f, s.label === 'Fin')}" data-ve-go="${s.label === 'Fin' ? 'end' : i}" style="flex:${s.f}" title="${s.label === 'Fin' ? 'Écran de fin' : `Scène ${s.label}`}">${s.label}</button>`;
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
      ${open.length ? `<button class="primary small" data-notes-send>${icon('send', 13)} Envoyer à Iris</button>` : ''}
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
  const at = d.slot ? dateShort(d.slot) : '';
  const note = d.status === 'published' && d.inSync ? 'La modifier en fait une nouvelle version, à valider, qui part à son tour.'
    : again(d) ? `Nouvelle version d’une vidéo publiée${d.published ? ` le ${dateShort(d.published)}` : ''} : une fois validée, elle part à son tour. Ce qui est en ligne ne change pas.`
    : d.awaiting ? 'Proposée, pas encore validée : rien ne part sans ton accord.'
    : d.postId && !d.inSync && d.status !== 'stock' ? `Nouvelle version, pas encore validée : c’est celle d’avant qui part${at ? ` le ${at}` : ' à son créneau'}. Validée, celle-ci prend sa place.`
    : '';
  const routes = videoRoutes(p);
  return `
    <div class="pub-group"><span class="new-label">Où</span><div class="pub-nets">${nets.map((n) => `<span class="chip">${esc(netName(n))}</span>`).join('') || '<span class="muted small-text">Aucun réseau vidéo choisi dans les réglages du projet.</span>'}</div></div>
    ${whenGroup(videoMoment(p, d), note)}
    <div class="pub-group"><span class="new-label">Texte</span>
      <label>Légende ${counter(post.caption, 700)}<textarea rows="6" data-post-field="caption">${esc(post.caption)}</textarea></label>
      <label>Titre YouTube ${counter(post.youtubeTitle, 90)}<input data-post-field="youtubeTitle" value="${esc(post.youtubeTitle)}" /></label>
      <label>Question pour les commentaires<input data-post-field="question" value="${esc(post.question ?? '')}" /></label>
      <label>Hashtags (5 au plus)<input data-post-field="hashtags" value="${esc(post.hashtags.join(' '))}" placeholder="#exemple #autre" /></label>
      <p class="muted small-text">Les traductions des autres langues sont refaites toutes seules après un changement de texte.</p></div>
    ${nets.includes('instagram') ? coverGroup(p, d) : ''}
    ${musicGroup(videoMusic(p, d), { alone: false, done: d.status === 'published' && d.inSync })}
    <label>Pilier<select data-post-field="pillar">${list.map((x) => `<option value="${esc(x)}" ${x === post.pillar ? 'selected' : ''}>${esc(PILLAR_LABEL[x] ?? x)}</option>`).join('')}</select></label>
    ${routes.length ? howBox(routes.every((r) => r.iris), routes.map((r) => `<b>${esc(netName(r.net))}</b> : ${esc(r.text)}.`).join('<br>')) : ''}
    ${checksGroup(checks)}`;
};

export type SideOpts = {
  pillars: string[];
  /** Les modèles que la stratégie de contenu donne au pilier de la vidéo. */
  advised: string[];
  /** On écrit le nom d'un nouveau modèle. */
  naming: boolean;
};

export const sideView = (p: Project, d: Detail, tab: SideTab, opts: SideOpts) => {
  if (!d.post) {
    return `<div class="side-empty"><p>Pas encore de vidéo.</p><p class="muted">Décris-la à Iris dans la conversation : elle l’écrit, et l’aperçu apparaît au centre.</p></div>`;
  }
  // La vidéo d'exemple d'un modèle : pas de Publication, le niveau du haut est tout le modèle.
  if (d.model) return tab === 'style' ? sceneLevel(p, d) : modelWhole(p, d);
  const modes = editModes(tab === 'texts', 'data-side-tab', 'scenes', 'texts');
  if (tab === 'texts') return `${modes}<div class="ed-top">${pubHead({ label: 'Toute la vidéo', icon: 'clapper', attr: 'data-side-tab="scenes"' }, 'la vidéo')}</div><div class="side-body">${pubTab(p, d, opts.pillars)}</div>`;
  return `${modes}${tab === 'style' ? sceneLevel(p, d) : wholeLevel(p, d, opts.advised, opts.naming)}`;
};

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
    <p>${post ? `Dis à Iris ce qu’il faut changer dans « ${esc(plainHook(post.hook))} », ou commente la vidéo directement sur l’aperçu.` : 'Décris la vidéo que tu veux : Iris l’écrit avec les visuels de la médiathèque, et tu la vois tout de suite à côté.'}</p>
    ${talksView(talks)}
    <div class="suggestions">${ideas.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>`;
};
