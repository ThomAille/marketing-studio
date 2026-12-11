import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { chat } from './chatState';
import { dateShort, esc } from './format';
import { icon } from './icons';
import { modelsRunning } from './models';
import { app, rerender, toast } from './state';

/**
 * Nouvelle version de l'app : la dernière release publiée sur GitHub, relue par le moteur au plus
 * toutes les 6 heures (engine/update). L'app installée depuis le .dmg la télécharge et la vérifie
 * seule, puis l'installe quand on la quitte, ou tout de suite avec « Redémarrer ». La pastille de la
 * barre du haut suit tout cela ; « Plus tard » la cache jusqu'à la version suivante. Si l'app ne peut
 * pas se remplacer elle-même, la pastille donne le .dmg et les étapes à la main. Réglages ›
 * Installation montre toujours la version de l'app et la dernière publiée.
 */

type Release = { version: string; page: string; dmg: string | null; published: string | null; changes: string[] };
type AutoState = 'off' | 'idle' | 'manual' | 'downloading' | 'checking' | 'ready' | 'failed';
type Update = {
  current: string;
  latest: Release | null;
  available: boolean;
  dismissed: boolean;
  checkedAt: string | null;
  error: string | null;
  standalone: boolean;
  auto: { state: AutoState; pct: number | null; reason: string | null };
  justUpdated: string | null;
};
type Avail = Update & { latest: Release };

const U = { data: null as Update | null, busy: false, timer: 0 };

/** Relit l'état (GitHub seulement s'il est temps, ou tout de suite avec `force`). */
export async function loadUpdate(force = false) {
  try {
    U.data = await invoke<Update>('update_status', { force });
  } catch {
    /* sans réponse, rien à annoncer */
  }
  if (U.data?.justUpdated) toast(`Marketing Studio est passée en ${U.data.justUpdated}`);
  refreshSlot();
  follow();
}

const available = (u: Update | null): u is Avail => !!u?.available && !!u.latest;
const working = (u: Update) => u.auto.state === 'downloading' || u.auto.state === 'checking';

/** Pendant le téléchargement et la vérification, l'état se relit toutes les 1,5 s. */
function follow() {
  const u = U.data;
  const busy = !!u && working(u);
  if (busy && !U.timer) {
    U.timer = window.setInterval(async () => {
      const before = U.data?.auto.state;
      try {
        U.data = await invoke<Update>('update_status', { force: false });
      } catch {
        return;
      }
      refreshSlot();
      if (U.data && !working(U.data)) {
        window.clearInterval(U.timer);
        U.timer = 0;
        if (before !== U.data.auto.state) rerender();
      }
    }, 1500);
  } else if (!busy && U.timer) {
    window.clearInterval(U.timer);
    U.timer = 0;
  }
}

/** Ce qui empêche de redémarrer tout de suite : il serait coupé. */
function restartBlocker() {
  if (app.running) return 'un passage est en cours';
  if (chat.busy) return 'Claude répond encore';
  if (modelsRunning().length) return 'un modèle d’IA s’installe';
  return null;
}

/** La pastille de la barre du haut : seulement quand une version plus récente attend, pas remise à plus tard. */
export function updatePill() {
  const u = U.data;
  if (!available(u) || u.dismissed) return '';
  const v = esc(u.latest.version);
  const a = u.auto;
  const summary =
    a.state === 'ready' ? `<span class="inst-pill new"><span class="inst-dot"></span><b>Mise à jour prête</b> · ${v}</span>`
    : a.state === 'downloading' ? `<span class="inst-pill new">${a.pct !== null ? `<span class="inst-ring" style="--p:${a.pct}"></span>` : '<span class="spinner"></span>'}<b>Mise à jour</b> · ${v}</span>`
    : a.state === 'checking' ? `<span class="inst-pill new"><span class="spinner"></span><b>Mise à jour</b> · ${v}</span>`
    : `<span class="inst-pill new"><span class="inst-dot"></span><b>Nouvelle version</b> · ${v}</span>`;
  return `<details class="ed-menu inst-menu upd-menu"><summary title="Nouvelle version de l’app">${summary}</summary>
    <div class="ed-pop inst-pop upd-pop">
      <p class="upd-title">${icon('rocket', 15)} <b>Marketing Studio ${v}</b> ${a.state === 'ready' ? 'est prête' : 'est sortie'}</p>
      <p class="upd-text">Tu as la ${esc(u.current)}.</p>
      ${changesList(u.latest)}
      ${body(u, true)}
    </div></details>`;
}

const changesList = (r: Release) =>
  r.changes.length ? `<p class="ed-pop-label">Nouveautés</p><ul class="upd-changes">${r.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '';

const later = (r: Release) => `<button class="small ghost" data-update-later="${esc(r.version)}">Plus tard</button>`;

/** Ce que l'app fait de la nouvelle version, et ce que l'utilisateur peut faire. */
function body(u: Avail, inPill: boolean) {
  const r = u.latest;
  const a = u.auto;
  if (a.state === 'ready') {
    const why = restartBlocker();
    return `<p class="upd-text">Elle s’installe toute seule quand tu quittes l’app. Pour l’avoir tout de suite, redémarre : l’app se ferme et se rouvre en quelques secondes, tes projets ne bougent pas.</p>
      ${why ? `<p class="upd-text muted">Pas maintenant : ${esc(why)}.</p>` : ''}
      <div class="upd-acts"><button class="small primary" data-update-restart ${why || U.busy ? 'disabled' : ''}>${icon('refresh', 13)} Redémarrer et mettre à jour</button>${inPill ? later(r) : ''}</div>`;
  }
  if (a.state === 'downloading' || a.state === 'checking') {
    const step = a.state === 'checking' ? 'Vérification de la signature…' : `Téléchargement${a.pct !== null ? ` : ${a.pct} %` : '…'}`;
    return `<p class="upd-text"><b>${step}</b></p><span class="ip-bar"><i style="width:${a.state === 'checking' ? 100 : a.pct ?? 5}%"></i></span>
      <p class="upd-text">Tu peux continuer : elle s’installera quand tu quitteras l’app.</p>`;
  }
  if (!u.standalone) {
    return `<p class="upd-text">Cette app tourne depuis le dossier du dépôt : récupère la version avec <code>git pull</code> sur la branche main.</p>
      <div class="upd-acts"><button class="small" data-update-open="${esc(r.page)}">${icon('external', 13)} Voir sur GitHub</button>${inPill ? later(r) : ''}</div>`;
  }
  const reason = a.state === 'failed'
    ? `<p class="upd-text">La mise à jour automatique a échoué : ${esc(a.reason ?? 'raison inconnue')}.</p>
       <div class="upd-acts"><button class="small" data-update-check>${icon('refresh', 13)} Réessayer</button></div>`
    : a.state === 'manual' && a.reason ? `<p class="upd-text">Pas de mise à jour automatique : ${esc(a.reason)}.</p>` : '';
  return `${reason}<p class="ed-pop-label">À la main</p><ol class="upd-steps">
      <li>Télécharge le .dmg (il arrive dans Téléchargements).</li>
      <li>Quitte Marketing Studio (⌘Q), ouvre le .dmg et glisse l’app dans Applications, en remplaçant l’ancienne.</li>
      <li>Relance-la : tes projets, tes réglages et tes comptes restent, ils ne sont pas dans l’app.</li>
    </ol>
    <div class="upd-acts">${r.dmg ? `<button class="small primary" data-update-open="${esc(r.dmg)}">${icon('download', 13)} Télécharger la ${esc(r.version)}</button>` : ''}
      <button class="small" data-update-open="${esc(r.page)}">${icon('external', 13)} Voir sur GitHub</button>${inPill ? later(r) : ''}</div>`;
}

/** Réglages › Installation : la version de l'app, et la dernière publiée. */
export function updateView() {
  const u = U.data;
  if (!u) return '';
  const checked = u.checkedAt ? `vérifié ${esc(dateShort(u.checkedAt))}` : 'pas encore vérifié';
  const auto = u.standalone ? ' Les nouvelles versions s’installent toutes seules quand tu quittes l’app.' : '';
  const state = available(u)
    ? `<p><b>La ${esc(u.latest.version)} ${u.auto.state === 'ready' ? 'est prête' : 'est sortie'}</b> : tu as la ${esc(u.current)}.</p>${changesList(u.latest)}${body(u, false)}`
    : u.latest
      ? `<p>À jour : c’est la dernière version publiée (${checked}).${auto}</p>`
      : `<p>Dernière version publiée inconnue (${checked}).</p>`;
  return `<section class="card su-card upd-card">
    <div class="su-row ${available(u) ? 'todo' : 'ok'}"><span class="su-mark">${icon(available(u) ? 'rocket' : 'check', 14)}</span>
      <div class="su-text"><strong>Marketing Studio ${esc(u.current)}</strong>${state}${u.error ? `<p class="hint">Dernière vérification manquée : ${esc(u.error)}.</p>` : ''}</div>
    </div>
    <div class="su-foot"><button class="ghost small" data-update-check ${U.busy ? 'disabled' : ''}>${icon('refresh', 13)} Rechercher une nouvelle version</button>
      <span class="hint">L’app regarde toute seule sur GitHub au lancement, puis toutes les 6 heures.</span></div>
  </section>`;
}

/** Redessine la pastille seule, en gardant son détail ouvert. */
function refreshSlot() {
  const slot = document.getElementById('upd-slot');
  if (!slot) return;
  const open = !!slot.querySelector('details[open]');
  slot.innerHTML = updatePill();
  if (open) slot.querySelector('details')?.setAttribute('open', '');
}

export function initUpdate() {
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const url = t.closest<HTMLElement>('[data-update-open]')?.dataset.updateOpen;
    if (url) {
      await openUrl(url).catch((e) => toast(String(e), 'error'));
      if (url.endsWith('.dmg')) toast('Téléchargement lancé : le .dmg arrive dans Téléchargements');
      return;
    }
    const version = t.closest<HTMLElement>('[data-update-later]')?.dataset.updateLater;
    if (version) {
      try {
        U.data = await invoke<Update>('update_dismiss', { version });
      } catch (e) {
        toast(String(e), 'error');
      }
      refreshSlot();
      toast(U.data?.auto.state === 'ready' ? 'D’accord : elle s’installera quand tu quitteras l’app' : 'D’accord : elle reste dans Réglages › Installation');
      return;
    }
    if (t.closest('[data-update-restart]')) {
      U.busy = true;
      refreshSlot();
      try {
        const v = await invoke<string>('update_restart');
        toast(`Installation de la ${v} : l’app se rouvre dans un instant`);
      } catch (e) {
        U.busy = false;
        toast(String(e), 'error');
        refreshSlot();
      }
      return;
    }
    if (t.closest('[data-update-check]')) {
      U.busy = true;
      rerender();
      await loadUpdate(true);
      U.busy = false;
      const u = U.data;
      toast(
        !available(u) ? (u?.error ? `Vérification impossible : ${u.error}` : 'L’app est à jour')
        : working(u) ? `La ${u.latest.version} est sortie : téléchargement en cours`
        : `La ${u.latest.version} est sortie`,
      );
      rerender();
    }
  });
  // L'app reste souvent ouverte des jours : on regarde toutes les heures (GitHub n'est relu que toutes les 6 heures).
  setInterval(() => void loadUpdate(), 60 * 60 * 1000);
}
