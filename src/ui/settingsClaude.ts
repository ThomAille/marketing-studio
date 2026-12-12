import { invoke } from '@tauri-apps/api/core';
import { EFFORTS, MODELS } from './chatComposer';
import { chat } from './chatState';
import { MODES, type Mode } from './chatView';
import { dateShort, esc, usd } from './format';
import { icon } from './icons';

/**
 * Réglages › Claude : comment il travaille dans toutes les conversations (page Claude, création,
 * éditeurs) qui n'ont rien choisi pour elles-mêmes, et les commandes qu'il lance sans demander.
 */

type Defaults = { mode: Mode; model: string | null; effort: string | null };

/** Le compteur du coût de Claude (costs.rs), au prix de l'API. */
type Period = { label: string; usd: number; sonnet: number; haiku: number; calls: number };
type Line = { id: string; label: string; usd: number; calls: number; units: number };
type Kind = { kind: string; label: string; contents: number; average: number; max: number };
type Content = { context: string; projectName: string; label: string; title: string; usd: number; turns: number };
type Costs = { since: string | null; periods: Period[]; sources: Line[]; projects: Line[]; kinds: Kind[]; contents: Content[] };

const S = { d: null as Defaults | null, error: null as string | null, costs: null as Costs | null };

export async function loadClaudeSettings() {
  try {
    const [d, agreements] = await Promise.all([invoke<Defaults>('claude_defaults'), invoke<typeof chat.agreements>('chat_agreements')]);
    S.d = d;
    chat.agreements = agreements;
    S.error = null;
  } catch (e) {
    S.error = String(e);
  }
  // Sans compteur lisible, le reste de la page s'affiche quand même.
  S.costs = await invoke<Costs>('claude_costs').catch(() => null);
}

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

const linesTable = (lines: Line[], what: string) =>
  `<table class="table"><thead><tr><th>${esc(what)}</th><th class="num">Appels</th><th class="num">Coût</th></tr></thead><tbody>${lines
    .map((l) => `<tr><td>${esc(l.label)}${l.units ? ` <span class="muted">· ${l.units} demandés</span>` : ''}</td><td class="num">${l.calls}</td><td class="num">${usd(l.usd)}</td></tr>`)
    .join('')}</tbody></table>`;

function costsView() {
  const c = S.costs;
  const head = `<div class="block-title"><span>${icon('chart', 14)} Ce que coûte Claude</span><span class="muted">${
    c?.since ? `au prix de l’API, depuis le ${esc(dateShort(c.since))}` : 'au prix de l’API'
  }</span></div>`;
  if (!c?.since) return `<section class="card block">${head}<p class="muted">Rien encore : le compteur démarre à la prochaine réponse de Claude.</p></section>`;
  const periods = c.periods
    .map((p) => `<div class="cost-tile"><span class="cost-label">${esc(p.label)}</span><strong>${usd(p.usd)}</strong>
      <span class="hint">${plural(p.calls, 'appel', 'appels')}</span>
      <span class="hint">avec Sonnet 5.5 : ${usd(p.sonnet)}<br>avec Haiku 5.5 : ${usd(p.haiku)}</span></div>`)
    .join('');
  const kinds = c.kinds.length
    ? `<p class="cost-h">Ce que coûte un contenu</p>
      <table class="table"><thead><tr><th>Sorte</th><th class="num">Nombre</th><th class="num">En moyenne</th><th class="num">Le plus cher</th></tr></thead><tbody>${c.kinds
        .map((k) => `<tr><td>${esc(k.label)}</td><td class="num">${k.contents}</td><td class="num">${usd(k.average)}</td><td class="num">${usd(k.max)}</td></tr>`)
        .join('')}</tbody></table>`
    : '';
  const contents = c.contents.length
    ? `<p class="cost-h">Les plus chers</p>
      <table class="table"><thead><tr><th>Contenu ou conversation</th><th>Sorte</th><th class="num">Tours</th><th class="num">Coût</th></tr></thead><tbody>${c.contents
        .map((x) => `<tr><td>${esc(x.title)} <span class="muted">· ${esc(x.projectName)}</span></td><td>${esc(x.label)}</td><td class="num">${x.turns}</td><td class="num">${usd(x.usd)}</td></tr>`)
        .join('')}</tbody></table>`
    : '';
  const sources = c.sources.length ? `<p class="cost-h">Sur 30 jours, par usage</p>${linesTable(c.sources, 'Usage')}` : '';
  const projects = c.projects.length > 1 ? `<p class="cost-h">Sur 30 jours, par projet</p>${linesTable(c.projects, 'Projet')}` : '';
  return `<section class="card block">${head}
    <div class="cost-periods">${periods}</div>
    ${kinds}${contents}${sources}${projects}
    <p class="hint">Calculé sur les jetons de chaque appel, au prix public de l’API Claude. Avec un abonnement Claude, rien n’est facturé en plus : ce compteur dit ce que coûterait l’app si elle payait Claude à l’usage. « Avec Sonnet 5.5 » et « avec Haiku 5.5 » : les mêmes jetons au prix de ces modèles. Les images de Codex et les réponses interrompues ne sont pas comptées.</p>
  </section>`;
}

export function claudeView() {
  const d = S.d;
  if (!d) return S.error ? `<p class="error-box">${esc(S.error)}</p>` : '<p class="muted">Chargement…</p>';
  const agreements = chat.agreements.length
    ? chat.agreements
        .map((a) => `<div class="agreement"><code title="${esc(a.pattern)}">${esc(a.pattern)}</code><span class="muted">${esc(dateShort(a.at))}</span>
          <button class="ghost icon-btn" data-agreement-remove="${esc(a.pattern)}" title="Retirer l’accord" aria-label="Retirer l’accord">${icon('x', 12)}</button></div>`)
        .join('')
    : '<p class="muted">Aucune pour l’instant. Quand Claude demande à lancer une commande, « Toujours… » l’ajoute ici.</p>';
  return `<div class="claude-settings">
    <section class="card block">
      <div class="block-title"><span>Ce que Claude peut faire</span><span class="muted">quand il veut modifier un contenu, un fichier ou lancer une commande</span></div>
      <div class="claude-modes">${MODES.map((m) => `<button class="pub-radio ${m.id === d.mode ? 'on' : ''}" data-claude-mode="${m.id}"><span class="o"></span><span><strong>${icon(m.icon, 13)} ${esc(m.label)}</strong><span class="hint">${esc(m.about)}</span></span></button>`).join('')}</div>
      <p class="hint">Le fichier des secrets (.env) et les commandes risquées se demandent toujours, quel que soit ce choix.</p>
    </section>
    <section class="card block">
      <div class="block-title"><span>Modèle et réflexion</span></div>
      <div class="cs-row two">
        <label>Modèle<select data-claude-model>${MODELS.map((m) => `<option value="${esc(m.id ?? '')}" ${m.id === d.model ? 'selected' : ''}>${esc(m.id ? `${m.label} : ${m.about}` : 'Automatique : Claude choisit')}</option>`).join('')}</select></label>
        <label>Réflexion<select data-claude-effort>${EFFORTS.map((e) => `<option value="${esc(e.id ?? '')}" ${e.id === d.effort ? 'selected' : ''}>${esc(e.id ? e.label : 'Automatique')}</option>`).join('')}</select></label>
      </div>
      <p class="hint">Plus de réflexion aide sur un problème difficile, mais c’est plus lent et prend plus de ton forfait.</p>
    </section>
    ${costsView()}
    <section class="card block">
      <div class="block-title"><span>${icon('shieldCheck', 14)} Commandes qu’il lance sans demander</span></div>
      <div class="agreements">${agreements}</div>
    </section>
    <p class="hint">Chaque conversation peut changer ces choix pour elle seule, sous la zone de saisie.</p>
  </div>`;
}

async function save(patch: Partial<Defaults>, rerender: () => void, toast: (m: string, k?: 'info' | 'error') => void) {
  if (!S.d) return;
  const next = { ...S.d, ...patch };
  try {
    await invoke('claude_defaults_save', { defaults: next });
    S.d = next;
    toast('Réglages de Claude enregistrés');
  } catch (e) {
    toast(String(e), 'error');
  }
  rerender();
}

export function initClaudeSettings(rerender: () => void, toast: (m: string, k?: 'info' | 'error') => void) {
  document.addEventListener('click', (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-claude-mode]');
    if (b) void save({ mode: b.dataset.claudeMode as Mode }, rerender, toast);
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLSelectElement;
    if (t.matches('[data-claude-model]')) void save({ model: t.value || null }, rerender, toast);
    else if (t.matches('[data-claude-effort]')) void save({ effort: t.value || null }, rerender, toast);
  });
}
