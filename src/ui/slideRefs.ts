import { open as chooseFiles } from '@tauri-apps/plugin-dialog';
import type { Project } from './api';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { openPicker } from './mediaPicker';
import { toast } from './state';

/**
 * Images de référence d'une diapositive dessinée par Codex : des visuels de la médiathèque (leur id)
 * ou des fichiers du Mac (chemin absolu). Codex s'en inspire pour le style, les personnages, les couleurs.
 * Gardées par diapositive (`<projet>|<post>|<index>`) le temps de la session.
 */

const MAX = 4;
const refs = new Map<string, string[]>();

export const refsOf = (key: string) => refs.get(key) ?? [];

const nameOf = (p: Project, r: string) => {
  const m = r.startsWith('/') ? null : p.media.find((x) => x.id === r);
  return m ? m.description || m.id : (r.split('/').pop() ?? r);
};

const chip = (p: Project, key: string, r: string) => {
  const m = r.startsWith('/') ? null : p.media.find((x) => x.id === r);
  const url = m ? fileUrl(m.thumb) : null;
  const look = url ? `<img src="${url}" alt="" />` : `${icon('image', 13)}<span class="ref-name">${esc(nameOf(p, r))}</span>`;
  return `<span class="ref-chip" title="${esc(nameOf(p, r))}">${look}<button type="button" class="ref-remove" data-ref-remove="${esc(key)}" data-ref="${esc(r)}" aria-label="Retirer la référence">${icon('x', 11)}</button></span>`;
};

/** Sous la consigne de l'image : les références choisies, et de quoi en ajouter. */
export function refsField(p: Project | undefined, key: string, busy: boolean) {
  if (!p) return '';
  const list = refsOf(key);
  const add =
    list.length < MAX && !busy
      ? `<button type="button" class="ghost small" data-ref-browse="${esc(key)}">${icon('image', 13)} Médiathèque</button>
         <button type="button" class="ghost small" data-ref-file="${esc(key)}">${icon('paperclip', 13)} Fichier…</button>`
      : '';
  return `<div class="slide-refs">
      <span class="ref-label">Références</span>
      ${list.map((r) => chip(p, key, r)).join('')}
      ${add}
      <span class="muted small-text">${list.length ? 'Codex s’en inspire : style, personnages, couleurs.' : 'Facultatif : des images dont Codex s’inspire.'}</span>
    </div>`;
}

function toggle(key: string, r: string) {
  const list = refsOf(key);
  if (list.includes(r)) refs.set(key, list.filter((x) => x !== r));
  else if (list.length >= MAX) toast(`${MAX} images de référence au plus`, 'error');
  else refs.set(key, [...list, r]);
}

async function addFiles(key: string, rerender: () => void) {
  const picked = await chooseFiles({ multiple: true, title: 'Images de référence', filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
  const paths = Array.isArray(picked) ? picked : picked ? [picked] : [];
  for (const path of paths) if (!refsOf(key).includes(path)) toggle(key, path);
  rerender();
}

/** Clic dans le champ des références ; true s'il est traité. */
export function onRefsClick(t: HTMLElement, rerender: () => void): boolean {
  const el = (name: string) => t.closest<HTMLElement>(`[${name}]`);
  const browse = el('data-ref-browse');
  if (browse) {
    const key = browse.dataset.refBrowse!;
    // Les fichiers du Mac déjà choisis comptent aussi dans les quatre.
    const pick = (r: string) => (toggle(key, r), rerender(), refsOf(key));
    openPicker({ project: key.split('|')[0], kind: 'image', described: true, target: 'les références de Codex', use: 'Ajouter', current: refsOf(key), many: { max: MAX, toggle: pick } });
    return true;
  }
  const drop = el('data-ref-remove');
  if (drop) {
    toggle(drop.dataset.refRemove!, drop.dataset.ref!);
    rerender();
    return true;
  }
  const file = el('data-ref-file');
  if (file) {
    void addFiles(file.dataset.refFile!, rerender);
    return true;
  }
  return false;
}
