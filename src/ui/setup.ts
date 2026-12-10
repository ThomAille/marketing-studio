import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { esc } from './format';
import { icon } from './icons';
import { loadModels, modelPercent, modelsFinished, modelsRunning, onModelStarted } from './models';
import { app, rerender, toast } from './state';

/**
 * Ce dont l'app a besoin sur ce Mac : Claude Code, les méthodes marketing (livrées avec elle), Node.js, le moteur vidéo (Remotion, installé par
 * l'app et suivi étape par étape) et Codex, facultatif ; plus les modèles d'IA (models.ts). L'app
 * s'utilise pendant que tout s'installe : la pastille de la barre du haut suit les installations et
 * signale ce qui manque, Réglages › Installation en donne le détail. Le Mac est relu au retour dans
 * la fenêtre : rien à relancer après une installation dans le Terminal.
 */

type Engine = { state: 'ready' | 'installing' | 'failed' | 'missing' | 'no-node'; step: string | null; index: number; steps: number; error: string | null };
type Setup = { standalone: boolean; claude: string | null; node: string | null; codex: string | null; engine: Engine; methods: { shipped: number; expected: number; others: number } };

const S = { data: null as Setup | null, error: null as string | null, timer: 0, busy: false, autoStarted: false };

const CLAUDE_INSTALL = 'curl -fsSL https://claude.ai/install.sh | bash';
const CODEX_INSTALL = 'npm install -g @openai/codex';

export const setupShown = () => app.route.view === 'settings' && app.route.section === 'models';

export async function loadSetup() {
  try {
    S.data = await invoke<Setup>('setup_status');
    S.error = null;
  } catch (e) {
    S.error = String(e);
  }
  // App autonome : dès que Node.js est là, le moteur vidéo s'installe tout seul (une fois par lancement).
  if (S.data?.standalone && S.data.node && S.data.engine.state === 'missing' && !S.autoStarted) {
    S.autoStarted = true;
    try {
      S.data = await invoke<Setup>('setup_install_engine');
    } catch {
      /* l'état reste « à installer », avec son bouton */
    }
  }
}

/** Relit le Mac et les modèles, met la pastille (ou la page Installation) à jour et suit ce qui s'installe. */
export async function loadInstall() {
  await Promise.all([loadSetup(), loadModels()]);
  installChanged();
  watch();
}

const installing = () => S.data?.engine.state === 'installing' || modelsRunning().length > 0;

/** Tant que quelque chose s'installe, tout se relit toutes les deux secondes, où que l'on soit. */
function watch() {
  window.clearTimeout(S.timer);
  if (!installing()) return;
  S.timer = window.setTimeout(async () => {
    const engineWas = S.data?.engine.state === 'installing';
    const modelsWere = modelsRunning().map((m) => m.id);
    await Promise.all([loadSetup(), loadModels()]);
    if (engineWas && S.data?.engine.state === 'ready') toast('Moteur vidéo installé : les carrousels et les vidéos peuvent se fabriquer');
    else if (engineWas && S.data?.engine.state === 'failed') toast('Le moteur vidéo ne s’est pas installé : voir Réglages › Installation', 'error');
    modelsFinished(modelsWere);
    installChanged();
    watch();
  }, 2000);
}

/** La page Installation se redessine ; ailleurs, seule la pastille (rien ne bouge sous les doigts). */
function installChanged() {
  if (setupShown()) rerender();
  else refreshPill();
}

/** Claude Code, les méthodes, Node.js et le moteur vidéo sont là : l'app peut tout faire. */
export const setupReady = () => !!S.data && !!S.data.claude && methodsReady(S.data) && !!S.data.node && S.data.engine.state === 'ready';

// ------------------------------------------------------------------ pastille de la barre du haut

/** Ce qui manque et empêche l'app de tout faire (Claude Code, les méthodes marketing, Node.js, le moteur vidéo). */
function missing(s: Setup): string | null {
  if (!s.claude) return 'Claude Code';
  if (!methodsReady(s)) return 'méthodes marketing';
  if (!s.node) return 'Node.js';
  if (s.engine.state === 'failed') return 'moteur vidéo';
  if (s.engine.state === 'missing') return 'moteur vidéo';
  return null;
}

/** Ce qui s'installe, en quelques mots, et sa progression (null : sans pourcentage connu). */
function current(s: Setup): { label: string; pct: number | null } | null {
  if (s.engine.state === 'installing') {
    const i = Math.max(1, s.engine.index);
    return { label: `moteur vidéo · étape ${i} sur ${s.engine.steps || 2}`, pct: null };
  }
  const m = modelsRunning()[0];
  if (!m?.job) return null;
  const pct = modelPercent(m.job);
  return { label: `${m.role.toLowerCase()}${pct !== null ? ` · ${pct} %` : ''}`, pct };
}

type Line = 'ok' | 'run' | 'todo' | 'opt';
const line = (state: Line, title: string, text: string, extra = '') => {
  const mark = state === 'ok' ? icon('check', 13) : state === 'run' ? '<span class="spinner"></span>' : state === 'todo' ? icon('alert', 13) : icon('download', 13);
  return `<div class="ip-row ${state}"><span class="ip-mark">${mark}</span><div class="ip-t"><strong>${title}</strong><span>${text}</span>${extra}</div></div>`;
};

function popover(s: Setup) {
  const e = s.engine;
  const engine =
    e.state === 'ready' ? line('ok', 'Moteur vidéo', 'Prêt : les carrousels et les vidéos se fabriquent sur ce Mac.')
    : e.state === 'installing' ? line('run', 'Moteur vidéo', `${esc(e.step ?? 'Préparation')}… <b class="mono">étape ${Math.max(1, e.index)} sur ${e.steps || 2}</b>`, `<span class="su-bar"><span></span></span><span class="ip-note">Tu peux déjà tout faire ; seules les images finales des carrousels et les vidéos l’attendent.</span>`)
    : e.state === 'no-node' ? line('todo', 'Moteur vidéo', 'Il s’installe tout seul dès que Node.js est là.')
    : line('todo', 'Moteur vidéo', e.state === 'failed' ? 'L’installation a échoué : réessaie depuis Réglages › Installation.' : s.standalone ? 'Pas encore installé.' : 'Dépendances absentes : lance <code>npm install</code> dans le dépôt.');
  const models = modelsRunning().map((m) => {
    const pct = m.job ? modelPercent(m.job) : null;
    return line('run', esc(m.role), `${esc(m.job?.step ?? '')}${pct !== null ? ` · <b class="mono">${pct} %</b>` : ''}`, `<span class="ip-bar"><i style="width:${pct ?? 5}%"></i></span>`);
  });
  return `<div class="ed-pop inst-pop">
    <p class="ed-pop-label">Sur ce Mac</p>
    ${s.claude
      ? line('ok', 'Claude Code', 'Il écrit les posts et la stratégie.')
      : line('todo', 'Claude Code', 'Sans lui, Claude ne peut rien écrire. Colle cette commande dans le Terminal, puis tape <code>claude</code> pour te connecter :', `<code class="su-cmd">${esc(CLAUDE_INSTALL)}</code><span class="ip-acts">${copyButton(CLAUDE_INSTALL)}</span>`)}
    ${line(methodsReady(s) ? 'ok' : 'todo', 'Méthodes marketing', methodsText(s))}
    ${s.node
      ? line('ok', 'Node.js', 'Il fait tourner le moteur vidéo.')
      : line('todo', 'Node.js', 'Il fait tourner le moteur vidéo. Installe la version LTS (le fichier pour Mac), puis reviens ici.', `<span class="ip-acts"><button class="small" data-setup-open="https://nodejs.org/fr/download">${icon('external', 13)} Ouvrir nodejs.org</button></span>`)}
    ${engine}
    ${models.join('')}
    <div class="ed-sep"></div>
    <button class="ed-item" data-settings-section="models">${icon('settings', 14)} Tout voir dans Réglages › Installation</button>
    <p class="ed-pop-note">Revenu du Terminal ? L’app revérifie toute seule quand tu reviens dans sa fenêtre.</p>
  </div>`;
}

/** La pastille : seulement quand quelque chose s'installe ou manque ; un clic montre le détail. */
export function installPill() {
  const s = S.data;
  if (!s) return '';
  const run = current(s);
  const lack = missing(s);
  if (!run && !lack) return '';
  // Ce qui manque passe avant : sans Claude Code ni Node.js, rien ne s'écrit ni ne se fabrique.
  const urgent = lack && (lack !== 'moteur vidéo' || !run);
  const summary = urgent
    ? `<span class="inst-pill warn"><span class="inst-dot"></span><b>À installer</b> · ${esc(lack)}</span>`
    : `<span class="inst-pill">${run!.pct !== null ? `<span class="inst-ring" style="--p:${run!.pct}"></span>` : '<span class="spinner"></span>'}<b>Installation</b> · ${esc(run!.label)}</span>`;
  return `<details class="ed-menu inst-menu"><summary title="Installation sur ce Mac">${summary}</summary>${popover(s)}</details>`;
}

/** Redessine la pastille seule, en gardant son détail ouvert. */
function refreshPill() {
  const slot = document.getElementById('inst-slot');
  if (!slot) return;
  const open = !!slot.querySelector('details[open]');
  slot.innerHTML = installPill();
  if (open) slot.querySelector('details')?.setAttribute('open', '');
}

type RowState = 'ok' | 'run' | 'todo' | 'optional';

const row = (state: RowState, title: string, text: string, action = '') => {
  const mark = state === 'ok' ? icon('check', 14) : state === 'run' ? '<span class="spinner"></span>' : state === 'todo' ? icon('alert', 14) : icon('circle', 14);
  return `<div class="su-row ${state}"><span class="su-mark">${mark}</span><div class="su-text"><strong>${title}</strong>${text}</div>${action ? `<div class="su-action">${action}</div>` : ''}</div>`;
};

const copyButton = (command: string) => `<button class="small" data-setup-copy="${esc(command)}">${icon('copy', 13)} Copier la commande</button>`;

function engineRow(s: Setup) {
  const e = s.engine;
  const title = 'Moteur vidéo <span class="muted">(Remotion)</span>';
  if (e.state === 'ready') return row('ok', title, '<p>Prêt : les vidéos et les carrousels se fabriquent sur ce Mac.</p>');
  if (e.state === 'installing') {
    return row(
      'run',
      title,
      `<p>Installation : ${esc(e.step ?? 'préparation')}…</p><div class="su-bar"><span></span></div>
       <p class="hint">Une seule fois, quelques minutes (environ 360 Mo). Tu peux continuer pendant ce temps.</p>`,
    );
  }
  if (e.state === 'no-node') return row('todo', title, '<p>Il s’installe dès que Node.js est là.</p>');
  if (!s.standalone) return row('todo', title, '<p>Dépendances absentes : lance <code>npm install</code> dans le dossier du dépôt.</p>');
  const failed = e.state === 'failed';
  return row(
    'todo',
    title,
    `<p>Il fabrique les vidéos et les carrousels : l’app l’installe elle-même (environ 360 Mo, une seule fois).</p>${failed && e.error ? `<p class="error-box">${esc(e.error)}</p>` : ''}`,
    `<button class="small primary" data-setup-engine ${S.busy ? 'disabled' : ''}>${icon('download', 13)} ${failed ? 'Réessayer' : 'Installer'}</button>`,
  );
}

/** Les méthodes OpenClaudia arrivent avec l'app : rien à installer. */
const methodsReady = (s: Setup) => s.methods.shipped === s.methods.expected;
const methodsText = (s: Setup) =>
  methodsReady(s)
    ? `${s.methods.shipped} méthodes OpenClaudia livrées avec l’app${s.methods.others ? `, et ${s.methods.others} autre${s.methods.others > 1 ? 's' : ''} installée${s.methods.others > 1 ? 's' : ''} sur ce Mac` : ''}.`
    : `${s.methods.expected - s.methods.shipped} méthode${s.methods.expected - s.methods.shipped > 1 ? 's' : ''} sur ${s.methods.expected} introuvable${s.methods.expected - s.methods.shipped > 1 ? 's' : ''} : ${s.standalone ? 'relance l’app, ou réinstalle-la depuis le .dmg' : 'récupère le dossier <code>config/methods</code> du dépôt'}.`;

/** La liste de ce qu'il faut sur ce Mac, avec l'état de chaque outil. */
export function setupView() {
  const s = S.data;
  if (!s) return S.error ? `<p class="error-box">${esc(S.error)}</p>` : '<p class="muted">Vérification du Mac…</p>';
  const rows = [
    s.claude
      ? row('ok', 'Claude Code', '<p>Il écrit les posts, construit la stratégie et répond dans la page Claude.</p>')
      : row(
          'todo',
          'Claude Code',
          `<p>Il écrit les posts, construit la stratégie et répond dans la page Claude. Colle cette commande dans le Terminal, puis tape <code>claude</code> pour te connecter à ton compte Claude :</p><code class="su-cmd">${esc(CLAUDE_INSTALL)}</code>`,
          copyButton(CLAUDE_INSTALL),
        ),
    row(methodsReady(s) ? 'ok' : 'todo', 'Méthodes marketing', `<p>Claude s’en sert pour la stratégie et les posts. ${methodsText(s)}</p>`),
    s.node
      ? row('ok', 'Node.js', '<p>Il fait tourner le moteur vidéo.</p>')
      : row('todo', 'Node.js', '<p>Il fait tourner le moteur vidéo. Installe la version LTS depuis nodejs.org (le fichier pour Mac), puis reviens ici.</p>', `<button class="small" data-setup-open="https://nodejs.org/fr/download">${icon('external', 13)} Ouvrir nodejs.org</button>`),
    engineRow(s),
    s.codex
      ? row('ok', 'Codex <span class="muted">(facultatif)</span>', '<p>Il dessine des images pour les posts et les carrousels.</p>')
      : row(
          'optional',
          'Codex <span class="muted">(facultatif)</span>',
          `<p>Il dessine des images pour les posts et les carrousels, avec un compte ChatGPT. Une fois Node.js là, colle cette commande dans le Terminal, puis tape <code>codex</code> pour te connecter :</p><code class="su-cmd">${esc(CODEX_INSTALL)}</code>`,
          copyButton(CODEX_INSTALL),
        ),
  ];
  return `<section class="card su-card">${rows.join('')}
    <div class="su-foot"><button class="ghost small" data-setup-check ${S.busy ? 'disabled' : ''}>${icon('refresh', 13)} Vérifier à nouveau</button>
      <span class="hint">Après une installation dans le Terminal, vérifie ici : pas besoin de relancer l’app.</span></div>
  </section>`;
}

export function initSetup() {
  onModelStarted(() => void loadInstall());
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    if (!setupShown() && !t.closest('.inst-menu')) return;
    const copy = t.closest<HTMLElement>('[data-setup-copy]')?.dataset.setupCopy;
    if (copy) {
      await navigator.clipboard.writeText(copy).then(
        () => toast('Commande copiée : colle-la dans le Terminal'),
        () => toast('Copie impossible : sélectionne la commande à la main', 'error'),
      );
      return;
    }
    const url = t.closest<HTMLElement>('[data-setup-open]')?.dataset.setupOpen;
    if (url) return void openUrl(url);
    if (t.closest('[data-setup-check]')) {
      S.busy = true;
      rerender();
      await loadInstall();
      S.busy = false;
      toast(setupReady() ? 'Tout est prêt sur ce Mac' : 'Vérifié');
      return rerender();
    }
    if (t.closest('[data-setup-engine]')) {
      S.busy = true;
      rerender();
      try {
        S.data = await invoke<Setup>('setup_install_engine');
      } catch (e) {
        toast(String(e), 'error');
      }
      S.busy = false;
      watch();
      rerender();
    }
  });
}
