import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { api, type ProjectForm } from './api';
import { openCreating } from './carouselState';
import { COMMON_LANGUAGES, esc, languageLabel } from './format';
import { icon, type IconName } from './icons';
import { ALL_NETWORKS, FORMATS, KINDS, hasRelease, kindOf, suggestFormats } from './kinds';
import { app, goProject, toast } from './state';

/**
 * La fenêtre « Nouveau projet » (« Ton premier projet » quand l'app n'en a encore aucun : elle s'ouvre
 * alors toute seule) : quatre questions, une par écran (ce que c'est ; où et qui publie ; formats et
 * rythme ; ce que Claude peut lire), puis « C'est prêt » et les trois choses à faire ensuite. L'app reste
 * utilisable dessous et l'installation se suit dans la barre du haut. Le + du rail l'ouvre ; pour le
 * premier projet, « Plus tard » la ferme sans rien perdre et la carte d'Aujourd'hui la rouvre.
 */

const W = {
  open: false,
  step: 1,
  form: null as ProjectForm | null,
  /** Ce que l'utilisateur a choisi lui-même : changer de type ne l'écrase plus. */
  kindChosen: false,
  touchedFormats: false,
  touchedRhythm: false,
  busy: false,
  /** Le projet créé, pour l'écran « C'est prêt ». */
  created: null as { id: string; name: string } | null,
  /** La fenêtre a été ouverte sans aucun projet : « Ton premier projet ». */
  first: false,
};

let onCreated: () => Promise<void> = async () => {};

const LOOK: Record<string, [IconName, string]> = {
  jeu: ['play', 'Un jeu mobile, PC ou console'],
  logiciel: ['terminal', 'Un outil, une app, un service'],
  perso: ['star', 'Ce que tu construis, ton métier'],
  activite: ['idea', 'Une boutique, des cours, des livres…'],
  page: ['users', 'Une page autour d’une passion'],
};
const FORMAT_LOOK: Record<string, [IconName, string]> = {
  carousel: ['carousel', 'Plusieurs images qu’on fait défiler, avec leur légende.'],
  photo: ['image', 'Une seule image et sa légende.'],
  text: ['file', 'Du texte, avec une image si tu veux.'],
  video: ['clapper', 'Montée par l’app avec tes images et une musique.'],
};
const MODES: { id: ProjectForm['validation']; icon: IconName; label: string; tag?: string; text: string; after: string }[] = [
  { id: 'hand', icon: 'copy', label: 'Je publie moi-même', tag: 'pour commencer', text: 'L’app prépare chaque post : le texte à copier, les images à enregistrer. Tu les colles sur le réseau, depuis ton Mac ou ton téléphone.', after: 'Aucun compte à connecter.' },
  { id: 'me', icon: 'check', label: 'Je valide, l’app publie', text: 'Tu relis chaque post ; une fois validé, il part tout seul à son heure.', after: 'Il faudra connecter tes comptes, dans Réglages › Réseaux et comptes.' },
  { id: 'auto', icon: 'zap', label: 'L’app publie seule', text: 'Les posts partent à l’heure prévue, sans attendre.', after: 'Il faudra connecter tes comptes, dans Réglages › Réseaux et comptes.' },
];
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const STEPS = ['Ce que c’est', 'Où et qui publie', 'Ce que tu publies', 'Ce que Claude lit'];

const netLabel = (id: string) => ALL_NETWORKS.find((n) => n.id === id)?.label ?? id;
const formatLabel = (id: string) => FORMATS.find((f) => f.id === id)?.label ?? id;

/** Les formats proposés : ceux des réseaux choisis ; « je publie moi-même » commence sans vidéo (sauf un jeu). */
function suggest(f: ProjectForm) {
  const all = suggestFormats(f.kind, f.platforms);
  if (f.validation !== 'hand' || f.kind === 'jeu') return all;
  const posts = all.filter((x) => x !== 'video');
  return posts.length ? posts : all;
}

/** Ouvre la fenêtre (là où on l'avait laissée). */
export async function openNewProject() {
  W.open = true;
  if (!W.created) W.first = !app.projects.length;
  if (!W.form) {
    try {
      W.form = await api.projectForm(null);
      W.form.validation = 'hand';
    } catch (e) {
      W.open = false;
      toast(String(e), 'error');
      return;
    }
  }
  render();
}

function close() {
  W.open = false;
  // Une fois le projet créé, ou en renonçant à un projet de plus, la fenêtre repart de zéro.
  if (W.created || !W.first) {
    W.form = null;
    W.step = 1;
    W.kindChosen = W.touchedFormats = W.touchedRhythm = false;
    W.created = null;
  }
  render();
}

// ------------------------------------------------------------------ écrans

function stepKind(f: ProjectForm) {
  const kinds = KINDS.map((k) => {
    const [ic, ex] = LOOK[k.id] ?? ['sparkles', ''];
    const on = W.kindChosen && f.kind === k.id;
    return `<button type="button" class="wz-kind ${on ? 'on' : ''}" data-wz-kind="${k.id}" aria-pressed="${on}"><span class="wz-ic">${icon(ic, 18)}</span><strong>${esc(k.label)}</strong><span>${esc(ex)}</span></button>`;
  }).join('');
  return `<h2 class="wz-q">Qu’est-ce qu’on fait connaître ?</h2>
    <p class="wz-lead">Choisis ce qui ressemble le plus à ton projet : Claude adapte ses méthodes et ses conseils.</p>
    <div class="wz-kinds">${kinds}</div>
    ${W.kindChosen ? `<div class="wz-fields">
      <div class="wz-grid2">
        <label>Son nom<input data-wz="name" value="${esc(f.name)}" placeholder="Le nom du projet, de la marque, ou le tien" /></label>
        <label>Langue des posts<select data-wz="language">${COMMON_LANGUAGES.map((c) => `<option value="${esc(c)}" ${f.language === c ? 'selected' : ''}>${esc(languageLabel(c))}</option>`).join('')}</select></label>
      </div>
      <label>En une phrase : pour qui, et pourquoi ?<textarea data-wz="pitch" rows="2" placeholder="${esc(`Ex. : ${kindOf(f.kind).example}`)}">${esc(f.pitch)}</textarea></label>
    </div>` : ''}`;
}

function stepWhere(f: ProjectForm) {
  const nets = ALL_NETWORKS.map((n) => `<button type="button" class="choice-btn net-choice" data-wz-net="${n.id}" aria-pressed="${f.platforms.includes(n.id)}">${esc(n.label)}</button>`).join('');
  const modes = MODES.map((m) => {
    const on = f.validation === m.id;
    return `<button type="button" class="wz-mode ${on ? 'on' : ''}" role="radio" aria-checked="${on}" data-wz-mode="${m.id}">
      <span class="wz-radio"></span>
      <span class="wz-mode-t"><strong>${icon(m.icon, 14)} ${esc(m.label)}${m.tag ? ` <em>${esc(m.tag)}</em>` : ''}</strong><span>${esc(m.text)}</span><span class="wz-after ${m.id === 'hand' ? 'ok' : ''}">${esc(m.after)}</span></span>
    </button>`;
  }).join('');
  return `<h2 class="wz-q">Où tu publies, et qui appuie sur « Publier » ?</h2>
    <p class="wz-lead">Les réseaux où le projet existe déjà, ou existera. Tu pourras en ajouter plus tard.</p>
    <div class="wz-nets">${nets}</div>
    <div class="wz-modes" role="radiogroup" aria-label="Qui publie">${modes}</div>
    <p class="hint">Tu pourras changer d’avis dans les Réglages du projet.</p>`;
}

function stepWhat(f: ProjectForm) {
  const nets = f.platforms.map(netLabel).join(', ');
  const formats = FORMATS.map((x) => {
    const on = f.formats.includes(x.id);
    const [ic, text] = FORMAT_LOOK[x.id] ?? ['file', ''];
    return `<button type="button" class="wz-format ${on ? 'on' : ''}" data-wz-format="${x.id}" aria-pressed="${on}"><span class="wz-box">${on ? icon('check', 11) : ''}</span><span class="wz-ic small">${icon(ic, 16)}</span><span><strong>${esc(x.label)}</strong><span>${esc(text)}</span></span></button>`;
  }).join('');
  const noVideo = f.validation === 'hand' && f.kind !== 'jeu' && !f.formats.includes('video');
  return `<h2 class="wz-q">Ce que tu publies</h2>
    <p class="wz-lead">Proposé d’après ${nets ? esc(nets) : 'tes réseaux'}${noVideo ? ' ; sans vidéo pour commencer, tu l’ajouteras quand tu voudras' : ''}.</p>
    <div class="wz-formats">${formats}</div>
    ${f.formats.length ? '' : '<p class="warn-text">Choisis au moins un format.</p>'}
    <h3 class="wz-sub">À quel rythme ?</h3>
    <div class="wz-rhythm"><span>Le</span>${DAYS.map((d, i) => `<button type="button" class="wz-day ${f.days.includes(i + 1) ? 'on' : ''}" data-wz-day="${i + 1}" aria-pressed="${f.days.includes(i + 1)}" aria-label="${DAY_NAMES[i]}">${d}</button>`).join('')}<span>à</span><input type="time" data-wz="time" value="${esc(f.time)}" /></div>
    <p class="hint">${f.validation === 'hand' ? 'À l’heure dite, le post t’attend dans Aujourd’hui, prêt à copier. ' : ''}La stratégie de contenu ajustera ce rythme avec toi.</p>`;
}

function stepRead(f: ProjectForm) {
  const picked = (key: 'mediaFolders' | 'chatContext' | 'source', path: string) =>
    `<span class="wz-picked">${icon('folder', 13)} <code>${esc(path.replace(/^\/Users\/[^/]+/, '~'))}</code><button type="button" class="ghost icon-btn" data-wz-unpick="${key}" aria-label="Retirer">${icon('x', 13)}</button></span>`;
  const pick = (key: string) => `<button type="button" class="small" data-wz-pick="${key}">${icon('folder', 13)} Choisir un dossier</button>`;
  const row = (on: boolean, ic: IconName, title: string, text: string, body: string) =>
    `<div class="wz-src ${on ? 'on' : ''}"><span class="wz-ic">${icon(ic, 16)}</span><span class="wz-src-t"><strong>${title}</strong><span>${text}</span></span>${body}</div>`;
  return `<h2 class="wz-q">Ce que Claude peut lire <span class="muted">· facultatif</span></h2>
    <p class="wz-lead">Plus Claude en sait, plus les posts sonnent juste. Rien n’est obligatoire : tu pourras tout ajouter plus tard.</p>
    <div class="wz-srcs">
      ${row(f.mediaFolders.length > 0, 'image', 'Tes photos et tes images', 'Un dossier du Mac ; ou dépose-les ensuite dans la Médiathèque.', f.mediaFolders[0] ? picked('mediaFolders', f.mediaFolders[0]) : pick('mediaFolders'))}
      ${row(!!f.sites[0]?.url, 'globe', 'Un site web', 'Claude le lit pour citer juste.', `<input class="wz-site" data-wz-site value="${esc(f.sites[0]?.url ?? '')}" placeholder="https://…" />`)}
      ${row(f.chatContext.length > 0, 'file', 'Des documents', 'PDF, plaquette, notes, anciens posts.', f.chatContext[0] ? picked('chatContext', f.chatContext[0]) : pick('chatContext'))}
      ${hasRelease(f.kind) ? row(!!f.source, 'terminal', 'Le dossier du code', 'README, notes de version, textes de l’app.', f.source ? picked('source', f.source) : pick('source')) : ''}
      ${app.projects.length ? `<div class="wz-src ${f.related.length ? 'on' : ''}"><span class="wz-ic">${icon('book', 16)}</span><span class="wz-src-t"><strong>Tes autres projets</strong><span>Leurs bilans, leurs nouveautés, leurs chiffres.</span>
        <span class="wz-related">${app.projects
          .map((p) => `<button type="button" class="choice-btn net-choice" data-wz-related="${esc(p.id)}" aria-pressed="${f.related.includes(p.id)}" style="--project:${esc(p.color)}"><i class="project-dot"></i>${esc(p.name)}</button>`)
          .join('')}</span></span></div>` : ''}
    </div>`;
}

function stepReady(f: ProjectForm) {
  const days = [...f.days].sort().map((d) => DAY_NAMES[d - 1]).join(', ');
  const mode = MODES.find((m) => m.id === f.validation)!;
  const next = (n: number, ic: IconName, title: string, text: string, go: string, btn: string) =>
    `<div class="wz-next"><span class="wz-n">${n}</span><span class="wz-src-t"><strong>${title}</strong><span>${text}</span></span><button type="button" class="small" data-wz-go="${go}">${icon(ic, 13)} ${btn}</button></div>`;
  return `<div class="wz-done">${icon('check', 22)}</div>
    <h2 class="wz-q center">${esc(W.created?.name ?? f.name)} est prêt</h2>
    <dl class="wz-recap">
      <div><dt>C’est</dt><dd>${esc(kindOf(f.kind).short)}</dd></div>
      <div><dt>Réseaux</dt><dd>${esc(f.platforms.map(netLabel).join(', '))}</dd></div>
      <div><dt>Publication</dt><dd>${esc(mode.label)}</dd></div>
      <div><dt>Formats</dt><dd>${esc(f.formats.map(formatLabel).join(', '))}</dd></div>
      <div><dt>Rythme</dt><dd>${esc(days || '—')} à ${esc(f.time)}</dd></div>
    </dl>
    <h3 class="wz-sub">Et maintenant</h3>
    <div class="wz-nexts">
      ${next(1, 'image', 'Dépose tes images dans la Médiathèque', 'Claude les regarde et les décrit ; il s’en sert pour illustrer les posts. Range-les par dossier si tu veux.', 'media', 'Médiathèque')}
      ${next(2, 'sparkles', 'Construis ta stratégie avec Claude', 'Une discussion d’une dizaine de minutes : à qui tu parles, ce que tu racontes, à quel rythme.', 'positioning', 'Commencer')}
      ${next(3, 'plus', 'Crée ton premier post', 'Dis à Claude ce que tu veux montrer ; il écrit, tu retouches.', 'create', 'Créer un contenu')}
    </div>`;
}

const canGo = (f: ProjectForm) =>
  W.step === 1 ? W.kindChosen && !!f.name.trim()
  : W.step === 2 ? f.platforms.length > 0
  : W.step === 3 ? f.formats.length > 0 && f.days.length > 0
  : true;

function render() {
  const root = document.getElementById('wizard');
  if (!root) return;
  document.body.classList.toggle('wizard-open', W.open);
  const f = W.form;
  if (!W.open || !f) {
    root.innerHTML = '';
    return;
  }
  const body = [stepKind, stepWhere, stepWhat, stepRead, stepReady][W.step - 1](f);
  const title = W.first ? 'Ton premier projet' : 'Nouveau projet';
  const progress = `<ol class="wz-steps">${STEPS.map((s, i) => `<li class="${i + 1 < W.step ? 'done' : i + 1 === W.step ? 'on' : ''}"><span>${i + 1 < W.step ? icon('check', 11) : i + 1}</span>${esc(s)}</li>`).join('')}</ol>`;
  const foot =
    W.step === 5
      ? `<span class="hint">Tout ça se retrouve dans le menu du projet.</span><span class="wz-sp"></span><button type="button" class="primary" data-wz-go="overview">Ouvrir mon projet</button>`
      : `<button type="button" class="ghost" data-wz-act="later">${W.first ? 'Plus tard' : 'Annuler'}</button><span class="wz-sp"></span>
        ${W.step > 1 ? `<button type="button" data-wz-act="back">${icon('left', 14)} Retour</button>` : ''}
        <button type="button" class="primary" data-wz-act="${W.step === 4 ? 'create' : 'next'}" ${canGo(f) && !W.busy ? '' : 'disabled'}>${W.step === 4 ? `${icon('sparkles', 14)} ${W.busy ? 'Création…' : 'Créer le projet'}` : `Continuer ${icon('right', 14)}`}</button>`;
  root.innerHTML = `<div class="wz-bg"></div>
    <section class="wz" role="dialog" aria-modal="true" aria-label="${title}">
      <header class="wz-head"><p class="eyebrow">${title}${W.step < 5 ? ` · étape ${W.step} sur 4` : ''}</p>${W.step < 5 ? progress : ''}</header>
      <div class="wz-body">${body}</div>
      <footer class="wz-foot">${foot}</footer>
    </section>`;
}

// ------------------------------------------------------------------ actions

/** Le site saisi devient le premier lien du projet. */
function readSite(f: ProjectForm) {
  const input = document.querySelector<HTMLInputElement>('#wizard [data-wz-site]');
  if (!input) return;
  const url = input.value.trim();
  f.sites = url ? [{ id: '', kind: 'site', label: 'Site', url: /^https?:\/\//.test(url) ? url : `https://${url}` }] : [];
}

async function create(f: ProjectForm) {
  readSite(f);
  if (!f.objective) f.objective = kindOf(f.kind).objective;
  W.busy = true;
  render();
  try {
    const id = await api.projectSave(f);
    W.created = { id, name: f.name };
    W.step = 5;
    await onCreated();
  } catch (e) {
    toast(String(e), 'error');
  }
  W.busy = false;
  render();
}

function go(where: string) {
  const id = W.created?.id;
  close();
  if (!id) return;
  if (where === 'create') {
    openCreating(id);
    goProject(id, 'atelier');
  } else goProject(id, where as 'overview' | 'media' | 'positioning');
}

async function onClick(t: HTMLElement) {
  const f = W.form;
  if (!f || W.busy) return;
  const kind = t.closest<HTMLElement>('[data-wz-kind]')?.dataset.wzKind;
  if (kind) {
    const k = kindOf(kind);
    f.kind = k.id;
    W.kindChosen = true;
    f.platforms = [...k.nets];
    if (!W.touchedFormats) f.formats = suggest(f);
    if (!W.touchedRhythm && k.id === 'perso') {
      // LinkedIn : du mardi au jeudi, avant la journée de travail.
      f.days = [2, 3, 4];
      f.time = '08:30';
    }
    render();
    document.querySelector<HTMLInputElement>('#wizard [data-wz="name"]')?.focus();
    return;
  }
  const net = t.closest<HTMLElement>('[data-wz-net]')?.dataset.wzNet;
  if (net) {
    f.platforms = f.platforms.includes(net) ? f.platforms.filter((x) => x !== net) : [...f.platforms, net];
    if (!W.touchedFormats) f.formats = suggest(f);
    return render();
  }
  const mode = t.closest<HTMLElement>('[data-wz-mode]')?.dataset.wzMode as ProjectForm['validation'] | undefined;
  if (mode) {
    f.validation = mode;
    if (!W.touchedFormats) f.formats = suggest(f);
    return render();
  }
  const format = t.closest<HTMLElement>('[data-wz-format]')?.dataset.wzFormat;
  if (format) {
    f.formats = f.formats.includes(format) ? f.formats.filter((x) => x !== format) : FORMATS.map((x) => x.id).filter((x) => x === format || f.formats.includes(x));
    W.touchedFormats = true;
    return render();
  }
  const day = t.closest<HTMLElement>('[data-wz-day]')?.dataset.wzDay;
  if (day) {
    const d = Number(day);
    f.days = f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort();
    W.touchedRhythm = true;
    return render();
  }
  const pick = t.closest<HTMLElement>('[data-wz-pick]')?.dataset.wzPick as 'mediaFolders' | 'chatContext' | 'source' | undefined;
  if (pick) {
    readSite(f);
    const picked = await pickFolder({ directory: true });
    if (typeof picked !== 'string') return;
    if (pick === 'source') f.source = picked;
    else f[pick] = [picked];
    return render();
  }
  const related = t.closest<HTMLElement>('[data-wz-related]')?.dataset.wzRelated;
  if (related) {
    readSite(f);
    f.related = f.related.includes(related) ? f.related.filter((x) => x !== related) : [...f.related, related];
    return render();
  }
  const unpick = t.closest<HTMLElement>('[data-wz-unpick]')?.dataset.wzUnpick as 'mediaFolders' | 'chatContext' | 'source' | undefined;
  if (unpick) {
    readSite(f);
    if (unpick === 'source') f.source = '';
    else f[unpick] = [];
    return render();
  }
  const where = t.closest<HTMLElement>('[data-wz-go]')?.dataset.wzGo;
  if (where) return go(where);
  const act = t.closest<HTMLElement>('[data-wz-act]')?.dataset.wzAct;
  if (act === 'later') return close();
  if (act === 'back') {
    readSite(f);
    W.step -= 1;
    return render();
  }
  if (act === 'next' && canGo(f)) {
    W.step += 1;
    return render();
  }
  if (act === 'create') return void create(f);
}

export function initNewProject(created: () => Promise<void>) {
  onCreated = created;
  const root = document.getElementById('wizard')!;
  root.addEventListener('click', (ev) => void onClick(ev.target as HTMLElement));
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    const key = t.dataset.wz as 'name' | 'pitch' | 'language' | 'time' | undefined;
    if (!key || !W.form) return;
    W.form[key] = t.value;
    if (key === 'time') W.touchedRhythm = true;
    // Le bouton Continuer suit la saisie sans redessiner la fenêtre.
    const next = root.querySelector<HTMLButtonElement>('[data-wz-act="next"]');
    if (next) next.disabled = !canGo(W.form);
  });
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-new-project]')) return void openNewProject();
    // Depuis la pastille d'installation, on va voir la page : la fenêtre se range, sans rien perdre.
    if (W.open && t.closest('.inst-menu [data-settings-section]')) close();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || !W.open || W.busy) return;
    if (W.created) go('overview');
    else close();
  });
}
