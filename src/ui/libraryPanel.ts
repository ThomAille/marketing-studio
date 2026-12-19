import type { Project } from './api';
import { ZONE_COLORS, zoneRect } from './atelierMedia';
import { esc, fileUrl, plainHook } from './format';
import { icon } from './icons';
import { L, draft, folderName, openFolder, opened, removable, type Entry } from './library';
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
    : e.img ? `<img src="${e.img}" alt="" />` : `<span class="muted">${m?.syncError ? 'copie impossible' : clip ? 'clip en préparation' : 'pas encore converti'}</span>`;
  return `<div class="lib-panel-img" style="aspect-ratio:${e.ratio.toFixed(3)};width:min(100%, ${Math.round(420 * e.ratio)}px)">${media}${zones}</div>
    <div class="lib-panel-line"><strong>${esc(e.m?.endCard ? `${e.label} · écran de fin` : e.label)}</strong>${w ? `<span class="muted">${w} × ${h}</span>` : ''}<span class="sp"></span>
      ${m?.zoneDefs.length ? `<button class="lib-chip ${L.zones ? 'on' : ''}" data-lib-act="zones">${icon('phone', 12)} Cadrages vidéo <span>${m.zoneDefs.length}</span></button>` : ''}</div>`;
}

function description(e: Entry) {
  const m = e.m!;
  const body = L.editDesc
    ? `<form data-lib-form="desc"><textarea name="desc" rows="6" maxlength="1200" autofocus data-lib-draft="desc:${esc(e.key)}">${esc(draft(`desc:${e.key}`, m.description))}</textarea>
        <span class="row"><button class="primary small" ${L.busy ? 'disabled' : ''}>Enregistrer</button><button type="button" class="ghost small" data-lib-act="cancel">Annuler</button></span>
        <p class="hint">Vide, Iris reprend la sienne.</p></form>`
    : `<p class="lib-desc">${esc(m.description)}</p>`;
  return `<section><div class="lib-label">${m.edited ? 'Ce que tu en dis' : '<nakiros-iris class="lib-seen-iris" bare still aria-hidden="true"></nakiros-iris>Ce qu’Iris voit'} <span class="lib-who ${m.edited ? 'me' : ''}">${m.edited ? 'corrigé par toi' : 'sa description'}</span>
      ${L.editDesc ? '' : `<button class="ghost small" data-lib-act="edit-desc">${icon('filePen', 13)} Corriger</button>`}</div>${body}
    ${m.edited && !L.editDesc ? `<button class="lib-link" data-lib-act="reset-desc" ${L.busy ? 'disabled' : ''}>${icon('undo', 12)} Remettre celle d’Iris</button>` : ''}</section>`;
}

function waiting(e: Entry) {
  return e.scanning
    ? `<section class="lib-panel-wait"><p><span class="spinner"></span> Iris regarde ce ${e.clip != null ? 'clip' : 'visuel'} : description, genre, cadrages…</p></section>`
    : `<section class="lib-panel-wait"><p>${icon('sparkles', 14)} Iris ne l’a pas encore regardé. Une fois décrit, il entre dans la médiathèque : Iris peut le prendre pour les posts.</p>
        <button class="primary small" data-lib-act="analyse-one">${icon('sparkles', 13)} Faire regarder par Iris</button></section>`;
}

function described(p: Project, e: Entry) {
  const m = e.m!;
  const others = Math.max(0, m.usedBy - m.usedIn.length);
  const used = m.usedBy
    ? `${m.usedIn.map((hook) => `<div class="lib-usedrow">${icon('board', 13)}<span>${esc(plainHook(hook))}</span></div>`).join('')}${others ? `<p class="muted">et ${others > 1 ? `${others} autres posts` : 'un autre post'}</p>` : ''}`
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

/** Sa copie pour l'aperçu et le montage a échoué : pourquoi, et réessayer. */
function syncFailed(e: Entry) {
  const why = e.m?.syncError;
  if (!why) return '';
  const old = e.img ? ' La vidéo garde la version d’avant du fichier.' : ' Les vidéos ne peuvent pas encore s’en servir.';
  return `<section class="lib-panel-bad"><p>${icon('alert', 14)} <strong>Pas prêt pour les vidéos.</strong> ${esc(why)}.${old}</p>
    <button class="small" data-lib-act="retry-sync" ${L.busy ? 'disabled' : ''}>${icon('refresh', 13)} Réessayer</button></section>`;
}

/** La confirmation d'une suppression : ce que deviennent les fichiers, et les vidéos qui s'en servent. */
export function removeNote(list: Entry[]) {
  const file = (e: Entry) => e.m?.file ?? e.w?.file ?? e.key;
  const outside = list.filter((e) => !/^@(medias|generated)\//.test(file(e))).length;
  const used = list.reduce((n, e) => n + (e.m?.usedBy ?? 0), 0);
  const one = list.length === 1;
  return [
    one ? 'Supprimer ce visuel de la médiathèque ?' : `Supprimer ces ${list.length} visuels de la médiathèque ?`,
    used ? (used > 1 ? `${used} vidéos s’en servent : il faudra leur choisir une autre image.` : 'Une vidéo s’en sert : il faudra lui choisir une autre image.') : '',
    outside < list.length ? `${one ? 'Le fichier part' : 'Ceux ajoutés ici partent'} dans la corbeille de l’app.` : '',
    outside ? `${one ? 'Il reste' : outside === list.length ? 'Ils restent' : 'Ceux des dossiers du projet restent'} sur le disque, dans ${one || outside === list.length ? 'le dossier du projet' : 'leur dossier'}.` : '',
  ].filter(Boolean).join(' ');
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
    ${syncFailed(e)}
    ${p.folders.length
      ? `<section><label class="lib-label" for="lib-folder-of">Dossier</label>
          <select id="lib-folder-of" data-lib-move-one="${esc(e.key)}" ${L.busy ? 'disabled' : ''}><option value="">Sans dossier</option>${options}</select>
          ${folder && e.folder === folder.id && e.img ? (isCover ? `<p class="muted">${icon('image', 12)} Couverture de « ${esc(folder.name)} »</p>` : `<button class="lib-link" data-lib-act="cover-this">${icon('image', 12)} Prendre comme couverture du dossier</button>`) : ''}</section>`
      : `<p class="muted">${e.folder ? esc(folderName(p, e.folder) ?? '') : 'Range-le dans un dossier (un livre, une gamme…) : Iris saura de quoi il parle.'}</p>`}
    ${e.m ? described(p, e) : waiting(e)}
    <div class="lib-panel-acts">${e.m ? `<button class="primary magic small" data-lib-act="post-one">${icon('sparkles', 13)} Créer un post avec</button>` : ''}${downloadButton(p.id, e.key)}
      ${removable([e]).length && !L.removeOne ? `<button class="small danger" data-lib-act="ask-remove-one">${icon('trash', 13)} Supprimer</button>` : ''}</div>
    ${L.removeOne ? `<div class="md-confirm lib-remove"><span>${esc(removeNote([e]))}</span>
      <button class="small danger" data-lib-act="remove-one" ${L.busy ? 'disabled' : ''}>Supprimer</button><button class="ghost small" data-lib-act="cancel">Annuler</button></div>` : ''}
  </aside>`;
}
