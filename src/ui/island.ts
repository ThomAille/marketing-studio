// L'île d'Iris, en haut au centre : ce que fait l'app en ce moment, en une phrase. Elle écrit, elle
// attend ton accord, le passage tourne, le pilote est en pause, ou tout roule. Un clic ouvre le menu :
// la conversation, ce qui t'attend, et le pilote automatique (lancer, journal, réglages).
import { chat } from './chatState';
import { dateShort, esc } from './format';
import { icon } from './icons';
import { irisColor, irisPose } from './iris';
import { needsSchedule } from './kinds';
import { app } from './state';
import { turnCount } from './drafts';
import { nextPublication } from './week';

type Look = { state: string; title: string; sub: string; color: string; go: 'assistant' | 'drafts' | null };

const el = document.createElement('details');
el.className = 'ed-menu island-menu';
el.innerHTML = `<summary class="island" aria-label="Iris"><nakiros-iris class="island-iris" bare aria-hidden="true"></nakiros-iris>
  <span class="island-text"><b></b><small></small></span></summary><div class="ed-pop island-pop"></div>`;
const face = el.querySelector('nakiros-iris')!;
const title = el.querySelector('.island-text b')!;
const sub = el.querySelector('.island-text small')!;
const pop = el.querySelector<HTMLElement>('.island-pop')!;

const projectName = () => {
  const id = chat.context.split(/[/#]/, 1)[0];
  return app.projects.find((p) => p.id === id)?.name ?? 'Tout le studio';
};
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Ce que montre l'île : la conversation d'abord (Iris travaille), puis le passage, puis ton tour. */
function look(): Look {
  const pose = irisPose();
  const color = irisColor();
  if (chat.requests.length) return { state: 'waiting', title: 'Iris attend ton accord', sub: projectName(), color, go: 'assistant' };
  if (chat.busy) return { state: pose, title: chat.streaming ? 'Iris écrit' : 'Iris réfléchit', sub: projectName(), color, go: 'assistant' };
  if (app.running) {
    const last = (app.liveLog.at(-1) ?? 'Passage en cours…').replace(/^\S+ /, '');
    return { state: 'flying', title: 'Passage en cours', sub: last, color: 'nakiros', go: null };
  }
  if (pose === 'ready') return { state: 'ready', title: 'C’est prêt !', sub: `Réponse dans ${projectName()}`, color, go: 'assistant' };
  const turn = turnCount();
  if (turn) return { state: 'waiting', title: 'Ton tour', sub: `${plural(turn, 'chose t’attend', 'choses t’attendent')}`, color: 'nakiros', go: 'drafts' };
  const h = app.health;
  if (h && !h.scheduleProgram && needsSchedule(app.projects))
    return { state: 'sleeping', title: 'Pilote en pause', sub: 'Rien ne part tant que l’app est fermée', color: 'nakiros', go: null };
  const next = nextPublication(app.overview);
  return { state: 'awake', title: 'Tout roule', sub: next ? `Prochaine publication ${next}` : 'Rien de prévu pour l’instant', color: 'nakiros', go: null };
}

/** Le menu : l'action du moment, la conversation, puis le pilote automatique. */
function menu(l: Look) {
  const h = app.health;
  const on = !!h?.scheduleProgram;
  const last = h?.lastRun;
  const state = app.running
    ? 'Le passage prépare et publie ce qui est prévu. Le journal montre où il en est.'
    : `${on ? `Passage chaque matin à ${esc(h!.dailyRunTime)}, publication toutes les 15 min.` : 'Passage automatique désactivé : rien ne se prépare tant que l’app est fermée.'} ${
        last ? `Dernier passage ${esc(dateShort(last.finishedAt))} : ${last.errors.length ? plural(last.errors.length, 'problème', 'problèmes') : 'tout est bon'}.` : 'Aucun passage pour l’instant.'
      }`;
  const first =
    l.go === 'drafts'
      ? `<button class="ed-item" data-go="drafts">${icon('inbox', 14)} Voir ce qui t’attend</button>`
      : `<button class="ed-item" data-go="assistant">${icon('message', 14)} ${l.go === 'assistant' ? 'Ouvrir la conversation' : 'Parler à Iris'}</button>`;
  const second = l.go === 'drafts' ? `<button class="ed-item" data-go="assistant">${icon('message', 14)} Parler à Iris</button>` : '';
  return `<p class="ed-pop-label">Iris</p>${first}${second}
    <div class="ed-sep"></div>
    <p class="ed-pop-label">Pilote automatique</p>
    <p class="auto-state">${state}</p>
    ${on || !h ? '' : `<button class="ed-item" data-action="install">${icon('zap', 14)} Activer le passage quotidien</button>`}
    <button class="ed-item" data-run ${app.running ? 'disabled' : ''}>${icon('play', 14)} ${app.running ? 'Passage en cours…' : 'Lancer un passage maintenant'}</button>
    <button class="ed-item" data-action="log">${icon('file', 14)} Journal</button>
    <button class="ed-item" data-settings-section="auto">${icon('settings', 14)} Réglages › Pilote automatique</button>`;
}

let painted = '';

/** Met l'île à jour sans la recréer : Iris garde son animation, le menu reste ouvert. */
export function paintIsland() {
  const l = look();
  const key = JSON.stringify(l) + (app.health?.lastRun?.finishedAt ?? '') + app.running;
  if (key === painted) return;
  painted = key;
  el.dataset.state = l.state;
  face.setAttribute('state', l.state);
  face.setAttribute('color', l.color);
  title.textContent = l.title;
  sub.textContent = l.sub;
  el.title = `${l.title} · ${l.sub}`;
  pop.innerHTML = menu(l);
  // Le petit Iris du rail (Aujourd'hui) a la même humeur.
  const rail = document.querySelector('.rail-today nakiros-iris');
  rail?.setAttribute('state', l.state);
  rail?.setAttribute('color', l.color);
}

/** Pose l'île dans la barre du haut (redessinée à chaque changement de page). */
export function mountIsland(slot: Element | null) {
  if (!slot) return;
  slot.append(el);
  painted = '';
  paintIsland();
}
