import { api, type Connection, type Health, type Project } from './api';
import { esc } from './format';
import { icon } from './icons';

/**
 * Publication sans Upload-Post : YouTube (programmé chez YouTube), TikTok (brouillon le jour J),
 * Instagram (publié par l'app à l'heure prévue) et X (publié par Claude dans Chrome).
 */
export type DirectNetwork = 'youtube' | 'tiktok' | 'instagram' | 'x';
export const DIRECT: DirectNetwork[] = ['youtube', 'tiktok', 'instagram', 'x'];
export const isDirect = (id: string): id is DirectNetwork => (DIRECT as string[]).includes(id);

const LABEL: Record<DirectNetwork, string> = { youtube: 'YouTube', tiktok: 'TikTok', instagram: 'Instagram', x: 'X' };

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
  return true;
};

export const directMode = (network: DirectNetwork) =>
  ({
    youtube: 'Programmé en direct sur ta chaîne',
    tiktok: 'Brouillon dans ta boîte TikTok le jour J',
    instagram: 'Publié en direct à l’heure prévue (Mac allumé)',
    x: 'Publié par Claude dans Chrome à l’heure prévue',
  })[network];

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
    const test =
      network === 'x'
        ? `<button type="button" class="ghost small" data-check-x="${esc(account)}" ${checking === account ? 'disabled' : ''}>${checking === account ? 'Claude regarde…' : 'Tester'}</button>`
        : '';
    return `<span class="chip ok">${icon('check', 12)} ${esc(c.name)}</span>${warn}${test}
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
  <li><a href="https://developers.facebook.com/apps/creation/" data-link>Crée une app</a> de type <strong>Entreprise</strong>, ajoute le produit <strong>Instagram</strong> › <em>API setup with Instagram login</em>.</li>
  <li>Dans <em>Set up Instagram business login › Business login settings</em>, adresse de retour (OAuth redirect URI) : l’adresse https où tu héberges la page <code>site/connexion/index.html</code> du dépôt (ton site, GitHub Pages, Netlify…), par exemple <code>https://ton-site.fr/connexion/</code>. Désautorisation et suppression des données : ta politique de confidentialité.</li>
  <li>Dans <em>Generate access tokens</em>, ajoute le compte Instagram du jeu (rôle Instagram Tester), puis accepte l’invitation dans Instagram : Paramètres › Apps et sites web. Pas de revue Meta : l’accès standard suffit pour tes propres comptes.</li>
  <li>Colle l’<em>Instagram app ID</em>, l’<em>Instagram app secret</em> et la même adresse de retour ci-dessous.</li>
  <li>Installe <code>cloudflared</code> dans le Terminal : <code>brew install cloudflared</code>. Instagram télécharge la vidéo depuis ton Mac par ce tunnel, le temps de l’envoi.</li>
</ol>`;

const X_STEPS = `<ol class="steps">
  <li>Installe l’extension <a href="https://claude.ai/chrome" data-link>Claude in Chrome</a> et connecte-la au même compte Claude que Claude Code.</li>
  <li>Dans Chrome, connecte-toi à X avec le compte du jeu (ou ajoute-le au sélecteur de comptes de X).</li>
  <li>Dans les réglages de l’extension, autorise <code>x.com</code> : à l’heure du post, personne ne sera là pour cliquer « Autoriser ».</li>
  <li>Active ci-dessous avec l’@ du compte, puis <strong>Tester</strong> : Claude ouvre X et dit quel compte il voit, sans rien publier.</li>
</ol>
<p class="hint warn-text">X interdit d’automatiser son site en dehors de son API payante : le compte peut être limité ou suspendu. Un post par jour à heure fixe reste discret, sans que le risque soit nul.</p>`;

const STEPS: Record<DirectNetwork, string> = { youtube: YT_STEPS, tiktok: TT_STEPS, instagram: IG_STEPS, x: X_STEPS };

type CardText = { title: string; about: string; id: string; secret: string; idName: string; secretName: string };

const CARD: Record<DirectNetwork, CardText> = {
  youtube: {
    title: 'YouTube · Shorts programmés',
    about: 'L’app envoie chaque Short sur ta chaîne, en privé, et YouTube le publie tout seul à l’heure prévue.',
    id: 'ID client (…apps.googleusercontent.com)',
    secret: 'Code secret du client',
    idName: 'ID client',
    secretName: 'Code secret',
  },
  tiktok: {
    title: 'TikTok · brouillon chaque jour',
    about: 'Le jour prévu, la vidéo arrive dans ta boîte de réception TikTok. Tu la publies depuis l’app TikTok en collant le texte (bouton « Copier » dans le Planning).',
    id: 'Client key',
    secret: 'Client secret',
    idName: 'Client key',
    secretName: 'Client secret',
  },
  instagram: {
    title: 'Instagram · Reels à l’heure',
    about: 'À l’heure prévue, l’app publie le Reel avec sa légende. L’API ne programme pas : il faut que le Mac soit allumé (un créneau manqué de plus de 6 h n’est pas rattrapé).',
    id: 'Instagram app ID',
    secret: 'Instagram app secret',
    idName: 'App ID',
    secretName: 'App secret',
  },
  x: {
    title: 'X · publié par Claude dans Chrome',
    about: 'Sans l’API payante : à l’heure prévue, Claude ouvre X dans ton Chrome, joint la vidéo, colle le texte et publie. Il faut le Mac allumé, Chrome ouvert et connecté à X.',
    id: '',
    secret: '',
    idName: '',
    secretName: '',
  },
};

const savedApp = (h: Health | null, network: DirectNetwork) => h?.direct.apps?.[network] ?? { id: null, secret: false, redirect: null };

/** Message après « Enregistrer » : l'app est prête, ou ce qui manque encore. */
export function savedMessage(h: Health | null, network: DirectNetwork) {
  const a = savedApp(h, network);
  const c = CARD[network];
  const missing = [!a.id && c.idName, !a.secret && c.secretName, network === 'instagram' && !a.redirect && 'adresse de retour'].filter(Boolean);
  if (!missing.length) return `App ${LABEL[network]} configurée : connecte maintenant les comptes`;
  return `Enregistré. Il manque encore : ${missing.join(', ')}`;
}

/** Identifiants de l'app : ce qui est enregistré, puis le formulaire (replié une fois tout enregistré). */
function appForm(h: Health, network: DirectNetwork) {
  const c = CARD[network];
  const a = savedApp(h, network);
  const ig = network === 'instagram';
  const ready = !!(a.id && a.secret && (!ig || a.redirect));
  const chip = (name: string, ok: boolean, hint?: string | null) =>
    ok
      ? `<span class="chip ok">${icon('check', 12)} ${name} enregistré${hint ? ` · <code>${esc(hint)}</code>` : ''}</span>`
      : `<span class="chip warn">${name} manquant</span>`;
  const redirectChip = ig ? chip('Adresse de retour', !!a.redirect, a.redirect) : '';
  const saved = a.id || a.secret || a.redirect ? `<div class="app-saved">${chip(c.idName, !!a.id, a.id)}${chip(c.secretName, a.secret)}${redirectChip}</div>` : '';
  const form = `<form class="inline" data-settings="direct-app" data-network="${network}">
      <input name="id" autocomplete="off" spellcheck="false" placeholder="${a.id ? 'Déjà enregistré' : c.id}" />
      <input name="secret" type="password" autocomplete="off" placeholder="${a.secret ? 'Déjà enregistré' : c.secret}" />
      ${ig ? `<input name="redirect" type="url" autocomplete="off" spellcheck="false" placeholder="${a.redirect ? 'Déjà enregistrée' : 'Adresse de retour https://ton-site.fr/connexion/'}" />` : ''}
      <button class="small">${ready ? 'Remplacer' : 'Enregistrer'}</button>
    </form>`;
  return ready
    ? `${saved}<details data-open-key="${network}-replace"><summary>Remplacer les identifiants</summary>${form}</details>`
    : `${saved}${form}`;
}

type AccountUse = { account: string; users: string[] };

/** Comptes qui publient : un par jeu ayant le sien, le compte studio pour les autres et les coulisses. */
export function accountUses(projects: Project[], studioProfile: string | null, coulisses: boolean): AccountUse[] {
  const out: AccountUse[] = [];
  const add = (account: string, user: string) => {
    const found = out.find((a) => a.account === account);
    if (found) found.users.push(user);
    else out.push({ account, users: [user] });
  };
  for (const p of projects.filter((x) => x.active)) add(accountOf(p), p.name);
  if (coulisses && studioProfile) add(studioProfile, 'coulisses');
  return out;
}

/** L'@ X déclaré dans les réseaux du premier projet qui publie avec ce compte. */
const xHandleFor = (projects: Project[], account: string) =>
  projects.find((p) => accountOf(p) === account)?.socials.find((s) => s.platform === 'x')?.profile;

/** Bloc des Réglages pour un réseau : mise en place, identifiants de l'app, comptes connectés. */
export function directCard(network: DirectNetwork, h: Health, uses: AccountUse[], projects: Project[] = []) {
  const ready = appReady(h, network);
  const c = CARD[network];
  const rows = ready
    ? uses
        .map(
          (u) => `<div class="direct-row">
            <div><strong>${esc(u.users.join(', '))}</strong> <code>${esc(u.account)}</code></div>
            <div class="direct-ctl">${connectControl(h, network, u.account, network === 'x' ? xHandleFor(projects, u.account) : undefined)}</div>
          </div>`,
        )
        .join('')
    : '';
  const connected = Object.keys(h.direct.connections[network] ?? {}).length > 0;
  const app = savedApp(h, network);
  const partial = network !== 'x' && !ready && !!(app.id || app.secret || app.redirect);
  const chip = network === 'x' ? (connected ? 'activé' : 'à activer') : ready ? 'app configurée' : partial ? 'à compléter' : 'à configurer';
  const done = network === 'x' ? connected : ready;
  return `
  <div class="card direct">
    <div class="direct-head">
      <h3>${c.title}</h3>
      <span class="chip ${done ? 'ok' : partial ? 'warn' : ''}">${done ? `${icon('check', 12)} ` : ''}${chip}</span>
    </div>
    <p class="hint">${c.about}</p>
    <details data-open-key="${network}-steps" ${ready && (network !== 'x' || connected) ? '' : 'open'}><summary>Mise en place (une fois, une dizaine de minutes)</summary>${STEPS[network]}</details>
    ${network === 'x' ? '' : appForm(h, network)}
    ${rows ? `<div class="direct-accounts">${rows}</div>` : ''}
  </div>`;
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
      notify('Claude ouvre X dans Chrome pour voir quel compte est connecté (sans rien publier)…');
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
        notify(`${label} connecté : ${c.name}`);
      }
    } catch (e) {
      notify(String(e), 'error');
    } finally {
      waiting = null;
      await refresh();
    }
  });
}
