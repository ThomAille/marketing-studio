import { openUrl } from '@tauri-apps/plugin-opener';
import { claudeView, loadClaudeSettings } from './settingsClaude';
import { api, NETWORKS, type CommentSettings, type Health, type Profile, type Project, type Skill, type StudioForm } from './api';
import { DIRECT, networkCard, networkState, networkUses, savedMessage, type DirectNetwork } from './direct';
import { dateShort, esc } from './format';
import { modelsView } from './models';
import { loadInstall, setupView } from './setup';
import { updateView } from './update';
import type { SettingsSection } from './state';

type Ctx = { health: Health | null; projects: Project[]; section: SettingsSection };

export const SETTINGS_SECTIONS: { id: SettingsSection; label: string; lead: string }[] = [
  {
    id: 'networks',
    label: 'Apps des réseaux',
    lead: 'Une fois sur ce Mac : l’app de chaque réseau, qui sert à tous tes projets. Les comptes se connectent dans chaque projet, sur sa page Réseaux, avec leur mode de publication.',
  },
  {
    id: 'claude',
    label: 'Claude',
    lead: 'Comment Claude travaille dans toutes les conversations : la page Claude, la création et les éditeurs.',
  },
  { id: 'comments', label: 'Commentaires', lead: 'Les réponses automatiques, projet par projet.' },
  { id: 'auto', label: 'Automatisation', lead: 'Ce qui tourne tout seul sur ce Mac, et quand.' },
  {
    id: 'models',
    label: 'Installation',
    lead: 'La version de l’app, et ce dont elle a besoin sur ce Mac : les outils, le moteur vidéo, et les modèles d’IA qui tournent ici sans abonnement (voix off, musique, clips animés), chacun installé à la demande.',
  },
];

const s = {
  form: null as StudioForm | null,
  profiles: null as Profile[] | null,
  profilesError: null as string | null,
  skills: [] as Skill[],
  comments: null as CommentSettings | null,
  busy: false,
};

const NET_LABEL: Record<string, string> = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok', x: 'X' };
const COMMENT_NETS = ['youtube', 'instagram', 'tiktok'];

let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let refreshApp: () => Promise<void> = async () => {};
let getCtx: () => Ctx = () => ({ health: null, projects: [], section: 'networks' });

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const AUTO = NETWORKS.filter((n) => !n.manual);

const listFr = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs.at(-1)}`);

/* ── Apps des réseaux ───────────────────────────────────────────────── */

function profileRow(p: Profile, projects: Project[], coulisses: string | null) {
  const users = projects.filter((x) => x.profile === p.username).map((x) => x.name);
  if (p.username === coulisses) users.push('coulisses');
  const chips = AUTO.map((n) => {
    const a = p.accounts.find((x) => x.platform === n.id);
    return `<span class="chip ${a?.connected ? 'ok' : ''}" title="${esc(a?.handle ?? (a ? 'à reconnecter' : 'non connecté'))}">${n.label}${a?.connected && a.handle ? ` · ${esc(a.handle)}` : ''}</span>`;
  }).join('');
  return `
  <div class="acct">
    <span class="acct-text"><span class="acct-name">${esc(p.displayName || p.username)} <code>${esc(p.username)}</code></span>
      <span class="acct-who">${users.length ? esc(users.join(' · ')) : 'aucun projet'}</span><span class="chips">${chips}</span></span>
    <span class="acct-ctl"><button class="small" data-connect="${esc(p.username)}">Connecter des réseaux</button></span>
  </div>`;
}

function uploadPostCard(health: Health, projects: Project[], f: StudioForm) {
  const coulisses = f.studioPillars.includes('coulisses') ? f.studioProfile : null;
  const profiles = !health.apiKey
    ? ''
    : s.profilesError
      ? `<p class="error-text">${esc(s.profilesError)}</p>`
      : s.profiles === null
        ? '<p class="muted">Chargement des comptes…</p>'
        : s.profiles.map((p) => profileRow(p, projects, coulisses)).join('') || '<p class="muted">Aucun compte pour l’instant.</p>';
  return `<section class="card set-card">
    <div class="set-row">
      <span class="set-text"><strong>Intermédiaire facultatif · Upload-Post</strong>
        <span>${health.apiKey ? 'Prend les réseaux qu’un compte n’a pas connectés ci-dessus.' : 'Non utilisé : chaque réseau ci-dessus passe par sa propre connexion.'} Utile seulement pour un réseau que l’app ne joint pas elle-même ; la clé reste sur ce Mac.</span></span>
      <form class="inline" data-settings="api-key">
        <input type="password" name="key" autocomplete="off" placeholder="${health.apiKey ? 'Clé enregistrée ✓ · coller une autre' : 'Colle ta clé ici'}" />
        <button class="small">${health.apiKey ? 'Remplacer' : 'Enregistrer'}</button>
      </form>
    </div>
    ${health.apiKey ? `<div class="accts">${profiles}</div>
      <form class="inline" data-settings="new-profile">
        <input name="username" placeholder="identifiant (ex. odyssea)" required />
        <input name="display" placeholder="nom affiché (ex. Odyssea)" />
        <button class="small">Nouveau compte</button>
        <a href="https://app.upload-post.com" data-link class="small-link">Ouvrir Upload-Post</a>
      </form>` : ''}
  </section>`;
}

/** Ce qui s'applique quand un projet n'a rien choisi : ses réseaux, et le compte des coulisses. */
function defaultsCard(f: StudioForm) {
  return `<section class="card set-card">
    <form class="form" data-settings="defaults">
      <span class="set-text"><strong>Par défaut</strong><span>Pour les projets qui n’ont pas choisi leurs réseaux dans leurs propres réglages.</span></span>
      <div class="chips">${NETWORKS.map((n) => `<label class="chip"><input type="checkbox" name="platform" value="${n.id}" ${f.platforms.includes(n.id) ? 'checked' : ''} /> ${n.label}</label>`).join('')}</div>
      <div class="set-inline">
        <label class="check"><input type="checkbox" name="coulisses" ${f.studioPillars.includes('coulisses') ? 'checked' : ''} /> Les posts « coulisses » de tous les projets partent sur le compte</label>
        <input name="studioProfile" value="${esc(f.studioProfile ?? '')}" placeholder="identifiant du compte" />
      </div>
      <div class="row"><button class="small">Enregistrer</button></div>
    </form>
  </section>`;
}

function networksView(health: Health, projects: Project[], f: StudioForm) {
  const coulisses = f.studioPillars.includes('coulisses') ? f.studioProfile : null;
  const cards = DIRECT.map((n) => ({ n, uses: networkUses(n, health, projects, coulisses) }));
  const states = cards.map((c) => networkState(c.n, health, c.uses));
  const connected = states.reduce((a, x) => a + x.connected, 0);
  const missing = states.reduce((a, x) => a + x.missing, 0);
  const nets = cards.filter((c, i) => states[i].connected).length;
  const summary = [
    `<span class="sum"><i class="ok"></i>${connected} compte${connected > 1 ? 's' : ''} connecté${connected > 1 ? 's' : ''} sur ${nets} réseau${nets > 1 ? 'x' : ''}</span>`,
    missing ? `<span class="sum"><i class="warn"></i>${missing} à connecter</span>` : '',
  ].join('');
  return `
    <div class="sums">${summary}</div>
    <div class="net-grid">${cards.map((c) => networkCard(c.n, health, c.uses)).join('')}</div>
    ${defaultsCard(f)}
    ${uploadPostCard(health, projects, f)}`;
}

/* ── Commentaires ───────────────────────────────────────────────────── */

function commentsView(projects: Project[]) {
  const c = s.comments;
  if (!c) return '<p class="muted">Chargement…</p>';
  const reconnect = c.reconnect.length
    ? `<section class="set-warn"><strong><i></i>Reconnecte ${c.reconnect.length > 1 ? 'ces comptes' : 'ce compte'} pour lire les commentaires et y répondre</strong>
        <span>${c.reconnect.map((r) => `${esc(NET_LABEL[r.network] ?? r.network)} « ${esc(r.name)} »`).join(', ')} : sa connexion date d’avant les commentaires. Déconnecte puis reconnecte-le sur la page Réseaux de son projet.</span></section>`
    : '';
  const rows = c.projects
    .map((p) => {
      const nets = (projects.find((x) => x.id === p.id)?.platforms ?? []).filter((n) => COMMENT_NETS.includes(n)).map((n) => NET_LABEL[n]);
      const note = !p.commentTriage
        ? 'Sans tri : chaque commentaire arrive tel quel dans Aujourd’hui, sans rien coûter'
        : p.autoReplies
          ? `Iris trie, prépare les réponses et répond seule aux cas simples sur ${listFr(nets) || 'ses réseaux'}`
          : 'Iris trie et prépare les réponses ; tout passe par Aujourd’hui';
      return `<div class="set-line" style="--project:${esc(p.color)}">
        <span class="project-dot"></span>
        <span class="set-text"><strong>${esc(p.name)}</strong><span>${note}</span></span>
        <label class="set-mini">Tri par Iris <input type="checkbox" class="switch" data-comment-triage="${esc(p.id)}" ${p.commentTriage ? 'checked' : ''} aria-label="Tri des commentaires par Iris pour ${esc(p.name)}" /></label>
        <label class="set-mini ${p.commentTriage ? '' : 'off'}">Réponses seules <input type="checkbox" class="switch" data-auto-replies="${esc(p.id)}" ${p.autoReplies ? 'checked' : ''} aria-label="Réponses automatiques pour ${esc(p.name)}" /></label>
      </div>`;
    })
    .join('');
  return `${reconnect}
    <section class="card set-list">
      ${rows}
      <p class="set-foot">L’app lit les commentaires toutes les 30 minutes pendant 48 h, puis une fois par jour jusqu’à J+14 : YouTube et Instagram par leurs API, sans rien coûter. Le tri par Iris se paie à chaque commentaire, il est donc coupé par défaut. Allumé, il lit aussi TikTok par Claude dans ton navigateur (${c.chrome ? 'il est ouvert' : '<span class="warn-text">fermé pour l’instant : les commentaires TikTok attendront</span>'}), et Claude classe chaque commentaire et rédige la réponse dans sa langue. Il répond seul à un merci, à un compliment, à une question dont la fiche du projet a la réponse et, pour un jeu à énigmes, à une proposition de solution sans jamais donner de verdict avant la vidéo de solution. ${c.dailyMax} réponses par jour et par compte au plus, rien entre 23 h et 8 h. Le reste arrive dans Aujourd’hui ; spam et insultes sont ignorés et notés au journal.</p>
    </section>`;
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
    ? `<select name="timezone">${zones.map((z) => `<option ${z === f.timezone ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select>`
    : `<input name="timezone" value="${esc(f.timezone)}" />`;
  const job = (name: string, note: string, when: string, state: string, tone: string) =>
    `<div class="set-line"><span class="set-text"><strong>${name}</strong><span>${note}</span></span><span class="mono when">${when}</span><span class="net-state ${tone}"><i></i>${state}</span></div>`;
  const lastState = last
    ? `${esc(dateShort(last.finishedAt))} · ${last.errors.length ? `${last.errors.length} problème${last.errors.length > 1 ? 's' : ''}` : 'tout est bon'}`
    : 'aucun passage';
  return `
    <section class="card set-card">
      <form class="form set-grid" data-settings="auto">
        <label>Fuseau horaire${tz}</label>
        <label>Passage du matin<input name="dailyRunTime" type="time" value="${esc(f.dailyRunTime)}" /></label>
        <label>Rappel des brouillons<input name="draftSessionTime" type="time" value="${esc(f.draftSessionTime || '18:00')}" /></label>
        <label>Programmer à l’avance (jours)<input name="scheduleAheadDays" type="number" min="1" max="14" value="${f.scheduleAheadDays}" /></label>
        <span class="set-hint">Le rappel liste en une seule notification ce qu’il y a à publier toi-même ce jour-là ; s’il n’y a qu’un brouillon, sa légende est déjà copiée.</span>
        <div class="row"><button class="small">Enregistrer</button></div>
      </form>
    </section>
    <section class="card set-list">
      ${job('Passage du matin', `Rend les vidéos, programme ${f.scheduleAheadDays} jours à l’avance, traduit les posts prêts. Il ne fait rien écrire à Claude : les posts s’écrivent quand tu les demandes`, `tous les jours ${esc(f.dailyRunTime)}`, on ? lastState : 'désactivé', !on ? 'warn' : last?.errors.length ? 'warn' : 'ok')}
      ${job('Publication et suivi', 'Publie à l’heure là où l’app publie seule, suit les brouillons, relève les chiffres et les commentaires', 'toutes les 15 min', on ? 'actif' : 'désactivé', on ? 'ok' : 'warn')}
      <div class="set-line">
        <span class="set-text"><strong>${on ? 'Actif, même app fermée' : 'Désactivé'}</strong><span>${on ? 'Le Mac doit être allumé ou en veille.' : 'Rien ne se prépare ni ne part tant que l’app est fermée.'}</span></span>
        <button class="${on ? '' : 'primary'} small" data-action="${on ? 'uninstall' : 'install'}">${on ? 'Désactiver' : 'Activer'}</button>
      </div>
    </section>
    <section class="card set-card">
      <form class="form" data-settings="skills">
        <span class="set-text"><strong>Écriture des posts</strong><span>Les méthodes OpenClaudia que Claude charge quand il écrit un lot de posts ou les traduit.</span></span>
        <div class="chips">${s.skills.filter((k) => k.featured || f.generationSkills.includes(k.name)).map((k) => `<label class="chip" title="${esc(k.description)}"><input type="checkbox" name="skill" value="${esc(k.name)}" ${f.generationSkills.includes(k.name) ? 'checked' : ''} /> ${esc(k.name)}</label>`).join('')}</div>
        <div class="row"><button class="small">Enregistrer</button></div>
      </form>
    </section>
    <p class="hint">Dossier de travail : <code>${esc(health.workspace)}</code></p>`;
}

function view() {
  const { health, projects, section } = getCtx();
  const f = s.form;
  if (!f || !health) return '<p class="muted">Chargement…</p>';
  const meta = SETTINGS_SECTIONS.find((x) => x.id === section) ?? SETTINGS_SECTIONS[0];
  const body =
    meta.id === 'claude' ? claudeView()
    : meta.id === 'comments' ? commentsView(projects)
    : meta.id === 'auto' ? autoView(health, f)
    : meta.id === 'models' ? `<h2 class="su-title">Version de l’app</h2>${updateView()}<h2 class="su-title">Les outils</h2>${setupView()}<h2 class="su-title">Les modèles d’IA</h2>${modelsView()}`
    : networksView(health, projects, f);
  return `
  <div class="page settings">
    <header class="page-head"><div><p class="eyebrow">Réglages · ce Mac</p><h1>${meta.label}</h1><p class="lead">${meta.lead}</p></div></header>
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
    [s.form, s.skills, s.comments] = await Promise.all([api.studioForm(), api.skills(), api.commentSettings(), loadClaudeSettings(), loadInstall()]);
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
      } else if (el.dataset.settings === 'auto' && s.form) {
        await save(el, {
          timezone: data.get('timezone') as string,
          dailyRunTime: data.get('dailyRunTime') as string,
          draftSessionTime: (data.get('draftSessionTime') as string) || '18:00',
          scheduleAheadDays: Number(data.get('scheduleAheadDays')),
        });
      } else if (el.dataset.settings === 'defaults' && s.form) {
        await save(el, {
          platforms: data.getAll('platform') as string[],
          studioProfile: ((data.get('studioProfile') as string) || '').trim() || null,
          studioPillars: data.get('coulisses') === 'on' ? ['coulisses'] : [],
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
  root.addEventListener('change', async (ev) => {
    const triage = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-comment-triage]');
    const box = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-auto-replies]');
    if (!box && !triage) return;
    try {
      if (triage) {
        await api.setCommentTriage(triage.dataset.commentTriage!, triage.checked);
        notify(triage.checked ? 'Iris trie les commentaires de ce projet' : 'Tri coupé : chaque commentaire arrivera tel quel dans Aujourd’hui');
      } else if (box) {
        await api.setAutoReplies(box.dataset.autoReplies!, box.checked);
        notify(box.checked ? 'Réponses automatiques activées (avec le tri par Iris)' : 'Réponses automatiques coupées : tout passera par Aujourd’hui');
      }
      s.comments = await api.commentSettings();
      renderSettings();
    } catch (e) {
      notify(String(e), 'error');
    }
  });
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
