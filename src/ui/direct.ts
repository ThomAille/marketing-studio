import { api, type Connection, type Health, type Project } from './api';
import { esc } from './format';
import { icon } from './icons';

/**
 * Publication sans Upload-Post : YouTube (programmé chez YouTube), TikTok (brouillon le jour J),
 * Instagram (publié par l'app à l'heure prévue), LinkedIn (posts validés, publiés par l'app à leur
 * heure) et X (publié par Claude dans Chrome).
 */
export type DirectNetwork = 'youtube' | 'tiktok' | 'instagram' | 'linkedin' | 'x';
export const DIRECT: DirectNetwork[] = ['youtube', 'tiktok', 'instagram', 'linkedin', 'x'];
export const isDirect = (id: string): id is DirectNetwork => (DIRECT as string[]).includes(id);

export const LABEL: Record<DirectNetwork, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', linkedin: 'LinkedIn', x: 'X' };
/** Réseaux dont l'app a besoin d'une adresse de retour https (page de connexion du site). */
const NEEDS_REDIRECT = new Set<DirectNetwork>(['instagram', 'linkedin']);
/** LinkedIn : la connexion dure 60 jours ; l'app prévient une semaine avant. */
const RENEW_MS = 7 * 86_400_000;

/** Compte qui publie pour ce projet : le même identifiant que chez Upload-Post, sinon celui du jeu. */
export const accountOf = (p: Pick<Project, 'id' | 'profile'>) => p.profile || p.id;

export const connectionOf = (h: Health | null, network: string, account: string): Connection | null =>
  h?.direct.connections[network]?.[account] ?? null;

/** L'app du réseau est configurée (X n'en a pas besoin : il passe par Chrome). */
export const appReady = (h: Health | null, network: DirectNetwork) => {
  if (!h) return false;
  if (network === 'youtube') return h.direct.youtubeApp;
  if (network === 'tiktok') return h.direct.tiktokApp;
  if (network === 'instagram') return h.direct.instagramApp;
  if (network === 'linkedin') return h.direct.linkedinApp;
  return true;
};

let waiting: string | null = null;
let checking: string | null = null;

const handleOf = (value: string | undefined) =>
  (value ?? '').trim().replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, '').replace(/^@/, '').split(/[/?]/)[0];

/** Pastille « connecté » ou bouton « Connecter » pour un compte. Pour X, `handle` pré-remplit l'@. */
export function connectControl(h: Health | null, network: DirectNetwork, account: string, handle?: string) {
  const c = connectionOf(h, network, account);
  const ref = `${network}|${esc(account)}`;
  if (c) {
    const warn =
      network === 'instagram' && !h?.direct.cloudflared
        ? `<span class="chip warn" title="Instagram télécharge la vidéo par ce tunnel : brew install cloudflared">cloudflared manquant</span>`
        : '';
    const left = c.expires ? Date.parse(c.expires) - Date.now() : Infinity;
    const day = c.expires ? new Date(c.expires).toLocaleDateString('fr-FR') : '';
    const expiry = !c.expires
      ? ''
      : network === 'linkedin'
        ? left <= 0
          ? `<span class="chip warn">connexion expirée</span>`
          : `<span class="chip ${left < RENEW_MS ? 'warn' : ''}" title="LinkedIn limite la connexion à 60 jours. Reconnecter avant la fin ne demande qu’un clic.">jusqu’au ${day}</span>`
        : `<span class="chip warn" title="Durée fixée par la configuration de connexion de l’app Meta : choisis « Jamais » pour ne plus avoir à reconnecter">expire le ${day}</span>`;
    const renew =
      network === 'linkedin' && left < RENEW_MS
        ? `<button type="button" class="small" data-connect-direct="${ref}" ${waiting === `${network}|${account}` ? 'disabled' : ''}>${waiting === `${network}|${account}` ? 'En attente du navigateur…' : 'Reconnecter'}</button>`
        : '';
    const test =
      network === 'x'
        ? `<button type="button" class="ghost small" data-check-x="${esc(account)}" ${checking === account ? 'disabled' : ''}>${checking === account ? 'Claude regarde…' : 'Tester'}</button>`
        : '';
    return `<span class="chip ok">${icon('check', 12)} ${esc(c.name)}</span>${warn}${expiry}${renew}${test}
      <button type="button" class="ghost small" data-disconnect-direct="${ref}">${network === 'x' ? 'Désactiver' : 'Déconnecter'}</button>`;
  }
  if (!appReady(h, network)) return '';
  if (network === 'x') {
    return `<input class="x-handle" data-x-handle="${esc(account)}" value="${esc(handleOf(handle) ? `@${handleOf(handle)}` : '')}" placeholder="@compte" />
      <button type="button" class="small" data-connect-direct="${ref}">Activer</button>`;
  }
  const busy = waiting === `${network}|${account}`;
  return `<button type="button" class="small" data-connect-direct="${ref}" ${busy ? 'disabled' : ''}>${busy ? 'En attente du navigateur…' : `Connecter ${LABEL[network]}`}</button>`;
}

const YT_STEPS = `<ol class="steps">
  <li>Ouvre <a href="https://console.cloud.google.com/projectcreate" data-link>Google Cloud</a> avec le compte Google de ta chaîne et crée un projet (« Marketing Studio »).</li>
  <li>Active <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" data-link>YouTube Data API v3</a> dans ce projet.</li>
  <li>Configure l’<a href="https://console.cloud.google.com/apis/credentials/consent" data-link>écran de consentement</a> : type <strong>Externe</strong>, nom de l’app, ton e-mail, et les adresses de <strong>ton</strong> site : page d’accueil qui présente ton usage de l’outil, politique de confidentialité. Puis, dans <em>Audience</em>, clique <strong>Publier l’application</strong> : sinon Google coupe la connexion au bout de 7 jours. À la connexion, Google affichera « Google n’a pas validé cette application » : clique <em>Paramètres avancés › Accéder à Marketing Studio</em>.</li>
  <li>Dans <a href="https://console.cloud.google.com/apis/credentials" data-link>Identifiants</a> : <strong>Créer des identifiants › ID client OAuth</strong>, type <strong>Application de bureau</strong>. Colle l’ID client et le code secret ci-dessous.</li>
  <li>Les vidéos envoyées par un projet Google pas encore audité restent <em>privées</em>. Demande l’audit une fois, avec le <a href="https://support.google.com/youtube/contact/yt_api_form" data-link>formulaire de l’API YouTube</a> (usage interne, ta propre chaîne).</li>
</ol>`;

const TT_STEPS = `<ol class="steps">
  <li>Sur <a href="https://developers.tiktok.com/apps" data-link>TikTok for Developers</a>, connecte-toi et crée une app (nom, icône, catégorie, description). Site, conditions d’utilisation et politique de confidentialité : les pages de <strong>ton</strong> site.</li>
  <li>Ajoute les produits <strong>Login Kit</strong> et <strong>Content Posting API</strong>. Laisse « Direct Post » désactivé : l’app envoie des brouillons.</li>
  <li>Plateforme <strong>Desktop</strong>, adresse de la page de ton site qui présente l’outil. Dans Login Kit › Desktop, adresse de retour (Redirect URI) : <code>http://127.0.0.1:*/callback/</code></li>
  <li>Vérifie que les permissions <code>user.info.basic</code> et <code>video.upload</code> sont demandées.</li>
  <li>Essaie d’abord en <em>Sandbox</em> : ajoute ton compte TikTok comme « target user » et colle la clé de la sandbox ci-dessous. La revue de TikTok ne vient qu’après.</li>
  <li>Colle la <em>Client key</em> et le <em>Client secret</em> ci-dessous.</li>
</ol>`;

const IG_STEPS = `<ol class="steps">
  <li>Passe le compte Instagram du jeu en <strong>compte professionnel</strong> (Créateur ou Entreprise) : Paramètres › Type de compte et outils. Pas besoin de page Facebook.</li>
  <li>Inscris-toi sur <a href="https://developers.facebook.com/async/registration" data-link>Meta for Developers</a>. Meta demande un compte Facebook pour cela (un compte vide suffit).</li>
  <li><a href="https://developers.facebook.com/apps/creation/" data-link>Crée une app</a> avec le cas d’usage <strong>Gérer les messages et le contenu sur Instagram</strong>, rattachée à un <strong>portefeuille business</strong> : sans lui, Meta n’affiche pas la connexion unifiée.</li>
  <li>Dans <em>API setup with Unified login</em>, crée une <strong>configuration de connexion</strong> : jeton <em>System-user access token</em>, expiration <strong>Jamais</strong>, autorisations <code>instagram_basic</code>, <code>instagram_content_publish</code>, <code>instagram_manage_comments</code> et <code>instagram_manage_insights</code> (vues et partages de chaque Reel ; les autres ne servent pas). Note son <em>Configuration ID</em>.</li>
  <li>Dans <em>Facebook Login for Business › Paramètres</em>, URI de redirection OAuth valide : l’adresse https où tu héberges la page <code>site/connexion/index.html</code> du dépôt (ton site, GitHub Pages, Netlify…), par exemple <code>https://ton-site.fr/connexion/</code>.</li>
  <li>Dans <em>Rôles de l’app</em>, ajoute le compte Instagram du jeu comme <strong>Instagram Tester</strong>, puis accepte l’invitation sur instagram.com : Paramètres › Apps et sites web › Invitations de testeur. Pas de revue Meta : l’accès standard suffit pour tes propres comptes.</li>
  <li>Colle ci-dessous l’<em>ID de l’app</em> et sa <em>clé secrète</em> (Paramètres de l’app › Général), le <em>Configuration ID</em> et la même adresse de retour.</li>
  <li>Installe <code>cloudflared</code> dans le Terminal : <code>brew install cloudflared</code>. Instagram télécharge la vidéo depuis ton Mac par ce tunnel, le temps de l’envoi.</li>
</ol>`;

const X_STEPS = `<ol class="steps">
  <li>Installe l’extension <a href="https://claude.ai/chrome" data-link>Claude in Chrome</a> et connecte-la au même compte Claude que Claude Code.</li>
  <li>Dans le navigateur où l’extension est installée, connecte-toi à X avec le compte du projet (ou ajoute-le au sélecteur de comptes de X).</li>
  <li>Dans les réglages de l’extension, autorise <code>x.com</code> : à l’heure du post, personne ne sera là pour cliquer « Autoriser ».</li>
  <li>Active ci-dessous avec l’@ du compte, puis <strong>Tester</strong> : Claude ouvre X et dit quel compte il voit, sans rien publier.</li>
</ol>
<p class="hint warn-text">X interdit d’automatiser son site en dehors de son API payante : le compte peut être limité ou suspendu. Un post par jour à heure fixe reste discret, sans que le risque soit nul.</p>`;

const LI_STEPS = `<ol class="steps">
  <li>Sur <a href="https://www.linkedin.com/developers/apps/new" data-link>LinkedIn Developers</a>, crée une app (« Marketing Studio »). LinkedIn demande de la rattacher à une page LinkedIn : celle de ton studio convient. Politique de confidentialité : la page de <strong>ton</strong> site.</li>
  <li>Onglet <em>Products</em> : ajoute <strong>Share on LinkedIn</strong> (publier en ton nom) et <strong>Sign In with LinkedIn using OpenID Connect</strong> (savoir qui publie). Les deux sont en libre-service.</li>
  <li>Onglet <em>Auth</em>, <em>Authorized redirect URLs for your app</em> : l’adresse https où tu héberges la page <code>site/connexion/index.html</code> du dépôt, la même que pour Instagram (par exemple <code>https://ton-site.fr/connexion/</code>). LinkedIn exige le https et l’adresse exacte.</li>
  <li>Colle ci-dessous le <em>Client ID</em> et le <em>Primary Client Secret</em> (onglet Auth), et l’adresse de retour si elle diffère de celle d’Instagram.</li>
  <li>Clique <strong>Connecter LinkedIn</strong> sur la ligne du compte. La connexion dure 60 jours : l’app te prévient une semaine avant, et reconnecter ne demande qu’un clic.</li>
</ol>
<p class="hint">L’app publie au moment du créneau, une fois le post validé : LinkedIn ne programme pas les posts lui-même. Un carrousel part comme un document PDF, une page par diapositive.</p>`;

export const STEPS: Record<DirectNetwork, string> = { youtube: YT_STEPS, tiktok: TT_STEPS, instagram: IG_STEPS, linkedin: LI_STEPS, x: X_STEPS };

type CardText = { id: string; secret: string; idName: string; secretName: string };

const CARD: Record<DirectNetwork, CardText> = {
  youtube: {
    id: 'ID client (…apps.googleusercontent.com)',
    secret: 'Code secret du client',
    idName: 'ID client',
    secretName: 'Code secret',
  },
  tiktok: {
    id: 'Client key',
    secret: 'Client secret',
    idName: 'Client key',
    secretName: 'Client secret',
  },
  instagram: {
    id: 'ID de l’app Meta',
    secret: 'Clé secrète de l’app Meta',
    idName: 'ID de l’app',
    secretName: 'Clé secrète',
  },
  linkedin: {
    id: 'Client ID',
    secret: 'Primary Client Secret',
    idName: 'Client ID',
    secretName: 'Client Secret',
  },
  x: {
    id: '',
    secret: '',
    idName: '',
    secretName: '',
  },
};

const savedApp = (h: Health | null, network: DirectNetwork) => h?.direct.apps?.[network] ?? { id: null, secret: false, redirect: null, config: null };

/** Message après « Enregistrer » : l'app est prête, ou ce qui manque encore. */
export function savedMessage(h: Health | null, network: DirectNetwork) {
  const a = savedApp(h, network);
  const c = CARD[network];
  const ig = network === 'instagram';
  const back = NEEDS_REDIRECT.has(network);
  const missing = [!a.id && c.idName, !a.secret && c.secretName, ig && !a.config && 'Configuration ID', back && !a.redirect && 'adresse de retour'].filter(Boolean);
  if (!missing.length) return `App ${LABEL[network]} configurée : connecte maintenant les comptes`;
  return `Enregistré. Il manque encore : ${missing.join(', ')}`;
}

/** Identifiants de l'app : ce qui est enregistré, puis le formulaire (replié une fois tout enregistré). */
export function appForm(h: Health, network: DirectNetwork) {
  const c = CARD[network];
  const a = savedApp(h, network);
  const ig = network === 'instagram';
  const back = NEEDS_REDIRECT.has(network);
  const ready = !!(a.id && a.secret && (!back || a.redirect) && (!ig || a.config));
  const chip = (name: string, ok: boolean, hint?: string | null, fem = false) => {
    const e = fem ? 'e' : '';
    return ok
      ? `<span class="chip ok" ${hint ? `title="${esc(hint)}"` : ''}>${icon('check', 12)} ${name} enregistré${e}${hint ? ` · <code>${esc(hint)}</code>` : ''}</span>`
      : `<span class="chip warn">${name} manquant${e}</span>`;
  };
  const igChips = `${ig ? chip('Configuration ID', !!a.config, a.config) : ''}${back ? chip('Adresse de retour', !!a.redirect, a.redirect, true) : ''}`;
  const saved =
    a.id || a.secret || a.redirect || a.config ? `<div class="app-saved">${chip(c.idName, !!a.id, a.id)}${chip(c.secretName, a.secret, null, ig)}${igChips}</div>` : '';
  const form = `<form class="inline${back ? ' app-grid' : ''}" data-settings="direct-app" data-network="${network}">
      <input name="id" autocomplete="off" spellcheck="false" placeholder="${a.id ? `${c.id} · enregistré` : c.id}" />
      <input name="secret" type="password" autocomplete="off" placeholder="${a.secret ? `${c.secret} · enregistré${ig ? 'e' : ''}` : c.secret}" />
      ${ig ? `<input name="config" inputmode="numeric" autocomplete="off" spellcheck="false" placeholder="${a.config ? 'Configuration ID · enregistré' : 'Configuration ID'}" />` : ''}
      ${back ? `<input name="redirect" type="url" autocomplete="off" spellcheck="false" placeholder="${a.redirect ? 'Adresse de retour · enregistrée' : 'Adresse de retour https://ton-site.fr/connexion/'}" />` : ''}
      <button class="small">${ready ? 'Remplacer' : 'Enregistrer'}</button>
    </form>`;
  return ready
    ? `${saved}<details data-open-key="${network}-replace"><summary>Remplacer les identifiants</summary><p class="hint">Ne remplis que ce qui change : un champ laissé vide garde la valeur enregistrée.</p>${form}</details>`
    : `${saved}${form}`;
}

/** Un compte qui publie sur un réseau, et les projets (ou les coulisses) qui le font publier. */
export type NetworkUse = { account: string; users: { id?: string; name: string; color: string }[] };

/**
 * Comptes qui publient sur ce réseau : chaque langue active d'un projet actif qui a ce réseau, puis
 * les coulisses (compte choisi pour les posts « coulisses »), puis les connexions qu'aucun projet n'utilise.
 */
export function networkUses(
  network: DirectNetwork,
  h: Health,
  projects: Project[],
  coulisses: string | null,
): NetworkUse[] {
  const out: NetworkUse[] = [];
  const add = (account: string, user: NetworkUse['users'][number] | null) => {
    let row = out.find((a) => a.account === account);
    if (!row) out.push((row = { account, users: [] }));
    if (user && !row.users.some((u) => u.name === user.name)) row.users.push(user);
  };
  // Les posts LinkedIn se valident un par un : un projet en pause peut déjà relier son compte.
  const posts = network === 'linkedin';
  for (const p of projects.filter((x) => x.active || posts)) {
    // Un projet en pause n'a pas de langue active : on prend sa langue principale.
    const langs = p.languages.length ? (p.active ? p.languages.filter((l) => l.active) : p.languages.slice(0, 1)) : [null];
    for (const l of langs) {
      const nets = l?.platforms.length ? l.platforms : p.platforms;
      if (!nets.includes(network)) continue;
      const many = p.languages.filter((x) => x.active).length > 1;
      const name = many && l ? `${p.name} (${l.lang.toUpperCase()})` : p.name;
      add(l?.account || accountOf(p), { id: p.id, name: p.active ? name : `${name} · en pause`, color: p.color });
    }
  }
  // Les coulisses sont des vidéos : pas sur LinkedIn.
  if (coulisses && out.length && !posts) add(coulisses, { name: 'coulisses', color: '#868b98' });
  for (const account of Object.keys(h.direct.connections[network] ?? {})) add(account, null);
  return out;
}

type Mode = { id: string; label: string; locked?: string };

/** Ce que l'app sait faire sur chaque réseau. Le mode se choisit dans chaque projet (page Réseaux). */
export const MODES: Record<DirectNetwork, Mode[]> = {
  youtube: [{ id: 'auto', label: 'Publie seule' }, { id: 'draft', label: 'Brouillon' }],
  instagram: [{ id: 'auto', label: 'Publie seule' }, { id: 'draft', label: 'Brouillon' }],
  linkedin: [{ id: 'auto', label: 'Publie seule' }],
  tiktok: [{ id: 'auto', label: 'Publie seule', locked: 'Possible quand TikTok aura audité ton app' }, { id: 'draft', label: 'Brouillon' }],
  x: [{ id: 'browser', label: 'Navigateur' }],
};

export const MODE_NOTE: Record<DirectNetwork, Record<string, string>> = {
  youtube: {
    auto: 'Envoyé en privé sur la chaîne, public tout seul à l’heure du créneau.',
    draft: 'Vidéo privée déjà titrée : tu la rends publique dans YouTube Studio.',
  },
  instagram: {
    auto: 'Publié par l’app à l’heure du créneau : le Mac doit être allumé (un créneau manqué de plus de 6 h n’est pas rattrapé).',
    draft: 'Le jour J, la vidéo arrive dans Photos (album « Marketing Studio ») : tu publies depuis Instagram, avec une musique si tu veux.',
  },
  tiktok: { draft: 'Le matin du jour J, le brouillon arrive dans ta boîte de réception TikTok : tu le publies depuis l’app.' },
  linkedin: { auto: 'Publié par l’app à l’heure du créneau, une fois le post validé : le Mac doit être allumé (un créneau manqué de plus de 6 h n’est pas rattrapé).' },
  x: { browser: 'Publié par Claude dans ton navigateur à l’heure prévue (Mac allumé, extension Claude in Chrome).' },
};

export const ROUTE: Record<DirectNetwork, string> = {
  youtube: 'API YouTube Data · ton client OAuth de bureau',
  tiktok: 'Content Posting API · brouillons',
  instagram: 'API Instagram · compte professionnel',
  linkedin: 'API LinkedIn · posts et carrousels PDF',
  x: 'Claude dans ton navigateur · sans l’API de X',
};

export const KEY: Record<DirectNetwork, string> = { youtube: 'YT', tiktok: 'TT', instagram: 'IG', linkedin: 'IN', x: 'X' };

/** Mode en vigueur pour un réseau (`publishModes` des réglages ; TikTok et X n'en ont qu'un). */
export const modeOf = (network: DirectNetwork, publishModes: Record<string, string>) =>
  network === 'tiktok' ? 'draft' : network === 'x' ? 'browser' : network === 'linkedin' ? 'auto' : (publishModes[network] ?? 'auto');

/** Ce qui arrive aux posts d'un compte pas encore connecté. */
export const notLinked = (network: DirectNetwork, uploadPost: boolean) =>
  network === 'instagram'
    ? 'Pas connecté : ses Reels sont à publier toi-même, l’app prépare la vidéo et la légende. À la connexion, coche chez Meta tous les comptes Instagram de tes projets : l’app prend le bon, et un compte décoché est coupé.'
    : network === 'linkedin'
      ? 'Pas connecté : les posts validés sont à coller toi-même sur LinkedIn.'
      : network === 'x'
        ? 'Pas activé : rien ne part sur X pour ce compte.'
        : uploadPost
          ? 'Pas connecté : ses vidéos passent par Upload-Post, s’il a ce réseau.'
          : 'Pas connecté : ses vidéos ne partent pas sur ce réseau.';

export type NetworkState = { connected: number; missing: number };

/** Comptes connectés et à connecter d'un réseau (les connexions inutilisées ne comptent pas). */
export function networkState(network: DirectNetwork, h: Health, uses: NetworkUse[]): NetworkState {
  const used = uses.filter((u) => u.users.length);
  const connected = used.filter((u) => connectionOf(h, network, u.account)).length;
  return { connected, missing: used.length - connected };
}

/** Carte d'un réseau dans Réglages › Apps des réseaux : l'app du réseau sur ce Mac, et les comptes qui s'en servent. */
export function networkCard(network: DirectNetwork, h: Health, uses: NetworkUse[]) {
  const ready = appReady(h, network);
  const { connected, missing } = networkState(network, h, uses);
  const used = uses.some((u) => u.users.length);
  const app = savedApp(h, network);
  // LinkedIn reprend l'adresse de retour d'Instagram : elle seule ne veut pas dire que l'app est commencée.
  const partial = network !== 'x' && !ready && !!(app.id || app.secret || (network === 'instagram' && (app.redirect || app.config)));
  const [state, tone] = !ready
    ? [partial ? 'App à compléter' : 'App à configurer', 'warn']
    : !used
      ? ['Aucun projet', 'off']
      : missing
        ? [missing > 1 ? `${missing} à connecter` : 'À connecter', 'warn']
        : [network === 'x' ? 'Activé' : 'Connecté', 'ok'];
  const rows = uses
    .map((u) => {
      const c = connectionOf(h, network, u.account);
      const who = u.users.length
        ? u.users.map((x) => (x.id ? `<button type="button" class="link-btn" data-go-project="${esc(x.id)}|networks">${esc(x.name)}</button>` : esc(x.name))).join(' · ')
        : 'aucun projet ne publie avec ce compte';
      const status = c
        ? `<span class="chip ok">${icon('check', 12)} ${esc(c.name)}</span>`
        : u.users.length
          ? `<span class="chip ${ready ? 'warn' : ''}">${network === 'x' ? 'pas activé' : 'pas connecté'}</span>`
          : '';
      // Une connexion qu'aucun projet n'utilise se retire ici ; les autres se gèrent dans leur projet.
      const drop = c && !u.users.length ? `<button type="button" class="ghost small" data-disconnect-direct="${network}|${esc(u.account)}">${network === 'x' ? 'Désactiver' : 'Déconnecter'}</button>` : '';
      return `<div class="acct ${u.users.length ? '' : 'unused'}">
        <span class="acct-dots">${(u.users.length ? u.users : [{ color: '#4a4e5b' }]).map((x) => `<i style="background:${esc(x.color)}"></i>`).join('')}</span>
        <span class="acct-text"><span class="acct-name">${esc(u.account)}</span><span class="acct-who">${who}</span></span>
        <span class="acct-ctl">${status}${drop}</span>
      </div>`;
    })
    .join('');
  const setupOpen = !ready;
  return `
  <section class="net-card" aria-label="${LABEL[network]}">
    <div class="net-head">
      <span class="net-key">${KEY[network]}</span>
      <span class="net-title"><strong>${LABEL[network]}</strong><span>${ROUTE[network]}</span></span>
      <span class="net-state ${tone}"><i></i>${state}</span>
    </div>
    ${rows ? `<div class="accts">${rows}</div>` : `<p class="muted net-empty">Aucun projet ne publie sur ${LABEL[network]} : ajoute-le sur la page Réseaux d’un projet.</p>`}
    ${connected || missing ? '<p class="hint net-empty">Connexion et mode de chaque compte : sur la page Réseaux de son projet.</p>' : ''}
    <details class="net-setup" data-open-key="${network}-steps" ${setupOpen ? 'open' : ''}>
      <summary>${ready ? (network === 'x' ? 'Mise en place dans le navigateur' : 'Identifiants de l’app et mise en place') : 'Mise en place (une fois, une dizaine de minutes)'}</summary>
      ${STEPS[network]}
      ${network === 'x' ? '' : `<div class="net-app">${appForm(h, network)}</div>`}
    </details>
  </section>`;
}

/** Boutons « Connecter », « Déconnecter » et « Tester », où qu'ils soient dans l'app. */
export function initDirect(notify: (msg: string, kind?: 'info' | 'error') => void, refresh: () => Promise<void>, rerender: () => void) {
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const check = t.closest<HTMLElement>('[data-check-x]');
    if (check) {
      ev.preventDefault();
      const account = check.dataset.checkX!;
      checking = account;
      rerender();
      notify('Claude ouvre X dans ton navigateur pour voir quel compte est connecté (sans rien publier)…');
      try {
        notify(await api.checkX(account));
      } catch (e) {
        notify(String(e), 'error');
      } finally {
        checking = null;
        rerender();
      }
      return;
    }
    const connect = t.closest<HTMLElement>('[data-connect-direct]');
    const disconnect = t.closest<HTMLElement>('[data-disconnect-direct]');
    if (!connect && !disconnect) return;
    ev.preventDefault();
    const [network, account] = (connect ?? disconnect)!.dataset[connect ? 'connectDirect' : 'disconnectDirect']!.split('|');
    const label = LABEL[network as DirectNetwork] ?? network;
    try {
      if (disconnect) {
        await api.disconnectDirect(network, account);
        notify(`${label} ${network === 'x' ? 'désactivé' : 'déconnecté'} pour le compte « ${account} »`);
      } else if (network === 'x') {
        const box = connect!.parentElement?.querySelector<HTMLInputElement>('[data-x-handle]');
        const c = await api.connectX(account, handleOf(box?.value));
        notify(`X activé : Claude publiera sur ${c.name}. Clique « Tester » pour vérifier qu’il voit le compte dans Chrome.`);
      } else {
        waiting = `${network}|${account}`;
        rerender();
        notify(`Connexion ${label} ouverte dans ton navigateur : choisis le compte, accepte, puis reviens ici.`);
        const c = await api.connectDirect(network, account);
        if (c.lost?.length) {
          notify(`${label} connecté : ${c.name}. Mais l’app n’a plus accès à ${c.lost.join(', ')}, sans doute décoché chez Meta : déconnecte, puis reconnecte en cochant tous tes comptes Instagram.`, 'error');
        } else {
          notify(`${label} connecté : ${c.name}`);
        }
      }
    } catch (e) {
      notify(String(e), 'error');
    } finally {
      waiting = null;
      await refresh();
    }
  });
}
