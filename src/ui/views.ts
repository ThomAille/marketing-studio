import type { Direct, Health, Item, Overview, Project } from './api';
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
  todayIso,
} from './format';
import { icon } from './icons';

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
  if (d.unlinked && d.state === 'scheduled') return wait(`${label} : programmé par toi, dans l’app du réseau`);
  if (d.unlinked) return wait(`${label} : à publier toi-même, puis « C'est publié » dans le Planning`);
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
  const who = m.by === 'claude' ? 'choisi avec Iris' : m.by === 'toi' ? 'écrit par toi' : `tendance TikTok ${esc(m.country ?? '')}, usage pro`;
  return `<h3>Musique à ajouter</h3>
    <p class="music-pick">${icon('music', 15)}<span><strong>« ${esc(m.title)} »</strong> — ${esc(m.artist)} <span class="muted">(${who})</span>${m.url ? ` · <a href="${esc(m.url)}" data-link>Écouter</a>` : ''}${m.why ? `<br><small class="muted">${esc(m.why)}</small>` : ''}
    <br><small class="muted">À ajouter dans ${nets.map((n) => PLATFORM_LABEL[n] ?? n).join(' et ')} en finissant le brouillon : Musique, puis rechercher le titre.</small></span></p>`;
};

const shown = (item: Item) => item.status !== 'planned' && item.status !== 'skipped';

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** L'état d'un réseau sans son nom devant : « Instagram : publié » devient « Publié ». */
const stateOf = (text: string, label: string) =>
  cap(text.startsWith(`${label} : `) ? text.slice(label.length + 3) : text.startsWith(`${label} `) ? text.slice(label.length + 1) : text);

/** « Renvoyer sur X » : seulement pour un envoi X en échec (due.rs, resend_x). */
const resendButton = (item: Item, p: string, busy: boolean) =>
  p === 'x' && item.direct.x?.state === 'failed'
    ? `<button class="small dn-resend" data-resend-x="${esc(item.key)}" ${busy ? 'disabled' : ''}>${busy ? 'Envoi sur X… (1 à 3 min)' : `${icon('send', 12)} Renvoyer sur X`}</button>`
    : '';

/** X publié par toi : « Publié moi-même » (en attente ou en échec), « Ajouter l'adresse » (publié sans lien). */
const xHandButton = (item: Item, url: string | undefined, form: string | undefined) => {
  const d = item.direct.x;
  if (!d || form !== undefined || item.status === 'skipped') return '';
  const label = d.state === 'published' ? (url ? '' : 'Ajouter l’adresse') : d.state === 'waiting' || d.state === 'failed' ? 'Publié moi-même' : '';
  return label
    ? `<button class="small dn-resend" data-x-hand="${esc(item.key)}" title="${d.state === 'published' ? 'Colle l’adresse du post X, pour l’ouvrir depuis l’app' : 'Tu as posté la vidéo toi-même sur X : colle l’adresse du post, l’app ne l’enverra plus'}">${icon('check', 12)} ${label}</button>`
    : '';
};

/** Le champ de l'adresse du post X, sous sa ligne. */
const xHandForm = (item: Item, value: string) => `<li class="dn-form"><form class="todo-done" data-x-hand-form="${esc(item.key)}" novalidate>
    <input type="url" value="${esc(value)}" data-x-hand-url="${esc(item.key)}" placeholder="Adresse du post : https://x.com/…/status/…" />
    <button class="primary small" type="submit">${item.direct.x?.state === 'published' ? 'Enregistrer' : 'Marquer publié'}</button>
    <button class="ghost small" type="button" data-x-hand-cancel="${esc(item.key)}">Annuler</button>
  </form></li>`;

/** Fiche d'un post : chaque réseau sur une ligne, une pastille pour son état, son lien et ses chiffres. */
const netsList = (item: Item, resending: boolean, xForm?: string) =>
  shown(item) && item.platforms.length
    ? `<ul class="dr-nets">${item.platforms
        .map((p) => {
          const s = netStatus(item, p);
          const label = PLATFORM_LABEL[p] ?? p;
          const url = item.direct[p]?.url ?? item.results[p]?.url;
          const counts = countsText(item.stats?.[p]);
          return `<li class="${s.cls || 'next'}"><i class="dn-dot" aria-hidden="true"></i>
            <span class="dn-main"><span class="dn-top"><b>${esc(label)}</b><span class="dn-state">${esc(stateOf(s.text, label))}</span></span>${counts ? `<small>${esc(counts)}</small>` : ''}</span>
            <span class="dn-acts">${url ? `<a class="dn-link" href="${esc(url)}" data-link>Voir ${icon('external', 12)}</a>` : resendButton(item, p, resending)}${p === 'x' && url && /\/status\/\d+$/.test(url) ? `<a class="dn-link" href="${esc(url)}/analytics" data-link title="La page des chiffres de X (vues, interactions), ouverte avec ton compte">Chiffres ${icon('external', 12)}</a>` : ''}${p === 'x' ? xHandButton(item, url, xForm) : ''}</span></li>${p === 'x' && xForm !== undefined ? xHandForm(item, xForm) : ''}`;
        })
        .join('')}</ul>`
    : '';

const DAY_MS = 86_400_000;

/** Brouillon à publier : du jour de son créneau jusqu'à deux jours après, tant qu'il n'est pas publié. */
/** L'app suit un brouillon une semaine pour voir s'il a été publié (settle.rs, FOLLOW_DAYS) : il t'attend aussi longtemps. */
const FOLLOW_DAYS = 7;

const isTodo = (item: Item, net: string, d: Direct, today: string, now: number) =>
  (d.manual || net === 'tiktok') &&
  (d.state === 'draft' || d.state === 'waiting') &&
  !!item.slot &&
  (item.localDate ?? '') <= today &&
  Date.parse(item.slot) > now - FOLLOW_DAYS * DAY_MS;

/** Les vidéos à publier toi-même (une par réseau), pour compter ce qui t'attend. */
export const videoTodos = (ov: Overview) => {
  const today = todayIso(ov.now);
  const now = Date.parse(ov.now);
  return ov.toPublish.flatMap((item) => Object.entries(item.direct).filter(([net, d]) => isTodo(item, net, d, today, now)).map(() => item));
};

/** Brouillon d'un jour passé : on rappelle quand il était prévu. */
const lateLabel = (item: Item, today: string) =>
  item.localDate && item.localDate !== today ? `prévu le ${esc(shortDay(item.localDate))} · ` : '';

/** Vignette et accroche d'une ligne « à publier » : la vidéo, ce que c'est, où et quand. */
const handHead = (item: Item, net: string, today: string, where: string) => {
  const img = fileUrl(item.poster ?? item.thumb);
  const when = item.localDate && item.localDate < today ? `<span class="late">en retard · prévu le ${esc(shortDay(item.localDate))} à ${esc(item.localTime ?? '')}</span>` : `aujourd’hui ${esc(item.localTime ?? '')}`;
  return `${img ? `<img class="hand-thumb" src="${img}" alt="" loading="lazy" />` : '<span class="hand-thumb"></span>'}
    <span class="hand-text">
      <span class="hand-hook">${hookHtml(item.hook)}${item.locale ? ` <span class="lang-badge">${esc(item.locale.toUpperCase())}</span>` : ''}</span>
      <span class="hand-meta">${esc(PLATFORM_LABEL[net] ?? net)} · ${when} · ${esc(item.gameName)}</span>
      <span class="hand-meta">${where}</span>
    </span>`;
};

/** Où poster une vidéo depuis l'ordinateur, réseau par réseau, et à quoi ressemble l'adresse du post. */
const HAND_SITE: Record<string, [string, string, string]> = {
  instagram: ['https://www.instagram.com/', 'instagram.com', 'Adresse du Reel (facultatif) : https://www.instagram.com/reel/…'],
  tiktok: ['https://www.tiktok.com/upload', 'tiktok.com', 'Adresse de la vidéo (facultatif) : https://www.tiktok.com/@…'],
  youtube: ['https://studio.youtube.com/', 'YouTube Studio', 'Adresse du Short (facultatif) : https://youtube.com/shorts/…'],
};
const handCaption = (item: Item, net: string) =>
  net === 'tiktok' ? item.captions.tiktok : net === 'youtube' ? `${item.captions.youtubeTitle}\n\n${item.captions.youtubeDescription}` : item.captions.instagram;

/** Vidéo que tu publies toi-même : à télécharger (ou déjà dans Photos), légende à copier, « C'est publié ». */
const byHandRow = (item: Item, net: string, d: Direct, today: string, n: number, url: string | undefined) => {
  const key = esc(`${item.key}|${net}`);
  const id = `todo-${net}-${n}`;
  const [site, where, hint] = HAND_SITE[net] ?? HAND_SITE.instagram;
  const photos = d.state === 'draft' && d.message ? ` · vidéo dans ${esc(d.message)}` : '';
  return `<div class="hand-row by-hand" style="--project:${esc(item.gameColor)};--project-light:color-mix(in oklch, ${esc(item.gameColor)} 55%, white)">
    ${handHead(item, net, today, `à publier sur <a href="${site}" data-link>${where}</a>${photos}`)}
    <span class="todo-actions">
      ${item.video ? `<button class="small" data-download="${esc(item.key)}">Télécharger la vidéo</button>` : '<button class="small" disabled>Vidéo pas encore rendue</button>'}
      <button class="small" data-copy="${id}">Copier la légende</button>
      ${item.locale ? '' : `<button class="ghost small" data-stock-back="${esc(`${item.gameId}|${item.postId}`)}" title="Elle reste validée, sans date : tu la retrouves en haut de Contenus">Remettre en stock</button>`}
      ${url === undefined ? `<button class="primary small" data-by-hand="${key}">C’est publié</button>` : ''}
    </span>
    <pre class="todo-caption" data-caption="${id}">${esc(handCaption(item, net))}</pre>
    ${url === undefined ? '' : `<form class="todo-done" data-by-hand-form="${key}" novalidate>
      <input type="url" value="${esc(url)}" data-by-hand-url="${key}" placeholder="${hint}" />
      <button class="primary small" type="submit">Marquer publié</button>
      <button class="ghost small" type="button" data-by-hand-cancel="${key}">Annuler</button>
    </form>`}
  </div>`;
};

/** Une vidéo à publier toi-même sur un réseau : où elle t'attend, et sa ligne avec ses gestes. */
export type VideoTodo = { item: Item; net: string; direct: Direct; byHand: boolean; where: string; html: string };

/** Les vidéos à publier toi-même, une par réseau, chacune avec sa ligne. */
export const videoTodoRows = (ov: Overview, today: string, forms: Map<string, string>, linked: (net: string, account: string) => boolean): VideoTodo[] => {
  const now = Date.parse(ov.now);
  let byHand = 0;
  return ov.toPublish.flatMap((item) =>
    Object.entries(item.direct)
      .filter(([net, d]) => isTodo(item, net, d, today, now))
      .map(([net, d]) => {
        if (d.unlinked && !linked(net, d.account))
          return { item, net, direct: d, byHand: true, where: `à publier sur ${(HAND_SITE[net] ?? HAND_SITE.instagram)[1]}`, html: byHandRow(item, net, d, today, byHand++, forms.get(`${item.key}|${net}`)) };
        const late = lateLabel(item, today);
        const where =
          (net === 'youtube' && d.id
            ? `<a href="https://studio.youtube.com/video/${esc(d.id)}/edit" data-link>Ouvrir dans YouTube Studio</a>`
            : net === 'instagram'
              ? d.state === 'draft' ? `vidéo dans ${esc(d.message ?? 'Photos')}` : 'vidéo pas encore dans Photos'
              : d.state === 'draft' ? 'dans ta boîte de réception TikTok' : late ? 'brouillon pas encore envoyé' : 'brouillon envoyé ce matin');
        const music = (net === 'tiktok' || net === 'instagram') && item.music ? ` · musique : « ${esc(item.music.title)} » — ${esc(item.music.artist)}` : '';
        return {
          item, net, direct: d, byHand: false, where: `${where}${music}`,
          html: `<div class="hand-row" style="--project:${esc(item.gameColor)};--project-light:color-mix(in oklch, ${esc(item.gameColor)} 55%, white)">
          ${handHead(item, net, today, `${where}${music}`)}
          <span class="todo-actions"><button class="primary small" data-open="${esc(item.key)}">Légende et vidéo</button></span>
        </div>`,
        };
      }),
  );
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
export const alertsView = (health: Health, projects: Project[]) => {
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

  if (publishing.length && directCount(health) === 0) {
    rows.push(
      alertRow(
        'todo',
        'Aucun compte relié : les vidéos se préparent, mais rien ne sera publié. Chaque projet relie ses comptes dans ses Réglages.',
        `<button class="small" data-go-project="${esc(publishing[0].id)}|settings">Relier les comptes de ${esc(publishing[0].name)}</button>`,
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
  if (!d) return `${label} : pas de compte relié, ne part pas`;
  if (d.state === 'sending') return `${label} : publication en cours`;
  if (d.state === 'failed') return `${label} : échec${d.message ? ` (${d.message})` : ''}`;
  if (d.state === 'published') return `${label} : publié`;
  if (d.unlinked && d.state === 'scheduled') return `${label} : programmé par toi, dans l’app du réseau`;
  if (d.unlinked) return `${label} : à publier toi-même, la vidéo arrive dans Photos le jour venu`;
  if (p === 'youtube' && d.manual) return 'YouTube : brouillon privé sur ta chaîne, à rendre public depuis YouTube Studio';
  if (p === 'youtube') return 'YouTube programmé sur ta chaîne';
  if (p === 'instagram' && d.manual)
    return d.state === 'draft'
      ? `Instagram : brouillon prêt (vidéo dans ${d.message ?? 'Photos'}), à publier depuis l’app Instagram avec sa légende`
      : `Instagram : brouillon, la vidéo arrive dans Photos le jour J${d.message ? ` (dernier essai : ${d.message})` : ''}`;
  if (p === 'instagram') return `Instagram : publié par l’app à l’heure prévue${d.message ? ` (dernier essai : ${d.message})` : ''}`;
  if (p === 'x') return `X : publié par Iris dans Chrome à l’heure prévue${d.message ? ` (dernier essai : ${d.message})` : ''}`;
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
    <summary><span class="cap-name">${icon('chevronDown', 15)}${label}</span><button class="ghost small copy" data-copy="${id}">${icon('copy', 13)} Copier</button></summary>
    <pre data-caption="${id}">${esc(text)}</pre>
  </details>`;

export const drawerView = (item: Item, rendering: boolean, platforms: string[], resending = false, xForm?: string, moment = '') => {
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
      <p class="kicker">${esc(item.gameName)}${item.locale ? ` · en ${esc(languageLabel(item.locale))}` : ''} · ${esc(PILLAR_LABEL[item.pillar] ?? item.pillar)}${item.generated ? ' · écrit par Iris' : ''}</p>
      <h2>${hookHtml(item.hook)}</h2>
      <p class="when">${item.slot ? `${icon('clock', 14)}${esc(dateTime(item.slot))}` : ''} <span class="badge ${item.status}">${STATUS_LABEL[item.status]}</span></p>
    </div>
    <button class="ghost icon-btn close" data-action="close" aria-label="Fermer">${icon('x', 16)}</button>
  </div>
  <div class="drawer-body">
    <div class="media">${media}${item.video ? `<button class="ghost small media-download" data-download="${esc(item.key)}">${icon('download', 14)} Télécharger la vidéo</button>` : ''}</div>
    <div class="details">
      <p class="status-line">${statusLine(item)}</p>
      ${moment ? `<div class="drawer-when">${moment}</div>` : ''}
      ${item.error ? `<p class="error-box">${esc(item.error)}</p>` : ''}
      ${netsList(item, resending, xForm)}
      ${musicBlock(item)}
      <h3>Textes par réseau</h3>
      ${on('tiktok') ? captionBlock('TikTok', c.tiktok, 'tiktok') : ''}
      ${on('instagram') ? captionBlock('Instagram', c.instagram, 'instagram') : ''}
      ${on('youtube') ? captionBlock('YouTube Shorts', `${c.youtubeTitle}\n\n${c.youtubeDescription}`, 'youtube') : ''}
      ${on('facebook') ? captionBlock('Facebook', `${c.facebookTitle}\n\n${c.facebook}`, 'facebook') : ''}
      ${on('x') ? captionBlock('X', c.x, 'x') : ''}
      <div class="drawer-actions">
        ${item.status !== 'skipped' ? `<button data-story-from="${esc(`${item.gameId}|video:${item.key}`)}" title="Une story Instagram avec cette vidéo, à retoucher puis valider">${icon('phone', 14)} Faire une story</button>` : ''}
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
