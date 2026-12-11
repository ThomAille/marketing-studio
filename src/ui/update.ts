import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { dateShort, esc } from './format';
import { icon } from './icons';
import { rerender, toast } from './state';

/**
 * Nouvelle version de l'app : la dernière release publiée sur GitHub, relue par le moteur au plus
 * toutes les 6 heures (update.rs). Une pastille dans la barre du haut l'annonce, avec ses nouveautés
 * et le .dmg à télécharger ; « Plus tard » la fait disparaître jusqu'à la version suivante.
 * Réglages › Installation montre toujours la version de l'app et la dernière publiée.
 */

type Release = { version: string; page: string; dmg: string | null; published: string | null; changes: string[] };
type Update = {
  current: string;
  latest: Release | null;
  available: boolean;
  dismissed: boolean;
  checkedAt: string | null;
  error: string | null;
  standalone: boolean;
};

const U = { data: null as Update | null, busy: false };

/** Relit l'état (GitHub seulement s'il est temps, ou tout de suite avec `force`). */
export async function loadUpdate(force = false) {
  try {
    U.data = await invoke<Update>('update_status', { force });
  } catch {
    /* sans réponse, rien à annoncer */
  }
  refreshSlot();
}

const available = (u: Update | null): u is Update & { latest: Release } => !!u?.available && !!u.latest;

/** La pastille de la barre du haut : seulement quand une version plus récente attend, pas remise à plus tard. */
export function updatePill() {
  const u = U.data;
  if (!available(u) || u.dismissed) return '';
  return `<details class="ed-menu inst-menu upd-menu"><summary title="Nouvelle version de l’app"><span class="inst-pill new"><span class="inst-dot"></span><b>Nouvelle version</b> · ${esc(u.latest.version)}</span></summary>${popover(u)}</details>`;
}

const changesList = (r: Release) =>
  r.changes.length ? `<p class="ed-pop-label">Nouveautés</p><ul class="upd-changes">${r.changes.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : '';

/** Comment passer à la nouvelle version : l'app du .dmg, ou le dossier de développement. */
function steps(u: Update & { latest: Release }) {
  if (!u.standalone) {
    return `<p class="upd-text">Cette app tourne depuis le dossier du dépôt : récupère la version avec <code>git pull</code> sur la branche main.</p>`;
  }
  return `<p class="ed-pop-label">Pour l’installer</p><ol class="upd-steps">
      <li>Télécharge le .dmg (il arrive dans Téléchargements).</li>
      <li>Quitte Marketing Studio (⌘Q), ouvre le .dmg et glisse l’app dans Applications, en remplaçant l’ancienne.</li>
      <li>Relance-la : tes projets, tes réglages et tes comptes restent, ils ne sont pas dans l’app.</li>
    </ol>`;
}

function actions(u: Update & { latest: Release }, withLater: boolean) {
  const r = u.latest;
  const main = u.standalone && r.dmg
    ? `<button class="small primary" data-update-open="${esc(r.dmg)}">${icon('download', 13)} Télécharger la ${esc(r.version)}</button>`
    : '';
  return `<div class="upd-acts">${main}
      <button class="small" data-update-open="${esc(r.page)}">${icon('external', 13)} Voir sur GitHub</button>
      ${withLater ? `<button class="small ghost" data-update-later="${esc(r.version)}">Plus tard</button>` : ''}
    </div>`;
}

function popover(u: Update & { latest: Release }) {
  return `<div class="ed-pop inst-pop upd-pop">
    <p class="upd-title">${icon('rocket', 15)} <b>Marketing Studio ${esc(u.latest.version)}</b> est sortie</p>
    <p class="upd-text">Tu as la ${esc(u.current)}.</p>
    ${changesList(u.latest)}
    ${steps(u)}
    ${actions(u, true)}
  </div>`;
}

/** Réglages › Installation : la version de l'app, et la dernière publiée. */
export function updateView() {
  const u = U.data;
  if (!u) return '';
  const checked = u.checkedAt ? `vérifié ${esc(dateShort(u.checkedAt))}` : 'pas encore vérifié';
  const state = available(u)
    ? `<p><b>La ${esc(u.latest.version)} est sortie</b> : tu as la ${esc(u.current)}.</p>${changesList(u.latest)}${steps(u)}${actions(u, false)}`
    : u.latest
      ? `<p>À jour : c’est la dernière version publiée (${checked}).</p>`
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
    const later = t.closest<HTMLElement>('[data-update-later]')?.dataset.updateLater;
    if (later) {
      try {
        U.data = await invoke<Update>('update_dismiss', { version: later });
      } catch (e) {
        toast(String(e), 'error');
      }
      refreshSlot();
      toast('D’accord : elle reste dans Réglages › Installation');
      return;
    }
    if (t.closest('[data-update-check]')) {
      U.busy = true;
      rerender();
      await loadUpdate(true);
      U.busy = false;
      const u = U.data;
      toast(available(u) ? `La ${u.latest.version} est sortie` : u?.error ? `Vérification impossible : ${u.error}` : 'L’app est à jour');
      rerender();
    }
  });
  // L'app reste souvent ouverte des jours : on regarde toutes les heures (GitHub n'est relu que toutes les 6 heures).
  setInterval(() => void loadUpdate(), 60 * 60 * 1000);
}
