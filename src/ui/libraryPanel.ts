import type { Project } from './api';
import { ZONE_COLORS, zoneRect } from './atelierMedia';
import { esc, fileUrl, plainHook } from './format';
import { icon } from './icons';
import { L, draft, folderName, openFolder, opened, plural, type Entry } from './library';
import { downloadButton } from './media';

/**
 * La fiche d'un visuel, dans un panneau à droite de la grille : grande image et cadrages vidéo, dossier,
 * description de Claude à corriger, étiquettes, posts qui l'utilisent. Les flèches passent au suivant.
 */

function picture(e: Entry) {
  const m = e.m;
  const [w, h] = [m?.width ?? e.w?.width ?? 0, m?.height ?? e.w?.height ?? 0];
  const zones =
    L.zones && m && w && h
      ? m.zoneDefs
          .map((z, i) => {
            const r = zoneRect(z, w, h);
            return `<span class="lib-zone" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%;--zone:${ZONE_COLORS[i % ZONE_COLORS.length]}"><b>${esc(z.name)}</b></span>`;
          })
          .join('')
      : '';
  const clip = m?.video;
  const media = clip?.src && !L.zones
    ? `<video src="${fileUrl(clip.src)}" ${e.img ? `poster="${e.img}"` : ''} controls playsinline preload="metadata"></video>`
    : e.img ? `<img src="${e.img}" alt="" />` : `<span class="muted">${clip ? 'clip en préparation' : 'pas encore converti'}</span>`;
  return `<div class="lib-panel-img" style="aspect-ratio:${e.ratio.toFixed(3)};width:min(100%, ${Math.round(420 * e.ratio)}px)">${media}${zones}</div>
    <div class="lib-panel-line"><strong>${esc(e.m?.endCard ? `${e.label} · écran de fin` : e.label)}</strong>${w ? `<span class="muted">${w} × ${h}</span>` : ''}<span class="sp"></span>
      ${m?.zoneDefs.length ? `<button class="lib-chip ${L.zones ? 'on' : ''}" data-lib-act="zones">${icon('phone', 12)} Cadrages vidéo <span>${m.zoneDefs.length}</span></button>` : ''}</div>`;
}

function description(e: Entry) {
  const m = e.m!;
  const body = L.editDesc
    ? `<form data-lib-form="desc"><textarea name="desc" rows="6" maxlength="1200" autofocus data-lib-draft="desc:${esc(e.key)}">${esc(draft(`desc:${e.key}`, m.description))}</textarea>
        <span class="row"><button class="primary small" ${L.busy ? 'disabled' : ''}>Enregistrer</button><button type="button" class="ghost small" data-lib-act="cancel">Annuler</button></span>
        <p class="hint">Vide, Claude reprend la sienne.</p></form>`
    : `<p class="lib-desc">${esc(m.description)}</p>`;
  return `<section><div class="lib-label">Description <span class="lib-who ${m.edited ? 'me' : ''}">${m.edited ? 'corrigée par toi' : 'écrite par Claude'}</span>
      ${L.editDesc ? '' : `<button class="ghost small" data-lib-act="edit-desc">${icon('filePen', 13)} Corriger</button>`}</div>${body}
    ${m.edited && !L.editDesc ? `<button class="lib-link" data-lib-act="reset-desc" ${L.busy ? 'disabled' : ''}>${icon('undo', 12)} Remettre celle de Claude</button>` : ''}</section>`;
}

function waiting(e: Entry) {
  return e.scanning
    ? `<section class="lib-panel-wait"><p><span class="spinner"></span> Claude regarde ce ${e.clip != null ? 'clip' : 'visuel'} : description, genre, cadrages…</p></section>`
    : `<section class="lib-panel-wait"><p>${icon('sparkles', 14)} Claude ne l’a pas encore regardé. Une fois décrit, il entre dans la médiathèque : Claude peut le prendre pour les posts.</p>
        <button class="primary small" data-lib-act="analyse-one">${icon('sparkles', 13)} Faire regarder par Claude</button></section>`;
}

function described(p: Project, e: Entry) {
  const m = e.m!;
  const others = Math.max(0, m.usedBy - m.usedIn.length);
  const used = m.usedBy
    ? `${m.usedIn.map((hook) => `<div class="lib-usedrow">${icon('board', 13)}<span>${esc(plainHook(hook))}</span></div>`).join('')}${others ? `<p class="muted">et ${plural(others, 'autre post')}</p>` : ''}`
    : '<p class="muted">Pas encore utilisé.</p>';
  const usable = m.endCard && !m.zones.length
    ? '<p class="muted">Écran de fin des vidéos.</p>'
    : `<label class="toggle"><input type="checkbox" data-usable="${esc(p.id)}|${esc(m.id)}" ${m.usable ? 'checked' : ''} ${m.zones.length ? '' : 'disabled'} /> Utilisable dans les vidéos${m.zones.length ? '' : ' <span class="muted">(pas de cadrage)</span>'}</label>`;
  return `${description(e)}
    <section><div class="lib-label">Étiquettes</div>
      <div class="lib-tags">${e.tags.map((t) => `<span class="lib-tagchip on">#${esc(t)}<button data-lib-untag="${esc(t)}" title="Retirer" ${L.busy ? 'disabled' : ''}>${icon('x', 10)}</button></span>`).join('')}
        <input class="lib-tag-in" list="lib-all-tags" maxlength="40" placeholder="+ étiquette" data-lib-tag-in /></div></section>
    <section>${usable}</section>
    <section><div class="lib-label">Utilisé dans</div>${used}</section>`;
}

/** La fiche du visuel ouvert. */
export function libraryPanel(p: Project, e: Entry) {
  const { index, count } = opened(p);
  const folder = p.folders.find((f) => f.id === openFolder(p));
  const isCover = folder?.cover === e.key;
  const options = p.folders.map((f) => `<option value="${esc(f.id)}" ${e.folder === f.id ? 'selected' : ''}>${esc(f.name)}</option>`).join('');
  return `<aside class="lib-panel" aria-label="Fiche du visuel">
    <div class="lib-panel-top">
      <button class="icon-btn" data-lib-act="prev" title="Précédent (←)" ${index <= 0 ? 'disabled' : ''}>${icon('left', 15)}</button>
      <button class="icon-btn" data-lib-act="next" title="Suivant (→)" ${index < 0 || index >= count - 1 ? 'disabled' : ''}>${icon('right', 15)}</button>
      <span class="muted">${index >= 0 ? `${index + 1} sur ${count}` : ''}</span><span class="sp"></span>
      <button class="icon-btn" data-lib-act="close" title="Fermer (Échap)">${icon('x', 15)}</button>
    </div>
    ${picture(e)}
    ${p.folders.length
      ? `<section><label class="lib-label" for="lib-folder-of">Dossier</label>
          <select id="lib-folder-of" data-lib-move-one="${esc(e.key)}" ${L.busy ? 'disabled' : ''}><option value="">Sans dossier</option>${options}</select>
          ${folder && e.folder === folder.id && e.img ? (isCover ? `<p class="muted">${icon('image', 12)} Couverture de « ${esc(folder.name)} »</p>` : `<button class="lib-link" data-lib-act="cover-this">${icon('image', 12)} Prendre comme couverture du dossier</button>`) : ''}</section>`
      : `<p class="muted">${e.folder ? esc(folderName(p, e.folder) ?? '') : 'Range-le dans un dossier (un livre, une gamme…) : Claude saura de quoi il parle.'}</p>`}
    ${e.m ? described(p, e) : waiting(e)}
    <div class="lib-panel-acts">${e.m ? `<button class="primary small" data-lib-act="post-one">${icon('sparkles', 13)} Créer un post avec</button>` : ''}${downloadButton(p.id, e.key)}</div>
  </aside>`;
}
