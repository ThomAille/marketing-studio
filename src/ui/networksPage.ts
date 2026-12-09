import { api, type Health, type LanguageForm, type Project } from './api';
import {
  accountOf, appForm, appReady, connectControl, connectionOf, isDirect, KEY, LABEL, MODE_NOTE, MODES, modeOf, networkUses,
  notLinked, ROUTE, savedMessage, STEPS, type DirectNetwork,
} from './direct';
import { esc, languageLabel } from './format';
import { icon } from './icons';
import { ALL_NETWORKS, byHand, MANUAL_NETWORKS } from './kinds';
import { forgetLanguageForm } from './languages';
import { app, rerender } from './state';

/**
 * Page Réseaux d'un projet : où il publie, avec quel compte, la connexion de chaque réseau et son
 * mode. L'app d'un réseau (identifiants du développeur) reste commune à tous les projets du Mac.
 */

/** Réseaux qu'un projet peut choisir : ceux où l'app publie elle-même, puis ceux où elle prépare seulement. */
const CHOICES = [
  ...ALL_NETWORKS.filter((n) => isDirect(n.id)),
  ...ALL_NETWORKS.filter((n) => !isDirect(n.id) && !MANUAL_NETWORKS.has(n.id)),
];
const labelOf = (id: string) => ALL_NETWORKS.find((n) => n.id === id)?.label ?? id;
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
const DRAFTABLE = new Set(['youtube', 'instagram']);

const N = { tab: new Map<string, string>(), form: null as LanguageForm | null, formFor: '', loading: '' };
let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let refreshApp: () => Promise<void> = async () => {};

const keyOf = (id: string, lang: string) => `${id}|${lang}`;
const langOf = (p: Project) => {
  const t = N.tab.get(p.id);
  return t && p.languages.some((x) => x.lang === t) ? t : p.language;
};
const accountFor = (p: Project, f: LanguageForm) => (f.ownAccount ? f.profile : f.studioProfile) || p.id;
const listFr = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} et ${xs.at(-1)}`);
const onPage = () => app.route.view === 'project' && app.route.page === 'networks';
const current = () => (app.route.view === 'project' ? app.projects.find((x) => x.id === (app.route as { id: string }).id) : undefined);

async function ensure(id: string, lang: string) {
  const k = keyOf(id, lang);
  if ((N.formFor === k && N.form) || N.loading === k) return;
  N.loading = k;
  try {
    N.form = await api.languageForm(id, lang);
    N.formFor = k;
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

/** Réseaux à connecter dans ce projet (pastille du menu). Un projet publié à la main n'en a aucun. */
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

function directCard(p: Project, f: LanguageForm, h: Health, n: DirectNetwork) {
  const account = accountFor(p, f);
  const c = connectionOf(h, n, account);
  const ready = appReady(h, n);
  const hand = byHand(p);
  const social = f.socials.find((s) => s.platform === n)?.profile ?? '';
  const [state, tone] = hand
    ? ['Publié par toi', 'off']
    : !ready
      ? ['App à configurer', 'warn']
      : c
        ? [n === 'x' ? 'Activé' : 'Connecté', 'ok']
        : [n === 'x' ? 'À activer' : 'À connecter', 'warn'];
  const others = (networkUses(n, h, app.projects, null).find((u) => u.account === account)?.users ?? []).filter((u) => u.id !== p.id).map((u) => u.name);
  const note = c
    ? others.length ? `Même compte que ${esc(listFr(others))} : cette connexion vaut aussi pour ${others.length > 1 ? 'eux' : 'lui'}.` : ''
    : hand
      ? 'Facultatif : tu publies toi-même ce projet.'
      : ready
        ? notLinked(n, h.apiKey)
        : `Configure d’abord l’app ${LABEL[n]} sur ce Mac, juste en dessous : une fois pour tous tes projets.`;
  const mode = DRAFTABLE.has(n) ? (p.publishModes?.[n] ?? 'auto') : modeOf(n, {});
  const segs = MODES[n]
    .map(
      (m) =>
        `<button type="button" class="seg ${m.id === mode ? 'on' : ''}" ${m.locked ? `disabled title="${esc(m.locked)}"` : `data-pmode="${n}|${m.id}"`} aria-pressed="${m.id === mode}">${esc(m.label)}</button>`,
    )
    .join('');
  // X n'a pas d'app à configurer, mais une extension à mettre en place tant qu'il n'est pas activé.
  const setup = !ready
    ? `<details class="net-setup" open><summary>Mise en place de l’app ${LABEL[n]} (une fois sur ce Mac, pour tous tes projets)</summary>${STEPS[n]}<div class="net-app">${appForm(h, n)}</div></details>`
    : n === 'x' && !c
      ? `<details class="net-setup"><summary>Mise en place dans le navigateur</summary>${STEPS.x}</details>`
      : '';
  return `
  <section class="net-card" aria-label="${LABEL[n]}">
    <div class="net-head">
      <span class="net-key">${KEY[n]}</span>
      <span class="net-title"><strong>${LABEL[n]}</strong><span>${ROUTE[n]}</span></span>
      <span class="net-state ${tone}"><i></i>${state}</span>
    </div>
    <div class="accts"><div class="acct">
      <span class="acct-text"><span class="acct-name">Compte <code>${esc(account)}</code></span>${note ? `<span class="${c || hand ? 'acct-who' : 'acct-note'}">${note}</span>` : ''}</span>
      <span class="acct-ctl">${ready ? connectControl(h, n, account, n === 'x' ? social : undefined) : ''}</span>
    </div></div>
    ${hand ? '' : `<div class="net-mode"><div class="segs" role="group" aria-label="Mode de publication ${LABEL[n]}">${segs}</div><span>${MODE_NOTE[n][mode] ?? ''}</span></div>`}
    <label class="pnet-link">Adresse du compte<input type="text" data-pnet-social="${n}" value="${esc(social)}" placeholder="${esc(HINT[n] ?? '')}" /></label>
    ${setup}
    <div class="pnet-foot"><button type="button" class="ghost small" data-pnet-remove="${n}">Ne plus publier sur ${LABEL[n]}</button></div>
  </section>`;
}

/** Un réseau où l'app ne publie pas elle-même : elle prépare le post, l'utilisateur le publie. */
function manualCard(f: LanguageForm, h: Health, id: string) {
  const label = labelOf(id);
  const social = f.socials.find((s) => s.platform === id)?.profile ?? '';
  return `
  <section class="net-card" aria-label="${esc(label)}">
    <div class="net-head">
      <span class="net-key">${esc(id.slice(0, 2).toUpperCase())}</span>
      <span class="net-title"><strong>${esc(label)}</strong><span>Préparé par l’app, publié par toi</span></span>
      <span class="net-state off"><i></i>À la main</span>
    </div>
    <p class="muted net-empty">L’app ne s’y connecte pas : chaque post t’attend prêt à coller${h.apiKey ? ', sauf si ton compte Upload-Post a ce réseau' : ''}.</p>
    <label class="pnet-link">Adresse du compte<input type="text" data-pnet-social="${esc(id)}" value="${esc(social)}" placeholder="${esc(HINT[id] ?? 'https://…')}" /></label>
    <div class="pnet-foot"><button type="button" class="ghost small" data-pnet-remove="${esc(id)}">Ne plus publier sur ${esc(label)}</button></div>
  </section>`;
}

function accountBlock(p: Project, f: LanguageForm) {
  const account = accountFor(p, f);
  const shared = sharers(p, account);
  return `<details class="card pnet-account">
    <summary><span>Compte <code>${esc(account)}</code></span><span class="muted">${shared.length ? `partagé avec ${esc(listFr(shared))}` : 'propre à ce projet'}</span></summary>
    <p class="hint">Les connexions sont rangées par compte : deux projets qui partagent un compte partagent ses connexions. Un compte à part permet de relier d’autres comptes aux mêmes réseaux.</p>
    <div class="choice">
      <label class="check"><input type="radio" name="pnet-account" value="studio" ${f.ownAccount ? '' : 'checked'} /> Compte du studio${f.studioProfile ? ` (${esc(f.studioProfile)})` : ''}</label>
      <label class="check"><input type="radio" name="pnet-account" value="own" ${f.ownAccount ? 'checked' : ''} /> Compte à part :</label>
      <input data-pnet-profile value="${esc(f.ownAccount ? (f.profile ?? '') : '')}" placeholder="identifiant (ex. ${esc(p.id)})" />
      <button type="button" class="small" data-pnet-account>Enregistrer</button>
    </div>
  </details>`;
}

export function networksPage(p: Project) {
  const lang = langOf(p);
  const h = app.health;
  const head = `<header class="page-head"><div><p class="eyebrow">${esc(p.name)}</p><h1>Réseaux</h1>
    <p class="lead">Où ${esc(p.name)} publie, avec quel compte, et comment. Chaque réseau se connecte ici ; l’app d’un réseau, elle, se configure une seule fois sur ce Mac, pour tous tes projets.</p></div></header>`;
  const tabs =
    p.languages.length > 1
      ? `<nav class="tabs" aria-label="Langues">${p.languages
          .map((l) => `<button class="tab ${l.lang === lang ? 'on' : ''}" data-pnet-lang="${esc(l.lang)}">${esc(languageLabel(l.lang))}${l.active ? '' : ' · en pause'}</button>`)
          .join('')}</nav>`
      : '';
  const wrap = (body: string) => `<div class="page settings-page pnet-page" style="--project:${esc(p.color)}">${head}${tabs}${body}</div>`;
  const f = N.formFor === keyOf(p.id, lang) ? N.form : null;
  if (!f || !h) {
    void ensure(p.id, lang);
    return wrap('<p class="muted">Chargement…</p>');
  }
  const lv = p.languages.find((l) => l.lang === lang);
  const main = !lv || lv.main;
  const paused = lv ? !lv.active : !p.active;
  const banners = [
    paused && !byHand(p)
      ? `<div class="alert-row todo"><span class="dot"></span><div class="alert-text">${main ? 'Projet en pause' : `${esc(languageLabel(lang))} en pause`} : l’app ne publie rien toute seule, même les posts validés. Ils restent à publier toi-même.</div><button class="primary small" data-pnet-activate>Activer</button></div>`
      : '',
    byHand(p)
      ? `<div class="alert-row"><span class="dot"></span><div class="alert-text">Tu publies toi-même ce projet : l’app prépare chaque post, tu le colles. Les connexions ne servent que si l’app publie à ta place.</div><button class="small" data-page="settings">Changer dans Réglages du projet</button></div>`
      : '',
  ].join('');
  const chosen = CHOICES.filter((n) => f.platforms.includes(n.id));
  const cards = chosen.map((n) => (isDirect(n.id) ? directCard(p, f, h, n.id) : manualCard(f, h, n.id))).join('');
  const rest = CHOICES.filter((n) => !f.platforms.includes(n.id));
  const add = rest.length
    ? `<div class="pnet-add"><span class="muted">${chosen.length ? 'Publier aussi sur' : 'Ce projet ne publie encore sur aucun réseau. Choisis-en un :'}</span>${rest
        .map((n) => `<button type="button" class="chip" data-pnet-add="${n.id}">${icon('plus', 12)} ${esc(n.label)}</button>`)
        .join('')}</div>`
    : '';
  return wrap(`${banners}${accountBlock(p, f)}${cards ? `<div class="net-grid">${cards}</div>` : ''}${add}`);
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

export function initNetworksPage(toast: typeof notify, refresh: () => Promise<void>) {
  notify = toast;
  refreshApp = refresh;
  document.addEventListener('click', async (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLElement;
    const p = current();
    if (!p) return;
    const lang = langOf(p);
    const tab = t.closest<HTMLElement>('[data-pnet-lang]');
    if (tab) {
      N.tab.set(p.id, tab.dataset.pnetLang!);
      rerender();
      return;
    }
    const add = t.closest<HTMLElement>('[data-pnet-add]')?.dataset.pnetAdd;
    if (add) {
      await save(p, lang, (f) => (f.platforms = [...f.platforms.filter((x) => x !== add), add]), `${labelOf(add)} ajouté${isDirect(add) ? ' : connecte-le sur sa carte' : ''}`);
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
      if ((p.publishModes?.[net] ?? 'auto') === m) return;
      try {
        await api.projectPublishMode(p.id, net, m);
        notify(`${labelOf(net)} : ${m === 'draft' ? 'brouillon' : 'publié par l’app'} pour ${p.name}, à partir des prochains posts programmés`);
        await refreshApp();
      } catch (e) {
        notify(String(e), 'error');
      }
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
      }, own ? `${p.name} publie maintenant avec le compte « ${profile} » : connecte ses réseaux` : `${p.name} publie avec le compte du studio`);
    }
  });
  document.addEventListener('change', async (ev) => {
    if (!onPage()) return;
    const box = (ev.target as HTMLElement).closest<HTMLInputElement>('[data-pnet-social]');
    const p = current();
    if (!box || !p) return;
    const net = box.dataset.pnetSocial!;
    const value = box.value.trim();
    await save(p, langOf(p), (f) => {
      f.socials = [...f.socials.filter((s) => s.platform !== net), ...(value ? [{ platform: net, profile: value }] : [])];
    }, `Adresse ${labelOf(net)} enregistrée`);
  });
  // Identifiants d'une app de réseau, enregistrés depuis la page du projet (ils valent pour tout le Mac).
  document.addEventListener('submit', async (ev) => {
    const form = ev.target as HTMLFormElement;
    if (!onPage() || form.dataset.settings !== 'direct-app' || !form.closest('#view-project')) return;
    ev.preventDefault();
    const network = form.dataset.network as DirectNetwork;
    const data = new FormData(form);
    const field = (name: string) => ((data.get(name) as string | null) ?? '').trim();
    try {
      await api.saveDirectApp(network, field('id'), field('secret'), field('redirect'), field('config'));
      await refreshApp();
      notify(savedMessage(app.health, network));
    } catch (e) {
      notify(String(e), 'error');
    }
  });
}
