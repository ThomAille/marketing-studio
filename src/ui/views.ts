import type { Direct, Health, Item, Overview, ProfileAccounts, Project } from './api';
import { byHand, makesVideos, needsSchedule } from './kinds';
import {
  PILLAR_LABEL,
  PLATFORM_LABEL,
  STATUS_LABEL,
  countsText,
  dateShort,
  dateTime,
  esc,
  fileUrl,
  hookHtml,
  languageLabel,
  shortDay,
} from './format';

/** Où en est un réseau d'un post : publié, en attente après l'heure, en échec, ou à venir. */
export const netStatus = (item: Item, p: string): { cls: '' | 'ok' | 'warn' | 'fail'; mark: string; text: string } => {
  const label = PLATFORM_LABEL[p] ?? p;
  const d = item.direct[p];
  const r = item.results[p];
  const past = !!item.slot && Date.parse(item.slot) <= Date.now();
  const wait = (text: string) => ({ cls: 'warn' as const, mark: '…', text });
  if (d?.state === 'published' || (!d && r?.success)) return { cls: 'ok', mark: '✓', text: `${label} : publié` };
  if (d?.state === 'failed' || (!d && r && !r.success)) {
    const why = d?.message ?? r?.message;
    return { cls: 'fail', mark: '✕', text: `${label} : échec${why ? ` (${why})` : ''}` };
  }
  if (!d || !past) return { cls: '', mark: '', text: route(item, p) };
  if (d.unlinked) return wait(`${label} : à publier toi-même sur le site, puis « C'est publié » dans le Planning`);
  if (d.state === 'scheduled') return wait('YouTube : programmé, pas encore vu public (vérifié toutes les 15 min)');
  if (d.state === 'draft')
    return wait(
      p === 'tiktok'
        ? 'TikTok : brouillon pas encore publié depuis l’app TikTok (vérifié toutes les 15 min)'
        : p === 'youtube'
          ? 'YouTube : brouillon privé, pas encore rendu public dans YouTube Studio'
          : `${label} : brouillon pas encore publié depuis l’app`,
    );
  return wait(`${label} : ${d.state === 'sending' ? 'publication en cours' : 'pas encore envoyé'}${d.message ? ` (${d.message})` : ''}`);
};

/** Le morceau à ajouter sur Instagram ou TikTok en finissant le brouillon : aucune API ne le pose. */
const musicBlock = (item: Item) => {
  const m = item.music;
  const nets = item.platforms.filter((p) => p === 'instagram' || p === 'tiktok');
  if (!m || !nets.length) return '';
  const who = m.by === 'claude' ? 'choisi avec Claude' : m.by === 'toi' ? 'écrit par toi' : `tendance TikTok ${esc(m.country ?? '')}, usage pro`;
  return `<h3>Musique à ajouter</h3>
    <p class="music-pick"><strong>« ${esc(m.title)} »</strong> — ${esc(m.artist)} <span class="muted">(${who})</span>${m.url ? ` · <a href="${esc(m.url)}" data-link>Écouter</a>` : ''}${m.why ? `<br><small class="muted">${esc(m.why)}</small>` : ''}
    <br><small class="muted">À ajouter dans ${nets.map((n) => PLATFORM_LABEL[n] ?? n).join(' et ')} en finissant le brouillon : Musique, puis rechercher le titre.</small></p>`;
};

const shown = (item: Item) => item.status !== 'planned' && item.status !== 'skipped';

/** Fiche d'un post : chaque réseau, son état, son lien et ses chiffres. */
const netsList = (item: Item) =>
  shown(item) && item.platforms.length
    ? `<ul class="nets-list">${item.platforms
        .map((p) => {
          const s = netStatus(item, p);
          const url = item.direct[p]?.url ?? item.results[p]?.url;
          const counts = countsText(item.stats?.[p]);
          return `<li><span class="chip ${s.cls}">${esc(PLATFORM_LABEL[p] ?? p)}${s.mark ? ` ${s.mark}` : ''}</span>
            <span>${esc(s.text)}${url ? ` · <a href="${esc(url)}" data-link>Voir</a>` : ''}${counts ? `<br><small class="muted">${esc(counts)}</small>` : ''}</span></li>`;
        })
        .join('')}</ul>`
    : '';

const DAY_MS = 86_400_000;

/** Brouillon à publier : du jour de son créneau jusqu'à deux jours après, tant qu'il n'est pas publié. */
const isTodo = (item: Item, net: string, d: Direct, today: string, now: number) =>
  (d.manual || net === 'tiktok') &&
  (d.state === 'draft' || d.state === 'waiting') &&
  !!item.slot &&
  (item.localDate ?? '') <= today &&
  Date.parse(item.slot) > now - 2 * DAY_MS;

/** Brouillon d'un jour passé : on rappelle quand il était prévu. */
const lateLabel = (item: Item, today: string) =>
  item.localDate && item.localDate !== today ? `prévu le ${esc(shortDay(item.localDate))} · ` : '';

/** Vignette et accroche d'une ligne « à publier » : la vidéo, ce que c'est, où et quand. */
const handHead = (item: Item, net: string, today: string, where: string) => {
  const img = fileUrl(item.poster ?? item.thumb);
  const when = item.localDate && item.localDate !== today ? `prévu le ${esc(shortDay(item.localDate))} à ${esc(item.localTime ?? '')}` : `aujourd’hui ${esc(item.localTime ?? '')}`;
  return `${img ? `<img class="hand-thumb" src="${img}" alt="" loading="lazy" />` : '<span class="hand-thumb"></span>'}
    <span class="hand-text">
      <span class="hand-hook">${hookHtml(item.hook)}${item.locale ? ` <span class="lang-badge">${esc(item.locale.toUpperCase())}</span>` : ''}</span>
      <span class="hand-meta">${esc(PLATFORM_LABEL[net] ?? net)} · ${when} · ${esc(item.gameName)}</span>
      <span class="hand-meta">${where}</span>
    </span>`;
};

/** Reel Instagram sans compte connecté : vidéo à télécharger, légende à copier, « C'est publié ». */
const byHandRow = (item: Item, d: Direct, today: string, n: number, url: string | undefined) => {
  const key = esc(item.key);
  const id = `todo-instagram-${n}`;
  const photos = d.state === 'draft' && d.message ? ` · vidéo aussi dans ${esc(d.message)}` : '';
  return `<div class="hand-row by-hand" style="--project:${esc(item.gameColor)};--project-light:color-mix(in oklch, ${esc(item.gameColor)} 55%, white)">
    ${handHead(item, 'instagram', today, `à publier sur <a href="https://www.instagram.com/" data-link>instagram.com</a>${photos}`)}
    <span class="todo-actions">
      ${item.video ? `<button class="small" data-download="${key}">Télécharger la vidéo</button>` : '<button class="small" disabled>Vidéo pas encore rendue</button>'}
      <button class="small" data-copy="${id}">Copier la légende</button>
      ${url === undefined ? `<button class="primary small" data-by-hand="${key}">C’est publié</button>` : ''}
    </span>
    <pre class="todo-caption" data-caption="${id}">${esc(item.captions.instagram)}</pre>
    ${url === undefined ? '' : `<form class="todo-done" data-by-hand-form="${key}" novalidate>
      <input type="url" value="${esc(url)}" data-by-hand-url="${key}" placeholder="Adresse du Reel (facultatif) : https://www.instagram.com/reel/…" />
      <button class="primary small" type="submit">Marquer publié</button>
      <button class="ghost small" type="button" data-by-hand-cancel="${key}">Annuler</button>
    </form>`}
  </div>`;
};

/**
 * Brouillons à terminer dans l'app de chaque réseau, et Reels Instagram à publier soi-même.
 * `forms` : formulaires « C'est publié » ouverts (clé du post → adresse en cours de saisie).
 * `linked` : le compte est connecté. Un Reel programmé « à la main » avant la connexion du compte
 * redevient un brouillon ordinaire : l'app le retrouve seule une fois publié (unlinked.rs, `readable`).
 */
export const toPublishView = (ov: Overview, today: string, forms: Map<string, string>, linked: (net: string, account: string) => boolean, extraRows: string[] = []) => {
  const now = Date.parse(ov.now);
  let byHand = 0;
  const rows = ov.toPublish.flatMap((item) =>
    Object.entries(item.direct)
      .filter(([net, d]) => isTodo(item, net, d, today, now))
      .map(([net, d]) => {
        if (d.unlinked && !linked(net, d.account)) return byHandRow(item, d, today, byHand++, forms.get(item.key));
        const late = lateLabel(item, today);
        const where =
          (net === 'youtube' && d.id
            ? `<a href="https://studio.youtube.com/video/${esc(d.id)}/edit" data-link>Ouvrir dans YouTube Studio</a>`
            : net === 'instagram'
              ? d.state === 'draft' ? `vidéo dans ${esc(d.message ?? 'Photos')}` : 'vidéo pas encore dans Photos'
              : d.state === 'draft' ? 'dans ta boîte de réception TikTok' : late ? 'brouillon pas encore envoyé' : 'brouillon envoyé ce matin');
        return `<div class="hand-row" style="--project:${esc(item.gameColor)};--project-light:color-mix(in oklch, ${esc(item.gameColor)} 55%, white)">
          ${handHead(item, net, today, `${where}${(net === 'tiktok' || net === 'instagram') && item.music ? ` · musique : « ${esc(item.music.title)} » — ${esc(item.music.artist)}` : ''}`)}
          <span class="todo-actions"><button class="primary small" data-open="${esc(item.key)}">Légende et vidéo</button></span>
        </div>`;
      }),
  );
  const instagram = byHand
    ? ' Instagram (compte pas connecté) : télécharge la vidéo, publie-la sur instagram.com avec sa légende, puis clique « C’est publié ».'
    : '';
  rows.push(...extraRows);
  const n = rows.length;
  return n
    ? `<section class="handoff" aria-label="Ce qui attend ta main">
        <div class="handoff-head"><h2><span class="dot"></span>À publier depuis ton téléphone <span class="count">${n}</span></h2>
          <span class="muted">${n > extraRows.length ? 'Ouvre chaque brouillon dans l’app du réseau, ajoute un son si tu veux, colle la légende et publie.' : 'Copie le texte, colle-le sur le réseau et publie.'}${instagram}${extraRows.length && n > extraRows.length ? ' Posts texte : copie le texte, colle-le sur le réseau.' : ''}</span></div>
        <div class="handoff-grid">${rows.join('')}</div>
      </section>`
    : '';
};

export const skippedView = (items: Item[]) =>
  items.length
    ? `<h2>Retirés de la file <span class="count">${items.length}</span></h2>
       <div class="skipped-list">${items
         .map(
           (i) => `<div class="card skipped-item"><span>${hookHtml(i.hook)}</span>
             <span class="muted">${esc(i.gameName)}${i.locale ? ` (${esc(i.locale)})` : ''}</span>
             <button class="ghost small" data-unskip="${esc(i.key)}">Remettre dans la file</button></div>`,
         )
         .join('')}</div>`
    : '';

type Level = 'todo' | 'warn' | 'error';

/** Une ligne « à faire » : ce qui se passe, et le bouton qui le règle. */
const alertRow = (level: Level, text: string, action = '') =>
  `<div class="alert-row ${level}"><span class="dot"></span><div class="alert-text">${text}</div>${action}</div>`;

const directCount = (health: Health) =>
  Object.values(health.direct.connections).reduce((n, accounts) => n + Object.keys(accounts).length, 0);

/**
 * Ce qui demande une action sur le Planning. Rien quand tout tourne : l'état détaillé est dans les
 * Réglages (publication, automatisation), la vue d'ensemble des projets (réserve) et la barre latérale
 * (dernier passage, journal).
 */
export const alertsView = (health: Health, accounts: ProfileAccounts[] | null, projects: Project[]) => {
  const rows: string[] = [];
  const active = projects.filter((p) => p.active);
  // Projets publiés à la main (copier-coller) : aucun compte à connecter pour eux.
  const publishing = active.filter((p) => !byHand(p));

  // Prérequis d'un Mac neuf (app installée depuis le .dmg).
  if (!health.claude && !health.runway.some((r) => r.emptySoon > 0)) {
    rows.push(
      alertRow(
        'error',
        'Claude Code introuvable : sans lui, rien ne s’écrit (posts, stratégie, assistant). Installe-le et connecte-toi (<code>claude</code> dans le Terminal).',
        '<button class="small" data-settings-section="models">Installation</button>',
      ),
    );
  }
  if (!health.node) {
    rows.push(
      alertRow('error', 'Node.js introuvable : les vidéos et les carrousels ne peuvent pas se faire. Installe-le depuis nodejs.org (version LTS).', '<button class="small" data-settings-section="models">Installation</button>'),
    );
  }
  if (health.videoEngine) {
    rows.push(alertRow('warn', esc(health.videoEngine)));
  }

  const uploadPostOk = health.apiKey && accounts !== null && accounts.every((p) => !p.error && p.accounts.some((a) => a.connected));
  const checking = health.apiKey && accounts === null;
  if (publishing.length && directCount(health) === 0 && !uploadPostOk && !checking) {
    const failing = (accounts ?? []).filter((p) => p.error || !p.accounts.some((a) => a.connected)).map((p) => esc(p.gameName));
    rows.push(
      alertRow(
        'todo',
        health.apiKey && failing.length
          ? `Upload-Post n’a aucun réseau connecté pour ${failing.join(', ')} : ces vidéos ne partiront pas.`
          : 'Aucun réseau connecté : les vidéos se préparent, mais rien ne sera publié.',
        '<button class="small" data-go="settings">Connecter les réseaux</button>',
      ),
    );
  }

  if (!health.scheduleProgram && needsSchedule(projects)) {
    rows.push(
      alertRow(
        'todo',
        `Passage quotidien désactivé : rien ne se prépare tant que l’app est fermée. Activé, il tourne chaque jour à ${esc(health.dailyRunTime)}, Mac allumé ou en veille.`,
        '<button class="primary small" data-action="install">Activer</button>',
      ),
    );
  } else if (health.currentExe !== null && health.scheduleProgram !== health.currentExe) {
    rows.push(
      alertRow('warn', 'Le passage quotidien lance une autre version de l’app que celle-ci.', '<button class="small" data-action="install">Utiliser cette version</button>'),
    );
  }

  if (!health.claude) {
    for (const r of health.runway.filter((x) => x.emptySoon > 0)) {
      rows.push(
        alertRow(
          'error',
          `${esc(r.gameName)} : réserve presque vide${r.until ? ` (dernier post le ${esc(shortDay(r.until))})` : ''} et CLI <code>claude</code> introuvable pour en demander d’autres.`,
        ),
      );
    }
  }

  if (health.musicCount === 0 && active.some((p) => makesVideos(p.formats))) {
    rows.push(
      alertRow('warn', 'Vidéos muettes : dépose 3 à 5 musiques libres de droits (mp3) dans le dossier.', '<button class="small" data-action="music">Ouvrir le dossier</button>'),
    );
  }

  const last = health.lastRun;
  if (last?.errors.length) {
    const n = last.errors.length;
    rows.push(
      alertRow('warn', `Dernier passage (${esc(dateShort(last.finishedAt))}) : ${n} problème${n > 1 ? 's' : ''}.`, '<button class="small" data-action="log">Voir le journal</button>'),
    );
  }

  if (health.configErrors.length) {
    rows.push(
      alertRow(
        'warn',
        `Posts ignorés, à corriger dans <code>config/games</code> :<ul>${health.configErrors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`,
      ),
    );
  }

  return rows.length ? `<section class="alerts" aria-label="À faire">${rows.join('')}</section>` : '';
};

/** Par où part chaque réseau d'un post programmé. */
const route = (item: Item, p: string) => {
  const label = PLATFORM_LABEL[p] ?? p;
  const d = item.direct[p];
  if (!d) return `${label} via Upload-Post`;
  if (d.state === 'sending') return `${label} : publication en cours`;
  if (d.state === 'failed') return `${label} : échec${d.message ? ` (${d.message})` : ''}`;
  if (d.state === 'published') return `${label} : publié`;
  if (p === 'instagram' && d.unlinked) return 'Instagram : à publier toi-même sur instagram.com (compte pas connecté)';
  if (p === 'youtube' && d.manual) return 'YouTube : brouillon privé sur ta chaîne, à rendre public depuis YouTube Studio';
  if (p === 'youtube') return 'YouTube programmé sur ta chaîne';
  if (p === 'instagram' && d.manual)
    return d.state === 'draft'
      ? `Instagram : brouillon prêt (vidéo dans ${d.message ?? 'Photos'}), à publier depuis l’app Instagram avec sa légende`
      : `Instagram : brouillon, la vidéo arrive dans Photos le jour J${d.message ? ` (dernier essai : ${d.message})` : ''}`;
  if (p === 'instagram') return `Instagram : publié par l’app à l’heure prévue${d.message ? ` (dernier essai : ${d.message})` : ''}`;
  if (p === 'x') return `X : publié par Claude dans Chrome à l’heure prévue${d.message ? ` (dernier essai : ${d.message})` : ''}`;
  if (d.state === 'waiting') return 'TikTok : brouillon envoyé le jour J dans ta boîte de réception TikTok';
  if (d.state === 'draft') return 'TikTok : brouillon dans ta boîte de réception, à publier depuis l’app TikTok';
  return label;
};

const statusLine = (item: Item) => {
  const where = item.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(', ');
  switch (item.status) {
    case 'planned':
      return `Sera programmé ${item.sendsAt ? `au passage quotidien du ${esc(dateShort(item.sendsAt))}` : 'au prochain passage'}, sur tous les comptes connectés. Tu peux le retirer d'ici là.`;
    case 'scheduled':
      return item.platforms.length ? 'Programmé. Réseau par réseau :' : 'Programmé : aucun réseau.';
    case 'published': {
      const ok = item.platforms.filter((p) => netStatus(item, p).cls === 'ok').length;
      return item.platforms.length ? `Publié sur ${ok} réseau${ok > 1 ? 'x' : ''} sur ${item.platforms.length}.` : `Publié${where ? ` sur ${esc(where)}` : ''}.`;
    }
    case 'failed':
      return 'La publication a échoué.';
    case 'skipped':
      return 'Retiré de la file : il ne sera pas publié.';
  }
};

const captionBlock = (label: string, text: string, id: string) => `
  <details class="caption" ${id === 'tiktok' ? 'open' : ''}>
    <summary>${label}<button class="ghost small copy" data-copy="${id}">Copier</button></summary>
    <pre data-caption="${id}">${esc(text)}</pre>
  </details>`;

export const drawerView = (item: Item, rendering: boolean, platforms: string[]) => {
  const on = (p: string) => platforms.length === 0 || platforms.includes(p);
  const video = fileUrl(item.video);
  const poster = fileUrl(item.poster ?? item.thumb);
  const media = video
    ? `<video src="${video}" ${poster ? `poster="${poster}"` : ''} controls playsinline preload="metadata"></video>`
    : `<div class="no-video">${poster ? `<img src="${poster}" alt="" />` : ''}
        <div class="no-video-msg"><p>Vidéo pas encore générée.</p>
        <button class="primary small" data-action="render" ${rendering ? 'disabled' : ''}>${rendering ? 'Génération… (1 à 2 min)' : "Générer l'aperçu"}</button></div></div>`;
  const c = item.captions;
  return `
  <div class="drawer-head">
    <div>
      <p class="eyebrow">${esc(item.gameName)}${item.locale ? ` · en ${esc(languageLabel(item.locale))}` : ''} · ${esc(PILLAR_LABEL[item.pillar] ?? item.pillar)}${item.generated ? ' · écrit par Claude' : ''}</p>
      <h2>${hookHtml(item.hook)}</h2>
      <p class="when">${item.slot ? esc(dateTime(item.slot)) : ''} <span class="badge ${item.status}">${STATUS_LABEL[item.status]}</span></p>
    </div>
    <button class="ghost close" data-action="close" aria-label="Fermer">✕</button>
  </div>
  <div class="drawer-body">
    <div class="media">${media}${item.video ? `<button class="small media-download" data-download="${esc(item.key)}">Télécharger la vidéo</button>` : ''}</div>
    <div class="details">
      <p class="status-line">${statusLine(item)}</p>
      ${item.error ? `<p class="error-box">${esc(item.error)}</p>` : ''}
      ${netsList(item)}
      <h3>Déroulé</h3>
      <ol class="storyboard">
        ${item.scenes
          .map(
            (s, i) => `<li>${s.image ? `<img src="${fileUrl(s.image)}" alt="" loading="lazy" />` : ''}
              <span>${i === 0 ? `<strong>Accroche :</strong> ${hookHtml(item.hook)}` : s.text ? hookHtml(s.text) : '<span class="muted">sans texte</span>'}</span></li>`,
          )
          .join('')}
        <li class="end"><span>Écran de fin : icône, nom du jeu, « Gratuit sur l'App Store »</span></li>
      </ol>
      ${musicBlock(item)}
      <h3>Textes par réseau</h3>
      ${on('tiktok') ? captionBlock('TikTok', c.tiktok, 'tiktok') : ''}
      ${on('instagram') ? captionBlock('Instagram', c.instagram, 'instagram') : ''}
      ${on('youtube') ? captionBlock('YouTube Shorts', `${c.youtubeTitle}\n\n${c.youtubeDescription}`, 'youtube') : ''}
      ${on('facebook') ? captionBlock('Facebook', `${c.facebookTitle}\n\n${c.facebook}`, 'facebook') : ''}
      ${on('x') ? captionBlock('X', c.x, 'x') : ''}
      <div class="drawer-actions">
        ${item.status === 'skipped'
          ? `<button data-unskip="${esc(item.key)}">Remettre dans la file</button>`
          : item.status !== 'published'
            ? `<button class="danger" data-skip="${esc(item.key)}">Ne pas publier</button>`
            : ''}
      </div>
    </div>
  </div>`;
};

export const logView = (lines: string[]) =>
  `<div class="log-head"><h3>Journal</h3><button class="ghost small" data-action="close-log">Fermer</button></div>
   <pre>${esc(lines.join('\n')) || 'Rien pour l\'instant.'}</pre>`;
