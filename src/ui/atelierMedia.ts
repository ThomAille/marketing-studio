import type { MediaItem, Project } from './api';
import { clipTime, esc, fileUrl } from './format';
import { icon } from './icons';
import { addBox, clipBadge, downloadButton, waitingBlock } from './media';

/** L'onglet Médiathèque de l'Atelier : ajouter, choisir un visuel, voir sa fiche et ses cadrages. */

export type ZoneDef = MediaItem['zoneDefs'][number];

export const KIND_LABEL: Record<string, string> = {
  capture: 'Capture', photo: 'Photo', illustration: 'Illustration', maquette: 'Maquette', asset: 'Élément graphique', marketing: 'Visuel marketing',
};

export const ZONE_COLORS = ['#f5c542', '#4cc9f0', '#f72585', '#80ed99'];

/** La partie de l'image que montre la vidéo verticale pour ce cadrage (même calcul que ShortVideo). */
export function zoneRect(z: ZoneDef, w: number, h: number) {
  const [vw, vh] = z.fit === 'contain' ? [1000, Math.min(1180, (1000 * h) / w)] : [1080, 1920];
  const scale = Math.max(vw / w, vh / h) * Math.max(1, z.zoom);
  const fw = Math.min(1, vw / scale / w);
  const fh = Math.min(1, vh / scale / h);
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  return { x: clamp(z.x - fw / 2, 1 - fw), y: clamp(z.y - fh / 2, 1 - fh), w: fw, h: fh };
}

const fitLabel = (z: ZoneDef) => (z.fit === 'contain' ? 'image entière' : 'plein cadre');

/** Où va le visuel choisi : la scène qu'on remplace, la scène sélectionnée, ou une nouvelle scène. */
export type Target = number | 'new';

type Opts = {
  pickFor: Target | null; selected: number | null; filter: string; sheet: string | null; zone: string | null; moment: string | null; all: boolean; scenes: number;
};

type Clip = NonNullable<MediaItem['video']>;

/** Les passages d'un clip : les revoir, les choisir, les ajuster à l'instant du lecteur. */
function momentsBlock(clip: Clip, chosen: string | null) {
  const current = clip.moments.find((x) => x.name === chosen) ?? clip.moments[0] ?? null;
  const rows = clip.moments
    .map((mo) => `<div class="moment-row ${mo.name === current?.name ? 'on' : ''}">
      <button class="moment-pick" data-sheet-moment="${esc(mo.name)}" title="Choisir et revoir ce passage">${icon('play', 11)}<b>${clipTime(mo.start, true)} – ${clipTime(mo.end, true)}</b><span>${esc(mo.description || mo.name)}</span></button>
      <span class="moment-tools">
        <button class="ghost small" data-moment-set="${esc(mo.name)}|start" title="Le passage commence à l’instant du lecteur">Début ici</button>
        <button class="ghost small" data-moment-set="${esc(mo.name)}|end" title="Le passage finit à l’instant du lecteur">Fin ici</button>
        <button class="ghost icon-btn" data-moment-remove="${esc(mo.name)}" aria-label="Retirer ce passage">${icon('x', 12)}</button>
      </span>
    </div>`)
    .join('');
  return `<div class="sheet-moments"><span class="muted small-text">Passages du clip · ${clipTime(clip.duration)} · ${clip.audio ? 'avec son' : 'sans son'}</span>
    ${rows || '<p class="muted small-text">Pas encore de passage : place le lecteur et ajoutes-en un.</p>'}
    <button class="ghost small" data-moment-add>${icon('plus', 13)} Nouveau passage à l’instant du lecteur</button></div>`;
}

function sheetView(p: Project, m: MediaItem, o: Opts) {
  const url = fileUrl(m.thumb);
  const clip = m.video;
  const zones = m.zoneDefs;
  const current = zones.find((z) => z.name === o.zone) ?? zones[0] ?? null;
  const rects = m.width && m.height
    ? zones
        .map((z, i) => {
          const r = zoneRect(z, m.width!, m.height!);
          const on = z.name === current?.name;
          return `<span class="zone-rect ${on ? 'on' : ''}" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%;--zone:${ZONE_COLORS[i % ZONE_COLORS.length]}"><b>${esc(z.name)}</b></span>`;
        })
        .join('')
    : '';
  const scene = o.pickFor ?? o.selected;
  const use = current && m.usable
    ? `<div class="row">
        ${typeof scene === 'number' ? `<button class="small primary" data-sheet-use="${scene}">${icon('image', 13)} Mettre dans la scène ${scene + 1}</button>` : ''}
        ${o.scenes < 6 ? `<button class="small ${typeof scene === 'number' ? '' : 'primary'}" data-sheet-use="new">${icon('plus', 13)} Nouvelle scène</button>` : ''}
      </div>`
    : '';
  return `
    <button class="ghost small sheet-back" data-sheet-close>${icon('left', 14)} Médiathèque</button>
    <div class="sheet-image ${clip ? 'clip' : ''}" style="${m.width && m.height ? `aspect-ratio:${m.width}/${m.height};width:min(100%, ${Math.round((420 * m.width) / m.height)}px)` : ''}">
      ${clip?.src
        ? `<video src="${fileUrl(clip.src)}" ${url ? `poster="${url}"` : ''} controls playsinline preload="metadata" data-clip-player></video>`
        : url ? `<img src="${url}" alt="" />` : `<span class="muted">${clip ? 'clip en préparation' : 'pas encore converti'}</span>`}${rects}
    </div>
    <p class="muted small-text">${clip ? 'Clip vidéo · ' : ''}${esc(KIND_LABEL[m.kind ?? ''] ?? 'Capture')}${m.width ? ` · ${m.width}×${m.height}` : ''}${m.usedBy ? ` · ${m.usedBy} post${m.usedBy > 1 ? 's' : ''}` : ''} · <code>${esc(m.id)}</code></p>
    <p class="sheet-desc">${esc(m.description)}</p>
    ${zones.length
      ? `<div class="sheet-zones"><span class="muted small-text">Cadrages pour la vidéo verticale</span>
          <div class="row">${zones.map((z, i) => `<button class="zone-chip ${z.name === current?.name ? 'on' : ''}" data-sheet-zone="${esc(z.name)}" style="--zone:${ZONE_COLORS[i % ZONE_COLORS.length]}">${esc(z.name)} <span class="muted">${fitLabel(z)}</span></button>`).join('')}</div></div>`
      : '<p class="muted small-text">Pas de cadrage : ce visuel ne peut pas passer en vidéo.</p>'}
    ${clip ? momentsBlock(clip, o.moment) : ''}
    ${use}
    <label class="toggle"><input type="checkbox" data-usable="${esc(p.id)}|${esc(m.id)}" ${m.usable ? 'checked' : ''} ${zones.length ? '' : 'disabled'} /> Utilisable en vidéo</label>
    <div class="row"><button class="ghost small" data-media-cite="${esc(m.id)}">${icon('message', 13)} Citer à Claude</button>${downloadButton(p.id, m.id)}</div>`;
}

export function mediaTab(p: Project, o: Opts) {
  const sheet = o.sheet ? p.media.find((m) => m.id === o.sheet) : null;
  if (sheet) return sheetView(p, sheet, o);
  const q = o.filter.trim().toLowerCase();
  const shown = p.media.filter((m) => o.all || m.usable);
  const hidden = p.media.length - shown.length;
  const head = o.pickFor === null
    ? 'Clique un visuel pour voir sa fiche et ses cadrages.'
    : o.pickFor === 'new' ? 'Choisis le visuel de la nouvelle scène.' : `Choisis le nouveau visuel de la scène ${o.pickFor + 1}.`;
  const card = (m: MediaItem) => {
    const url = fileUrl(m.thumb);
    const match = !q || m.description.toLowerCase().includes(q) || m.id.includes(q);
    return `<div class="pick ${m.usable ? '' : 'off'}" ${match ? '' : 'hidden'} title="${esc(m.description)}" data-pick-id="${esc(m.id)}">
      <button class="atelier-thumb" ${o.pickFor !== null && m.usable ? `data-pick="${esc(m.id)}"` : `data-media-sheet="${esc(m.id)}"`}>${url ? `<img src="${url}" alt="" loading="lazy" />` : ''}${m.video ? clipBadge(m.video.duration) : ''}</button>
      ${o.pickFor !== null ? `<button class="icon-btn pick-info" data-media-sheet="${esc(m.id)}" title="Fiche et cadrages">${icon('search', 12)}</button>` : ''}
      <span class="pick-text">${esc(m.description)}</span>
    </div>`;
  };
  return `
    ${addBox(true)}
    ${waitingBlock(p.id)}
    <p class="muted small-text">${head}</p>
    <div class="media-search">${icon('search', 14)}<input type="search" placeholder="Chercher dans les descriptions" value="${esc(o.filter)}" data-media-filter /></div>
    <div class="pick-grid">${shown.map(card).join('') || '<p class="muted">Pas encore de visuel utilisable : ajoute des fichiers ci-dessus.</p>'}</div>
    ${hidden || o.all ? `<button class="ghost small" data-media-all>${o.all ? 'Masquer les visuels exclus' : `Voir aussi les ${hidden} visuel${hidden > 1 ? 's' : ''} exclu${hidden > 1 ? 's' : ''} des vidéos`}</button>` : ''}
    <div class="row"><button class="ghost small" data-page="media">${icon('folder', 13)} Page Médiathèque</button><button class="ghost small" data-atelier-ask-visual>${icon('sparkles', 13)} Demander un visuel à Claude</button></div>`;
}
