// « Nouveau projet » : ce que c'est, où ça se passe, ce que Claude peut lire, qui valide.
// À droite, ce qu'OpenClaudia va préparer, recalculé à chaque choix.
import type { Project, ProjectForm } from './api';
import { COMMON_LANGUAGES, esc, languageLabel } from './format';
import { icon } from './icons';
import { ALL_NETWORKS, FORMATS, KINDS, atelierText, formatLabel, kindOf, methodPlan, suggestFormats, type SourceId } from './kinds';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Ce que l'utilisateur a déjà choisi lui-même : changer de type ne l'écrase plus. */
const touched = { kind: false, nets: false, formats: false, objective: false, rhythm: false };
let sources = new Set<SourceId>();

export function resetNewProject() {
  Object.keys(touched).forEach((k) => (touched[k as keyof typeof touched] = false));
  sources = new Set();
}

export const newProjectReady = () => touched.kind;

const SOURCES: { id: SourceId; label: string; hint: string }[] = [
  { id: 'code', label: 'Un dossier de code', hint: 'README, notes de version, textes de l’app' },
  { id: 'site', label: 'Un site web', hint: 'Claude le lit pour citer juste' },
  { id: 'media', label: 'Des photos et des vidéos', hint: 'un dossier, ou dépose-les ensuite dans la Médiathèque' },
  { id: 'docs', label: 'Des documents', hint: 'PDF, plaquette, notes, anciens posts exportés' },
  { id: 'other', label: 'Tes autres projets', hint: 'leurs bilans, leurs nouveautés, leurs chiffres' },
];

const step = (n: string, title: string, aside: string, body: string) => `
  <section class="card new-step">
    <div class="new-step-head"><h2><span class="new-num">${n}</span>${esc(title)}</h2>${aside ? `<span class="muted">${aside}</span>` : ''}</div>
    ${body}
  </section>`;

const pressed = (on: boolean) => `aria-pressed="${on}"`;

const folderRows = (key: 'mediaFolders' | 'chatContext', items: string[], label: string) =>
  `${items.map((p, i) => `<div class="folder"><code>${esc(p)}</code><button type="button" class="ghost icon-btn" data-remove-folder="${key}|${i}" aria-label="Retirer">${icon('x', 14)}</button></div>`).join('')}
   <button type="button" class="small" data-add-folder="${key}">${icon('folder', 14)} ${items.length ? 'Ajouter un autre dossier' : label}</button>`;

function sourceBody(id: SourceId, f: ProjectForm, others: Project[]) {
  if (id === 'code')
    return `<div class="inline"><input data-f="source" value="${esc(f.source)}" placeholder="/Users/…/mon-projet" /><button type="button" data-pick-source>${icon('folder', 14)} Choisir…</button></div>`;
  if (id === 'site') return `<input data-new-site value="${esc(f.sites[0]?.url ?? '')}" placeholder="https://…" />`;
  if (id === 'media') return folderRows('mediaFolders', f.mediaFolders, 'Choisir un dossier');
  if (id === 'docs') return folderRows('chatContext', f.chatContext, 'Choisir un dossier');
  if (!others.length) return '<p class="hint">Aucun autre projet pour l’instant.</p>';
  return `<div class="chips">${others
    .map((p) => `<label class="chip-check" style="--project:${esc(p.color)}"><input type="checkbox" data-f-set="related" value="${esc(p.id)}" ${f.related.includes(p.id) ? 'checked' : ''} /><span><i class="project-dot"></i>${esc(p.name)}</span></label>`)
    .join('')}</div>`;
}

function aside(f: ProjectForm) {
  const chosen = touched.kind;
  const plan = methodPlan(f.kind, f.platforms);
  const formats = FORMATS.map((x) => `<button type="button" class="chip-btn ${f.formats.includes(x.id) ? 'on' : ''}" data-new-format="${x.id}" ${pressed(f.formats.includes(x.id))}>${esc(x.label)}</button>`).join('');
  return `<aside class="card new-aside" aria-label="Ce qu’OpenClaudia va préparer">
    <div class="new-aside-head"><strong>${icon('sparkles', 15)} Ce qu’OpenClaudia va préparer</strong><span class="muted">D’après tes réponses ; ajusté après lecture des sources.</span></div>
    <div class="new-plan ${chosen ? '' : 'idle'}">${plan
      .map((m) => `<div class="new-method ${m.on ? '' : 'off'}"><span class="new-method-top"><span>${esc(m.title)}</span><code>${esc(m.skills.join(', '))}</code></span><span class="muted">${esc(m.text)}</span></div>`)
      .join('')}</div>
    <div class="new-facts">
      <div><span class="new-label">Formats</span><div class="chips">${formats}</div>${f.formats.length ? '' : '<span class="warn-text">choisis au moins un format</span>'}</div>
      <div><span class="new-label">Atelier</span><span>${esc(atelierText(f.formats))}</span></div>
      <div><span class="new-label">Objectif</span><input data-f="objective" value="${esc(f.objective)}" placeholder="${chosen ? '' : 'dépend de ce que c’est'}" /></div>
      <div><span class="new-label">Validation</span><span>${f.validation === 'me' ? 'Tu valides chaque post' : 'L’app publie seule'}</span></div>
    </div>
    <button class="primary" type="submit" ${chosen ? '' : 'disabled'}>${icon('sparkles', 14)} Créer le projet</button>
    <p class="hint">${chosen ? 'Ensuite, OpenClaudia construit le positionnement avec toi dans l’assistant.' : 'Commence par dire ce que c’est.'}</p>
  </aside>`;
}

export function newProjectPage(f: ProjectForm, projects: Project[]) {
  const kind = kindOf(f.kind);
  const kinds = KINDS.map((k) => `<button type="button" class="choice-btn" data-new-kind="${k.id}" ${pressed(touched.kind && f.kind === k.id)}>${esc(k.label)}</button>`).join('');
  const nets = ALL_NETWORKS.map((n) => `<button type="button" class="choice-btn net-choice" data-new-net="${n.id}" ${pressed(f.platforms.includes(n.id))}>${esc(n.label)}</button>`).join('');
  const count = f.platforms.length;
  const srcs = SOURCES.map((s) => {
    const on = sources.has(s.id);
    return `<div class="src-row ${on ? 'on' : ''}">
      <button type="button" class="src-toggle" data-new-source="${s.id}" ${pressed(on)}><span class="src-box">${on ? icon('check', 11) : ''}</span><span><strong>${esc(s.label)}</strong><span class="muted">${esc(s.hint)}</span></span></button>
      ${on ? `<div class="src-body">${sourceBody(s.id, f, projects)}</div>` : ''}
    </div>`;
  }).join('');
  const modes = ([['auto', 'L’app publie seule', 'Les posts partent à l’heure prévue.'], ['me', 'Je valide chaque post', 'Rien ne part sans ton accord : chaque post passe par « À valider ».']] as const)
    .map(([id, label, text]) => `<button type="button" role="radio" class="mode-card" data-new-validation="${id}" aria-checked="${f.validation === id}"><span class="mode-title"><span class="mode-dot"></span>${esc(label)}</span><span class="muted">${esc(text)}</span></button>`)
    .join('');
  return `<form class="page form new-project" data-editor-form="new">
    <header class="page-head"><div><p class="eyebrow">Nouveau projet</p><h1>Qu’est-ce qu’on fait connaître ?</h1>
      <p class="lead">Un jeu, un logiciel, toi, une activité ou une page : dis ce que c’est, où ça se passe et ce que Claude peut lire. OpenClaudia propose le reste, et tu changes ce que tu veux.</p></div></header>
    <div class="new-grid">
      <div class="new-steps">
        ${step('01', 'Ce que c’est', '', `
          <div class="choice-row">${kinds}</div>
          <label>En une phrase, pour qui et pourquoi<textarea data-f="pitch" rows="2" placeholder="${esc(touched.kind ? `Ex. : ${kind.example}` : 'Choisis d’abord ce que c’est')}">${esc(f.pitch)}</textarea></label>
          <div class="grid2">
            <label>Nom<input data-f="name" value="${esc(f.name)}" placeholder="Le nom du projet, de la marque, ou le tien" /></label>
            <label>Langue des posts<select data-f="language">${COMMON_LANGUAGES.map((c) => `<option value="${esc(c)}" ${f.language === c ? 'selected' : ''}>${esc(languageLabel(c))}</option>`).join('')}</select></label>
          </div>`)}
        ${step('02', 'Où ça se passe', count ? `${count} réseau${count > 1 ? 'x' : ''} : les comptes se connectent ensuite dans Réglages › Réseaux et comptes` : 'choisis où le projet publie', `
          <div class="choice-row">${nets}</div>
          <div class="rhythm"><span>Publier le</span>
            ${DAYS.map((d, i) => `<label class="day-check"><input type="checkbox" data-f-set="days" value="${i + 1}" ${f.days.includes(i + 1) ? 'checked' : ''} /><span>${d}</span></label>`).join('')}
            <span>à</span><input data-f="time" type="time" value="${esc(f.time)}" />
            <span class="muted">la stratégie de contenu ajustera ce rythme</span>
          </div>`)}
        ${step('03', 'Ce que Claude peut lire', 'rien n’est obligatoire : une marque perso n’a pas de dossier de code', `<div class="src-list">${srcs}</div>`)}
        ${step('04', 'Qui valide avant publication', '', `<div class="mode-row" role="radiogroup" aria-label="Validation">${modes}</div>`)}
      </div>
      ${aside(f)}
    </div>
  </form>`;
}

/** Clic dans la page : renvoie vrai s'il a changé le formulaire (la page est alors redessinée). */
export function newProjectClick(t: HTMLElement, f: ProjectForm): boolean {
  const kindBtn = t.closest<HTMLElement>('[data-new-kind]');
  if (kindBtn) {
    const k = kindOf(kindBtn.dataset.newKind);
    f.kind = k.id;
    touched.kind = true;
    if (!touched.nets) f.platforms = [...k.nets];
    if (!sources.size) sources = new Set(k.sources);
    if (!touched.objective) f.objective = k.objective;
    if (!touched.formats) f.formats = suggestFormats(k.id, f.platforms);
    if (!touched.rhythm && k.id === 'perso') {
      // LinkedIn : du mardi au jeudi, avant la journée de travail.
      f.days = [2, 3, 4];
      f.time = '08:30';
    }
    return true;
  }
  const net = t.closest<HTMLElement>('[data-new-net]');
  if (net) {
    const id = net.dataset.newNet!;
    f.platforms = f.platforms.includes(id) ? f.platforms.filter((x) => x !== id) : [...f.platforms, id];
    touched.nets = true;
    if (!touched.formats) f.formats = suggestFormats(f.kind, f.platforms);
    return true;
  }
  const format = t.closest<HTMLElement>('[data-new-format]');
  if (format) {
    const id = format.dataset.newFormat!;
    f.formats = f.formats.includes(id) ? f.formats.filter((x) => x !== id) : FORMATS.map((x) => x.id).filter((x) => x === id || f.formats.includes(x));
    touched.formats = true;
    return true;
  }
  const src = t.closest<HTMLElement>('[data-new-source]');
  if (src) {
    const id = src.dataset.newSource as SourceId;
    if (sources.has(id)) {
      sources.delete(id);
      if (id === 'code') f.source = '';
      if (id === 'site') f.sites = [];
      if (id === 'media') f.mediaFolders = [];
      if (id === 'docs') f.chatContext = [];
      if (id === 'other') f.related = [];
    } else sources.add(id);
    return true;
  }
  const mode = t.closest<HTMLElement>('[data-new-validation]');
  if (mode) {
    f.validation = mode.dataset.newValidation as 'auto' | 'me';
    return true;
  }
  return false;
}

/** Saisie dans la page : ce que l'utilisateur fixe lui-même. */
export function newProjectInput(t: HTMLElement) {
  if (t.matches('[data-f="objective"]')) touched.objective = true;
  if (t.matches('[data-f-set="days"], [data-f="time"]')) touched.rhythm = true;
}

/** Le site saisi devient le premier lien du projet. */
export function collectNewSite(root: HTMLElement, f: ProjectForm) {
  const input = root.querySelector<HTMLInputElement>('[data-new-site]');
  if (!input) return;
  const url = input.value.trim();
  f.sites = url ? [{ id: '', kind: 'site', label: 'Site', url: /^https?:\/\//.test(url) ? url : `https://${url}` }] : [];
}

export const formatsLine = (formats: string[]) => formats.map(formatLabel).join(' · ');
