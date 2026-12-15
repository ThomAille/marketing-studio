import { api, type CommentSettings, type Health, type LanguageForm, type Project, type StudioForm } from './api';
import { accountOf, appReady, connectControl, connectionOf, DIRECT, isDirect, LABEL, MODE_NOTE, MODES, type DirectNetwork } from './direct';
import { patchProjectForm } from './editor';
import { esc, languageLabel } from './format';
import { icon } from './icons';
import { ALL_NETWORKS, byHand, MANUAL_NETWORKS } from './kinds';
import { currentLanguage, forgetLanguageForm } from './languages';
import { app, rerender } from './state';

/**
 * « Où et comment ça part », en tête des Réglages du projet (maquette « La messagère ») : chaque réseau
 * du projet, son adresse, son compte relié (Connecter, Déconnecter) et son mode ; puis le compte de
 * publication et la règle des coulisses. Seule l'app de chaque réseau se branche une fois pour tout le
 * studio, dans Réglages › Apps des réseaux : les Réglages globaux ne touchent à aucun projet.
 */

/** Réseaux qu'un projet peut choisir : ceux où l'app publie elle-même, puis ceux où elle prépare seulement. */
const CHOICES = [
  ...ALL_NETWORKS.filter((n) => isDirect(n.id)),
  ...ALL_NETWORKS.filter((n) => !isDirect(n.id) && !MANUAL_NETWORKS.has(n.id)),
];
const labelOf = (id: string) => ALL_NETWORKS.find((n) => n.id === id)?.label ?? id;
export const SHORT: Record<string, string> = { youtube: 'YT', instagram: 'IG', tiktok: 'TT', linkedin: 'IN', x: 'X', facebook: 'FB', threads: 'TH', bluesky: 'BS' };
const HINT: Record<string, string> = {
  tiktok: '@compte ou https://www.tiktok.com/@…',
  instagram: '@compte ou https://www.instagram.com/…',
  youtube: '@chaîne ou https://www.youtube.com/@…',
  x: '@compte ou https://x.com/…',
  linkedin: 'https://www.linkedin.com/in/…',
  facebook: 'https://www.facebook.com/…',
  threads: '@compte ou https://www.threads.net/@…',
  bluesky: '@compte.bsky.social',
};
/** Réseaux où l'app peut déposer un brouillon à finir dans l'app du réseau. */
const DRAFTABLE = new Set(['youtube', 'instagram']);

type Mode = 'auto' | 'review' | 'draft' | 'hand';
const MODE_LIST: { id: Mode; label: string; who: 'iris' | 'you' }[] = [
  { id: 'auto', label: 'Iris publie seule', who: 'iris' },
  { id: 'review', label: 'Iris publie après ton accord', who: 'iris' },
  { id: 'draft', label: 'Iris prépare, tu finis dans l’app', who: 'you' },
  { id: 'hand', label: 'Tu postes toi-même', who: 'you' },
];

const N = {
  form: null as LanguageForm | null,
  formFor: '',
  loading: '',
  adding: false,
  /** Réglages du studio : la règle des coulisses, qui envoie leurs posts sur le compte du studio. */
  studio: null as StudioForm | null,
  /** Connexions faites avant les commentaires, à refaire pour les lire et y répondre. */
  reconnect: [] as CommentSettings['reconnect'],
  /** État de l'app pour lequel `reconnect` a été relu : une connexion refaite le change. */
  reconnectFor: null as Health | null,
};
let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let refreshApp: () => Promise<void> = async () => {};

const keyOf = (id: string, lang: string) => `${id}|${lang}`;
const accountFor = (p: Project, f: LanguageForm) => (f.ownAccount ? f.profile : f.studioProfile) || p.id;
const listFr = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs.at(-1)}`);
const onPage = () => app.route.view === 'project' && app.route.page === 'settings';
const current = () => (app.route.view === 'project' ? app.projects.find((x) => x.id === (app.route as { id: string }).id) : undefined);

async function ensure(id: string, lang: string) {
  const k = keyOf(id, lang);
  if ((N.formFor === k && N.form) || N.loading === k) return;
  N.loading = k;
  try {
    const [form, studio] = await Promise.all([api.languageForm(id, lang), api.studioForm()]);
    N.form = form;
    N.formFor = k;
    N.studio = studio;
  } catch (e) {
    notify(String(e), 'error');
    return; // pas de nouvel essai en boucle : la prochaine visite réessaie
  } finally {
    if (N.loading === k) N.loading = '';
  }
  rerender();
}

/** Les autres projets qui publient avec ce compte : ils partagent ses connexions. */
function sharers(p: Project, account: string) {
  return app.projects
    .filter((q) => q.id !== p.id && (q.languages.length ? q.languages.map((l) => l.account || accountOf(q)) : [accountOf(q)]).includes(account))
    .map((q) => q.name);
}

/** Réseaux à relier pour ce projet. Un projet publié à la main n'en a aucun. */
export function toConnect(p: Project, h: Health | null) {
  if (!h || byHand(p)) return 0;
  const langs = p.languages.length ? p.languages.filter((l) => l.active || l.main) : [null];
  let missing = 0;
  for (const l of langs) {
    for (const n of l?.platforms.length ? l.platforms : p.platforms) {
      if (isDirect(n) && !connectionOf(h, n, l?.account || accountOf(p))) missing++;
    }
  }
  return missing;
}

/** Apps de réseau pas encore branchées alors qu'un projet en a besoin pour publier (pastille de Réglages › Apps des réseaux). */
export function appsToSetUp(h: Health | null) {
  if (!h) return 0;
  const used = new Set(app.projects.filter((p) => !byHand(p)).flatMap((p) => [...p.platforms, ...p.languages.flatMap((l) => l.platforms)]));
  return DIRECT.filter((n) => used.has(n) && !appReady(h, n)).length;
}

/** Le mode d'un réseau : le choix « qui valide » du projet, et pour YouTube et Instagram le brouillon. */
function modeOf(p: Project, n: string): Mode {
  if (byHand(p) || !isDirect(n)) return 'hand';
  if (n === 'tiktok' || (DRAFTABLE.has(n) && p.publishModes?.[n] === 'draft')) return 'draft';
  return p.validation === 'auto' ? 'auto' : 'review';
}

/** Pourquoi un mode n'est pas possible sur ce réseau (null : il l'est). */
function lockOf(n: string, m: Mode): string | null {
  if (m === 'hand') return null;
  if (!isDirect(n)) return `L’app ne publie pas sur ${labelOf(n)} : Iris prépare, tu postes.`;
  if (m === 'draft') return DRAFTABLE.has(n) || n === 'tiktok' ? null : `${LABEL[n]} n’a pas de brouillon à finir dans son app.`;
  if (n === 'tiktok') return MODES.tiktok.find((x) => x.id === 'auto')?.locked ?? 'Pas encore possible sur TikTok.';
  return null;
}

function helpOf(n: string, m: Mode) {
  const net = isDirect(n) ? MODE_NOTE[n as DirectNetwork] : {};
  const how = n === 'x' ? net.browser : net.auto;
  if (m === 'hand') return 'Iris prépare texte et images. Tu copies, tu colles, tu publies.';
  if (m === 'draft') return net.draft ?? 'Le brouillon arrive dans l’app du réseau. Tu choisis le son et tu publies.';
  if (m === 'review') return `Tu valides chaque post une fois, puis il part seul à l’heure.${how ? ` ${how}` : ''}`;
  return `À l’heure prévue, sans rien te demander.${how ? ` ${how}` : ''}`;
}

function row(p: Project, f: LanguageForm, h: Health, n: string) {
  const mode = modeOf(p, n);
  const account = accountFor(p, f);
  const c = isDirect(n) ? connectionOf(h, n, account) : null;
  const social = f.socials.find((s) => s.platform === n)?.profile ?? '';
  const you = MODE_LIST.find((m) => m.id === mode)?.who === 'you';
  // Le compte se relie ici ; deux projets qui partagent un compte partagent sa connexion.
  const shared = sharers(p, account);
  const again = !!c && N.reconnect.some((r) => r.network === n && r.account === account);
  const link = !isDirect(n) || mode === 'hand'
    ? ''
    : c || appReady(h, n)
      ? `<div class="mr-conn">${connectControl(h, n, account, n === 'x' ? social : undefined)}${again ? `<span class="chip warn" title="Sa connexion date d’avant les commentaires : Déconnecter puis Connecter, pour qu’Iris les lise et y réponde">à reconnecter pour les commentaires</span>` : ''}${shared.length ? `<span class="mr-shared">compte partagé avec ${esc(listFr(shared))}</span>` : ''}</div>`
      : `<div class="mr-conn"><button type="button" class="link-btn mr-link" data-settings-section="networks">${icon('link', 12)} Branche d’abord l’app ${esc(LABEL[n])} : Réglages › Apps des réseaux</button></div>`;
  const modes = MODE_LIST.map((m) => {
    const lock = lockOf(n, m.id);
    return `<button type="button" class="mode ${m.id === mode ? 'on' : ''} ${lock ? 'off' : ''}" ${lock ? `title="${esc(lock)}" aria-disabled="true"` : `data-pmode="${esc(n)}|${m.id}"`} aria-pressed="${m.id === mode}">
      ${m.who === 'iris' ? '<span class="blob"></span>' : icon('hand', 13)}${esc(m.label)}</button>`;
  }).join('');
  return `<div class="card mode-row">
    <span class="net-big ${you ? 'you' : ''}"><i></i>${esc(SHORT[n] ?? n.slice(0, 2).toUpperCase())}</span>
    <div class="grow"><b>${esc(labelOf(n))}</b>
      <span class="mr-sub"><input class="mr-addr" data-pnet-social="${esc(n)}" value="${esc(social)}" placeholder="${esc(HINT[n] ?? 'Adresse du compte')}" size="${Math.max(10, (social || HINT[n] || 'Adresse du compte').length)}" aria-label="Adresse du compte ${esc(labelOf(n))}" /></span>${link}</div>
    <button type="button" class="ghost icon-btn" data-pnet-remove="${esc(n)}" title="Ne plus publier sur ${esc(labelOf(n))}" aria-label="Ne plus publier sur ${esc(labelOf(n))}">${icon('x', 14)}</button>
    <div class="modes" role="group" aria-label="Qui publie sur ${esc(labelOf(n))}">${modes}</div>
    <p class="mode-help">${esc(helpOf(n, mode))}</p>
  </div>`;
}

/** « Où et comment ça part » : un réseau par carte, son adresse et son mode. */
export function networksSection(p: Project) {
  const lang = currentLanguage(p);
  const h = app.health;
  const other = p.languages.length > 1 ? `<p>en ${esc(languageLabel(lang))}</p>` : '';
  const head = `<div class="sec-head"><h2>Où et comment ça part</h2>${other}</div>`;
  const f = N.formFor === keyOf(p.id, lang) ? N.form : null;
  if (!f || !h) {
    void ensure(p.id, lang);
    return `<section class="rsec">${head}<p class="muted">Chargement…</p></section>`;
  }
  if (N.reconnectFor !== h) {
    N.reconnectFor = h;
    void api.commentSettings().then((c) => {
      N.reconnect = c.reconnect;
      if (onPage()) rerender();
    }, () => {});
  }
  const lv = p.languages.find((l) => l.lang === lang);
  const paused = lv ? !lv.active : !p.active;
  const pause = paused && !byHand(p)
    ? `<div class="notice-row"><span class="who-chip you">${icon('pause', 11)}En pause</span><span>${lv && !lv.main ? `${esc(languageLabel(lang))} est en pause` : `${esc(p.name)} est en pause`} : rien ne part tout seul, même les posts validés.</span><button type="button" class="small" data-pnet-activate>Activer</button></div>`
    : '';
  const chosen = CHOICES.filter((n) => f.platforms.includes(n.id));
  const rest = CHOICES.filter((n) => !f.platforms.includes(n.id));
  const add = !rest.length
    ? ''
    : N.adding || !chosen.length
      ? `<div class="pnet-add"><span class="muted">${chosen.length ? 'Publier aussi sur' : 'Ce projet ne publie encore sur aucun réseau. Choisis-en un :'}</span>${rest
          .map((n) => `<button type="button" class="chip-btn" data-pnet-add="${n.id}">${icon('plus', 12)} ${esc(n.label)}</button>`)
          .join('')}</div>`
      : `<button type="button" class="ghost" data-pnet-adding>${icon('plus', 15)} Ajouter un réseau</button>`;
  const note = chosen.length > 1 && !byHand(p)
    ? '<p class="mode-note">« Seule », « après ton accord » et « tu postes toi-même » valent pour tout le projet : un post validé part sur tous ses réseaux à la fois.</p>'
    : '';
  return `<section class="rsec">${head}${pause}${chosen.map((n) => row(p, f, h, n.id)).join('')}${note}${add}</section>`;
}

/** Le compte avec lequel le projet publie : celui du studio, ou un compte à part (ses propres connexions). */
export function accountSection(p: Project) {
  const f = N.formFor === keyOf(p.id, currentLanguage(p)) ? N.form : null;
  if (!f) return '';
  const account = accountFor(p, f);
  const shared = sharers(p, account);
  return `<section class="rsec"><div class="sec-head"><h2>Compte de publication</h2><p>${shared.length ? `partagé avec ${esc(listFr(shared))}` : 'propre à ce projet'}</p></div>
    <div class="card pad pnet-account">
      <p class="muted">Les connexions sont rangées par compte : deux projets qui partagent un compte partagent ses connexions. Un compte à part permet de relier d’autres comptes aux mêmes réseaux.</p>
      <div class="choice">
        <label class="check"><input type="radio" name="pnet-account" value="studio" ${f.ownAccount ? '' : 'checked'} /> Compte du studio${f.studioProfile ? ` (${esc(f.studioProfile)})` : ''}</label>
        <label class="check"><input type="radio" name="pnet-account" value="own" ${f.ownAccount ? 'checked' : ''} /> Compte à part :</label>
        <input data-pnet-profile value="${esc(f.ownAccount ? (f.profile ?? '') : '')}" placeholder="identifiant (ex. ${esc(p.id)})" />
        <button type="button" class="small" data-pnet-account>Enregistrer</button>
      </div>
      ${coulissesRule()}
    </div></section>`;
}

/** Les posts « coulisses » de tous les projets sur le compte du studio : règle commune, réglée depuis n'importe quel projet. */
function coulissesRule() {
  const studio = N.studio;
  if (!studio?.studioProfile) return '';
  const on = studio.studioPillars.includes('coulisses');
  return `<label class="check pnet-coulisses"><input type="checkbox" data-pnet-coulisses ${on ? 'checked' : ''} />
    Les posts « coulisses » partent sur le compte du studio (${esc(studio.studioProfile)}), pour tous les projets</label>`;
}

/** Allume ou coupe la règle des coulisses (réglages du studio relus à l'instant, pour ne rien écraser). */
async function setCoulisses(on: boolean) {
  try {
    const f = await api.studioForm();
    f.studioPillars = on ? [...new Set([...f.studioPillars, 'coulisses'])] : f.studioPillars.filter((x) => x !== 'coulisses');
    await api.studioSave(f);
    N.studio = f;
    notify(on ? 'Les posts « coulisses » partent sur le compte du studio' : 'Les posts « coulisses » partent sur le compte de leur projet');
    await refreshApp();
  } catch (e) {
    notify(String(e), 'error');
  }
}

/** Change le formulaire de la langue relu à l'instant (pour ne rien écraser), puis l'enregistre. */
async function save(p: Project, lang: string, change: (f: LanguageForm) => void, message: string) {
  try {
    const f = await api.languageForm(p.id, lang);
    change(f);
    await api.languageSave(p.id, f);
    forgetLanguageForm(p.id);
    N.form = f;
    N.formFor = keyOf(p.id, lang);
    notify(message);
    await refreshApp();
  } catch (e) {
    notify(String(e), 'error');
  }
}

/** Qui valide, pour tout le projet : relu puis enregistré, et reporté dans le formulaire ouvert plus bas. */
async function setValidation(p: Project, v: Project['validation']) {
  const form = await api.projectForm(p.id);
  form.validation = v;
  await api.projectSave(form);
  patchProjectForm(p.id, (x) => (x.validation = v));
}

async function setMode(p: Project, n: string, m: Mode) {
  if (modeOf(p, n) === m || lockOf(n, m)) return;
  const validation: Project['validation'] = m === 'hand' ? 'hand' : m === 'auto' ? 'auto' : m === 'review' ? 'me' : p.validation === 'hand' ? 'me' : p.validation;
  try {
    if (DRAFTABLE.has(n) && m !== 'hand') {
      const pm = m === 'draft' ? 'draft' : 'auto';
      if ((p.publishModes?.[n] ?? 'auto') !== pm) await api.projectPublishMode(p.id, n, pm);
    }
    if (validation !== p.validation) await setValidation(p, validation);
    notify(
      m === 'hand' ? `${p.name} : tu postes toi-même, sur tous ses réseaux. Iris prépare, rien ne part seul.`
      : m === 'draft' ? `${labelOf(n)} : Iris prépare, tu finis dans l’app, à partir des prochains posts programmés`
      : m === 'auto' ? `${p.name} : Iris publie seule, à l’heure prévue`
      : `${p.name} : Iris publie après ton accord`,
    );
    await refreshApp();
  } catch (e) {
    notify(String(e), 'error');
  }
}

export function initNetworksPage(toast: typeof notify, refresh: () => Promise<void>) {
  notify = toast;
  refreshApp = refresh;
  document.addEventListener('click', async (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLElement;
    const p = current();
    if (!p) return;
    const lang = currentLanguage(p);
    if (t.closest('[data-pnet-adding]')) {
      N.adding = true;
      rerender();
      return;
    }
    const add = t.closest<HTMLElement>('[data-pnet-add]')?.dataset.pnetAdd;
    if (add) {
      N.adding = false;
      await save(p, lang, (f) => (f.platforms = [...f.platforms.filter((x) => x !== add), add]), `${labelOf(add)} ajouté${isDirect(add) && !byHand(p) ? ' : relie son compte sur sa ligne' : ''}`);
      return;
    }
    const remove = t.closest<HTMLElement>('[data-pnet-remove]')?.dataset.pnetRemove;
    if (remove) {
      await save(p, lang, (f) => (f.platforms = f.platforms.filter((x) => x !== remove)), `${p.name} ne publie plus sur ${labelOf(remove)}. Sa connexion reste, au cas où tu le remettrais.`);
      return;
    }
    const mode = t.closest<HTMLElement>('[data-pmode]')?.dataset.pmode;
    if (mode) {
      const [net, m] = mode.split('|');
      await setMode(p, net, m as Mode);
      return;
    }
    if (t.closest('[data-pnet-activate]')) {
      try {
        await api.languageActive(p.id, lang, true);
        forgetLanguageForm(p.id);
        notify(`${p.languages.length > 1 ? languageLabel(lang) : p.name} : actif, les posts validés partiront à leur heure`);
        await refreshApp();
      } catch (e) {
        notify(String(e), 'error');
      }
      return;
    }
    if (t.closest('[data-pnet-account]')) {
      const own = document.querySelector<HTMLInputElement>('input[name="pnet-account"]:checked')?.value === 'own';
      const profile = document.querySelector<HTMLInputElement>('[data-pnet-profile]')?.value.trim() || null;
      if (own && !profile) {
        notify('Donne un identifiant au compte à part (ex. le nom du projet)', 'error');
        return;
      }
      await save(p, lang, (f) => {
        f.ownAccount = own;
        if (own) f.profile = profile;
      }, own ? `${p.name} publie maintenant avec le compte « ${profile} » : relie ses réseaux ci-dessus` : `${p.name} publie avec le compte du studio`);
    }
  });
  document.addEventListener('change', async (ev) => {
    if (!onPage()) return;
    const rule = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-pnet-coulisses]');
    if (rule) {
      await setCoulisses(rule.checked);
      return;
    }
    const box = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-pnet-social]');
    const p = current();
    if (!box || !p) return;
    const net = box.dataset.pnetSocial!;
    const value = box.value.trim();
    await save(p, currentLanguage(p), (f) => {
      f.socials = [...f.socials.filter((s) => s.platform !== net), ...(value ? [{ platform: net, profile: value }] : [])];
    }, `Adresse ${labelOf(net)} enregistrée`);
  });
}
