import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { api, NETWORKS, SITE_KINDS, type ProjectForm, type Site } from './api';
import { appReady, connectControl, connectionOf, directMode, isDirect } from './direct';
import { esc } from './format';
import { icon } from './icons';
import { app, currentProject, rerender } from './state';

export type EditorPage = 'new' | 'settings' | 'sites' | 'socials';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const STATUSES = [{ id: 'sorti', label: 'Sorti' }, { id: 'beta', label: 'Beta' }, { id: 'dev', label: 'En développement' }];
const NET_HINT: Record<string, string> = {
  tiktok: '@compte ou https://www.tiktok.com/@…',
  instagram: '@compte ou https://www.instagram.com/…',
  youtube: '@chaîne ou https://www.youtube.com/@…',
  x: '@compte ou https://x.com/…',
  discord: 'Lien d’invitation https://discord.gg/…',
  reddit: 'Ton compte Reddit (u/…) ou son URL',
};

let form: ProjectForm | null = null;
let formFor: string | null = null;
let confirmDelete = false;
let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let onSaved: (id: string, isNew: boolean) => void = () => {};

const opt = (value: string, label: string, current: string | null | undefined) =>
  `<option value="${esc(value)}" ${current === value ? 'selected' : ''}>${esc(label)}</option>`;

/** Charge le formulaire du projet (ou d'un nouveau projet) s'il ne l'est pas déjà. */
export async function ensureForm(id: string | null) {
  const key = id ?? '__new__';
  if (formFor === key && form) return;
  form = await api.projectForm(id);
  formFor = key;
  confirmDelete = false;
  rerender();
}

const head = (eyebrow: string, title: string, lead: string) =>
  `<header class="page-head"><div><p class="eyebrow">${esc(eyebrow)}</p><h1>${esc(title)}</h1><p class="lead">${lead}</p></div></header>`;

const generalFields = (f: ProjectForm, withActive: boolean) => `
  <section class="card fieldset"><h3>Général</h3>
    <label>Nom du jeu<input data-f="name" value="${esc(f.name)}" required /></label>
    <div class="grid3">
      <label>Statut<select data-f="status">${STATUSES.map((s) => opt(s.id, s.label, f.status)).join('')}</select></label>
      <label>Langue des vidéos<select data-f="language">${opt('fr', 'Français', f.language)}${opt('en', 'Anglais', f.language)}${opt('es', 'Espagnol', f.language)}</select></label>
      <label>Couleur du projet<input data-f="color" type="color" value="${esc(f.color)}" /></label>
    </div>
    <label>Dossier du jeu
      <div class="inline"><input data-f="source" value="${esc(f.source)}" placeholder="/Users/…/mon-jeu" /><button type="button" data-pick-source>${icon('folder', 14)} Choisir…</button></div>
    </label>
    ${withActive ? `<label class="check"><input type="checkbox" data-f-bool="active" ${f.active ? 'checked' : ''} /> Publication active (décoche pour mettre le projet en pause)</label>` : ''}
  </section>`;

const rhythmFields = (f: ProjectForm, fromStrategy: boolean) => `
  <section class="card fieldset"><h3>Rythme des vidéos</h3>
    ${fromStrategy ? '<p class="hint">La stratégie de contenu (méthode content-calendar) fixe déjà les créneaux : ils remplacent ceux-ci.</p>' : ''}
    <div class="rhythm"><span>Vidéos le</span>
      ${DAYS.map((d, i) => `<label class="day-check"><input type="checkbox" data-f-set="days" value="${i + 1}" ${f.days.includes(i + 1) ? 'checked' : ''} /><span>${d}</span></label>`).join('')}
      <span>à</span><input data-f="time" type="time" value="${esc(f.time)}" />
    </div>
  </section>`;

const siteRow = (s: Site, i: number, passwordSet: boolean) => `
  <div class="site-row" data-site="${i}">
    <select data-field="kind">${SITE_KINDS.map((k) => opt(k.id, k.label, s.kind)).join('')}</select>
    <input data-field="label" placeholder="Libellé" value="${esc(s.label)}" />
    <input data-field="url" placeholder="https://…" value="${esc(s.url)}" />
    <button type="button" class="ghost icon-btn" data-remove-site="${i}" aria-label="Retirer">${icon('x', 15)}</button>
    ${s.kind === 'blog' ? `<div class="site-wp"><input data-field="user" placeholder="Identifiant WordPress" value="${esc(s.user ?? '')}" /><input data-field="password" type="password" autocomplete="off" placeholder="${passwordSet ? 'Mot de passe d’application enregistré ✓' : 'Mot de passe d’application'}" /></div>` : ''}
  </div>`;

const folders = (key: 'mediaFolders' | 'chatContext', items: string[]) => `
  <div class="folder-list">
    ${items.map((p, i) => `<div class="folder"><code>${esc(p)}</code><button type="button" class="ghost icon-btn" data-remove-folder="${key}|${i}">${icon('x', 14)}</button></div>`).join('') || '<p class="hint">Aucun dossier.</p>'}
    <button type="button" class="small" data-add-folder="${key}" style="justify-self:start">${icon('plus', 14)} Ajouter un dossier</button>
  </div>`;

function socialsPage(f: ProjectForm) {
  const project = currentProject();
  const profileName = f.ownAccount ? f.profile : project?.profile;
  const profile = app.profiles?.find((p) => p.username === profileName);
  const account = profileName || f.id;
  const uploadStatus = (id: string) => {
    if (!app.health?.apiKey) return '';
    const a = profile?.accounts.find((x) => x.platform === id);
    return a?.connected ? `<span class="chip ok">${icon('check', 12)} Upload-Post${a.handle ? ` · ${esc(a.handle)}` : ''}</span>` : '';
  };
  const status = (id: string) => {
    if (NETWORKS.find((n) => n.id === id)?.manual) return '<span class="muted">publication à valider</span>';
    if (isDirect(id) && !f.isNew) {
      const direct = connectControl(app.health, id, account, id === 'x' ? f.socials.find((s) => s.platform === 'x')?.profile : undefined);
      if (direct) return direct;
      const up = uploadStatus(id);
      return up || '<button type="button" class="ghost small" data-go="settings">Configurer dans les Réglages</button>';
    }
    if (!app.health?.apiKey) return '<span class="muted">clé Upload-Post absente</span>';
    return uploadStatus(id) || '<span class="chip ko">non connecté</span>';
  };
  const mode = (id: string, manual?: boolean) => {
    if (manual) return 'Brouillons à valider';
    if (isDirect(id) && connectionOf(app.health, id, account)) return directMode(id);
    if (isDirect(id) && appReady(app.health, id)) return 'Publication directe, à connecter';
    return 'Publication via Upload-Post';
  };
  const urlOf = (id: string) => project?.socials.find((s) => s.platform === id)?.url ?? null;
  const rows = NETWORKS.map((n) => {
    const on = f.platforms.includes(n.id);
    const value = f.socials.find((s) => s.platform === n.id)?.profile ?? '';
    const url = urlOf(n.id);
    const extra =
      n.id === 'discord' ? `<div class="net-extra"><input type="password" data-secret="discord" autocomplete="off" placeholder="${f.discordWebhookSet ? 'Webhook enregistré ✓ (laisser vide pour le garder)' : 'Webhook du salon d’annonces : https://discord.com/api/webhooks/…'}" /></div>`
      : n.id === 'reddit' ? `<div class="net-extra"><input type="text" data-f-csv="subreddits" value="${esc(f.subreddits.join(', '))}" placeholder="Communautés visées : indiegames, puzzles" /></div>`
      : '';
    return `<div class="net-row ${on ? '' : 'off'}">
      <input type="checkbox" data-f-set="platforms" value="${n.id}" ${on ? 'checked' : ''} title="Publier sur ${esc(n.label)}" />
      <div class="net-name"><strong>${esc(n.label)}</strong><span>${mode(n.id, n.manual)}</span></div>
      <input type="text" data-social="${n.id}" value="${esc(value)}" placeholder="${esc(NET_HINT[n.id] ?? '')}" />
      <div class="net-status">${status(n.id)}</div>
      <div>${url ? `<a href="${esc(url)}" data-link title="Ouvrir le profil">${icon('external', 15)}</a>` : ''}</div>
      ${extra}
    </div>`;
  }).join('');
  return `
    ${head(f.name, 'Réseaux', 'Les comptes du jeu sur chaque réseau. Coche ceux où l’app publie ; le profil sert de lien et de contexte à l’assistant. Chaque réseau se connecte ici en direct (les apps YouTube, TikTok et Instagram se créent une fois dans les Réglages) ; sinon il passe par Upload-Post.')}
    <section class="card account-box">
      <h3 class="block-title">Compte de publication</h3>
      <div class="choice">
        <label><input type="radio" name="account" value="studio" ${f.ownAccount ? '' : 'checked'} /> Compte du studio</label>
        <label><input type="radio" name="account" value="own" ${f.ownAccount ? 'checked' : ''} /> Compte propre :</label>
        <input data-f="profile" value="${esc(f.profile ?? '')}" placeholder="identifiant du compte (ex. mon-studio)" style="max-width:280px" />
      </div>
      <div class="row">
        <span class="muted">Compte utilisé : <code>${esc(account || '—')}</code></span>
        ${app.health?.apiKey && profileName ? `<button type="button" class="small" data-connect-profile="${esc(profileName)}">${icon('external', 14)} Connecter les réseaux sur Upload-Post</button>` : '<span class="muted">Les réseaux se connectent ci-dessous, en direct.</span>'}
      </div>
    </section>
    <section class="card net-table">${rows}</section>`;
}

function settingsPage(f: ProjectForm) {
  const project = currentProject();
  const imageOpts = (current: string | null) => opt('', 'Aucune', current ?? '') + f.images.map((id) => opt(id, id, current)).join('');
  return `
    ${head(f.name, 'Réglages du projet', 'Ce que l’app sait du jeu : identité, rythme, informations pour l’assistant et les vidéos, dossiers.')}
    ${generalFields(f, true)}
    ${rhythmFields(f, !!project?.sections.includes('content'))}
    <section class="card fieldset"><h3>Ce que l’assistant et les vidéos doivent savoir</h3>
      <label>Pitch<textarea data-f="pitch" rows="3">${esc(f.pitch)}</textarea></label>
      <label>Points forts réels (un par ligne)<textarea data-f-lines="features" rows="4">${esc(f.features.join('\n'))}</textarea></label>
      <div class="grid2">
        <label>Public<textarea data-f="audience" rows="3">${esc(f.audience)}</textarea></label>
        <label>Ton<textarea data-f="tone" rows="3">${esc(f.tone)}</textarea></label>
      </div>
      <label>Règles de publication (une par ligne)<textarea data-f-lines="rules" rows="4">${esc(f.rules.join('\n'))}</textarea></label>
      <label>Hashtags (les 3 premiers sont toujours mis)<input data-f-words="hashtags" value="${esc(f.hashtags.join(' '))}" /></label>
      <div class="grid2">
        <label>Phrase Instagram<input data-f="ctaInstagram" value="${esc(f.ctaInstagram)}" /></label>
        <label>Phrase avant les liens<input data-f="ctaLinks" value="${esc(f.ctaLinks)}" /></label>
      </div>
    </section>
    <section class="card fieldset"><h3>Écran de fin des vidéos</h3>
      <div class="grid2">
        <label>Titre<input data-f="endTitle" value="${esc(f.endTitle)}" /></label>
        <label>Lignes (une par ligne)<textarea data-f-lines="endLines" rows="2">${esc(f.endLines.join('\n'))}</textarea></label>
        <label>Icône<select data-f="endIcon">${imageOpts(f.endIcon)}</select></label>
        <label>Fond<select data-f="endBackdrop">${imageOpts(f.endBackdrop)}</select></label>
      </div>
    </section>
    <section class="card fieldset"><h3>Dossiers</h3>
      <p class="hint">Visuels à faire analyser par Claude, et documents que l’assistant peut lire (fiche store, stratégie…).</p>
      <label>Visuels</label>${folders('mediaFolders', f.mediaFolders)}
      <label>Documents pour l’assistant</label>${folders('chatContext', f.chatContext)}
    </section>
    <section class="card fieldset"><h3>Zone sensible</h3>
      <p class="hint">Retirer le projet de l’app déplace sa configuration dans data/trash (récupérable). Le dossier du jeu n’est pas touché.</p>
      <button type="button" class="danger" data-editor-delete style="justify-self:start">${icon('trash', 14)} ${confirmDelete ? 'Confirmer : retirer le projet de l’app' : 'Retirer le projet'}</button>
    </section>`;
}

const sitesPage = (f: ProjectForm) => `
  ${head(f.name, 'Sites', 'Les liens du jeu : store, jeu en ligne, site, Discord… Ils vont dans les légendes et l’écran de fin, et l’assistant peut les lire. Un blog WordPress sert à publier des articles.')}
  <section class="card fieldset"><div class="sites-list">${f.sites.map((s, i) => siteRow(s, i, f.sitePasswordsSet.includes(s.id))).join('') || '<p class="hint">Aucun site pour l’instant.</p>'}</div>
  <button type="button" class="small" data-add-site style="justify-self:start">${icon('plus', 14)} Ajouter un site</button></section>`;

const newPage = (f: ProjectForm) => `
  ${head('Nouveau projet', 'Ajouter un jeu', 'Le minimum pour démarrer. Ensuite : réseaux, sites, visuels, puis les méthodes OpenClaudia pour la stratégie.')}
  ${generalFields(f, false)}
  ${rhythmFields(f, false)}`;

export function editorPage(page: EditorPage, id: string | null): string {
  if (!form || formFor !== (id ?? '__new__')) return '<div class="page"><p class="muted">Chargement…</p></div>';
  const f = form;
  const body = page === 'socials' ? socialsPage(f) : page === 'sites' ? sitesPage(f) : page === 'new' ? newPage(f) : settingsPage(f);
  return `<form class="page form" data-editor-form="${page}" style="--project:${esc(f.color)}">${body}
    <div class="form-actions"><button class="primary" type="submit">${page === 'new' ? 'Créer le projet' : 'Enregistrer'}</button></div></form>`;
}

/** Relit dans `form` les champs présents sur la page affichée. */
function collect(root: HTMLElement) {
  const f = form as unknown as Record<string, unknown>;
  const nullable = new Set(['status', 'profile', 'endIcon', 'endBackdrop']);
  root.querySelectorAll<HTMLInputElement>('[data-f]').forEach((el) => {
    const v = el.value.trim();
    f[el.dataset.f!] = nullable.has(el.dataset.f!) && !v ? null : v;
  });
  root.querySelectorAll<HTMLTextAreaElement>('[data-f-lines]').forEach((el) => {
    f[el.dataset.fLines!] = el.value.split('\n').map((l) => l.trim()).filter(Boolean);
  });
  root.querySelectorAll<HTMLInputElement>('[data-f-words]').forEach((el) => (f[el.dataset.fWords!] = el.value.split(/\s+/).filter(Boolean)));
  root.querySelectorAll<HTMLInputElement>('[data-f-csv]').forEach((el) => (f[el.dataset.fCsv!] = el.value.split(',').map((x) => x.trim()).filter(Boolean)));
  root.querySelectorAll<HTMLInputElement>('[data-f-bool]').forEach((el) => (f[el.dataset.fBool!] = el.checked));
  const sets = new Set([...root.querySelectorAll<HTMLInputElement>('[data-f-set]')].map((el) => el.dataset.fSet!));
  for (const key of sets) {
    const values = [...root.querySelectorAll<HTMLInputElement>(`[data-f-set="${key}"]:checked`)].map((el) => el.value);
    f[key] = key === 'days' ? values.map(Number) : values;
  }
  const account = root.querySelector<HTMLInputElement>('input[name="account"]:checked');
  if (account) form!.ownAccount = account.value === 'own';
  const socials = [...root.querySelectorAll<HTMLInputElement>('[data-social]')];
  if (socials.length) form!.socials = socials.map((el) => ({ platform: el.dataset.social!, profile: el.value.trim() })).filter((s) => s.profile);
  const rows = [...root.querySelectorAll<HTMLElement>('.site-row')];
  if (rows.length || root.querySelector('[data-add-site]')) {
    form!.sites = rows.map((row, i) => {
      const v = (field: string) => row.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.value.trim() ?? '';
      return { id: form!.sites[i]?.id ?? '', kind: v('kind'), label: v('label'), url: v('url'), user: v('user') || null };
    });
  }
}

async function save(root: HTMLElement, page: EditorPage) {
  collect(root);
  const f = form!;
  const discord = root.querySelector<HTMLInputElement>('[data-secret="discord"]')?.value.trim() ?? '';
  const passwords = [...root.querySelectorAll<HTMLElement>('.site-row')].map((row) => row.querySelector<HTMLInputElement>('[data-field="password"]')?.value.trim() ?? '');
  try {
    const id = await api.projectSave(f);
    if (discord) await api.projectSecret(id, null, discord);
    const saved = await api.projectForm(id);
    for (const [i, pw] of passwords.entries()) if (pw && saved.sites[i]) await api.projectSecret(id, saved.sites[i].id, pw);
    notify(page === 'new' ? `Projet « ${f.name} » créé` : 'Enregistré');
    formFor = null;
    onSaved(id, page === 'new');
  } catch (e) {
    notify(String(e), 'error');
  }
}

const rootOf = (el: Element) => el.closest<HTMLFormElement>('form[data-editor-form]');

export function initEditor(saved: typeof onSaved, toast: typeof notify) {
  onSaved = saved;
  notify = toast;
  document.addEventListener('submit', (ev) => {
    const root = ev.target as HTMLFormElement;
    if (!root.dataset.editorForm || !form) return;
    ev.preventDefault();
    void save(root, root.dataset.editorForm as EditorPage);
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    const root = rootOf(t);
    if (!root || !form) return;
    if (t.matches('.site-row [data-field="kind"]') || t.matches('[data-f-set="platforms"]')) {
      collect(root);
      rerender();
    }
  });
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const root = rootOf(t);
    if (!root || !form) return;
    const f = form;
    if (t.closest('[data-add-site]')) {
      collect(root);
      f.sites.push({ id: '', label: '', url: '', kind: 'site' });
      rerender();
    } else if (t.closest('[data-remove-site]')) {
      collect(root);
      f.sites.splice(Number(t.closest<HTMLElement>('[data-remove-site]')!.dataset.removeSite), 1);
      rerender();
    } else if (t.closest('[data-pick-source]') || t.closest('[data-add-folder]')) {
      collect(root);
      const key = t.closest<HTMLElement>('[data-add-folder]')?.dataset.addFolder as 'mediaFolders' | 'chatContext' | undefined;
      const picked = await pickFolder({ directory: true, defaultPath: f.source || undefined });
      if (typeof picked !== 'string') return;
      if (key) f[key] = [...f[key], picked];
      else f.source = picked;
      rerender();
    } else if (t.closest('[data-remove-folder]')) {
      collect(root);
      const [key, i] = t.closest<HTMLElement>('[data-remove-folder]')!.dataset.removeFolder!.split('|');
      f[key as 'mediaFolders' | 'chatContext'].splice(Number(i), 1);
      rerender();
    } else if (t.closest('[data-editor-delete]')) {
      if (!confirmDelete) {
        collect(root);
        confirmDelete = true;
        rerender();
        return;
      }
      try {
        await api.projectDelete(f.id);
        notify(`« ${f.name} » retiré de l’app (configuration dans data/trash)`);
        formFor = null;
        onSaved('', false);
      } catch (e) {
        notify(String(e), 'error');
      }
    } else if (t.closest('[data-connect-profile]')) {
      try {
        const url = await api.connectProfile(t.closest<HTMLElement>('[data-connect-profile]')!.dataset.connectProfile!, ['tiktok', 'instagram', 'youtube', 'x']);
        await openUrl(url);
        notify('Page Upload-Post ouverte dans ton navigateur (lien valable 48 h). Reviens ici ensuite.');
      } catch (e) {
        notify(String(e), 'error');
      }
    }
  });
}
