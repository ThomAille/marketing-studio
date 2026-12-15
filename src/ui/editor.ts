import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { api, type ProjectForm } from './api';
import { esc, languageLabel } from './format';
import { icon } from './icons';
import { FORMATS, KINDS, hasRelease } from './kinds';
import { app, rerender } from './state';

const STATUSES = [{ id: 'sorti', label: 'Sorti' }, { id: 'beta', label: 'Beta' }, { id: 'dev', label: 'En développement' }];
let form: ProjectForm | null = null;
let formFor: string | null = null;
let confirmDelete = false;
let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
/** Après un enregistrement (id du projet) ou un retrait (id vide). */
let onSaved: (id: string) => void = () => {};

const opt = (value: string, label: string, current: string | null | undefined) =>
  `<option value="${esc(value)}" ${current === value ? 'selected' : ''}>${esc(label)}</option>`;

/** Charge le formulaire du projet s'il ne l'est pas déjà. */
export async function ensureForm(id: string) {
  if (formFor === id && form) return;
  form = await api.projectForm(id);
  formFor = id;
  confirmDelete = false;
  rerender();
}

const folders = (key: 'mediaFolders' | 'chatContext', items: string[]) => `
  <div class="folder-list">
    ${items.map((p, i) => `<div class="folder"><code>${esc(p)}</code><button type="button" class="ghost icon-btn" data-remove-folder="${key}|${i}">${icon('x', 14)}</button></div>`).join('') || '<p class="hint">Aucun dossier.</p>'}
    <button type="button" class="small" data-add-folder="${key}" style="justify-self:start">${icon('plus', 14)} Ajouter un dossier</button>
  </div>`;

/** Une section des Réglages du projet, à la façon de la maquette : titre, phrase, puis la carte. */
const rsec = (title: string, sub: string, body: string) =>
  `<section class="rsec"><div class="sec-head"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div><div class="card pad fieldset">${body}</div></section>`;

/** Ce qui vaut pour toutes les langues (réseaux, rythme et langues sont au-dessus). */
function settingsPage(f: ProjectForm) {
  const on = (id: string) => f.platforms.includes(id);
  const others = app.projects.filter((p) => p.id !== f.id);
  return `
    ${rsec('Le projet', 'Ce que c’est, pour qui, et ce qu’Iris en fait.', `
      <div class="grid3">
        <label>Ce que c’est<select data-f="kind">${KINDS.map((k) => opt(k.id, k.label, f.kind)).join('')}</select></label>
        ${hasRelease(f.kind) ? `<label>Statut<select data-f="status">${STATUSES.map((st) => opt(st.id, st.label, f.status)).join('')}</select></label>` : ''}
        <label>Langue principale<input value="${esc(languageLabel(f.language))} (celle des posts)" disabled /></label>
      </div>
      <label>En une phrase, pour qui et pourquoi<textarea data-f="pitch" rows="2">${esc(f.pitch)}</textarea></label>
      <label>Formats</label>
      <div class="chips">${FORMATS.map((x) => `<label class="chip-check"><input type="checkbox" data-f-set="formats" value="${x.id}" ${f.formats.includes(x.id) ? 'checked' : ''} /><span>${esc(x.label)}</span></label>`).join('')}</div>
      <p class="hint">Sans « Vidéo 9:16 », l’app ne monte plus de vidéos pour ce projet : ses posts sont des posts texte, images, carrousels ou stories, dans Contenus. Les stories partent sur Instagram.</p>
      <label>Objectif<input data-f="objective" value="${esc(f.objective)}" placeholder="Téléchargements, abonnés, demandes…" /></label>`)}
    ${rsec('Ce qu’Iris lit pour écrire', 'Le code, les documents, les visuels, les autres projets.', `
      <label>Dossier du code, facultatif
        <div class="inline"><input data-f="source" value="${esc(f.source)}" placeholder="aucun : une marque perso ou une activité n’en a pas" /><button type="button" class="small" data-pick-source>${icon('folder', 14)} Choisir…</button></div>
      </label>
      <label>Documents (fiches, notes, anciens posts exportés)</label>${folders('chatContext', f.chatContext)}
      <label>Visuels à faire analyser</label>${folders('mediaFolders', f.mediaFolders)}
      ${others.length ? `<label>Autres projets à lire</label><div class="chips">${others.map((p) => `<label class="chip-check" style="--project:${esc(p.color)}"><input type="checkbox" data-f-set="related" value="${esc(p.id)}" ${f.related.includes(p.id) ? 'checked' : ''} /><span><i class="project-dot"></i>${esc(p.name)}</span></label>`).join('')}</div>
      <p class="hint">Leurs bilans, leurs nouveautés et leurs chiffres nourrissent les posts de ce projet.</p>` : ''}`)}
    ${rsec('Communauté et commentaires', 'Des brouillons à valider dans Aujourd’hui, jamais publiés seuls.', `
      <label class="check"><input type="checkbox" data-f-set="platforms" value="discord" ${on('discord') ? 'checked' : ''} /> Discord</label>
      <input type="password" data-secret="discord" autocomplete="off" placeholder="${f.discordWebhookSet ? 'Webhook enregistré ✓ (laisser vide pour le garder)' : 'Webhook du salon d’annonces : https://discord.com/api/webhooks/…'}" />
      <label class="check"><input type="checkbox" data-f-set="platforms" value="reddit" ${on('reddit') ? 'checked' : ''} /> Reddit</label>
      <input type="text" data-f-csv="subreddits" value="${esc(f.subreddits.join(', '))}" placeholder="Communautés visées : indiegames, puzzles" />
      <p class="hint">Les commentaires YouTube et Instagram arrivent seuls dans Aujourd’hui, tels quels : l’app les relève par leurs API toutes les 30 minutes pendant 48 h, puis une fois par jour jusqu’à J+14, sans rien coûter. Pour qu’Iris les lise (TikTok compris, dans le navigateur), propose une réponse à chacun et en fasse le bilan : « Analyser les commentaires », dans Échos. Aucune réponse ne part sans ta validation.</p>`)}
    <div class="form-actions rs-save"><button class="primary" type="submit">Enregistrer le projet</button></div>
    <section class="rsec archive">
      <button type="button" class="ghost danger-text" data-editor-delete>${icon('trash', 15)} ${confirmDelete ? `Confirmer : archiver ${esc(f.name)}` : `Archiver ${esc(f.name)}`}</button>
      ${confirmDelete ? '<p class="hint">Sa configuration part dans data/trash (récupérable). Ses dossiers ne sont pas touchés.</p>' : ''}
    </section>`;
}

/** Dans la page Réglages du projet, sous les langues. */
export function editorPage(id: string): string {
  if (!form || formFor !== id) return '<p class="muted">Chargement…</p>';
  return `<form class="form reglages-form" data-editor-form="settings">${settingsPage(form)}</form>`;
}

/** Un réglage changé ailleurs sur la page (couleur, qui publie) : reporté dans le formulaire ouvert. */
export function patchProjectForm(id: string, change: (f: ProjectForm) => void) {
  if (form && formFor === id) change(form);
}

/** Les couleurs proposées (maquette « La messagère ») ; une autre se choisit au nuancier. */
const COLORS = ['#8b6cff', '#ff8a3d', '#3fb6a8', '#f2648c', '#4d9cff', '#e8c547'];

/** « Couleur du projet » : Iris la prend dès qu'on entre dans le projet ; enregistrée au clic. */
export function colorSection(p: { id: string; color: string }) {
  const own = !COLORS.includes(p.color.toLowerCase());
  return `<section class="rsec"><div class="sec-head"><h2>Couleur du projet</h2><p>Iris la prend dès que tu entres dans le projet.</p></div>
    <div class="card pad rs-colors"><nakiros-iris class="follow" color="${esc(p.color)}" style="width:64px"></nakiros-iris>
      ${COLORS.map((c) => `<button type="button" class="swatch ${c === p.color.toLowerCase() ? 'on' : ''}" style="--c:${c}" data-color-set="${c}" aria-label="Couleur ${c}" aria-pressed="${c === p.color.toLowerCase()}"></button>`).join('')}
      <label class="swatch other ${own ? 'on' : ''}" style="--c:${own ? esc(p.color) : 'transparent'}" title="Une autre couleur">${own ? '' : icon('plus', 14)}<input type="color" data-color-pick value="${esc(p.color)}" aria-label="Une autre couleur" /></label>
    </div></section>`;
}

async function saveColor(id: string, color: string) {
  try {
    const f = await api.projectForm(id);
    f.color = color;
    await api.projectSave(f);
    patchProjectForm(id, (x) => (x.color = color));
    notify('Iris a changé de couleur.');
    onSaved(id);
  } catch (e) {
    notify(String(e), 'error');
  }
}

/** Relit dans `form` les champs présents sur la page affichée. */
function collect(root: HTMLElement) {
  const f = form as unknown as Record<string, unknown>;
  const nullable = new Set(['status', 'profile']);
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
  const validation = root.querySelector<HTMLInputElement>('input[name="validation"]:checked');
  if (validation) form!.validation = validation.value as 'auto' | 'me' | 'hand';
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

async function save(root: HTMLElement) {
  collect(root);
  const f = form!;
  const discord = root.querySelector<HTMLInputElement>('[data-secret="discord"]')?.value.trim() ?? '';
  const passwords = [...root.querySelectorAll<HTMLElement>('.site-row')].map((row) => row.querySelector<HTMLInputElement>('[data-field="password"]')?.value.trim() ?? '');
  try {
    const id = await api.projectSave(f);
    if (discord) await api.projectSecret(id, null, discord);
    const saved = await api.projectForm(id);
    for (const [i, pw] of passwords.entries()) if (pw && saved.sites[i]) await api.projectSecret(id, saved.sites[i].id, pw);
    notify('Enregistré');
    formFor = null;
    onSaved(id);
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
    void save(root);
  });
  document.addEventListener('click', (ev) => {
    const c = (ev.target as HTMLElement).closest<HTMLElement>('[data-color-set]');
    if (c && app.route.view === 'project') void saveColor(app.route.id, c.dataset.colorSet!);
  });
  document.addEventListener('change', (ev) => {
    const pick = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-color-pick]');
    if (pick && app.route.view === 'project') void saveColor(app.route.id, pick.value);
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    const root = rootOf(t);
    if (!root || !form) return;
    if (t.matches('.site-row [data-field="kind"]') || t.matches('[data-f-set="platforms"]') || t.matches('[data-f="kind"]')) {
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
        notify(`« ${f.name} » archivé (configuration dans data/trash)`);
        formFor = null;
        onSaved('');
      } catch (e) {
        notify(String(e), 'error');
      }
    }
  });
}
