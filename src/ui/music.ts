import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import type { Project } from './api';
import { dateTime, esc } from './format';
import { icon } from './icons';
import { identityTabs } from './shell';
import { app, rerender, toast } from './state';

/**
 * Page « Musique » d'un projet : son style décrit en anglais, et les morceaux composés d'après lui sur
 * ce Mac par ACE-Step (installé depuis Réglages › Modèles IA). Les vidéos du projet en prennent un,
 * toujours le même pour une vidéo.
 */

type Style = { prompt: string; bpm?: number | null; seconds: number };
type Track = { file: string; path: string; prompt: string; seconds: number; bpm: number | null; created: string; metas: Record<string, unknown> | null };
type ProjectMusic = { ready: boolean; style: Style; tracks: Track[]; shared: number };

const MU = {
  project: null as string | null,
  data: null as ProjectMusic | null,
  /** Le style en cours de frappe (pas encore enregistré). */
  draft: null as Style | null,
  busy: null as 'save' | 'compose' | string | null,
  removing: null as string | null,
};

const EXAMPLES = [
  'playful medieval mystery, lute and pizzicato strings, light percussion, curious and witty',
  'cozy lo-fi hip hop, soft piano, vinyl crackle, relaxed',
  'epic orchestral adventure, brass and taiko drums, heroic',
];

async function load(project: string) {
  try {
    const data = await invoke<ProjectMusic>('music_project', { gameId: project });
    if (MU.project !== project) return;
    MU.data = data;
    MU.draft = { ...data.style };
  } catch (e) {
    toast(String(e), 'error');
  }
  rerender();
}

const metaLine = (t: Track) => {
  const m = t.metas ?? {};
  const bits = [`${t.seconds} s`, m.bpm ? `${m.bpm} BPM` : t.bpm ? `${t.bpm} BPM` : null, typeof m.keyscale === 'string' ? m.keyscale : null, dateTime(t.created)];
  return bits.filter(Boolean).map((b) => esc(String(b))).join(' · ');
};

function trackRow(t: Track) {
  const confirming = MU.removing === t.file;
  return `<div class="mu-track">
    <div class="mu-track-head"><span class="small-text muted">${metaLine(t)}</span>
      ${confirming
        ? `<span><button class="small danger" data-mu-remove-confirm="${esc(t.file)}" ${MU.busy ? 'disabled' : ''}>Retirer</button> <button class="ghost small" data-mu-remove-cancel>Annuler</button></span>`
        : `<button class="ghost icon-btn" data-mu-remove="${esc(t.file)}" title="Retirer ce morceau" aria-label="Retirer ce morceau">${icon('trash', 13)}</button>`}
    </div>
    <audio controls preload="none" src="${esc(convertFileSrc(t.path))}"></audio>
    <span class="small-text mu-prompt">${esc(t.prompt)}</span>
  </div>`;
}

function body(d: ProjectMusic, s: Style) {
  const missing = d.ready
    ? `<p class="vo-status on">${icon('ok', 14)} Morceaux composés sur ce Mac par ACE-Step 1.5 · licence MIT, usage commercial permis, sans réclamation de droits</p>`
    : `<div class="card vo-missing"><span>${icon('alert', 15)} Le modèle de musique (ACE-Step 1.5, 17 Go) n’est pas installé.</span>
        <button class="small" data-settings-section="models">Installer dans Réglages › Modèles IA</button></div>`;
  const composing = MU.busy === 'compose';
  const fallback = d.shared
    ? `Sans morceau ici, les vidéos prennent ceux déposés dans le dossier de musique de l’app (${d.shared}).`
    : 'Sans morceau, les vidéos restent sans musique.';
  return `${missing}
    <section class="card mu-style">
      <label class="vo-free">Style de musique, en anglais<textarea data-mu-field="prompt" rows="2" maxlength="500" placeholder="${esc(EXAMPLES[0])}">${esc(s.prompt)}</textarea></label>
      <div class="mu-examples">${EXAMPLES.map((e) => `<button class="chip" data-mu-example="${esc(e)}">${esc(e.split(',')[0])}</button>`).join('')}</div>
      <div class="vo-design-row">
        <label>Durée (s)<input type="number" min="10" max="600" step="5" data-mu-field="seconds" value="${s.seconds}" /></label>
        <label>Tempo (BPM, facultatif)<input type="number" min="30" max="300" data-mu-field="bpm" value="${s.bpm ?? ''}" placeholder="auto" /></label>
        <button class="small" data-mu-compose ${MU.busy || !d.ready || !s.prompt.trim() ? 'disabled' : ''}>${icon('music', 13)} ${composing ? 'ACE-Step compose… (2 à 4 min)' : 'Composer un morceau'}</button>
      </div>
      <p class="hint">Chaque morceau est unique. La durée la plus longue de tes vidéos suffit : la musique ne boucle pas, elle s’efface à la fin.</p>
    </section>
    ${d.tracks.length ? `<h2 class="vo-h">Morceaux du projet</h2>${d.tracks.map(trackRow).join('')}` : ''}
    <p class="muted small-text">Chaque vidéo prend un de ces morceaux, toujours le même pour une vidéo. ${fallback}</p>`;
}

export function musicPage(p: Project) {
  if (MU.project !== p.id) {
    Object.assign(MU, { project: p.id, data: null, draft: null, busy: null, removing: null });
    void load(p.id);
  }
  const d = MU.data;
  return `<div class="page voice-page music-page" style="--project:${esc(p.color)}">
    <header class="page-head"><div><p class="eyebrow">${esc(p.name)}</p><h1>Identité</h1></div></header>
    ${identityTabs(p, 'music')}
    <header class="page-head sub"><div><p class="lead">La musique des vidéos du projet, composée sur ce Mac d’après un style que tu décris.</p></div></header>
    ${d && MU.draft ? body(d, MU.draft) : '<p class="muted">Chargement…</p>'}
  </div>`;
}

// ---------------------------------------------------------------- actions

async function run(busy: string, job: () => Promise<void>) {
  MU.busy = busy;
  rerender();
  try {
    await job();
  } catch (e) {
    toast(String(e), 'error');
  } finally {
    MU.busy = null;
    rerender();
  }
}

const styleToSave = (): Style | null => {
  const s = MU.draft;
  if (!s) return null;
  return { prompt: s.prompt.trim(), seconds: Number(s.seconds) || 60, bpm: s.bpm ? Number(s.bpm) : null };
};

async function compose() {
  const project = MU.project;
  const style = styleToSave();
  if (!project || !style) return;
  await run('compose', async () => {
    await invoke<ProjectMusic>('music_style_save', { gameId: project, style });
    MU.data = await invoke<ProjectMusic>('music_compose', { gameId: project });
    toast('Morceau composé : écoute-le ci-dessous.');
  });
}

async function remove(file: string) {
  const project = MU.project;
  if (!project) return;
  await run(`remove:${file}`, async () => {
    MU.data = await invoke<ProjectMusic>('music_remove', { gameId: project, file });
    MU.removing = null;
  });
}

const onPage = () => app.route.view === 'project' && app.route.page === 'music';

export function musicRouteChanged() {
  if (!onPage()) MU.project = null;
}

export function initMusic() {
  const root = document.querySelector('#view-project') as HTMLElement;
  root.addEventListener('click', (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLElement;
    const el = (name: string) => t.closest<HTMLElement>(`[${name}]`);
    const example = el('data-mu-example')?.dataset.muExample;
    if (example && MU.draft) {
      MU.draft.prompt = example;
      return rerender();
    }
    if (el('data-mu-compose')) return void compose();
    const removeFile = el('data-mu-remove')?.dataset.muRemove;
    if (removeFile || el('data-mu-remove-cancel')) {
      MU.removing = removeFile ?? null;
      return rerender();
    }
    const confirmFile = el('data-mu-remove-confirm')?.dataset.muRemoveConfirm;
    if (confirmFile) return void remove(confirmFile);
  });
  // Le style suit la frappe : un rafraîchissement de la page ne le perd pas.
  root.addEventListener('input', (ev) => {
    if (!onPage() || !MU.draft) return;
    const t = ev.target as HTMLInputElement;
    const field = t.dataset.muField;
    if (field === 'prompt') MU.draft.prompt = t.value;
    else if (field === 'seconds') MU.draft.seconds = Number(t.value);
    else if (field === 'bpm') MU.draft.bpm = t.value ? Number(t.value) : null;
    if (field === 'prompt') {
      const btn = root.querySelector<HTMLButtonElement>('[data-mu-compose]');
      if (btn && !MU.busy && MU.data?.ready) btn.disabled = !t.value.trim();
    }
  });
}
