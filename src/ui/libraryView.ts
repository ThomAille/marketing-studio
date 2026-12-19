import type { Project } from './api';
import { clipTime, esc } from './format';
import { icon } from './icons';
import { ALL, NONE, L, coverOf, draft, entries, folderName, inFolder, openFolder, opened, plural, removable, scoped, searchKey, selection, type Entry, type LibraryFolder } from './library';
import { libraryPanel, removeNote } from './libraryPanel';

/**
 * La page Médiathèque : l'étagère des dossiers (« Tous »), un dossier ouvert avec sa couverture et sa
 * note, ou ce qui n'est rangé nulle part ; puis la grille justifiée, la barre de sélection et la fiche.
 */

/** Les filtres d'après le genre : leur nom, et le mot pour les compter. */
export const SORTS: Record<string, [string, string, string]> = {
  illustration: ['Illustrations', 'illustration', 'illustrations'],
  photo: ['Photos', 'photo', 'photos'],
  capture: ['Captures', 'capture', 'captures'],
  maquette: ['Maquettes', 'maquette', 'maquettes'],
  marketing: ['Visuels marketing', 'visuel marketing', 'visuels marketing'],
  asset: ['Éléments graphiques', 'élément graphique', 'éléments graphiques'],
  clip: ['Clips', 'clip', 'clips'],
  new: ['Pas encore décrits', 'pas encore décrit', 'pas encore décrits'],
};
const sortWord = (sort: string, n: number) => `${n} ${(SORTS[sort] ?? ['', sort, sort])[n > 1 ? 2 : 1]}`;

const busy = () => (L.busy ? 'disabled' : '');

// ---------------------------------------------------------------- menu du projet

/** Les dossiers sous « Médiathèque », dans le menu du projet : on y ouvre un dossier, on y glisse des visuels. */
export function librarySubnav(p: Project) {
  const list = entries(p);
  const open = openFolder(p);
  const mini = (f: LibraryFolder) => {
    const c = coverOf(list, f);
    return c?.img ? `<img class="lib-mini" src="${c.img}" alt="" />` : `<span class="lib-mini">${icon('folder', 11)}</span>`;
  };
  const sub = (id: string, label: string, n: number, thumb: string) =>
    `<button class="side-item lib-sub ${open === id ? 'active' : ''}" data-lib-open="${esc(id)}" ${id === ALL ? '' : `data-lib-drop="${esc(id)}"`}>${thumb}<span class="label">${esc(label)}</span><span class="count">${n}</span></button>`;
  return `<div class="lib-subnav">
    ${sub(ALL, 'Tous les visuels', list.length, `<span class="lib-mini icon">${icon('image', 12)}</span>`)}
    ${p.folders.map((f) => sub(f.id, f.name, inFolder(list, f.id).length, mini(f))).join('')}
    ${p.folders.length ? sub(NONE, 'Sans dossier', inFolder(list, NONE).length, `<span class="lib-mini icon">${icon('inbox', 12)}</span>`) : ''}
    <button class="side-item lib-sub add" data-lib-act="new-folder">${icon('plus', 12)}<span class="label">Nouveau dossier</span></button>
  </div>`;
}

// ---------------------------------------------------------------- étagère

function book(list: Entry[], f: LibraryFolder) {
  const inside = inFolder(list, f.id);
  const c = coverOf(list, f);
  const back = inside.filter((e) => e !== c && e.img).slice(0, 2);
  const stack = c?.img
    ? `${back.map((e, i) => `<img class="s s${i + 2}" src="${e.img}" alt="" loading="lazy" />`).join('')}<img class="s s1" src="${c.img}" alt="" loading="lazy" />`
    : `<span class="s s1 blank">${icon('image', 22)}<em>Vide</em></span>`;
  const used = inside.filter((e) => e.used).length;
  return `<button class="lib-book" data-lib-open="${esc(f.id)}" data-lib-drop="${esc(f.id)}">
    <span class="lib-stack">${stack}</span>
    <span class="lib-book-meta"><strong>${esc(f.name)}</strong>
      <span class="muted">${inside.length ? `${plural(inside.length, 'visuel')}${used ? ` · ${used} déjà utilisé${used > 1 ? 's' : ''}` : ''}` : 'Pas encore de visuel'}</span>
      <span class="lib-book-note ${f.note ? '' : 'none'}">${f.note ? esc(f.note) : `${icon('sparkles', 12)} Pas de note pour Iris`}</span></span>
  </button>`;
}

function shelf(p: Project, list: Entry[]) {
  const add = L.newFolder
    ? `<form class="lib-book lib-book-new" data-lib-form="folder"><strong>Nouveau dossier</strong>
        <input name="name" maxlength="60" required placeholder="Le titre du livre, la gamme, la série…" value="${esc(draft('folder-name'))}" data-lib-draft="folder-name" />
        <textarea name="note" rows="4" maxlength="1000" placeholder="Pour Iris : de quoi il s’agit, pour qui, ce qu’il faut en dire dans les posts." data-lib-draft="folder-note">${esc(draft('folder-note'))}</textarea>
        <span class="row"><button class="primary small" ${busy()}>Créer le dossier</button><button type="button" class="ghost small" data-lib-act="cancel">Annuler</button></span></form>`
    : `<button class="lib-book lib-book-add" data-lib-act="new-folder"><span class="lib-stack">${icon('plus', 22)}</span>
        <span class="lib-book-meta"><strong>Nouveau dossier</strong><span class="muted">Un livre, une gamme, une série…</span></span></button>`;
  return `<div class="lib-shelf">${p.folders.map((f) => book(list, f)).join('')}${add}</div>`;
}

// ---------------------------------------------------------------- grille

function tile(p: Project, e: Entry, shown: boolean, sel: Set<string>) {
  const folder = openFolder(p) === ALL && e.folder ? `<span class="lib-t-folder">${esc(folderName(p, e.folder) ?? '')}</span>` : '';
  const label = e.m?.endCard ? `${e.label} · écran de fin` : e.label;
  const name = e.m?.description?.split(/[.:;\n]/)[0]?.trim() || label;
  const state = e.scanning
    ? '<span class="lib-scan"><i></i>Iris regarde…</span>'
    : e.w
      ? `<span class="lib-wait">${icon('sparkles', 11)} Pas encore décrit</span>`
      : `<span class="lib-cap"><b>${esc(name)}</b><small>${esc(label)}${e.clip != null ? ` · ${clipTime(e.clip)}` : ''}${e.used ? ` · dans ${plural(e.used, 'post')}` : ''}</small>${folder}${e.tags.slice(0, 2).map((t) => `<em>#${esc(t)}</em>`).join('')}</span>`;
  const classes = [sel.has(e.key) && 'sel', L.open === e.key && 'opened', e.w && 'waiting', e.scanning && 'scanning', e.m && !e.m.usable && 'off'].filter(Boolean).join(' ');
  return `<div class="lib-tile ${classes}" style="--r:${e.ratio.toFixed(3)}" data-lib-key="${esc(e.key)}" data-search="${esc(searchKey(p, e))}" draggable="true" ${shown ? '' : 'hidden'}
      title="${esc(e.m?.description ?? 'Pas encore décrit par Iris')}">
    ${e.img ? `<img src="${e.img}" alt="" loading="lazy" draggable="false" />` : noImage(e)}
    <button class="lib-tick" data-lib-tick="${esc(e.key)}" title="Sélectionner (⇧ pour une plage)">${icon('check', 12)}</button>
    ${e.clip != null && !e.scanning ? `<span class="lib-clip">${icon('play', 10)} ${clipTime(e.clip)}</span>` : ''}
    ${state}
  </div>`;
}

/** Une tuile sans copie : en cours, ou ratée (la fiche dit pourquoi). */
export const noImage = (e: Entry) =>
  e.m?.syncError ? `<span class="lib-noimg bad">${icon('alert', 16)}copie impossible</span>` : '<span class="lib-noimg">pas encore converti</span>';

/** Les visuels dont la copie pour l'aperçu et le montage a échoué : le dire, et proposer de réessayer. */
function syncbar(scope: Entry[]) {
  const failed = scope.filter((e) => e.m?.syncError);
  if (!failed.length) return '';
  const one = failed.length === 1;
  const why = one ? ` : ${esc(failed[0].m!.syncError!)}` : ' : ouvre un visuel pour voir pourquoi';
  return `<div class="lib-waitbar bad">${icon('alert', 15)}<span><strong>${plural(failed.length, 'visuel')} pas prêt${one ? '' : 's'} pour les vidéos</strong>
      · ${one ? 'sa copie' : 'leur copie'} pour l’aperçu et le montage a échoué${why}.</span>
    <button class="small" data-lib-act="retry-sync" ${L.busy ? 'disabled' : ''}>${icon('refresh', 13)} Réessayer</button></div>`;
}

/** Filtres par genre, étiquettes les plus présentes, recherche. */
function toolbar(p: Project, scope: Entry[]) {
  const filter = L.filter.get(p.id) ?? 'all';
  const count = new Map<string, number>();
  scope.forEach((e) => count.set(e.sort, (count.get(e.sort) ?? 0) + 1));
  const free = scope.filter((e) => e.m && !e.used).length;
  const chip = (id: string, label: string, n: number) => `<button class="lib-chip ${filter === id ? 'on' : ''}" data-lib-filter="${id}">${esc(label)} <span>${n}</span></button>`;
  const sorts = Object.keys(SORTS).filter((s) => count.get(s));
  const chips = [
    chip('all', 'Tout', scope.length),
    ...(sorts.length > 1 || filter !== 'all' ? sorts.map((s) => chip(s, SORTS[s][0], count.get(s)!)) : []),
    free && free < scope.length ? chip('libre', 'Pas encore utilisés', free) : '',
  ].join('');
  const tagCount = new Map<string, number>();
  scope.forEach((e) => e.tags.forEach((t) => tagCount.set(t, (tagCount.get(t) ?? 0) + 1)));
  const on = L.tag.get(p.id) ?? null;
  const tags = [...tagCount.keys()].sort((a, b) => tagCount.get(b)! - tagCount.get(a)!).slice(0, 8);
  if (on && !tags.includes(on)) tags.unshift(on);
  return `<div class="lib-tools">
    <div class="lib-filters">${chips}${tags.length ? `<span class="lib-sep"></span>${tags.map((t) => `<button class="lib-tagchip ${on === t ? 'on' : ''}" data-lib-tag="${esc(t)}">#${esc(t)}</button>`).join('')}` : ''}</div>
    <label class="lib-search">${icon('search', 14)}<input type="search" placeholder="Chercher par ce qu’il montre : « couronne », « portrait »…" title="Dans ce qu’Iris voit, les étiquettes et les dossiers" value="${esc(L.search.get(p.id) ?? '')}" data-lib-search /></label>
  </div>`;
}

/** Ce qui attend Claude dans ce dossier : de quoi tout lui faire regarder (`act` : le bouton, aussi dans la fenêtre de choix). */
export function waitbar(scope: Entry[], act = 'data-lib-act="analyse-scope"') {
  const waiting = scope.filter((e) => e.w && !e.scanning).length;
  const scanning = scope.filter((e) => e.scanning).length;
  if (waiting) {
    return `<div class="lib-waitbar">${icon('sparkles', 15)}<span><strong>${plural(waiting, 'visuel')} pas encore décrit${waiting > 1 ? 's' : ''}</strong>
      · ${waiting > 1 ? 'Iris les décrit, les classe et propose leurs cadrages. Sélectionne ceux à garder, ou fais-les tous regarder.' : 'Iris le décrit, le classe et propose ses cadrages.'}${scanning ? ` (${scanning} en cours)` : ''}</span>
      <button class="primary small" ${act}>${waiting > 1 ? 'Faire tout regarder par Iris' : 'Faire regarder par Iris'}</button></div>`;
  }
  return scanning ? `<div class="lib-waitbar busy"><span class="spinner"></span><span>Iris regarde ${plural(scanning, 'visuel')} : description, genre, cadrages et passages des clips…</span></div>` : '';
}

function grid(p: Project, list: Entry[], big: boolean) {
  const items = scoped(p, list);
  const sel = new Set(selection(p, list).map((e) => e.key));
  const query = L.search.get(p.id) ?? '';
  if (!items.length) return `<p class="lib-none">${inFolder(list, openFolder(p)).length ? 'Aucun visuel avec ce filtre.' : 'Rien ici pour l’instant.'}</p>`;
  return `<div class="lib-grid" style="--h:${big ? 280 : 260}px">${items.map(({ e, shown }) => tile(p, e, shown, sel)).join('')}</div>
    <p class="lib-none" ${items.some((x) => x.shown) ? 'hidden' : ''}>Aucun visuel ne correspond${query ? ` à « ${esc(query)} »` : ''}.</p>`;
}

// ---------------------------------------------------------------- pages

function pageAll(p: Project, list: Entry[]) {
  const waiting = list.filter((e) => e.w).length;
  const usable = p.media.filter((m) => m.usable).length;
  const intro = list.length
    ? `Iris regarde chaque visuel et le décrit : cherche par ce qu’il montre. ${plural(list.length, 'visuel')}${p.folders.length ? `, ${plural(p.folders.length, 'dossier')}` : ''} · ${usable} utilisable${usable > 1 ? 's' : ''} dans les vidéos.`
    : 'Les images, photos et clips du projet. Iris les décrit, propose leurs cadrages pour la vidéo verticale et s’en sert pour illustrer les posts.';
  return `<header class="page-head"><div><h1>Médiathèque</h1><p class="lead">${intro}</p></div>
      <div class="page-actions"><button class="primary" data-media-add>${icon('plus', 15)} Ajouter</button></div></header>
    <section><h2 class="lib-h">Dossiers <span class="c">${p.folders.length}</span><span class="hint">${p.folders.length ? 'Glisse des visuels sur un dossier pour les ranger.' : 'Un dossier par livre, par gamme ou par série : sa note dit à Iris de quoi il s’agit.'}</span></h2>
      ${shelf(p, list)}</section>
    <section><h2 class="lib-h">Tous les visuels <span class="c">${list.length}</span>${waiting ? `<span class="hint">${plural(waiting, 'nouveau')} en tête</span>` : ''}</h2>
      ${list.length ? `${syncbar(list)}${waitbar(list)}${toolbar(p, list)}${grid(p, list, false)}` : dropzone('Glisse ici tes images, photos et clips', 'Depuis le Finder, ou avec le bouton Ajouter. Iris regarde chacun et le décrit.')}</section>`;
}

const dropzone = (title: string, text: string) => `<button class="lib-dropzone" data-media-add>${icon('image', 30)}<strong>${esc(title)}</strong><span>${esc(text)}</span></button>`;

function hero(p: Project, f: LibraryFolder, list: Entry[]) {
  const inside = inFolder(list, f.id);
  const c = coverOf(list, f);
  const used = inside.filter((e) => e.used).length;
  const count = new Map<string, number>();
  inside.forEach((e) => count.set(e.sort, (count.get(e.sort) ?? 0) + 1));
  const stats = [...count].sort(([a], [b]) => Number(a === 'new') - Number(b === 'new')).map(([s, n]) => sortWord(s, n));
  if (used) stats.push(`${used} déjà utilisé${used > 1 ? 's' : ''}`);
  const note = L.editNote
    ? `<form class="lib-note-edit" data-lib-form="note"><textarea name="note" rows="4" maxlength="1000" autofocus data-lib-draft="note:${esc(f.id)}" placeholder="De quoi il s’agit, pour qui, son thème, ce qu’il faut en dire dans les posts…">${esc(draft(`note:${f.id}`, f.note ?? ''))}</textarea>
        <span class="row"><button class="primary small" ${busy()}>Enregistrer</button><button type="button" class="ghost small" data-lib-act="cancel">Annuler</button></span></form>`
    : f.note
      ? `<p>${esc(f.note)}</p>`
      : '<p class="muted">Dis à Iris ce que regroupe ce dossier (un livre, une gamme, une série), pour qui c’est, ce qu’il faut en dire : il s’en sert pour décrire les visuels et écrire les posts.</p>';
  const title = L.rename
    ? `<form class="lib-rename" data-lib-form="rename"><input name="name" maxlength="60" required autofocus value="${esc(draft(`rename:${f.id}`, f.name))}" data-lib-draft="rename:${esc(f.id)}" />
        <button class="primary small" ${busy()}>Renommer</button><button type="button" class="ghost small" data-lib-act="cancel">Annuler</button></form>`
    : `<h1>${esc(f.name)}</h1>`;
  const more = L.pop === 'more'
    ? `<div class="lib-pop">
        <button data-lib-act="rename">${icon('type', 13)} Renommer</button>
        ${inside.some((e) => e.img) ? `<button data-lib-act="pick-cover">${icon('image', 13)} Choisir la couverture</button>` : ''}
        <button class="danger" data-lib-act="ask-delete">${icon('trash', 13)} Supprimer le dossier</button></div>`
    : '';
  const confirm = L.confirmDelete
    ? `<div class="md-confirm"><span>Supprimer le dossier « ${esc(f.name)} » ? ${inside.length ? `Ses ${plural(inside.length, 'visuel')} restent dans la médiathèque, sans dossier.` : 'Il est vide.'}</span>
        <button class="small danger" data-lib-act="delete" ${busy()}>Supprimer</button><button class="ghost small" data-lib-act="cancel">Annuler</button></div>`
    : '';
  return `<section class="lib-hero">
    <div class="lib-hero-cover">${c?.img ? `<img src="${c.img}" alt="" /><button class="small lib-hero-change" data-lib-act="pick-cover">Changer la couverture</button>` : `<span class="blank">${icon('image', 28)}</span>`}</div>
    <div class="lib-hero-main"><p class="eyebrow">Dossier · ${plural(inside.length, 'visuel')}</p>${title}
      <div class="lib-note-card ${f.note || L.editNote ? '' : 'unwritten'}"><div class="lib-note-h">${icon('sparkles', 13)} Ce qu’Iris sait de ce dossier${
        L.editNote ? '' : `<button class="ghost small" data-lib-act="edit-note">${f.note ? 'Modifier' : 'Écrire la note'}</button>`
      }</div>${note}</div>
      ${stats.length ? `<div class="lib-stats">${stats.map((s) => `<span>${esc(s)}</span>`).join('')}</div>` : ''}
      <div class="row lib-hero-acts"><button class="primary" data-media-add>${icon('plus', 15)} Ajouter dans ce dossier</button>
        ${inside.some((e) => e.m) ? `<button data-lib-act="post-folder">${icon('sparkles', 14)} Créer un post avec ce dossier</button>` : ''}
        <span class="lib-more"><button class="icon-btn" data-lib-pop="more" title="Renommer, couverture, supprimer">${icon('more', 16)}</button>${more}</span></div>
      ${confirm}
    </div></section>`;
}

function pageFolder(p: Project, f: LibraryFolder, list: Entry[]) {
  const inside = inFolder(list, f.id);
  const pick = L.pickCover ? `<div class="lib-waitbar">${icon('image', 15)}<span>Clique sur le visuel à prendre comme couverture.</span><button class="ghost small" data-lib-act="cancel">Annuler</button></div>` : '';
  return `${hero(p, f, list)}
    ${inside.length ? `${pick}${syncbar(inside)}${waitbar(inside)}${toolbar(p, inside)}${grid(p, list, true)}` : dropzone('Glisse ici les visuels de ce dossier', `Depuis le Finder, ou depuis un autre dossier de la médiathèque. Iris les décrit en sachant qu’ils viennent de « ${f.name} ».`)}`;
}

function pageNone(p: Project, list: Entry[]) {
  const inside = inFolder(list, NONE);
  return `<header class="page-head"><div><p class="eyebrow">${esc(p.name)} · Médiathèque</p><h1>Sans dossier</h1>
      <p class="lead">Ce qui n’est rangé nulle part. Glisse chaque visuel sur son dossier, dans le menu à gauche, ou sélectionne-en plusieurs et range-les d’un coup.</p></div>
      <div class="page-actions"><button data-media-add>${icon('plus', 15)} Ajouter</button></div></header>
    ${inside.length ? `${syncbar(inside)}${waitbar(inside)}${toolbar(p, inside)}${grid(p, list, true)}` : '<p class="lib-none">Tous les visuels sont rangés dans un dossier.</p>'}`;
}

/** Les visuels cochés : les ranger, les étiqueter, les faire décrire, en faire un post. */
function selectionBar(p: Project, list: Entry[]) {
  const chosen = selection(p, list);
  if (!chosen.length) return '';
  const waiting = chosen.filter((e) => e.w && !e.scanning).length;
  const pop =
    L.pop === 'move'
      ? `<div class="lib-selpop">${p.folders.map((f) => `<button data-lib-move-to="${esc(f.id)}">${icon('folder', 13)} ${esc(f.name)}</button>`).join('')}
          <button data-lib-move-to="${NONE}">${icon('inbox', 13)} Sans dossier</button><button data-lib-act="new-folder">${icon('plus', 13)} Nouveau dossier…</button></div>`
      : L.pop === 'tag'
        ? `<form class="lib-selpop" data-lib-form="tag-sel"><input name="tag" list="lib-all-tags" maxlength="40" placeholder="Étiquette à ajouter" value="${esc(draft('tag-sel'))}" data-lib-draft="tag-sel" />
            <button class="primary small" ${busy()}>Ajouter</button></form>`
        : L.pop === 'remove'
          ? `<div class="lib-selpop lib-remove"><p>${esc(removeNote(removable(chosen)))}</p>
              <span class="row"><button class="small danger" data-lib-act="remove-sel" ${busy()}>Supprimer</button><button class="ghost small" data-lib-act="cancel">Annuler</button></span></div>`
          : '';
  return `<div class="lib-selbar"><strong>${plural(chosen.length, 'visuel')} sélectionné${chosen.length > 1 ? 's' : ''}</strong>
    <button data-lib-pop="move" ${busy()}>${icon('folder', 14)} Ranger dans…</button>
    <button data-lib-pop="tag" ${busy()}># Étiqueter</button>
    ${waiting ? `<button data-lib-act="analyse-sel">${icon('sparkles', 14)} Faire regarder par Iris</button>` : ''}
    <button data-lib-act="post-sel">${icon('sparkles', 14)} Créer un post avec</button>
    ${removable(chosen).length ? `<button data-lib-pop="remove" ${busy()}>${icon('trash', 14)} Supprimer</button>` : ''}
    <button data-lib-act="unselect" title="Tout désélectionner">${icon('x', 14)}</button>${pop}</div>`;
}

/** La page Médiathèque d'un projet. */
export function libraryPage(p: Project) {
  const list = entries(p);
  const open = openFolder(p);
  const folder = p.folders.find((f) => f.id === open);
  const body = folder ? pageFolder(p, folder, list) : open === NONE ? pageNone(p, list) : pageAll(p, list);
  const { e } = opened(p);
  const tags = [...new Set(list.flatMap((x) => x.tags))].sort((a, b) => a.localeCompare(b, 'fr'));
  return `<div class="lib-wrap ${e ? 'with-panel' : ''} ${L.pickCover ? 'picking' : ''}" style="--project:${esc(p.color)}">
    <div class="page lib-page">${body}${selectionBar(p, list)}</div>
    ${e ? libraryPanel(p, e) : ''}
    <datalist id="lib-all-tags">${tags.map((t) => `<option value="${esc(t)}"></option>`).join('')}</datalist>
  </div>`;
}
