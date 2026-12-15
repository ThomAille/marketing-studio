import { open as pickFolder } from '@tauri-apps/plugin-dialog';
import { api, type ProjectForm } from './api';
import { openCreating } from './carouselState';
import { COMMON_LANGUAGES, esc, languageLabel } from './format';
import { icon, type IconName } from './icons';
import { starfield } from './iris';
import { ALL_NETWORKS, FORMATS, KINDS, hasRelease, kindOf, suggestFormats } from './kinds';
import { app, goProject, toast } from './state';

/**
 * « Nouveau projet » (« Ton premier projet » quand l'app n'en a encore aucun : il s'ouvre alors tout
 * seul) : Iris fait connaissance, une question à la fois (nom, type, réseaux, qui publie, formats et
 * rythme, ce qu'elle peut lire, couleur), la fiche se remplit à droite ; puis « Enchantée » et la suite. L'app reste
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
  { id: 'hand', icon: 'copy', label: 'Tu postes toi-même', tag: 'pour commencer', text: 'Iris prépare chaque post : le texte à copier, les images à enregistrer. Tu les colles sur le réseau, depuis ton Mac ou ton téléphone.', after: 'Aucun compte à connecter.' },
  { id: 'me', icon: 'check', label: 'Iris publie après ton accord', text: 'Tu relis chaque post ; une fois validé, Iris le publie à son heure.', after: 'Il faudra relier tes comptes, dans les Réglages du projet.' },
  { id: 'auto', icon: 'zap', label: 'Iris publie seule', text: 'Les posts partent à l’heure prévue, sans te demander.', after: 'Il faudra relier tes comptes, dans les Réglages du projet.' },
];
const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const DAY_NAMES = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];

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
  focusAnswer();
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

// ------------------------------------------------------------------ la conversation

const COLORS = ['#ab92ff', '#ff8a3d', '#3fb6a8', '#f2648c', '#4d9cff', '#e8c547', '#7bd389'];
/** Le nombre de questions ; l'écran suivant dit « Enchantée ». */
const LAST = 7;
const initialsOf = (name: string) =>
  name.trim().split(/\s+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2).toUpperCase() || '?';

/** L'Iris de la conversation, gardée d'une question à l'autre (son animation ne repart pas à zéro). */
const iris = document.createElement('nakiros-iris');
iris.className = 'wiz-iris follow';

function kinds(f: ProjectForm) {
  return KINDS.map((k) => {
    const [ic, ex] = LOOK[k.id] ?? ['sparkles', ''];
    const on = W.kindChosen && f.kind === k.id;
    return `<button type="button" class="wz-kind ${on ? 'on' : ''}" data-wz-kind="${k.id}" aria-pressed="${on}"><span class="wz-ic">${icon(ic, 18)}</span><strong>${esc(k.label)}</strong><span>${esc(ex)}</span></button>`;
  }).join('');
}

function modes(f: ProjectForm) {
  return MODES.map((m) => {
    const on = f.validation === m.id;
    return `<button type="button" class="wz-mode ${on ? 'on' : ''}" role="radio" aria-checked="${on}" data-wz-mode="${m.id}">
      <span class="wz-radio"></span>
      <span class="wz-mode-t"><strong>${icon(m.icon, 14)} ${esc(m.label)}${m.tag ? ` <em>${esc(m.tag)}</em>` : ''}</strong><span>${esc(m.text)}</span><span class="wz-after ${m.id === 'hand' ? 'ok' : ''}">${esc(m.after)}</span></span>
    </button>`;
  }).join('');
}

function whatBody(f: ProjectForm) {
  const formats = FORMATS.map((x) => {
    const on = f.formats.includes(x.id);
    const [ic, text] = FORMAT_LOOK[x.id] ?? ['file', ''];
    return `<button type="button" class="wz-format ${on ? 'on' : ''}" data-wz-format="${x.id}" aria-pressed="${on}"><span class="wz-box">${on ? icon('check', 11) : ''}</span><span class="wz-ic small">${icon(ic, 16)}</span><span><strong>${esc(x.label)}</strong><span>${esc(text)}</span></span></button>`;
  }).join('');
  return `<div class="wz-formats">${formats}</div>
    ${f.formats.length ? '' : '<p class="warn-text">Choisis au moins un format.</p>'}
    <div class="wz-rhythm"><span>Le</span>${DAYS.map((d, i) => `<button type="button" class="wz-day ${f.days.includes(i + 1) ? 'on' : ''}" data-wz-day="${i + 1}" aria-pressed="${f.days.includes(i + 1)}" aria-label="${DAY_NAMES[i]}">${d}</button>`).join('')}<span>à</span><input type="time" data-wz="time" value="${esc(f.time)}" /></div>
    <p class="hint">${f.validation === 'hand' ? 'À l’heure dite, le post t’attend dans Aujourd’hui, prêt à copier. ' : ''}On ajustera ce rythme ensemble, quand les échos le demanderont.</p>`;
}

function readBody(f: ProjectForm) {
  const picked = (key: 'mediaFolders' | 'chatContext' | 'source', path: string) =>
    `<span class="wz-picked">${icon('folder', 13)} <code>${esc(path.replace(/^\/Users\/[^/]+/, '~'))}</code><button type="button" class="ghost icon-btn" data-wz-unpick="${key}" aria-label="Retirer">${icon('x', 13)}</button></span>`;
  const pick = (key: string) => `<button type="button" class="small" data-wz-pick="${key}">${icon('folder', 13)} Choisir un dossier</button>`;
  const row = (on: boolean, ic: IconName, title: string, text: string, body: string) =>
    `<div class="wz-src ${on ? 'on' : ''}"><span class="wz-ic">${icon(ic, 16)}</span><span class="wz-src-t"><strong>${title}</strong><span>${text}</span></span>${body}</div>`;
  return `<div class="wz-srcs">
      ${row(f.mediaFolders.length > 0, 'image', 'Tes photos et tes images', 'Un dossier du Mac ; ou dépose-les ensuite dans la Médiathèque.', f.mediaFolders[0] ? picked('mediaFolders', f.mediaFolders[0]) : pick('mediaFolders'))}
      ${row(!!f.sites[0]?.url, 'globe', 'Un site web', 'Je le lis pour citer juste.', `<input class="wz-site" data-wz-site value="${esc(f.sites[0]?.url ?? '')}" placeholder="https://…" />`)}
      ${row(f.chatContext.length > 0, 'file', 'Des documents', 'PDF, plaquette, notes, anciens posts.', f.chatContext[0] ? picked('chatContext', f.chatContext[0]) : pick('chatContext'))}
      ${hasRelease(f.kind) ? row(!!f.source, 'terminal', 'Le dossier du code', 'README, notes de version, textes de l’app.', f.source ? picked('source', f.source) : pick('source')) : ''}
      ${app.projects.length ? `<div class="wz-src ${f.related.length ? 'on' : ''}"><span class="wz-ic">${icon('book', 16)}</span><span class="wz-src-t"><strong>Tes autres projets</strong><span>Leurs échos, leurs nouveautés, leurs chiffres.</span>
        <span class="wz-related">${app.projects
          .map((p) => `<button type="button" class="choice-btn net-choice" data-wz-related="${esc(p.id)}" aria-pressed="${f.related.includes(p.id)}" style="--project:${esc(p.color)}"><i class="project-dot"></i>${esc(p.name)}</button>`)
          .join('')}</span></span></div>` : ''}
    </div>`;
}

/** Les sept questions, une à la fois : ce qu'Iris demande, de quoi répondre, et quand on peut passer à la suite. */
const QUESTIONS: { q: (f: ProjectForm) => string; body: (f: ProjectForm) => string; ok: (f: ProjectForm) => boolean }[] = [
  {
    q: () => (W.first ? 'Enchantée ! Je suis Iris. Comment s’appelle ton projet ?' : 'Un nouveau projet ! Comment s’appelle-t-il ?'),
    body: (f) => `<input class="wiz-input" data-wz="name" value="${esc(f.name)}" placeholder="Le nom du projet, de la marque, ou le tien" autocomplete="off" />
      <label class="wiz-lang">Les posts seront en <select data-wz="language">${COMMON_LANGUAGES.map((c) => `<option value="${esc(c)}" ${f.language === c ? 'selected' : ''}>${esc(languageLabel(c).toLowerCase())}</option>`).join('')}</select></label>`,
    ok: (f) => !!f.name.trim(),
  },
  {
    q: (f) => `C’est quoi, ${esc(f.name.trim())} ?`,
    body: (f) => `<div class="wz-kinds">${kinds(f)}</div>
      <input class="wiz-input sm" data-wz="pitch" value="${esc(f.pitch)}" placeholder="${esc(`En une phrase, si tu veux. Ex. : ${kindOf(f.kind).example}`)}" />`,
    ok: () => W.kindChosen,
  },
  {
    q: () => 'Où veux-tu publier ? Choisis autant de réseaux que tu veux.',
    body: (f) => `<div class="wz-nets">${ALL_NETWORKS.map((n) => `<button type="button" class="choice-btn net-choice" data-wz-net="${n.id}" aria-pressed="${f.platforms.includes(n.id)}">${esc(n.label)}</button>`).join('')}</div>
      <p class="hint">Ceux où le projet existe déjà, ou existera. Tu pourras en ajouter plus tard.</p>`,
    ok: (f) => f.platforms.length > 0,
  },
  { q: () => 'Qui appuie sur « Publier » ?', body: (f) => `<div class="wz-modes" role="radiogroup" aria-label="Qui publie">${modes(f)}</div>`, ok: () => true },
  {
    q: (f) => `Ce que tu publies, et à quel rythme ? Je te propose ce qui marche sur ${esc(f.platforms.map(netLabel).join(', ') || 'tes réseaux')}.`,
    body: whatBody,
    ok: (f) => f.formats.length > 0 && f.days.length > 0,
  },
  { q: () => 'Qu’est-ce que je peux lire pour bien en parler ? Rien n’est obligatoire : tu pourras tout ajouter plus tard.', body: readBody, ok: () => true },
  {
    q: () => 'Dernière chose : quelle couleur pour ce projet ? Je la prendrai chaque fois qu’on y travaille.',
    body: (f) => `<div class="wiz-colors">${[...new Set([f.color, ...COLORS])].map((c) => `<button type="button" class="wiz-swatch ${f.color === c ? 'on' : ''}" style="--c:${esc(c)}" data-wz-color="${esc(c)}" aria-label="Couleur ${esc(c)}" aria-pressed="${f.color === c}"></button>`).join('')}</div>`,
    ok: () => true,
  },
];

/** La fiche du projet, qui se remplit à mesure des réponses. */
function card(f: ProjectForm) {
  const row = (l: string, v: string) => `<div class="fi-row"><dt>${l}</dt><dd>${v || '<span class="faint">…</span>'}</dd></div>`;
  const read = [f.mediaFolders.length && 'tes images', f.sites[0]?.url && 'ton site', f.chatContext.length && 'tes documents', f.source && 'le code', f.related.length && 'tes autres projets']
    .filter(Boolean).join(', ');
  const days = [...f.days].sort().map((d) => DAY_NAMES[d - 1]).join(', ');
  return `<p class="eyebrow">La fiche se remplit</p>
    <div class="fi-head"><span class="fi-pav" style="--c:${esc(f.color)}">${esc(initialsOf(f.name))}</span><div><b>${esc(f.name.trim() || 'Sans nom')}</b><small>${W.kindChosen ? esc(kindOf(f.kind).short) : 'Type à préciser'}</small></div></div>
    ${f.pitch.trim() ? `<p class="fi-pitch">${esc(f.pitch)}</p>` : ''}
    <dl>${row('Réseaux', W.step >= 3 ? f.platforms.map((n) => `<span class="fi-chip">${esc(netLabel(n))}</span>`).join('') : '')}
      ${row('Qui publie', W.step >= 4 ? esc(MODES.find((m) => m.id === f.validation)!.label) : '')}
      ${row('Formats', W.step >= 5 ? esc(f.formats.map(formatLabel).join(', ')) : '')}
      ${row('Rythme', W.step >= 5 && days ? `${esc(days)} à ${esc(f.time)}` : '')}
      ${row('Iris lit', W.step >= 6 ? esc(read || 'rien pour l’instant') : '')}</dl>`;
}

/** La constellation : une étoile par question, reliées à mesure qu'on avance. */
function constel() {
  const pts = [[6, 70], [20, 38], [34, 58], [50, 24], [64, 52], [79, 30], [94, 56]];
  const lines = pts.slice(1).map(([x, y], i) => `<line x1="${pts[i][0]}" y1="${pts[i][1]}" x2="${x}" y2="${y}" class="${i + 1 < W.step ? 'on' : ''}"/>`).join('');
  return `<svg viewBox="0 0 100 90" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>${pts
    .map(([x, y], i) => `<i class="${i + 1 < W.step ? 'done' : i + 1 === W.step ? 'now' : ''}" style="left:${x}%;top:${y / 0.9}%"></i>`)
    .join('')}`;
}

function ready(f: ProjectForm) {
  const next = (n: number, ic: IconName, title: string, text: string, go: string, btn: string) =>
    `<div class="wz-next"><span class="wz-n">${n}</span><span class="wz-src-t"><strong>${title}</strong><span>${text}</span></span><button type="button" class="small" data-wz-go="${go}">${icon(ic, 13)} ${btn}</button></div>`;
  return `<main class="wiz-end"><span class="wiz-iris-slot big"></span>
    <h1>Enchantée, ${esc(W.created?.name ?? f.name)} !</h1>
    <p class="lead">Voilà ce qu’on fait maintenant. Tout se retrouve dans le menu du projet.</p>
    <div class="wz-nexts">
      ${next(1, 'sparkles', 'Je te pose les questions de la stratégie', 'Une discussion d’une dizaine de minutes : à qui tu parles, ce que tu racontes, à quel rythme.', 'positioning', 'Commencer')}
      ${next(2, 'image', 'Dépose tes images dans la Médiathèque', 'Je les regarde et je les décris ; je m’en sers pour illustrer les posts.', 'media', 'Médiathèque')}
      ${next(3, 'plus', 'Ton premier post', 'Dis-moi ce que tu veux montrer : j’écris, tu retouches.', 'create', 'Créer un contenu')}
    </div>
    <div class="wiz-nav center"><button type="button" class="primary" data-wz-go="overview">Entrer dans le projet ${icon('right', 14)}</button></div></main>`;
}

const canGo = (f: ProjectForm) => (W.step <= LAST ? QUESTIONS[W.step - 1].ok(f) : true);

function render() {
  const root = document.getElementById('wizard');
  if (!root) return;
  document.body.classList.toggle('wizard-open', W.open);
  const f = W.form;
  if (!W.open || !f) {
    root.innerHTML = '';
    return;
  }
  const done = W.step > LAST;
  const title = W.first ? 'Ton premier projet' : 'Nouveau projet';
  const q = QUESTIONS[Math.min(W.step, LAST) - 1];
  root.innerHTML = `<section class="wz wiz" role="dialog" aria-modal="true" aria-label="${title}" style="--project:${esc(f.color)}">${starfield()}
    <header class="wiz-top">${done ? '' : `<button type="button" class="wiz-close" data-wz-act="later">${icon('x', 13)} ${W.first ? 'Plus tard' : 'Annuler'} <kbd>Échap</kbd></button>`}</header>
    ${done ? ready(f) : `<main class="wiz-main"><section class="wiz-left">
        <div class="wiz-who"><span class="wiz-iris-slot"></span><p class="bubble wiz-q">${q.q(f)}</p></div>
        <div class="wiz-a">${q.body(f)}</div>
        <div class="wiz-nav">${W.step > 1 ? `<button type="button" data-wz-act="back">${icon('left', 14)} Retour</button>` : ''}
          <button type="button" class="primary" data-wz-act="${W.step === LAST ? 'create' : 'next'}" ${canGo(f) && !W.busy ? '' : 'disabled'}>${W.step === LAST ? `${icon('sparkles', 14)} ${W.busy ? 'Création…' : 'C’est parti'}` : `Continuer ${icon('right', 14)}`} <kbd>↵</kbd></button></div>
      </section><aside class="wiz-card card">${card(f)}</aside></main>
      <footer class="constel">${constel()}</footer><p class="constel-cap">${title} · ${W.step} sur ${LAST}</p>`}
  </section>`;
  iris.setAttribute('color', f.color);
  iris.setAttribute('state', done ? 'ready' : W.step === 6 ? 'waiting' : 'awake');
  root.querySelector('.wiz-iris-slot')?.replaceWith(iris);
  iris.classList.toggle('big', done);
}

/** Après un changement de question : le curseur dans le premier champ. */
function focusAnswer() {
  document.querySelector<HTMLInputElement>('#wizard .wiz-a input:not([type="time"]):not(.wz-site)')?.focus();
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
    W.step = LAST + 1;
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
    document.querySelector<HTMLInputElement>('#wizard [data-wz="pitch"]')?.focus();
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
  const color = t.closest<HTMLElement>('[data-wz-color]')?.dataset.wzColor;
  if (color) {
    f.color = color;
    return render();
  }
  const where = t.closest<HTMLElement>('[data-wz-go]')?.dataset.wzGo;
  if (where) return go(where);
  const act = t.closest<HTMLElement>('[data-wz-act]')?.dataset.wzAct;
  if (act === 'later') return close();
  if (act === 'back') {
    readSite(f);
    W.step -= 1;
    render();
    return focusAnswer();
  }
  if (act === 'next' && canGo(f)) {
    readSite(f);
    W.step += 1;
    render();
    return focusAnswer();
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
    // Le bouton Continuer et la fiche suivent la saisie sans redessiner la fenêtre.
    const next = root.querySelector<HTMLButtonElement>('[data-wz-act="next"]');
    if (next) next.disabled = !canGo(W.form);
    const fiche = root.querySelector('.wiz-card');
    if (fiche) fiche.innerHTML = card(W.form);
  });
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    if (t.closest('[data-new-project]')) return void openNewProject();
    // Depuis la pastille d'installation, on va voir la page : la fenêtre se range, sans rien perdre.
    if (W.open && t.closest('.inst-menu [data-settings-section]')) close();
  });
  document.addEventListener('keydown', (ev) => {
    const target = ev.target as HTMLElement;
    if (ev.key === 'Enter' && W.open && !W.busy && W.form && !ev.shiftKey && !target.matches('textarea, select, button')) {
      ev.preventDefault();
      if (W.step > LAST) return go('overview');
      if (!canGo(W.form)) return;
      return void onClick(root.querySelector<HTMLElement>(`[data-wz-act="${W.step === LAST ? 'create' : 'next'}"]`)!);
    }
    if (ev.key !== 'Escape' || !W.open || W.busy) return;
    if (W.created) go('overview');
    else close();
  });
}
