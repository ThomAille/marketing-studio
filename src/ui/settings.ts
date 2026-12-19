import { claudeView, loadClaudeSettings } from './settingsClaude';
import { api, type Health, type Project, type Skill, type StudioForm } from './api';
import { appReady, DIRECT, networkCard, savedMessage, type DirectNetwork } from './direct';
import { dateShort, esc } from './format';
import { icon } from './icons';
import { modelsView } from './models';
import { initOnline, loadOnline, onlineView } from './online';
import { loadInstall, setupView } from './setup';
import { updateView } from './update';
import type { SettingsSection } from './state';

type Ctx = { health: Health | null; projects: Project[]; section: SettingsSection };

/** Les sections de Réglages, pour tout le studio : rien qui touche un projet (comptes, commentaires, coulisses se règlent dans le projet). */
export const SETTINGS_SECTIONS: { id: SettingsSection; label: string; lead: string }[] = [
  { id: 'claude', label: 'Iris', lead: '' },
  { id: 'auto', label: 'Pilote automatique', lead: '' },
  { id: 'networks', label: 'Apps des réseaux', lead: 'L’app de chaque réseau, branchée une fois sur ce Mac. Les comptes se relient dans les Réglages de chaque projet.' },
  { id: 'models', label: 'Installation', lead: 'Ce dont l’app a besoin sur ce Mac : les outils, le moteur vidéo, et les modèles d’IA qui tournent ici sans abonnement, chacun installé à la demande.' },
  { id: 'online', label: 'Passer en ligne', lead: 'Copie tes projets dans Iris by Nakiros, la version en ligne. Rien ne s’efface sur ce Mac.' },
  { id: 'about', label: 'À propos', lead: '' },
];

const s = {
  form: null as StudioForm | null,
  skills: [] as Skill[],
  busy: false,
};


let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let refreshApp: () => Promise<void> = async () => {};
let getCtx: () => Ctx = () => ({ health: null, projects: [], section: 'claude' });

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;


/* ── Apps des réseaux ───────────────────────────────────────────────── */

/** Le système seulement : l'app de chaque réseau est-elle branchée sur ce Mac. Les comptes se relient dans chaque projet. */
function networksView(health: Health) {
  const ready = DIRECT.filter((n) => appReady(health, n)).length;
  const summary = [
    `<span class="sum"><i class="ok"></i>${ready} app${ready > 1 ? 's' : ''} branchée${ready > 1 ? 's' : ''} sur ${DIRECT.length}</span>`,
    ready < DIRECT.length ? `<span class="sum"><i class="warn"></i>${DIRECT.length - ready} à brancher</span>` : '',
  ].join('');
  return `
    <div class="sums">${summary}</div>
    <div class="net-grid">${DIRECT.map((n) => networkCard(n, health)).join('')}</div>`;
}

/* ── Automatisation ─────────────────────────────────────────────────── */

const ZONES: string[] = (() => {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
  } catch {
    return [];
  }
})();

function autoView(health: Health, f: StudioForm) {
  const on = !!health.scheduleProgram;
  const last = health.lastRun;
  const zones = ZONES.includes(f.timezone) ? ZONES : [f.timezone, ...ZONES];
  const tz = zones.length > 1
    ? `<select name="timezone" data-autosave>${zones.map((z) => `<option ${z === f.timezone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select>`
    : `<input name="timezone" value="${esc(f.timezone)}" data-autosave />`;
  const job = (name: string, note: string, when: string, state: string, tone: string) =>
    `<div class="set-line"><span class="set-text"><strong>${name}</strong><span>${note}</span></span><span class="mono when">${when}</span><span class="net-state ${tone}"><i></i>${state}</span></div>`;
  const lastState = last
    ? `${esc(dateShort(last.finishedAt))} · ${last.errors.length ? `${last.errors.length} problème${last.errors.length > 1 ? 's' : ''}` : 'tout est bon'}`
    : 'aucun passage';
  const row = (label: string, hint: string, field: string) => `<label class="set-row2"><span class="grow"><b>${label}</b><small>${hint}</small></span>${field}</label>`;
  return `
    <div class="card pad pilot ${on ? '' : 'off'}"><nakiros-iris ${on ? 'class="follow"' : 'state="sleeping"'} style="width:110px"></nakiros-iris>
      <div class="grow"><h2>${on ? 'En marche' : 'En pause'}</h2>
        <p class="muted">${on ? `Chaque matin à ${esc(f.dailyRunTime)}, je prépare la journée. Toutes les 15 minutes, je publie ce qui est prêt. Même app fermée, tant que le Mac est allumé ou en veille.` : 'Rien ne se prépare ni ne part tant que l’app est fermée. Tes posts validés attendent.'}</p></div>
      <button class="${on ? '' : 'primary'}" data-action="${on ? 'uninstall' : 'install'}">${icon(on ? 'pause' : 'play', 15)} ${on ? 'Mettre en pause' : 'Réveiller Iris'}</button></div>
    <form class="card set-list" data-settings="auto">
      ${row('Passage du matin', 'Rend les vidéos, programme à l’avance, traduit les posts prêts. Il ne fait rien écrire à Iris : les posts s’écrivent quand tu les demandes.', `<input name="dailyRunTime" type="time" value="${esc(f.dailyRunTime)}" data-autosave />`)}
      ${row('Rappel pour tes gestes', 'Une notification avec ce qu’il y a à publier toi-même ce jour-là.', `<input name="draftSessionTime" type="time" value="${esc(f.draftSessionTime || '18:00')}" data-autosave />`)}
      ${row('Préparer à l’avance', 'Jours programmés d’avance sur les réseaux.', `<span class="set-num"><input name="scheduleAheadDays" type="number" min="1" max="14" value="${f.scheduleAheadDays}" data-autosave /> jours</span>`)}
      ${row('Fuseau horaire', 'Les heures des posts sont dans ce fuseau.', tz)}
    </form>
    <section class="rsec"><div class="sec-head"><h2>Ce qui tourne</h2></div>
      <section class="card set-list">
        ${job('Passage du matin', `Rend les vidéos, programme ${f.scheduleAheadDays} jours à l’avance, traduit les posts prêts`, `tous les jours ${esc(f.dailyRunTime)}`, on ? lastState : 'en pause', !on ? 'warn' : last?.errors.length ? 'warn' : 'ok')}
        ${job('Publication et suivi', 'Publie à l’heure là où l’app publie seule, suit les brouillons, relève les chiffres et les commentaires', 'toutes les 15 min', on ? 'actif' : 'en pause', on ? 'ok' : 'warn')}
      </section></section>
    <section class="rsec"><div class="sec-head"><h2>Écriture des posts</h2><p>Les méthodes OpenClaudia qu’Iris charge quand elle écrit un lot de posts ou les traduit.</p></div>
      <section class="card pad">
      <form class="form" data-settings="skills">
        <div class="chips">${s.skills.filter((k) => k.featured || f.generationSkills.includes(k.name)).map((k) => `<label class="chip" title="${esc(k.description)}"><input type="checkbox" name="skill" value="${esc(k.name)}" ${f.generationSkills.includes(k.name) ? 'checked' : ''} /> ${esc(k.name)}</label>`).join('')}</div>
        <div class="row"><button class="small">Enregistrer</button></div>
      </form></section></section>
    <p class="hint" style="margin-top:18px">Dossier de travail : <code>${esc(health.workspace)}</code></p>`;
}

/** À propos : la version, la mise à jour, et où sont les données. */
function aboutView() {
  return `<div class="card pad who-iris about"><nakiros-iris still style="width:56px"></nakiros-iris>
      <div class="grow"><b>Marketing Studio</b><p class="muted">Tes projets et tes posts restent sur ce Mac. Iris pense avec Claude ; les voix, la musique et les clips se font ici, sans abonnement. Pour travailler en ligne, à plusieurs : <button type="button" class="link-btn" data-settings-section="online">Réglages › Passer en ligne</button>.</p></div></div>
    <section class="rsec"><div class="sec-head"><h2>Version</h2></div>${updateView()}</section>`;
}

function view() {
  const { health, section } = getCtx();
  const f = s.form;
  if (!f || !health) return '<p class="muted">Chargement…</p>';
  // L'ancienne section des commentaires : ils se règlent dans chaque projet, on ouvre le Pilote automatique.
  const meta = SETTINGS_SECTIONS.find((x) => x.id === (section === 'comments' ? 'auto' : section)) ?? SETTINGS_SECTIONS[0];
  const body =
    meta.id === 'claude' ? claudeView()
    : meta.id === 'auto' ? autoView(health, f)
    : meta.id === 'models' ? `<h2 class="su-title">Les outils</h2>${setupView()}<h2 class="su-title">Les modèles d’IA</h2>${modelsView()}`
    : meta.id === 'online' ? onlineView()
    : meta.id === 'about' ? aboutView()
    : networksView(health);
  return `
  <div class="page settings reglages">
    <header class="page-head"><div><h1>${meta.label}</h1>${meta.lead ? `<p class="lead">${meta.lead}</p>` : ''}</div></header>
    ${body}
  </div>`;
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

/**
 * Ce qui est tapé et pas encore enregistré, et les volets ouverts à la main. L'écran se redessine
 * (retour dans la fenêtre après avoir copié un identifiant, connexion…) sans rien effacer.
 */
const drafts = new Map<string, string | boolean>();
const opened = new Map<string, boolean>();

const formKey = (form: HTMLElement) => `${form.dataset.settings}|${form.dataset.network ?? ''}|`;
const isBox = (el: Field): el is HTMLInputElement => el instanceof HTMLInputElement && el.type === 'checkbox';

function fieldKey(el: Field): string | null {
  if (el.dataset.xHandle !== undefined) return `x-handle|${el.dataset.xHandle}`;
  const form = el.closest<HTMLElement>('form[data-settings]');
  if (!form || !el.name) return null;
  return `${formKey(form)}${el.name}|${isBox(el) ? el.value : ''}`;
}

/** Formulaire enregistré : ce qu'on y avait tapé n'est plus à garder. */
function forget(form: HTMLElement) {
  const prefix = formKey(form);
  for (const k of [...drafts.keys()]) if (k.startsWith(prefix)) drafts.delete(k);
  if (form.dataset.network) opened.delete(`${form.dataset.network}-replace`);
}

export function renderSettings() {
  const root = $('#view-settings');
  const active = document.activeElement;
  const focus = active instanceof HTMLElement && root.contains(active) ? fieldKey(active as Field) : null;
  const caret = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement ? [active.selectionStart, active.selectionEnd] : null;
  root.innerHTML = view();
  root.querySelectorAll<HTMLDetailsElement>('details[data-open-key]').forEach((d) => {
    const open = opened.get(d.dataset.openKey!);
    if (open !== undefined) d.open = open;
  });
  const shown = new Set<string>();
  root.querySelectorAll<Field>('input, textarea, select').forEach((el) => {
    const k = fieldKey(el);
    if (!k) return;
    shown.add(k);
    const v = drafts.get(k);
    if (typeof v === 'boolean' && isBox(el)) el.checked = v;
    else if (typeof v === 'string') el.value = v;
    if (k === focus) {
      el.focus();
      try {
        if (caret && caret[0] !== null && !(el instanceof HTMLSelectElement)) el.setSelectionRange(caret[0], caret[1]);
      } catch {
        // champs sans curseur (heure, nombre)
      }
    }
  });
  for (const k of [...drafts.keys()]) if (!shown.has(k)) drafts.delete(k);
}

export async function loadSettings() {
  try {
    [s.form, s.skills] = await Promise.all([api.studioForm(), api.skills(), loadClaudeSettings(), loadInstall(), getCtx().section === 'online' ? loadOnline() : null]);
  } catch (e) {
    notify(String(e), 'error');
  }
  renderSettings();
}

export function initSettings(ctx: () => Ctx, toast: typeof notify, refresh: () => Promise<void>) {
  // Les réglages du Pilote automatique s'enregistrent dès qu'ils changent.
  document.addEventListener('change', (ev) => {
    const el = (ev.target as HTMLElement).closest('[data-autosave]');
    if (el && el.closest('#view-settings')) el.closest('form')?.requestSubmit();
  });
  getCtx = ctx;
  notify = toast;
  refreshApp = refresh;
  const root = $('#view-settings');
  initOnline(root, toast, renderSettings, () => getCtx().section === 'online' && document.body.dataset.view === 'settings');
  /** Enregistre une partie des réglages : le reste du formulaire garde ses valeurs. */
  const save = async (form: HTMLElement | null, patch: Partial<StudioForm>, message = 'Réglages enregistrés') => {
    if (!s.form) return;
    await api.studioSave({ ...s.form, ...patch });
    if (form) forget(form);
    notify(message);
    await refreshApp();
    await loadSettings();
  };
  root.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const el = ev.target as HTMLFormElement;
    const data = new FormData(el);
    try {
      if (el.dataset.settings === 'direct-app') {
        const network = el.dataset.network as DirectNetwork;
        const field = (name: string) => ((data.get(name) as string | null) ?? '').trim();
        await api.saveDirectApp(network, field('id'), field('secret'), field('redirect'), field('config'));
        forget(el);
        await refreshApp();
        notify(savedMessage(getCtx().health, network));
        await loadSettings();
      } else if (el.dataset.settings === 'auto' && s.form) {
        await save(el, {
          timezone: data.get('timezone') as string,
          dailyRunTime: data.get('dailyRunTime') as string,
          draftSessionTime: (data.get('draftSessionTime') as string) || '18:00',
          scheduleAheadDays: Number(data.get('scheduleAheadDays')),
        });
      } else if (el.dataset.settings === 'skills' && s.form) {
        await save(el, { generationSkills: data.getAll('skill') as string[] });
      }
    } catch (e) {
      notify(String(e), 'error');
    }
  });
  const keep = (ev: Event) => {
    const el = ev.target as Field;
    const k = fieldKey(el);
    if (k) drafts.set(k, isBox(el) ? el.checked : el.value);
  };
  root.addEventListener('input', keep);
  root.addEventListener('change', keep);
  root.addEventListener('click', (ev) => {
    const summary = (ev.target as HTMLElement).closest('summary');
    const details = summary?.parentElement;
    if (details instanceof HTMLDetailsElement && details.dataset.openKey) opened.set(details.dataset.openKey, !details.open);
  });
}
