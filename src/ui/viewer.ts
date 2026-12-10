import { revealItemInDir } from '@tauri-apps/plugin-opener';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { toast } from './state';

/**
 * La visionneuse : une image, une vidéo ou un son en grand, par-dessus l'app. Flèches pour passer au
 * suivant, clic sur une image pour la voir en taille réelle, Échap ou clic à côté pour fermer.
 */

export type Kind = 'image' | 'video' | 'audio';
export type MediaFile = { path: string; kind: Kind; stamp: number; poster: string | null };

export const nameOf = (path: string) => path.split('/').pop() || path;
/** L'adresse du fichier pour la page ; sa date la change quand il est refait sous le même nom. */
export const mediaUrl = (f: MediaFile) => `${fileUrl(f.path)}${f.stamp ? `?v=${f.stamp}` : ''}`;

const V = { files: [] as MediaFile[], at: 0, box: null as HTMLDialogElement | null };

function stage(f: MediaFile) {
  const url = esc(mediaUrl(f));
  if (f.kind === 'video') return `<video src="${url}" ${f.poster ? `poster="${esc(fileUrl(f.poster))}"` : ''} controls autoplay playsinline></video>`;
  if (f.kind === 'audio') return `<div class="vw-sound">${icon('music', 44)}<audio src="${url}" controls autoplay></audio></div>`;
  return `<img src="${url}" alt="${esc(nameOf(f.path))}" data-vw-zoom />`;
}

function render() {
  const f = V.files[V.at];
  const many = V.files.length > 1;
  V.box!.innerHTML = `<header class="vw-bar"><span class="vw-name" title="${esc(f.path)}">${esc(nameOf(f.path))}</span>
      ${many ? `<span class="vw-count">${V.at + 1} / ${V.files.length}</span>` : ''}
      <button type="button" class="small" data-vw-reveal>${icon('folder', 13)} Voir dans le Finder</button>
      <button type="button" class="ghost icon-btn" data-vw-close aria-label="Fermer">${icon('x', 16)}</button></header>
    <div class="vw-stage" tabindex="-1">${stage(f)}</div>
    ${many ? `<button type="button" class="vw-step prev" data-vw-step="-1" aria-label="Précédent">${icon('left', 22)}</button><button type="button" class="vw-step next" data-vw-step="1" aria-label="Suivant">${icon('right', 22)}</button>` : ''}`;
  const failed = () => (V.box!.querySelector('.vw-stage')!.innerHTML = '<p class="vw-failed">Ce fichier ne se lit pas ici. Ouvre-le depuis le Finder.</p>');
  V.box!.querySelector('.vw-stage img, .vw-stage video, .vw-stage audio')?.addEventListener('error', failed);
  V.box!.querySelector<HTMLElement>('.vw-stage')!.focus();
}

function step(by: number) {
  if (V.files.length < 2) return;
  V.at = (V.at + by + V.files.length) % V.files.length;
  render();
}

function onClick(ev: MouseEvent) {
  const t = ev.target as HTMLElement;
  // Le clic reste dans la visionneuse : la page dessous n'en fait rien.
  ev.stopPropagation();
  const by = t.closest<HTMLElement>('[data-vw-step]')?.dataset.vwStep;
  if (by) return step(Number(by));
  if (t.closest('[data-vw-reveal]')) return void revealItemInDir(V.files[V.at].path).catch((e) => toast(String(e), 'error'));
  if (t.matches('[data-vw-zoom]')) return void t.closest('.vw-stage')!.classList.toggle('full');
  if (t.closest('[data-vw-close]') || t.matches('.vw-stage, dialog')) V.box!.close();
}

function onKey(ev: KeyboardEvent) {
  // Ni l'atelier ni l'éditeur de carrousel, dessous, ne doivent réagir aux flèches ou à Échap.
  ev.stopPropagation();
  const t = ev.target as HTMLElement;
  if (t instanceof HTMLMediaElement) return;
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
    ev.preventDefault();
    step(ev.key === 'ArrowLeft' ? -1 : 1);
  } else if (ev.key === ' ' && !t.closest('button')) {
    const media = V.box!.querySelector<HTMLMediaElement>('video, audio');
    if (!media) return;
    ev.preventDefault();
    if (media.paused) void media.play();
    else media.pause();
  }
}

export function openViewer(files: MediaFile[], at: number) {
  if (!files.length) return;
  if (!V.box) {
    V.box = document.createElement('dialog');
    V.box.className = 'viewer';
    V.box.ariaLabel = 'Aperçu';
    V.box.addEventListener('click', onClick);
    V.box.addEventListener('keydown', onKey);
    // Fermée, elle ne garde rien qui joue (sauf si elle vient d'être rouverte : l'événement arrive après coup).
    V.box.addEventListener('close', () => {
      if (!V.box!.open) V.box!.innerHTML = '';
    });
    document.body.append(V.box);
  }
  Object.assign(V, { files, at });
  if (!V.box.open) V.box.showModal();
  render();
}
