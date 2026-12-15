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
  const head = `<div class="sec-head"><h2>Ce que coûte Iris</h2><p>${c?.since ? `au prix de l’API, depuis le ${esc(dateShort(c.since))}` : 'au prix de l’API'}</p></div>`;
  if (!c?.since) return `<section class="rsec">${head}<div class="card pad"><p class="muted">Rien encore : le compteur démarre à la prochaine réponse d’Iris.</p></div></section>`;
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
  return `<section class="rsec">${head}<div class="card pad block">
    <div class="cost-periods">${periods}</div>
    ${kinds}${contents}${sources}${projects}
    <p class="hint">Calculé sur les jetons de chaque appel, au prix public de l’API Claude. Avec un abonnement Claude, rien n’est facturé en plus : ce compteur dit ce que coûterait l’app si elle payait Claude à l’usage. « Avec Sonnet 5.5 » et « avec Haiku 5.5 » : les mêmes jetons au prix de ces modèles. Les images de Codex et les réponses interrompues ne sont pas comptées.</p>
  </div></section>`;
}

/** Les modèles, du plus rapide au plus fin, comme le choix de la maquette. */
const ENGINE: Record<string, string> = { haiku: 'Rapide · Haiku', sonnet: 'Équilibré · Sonnet', opus: 'Très fin · Opus', fable: 'Le plus fin · Fable' };

export function claudeView() {
  const d = S.d;
  if (!d) return S.error ? `<p class="error-box">${esc(S.error)}</p>` : '<p class="muted">Chargement…</p>';
  const model = d.model ?? 'sonnet';
  const agreements = chat.agreements.length
    ? chat.agreements
        .map((a) => `<div class="agreement"><code title="${esc(a.pattern)}">${esc(a.pattern)}</code><span class="muted">${esc(dateShort(a.at))}</span>
          <button class="ghost icon-btn" data-agreement-remove="${esc(a.pattern)}" title="Retirer l’accord" aria-label="Retirer l’accord">${icon('x', 12)}</button></div>`)
        .join('')
    : '<p class="muted">Aucune pour l’instant. Quand Iris demande à lancer une commande, « Toujours… » l’ajoute ici.</p>';
  return `<div class="claude-settings">
    <div class="card pad who-iris"><nakiros-iris class="follow" state="ready" style="width:120px"></nakiros-iris>
      <div><h2>Iris, l’assistante du studio</h2><p class="muted">Elle écrit, prépare et publie pour tous tes projets. Elle pense avec Claude, le modèle d’Anthropic, installé sur ce Mac.</p></div></div>
    <section class="rsec"><div class="sec-head"><h2>Le moteur</h2></div>
      <div class="card set-list">
        <div class="set-row2"><span class="grow"><b>Modèle</b><small>${esc(MODELS.find((m) => m.id === model)?.about ?? 'Sonnet suffit pour presque tout.')}</small></span>
          <div class="pseg" role="group" aria-label="Modèle">${['haiku', 'sonnet', 'opus', 'fable'].filter((id) => MODELS.some((m) => m.id === id)).map((id) => `<button class="${id === model ? 'on' : ''}" data-claude-model-set="${id}">${esc(ENGINE[id])}</button>`).join('')}</div></div>
        <div class="set-row2"><span class="grow"><b>Réflexion</b><small>Plus de réflexion aide sur un problème difficile, mais c’est plus lent et prend plus de ton forfait.</small></span>
          <div class="pseg" role="group" aria-label="Réflexion">${EFFORTS.map((e) => `<button class="${e.id === d.effort ? 'on' : ''}" data-claude-effort-set="${esc(e.id ?? '')}">${esc(e.id ? e.label : 'auto')}</button>`).join('')}</div></div>
      </div></section>
    <section class="rsec"><div class="sec-head"><h2>Ce qu’Iris fait sans demander</h2><p>quand elle veut modifier un contenu, un fichier ou lancer une commande</p></div>
      <div class="opts">${MODES.map((m) => `<button class="opt card ${m.id === d.mode ? 'on' : ''}" data-claude-mode="${m.id}" aria-pressed="${m.id === d.mode}"><i></i><span><b>${esc(m.label)}</b><small>${esc(m.about)}</small></span></button>`).join('')}</div>
      <p class="shield-note">${icon('shieldCheck', 14)} Elle demande toujours avant d’ouvrir le fichier des secrets (.env) ou de lancer une commande risquée. Et rien ne part sur un réseau sans passer par la validation du projet.</p></section>
    ${costsView()}
    <section class="rsec"><div class="sec-head"><h2>Commandes qu’elle lance sans demander</h2></div>
      <div class="card pad"><div class="agreements">${agreements}</div></div></section>
    <p class="hint" style="margin-top:18px">Chaque conversation peut changer ces choix pour elle seule.</p>
  </div>`;
}

async function save(patch: Partial<Defaults>, rerender: () => void, toast: (m: string, k?: 'info' | 'error') => void) {
  if (!S.d) return;
  const next = { ...S.d, ...patch };
  try {
    await invoke('claude_defaults_save', { defaults: next });
    S.d = next;
    toast('Réglages d’Iris enregistrés');
  } catch (e) {
    toast(String(e), 'error');
  }
  rerender();
}

export function initClaudeSettings(rerender: () => void, toast: (m: string, k?: 'info' | 'error') => void) {
  document.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const b = t.closest<HTMLElement>('[data-claude-mode]');
    if (b) void save({ mode: b.dataset.claudeMode as Mode }, rerender, toast);
    const m = t.closest<HTMLElement>('[data-claude-model-set]');
    if (m) void save({ model: m.dataset.claudeModelSet || null }, rerender, toast);
    const e = t.closest<HTMLElement>('[data-claude-effort-set]');
    if (e) void save({ effort: e.dataset.claudeEffortSet || null }, rerender, toast);
  });
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLSelectElement;
    if (t.matches('[data-claude-model]')) void save({ model: t.value || null }, rerender, toast);
    else if (t.matches('[data-claude-effort]')) void save({ effort: t.value || null }, rerender, toast);
  });
}
