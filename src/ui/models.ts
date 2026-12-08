import { invoke } from '@tauri-apps/api/core';
import { esc } from './format';
import { icon } from './icons';
import { app, rerender, toast } from './state';

/**
 * Réglages › Installation, les modèles qui tournent sur ce Mac (voix, musique, clips animés). Chacun
 * montre son poids, sa licence et la mémoire qu'il demande ; on l'installe ou le retire d'ici. Le suivi
 * des téléchargements (la page et la pastille d'installation) est dans setup.ts.
 */

export type ModelId = 'voice' | 'music' | 'video';

export type Job = { running: boolean; step: string; index: number; steps: number; doneBytes: number | null; totalBytes: number | null; error: string | null };

type Model = {
  id: ModelId;
  name: string;
  role: string;
  about: string;
  licence: string;
  conditions: string;
  downloadGb: number;
  diskGb: number;
  memoryGb: number;
  speed: string;
  appleSilicon: boolean;
  installed: boolean;
  outdated: boolean;
  sizeBytes: number;
  job: Job | null;
};

type Overview = { home: string; freeBytes: number | null; memoryGb: number | null; chip: string | null; appleSilicon: boolean; models: Model[] };

const M = {
  data: null as Overview | null,
  error: null as string | null,
  /** Modèle dont l'installation ou la suppression attend sa confirmation. */
  confirm: null as { id: ModelId; what: 'install' | 'remove' } | null,
  busy: null as ModelId | null,
};
/** Une installation vient de commencer : setup.ts la suit. */
let started: () => void = () => {};
export const onModelStarted = (fn: () => void) => (started = fn);

const gb = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: n < 10 ? 1 : 0 })} Go`;
const bytesGb = (b: number) => gb(b / 1e9);

const onPage = () => app.route.view === 'settings' && app.route.section === 'models';

export async function loadModels() {
  try {
    M.data = await invoke<Overview>('models_status');
    M.error = null;
  } catch (e) {
    M.error = String(e);
  }
}

/** Les modèles en cours d'installation, avec leur progression (pour la pastille). */
export const modelsRunning = () => (M.data?.models ?? []).filter((m) => m.job?.running);

/** Prévient de la fin des installations qui tournaient avant la dernière lecture. */
export function modelsFinished(before: ModelId[]) {
  for (const id of before) {
    const m = M.data?.models.find((x) => x.id === id);
    if (m && !m.job?.running) toast(m.job?.error ? `${m.name} : l’installation a échoué` : `${m.name} est installé`, m.job?.error ? 'error' : 'info');
  }
}

/** Où en est le téléchargement : un pourcentage, s'il est connu. */
export function modelPercent(j: Job) {
  return j.doneBytes !== null && j.totalBytes ? Math.min(99, Math.round((j.doneBytes / j.totalBytes) * 100)) : null;
}

function warnings(m: Model, o: Overview) {
  const out: string[] = [];
  if (m.appleSilicon && !o.appleSilicon) out.push('Ne tourne que sur un Mac à puce Apple (M1 ou plus récent).');
  if (o.memoryGb !== null && m.memoryGb > o.memoryGb) out.push(`Demande ${m.memoryGb} Go de mémoire ; ce Mac en a ${o.memoryGb} : ce sera très lent, voire impossible.`);
  else if (o.memoryGb !== null && m.memoryGb === o.memoryGb) out.push(`Prend toute la mémoire du Mac (${o.memoryGb} Go) pendant qu’il travaille : ferme les grosses apps avant.`);
  const missing = m.diskGb * 1e9 - m.sizeBytes;
  if (!m.installed && o.freeBytes !== null && missing > o.freeBytes) out.push(`Pas assez de place : il faut ${gb(m.diskGb)}, il reste ${bytesGb(o.freeBytes)}.`);
  return out;
}

function progress(j: Job) {
  const pct = modelPercent(j);
  const bytes = j.doneBytes !== null && j.totalBytes ? ` · ${bytesGb(j.doneBytes)} sur ${bytesGb(j.totalBytes)}` : '';
  return `<div class="md-progress">
    <div class="md-step">${icon('download', 13)} Étape ${j.index || 1} sur ${j.steps || '…'} : ${esc(j.step)}${bytes}</div>
    <div class="md-bar"><span style="width:${pct ?? Math.round(((j.index - 1) / Math.max(1, j.steps)) * 100)}%"></span></div>
    <p class="hint">Tu peux continuer à travailler : l’installation se poursuit en fond. Ne quitte pas l’app avant la fin.</p>
  </div>`;
}

function actions(m: Model, o: Overview) {
  if (m.job?.running) return '';
  const blocked = (m.appleSilicon && !o.appleSilicon) || M.busy !== null;
  const c = M.confirm?.id === m.id ? M.confirm.what : null;
  if (c === 'install') {
    return `<div class="md-confirm">
      <span>Télécharger ${gb(m.downloadGb)} (${gb(m.diskGb)} sur le disque, dans le dossier des modèles) ?</span>
      <button class="small" data-model-install="${m.id}">Installer</button>
      <button class="ghost small" data-model-cancel>Annuler</button>
    </div>`;
  }
  if (c === 'remove') {
    return `<div class="md-confirm">
      <span>Supprimer ${esc(m.name)} et libérer ${bytesGb(m.sizeBytes)} ? Ce qu’il a déjà créé (voix, morceaux) reste.</span>
      <button class="small danger" data-model-remove="${m.id}">Supprimer</button>
      <button class="ghost small" data-model-cancel>Annuler</button>
    </div>`;
  }
  const install = m.installed ? '' : `<button class="small" data-model-ask="install|${m.id}" ${blocked ? 'disabled' : ''}>${icon('download', 13)} ${m.outdated ? 'Mettre à jour' : m.job?.error ? 'Réessayer' : 'Installer'}</button>`;
  const remove = m.sizeBytes > 0 ? `<button class="ghost small" data-model-ask="remove|${m.id}" ${M.busy ? 'disabled' : ''}>${icon('trash', 13)} Supprimer</button>` : '';
  return `<div class="md-actions">${install}${remove}</div>`;
}

function card(m: Model, o: Overview) {
  const state = m.job?.running
    ? `<span class="md-state run">${icon('refresh', 12)} Installation…</span>`
    : m.installed
      ? `<span class="md-state ok">${icon('check', 12)} Installé · ${bytesGb(m.sizeBytes)}</span>`
      : m.outdated
        ? `<span class="md-state warn">${icon('alert', 12)} Mise à jour à faire</span>`
        : m.sizeBytes > 0
          ? `<span class="md-state">Pas installé · ${bytesGb(m.sizeBytes)} déjà téléchargés</span>`
          : '<span class="md-state">Pas installé</span>';
  const warn = warnings(m, o).map((w) => `<p class="md-warn">${icon('alert', 13)} ${esc(w)}</p>`).join('');
  return `<section class="card md-card">
    <div class="md-head"><div><p class="md-role">${esc(m.role)}</p><h2>${esc(m.name)}</h2></div>${state}</div>
    <p>${esc(m.about)}</p>
    <dl class="md-facts">
      <div><dt>Téléchargement</dt><dd>${gb(m.downloadGb)}</dd></div>
      <div><dt>Sur le disque</dt><dd>${gb(m.diskGb)}</dd></div>
      <div><dt>Mémoire conseillée</dt><dd>${m.memoryGb} Go</dd></div>
      <div><dt>Vitesse (Mac M5)</dt><dd>${esc(m.speed)}</dd></div>
    </dl>
    <p class="md-licence"><strong>Licence ${esc(m.licence)}</strong> · ${esc(m.conditions)}</p>
    ${warn}
    ${m.job?.running ? progress(m.job) : ''}
    ${m.job?.error && !m.job.running ? `<p class="error-box">${esc(m.job.error)}</p>` : ''}
    ${actions(m, o)}
  </section>`;
}

export function modelsView() {
  const o = M.data;
  if (!o) return M.error ? `<p class="error-box">${esc(M.error)}</p>` : '<p class="muted">Chargement…</p>';
  const mac = [o.chip, o.memoryGb !== null ? `${o.memoryGb} Go de mémoire` : null, o.freeBytes !== null ? `${bytesGb(o.freeBytes)} libres` : null].filter(Boolean).join(' · ');
  return `<div class="models-page">
    <p class="md-mac">${icon('settings', 14)} Ce Mac : ${esc(mac)}</p>
    ${o.models.map((m) => card(m, o)).join('')}
    <p class="hint">Les modèles tournent un par un, seulement quand l’app en a besoin, puis rendent la mémoire. Ils sont rangés dans <code>${esc(o.home)}</code> (et le cache de Hugging Face pour certains poids).</p>
  </div>`;
}

async function act(id: ModelId, command: 'models_install' | 'models_uninstall') {
  M.busy = id;
  M.confirm = null;
  rerender();
  try {
    M.data = await invoke<Overview>(command, { id });
    if (command === 'models_uninstall') toast('Modèle supprimé');
  } catch (e) {
    toast(String(e), 'error');
  }
  M.busy = null;
  started();
  rerender();
}

export function initModels() {
  document.addEventListener('click', (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLElement;
    const ask = t.closest<HTMLElement>('[data-model-ask]')?.dataset.modelAsk;
    if (ask) {
      const [what, id] = ask.split('|') as ['install' | 'remove', ModelId];
      M.confirm = { id, what };
      return rerender();
    }
    if (t.closest('[data-model-cancel]')) {
      M.confirm = null;
      return rerender();
    }
    const install = t.closest<HTMLElement>('[data-model-install]')?.dataset.modelInstall as ModelId | undefined;
    if (install) return void act(install, 'models_install');
    const remove = t.closest<HTMLElement>('[data-model-remove]')?.dataset.modelRemove as ModelId | undefined;
    if (remove) return void act(remove, 'models_uninstall');
  });
}
