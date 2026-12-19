import type { Project } from './api';
import { ZONE_COLORS, zoneRect } from './atelierMedia';
import { limits, trimView } from './clipTrim';
import { clipTime, esc, fileUrl } from './format';
import { icon } from './icons';
import { ALL, NONE, coverOf, folderName, inFolder, plural, type Entry, type LibraryFolder } from './library';
import { SORTS, noImage, waitbar } from './libraryView';
import { downloadButton } from './media';
import { P, found, pickable, type PickOptions } from './mediaPicker';

/** La fenêtre « Choisir un média » (mediaPicker.ts) : les dossiers à gauche, la grille, la fiche du visuel à droite. */

export const shellView = (o: PickOptions, color: string) => `<div class="mp" role="dialog" aria-modal="true" aria-label="Choisir un média pour ${esc(o.target)}" style="--project:${esc(color)}">
    <header class="mp-head"><div class="mp-title"><small>${o.many ? 'Choisir des médias pour' : 'Choisir un média pour'}</small><strong>${esc(o.target)}</strong></div>
      <label class="lib-search">${icon('search', 14)}<input type="search" id="mp-search" placeholder="Chercher par ce qu’il montre, une étiquette, un dossier…" autocomplete="off" spellcheck="false" /></label>
      <button data-media-add title="Des fichiers du Mac : ils entrent dans la médiathèque, dans le dossier ouvert">${icon('plus', 14)} Ajouter</button>
      <button class="ghost icon-btn" data-mp-close title="Fermer (Échap)" aria-label="Fermer">${icon('x', 16)}</button></header>
    <nav class="mp-rail" id="mp-rail" aria-label="Dossiers"></nav>
    <div class="mp-main" id="mp-main"><div id="mp-shelf"></div><div id="mp-tools"></div><div id="mp-grid"></div></div>
    <aside class="mp-panel" id="mp-panel" aria-label="Le visuel choisi"><div id="mp-view"></div><div id="mp-info"></div></aside>
    <footer class="mp-foot" id="mp-foot"></footer>
  </div>`;

// ---------------------------------------------------------------- dossiers

export function railView(p: Project, list: Entry[]) {
  const row = (id: string, label: string, thumb: string) =>
    `<button class="mp-folder ${P.folder === id ? 'on' : ''}" data-mp-open="${esc(id)}" ${P.folder === id ? 'aria-current="true"' : ''}>${thumb}<span>${esc(label)}</span><i>${inFolder(list, id).length}</i></button>`;
  const mini = (f: LibraryFolder) => {
    const c = coverOf(list, f);
    return c?.img ? `<img class="lib-mini" src="${c.img}" alt="" />` : `<span class="lib-mini">${icon('folder', 11)}</span>`;
  };
  const loose = inFolder(list, NONE).length;
  return `${row(ALL, 'Tous les visuels', `<span class="lib-mini icon">${icon('image', 14)}</span>`)}
    ${p.folders.length ? `<p class="mp-rail-h">Dossiers</p>${p.folders.map((f) => row(f.id, f.name, mini(f))).join('')}` : ''}
    ${p.folders.length && loose ? row(NONE, 'Sans dossier', `<span class="lib-mini icon">${icon('inbox', 14)}</span>`) : ''}`;
}

/** Les dossiers en livres, comme sur la page Médiathèque, tant qu'on ne cherche rien de précis. */
export function shelfView(p: Project, list: Entry[]) {
  const folders = p.folders.filter((f) => inFolder(list, f.id).length);
  if (P.folder !== ALL || P.query.trim() || P.filter !== 'all' || P.tag || !folders.length) return '';
  const book = (f: LibraryFolder) => {
    const inside = inFolder(list, f.id);
    const c = coverOf(list, f);
    const back = inside.filter((e) => e !== c && e.img).slice(0, 2);
    const stack = c?.img
      ? `${back.map((e, i) => `<img class="s s${i + 2}" src="${e.img}" alt="" loading="lazy" />`).join('')}<img class="s s1" src="${c.img}" alt="" loading="lazy" />`
      : `<span class="s s1 blank">${icon('image', 18)}</span>`;
    return `<button class="lib-book mp-book" data-mp-open="${esc(f.id)}" title="${esc(f.note || f.name)}"><span class="lib-stack">${stack}</span>
      <span class="lib-book-meta"><strong>${esc(f.name)}</strong><span class="muted">${plural(inside.length, 'visuel')}</span></span></button>`;
  };
  return `<h2 class="lib-h">Dossiers <span class="c">${folders.length}</span></h2><div class="mp-shelf">${folders.map(book).join('')}</div>`;
}

// ---------------------------------------------------------------- filtres et grille

export function toolsView(scope: Entry[]) {
  const count = new Map<string, number>();
  scope.forEach((e) => count.set(e.sort, (count.get(e.sort) ?? 0) + 1));
  const free = scope.filter((e) => e.m && !e.used).length;
  const chip = (id: string, label: string, n: number) => `<button class="lib-chip ${P.filter === id ? 'on' : ''}" data-mp-filter="${id}">${esc(label)} <span>${n}</span></button>`;
  const sorts = Object.keys(SORTS).filter((s) => count.get(s));
  const tagCount = new Map<string, number>();
  scope.forEach((e) => e.tags.forEach((t) => tagCount.set(t, (tagCount.get(t) ?? 0) + 1)));
  const tags = [...tagCount.keys()].sort((a, b) => tagCount.get(b)! - tagCount.get(a)!).slice(0, 8);
  if (P.tag && !tags.includes(P.tag)) tags.unshift(P.tag);
  const chips = [
    ...(sorts.length > 1 || P.filter !== 'all' ? [chip('all', 'Tout', scope.length), ...sorts.map((s) => chip(s, SORTS[s][0], count.get(s)!))] : []),
    free && free < scope.length ? chip('libre', 'Pas encore utilisés', free) : '',
  ].join('');
  if (!chips && !tags.length) return '';
  return `<div class="lib-filters">${chips}${chips && tags.length ? '<span class="lib-sep"></span>' : ''}${tags.map((t) => `<button class="lib-tagchip ${P.tag === t ? 'on' : ''}" data-mp-tag="${esc(t)}">#${esc(t)}</button>`).join('')}</div>`;
}

function tile(p: Project, e: Entry) {
  const label = e.m?.endCard ? `${e.label} · écran de fin` : e.label;
  const name = e.m?.description?.split(/[.:;\n]/)[0]?.trim() || label;
  const can = pickable(e);
  const folder = P.folder === ALL && e.folder ? `<span class="lib-t-folder">${esc(folderName(p, e.folder) ?? '')}</span>` : '';
  const state = e.scanning
    ? '<span class="lib-scan"><i></i>Iris regarde…</span>'
    : e.w
      ? `<span class="lib-wait">${icon('sparkles', 11)} Pas encore décrit</span>`
      : `<span class="lib-cap"><b>${esc(name)}</b><small>${esc(label)}${e.used ? ` · dans ${plural(e.used, 'post')}` : ''}</small>${folder}</span>`;
  const many = !!P.opts?.many;
  const classes = [e.w && 'waiting', e.scanning && 'scanning', !can && 'off'].filter(Boolean).join(' ');
  return `<div class="lib-tile mp-tile ${classes}" role="option" style="--r:${e.ratio.toFixed(3)}" data-mp-key="${esc(e.key)}" title="${esc(e.m?.description ?? 'Pas encore décrit par Iris')}">
    ${e.img ? `<img src="${e.img}" alt="" loading="lazy" draggable="false" />` : noImage(e)}
    ${many && can ? `<span class="lib-tick">${icon('check', 12)}</span>` : ''}
    ${e.clip != null && !e.scanning ? `<span class="lib-clip">${icon('play', 10)} ${clipTime(e.clip)}</span>` : ''}${state}
    ${can && !many ? `<button class="primary small mp-take" data-mp-take="${esc(e.key)}" title="${esc(P.opts!.use)}">Prendre</button>` : ''}</div>`;
}

export function gridView(p: Project, list: Entry[], all: Entry[]) {
  const query = P.query.trim();
  // Rien dans ce dossier, mais ailleurs : on le dit, au lieu de laisser croire que le visuel n'existe pas.
  const elsewhere = P.folder !== ALL && query ? found(p, all, ALL).length - list.length : 0;
  const more = elsewhere > 0 ? `<button class="small" data-mp-open="${ALL}">${icon('search', 13)} ${plural(elsewhere, 'visuel')} dans les autres dossiers</button>` : '';
  const title = P.folder === ALL ? (query || P.filter !== 'all' || P.tag ? 'Trouvés' : 'Tous les visuels') : P.folder === NONE ? 'Sans dossier' : folderName(p, P.folder) ?? '';
  const scene = P.opts?.kind === 'scene';
  // Une vidéo et l'identité ne prennent que ce qu'Iris a décrit : de quoi lui faire regarder le reste d'un coup.
  const wait = scene || P.opts?.described ? waitbar(inFolder(all, P.folder), 'data-mp-analyse') : '';
  const out = scene ? p.media.filter((m) => !m.usable || !m.zoneDefs.length).length : 0;
  const hidden = scene && (out || P.all) ? `<button class="ghost small" data-mp-all>${P.all ? 'Masquer ceux exclus des vidéos' : `Voir aussi ${out > 1 ? `les ${out} visuels exclus` : 'le visuel exclu'} des vidéos`}</button>` : '';
  const body = list.length
    ? `<div class="lib-grid" role="listbox" aria-label="Visuels" style="--h:190px">${list.map((e) => tile(p, e)).join('')}</div>`
    : `<p class="lib-none">${query ? `Aucun visuel ne correspond à « ${esc(query)} »${P.folder === ALL ? '' : ' dans ce dossier'}.` : inFolder(all, P.folder).length ? 'Aucun visuel avec ce filtre.' : 'Rien ici pour l’instant : ajoute des fichiers, ou glisse-les depuis le Finder.'}</p>`;
  return `<h2 class="lib-h">${esc(title)} <span class="c">${list.length}</span>${more}</h2>${wait}${body}${hidden}`;
}

// ---------------------------------------------------------------- fiche du visuel

export function pictureView(e: Entry) {
  const clip = e.m?.video;
  const media = clip?.src
    ? `<video src="${fileUrl(clip.src)}" ${e.img ? `poster="${e.img}"` : ''} controls playsinline preload="auto"></video>`
    : e.img ? `<img src="${e.img}" alt="" />` : `<span class="muted">${e.m?.syncError ? `copie impossible : ${esc(e.m.syncError)}. Médiathèque › Réessayer` : clip ? 'clip en préparation' : 'pas encore converti'}</span>`;
  return `<div class="mp-pic" style="aspect-ratio:${e.ratio.toFixed(3)};width:min(100%, ${Math.round(340 * e.ratio)}px)">${media}<div id="mp-zones" class="${clip ? 'clip' : ''}"></div></div>`;
}

/** Ce que garde la vidéo verticale, sur l'image. */
export function zonesView(e: Entry) {
  const m = e.m;
  if (P.opts?.kind !== 'scene' || !m?.width || !m.height) return '';
  return m.zoneDefs
    .map((z, i) => {
      const r = zoneRect(z, m.width!, m.height!);
      return `<span class="zone-rect ${z.name === P.zone ? 'on' : ''}" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%;--zone:${ZONE_COLORS[i % ZONE_COLORS.length]}"></span>`;
    })
    .join('');
}

/** Le passage du clip : son curseur, ses passages nommés, et de quoi en garder un. */
function clipView(p: Project, e: Entry) {
  const clip = e.m!.video!;
  const named = clip.moments.find((x) => x.name === P.moment) ?? null;
  const end = limits(clip.duration).max;
  const [start, stop] = P.trim ? [P.trim.start, P.trim.end] : named ? [named.start, named.end] : [0, Math.min(end, 4)];
  const off = P.busy ? 'disabled' : '';
  const tools = P.trim
    ? `<button class="ghost small" data-mp-act="keep" ${off} title="Le garder dans la fiche du clip, pour s’en resservir">${icon('plus', 12)} Garder ce passage</button>${named ? `<button class="ghost small" data-mp-act="update" ${off} title="Remplace « ${esc(named.description || named.name)} »">${icon('check', 12)} Corriger le passage choisi</button>` : ''}`
    : named ? `<button class="ghost small" data-mp-act="forget" title="Retirer ce passage de la fiche du clip">${icon('x', 12)} Oublier ce passage</button>` : '';
  return `<section><div class="lib-label">Passage du clip <span class="lib-who">${clip.audio ? 'avec son' : 'sans son'}</span></div>
    ${trimView({ id: 'picker', game: p.id, image: e.key, duration: clip.duration, start, end: stop, moments: clip.moments, moment: P.trim ? null : named?.name ?? null })}
    <div class="row"><button class="ghost small" data-mp-act="play">${icon('play', 12)} Revoir le passage</button>${tools}</div></section>`;
}

export function infoView(p: Project, e: Entry) {
  const m = e.m;
  const size = m?.width ? `${m.width} × ${m.height}` : e.w ? `${e.w.width} × ${e.w.height}` : '';
  const line = `<p class="mp-line"><strong>${esc(m?.endCard ? `${e.label} · écran de fin` : e.label)}</strong><span class="muted">${[size, e.used ? `dans ${plural(e.used, 'post')}` : '', folderName(p, e.folder) ?? ''].filter(Boolean).map(esc).join(' · ')}</span></p>`;
  if (!m) {
    const clip = e.clip != null;
    const why = clip || P.opts?.kind === 'scene' ? 'Iris doit le regarder avant qu’il serve dans une vidéo : elle le décrit et propose ses cadrages.' : P.opts?.described ? 'Iris doit le regarder avant qu’il serve dans l’identité.' : 'Iris ne l’a pas encore regardé ; tu peux déjà t’en servir.';
    return `${line}${e.scanning ? `<p class="muted"><span class="spinner"></span> Iris regarde ce ${clip ? 'clip' : 'visuel'}…</p>` : `<p class="muted">${why}</p><button class="small ${pickable(e) ? 'ghost' : 'primary'}" data-mp-act="analyse">${icon('sparkles', 13)} Faire regarder par Iris</button>`}${downloadButton(p.id, e.key)}`;
  }
  const scene = P.opts?.kind === 'scene';
  const zones = !scene ? '' : m.zoneDefs.length
    ? `<section><div class="lib-label">Cadrage de départ <span class="lib-who">à ajuster ensuite sur l’aperçu</span></div><div class="row">${m.zoneDefs
        .map((z, i) => `<button class="zone-chip ${z.name === P.zone ? 'on' : ''}" data-mp-zone="${esc(z.name)}" style="--zone:${ZONE_COLORS[i % ZONE_COLORS.length]}">${esc(z.name)} <span class="muted">${z.fit === 'contain' ? 'image entière' : 'plein cadre'}</span></button>`)
        .join('')}</div></section>`
    : '<p class="muted">Pas de cadrage : ce visuel ne peut pas passer en vidéo.</p>';
  return `${line}<p class="lib-desc">${esc(m.description)}</p>
    ${m.tags.length ? `<div class="lib-tags">${m.tags.map((t) => `<span class="lib-tagchip">#${esc(t)}</span>`).join('')}</div>` : ''}
    ${scene && m.video ? clipView(p, e) : ''}${zones}
    ${scene && m.zoneDefs.length ? `<label class="toggle"><input type="checkbox" data-usable="${esc(p.id)}|${esc(m.id)}" ${m.usable ? 'checked' : ''} /> Utilisable dans les vidéos</label>` : ''}
    <div class="row">${P.opts?.cite ? `<button class="ghost small" data-mp-act="cite">${icon('message', 13)} Citer à Iris</button>` : ''}${downloadButton(p.id, m.id)}</div>`;
}

// ---------------------------------------------------------------- pied

export function footView(p: Project, e: Entry | null) {
  const o = P.opts!;
  const actions = (o.actions ?? []).map((a, i) => `<button class="ghost small" data-mp-act="action:${i}">${a.icon ? icon(a.icon, 13) : ''} ${esc(a.label)}</button>`).join('');
  const none = o.none && o.current?.length ? `<button class="ghost small" data-mp-act="none">${icon('x', 13)} ${esc(o.none.label)}</button>` : '';
  if (o.many) {
    return `${actions}<span class="sp"></span><span class="muted">${P.chosen.length} sur ${o.many.max}</span><button class="primary" data-mp-close>Terminé</button>`;
  }
  const off = e && pickable(e) ? '' : 'disabled';
  return `${actions}${none}<span class="sp"></span>${e ? '' : `<span class="muted">${p.media.length ? 'Clique un visuel pour le voir, double-clique pour le prendre.' : ''}</span>`}
    ${o.other ? `<button data-mp-act="other" ${off}>${esc(o.other)}</button>` : ''}<button class="primary" data-mp-act="use" ${off}>${esc(o.use)}</button>`;
}
