import type { Project } from './api';
import type { CarouselDetail, Layout, SlideDesign } from './carouselApi';
import { C } from './carouselState';
import { dateShort, esc, fileUrl, shortDay } from './format';
import { icon } from './icons';
import { netName } from './posts';
import { refsField } from './slideRefs';
import { app } from './state';
import { MAX_SCREENS, isStory, stickerBox, storyEmptyChat, storyEmptyStage, storyPostTab, unitOf } from './storyView';

/** Les morceaux de l'Atelier des carrousels en HTML : la liste, la barre, la pellicule, le panneau de droite. */

export const RATIOS: [string, string][] = [['4:5', '4:5 · portrait (Instagram, LinkedIn)'], ['1:1', '1:1 · carré'], ['3:4', '3:4 · portrait haut'], ['9:16', '9:16 · plein écran (TikTok, story)']];
const MAX: Record<string, number> = { linkedin: 3000, x: 280, threads: 500, bluesky: 300, instagram: 2200, facebook: 63206, tiktok: 4000 };
export const BLOCK_LABEL: Record<string, string> = { kicker: 'surtitre', title: 'titre', text: 'texte', number: 'chiffre', image: 'image', sticker: 'sticker' };
const COLOR_LABEL: Record<string, string> = { clair: 'Clair', sombre: 'Sombre', vive: 'Couleur vive', accent: 'Mise en avant', encre: 'Encre', papier: 'Papier', blanc: 'Blanc' };

/** Le texte d'un bloc comme le rendu l'écrit : `**mot**` en couleur, retours à la ligne gardés. */
export const rich = (s: string) =>
  esc(s.trim())
    .split('**')
    .map((part, i) => (i % 2 ? `<mark>${part}</mark>` : part))
    .join('')
    .replace(/\n/g, '<br>');

export const layoutOf = (d: CarouselDetail, s: SlideDesign | undefined): Layout => d.layouts.find((l) => l.id === s?.layout) ?? d.layouts[1];

/** Où en est le carrousel, en quelques mots. */
export function stateLine(d: { status: string; auto: boolean; localDate: string | null; localTime: string | null }) {
  const at = d.localDate ? ` · ${shortDay(d.localDate)} ${d.localTime ?? ''}` : '';
  if (d.status === 'done') return { tone: 'pub', text: `Publié${at}` };
  if (d.status === 'ready') return { tone: 'prog', text: `${d.auto ? 'Part tout seul' : 'Validé'}${at}` };
  return { tone: 'plan', text: d.localDate ? `À valider${at}` : 'À valider · sans heure' };
}

// ---------------------------------------------------------------- espace de travail

/** Squelette posé une fois par carrousel ouvert : le chat y reste monté. */
export const workView = (p: Project) => `
  <div class="atelier-work cs-work" style="--project:${esc(p.color)}">
    <div class="atelier-bar" id="cs-bar"></div>
    <div class="atelier-cols">
      <section class="atelier-chat" id="atelier-chat" aria-label="Conversation du carrousel"><div id="atelier-chat-note"></div></section>
      <section class="atelier-stage cs-stage" aria-label="Diapositive">
        <div class="cs-tools" id="cs-tools"></div>
        <div class="stage-box" id="cs-box"><div class="cs-frame" id="cs-frame"></div></div>
        <p class="cs-hint" id="cs-hint"></p>
        <div class="cs-strip" id="cs-strip"></div>
      </section>
      <aside class="atelier-side" id="cs-side" aria-label="Mise en page, textes et images"></aside>
    </div>
  </div>`;

export function barView(p: Project, d: CarouselDetail) {
  const line = stateLine(d);
  const versions = d.versions
    .slice()
    .reverse()
    .map((v) => `<option value="${v.n}">v${v.n} · ${v.by === 'claude' ? 'Claude' : v.by === 'codex' ? 'Codex' : 'toi'} · ${esc(dateShort(v.at))}${v.label ? ` · ${esc(v.label)}` : ''}</option>`)
    .join('');
  const busy = (k: 'pdf' | 'png') => (C.exporting === k ? 'disabled' : '');
  const image = d.format === 'image';
  const story = isStory(d);
  const none = d.design.slides.length ? '' : 'disabled';
  const status =
    d.status === 'draft'
      ? `<button class="primary small" data-cs-validate ${d.slot && d.design.slides.length ? '' : 'disabled title="Choisis d’abord une heure (onglet Post)"'}>${icon('check', 14)} Valider</button>`
      : d.status === 'ready'
        ? '<button class="ghost small" data-cs-unvalidate>Remettre à relire</button>'
        : '';
  return `
    <button class="ghost small" data-cs-back title="Toutes les créations de l'atelier">${icon('left', 15)} Atelier</button>
    <span class="project-dot"></span>
    <h1 class="atelier-title">${esc(d.title)}</h1>
    <span class="badge t-${line.tone}">${esc(netName(d.channel))} · ${esc(line.text)}</span>
    ${d.versions.length > 1 ? `<select class="version-select" data-cs-version title="Revenir à une version (la version actuelle reste dans la liste)"><option selected>Versions…</option>${versions}</select>` : ''}
    <span class="bar-spacer"></span>
    <button class="ghost icon-btn" data-cs-undo title="Annuler (⌘Z)" ${C.undo.length ? '' : 'disabled'}>${icon('back', 15)}</button>
    <button class="ghost icon-btn" data-cs-redo title="Rétablir (⇧⌘Z)" ${C.redo.length ? '' : 'disabled'}>${icon('redo', 15)}</button>
    ${image || story ? '' : `<button class="small" data-cs-export="pdf" ${busy('pdf')} ${none} title="Un PDF, le format des carrousels LinkedIn">${icon('download', 13)} ${C.exporting === 'pdf' ? 'PDF…' : 'PDF'}</button>`}
    <button class="small" data-cs-export="png" ${busy('png')} ${none} title="${image ? 'L’image du post, en PNG' : story ? 'Une image PNG par écran, sans les stickers (à poser dans Instagram)' : 'Une image PNG par diapositive (Instagram, TikTok)'}">${icon('image', 13)} ${C.exporting === 'png' ? 'Image…' : image ? 'Image' : 'Images'}</button>
    ${status}
    <button class="${C.confirmRemove ? 'danger small' : 'ghost icon-btn'}" data-cs-remove title="Mettre ${image ? 'le post' : story ? 'la story' : 'le carrousel'} à la corbeille">${icon('trash', 15)}${C.confirmRemove ? ' Supprimer ?' : ''}</button>
    <span class="muted bar-project">${esc(p.name)}</span>`;
}

export function toolsView(d: CarouselDetail) {
  const n = d.design.slides.length;
  const i = Math.min(C.slide, Math.max(0, n - 1));
  const lay = n ? layoutOf(d, d.design.slides[i]) : null;
  const comment = `<button class="small ${C.commenting ? 'on' : ''}" data-cs-comment ${n ? '' : 'disabled'} title="Clique ensuite sur ${d.format === 'image' ? 'l’image' : 'la diapositive'} : ton retour part dans le message à Claude">${icon('notePlus', 13)} Commenter</button>`;
  if (d.format === 'image' && n <= 1)
    return `<span class="cs-count">Post image${lay ? ` · ${esc(lay.label)}` : ''}</span><span class="bar-spacer"></span><span class="cs-over" id="cs-over"></span>${comment}`;
  return `
    <button class="icon-btn" data-cs-go="${i - 1}" ${i > 0 ? '' : 'disabled'} aria-label="Diapositive précédente">${icon('left', 14)}</button>
    <span class="cs-count">${n ? `${unitOf(d)} ${i + 1} / ${n} · ${esc(lay!.label)}` : isStory(d) ? 'Pas encore d’écran' : 'Pas encore de diapositive'}</span>
    <button class="icon-btn" data-cs-go="${i + 1}" ${i < n - 1 ? '' : 'disabled'} aria-label="Diapositive suivante">${icon('right', 14)}</button>
    <span class="bar-spacer"></span>
    <span class="cs-over" id="cs-over"></span>
    <button class="small ${C.commenting ? 'on' : ''}" data-cs-comment ${n ? '' : 'disabled'} title="Clique ensuite sur ${isStory(d) ? 'l’écran' : 'la diapositive'} : ton retour part dans le message à Claude">${icon('notePlus', 13)} Commenter</button>`;
}

export function stripView(d: CarouselDetail) {
  if (d.format === 'image' && d.design.slides.length <= 1) return '';
  const k = 64 / d.width;
  const thumbs = d.slides
    .map(
      (html, i) => `<div class="cs-thumb ${i === C.slide ? 'on' : ''}" data-cs-go="${i}" draggable="true" data-cs-drag="${i}" title="${unitOf(d)} ${i + 1} · glisse pour ${isStory(d) ? 'le' : 'la'} déplacer">
        <span class="cs-mini" style="width:${Math.round(d.width * k)}px;height:${Math.round(d.height * k)}px"><span class="cs-scale" style="--k:${k};transform:scale(${k})">${html}</span></span>
        <span class="cs-thumb-n">${i + 1}</span>
        ${d.problems.some((p) => p.slide === i) ? `<span class="cs-thumb-warn" title="${esc(d.problems.filter((p) => p.slide === i).map((p) => p.text).join(' · '))}">${icon('alert', 11)}</span>` : ''}
      </div>`,
    )
    .join('');
  const full = d.format === 'image' || (isStory(d) && d.design.slides.length >= MAX_SCREENS);
  return `${thumbs}${full ? '' : `<button class="cs-add" data-cs-add title="Ajouter ${isStory(d) ? 'un écran après celui-ci' : 'une diapositive après celle-ci'}">${icon('plus', 18)}</button>`}`;
}

export const emptyStage = (d: CarouselDetail) => isStory(d) ? storyEmptyStage() : `<div class="cs-empty">
    <p>Décris le carrousel à Claude dans la conversation : il le monte ici, diapositive par diapositive, aux couleurs du projet.</p>
    <button class="small" data-cs-add>${icon('plus', 13)} Ou ajoute une diapositive toi-même</button>
  </div>`;

export const pinForm = (x: number, y: number) => `<form class="pin-form cs-pin-form ${x > 0.6 ? 'flip' : ''}" data-cs-pin-form style="left:${x * 100}%;top:${y * 100}%">
    <textarea data-cs-pin-text rows="3" placeholder="Ton retour pour Claude sur cet endroit…"></textarea>
    <div class="row"><button class="primary small" type="submit">Ajouter au message</button><button class="ghost small" type="button" data-cs-pin-cancel>Annuler</button></div>
  </form><span class="pin new" style="left:${x * 100}%;top:${y * 100}%">+</span>`;

export const emptyChat = (d: CarouselDetail) => {
  if (isStory(d)) return storyEmptyChat(d);
  if (d.format === 'image') {
    const ideas = ['Propose-moi une image pour cette semaine, d’après la stratégie de contenu', 'Choisis la meilleure capture de la médiathèque et écris la légende', 'Une citation forte sur fond aux couleurs du projet'];
    return `<div class="chat-empty"><p>Décris le post image que tu veux : Claude choisit ou fait dessiner l’image, écrit la légende, et tu les vois tout de suite à côté.</p>
      <div class="suggestions">${ideas.map((x) => `<button class="suggestion" data-suggest="${esc(x)}">${esc(x)}</button>`).join('')}</div></div>`;
  }
  const ideas = d.design.slides.length
    ? ['Rends la couverture plus accrocheuse : propose 3 accroches', 'Raccourcis les textes : 25 mots au plus par diapositive', 'Varie les mises en page et mets des images de la médiathèque']
    : ['Propose-moi un carrousel pour cette semaine, d’après la stratégie de contenu', 'Un carrousel « 5 choses à savoir » sur le projet', 'Un carrousel qui raconte une coulisse du projet'];
  return `<div class="chat-empty">
    <p>${d.design.slides.length ? 'Dis à Claude ce qu’il faut changer, ou commente directement une diapositive. Tu peux aussi tout retoucher à la souris.' : 'Décris le carrousel que tu veux : Claude écrit les diapositives et la légende, et tu les vois tout de suite à côté.'}</p>
    <div class="suggestions">${ideas.map((s) => `<button class="suggestion" data-suggest="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  </div>`;
};

// ---------------------------------------------------------------- panneau de droite

const tabs = (d: CarouselDetail) =>
  `<div class="side-tabs">${(
    [
      ['slide', unitOf(d)],
      ['post', 'Post'],
      ['media', 'Images'],
    ] as const
  )
    .map(([k, l]) => `<button class="side-tab ${C.tab === k ? 'active' : ''}" data-cs-tab="${k}">${l}</button>`)
    .join('')}</div>`;

/** Petit croquis d'une mise en page, pour la choisir. */
const sketch = (l: Layout) => {
  const parts: Record<string, string> = {
    couverture: '<i class="sk-fill dark"></i><i class="sk-line w70 low"></i><i class="sk-line w50 low2"></i>',
    texte: '<i class="sk-line w40 mid0"></i><i class="sk-line w80 mid"></i><i class="sk-line w60 mid2"></i>',
    'image-haut': '<i class="sk-img"></i><i class="sk-line w70 low"></i><i class="sk-line w50 low2"></i>',
    'plein-cadre': '<i class="sk-fill pic"></i><i class="sk-line w70 low light"></i><i class="sk-line w50 low2 light"></i>',
    photo: '<i class="sk-fill pic"></i>',
    chiffre: '<i class="sk-num">27</i><i class="sk-line w60 low"></i>',
    citation: '<i class="sk-quote">“</i><i class="sk-line w80 mid"></i><i class="sk-line w40 mid2"></i>',
    liste: '<i class="sk-dot d1"></i><i class="sk-dot d2"></i><i class="sk-dot d3"></i>',
    fin: '<i class="sk-logo"></i><i class="sk-line w60 c low"></i>',
  };
  return `<span class="cs-sketch">${parts[l.id] ?? ''}</span>`;
};

const field = (name: string, label: string, value: string, rows: number) =>
  rows > 1
    ? `<label>${label}<textarea data-cs-field="${name}" rows="${rows}">${esc(value)}</textarea></label>`
    : `<label>${label}<input data-cs-field="${name}" value="${esc(value)}" /></label>`;

/** Placer le bloc par rapport à la diapositive (ses marges), pas seulement son texte dans son cadre. */
const PLACES = [
  [
    ['left', 'placeLeft', 'Contre la marge gauche de la diapositive'],
    ['center', 'placeCenter', 'Centré dans la largeur de la diapositive'],
    ['right', 'placeRight', 'Contre la marge droite de la diapositive'],
  ],
  [
    ['top', 'placeTop', 'Contre la marge du haut'],
    ['middle', 'placeMiddle', 'Centré dans la hauteur de la diapositive'],
    ['bottom', 'placeBottom', 'Contre la marge du bas, au-dessus du pied de page'],
  ],
] as const;

function blockBox(d: CarouselDetail, s: SlideDesign, sizeNow: number | null) {
  const b = C.block;
  if (!b) return '';
  const e = s.edits?.[b] ?? {};
  const text = b !== 'image' && b !== 'sticker';
  const size = Math.round(e.size ?? sizeNow ?? 0);
  return `<div class="cs-group cs-blockbox"><span class="cs-label">Bloc choisi : ${esc(BLOCK_LABEL[b] ?? b)}</span>
    ${
      text
        ? `<div class="cs-row"><span class="cs-sub">Taille</span>
        <button class="icon-btn" data-cs-size="-4" aria-label="Plus petit">${icon('minus', 13)}</button>
        <input type="range" min="16" max="320" step="2" value="${size}" data-cs-size-range aria-label="Taille du texte" />
        <button class="icon-btn" data-cs-size="4" aria-label="Plus grand">${icon('plus', 13)}</button><span class="cs-mono">${size} px</span></div>
      <div class="cs-row"><span class="cs-sub">Texte</span>${(
        [
          ['left', 'alignLeft', 'Texte aligné à gauche dans son cadre'],
          ['center', 'alignCenter', 'Texte centré dans son cadre'],
          ['right', 'alignRight', 'Texte aligné à droite dans son cadre'],
        ] as const
      )
        .map(([a, ic, t]) => `<button class="icon-btn ${(e.align ?? '') === a ? 'on' : ''}" data-cs-align="${a}" title="${t}" aria-label="${t}">${icon(ic, 14)}</button>`)
        .join('')}</div>
      <div class="cs-row"><span class="cs-sub">Couleur</span><button class="cs-swatch auto ${e.color ? '' : 'on'}" data-cs-color="" title="Celle de la mise en page">A</button>${d.colors
        .map(([n, c]) => `<button class="cs-swatch ${e.color === n ? 'on' : ''}" style="--c:${esc(c)}" data-cs-color="${esc(n)}" title="${esc(COLOR_LABEL[n] ?? n)}"></button>`)
        .join('')}</div>`
        : ''
    }
    <div class="cs-row"><span class="cs-sub">Sur la diapo</span>${PLACES.map((g) => `<span class="cs-btns">${g.map(([w, ic, t]) => `<button class="icon-btn" data-cs-place="${w}" title="${t}" aria-label="${t}">${icon(ic, 14)}</button>`).join('')}</span>`).join('')}</div>
    ${Object.keys(e).length ? `<button class="ghost small" data-cs-unplace>${icon('undo', 13)} Remettre ce bloc comme la mise en page</button>` : '<p class="muted small-text">Glisse le bloc pour le déplacer (il s’aimante au centre et aux marges, ⌥ pour l’en empêcher), tire la poignée bleue pour l’agrandir.</p>'}
  </div>`;
}

function imageBox(p: Project, d: CarouselDetail, s: SlideDesign) {
  const lay = layoutOf(d, s);
  if (!lay.blocks.includes('image') && s.background !== 'image') return '';
  const picture = d.pictures[C.slide];
  const key = `${d.gameId}|${d.id}|${C.slide}`;
  const busy = C.drawing.has(key);
  const focus = s.focus ?? [50, 50];
  return `<div class="cs-group"><span class="cs-label">Image</span>
    <div class="cs-imgrow"><span class="cs-imgthumb">${picture ? `<img src="${fileUrl(picture)}" alt="" />` : icon('image', 18)}</span>
      <span class="cs-imgacts"><button class="small" data-cs-tab="media">${picture ? 'Changer' : 'Choisir'} dans la médiathèque</button>
      ${s.image ? `<button class="ghost small" data-cs-noimage>Retirer</button>` : ''}</span></div>
    ${
      picture
        ? `<div class="cs-row"><span class="cs-sub">Cadre</span><button class="small ${s.fit === 'contain' ? '' : 'on'}" data-cs-fit="cover">Remplir</button><button class="small ${s.fit === 'contain' ? 'on' : ''}" data-cs-fit="contain">Image entière</button></div>
      <label class="cs-range">Cadrage horizontal<input type="range" min="0" max="100" value="${focus[0]}" data-cs-focus="0" /></label>
      <label class="cs-range">Cadrage vertical<input type="range" min="0" max="100" value="${focus[1]}" data-cs-focus="1" /></label>`
        : ''
    }
    ${app.health?.codex ? `<form class="cs-draw" data-cs-draw="${esc(key)}">
      <span class="cs-sub">Faire dessiner par Codex</span>
      <textarea name="wish" rows="2" placeholder="Ce que l’image montre : un bureau en désordre la nuit, vu de dessus…" ${busy ? 'disabled' : ''}>${esc(s.imagePrompt ?? '')}</textarea>
      ${refsField(p, key, busy)}
      <button class="small" type="submit" ${busy ? 'disabled' : ''}>${icon('sparkles', 13)} ${busy ? 'Codex dessine… (30 s à 3 min)' : s.image ? 'Redessiner avec Codex' : 'Dessiner avec Codex'}</button>
    </form>` : '<p class="muted small-text">Pour faire dessiner une image, installe Codex dans le Terminal : <code>npm install -g @openai/codex</code>, puis <code>codex login</code>.</p>'}
  </div>`;
}

function slideTab(p: Project, d: CarouselDetail, sizeNow: number | null) {
  const s = d.design.slides[C.slide];
  if (!s)
    return isStory(d)
      ? `<div class="side-empty"><p class="muted">Pas encore d’écran.</p><button class="small" data-cs-add>${icon('plus', 13)} Ajouter un écran</button></div>`
      : `<div class="side-empty"><p class="muted">Pas encore de diapositive.</p><button class="small" data-cs-add>${icon('plus', 13)} Ajouter une diapositive</button></div>`;
  const lay = layoutOf(d, s);
  const bg = s.background ?? '';
  const fields = lay.blocks
    .filter((b) => b !== 'image')
    .map((b) =>
      b === 'kicker' ? field('kicker', 'Surtitre', s.kicker ?? '', 1)
      : b === 'number' ? field('number', 'Chiffre', s.number ?? '', 1)
      : b === 'title' ? field('title', lay.id === 'citation' ? 'Citation' : 'Titre', s.title ?? '', 2)
      : field('text', lay.id === 'liste' ? 'Points (un par ligne)' : lay.id === 'citation' ? 'Auteur' : 'Texte', s.text ?? '', lay.id === 'liste' ? 5 : 4),
    )
    .join('');
  const n = d.design.slides.length;
  return `<div class="side-body">
    ${blockBox(d, s, sizeNow)}
    <div class="cs-group"><span class="cs-label">Mise en page</span>
      <div class="cs-layouts">${d.layouts.map((l) => `<button class="cs-layout ${l.id === lay.id ? 'on' : ''}" data-cs-layout="${l.id}" title="${esc(`${l.role} : ${l.hint}`)}">${sketch(l)}<span>${esc(l.label)}</span></button>`).join('')}</div>
    </div>
    <div class="cs-group"><span class="cs-label">Fond</span>
      <div class="cs-row"><button class="cs-swatch auto ${bg ? '' : 'on'}" data-cs-bg="" title="Celui de la mise en page">A</button>${d.backgrounds
        .map(([name, c]) => `<button class="cs-swatch ${bg === name ? 'on' : ''}" style="--c:${esc(c)}" data-cs-bg="${esc(name)}" title="${esc(COLOR_LABEL[name] ?? name)}"></button>`)
        .join('')}<button class="small ${bg === 'image' ? 'on' : ''}" data-cs-bg="image" ${s.image ? '' : 'disabled title="Choisis d’abord une image"'}>${icon('image', 13)} Image</button></div>
    </div>
    ${fields ? `<div class="cs-group cs-fields"><span class="cs-label">Textes</span>${fields}
      <p class="muted small-text">**mot** met un mot en couleur · double-clic sur la diapositive pour écrire dessus.</p></div>` : ''}
    ${imageBox(p, d, s)}
    ${isStory(d) ? stickerBox(d, s) : ''}
    ${d.format === 'image' && n <= 1 ? '' : `<div class="cs-group"><span class="cs-label">${unitOf(d)} ${C.slide + 1}</span>
      <div class="cs-row wrap">
        <button class="small" data-cs-move="-1" ${C.slide > 0 ? '' : 'disabled'}>${icon('left', 13)} Avant</button>
        <button class="small" data-cs-move="1" ${C.slide < n - 1 ? '' : 'disabled'}>Après ${icon('right', 13)}</button>
        ${d.format === 'image' || (isStory(d) && n >= MAX_SCREENS) ? '' : `<button class="small" data-cs-dup>${icon('duplicate', 13)} Dupliquer</button>`}
        <button class="ghost small danger" data-cs-delete>${icon('trash', 13)} Supprimer</button>
      </div>
    </div>`}
    ${s.edits && Object.keys(s.edits).length ? `<div class="cs-group"><button class="ghost small" data-cs-reset>${icon('undo', 13)} Remettre tous les blocs comme la mise en page</button></div>` : ''}
  </div>`;
}

type Check = { ok: boolean; label: string; text: string };

/** La légende, réseau par réseau (méthode social-content). */
function captionChecks(channel: string, text: string): Check[] {
  const n = [...text].length;
  const first = text.split('\n').find((l) => l.trim()) ?? '';
  const out: Check[] = [];
  if (MAX[channel]) out.push({ ok: n <= MAX[channel], label: 'Longueur', text: `${n.toLocaleString('fr-FR')} caractères sur ${MAX[channel].toLocaleString('fr-FR')}` });
  out.push({ ok: !/\*\*|^#+ /m.test(text), label: 'Texte brut', text: `${netName(channel)} n’affiche pas le Markdown` });
  if (channel === 'instagram') {
    out.push({ ok: [...first].length <= 125, label: 'Accroche', text: 'la première ligne tient avant « plus » (125 caractères)' });
    const tags = (text.match(/#[\p{L}\d_]+/gu) ?? []).length;
    out.push({ ok: tags >= 5 && tags <= 15, label: 'Hashtags', text: `${tags} hashtag${tags > 1 ? 's' : ''}, 5 à 15 conseillés` });
  }
  if (channel === 'linkedin') {
    const hook = text.split('\n').filter((l) => l.trim()).slice(0, 2).join('\n');
    out.push({ ok: [...hook].length <= 210, label: 'Accroche', text: 'les 2 premières lignes tiennent avant « voir plus » (210 caractères)' });
    out.push({ ok: !/https?:\/\//.test(text), label: 'Lien', text: 'aucun lien dans le post : il va en premier commentaire' });
  }
  return out;
}

function postTab(d: CarouselDetail, caption: string, videoProject: boolean) {
  if (isStory(d)) return storyPostTab(d);
  const slot = d.localDate && !d.planned ? `${d.localDate}T${d.localTime ?? '12:00'}` : '';
  const when = d.planned && d.localDate ? `Sans heure fixée, il part ${shortDay(d.localDate)} à ${d.localTime} (prochain créneau libre).` : videoProject ? 'Les créneaux du projet sont ceux des vidéos : choisis l’heure de ce carrousel.' : 'Vide : le prochain créneau libre du projet.';
  const max = MAX[d.channel];
  return `<div class="side-body">
    <label>Titre du post<input data-cs-set="title" value="${esc(d.title)}" /></label>
    <div class="cs-row two">
      <label>Réseau<select data-cs-set="channel">${d.networks.map((n) => `<option value="${esc(n)}" ${n === d.channel ? 'selected' : ''}>${esc(netName(n))}</option>`).join('')}</select></label>
      <label>Format<select data-cs-ratio>${RATIOS.map(([r, l]) => `<option value="${r}" ${r === d.design.ratio ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    </div>
    <label>Publication<input type="datetime-local" data-cs-set="slot" value="${esc(slot)}" ${d.status === 'done' ? 'disabled' : ''} /></label>
    <p class="muted small-text">${esc(when)}${d.status === 'ready' ? ' Validé : il garde cette heure.' : ''}</p>
    <label>Légende ${max ? `<span class="counter ${[...caption].length > max ? 'over' : ''}">${[...caption].length}/${max}</span>` : ''}
      <textarea data-cs-caption rows="9" placeholder="La légende du post : l’accroche, puis l’appel à l’action et les hashtags">${esc(caption)}</textarea></label>
    <div class="post-checks"><span class="new-label">Vérifié avant publication</span>
      ${captionChecks(d.channel, caption)
        .map((c) => `<span class="check-line ${c.ok ? 'ok' : 'ko'}">${icon(c.ok ? 'ok' : 'alert', 13)}<span><strong>${esc(c.label)}</strong> · ${esc(c.text)}</span></span>`)
        .join('')}
      ${d.problems.map((p) => `<span class="check-line ko">${icon('alert', 13)}<span>${p.slide !== null ? `<button class="link-btn" data-cs-go="${p.slide}">${esc(p.text)}</button>` : esc(p.text)}</span></span>`).join('')}
    </div>
  </div>`;
}

function mediaTab(p: Project, d: CarouselDetail) {
  const s = d.design.slides[C.slide];
  if (!s) return '<div class="side-empty"><p class="muted">Ajoute d’abord une diapositive.</p></div>';
  const items = p.media.filter((m) => !m.video && m.thumb);
  const q = C.filter.trim().toLowerCase();
  const shown = q ? items.filter((m) => m.id.includes(q) || m.description.toLowerCase().includes(q)) : items;
  return `<div class="side-body">
    <p class="muted small-text">L’image choisie va sur ${isStory(d) ? 'l’écran' : 'la diapositive'} ${C.slide + 1}${layoutOf(d, s).blocks.includes('image') ? '' : ' (elle passe en « Image en haut »)'}.</p>
    <div class="media-search">${icon('search', 14)}<input type="search" data-cs-filter placeholder="Chercher dans les descriptions" value="${esc(C.filter)}" /></div>
    <div class="pick-grid">${
      shown
        .map(
          (m) => `<button class="pick ${m.usable ? '' : 'off'} ${s.image === m.id ? 'on' : ''}" data-cs-use="${esc(m.id)}" title="${esc(m.description || m.id)}${m.usable ? '' : ' (exclu des vidéos)'}">
            <span class="atelier-thumb cs-pick-thumb"><img src="${fileUrl(m.thumb)}" alt="" loading="lazy" /></span><span class="pick-text">${esc(m.description || m.id)}</span></button>`,
        )
        .join('') || '<p class="muted">Pas de visuel : ajoute des fichiers dans la médiathèque du projet.</p>'
    }</div>
  </div>`;
}

export function sideView(p: Project, d: CarouselDetail, caption: string, sizeNow: number | null, videoProject: boolean) {
  const body = C.tab === 'post' ? postTab(d, caption, videoProject) : C.tab === 'media' ? mediaTab(p, d) : slideTab(p, d, sizeNow);
  const error = d.error ? `<div class="problems"><strong>${icon('alert', 13)} La maquette écrite ne se lit pas</strong><span>${esc(d.error)}</span><span>L’aperçu montre la dernière version gardée.</span></div>` : '';
  return `${tabs(d)}${error}${body}`;
}
