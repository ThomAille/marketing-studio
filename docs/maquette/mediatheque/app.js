/*
 * Maquette de la médiathèque repensée : des dossiers qui ressemblent à des livres, une grille qui garde le
 * format de chaque image, la fiche d'un visuel dans un panneau, le rangement par glisser-déposer.
 * Routes : #/tous, #/d/<dossier>, #/sans ; « …/notes » ouvre le tiroir « Ce qui change ».
 */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fold = (s) => String(s).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const { folders: F, visuals: V, src } = window.MEDIA;
const S = { view: 'tous', folder: null, q: '', filter: 'tout', tag: null, sel: new Set(), last: null, open: null, zones: false, editDesc: false, editNote: false, newFolder: false, pop: null, drawer: false, drag: null, scanning: new Set(), over: false };

const KIND = { couverture: 'Couverture', double: 'Double page', illustration: 'Illustration', photo: 'Photo', clip: 'Clip vidéo' };
const FILTERS = [['tout', 'Tout'], ['illus', 'Illustrations'], ['photo', 'Photos'], ['clip', 'Clips'], ['libre', 'Pas encore utilisés']];
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;
const folderOf = (id) => F.find((f) => f.id === id);
const inFolder = (id) => V.filter((v) => v.f === id);
const coverOf = (id) => inFolder(id).find((v) => v.kind === 'couverture') || inFolder(id)[0];

// ---------------------------------------------------------------- ce qui est affiché
const scope = () => (S.view === 'tous' ? V : S.view === 'sans' ? V.filter((v) => !v.f) : inFolder(S.folder));
function shown() {
  const words = fold(S.q).split(/\s+/).filter(Boolean);
  return scope().filter((v) => {
    if (S.filter === 'illus' && !['couverture', 'double', 'illustration'].includes(v.kind)) return false;
    if (S.filter === 'photo' && v.kind !== 'photo') return false;
    if (S.filter === 'clip' && v.kind !== 'clip') return false;
    if (S.filter === 'libre' && v.used) return false;
    if (S.tag && !v.tags.includes(S.tag)) return false;
    const key = fold([v.desc, KIND[v.kind], ...v.tags, folderOf(v.f)?.name ?? ''].join(' '));
    return words.every((w) => key.includes(w));
  });
}

// ---------------------------------------------------------------- coque
function rail() {
  return `<nav class="rail"><span class="logo">${ic('play', 16)}</span>
    <button class="rail-btn" title="Aujourd’hui">${ic('inbox', 19)}<span class="badge">2</span></button>
    <button class="rail-btn" title="Planning">${ic('calendar', 19)}</button>
    <button class="rail-btn" title="Claude">${ic('sparkles', 19)}</button>
    <span class="rail-sep"></span><button class="rail-proj on" style="--pc:#c2410c">AJ</button>
    <button class="rail-add">${ic('plus', 16)}</button><span class="grow"></span>
    <button class="rail-btn">${ic('gear', 18)}</button></nav>`;
}

function side() {
  const nav = (icon, label, n = '') => `<button class="nav">${ic(icon, 16)}${label}${n}</button>`;
  const sub = (key, label, n, thumb) =>
    `<button class="nav sub ${(key === 'tous' && S.view === 'tous') || (key === 'sans' && S.view === 'sans') || (S.view === 'dossier' && S.folder === key) ? 'on' : ''}" data-go="${key === 'tous' ? '#/tous' : key === 'sans' ? '#/sans' : `#/d/${key}`}" ${key !== 'tous' ? `data-drop="${key}"` : ''}>${thumb}<span class="lbl">${esc(label)}</span><span class="n">${n}</span></button>`;
  const mini = (id) => { const c = coverOf(id); return c ? `<img class="mini" src="${src(c)}" alt="">` : `<span class="mini empty">${ic('folder', 11)}</span>`; };
  return `<aside class="side" style="--pc:#c2410c">
    <div class="side-head"><span class="av">AJ</span><div><strong>Albums jeunesse</strong><span>Activité · posts en français</span></div></div>
    ${nav('grid', 'Vue d’ensemble')}${nav('layers', 'Contenus', '<span class="n warn">2 à valider</span>')}${nav('target', 'Stratégie', '<span class="n">3/5</span>')}
    <button class="nav on" data-go="#/tous">${ic('image', 16)}Médiathèque<span class="n">${V.length}</span></button>
    <div class="subnav">
      ${sub('tous', 'Tous les visuels', V.length, `<span class="mini icon">${ic('grid', 11)}</span>`)}
      ${F.map((f) => sub(f.id, f.name, inFolder(f.id).length, mini(f.id))).join('')}
      ${sub('sans', 'Sans dossier', V.filter((v) => !v.f).length, `<span class="mini icon">${ic('inbox', 11)}</span>`)}
      <button class="nav sub add" data-act="new-folder">${ic('plus', 13)}<span class="lbl">Nouveau dossier</span></button>
    </div>
    ${nav('palette', 'Identité')}${nav('chart', 'Bilan')}${nav('sliders', 'Réglages du projet')}
    <span class="grow"></span><button class="side-foot">${ic('sparkles', 14)} Demander à Claude</button>
  </aside>`;
}

function topBar() {
  const here = S.view === 'tous' ? '' : S.view === 'sans' ? ' / <b>Sans dossier</b>' : ` / <b>${esc(folderOf(S.folder)?.name)}</b>`;
  return `<header class="top"><span class="crumb">Albums jeunesse / ${S.view === 'tous' ? '<b>Médiathèque</b>' : 'Médiathèque'}${here}</span><span class="sp"></span>
    <span class="auto-pill"><span class="okdot"></span><b>Automatique</b> · prochaine publication jeu. 18:00</span></header>`;
}

// ---------------------------------------------------------------- page
function toolbar() {
  const all = scope();
  const count = { tout: all.length, illus: all.filter((v) => ['couverture', 'double', 'illustration'].includes(v.kind)).length, photo: all.filter((v) => v.kind === 'photo').length, clip: all.filter((v) => v.kind === 'clip').length, libre: all.filter((v) => !v.used).length };
  const tags = [...new Set(all.flatMap((v) => v.tags))].sort((a, b) => all.filter((v) => v.tags.includes(b)).length - all.filter((v) => v.tags.includes(a)).length).slice(0, 7);
  return `<div class="mz-tools">
    <div class="mz-filters">${FILTERS.filter(([id]) => id === 'tout' || count[id]).map(([id, label]) => `<button class="chip ${S.filter === id ? 'on' : ''}" data-filter="${id}">${label} <span class="c">${count[id]}</span></button>`).join('')}
      <span class="mz-sep"></span>${tags.map((t) => `<button class="tagchip ${S.tag === t ? 'on' : ''}" data-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>
    <label class="mz-search">${ic('search', 14)}<input id="q" value="${esc(S.q)}" placeholder="Chercher un visuel" /></label>
  </div>`;
}

function shelf() {
  const books = F.map((f) => {
    const list = inFolder(f.id);
    const c = coverOf(f.id);
    const back = list.filter((v) => v !== c).slice(0, 2);
    const stack = c ? `${back.map((v, i) => `<img class="s s${i + 2}" src="${src(v)}" alt="">`).join('')}<img class="s s1" src="${src(c)}" alt="">` : `<span class="s s1 blank">${ic('image', 22)}<em>Vide</em></span>`;
    const used = list.reduce((n, v) => n + v.used, 0);
    return `<button class="book" data-go="#/d/${f.id}" data-drop="${f.id}">
      <span class="stack">${stack}</span>
      <span class="book-meta"><strong>${esc(f.name)}</strong><span class="muted">${list.length ? `${plural(list.length, 'visuel')}${used ? ` · dans ${plural(used, 'post')}` : ''}` : 'Pas encore de visuel'}</span>
        <span class="book-note ${f.note ? '' : 'none'}">${f.note ? esc(f.note) : `${ic('sparkles', 12)} Pas de note pour Claude`}</span></span>
    </button>`;
  }).join('');
  const add = S.newFolder
    ? `<form class="book book-new" data-form="folder"><strong>Nouveau dossier</strong>
        <input name="name" placeholder="Le titre du livre, la gamme, la série…" required autofocus />
        <textarea name="note" rows="3" placeholder="Pour Claude : de quoi il s’agit, pour qui, ce qu’il faut en dire."></textarea>
        <span class="row"><button class="btn sm primary">Créer</button><button type="button" class="btn sm quiet" data-act="cancel">Annuler</button></span></form>`
    : `<button class="book book-add" data-act="new-folder"><span class="stack">${ic('plus', 22)}</span><span class="book-meta"><strong>Nouveau dossier</strong><span class="muted">Un livre, une gamme, une série</span></span></button>`;
  return `<div class="shelf">${books}${add}</div>`;
}

function pageTous() {
  const waiting = V.filter((v) => v.waiting).length;
  return `<div class="ph"><div><p class="eyebrow">Albums jeunesse</p><h1>Médiathèque</h1>
      <p class="lead">${plural(V.length, 'visuel')}, rangés par livre. Claude lit le dossier de chaque visuel et sa note : il s’en sert pour le décrire et pour choisir les images des posts.</p></div>
      <button class="btn primary" data-act="drop">${ic('plus', 15)} Ajouter</button></div>
    <h2 class="mz-h">Dossiers <span class="c">${F.length}</span><span class="hint">Glisse des visuels sur un dossier pour les ranger.</span></h2>
    ${shelf()}
    <h2 class="mz-h">Tous les visuels <span class="c" id="count"></span>${waiting ? `<button class="btn sm quiet" data-go="#/sans">${ic('sparkles', 13)} ${plural(waiting, 'visuel')} attend${waiting > 1 ? 'ent' : ''} Claude</button>` : ''}</h2>
    ${toolbar()}<div class="jgrid" id="grid"></div>`;
}

function pageFolder() {
  const f = folderOf(S.folder);
  const list = inFolder(f.id);
  const c = coverOf(f.id);
  const used = list.reduce((n, v) => n + v.used, 0);
  const kinds = [['couverture', 'double', 'illustration'], ['photo'], ['clip']].map((k, i) => [list.filter((v) => k.includes(v.kind)).length, ['illustration', 'photo', 'clip'][i]]).filter(([n]) => n);
  const note = S.editNote
    ? `<form class="note-edit" data-form="note"><textarea name="note" rows="4">${esc(f.note)}</textarea><span class="row"><button class="btn sm primary">Enregistrer</button><button type="button" class="btn sm quiet" data-act="cancel">Annuler</button></span></form>`
    : f.note
      ? `<p>${esc(f.note)}</p>`
      : `<p class="muted">Dis à Claude ce que regroupe ce dossier (un livre, une gamme, une série), pour qui c’est, ce qu’il faut en dire : il s’en sert pour décrire les visuels et écrire les posts.</p>`;
  return `<section class="hb">
      <div class="hb-cover">${c ? `<img src="${src(c)}" alt=""><button class="btn sm hb-change">Changer la couverture</button>` : `<span class="blank">${ic('image', 28)}</span>`}</div>
      <div class="hb-main"><p class="eyebrow">Dossier · ${plural(list.length, 'visuel')}</p><h1>${esc(f.name)}</h1>
        <div class="note-card ${f.note ? '' : 'empty'}"><div class="note-h">${ic('sparkles', 13)} Ce que Claude sait de ce dossier${S.editNote ? '' : `<button class="btn sm quiet" data-act="edit-note">${f.note ? 'Modifier' : 'Écrire la note'}</button>`}</div>${note}</div>
        <div class="hb-stats">${kinds.map(([n, k]) => `<span>${plural(n, k)}</span>`).join('')}${used ? `<span>dans ${plural(used, 'post')}</span>` : ''}${list.length ? `<span>${list.filter((v) => !v.used).length} pas encore utilisés</span>` : ''}</div>
        <div class="row"><button class="btn primary" data-act="drop">${ic('plus', 15)} Ajouter dans ce dossier</button>
          ${list.length ? `<button class="btn" data-act="post-folder">${ic('sparkles', 14)} Créer un post avec ce dossier</button>` : ''}<button class="btn icon quiet" title="Renommer, supprimer">${ic('more', 16)}</button></div>
      </div></section>
    ${list.length ? `${toolbar()}<div class="jgrid" id="grid"></div>` : `<button class="dropzone" data-act="drop">${ic('image', 30)}<strong>Glisse ici les visuels de ce dossier</strong><span>Depuis le Finder, ou d’un autre dossier de la médiathèque. Claude les décrit en sachant qu’elles viennent de « ${esc(f.name)} ».</span></button>`}`;
}

function pageSans() {
  const waiting = V.filter((v) => v.waiting && !v.f);
  return `<div class="ph"><div><p class="eyebrow">Médiathèque</p><h1>Sans dossier</h1><p class="lead">Ce qui n’est rangé nulle part. Glisse chaque visuel sur son dossier, dans le menu.</p></div></div>
    ${waiting.length ? `<div class="waitbar">${ic('sparkles', 15)}<span><strong>${plural(waiting.length, 'visuel')} pas encore décrit${waiting.length > 1 ? 's' : ''}</strong> · une image de Codex et un fichier ajouté au dossier du projet</span><button class="btn sm primary" data-act="analyse">Faire regarder par Claude</button></div>` : ''}
    ${toolbar()}<div class="jgrid" id="grid"></div>`;
}

// ---------------------------------------------------------------- grille justifiée
function tile(v, w, h) {
  const scanning = S.scanning.has(v.id);
  const folder = S.view === 'tous' && v.f ? `<span class="t-folder">${esc(folderOf(v.f).name)}</span>` : '';
  return `<div class="tile ${S.sel.has(v.id) ? 'sel' : ''} ${S.open === v.id ? 'opened' : ''} ${v.waiting ? 'waiting' : ''} ${scanning ? 'scanning' : ''}" style="width:${w}px;height:${h}px" data-id="${v.id}" draggable="true">
    <img src="${src(v)}" alt="" draggable="false">
    <button class="tick" data-tick="${v.id}" title="Sélectionner">${ic('check', 12)}</button>
    ${v.kind === 'clip' && !scanning ? `<span class="clipb">${ic('play', 10)} 0:${String(v.duration).padStart(2, '0')}</span>` : ''}
    ${v.used ? `<span class="usedb" title="Dans ${plural(v.used, 'post')}">${ic('layers', 11)} ${v.used}</span>` : ''}
    ${scanning ? `<span class="scan"><i></i>Claude regarde…</span>` : v.waiting ? `<span class="waitb">${ic('sparkles', 11)} Pas encore décrit</span>` : `<span class="cap"><b>${KIND[v.kind]}${v.kind === 'clip' ? ` · 0:${v.duration}` : ''}</b>${folder}${v.tags.slice(0, 2).map((t) => `<em>#${esc(t)}</em>`).join('')}</span>`}
  </div>`;
}

function fillGrid() {
  const el = document.getElementById('grid');
  if (!el) return;
  const list = shown();
  const W = el.clientWidth, gap = 8, target = S.view === 'tous' ? 170 : 200;
  const rows = [];
  let row = [];
  let sum = 0;
  for (const v of list) {
    row.push(v);
    sum += v.ratio * target;
    if (sum + gap * (row.length - 1) >= W) {
      rows.push({ items: row, h: (W - gap * (row.length - 1)) / (sum / target) });
      row = [];
      sum = 0;
    }
  }
  if (row.length) rows.push({ items: row, h: target });
  el.innerHTML = rows.length
    ? rows.map((r) => `<div class="jrow">${r.items.map((v) => tile(v, Math.floor(v.ratio * r.h), Math.round(r.h))).join('')}</div>`).join('')
    : `<p class="mz-none">Aucun visuel ne correspond${S.q ? ` à « ${esc(S.q)} »` : ''}.</p>`;
  const c = document.getElementById('count');
  if (c) c.textContent = list.length === scope().length ? String(list.length) : `${list.length} sur ${scope().length}`;
}
