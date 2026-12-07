import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import { api, type ProjectForm } from './api';
import { esc, languageLabel } from './format';
import { icon } from './icons';
import { FORMATS, KINDS, hasRelease } from './kinds';
import { collectNewSite, newProjectClick, newProjectInput, newProjectPage, newProjectReady, resetNewProject } from './newProject';
import { app, rerender } from './state';

export type EditorPage = 'new' | 'settings';

const STATUSES = [{ id: 'sorti', label: 'Sorti' }, { id: 'beta', label: 'Beta' }, { id: 'dev', label: 'En développement' }];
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
  if (!id) resetNewProject();
  confirmDelete = false;
  rerender();
}

const folders = (key: 'mediaFolders' | 'chatContext', items: string[]) => `
  <div class="folder-list">
    ${items.map((p, i) => `<div class="folder"><code>${esc(p)}</code><button type="button" class="ghost icon-btn" data-remove-folder="${key}|${i}">${icon('x', 14)}</button></div>`).join('') || '<p class="hint">Aucun dossier.</p>'}
    <button type="button" class="small" data-add-folder="${key}" style="justify-self:start">${icon('plus', 14)} Ajouter un dossier</button>
  </div>`;

/** Ce qui vaut pour toutes les langues (les langues, comptes et liens sont au-dessus, languages.ts). */
function settingsPage(f: ProjectForm) {
  const on = (id: string) => f.platforms.includes(id);
  const others = app.projects.filter((p) => p.id !== f.id);
  return `
    <h2 class="settings-title">Projet</h2>
    <section class="card fieldset"><h3>Général</h3>
      <div class="grid3">
        <label>Ce que c’est<select data-f="kind">${KINDS.map((k) => opt(k.id, k.label, f.kind)).join('')}</select></label>
        ${hasRelease(f.kind) ? `<label>Statut<select data-f="status">${STATUSES.map((st) => opt(st.id, st.label, f.status)).join('')}</select></label>` : ''}
        <label>Couleur du projet<input data-f="color" type="color" value="${esc(f.color)}" /></label>
        <label>Langue principale<input value="${esc(languageLabel(f.language))} (celle des posts)" disabled /></label>
      </div>
      <label>En une phrase, pour qui et pourquoi<textarea data-f="pitch" rows="2">${esc(f.pitch)}</textarea></label>
    </section>
    <section class="card fieldset"><h3>Publication</h3>
      <div class="choice">
        <label class="check"><input type="radio" name="validation" value="auto" ${f.validation === 'auto' ? 'checked' : ''} /> L’app publie seule, à l’heure prévue</label>
        <label class="check"><input type="radio" name="validation" value="me" ${f.validation === 'me' ? 'checked' : ''} /> Je valide chaque post : rien ne part sans mon accord</label>
      </div>
      <label>Formats</label>
      <div class="chips">${FORMATS.map((x) => `<label class="chip-check"><input type="checkbox" data-f-set="formats" value="${x.id}" ${f.formats.includes(x.id) ? 'checked' : ''} /><span>${esc(x.label)}</span></label>`).join('')}</div>
      <p class="hint">Sans « Vidéo 9:16 », l’app ne monte plus de vidéos pour ce projet : ses posts sont des posts texte, images, carrousels ou stories, dans Contenus.</p>
      <label>Objectif<input data-f="objective" value="${esc(f.objective)}" placeholder="Téléchargements, abonnés, demandes…" /></label>
    </section>
    <section class="card fieldset"><h3>Ce que Claude lit pour écrire</h3>
      <label>Dossier du code, facultatif
        <div class="inline"><input data-f="source" value="${esc(f.source)}" placeholder="aucun : une marque perso ou une activité n’en a pas" /><button type="button" data-pick-source>${icon('folder', 14)} Choisir…</button></div>
      </label>
      <label>Documents (fiches, notes, anciens posts exportés)</label>${folders('chatContext', f.chatContext)}
      <label>Visuels à faire analyser</label>${folders('mediaFolders', f.mediaFolders)}
      ${others.length ? `<label>Autres projets à lire</label><div class="chips">${others.map((p) => `<label class="chip-check" style="--project:${esc(p.color)}"><input type="checkbox" data-f-set="related" value="${esc(p.id)}" ${f.related.includes(p.id) ? 'checked' : ''} /><span><i class="project-dot"></i>${esc(p.name)}</span></label>`).join('')}</div>
      <p class="hint">Leurs bilans, leurs nouveautés et leurs chiffres nourrissent les posts de ce projet.</p>` : ''}
    </section>
    <section class="card fieldset"><h3>Communauté</h3>
      <p class="hint">Des brouillons à valider dans Aujourd’hui, jamais publiés seuls.</p>
      <label class="check"><input type="checkbox" data-f-set="platforms" value="discord" ${on('discord') ? 'checked' : ''} /> Discord</label>
      <input type="password" data-secret="discord" autocomplete="off" placeholder="${f.discordWebhookSet ? 'Webhook enregistré ✓ (laisser vide pour le garder)' : 'Webhook du salon d’annonces : https://discord.com/api/webhooks/…'}" />
      <label class="check"><input type="checkbox" data-f-set="platforms" value="reddit" ${on('reddit') ? 'checked' : ''} /> Reddit</label>
      <input type="text" data-f-csv="subreddits" value="${esc(f.subreddits.join(', '))}" placeholder="Communautés visées : indiegames, puzzles" />
    </section>
    <section class="card fieldset"><h3>Commentaires</h3>
      <label class="check"><input type="checkbox" data-f-bool="autoReplies" ${f.autoReplies ? 'checked' : ''} /> Réponses automatiques aux commentaires simples (énigme sans dévoiler la solution, merci, question à laquelle la fiche répond)</label>
      <p class="hint">Coupé, Claude prépare quand même les réponses : tout passe par Aujourd’hui.</p>
    </section>
    <section class="card fieldset"><h3>Identité visuelle</h3>
      <p class="hint">Couleurs, polices, style des cartes, logo et fond de l’écran de fin des vidéos : <button type="button" class="link-btn" data-page="identity">page Identité visuelle</button>. Les textes de l’écran de fin se règlent par langue, plus haut.</p>
    </section>
    <section class="card fieldset"><h3>Zone sensible</h3>
      <p class="hint">Retirer le projet de l’app déplace sa configuration dans data/trash (récupérable). Ses dossiers ne sont pas touchés.</p>
      <button type="button" class="danger" data-editor-delete style="justify-self:start">${icon('trash', 14)} ${confirmDelete ? 'Confirmer : retirer le projet de l’app' : 'Retirer le projet'}</button>
    </section>`;
}

export function editorPage(page: EditorPage, id: string | null): string {
  if (!form || formFor !== (id ?? '__new__')) return '<p class="muted">Chargement…</p>';
  const f = form;
  if (page === 'new') return newProjectPage(f, app.projects);
  // Dans la page Réglages du projet, sous les langues.
  return `<form class="form" data-editor-form="settings">${settingsPage(f)}
    <div class="form-actions"><button class="primary" type="submit">Enregistrer le projet</button></div></form>`;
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
  if (validation) form!.validation = validation.value as 'auto' | 'me';
  collectNewSite(root, form!);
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
  if (page === 'new' && !newProjectReady()) {
    notify('Dis d’abord ce que c’est : un jeu, un logiciel, toi…', 'error');
    return;
  }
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
    if (t.matches('.site-row [data-field="kind"]') || t.matches('[data-f-set="platforms"]') || t.matches('[data-f="kind"]')) {
      collect(root);
      rerender();
    }
  });
  document.addEventListener('input', (ev) => {
    const t = ev.target as HTMLElement;
    if (rootOf(t)?.dataset.editorForm === 'new') newProjectInput(t);
  });
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const root = rootOf(t);
    if (!root || !form) return;
    const f = form;
    if (root.dataset.editorForm === 'new' && t.closest('[data-new-kind], [data-new-net], [data-new-format], [data-new-source], [data-new-validation]')) {
      collect(root);
      if (newProjectClick(t, f)) rerender();
      return;
    }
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
