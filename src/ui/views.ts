import type { Health, Item, Overview, ProfileAccounts } from './api';
import {
  PILLAR_LABEL,
  PLATFORM_LABEL,
  STATUS_LABEL,
  dateShort,
  dateTime,
  dayLabel,
  esc,
  fileUrl,
  hookHtml,
  shortDay,
  todayIso,
} from './format';

const platformChips = (platforms: string[], results: Item['results'] = {}) =>
  platforms
    .map((p) => {
      const r = results[p];
      const cls = r ? (r.success ? 'ok' : 'ko') : '';
      return `<span class="chip ${cls}">${esc(PLATFORM_LABEL[p] ?? p)}</span>`;
    })
    .join('');

const card = (item: Item) => {
  const img = fileUrl(item.poster ?? item.thumb);
  return `
  <button class="post-card status-${item.status}" data-open="${esc(item.key)}" style="--project: ${esc(item.gameColor)}">
    <div class="thumb">${img ? `<img src="${img}" alt="" loading="lazy" />` : ''}
      ${item.video ? '<span class="play" aria-hidden="true">▶</span>' : ''}
    </div>
    <div class="card-body">
      <div class="card-meta">
        <span class="time">${esc(item.localTime ?? '')}</span>
        <span class="badge ${item.status}">${STATUS_LABEL[item.status]}</span>
      </div>
      <p class="hook">${hookHtml(item.hook)}</p>
      <div class="card-foot">
        <span class="pillar"><span class="project-dot"></span>${esc(item.gameName)} · ${esc(PILLAR_LABEL[item.pillar] ?? item.pillar)}</span>
        ${item.error && item.status !== 'published' ? '<span class="warn" title="Voir le détail">⚠</span>' : ''}
      </div>
    </div>
  </button>`;
};

export const weekView = (ov: Overview, visible: (gameId: string) => boolean) => {
  const today = todayIso(ov.now);
  return ov.days
    .map((d) => ({ ...d, items: d.items.filter((i) => visible(i.gameId)) }))
    .map((day) => {
      const { weekday, day: num } = dayLabel(day.date);
      const past = day.date < today;
      return `
      <div class="day ${day.date === today ? 'today' : ''} ${past ? 'past' : ''}">
        <div class="day-head"><span class="wd">${esc(weekday)}</span><span class="num">${esc(num)}</span></div>
        <div class="day-items">
          ${day.items.length ? day.items.map(card).join('') : `<p class="empty">${past ? '—' : 'Aucun post'}</p>`}
        </div>
      </div>`;
    })
    .join('');
};

export const skippedView = (items: Item[]) =>
  items.length
    ? `<h2>Retirés de la file <span class="count">${items.length}</span></h2>
       <div class="skipped-list">${items
         .map(
           (i) => `<div class="card skipped-item"><span>${hookHtml(i.hook)}</span>
             <span class="muted">${esc(i.gameName)}</span>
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
export const alertsView = (health: Health, accounts: ProfileAccounts[] | null) => {
  const rows: string[] = [];

  const uploadPostOk = health.apiKey && accounts !== null && accounts.every((p) => !p.error && p.accounts.some((a) => a.connected));
  const checking = health.apiKey && accounts === null;
  if (directCount(health) === 0 && !uploadPostOk && !checking) {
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

  if (!health.scheduleProgram) {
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
          `${esc(r.gameName)} : réserve presque vide${r.until ? ` (dernier post le ${esc(shortDay(r.until))})` : ''} et CLI <code>claude</code> introuvable pour en écrire d’autres.`,
        ),
      );
    }
  }

  if (health.musicCount === 0) {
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
  if (p === 'youtube') return 'YouTube programmé sur ta chaîne';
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
      return `Programmé : ${item.platforms.map((p) => esc(route(item, p))).join(' · ') || 'aucun réseau'}.`;
    case 'published':
      return `Publié${where ? ` sur ${esc(where)}` : ''}.`;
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
  const results = Object.entries(item.results);
  const c = item.captions;
  return `
  <div class="drawer-head">
    <div>
      <p class="eyebrow">${esc(item.gameName)} · ${esc(PILLAR_LABEL[item.pillar] ?? item.pillar)}${item.generated ? ' · écrit par Claude' : ''}</p>
      <h2>${hookHtml(item.hook)}</h2>
      <p class="when">${item.slot ? esc(dateTime(item.slot)) : ''} <span class="badge ${item.status}">${STATUS_LABEL[item.status]}</span></p>
    </div>
    <button class="ghost close" data-action="close" aria-label="Fermer">✕</button>
  </div>
  <div class="drawer-body">
    <div class="media">${media}</div>
    <div class="details">
      <p class="status-line">${statusLine(item)}</p>
      ${item.error ? `<p class="error-box">${esc(item.error)}</p>` : ''}
      ${results.length ? `<div class="chips">${platformChips(item.platforms, item.results)}</div>
        <ul class="links">${results
          .map(([p, r]) =>
            r.url
              ? `<li><a href="${esc(r.url)}" data-link>Voir sur ${esc(PLATFORM_LABEL[p] ?? p)}</a></li>`
              : `<li class="muted">${esc(PLATFORM_LABEL[p] ?? p)} : ${esc(r.message ?? (r.success ? 'publié' : 'échec'))}</li>`,
          )
          .join('')}</ul>` : ''}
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
