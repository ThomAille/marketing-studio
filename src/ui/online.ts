import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { esc } from './format';
import { icon } from './icons';

/**
 * Réglages › Passer en ligne : copier ses projets dans Iris by Nakiros, la version en ligne (engine/online). L'app est
 * reliée au compte sans mot de passe : un code à comparer dans le navigateur, « Autoriser », puis une clé d'import de
 * 24 heures. Rien ne s'efface sur ce Mac.
 */

type Account = { url: string; email: string; name: string; expiresAt: number };
type Skipped = { id: string; reason: string };
type Step = 'waiting' | 'preparing' | 'sending' | 'creating' | 'contents' | 'done' | 'failed';
type Run = {
  id: string; name: string; step: Step; done: number; total: number;
  media: number; fonts: number; contents: number; videos: number; skipped: Skipped[]; stays: string[]; error: string | null; upgrade: boolean;
};
type Job = { running: boolean; runs: Run[]; expired: boolean };
type Status = { url: string; account: Account | null; linking: { code: string; url: string } | null; notice: string | null; job: Job | null };
type Candidate = {
  id: string; name: string; color: string; visuals: number; clips: number; fonts: number; contents: number; videos: number;
  /** Ses vidéos qui ont une date à venir. */
  scheduled: number;
  stays: string[]; online: boolean; error: string | null;
  /** Ses vidéos : [id, titre]. */
  films: [string, string][];
};
type Overview = {
  account: { email: string; plan: { id: string; name: string; projects: number; photos: number | null }; used: { projects: number; photos: number }; projects: { id: string; name: string }[] };
  projects: Candidate[];
};

const O = {
  status: null as Status | null,
  overview: null as Overview | null,
  overviewError: null as string | null,
  /** Les projets cochés ; ceux déjà en ligne ne le sont pas d'office. */
  picked: new Map<string, boolean>(),
  /** Un projet déjà en ligne : le remplacer, au lieu d'y ajouter ce qui manque. */
  replace: new Set<string>(),
  /** Ou n'en reprendre que des vidéos : celles cochées. */
  again: new Map<string, Set<string>>(),
  busy: false,
  timer: 0,
};

let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let redraw: () => void = () => {};
let visible: () => boolean = () => false;

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Relit l'état ; l'aperçu des projets (qui demande au site) seulement une fois relié, ou quand on le demande. */
export async function loadOnline(withOverview = true) {
  try {
    const before = O.status;
    O.status = await invoke<Status>('online_status');
    if (O.status.notice) notify(O.status.notice, O.status.account ? 'info' : 'error');
    const justLinked = !!O.status.account && !before?.account;
    if (O.status.account && (withOverview || justLinked) && !O.status.job?.running) await loadOverview();
    if (!O.status.account) O.overview = null;
  } catch (e) {
    notify(String(e), 'error');
  }
  follow();
}

async function loadOverview() {
  try {
    O.overview = await invoke<Overview>('online_overview');
    O.overviewError = null;
    for (const p of O.overview.projects) if (!O.picked.has(p.id)) O.picked.set(p.id, !p.online && !p.error);
  } catch (e) {
    O.overview = null;
    O.overviewError = String(e);
    // La clé ne vaut plus : l'état repasse au bouton « Relier ».
    O.status = await invoke<Status>('online_status').catch(() => O.status);
  }
}

/** Pendant l'attente du navigateur et pendant la copie, l'état se relit chaque seconde. */
function follow() {
  const s = O.status;
  const busy = !!s && (!!s.linking || !!s.job?.running);
  if (busy && !O.timer) {
    O.timer = window.setInterval(async () => {
      if (!visible()) return;
      const wasRunning = !!O.status?.job?.running;
      await loadOnline(false);
      // La copie finie : les projets copiés sont maintenant « déjà en ligne ».
      if (wasRunning && !O.status?.job?.running && O.status?.account) await loadOverview();
      redraw();
    }, 1000);
  } else if (!busy && O.timer) {
    window.clearInterval(O.timer);
    O.timer = 0;
  }
}

// --- les vues ---------------------------------------------------------------------------------------------

const GOES = [
  'La médiathèque : photos et clips, avec leurs dossiers, étiquettes et descriptions (les photos sont réduites à 2400 px)',
  'Les polices et l’identité visuelle, les mises en page et les modèles',
  'La fiche du projet et sa stratégie',
  'Les contenus : posts, carrousels, images et stories, avec leur état et leur date',
  'Les vidéos du calendrier et de l’atelier, avec leur date et la légende de chaque réseau (dans l’offre Pro)',
];
const STAYS = [
  'Les montages que Claude a codés pour un projet, et les voix et musiques déjà faites',
  'Les comptes des réseaux : tu les relies à nouveau en ligne',
  'Les conversations avec Iris, les réponses aux commentaires et le Pilote automatique',
];

const list = (items: string[]) => `<ul class="ol-list">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;

function intro() {
  return `
    <div class="card pad who-iris ol-intro"><nakiros-iris class="follow" style="width:96px"></nakiros-iris>
      <div class="grow"><h2>Iris by Nakiros, en ligne</h2>
        <p class="muted">Copie tes projets dans ton compte en ligne, pour y travailler depuis n’importe quel ordinateur et à plusieurs. Rien ne s’efface sur ce Mac : tu peux continuer ici.</p>
        <div class="ol-acts"><button class="primary" data-online="link" ${O.busy ? 'disabled' : ''}>${icon('link', 15)} Relier mon compte</button>
          <span class="hint">Pas encore de compte ? La page qui s’ouvre te laisse en créer un.</span></div></div></div>
    <div class="ol-two">
      <section class="card pad"><h3>${icon('send', 14)} Ce qui part</h3>${list(GOES)}</section>
      <section class="card pad"><h3>${icon('lock', 14)} Ce qui reste sur ce Mac</h3>${list(STAYS)}</section>
    </div>`;
}

function waitingView(code: string) {
  return `
    <div class="card pad ol-wait"><nakiros-iris state="thinking" style="width:84px"></nakiros-iris>
      <div class="grow"><h2>Autorise l’app dans ton navigateur</h2>
        <p class="muted">La page d’Iris by Nakiros s’est ouverte. Connecte-toi si besoin, vérifie que ce code est le même, puis clique « Autoriser ».</p>
        <p class="ol-code">${esc(code)}</p>
        <p class="ol-hold"><span class="spinner"></span> J’attends ta réponse…</p>
        <div class="ol-acts"><button class="small" data-online="reopen">${icon('external', 13)} Rouvrir la page</button><button class="small ghost" data-online="cancel">Annuler</button></div>
      </div></div>`;
}

function accountLine(a: Account, plan?: Overview['account']['plan']) {
  const until = new Date(a.expiresAt).toLocaleString('fr-FR', { weekday: 'long', hour: '2-digit', minute: '2-digit' });
  return `<div class="card ol-account"><span class="net-state ok"><i></i></span>
    <span class="grow"><b>${esc(a.email)}</b><small>${plan ? `Offre ${esc(plan.name)} · ` : ''}lien valable jusqu’à ${esc(until)}</small></span>
    <button class="small ghost" data-online="open">${icon('external', 13)} Ouvrir</button>
    <button class="small ghost" data-online="unlink" ${O.status?.job?.running ? 'disabled' : ''}>Délier</button></div>`;
}

/** Ce que l'offre ne prendrait pas : à dire avant d'envoyer quoi que ce soit. */
function limits(o: Overview, chosen: Candidate[]) {
  const { plan, used } = o.account;
  const out: string[] = [];
  const fresh = chosen.filter((p) => !p.online).length;
  if (fresh && used.projects + fresh > plan.projects) {
    out.push(`L’offre ${plan.name} comprend ${plural(plan.projects, 'projet', 'projets')}, et ton compte en a déjà ${used.projects} : ${fresh > 1 ? 'les projets en trop seront refusés' : 'ce projet sera refusé'}.`);
  }
  const photos = chosen.filter((p) => !p.online || O.replace.has(p.id)).reduce((n, p) => n + p.visuals + p.clips, 0);
  if (plan.photos !== null && used.photos + photos > plan.photos) {
    out.push(`L’offre ${plan.name} garde ${plan.photos} photos et clips : ton compte en a ${used.photos}, et ta sélection en ajoute ${photos}.`);
  }
  if (!out.length) return '';
  return `<div class="notice-row ol-limit">${icon('alert', 15)}<span>${out.map(esc).join(' ')}</span><button class="small" data-online="offers">Voir les offres</button></div>`;
}

type How = 'add' | 'replace' | 'again';
const howOf = (id: string): How => (O.replace.has(id) ? 'replace' : O.again.has(id) ? 'again' : 'add');

/** Déjà en ligne : y ajouter les contenus et les vidéos qui n'y sont pas, tout reprendre de ce Mac, ou seulement des vidéos. */
function already(p: Candidate) {
  const how = howOf(p.id);
  const choice = (v: How, label: string) => `<button type="button" class="seg ${v === how ? 'on' : ''}" aria-pressed="${v === how}" data-online-how="${v}|${esc(p.id)}">${label}</button>`;
  const say: Record<How, string> = {
    add: '<small>Ajoute les contenus et les vidéos qui n’y sont pas encore, avec leur date. Rien de ce qui est en ligne ne change.</small>',
    replace: '<small class="ol-warn">Remplace la version en ligne : ce qui y a été fait sur ce projet sera effacé.</small>',
    again: '<small>Les vidéos cochées redeviennent en ligne celles de ce Mac, textes et mise en page compris, dans une version de plus : leur date, leur légende, leur musique et leur voix en ligne restent. Rien d’autre ne change.</small>',
  };
  const picked = O.again.get(p.id);
  const films = how !== 'again' ? '' : p.films.length
    ? `<span class="ol-films">${p.films.map(([id, title]) => `<span class="check" data-online-film="${esc(p.id)}|${esc(id)}" role="checkbox" tabindex="0" aria-checked="${!!picked?.has(id)}"><i class="ol-box ${picked?.has(id) ? 'on' : ''}"></i> ${esc(title || id)}</span>`).join('')}</span>`
    : '<small class="muted">Ce projet n’a pas de vidéo sur ce Mac.</small>';
  return `<span class="segs ol-how" role="group" aria-label="Que faire de la version en ligne">${choice('add', 'Ajouter ce qui manque')}${choice('again', 'Reprendre des vidéos')}${choice('replace', 'Remplacer')}</span>
    ${say[how]}${films}`;
}

function projectRow(p: Candidate) {
  const on = !!O.picked.get(p.id);
  const counts = [plural(p.visuals, 'visuel', 'visuels'), p.clips ? plural(p.clips, 'clip', 'clips') : '', p.fonts ? plural(p.fonts, 'police', 'polices') : '', plural(p.contents, 'contenu', 'contenus'), p.videos ? `${plural(p.videos, 'vidéo', 'vidéos')}${p.scheduled ? ` dont ${p.scheduled} à venir` : ''}` : ''].filter(Boolean).join(' · ');
  return `<label class="set-row2 ol-project ${p.error ? 'off' : ''}">
      <input type="checkbox" data-online-pick="${esc(p.id)}" ${on ? 'checked' : ''} ${p.error ? 'disabled' : ''} />
      <i class="ol-dot" style="--c:${esc(p.color)}"></i>
      <span class="grow"><b>${esc(p.name)} ${p.online ? '<span class="who-chip ol-chip">Déjà en ligne</span>' : ''}</b>
        <small>${p.error ? esc(p.error) : counts}</small>
        ${p.stays.length ? `<small class="ol-stays">Reste ici : ${p.stays.map(esc).join(' · ')}</small>` : ''}
        ${p.online && on ? already(p) : ''}
      </span></label>`;
}

function chooseView(o: Overview) {
  const chosen = o.projects.filter((p) => O.picked.get(p.id) && !p.error);
  // Des vidéos à reprendre sans en avoir coché une : rien ne partirait.
  const empty = chosen.some((p) => p.online && howOf(p.id) === 'again' && !O.again.get(p.id)?.size);
  const n = empty ? 0 : chosen.length;
  return `
    <section class="rsec"><div class="sec-head"><h2>Tes projets</h2><p>Coche ceux à copier. Un projet déjà en ligne reste tel quel : tu peux y ajouter ce qui manque, ou le remplacer.</p></div>
      ${limits(o, chosen)}
      <div class="card set-list">${o.projects.map(projectRow).join('') || '<p class="pad muted">Aucun projet sur ce Mac.</p>'}</div>
      <div class="ol-acts ol-go"><button class="primary" data-online="copy" ${!n || O.busy ? 'disabled' : ''}>${icon('send', 15)} ${n ? `Copier ${plural(n, 'projet', 'projets')}` : empty ? 'Coche les vidéos à reprendre' : 'Choisis un projet'}</button>
        <span class="hint">Les fichiers partent depuis ce Mac : compte quelques minutes pour une grande médiathèque.</span></div>
    </section>
    <section class="rsec"><div class="sec-head"><h2>Ce qui reste sur ce Mac</h2></div><div class="card pad">${list(STAYS)}</div></section>`;
}

const STEP: Record<Step, string> = {
  waiting: 'En attente',
  preparing: 'Lecture du projet',
  sending: 'Envoi des fichiers',
  creating: 'Création du projet en ligne',
  contents: 'Envoi des contenus',
  done: 'Copié',
  failed: 'Pas copié',
};

function runRow(r: Run) {
  const pct = r.total ? Math.round((r.done / r.total) * 100) : r.step === 'done' ? 100 : 0;
  const tone = r.step === 'done' ? 'ok' : r.step === 'failed' ? 'warn' : '';
  const busy = !['waiting', 'done', 'failed'].includes(r.step);
  const result =
    r.step === 'done' ? `${r.media ? `${plural(r.media, 'visuel', 'visuels')}, ` : ''}${r.fonts ? `${plural(r.fonts, 'police', 'polices')}, ` : ''}${plural(r.contents, 'contenu', 'contenus')}${r.videos ? `, ${plural(r.videos, 'vidéo', 'vidéos')}` : ''}`
    : r.step === 'sending' ? `${r.done} sur ${r.total}`
    : '';
  return `<div class="set-row2 ol-run">
      <span class="grow"><b>${esc(r.name)}</b>
        <small><span class="net-state ${tone}">${busy ? '<span class="spinner"></span>' : '<i></i>'}${STEP[r.step]}</span>${result ? ` · ${esc(result)}` : ''}</small>
        ${busy ? `<span class="ip-bar"><i style="width:${Math.max(pct, 4)}%"></i></span>` : ''}
        ${r.error ? `<small class="ol-warn">${esc(r.error)}</small>` : ''}
        ${r.upgrade ? '<span><button class="small" data-online="offers">Voir les offres</button></span>' : ''}
        ${r.skipped.length ? `<details class="ol-skipped"><summary>${plural(r.skipped.length, 'élément n’est pas parti', 'éléments ne sont pas partis')}</summary>${list(r.skipped.map((s) => `${s.id} : ${s.reason}`))}</details>` : ''}
        ${r.step === 'done' && r.stays.length ? `<small class="ol-stays">Resté ici : ${r.stays.map(esc).join(' · ')}</small>` : ''}
      </span></div>`;
}

function jobView(j: Job) {
  const copied = j.runs.filter((r) => r.step === 'done').length;
  const head = j.running ? 'Copie en cours' : copied === j.runs.length ? 'C’est copié' : copied ? `${copied} sur ${j.runs.length} copiés` : 'Rien n’a été copié';
  return `
    <section class="rsec"><div class="sec-head"><h2>${head}</h2><p>${j.running ? 'Tu peux continuer à travailler dans l’app pendant ce temps.' : 'Tes projets sont toujours sur ce Mac, tels quels.'}</p></div>
      ${j.expired ? `<div class="notice-row">${icon('alert', 15)}<span>Le lien a expiré pendant la copie : relie à nouveau pour copier le reste.</span></div>` : ''}
      <div class="card set-list">${j.runs.map(runRow).join('')}</div>
      ${j.running ? '' : `<div class="ol-acts ol-go">${copied ? `<button class="primary" data-online="open">${icon('external', 15)} Ouvrir Iris by Nakiros</button>` : ''}<button data-online="close">Fermer</button></div>`}
    </section>`;
}

export function onlineView() {
  const s = O.status;
  if (!s) return '<p class="muted">Chargement…</p>';
  if (s.linking) return waitingView(s.linking.code);
  if (!s.account) return intro();
  const plan = O.overview?.account.plan;
  const body =
    s.job ? jobView(s.job)
    : O.overview ? chooseView(O.overview)
    : O.overviewError ? `<div class="notice-row">${icon('alert', 15)}<span>${esc(O.overviewError)}</span><button class="small" data-online="retry">Réessayer</button></div>`
    : '<p class="muted">Lecture de tes projets…</p>';
  return accountLine(s.account, plan) + body;
}

// --- les gestes -------------------------------------------------------------------------------------------

async function act(what: string) {
  const s = O.status;
  const run = async (fn: () => Promise<void>) => {
    O.busy = true;
    redraw();
    try {
      await fn();
    } catch (e) {
      notify(String(e), 'error');
    }
    O.busy = false;
    follow();
    redraw();
  };
  if (what === 'link') return run(async () => void (O.status = await invoke<Status>('online_link')));
  if (what === 'reopen' && s?.linking) return void openUrl(s.linking.url);
  if (what === 'cancel') return run(async () => void (O.status = await invoke<Status>('online_link_cancel')));
  if (what === 'unlink') return run(async () => {
    O.status = await invoke<Status>('online_unlink');
    O.overview = null;
    O.picked.clear();
    O.replace.clear();
    O.again.clear();
    notify('L’app n’est plus reliée à Iris by Nakiros');
  });
  if (what === 'open' && s) return void openUrl(s.account?.url ?? s.url);
  // Les offres se changent dans l'app en ligne (Réglages › Abonnement).
  if (what === 'offers' && s) return void openUrl(s.account?.url ?? s.url);
  if (what === 'retry') return run(loadOverview);
  if (what === 'close') return run(async () => {
    O.status = await invoke<Status>('online_copy_close');
    await loadOverview();
  });
  if (what === 'copy' && O.overview) {
    const projects = O.overview.projects
      .filter((p) => O.picked.get(p.id) && !p.error)
      .map((p) => {
        const how = p.online ? howOf(p.id) : 'new';
        return { id: p.id, replace: how === 'replace', complete: how === 'add', again: how === 'again' ? [...(O.again.get(p.id) ?? [])] : [] };
      });
    return run(async () => void (O.status = await invoke<Status>('online_copy', { projects })));
  }
}

/** Branche la page ; `isShown` : la section est à l'écran (sinon le suivi ne redessine rien). */
export function initOnline(root: HTMLElement, toast: typeof notify, rerender: () => void, isShown: () => boolean) {
  notify = toast;
  redraw = rerender;
  visible = isShown;
  root.addEventListener('click', (ev) => {
    const how = (ev.target as HTMLElement).closest<HTMLElement>('[data-online-how]');
    if (how) {
      // Dans l'étiquette de la case à cocher : ce clic ne la décoche pas.
      ev.preventDefault();
      const [what, id] = how.dataset.onlineHow!.split('|') as [How, string];
      if (what === 'replace') O.replace.add(id);
      else O.replace.delete(id);
      if (what === 'again') O.again.set(id, O.again.get(id) ?? new Set());
      else O.again.delete(id);
      return redraw();
    }
    const film = (ev.target as HTMLElement).closest<HTMLElement>('[data-online-film]');
    if (film) {
      ev.preventDefault();
      const [id, which] = film.dataset.onlineFilm!.split('|') as [string, string];
      const set = O.again.get(id) ?? new Set<string>();
      if (!set.delete(which)) set.add(which);
      O.again.set(id, set);
      return redraw();
    }
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-online]');
    if (!b || (b as HTMLButtonElement).disabled) return;
    ev.preventDefault();
    void act(b.dataset.online!);
  });
  root.addEventListener('change', (ev) => {
    const box = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-online-pick]');
    if (!box) return;
    O.picked.set(box.dataset.onlinePick!, box.checked);
    redraw();
  });
}
