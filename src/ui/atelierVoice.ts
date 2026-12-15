import { convertFileSrc } from '@tauri-apps/api/core';
import type { Detail } from './atelierApi';
import { A, fail, hooks, projectId } from './atelierState';
import { chat } from './chatState';
import { esc } from './format';
import { icon } from './icons';
import { goProject } from './state';
import { voiceApi } from './voiceApi';

/**
 * La voix off d'une vidéo de l'Atelier : l'interrupteur, la phrase de chaque scène, l'écoute.
 * Les phrases qui manquent sont générées seules (VoxCPM2, sur ce Mac), une fois par texte, hors réponse de Claude.
 */

const V = {
  busy: false,
  /** Phrases déjà demandées au modèle de voix (sans succès ou en cours) : on ne relance pas en boucle. */
  tried: new Set<string>(),
  audio: null as HTMLAudioElement | null,
  playing: null as number | null,
};

const plain = (text: string) => text.replace(/\*/g, '').trim();

const missing = (d: Detail) => (d.voice?.lines ?? []).filter((l) => l.text && !l.src).map((l) => l.text!);

/** Sous le modèle : l'interrupteur et l'état des phrases. */
export function voiceBlock(d: Detail) {
  const v = d.voice;
  if (!v || !d.post) return '';
  if (!v.name) {
    return `<div class="voice-field off">
      <span class="voice-title">${icon('mic', 14)} Voix off</span>
      <span class="muted small-text">Pas encore de voix pour ce projet.</span>
      <button class="ghost small" data-voice-setup>Choisir une voix</button>
    </div>`;
  }
  const spoken = v.lines.filter((l) => l.text);
  const ready = spoken.filter((l) => l.src).length;
  const left = missing(d).length;
  const why = d.post.voice === undefined ? (v.byTemplate ? ' · mise d’office pour ce modèle' : '') : '';
  const state = !v.on
    ? `« ${esc(v.name)} »${v.byTemplate ? '' : ' · coupée d’office pour ce modèle'}`
    : V.busy
      ? 'La voix dit les phrases…'
      : `« ${esc(v.name)} » · ${ready}/${spoken.length} phrase${spoken.length > 1 ? 's' : ''} prête${ready > 1 ? 's' : ''}${why}`;
  return `<div class="voice-field ${v.on ? 'on' : ''}">
    <label class="toggle voice-title"><input type="checkbox" data-post-field="voice" ${v.on ? 'checked' : ''} /> ${icon('mic', 14)} Voix off</label>
    <span class="muted small-text">${state}</span>
    ${v.on && left && !V.busy ? `<button class="ghost small" data-voice-generate>${icon('refresh', 13)} Générer ${left > 1 ? `les ${left} phrases` : 'la phrase'}</button>` : ''}
  </div>`;
}

/** Dans la carte d'une scène : la phrase dite, modifiable, et son écoute. */
export function voiceLine(d: Detail, i: number) {
  const v = d.voice;
  const s = d.post?.scenes[i];
  if (!v?.on || !v.name || !s) return '';
  const line = v.lines[i];
  const shown = plain(i === 0 ? (d.post!.hook ?? '') : (s.text ?? ''));
  const length = line?.seconds ? `${line.seconds.toFixed(1).replace('.', ',')} s` : line?.text ? (V.busy ? 'en cours…' : 'à générer') : 'muette';
  const playing = V.playing === i;
  return `<div class="voice-line">
    <button type="button" class="ghost icon-btn" data-voice-play="${i}" ${line?.src ? '' : 'disabled'} aria-label="${playing ? 'Arrêter' : 'Écouter la phrase'}">${icon(playing ? 'pause' : 'volume', 14)}</button>
    <label class="grow">Voix · ${length}<input data-scene-field="${i}|say" value="${esc(s.say ?? '')}" placeholder="${esc(shown ? `Dit le texte : ${shown}` : 'Muette : écris une phrase pour qu’elle parle')}" /></label>
  </div>`;
}

async function generate() {
  const id = A.open;
  if (!id || V.busy) return;
  V.busy = true;
  hooks.render();
  try {
    const d = await voiceApi.atelier(projectId(), id);
    if (A.open === id) A.detail = d;
  } catch (e) {
    fail(e);
  } finally {
    V.busy = false;
    hooks.render();
  }
}

/** Après un chargement ou une retouche : génère les phrases qui manquent, une fois par texte. */
export function autoVoice() {
  const d = A.detail;
  // La vidéo d'exemple d'un modèle n'a pas de voix à faire.
  if (!d?.voice?.on || !d.voice.name || V.busy || !A.open || d.model) return;
  // Pendant que Claude écrit, le texte change encore.
  if (chat.busy && chat.context === d.context) return;
  const left = missing(d);
  if (!left.length) return;
  const key = `${projectId()}|${A.open}|${left.join('\u0001')}`;
  if (V.tried.has(key)) return;
  V.tried.add(key);
  void generate();
}

function play(i: number) {
  const d = A.detail;
  const src = d?.voice?.lines[i]?.src;
  V.audio?.pause();
  if (V.playing === i || !src || !d?.preview) {
    V.playing = null;
    return hooks.render();
  }
  A.player?.pause();
  V.audio = new Audio(convertFileSrc(`${d.preview.assetsDir}/${src}`));
  V.playing = i;
  V.audio.onended = () => {
    V.playing = null;
    hooks.render();
  };
  V.audio.play().catch((e) => {
    V.playing = null;
    fail(e);
  });
  hooks.render();
}

/** Clic dans l'Atelier ; true s'il concerne la voix off. */
export function onVoiceClick(t: HTMLElement): boolean {
  if (t.closest('[data-voice-setup]')) {
    if (A.project) goProject(A.project, 'voice');
    return true;
  }
  if (t.closest('[data-voice-generate]')) {
    void generate();
    return true;
  }
  const p = t.closest<HTMLElement>('[data-voice-play]');
  if (p) {
    play(Number(p.dataset.voicePlay));
    return true;
  }
  return false;
}

/** En quittant la vidéo : plus de son. */
export function stopVoice() {
  V.audio?.pause();
  V.audio = null;
  V.playing = null;
}
