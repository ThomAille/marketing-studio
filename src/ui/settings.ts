import { openUrl } from '@tauri-apps/plugin-opener';
import { api, NETWORKS, type Health, type Profile, type Project, type Skill, type StudioForm } from './api';
import { accountUses, directCard, savedMessage, type DirectNetwork } from './direct';
import { esc } from './format';

type Ctx = { health: Health | null; projects: Project[] };

const s = {
  form: null as StudioForm | null,
  profiles: null as Profile[] | null,
  profilesError: null as string | null,
  skills: [] as Skill[],
  busy: false,
};

let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let refreshApp: () => Promise<void> = async () => {};
let getCtx: () => Ctx = () => ({ health: null, projects: [] });

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const AUTO = NETWORKS.filter((n) => !n.manual);

function profileCard(p: Profile, projects: Project[], studioProfile: string | null) {
  const users = projects.filter((x) => x.profile === p.username).map((x) => x.name);
  if (p.username === studioProfile) users.push('coulisses');
  const chips = AUTO.map((n) => {
    const a = p.accounts.find((x) => x.platform === n.id);
    return `<span class="chip ${a?.connected ? 'ok' : ''}" title="${esc(a?.handle ?? (a ? 'à reconnecter' : 'non connecté'))}">${n.label}${a?.connected && a.handle ? ` · ${esc(a.handle)}` : ''}</span>`;
  }).join('');
  return `
  <div class="card profile">
    <div>
      <strong>${esc(p.displayName || p.username)}</strong> <code>${esc(p.username)}</code>
      <p class="muted">${users.length ? `Utilisé par ${esc(users.join(', '))}` : 'Utilisé par aucun projet'}</p>
      <div class="chips">${chips}</div>
    </div>
    <button class="small" data-connect="${esc(p.username)}">Connecter des réseaux</button>
  </div>`;
}

function view() {
  const { health, projects } = getCtx();
  const f = s.form;
  if (!f || !health) return '<p class="muted">Chargement…</p>';
  const scheduled = !!health.scheduleProgram;
  const uses = accountUses(projects, f.studioProfile, f.studioPillars.includes('coulisses'));
  const profiles = !health.apiKey
    ? '<p class="muted">Ajoute ta clé API pour gérer tes comptes ici.</p>'
    : s.profilesError
      ? `<p class="error-text">${esc(s.profilesError)}</p>`
      : s.profiles === null
        ? '<p class="muted">Chargement des comptes…</p>'
        : s.profiles.map((p) => profileCard(p, projects, f.studioProfile)).join('') || '<p class="muted">Aucun compte pour l’instant.</p>';
  return `
  <div class="page settings">
    <header class="page-head"><div><p class="eyebrow">Réglages</p><h1>Studio ${esc(f.studio)}</h1><p class="lead">Les comptes où l’app publie, le fonctionnement du studio et le passage automatique quotidien.</p></div></header>
    <section class="card block" id="set-direct">
      <h2 class="block-title">Publication directe, sans intermédiaire</h2>
      <p class="hint">L’app publie elle-même, gratuitement : YouTube, TikTok et Instagram avec leurs API officielles (il faut créer une fois une « app » chez Google, TikTok et Meta), X par Claude dans ton Chrome. Ces apps sont les tiennes : tu les crées avec tes comptes et tu les présentes sur ton propre site (accueil, confidentialité, conditions, page de retour Instagram). Marketing Studio n’en fournit aucune. Un réseau connecté ici ne passe plus par Upload-Post. Instagram et X se publient à l’heure prévue : le Mac doit être allumé.</p>
      <div class="direct-grid">
        ${directCard('youtube', health, uses, projects)}
        ${directCard('tiktok', health, uses, projects)}
        ${directCard('instagram', health, uses, projects)}
        ${directCard('x', health, uses, projects)}
      </div>
    </section>

    <section class="card block" id="set-accounts">
      <h2 class="block-title">Upload-Post · facultatif</h2>
      <p class="hint">Les réseaux qui ne sont pas connectés en direct passent par Upload-Post, s’il est configuré. Un compte Upload-Post regroupe les réseaux d'un jeu (ou du studio) ; « Connecter des réseaux » ouvre la page où tu te connectes.</p>
      <form class="inline" data-settings="api-key">
        <input type="password" name="key" autocomplete="off" placeholder="${health.apiKey ? 'Clé API enregistrée ✓ (en coller une autre pour la remplacer)' : 'Clé API Upload-Post'}" />
        <button class="small">${health.apiKey ? 'Remplacer' : 'Enregistrer'}</button>
        <a href="https://app.upload-post.com" data-link class="small-link">Ouvrir Upload-Post</a>
      </form>
      <div class="profiles">${profiles}</div>
      ${health.apiKey ? `<form class="inline new-profile" data-settings="new-profile">
        <input name="username" placeholder="identifiant (ex. odyssea)" required />
        <input name="display" placeholder="nom affiché (ex. Odyssea)" />
        <button class="small">Nouveau compte</button>
      </form>` : ''}
    </section>

    <section class="card block" id="set-studio">
      <h2 class="block-title">Studio</h2>
      <form class="form" data-settings="studio">
        <div class="grid3">
          <label>Nom du studio<input name="studio" value="${esc(f.studio)}" /></label>
          <label>Fuseau horaire<input name="timezone" value="${esc(f.timezone)}" /></label>
          <label>Compte studio<input name="studioProfile" value="${esc(f.studioProfile ?? '')}" placeholder="mon-studio" /></label>
        </div>
        <div class="grid3">
          <label>Passage quotidien à<input name="dailyRunTime" type="time" value="${esc(f.dailyRunTime)}" /></label>
          <label>Programmer à l'avance (jours)<input name="scheduleAheadDays" type="number" min="1" max="14" value="${f.scheduleAheadDays}" /></label>
          <label class="check"><input type="checkbox" name="coulisses" ${f.studioPillars.includes('coulisses') ? 'checked' : ''} /> Coulisses sur le compte studio</label>
        </div>
        <label>Réseaux par défaut des nouveaux projets</label>
        <div class="chips">${NETWORKS.map((n) => `<label class="chip"><input type="checkbox" name="platform" value="${n.id}" ${f.platforms.includes(n.id) ? 'checked' : ''} /> ${n.label}</label>`).join('')}</div>
        <label>Méthodes OpenClaudia pour écrire les posts automatiquement</label>
        <div class="chips">${s.skills.filter((k) => k.featured || f.generationSkills.includes(k.name)).map((k) => `<label class="chip" title="${esc(k.description)}"><input type="checkbox" name="skill" value="${esc(k.name)}" ${f.generationSkills.includes(k.name) ? 'checked' : ''} /> ${esc(k.name)}</label>`).join('')}</div>
        <div class="row"><button class="primary">Enregistrer</button></div>
      </form>
    </section>

    <section class="card block" id="set-auto">
      <h2 class="block-title">Automatisation</h2>
      <p>${scheduled ? `Active : chaque jour à ${esc(health.dailyRunTime)}, même app fermée (Mac allumé ou en veille).` : 'Désactivée : rien ne part tant que tu ne l’actives pas.'}</p>
      <button class="${scheduled ? 'ghost' : 'primary'} small" data-action="${scheduled ? 'uninstall' : 'install'}">${scheduled ? 'Désactiver' : 'Activer'}</button>
      <p class="hint">Dossier de travail : <code>${esc(health.workspace)}</code></p>
    </section>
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
    [s.form, s.skills] = await Promise.all([api.studioForm(), api.skills()]);
  } catch (e) {
    notify(String(e), 'error');
  }
  renderSettings();
  if (getCtx().health?.apiKey) {
    try {
      s.profiles = await api.uploadProfiles();
      s.profilesError = null;
    } catch (e) {
      s.profilesError = String(e);
    }
    renderSettings();
  }
}

export function initSettings(ctx: () => Ctx, toast: typeof notify, refresh: () => Promise<void>) {
  getCtx = ctx;
  notify = toast;
  refreshApp = refresh;
  const root = $('#view-settings');
  root.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const el = ev.target as HTMLFormElement;
    const data = new FormData(el);
    try {
      if (el.dataset.settings === 'direct-app') {
        const network = el.dataset.network as DirectNetwork;
        const field = (name: string) => ((data.get(name) as string | null) ?? '').trim();
        await api.saveDirectApp(network, field('id'), field('secret'), field('redirect'));
        forget(el);
        await refreshApp();
        notify(savedMessage(getCtx().health, network));
        await loadSettings();
      } else if (el.dataset.settings === 'api-key') {
        await api.saveApiKey(((data.get('key') as string) ?? '').trim());
        forget(el);
        notify('Clé enregistrée');
        await refreshApp();
        await loadSettings();
      } else if (el.dataset.settings === 'new-profile') {
        const username = (data.get('username') as string).trim();
        await api.createProfile(username, (data.get('display') as string) || username);
        forget(el);
        notify(`Compte « ${username} » créé : connecte maintenant ses réseaux`);
        await loadSettings();
      } else if (el.dataset.settings === 'studio' && s.form) {
        const f: StudioForm = {
          ...s.form,
          studio: data.get('studio') as string,
          timezone: data.get('timezone') as string,
          studioProfile: ((data.get('studioProfile') as string) || '').trim() || null,
          dailyRunTime: data.get('dailyRunTime') as string,
          scheduleAheadDays: Number(data.get('scheduleAheadDays')),
          studioPillars: data.get('coulisses') === 'on' ? ['coulisses'] : [],
          platforms: data.getAll('platform') as string[],
          generationSkills: data.getAll('skill') as string[],
        };
        await api.studioSave(f);
        forget(el);
        notify('Réglages enregistrés');
        await refreshApp();
        await loadSettings();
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
  root.addEventListener('click', async (ev) => {
    const summary = (ev.target as HTMLElement).closest('summary');
    const details = summary?.parentElement;
    if (details instanceof HTMLDetailsElement && details.dataset.openKey) opened.set(details.dataset.openKey, !details.open);
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-connect]');
    if (!btn) return;
    const username = btn.dataset.connect!;
    try {
      const url = await api.connectProfile(username, AUTO.map((n) => n.id));
      await openUrl(url);
      notify('Page de connexion ouverte dans ton navigateur (lien valable 48 h). Reviens ici ensuite.');
    } catch (e) {
      notify(String(e), 'error');
    }
  });
}
