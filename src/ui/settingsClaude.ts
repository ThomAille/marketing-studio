import { invoke } from '@tauri-apps/api/core';
import { EFFORTS, MODELS } from './chatComposer';
import { chat } from './chatState';
import { MODES, type Mode } from './chatView';
import { dateShort, esc } from './format';
import { icon } from './icons';

/**
 * Réglages › Claude : comment il travaille dans toutes les conversations (page Claude, création,
 * éditeurs) qui n'ont rien choisi pour elles-mêmes, et les commandes qu'il lance sans demander.
 */

type Defaults = { mode: Mode; model: string | null; effort: string | null };
const S = { d: null as Defaults | null, error: null as string | null };

export async function loadClaudeSettings() {
  try {
    const [d, agreements] = await Promise.all([invoke<Defaults>('claude_defaults'), invoke<typeof chat.agreements>('chat_agreements')]);
    S.d = d;
    chat.agreements = agreements;
    S.error = null;
  } catch (e) {
    S.error = String(e);
  }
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
