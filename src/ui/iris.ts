import '../styles/iris.css';
import { chat } from './chatState';
import { paintIsland } from './island';
import { app } from './state';

type Iris = HTMLElement & {
  lookAt(x: number, y: number): void;
  react(): void;
};

const face = document.createElement('button');
const iris = document.createElement('nakiros-iris') as Iris;
let readyTimer: number | undefined;
let readyFor = '';

export function irisColor() {
  // Les conversations ont les formes projet, projet#fil et projet/contenu.
  const id = chat.context.split(/[/#]/, 1)[0];
  const color = app.projects.find((p) => p.id === id)?.color;
  return color && /^#[\da-f]{6}$/i.test(color) ? color : 'nakiros';
}

/** La pose d'Iris d'après la conversation : elle attend, elle écrit, elle réfléchit, c'est prêt. */
export function irisPose() {
  if (chat.requests.length) return 'waiting';
  if (chat.busy) return chat.streaming ? 'flying' : 'thinking';
  return readyFor === chat.context ? 'ready' : 'awake';
}

/** Le dernier élément de coût peut suivre un échec ou une interruption. */
export function irisTurnDone(edited: boolean) {
  const last = chat.items.findLast((item) => item.kind !== 'cost');
  if (!last || last.kind === 'notice') return;
  if (!edited && last.kind !== 'plan' && last.kind !== 'images' && !(last.kind === 'text' && last.author === 'claude')) return;
  readyFor = chat.context;
  window.clearTimeout(readyTimer);
  readyTimer = window.setTimeout(() => {
    readyFor = '';
    syncIris();
  }, 3200);
}

/** Une seule mascotte animée, conservée quand le fil et le menu se redessinent. */
export function syncIris() {
  paintIsland();
  const head = document.querySelector<HTMLElement>('.chat-head');
  const log = document.getElementById('chat-log');
  if (!head || !log || !face.contains(iris)) return;

  if (readyFor && (chat.busy || readyFor !== chat.context)) {
    window.clearTimeout(readyTimer);
    readyFor = '';
  }

  const welcome = !chat.context.includes('/') && !chat.busy && !chat.items.length;
  const target = welcome ? log : head;
  if (face.parentElement !== target) target.prepend(face);
  iris.toggleAttribute('bare', !welcome);

  const state = irisPose();
  const color = irisColor();
  iris.setAttribute('color', color);
  iris.setAttribute('state', state);
  face.style.setProperty('--iris-color', color === 'nakiros' ? '#5ecbcb' : color);
}

export function initIris() {
  face.type = 'button';
  face.className = 'iris-face';
  face.title = 'Faire réagir Iris';
  face.setAttribute('aria-label', face.title);
  iris.setAttribute('aria-hidden', 'true');
  face.append(iris);
  face.addEventListener('click', () => iris.react());
  const panel = document.querySelector<HTMLElement>('.assistant-inner')!;
  panel.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || iris.hasAttribute('still')) return;
    const rect = face.getBoundingClientRect();
    iris.lookAt((e.clientX - rect.x - rect.width / 2) / 300, (e.clientY - rect.y - rect.height / 2) / 240);
  });
  panel.addEventListener('pointerleave', () => iris.lookAt(0, 0));
  new IntersectionObserver(([entry]) => iris.toggleAttribute('still', !entry.isIntersecting)).observe(face);
  syncIris();
}

/**
 * Les grandes Iris (classe `follow` : salut d'Aujourd'hui, tri, accueil d'un projet, nouveau projet…)
 * suivent le curseur du regard, où qu'il soit dans la fenêtre. Une Iris figée (`still`) ne bouge pas.
 */
let aim: PointerEvent | null = null;
document.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  if (!aim) requestAnimationFrame(() => {
    const ev = aim!;
    aim = null;
    document.querySelectorAll<Iris>('nakiros-iris.follow:not([still])').forEach((el) => {
      const b = el.getBoundingClientRect();
      if (b.width) el.lookAt?.((ev.clientX - b.x - b.width / 2) / 420, (ev.clientY - b.y - b.height / 2) / 300);
    });
  });
  aim = e;
});
document.addEventListener('pointerleave', () => document.querySelectorAll<Iris>('nakiros-iris.follow').forEach((el) => el.lookAt?.(0, 0)));

/** Iris en haut du rail : figée au repos (rien ne tourne), elle s'éveille quand la souris passe, sursaute et suit le curseur. */
let railNap: number | undefined;
const railIris = (e: PointerEvent) => {
  const btn = (e.target as Element | null)?.closest?.('.rail-today');
  if (!btn || btn.contains(e.relatedTarget as Node | null)) return null;
  return btn.querySelector<Iris>('nakiros-iris');
};
document.addEventListener('pointerover', (e) => {
  const el = railIris(e);
  if (!el) return;
  window.clearTimeout(railNap);
  el.removeAttribute('still');
  el.classList.add('follow');
  el.react?.();
});
document.addEventListener('pointerout', (e) => {
  const el = railIris(e);
  if (!el) return;
  el.lookAt?.(0, 0);
  railNap = window.setTimeout(() => {
    el.classList.remove('follow');
    el.setAttribute('still', '');
  }, 900);
});

/** Le ciel d'Iris : des étoiles qui scintillent et quelques éclats, toujours au même endroit (graine fixe). */
export function starfield(n = 140, seed = 9) {
  let s = seed;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  let h = '';
  for (let i = 0; i < n; i++) {
    const warm = r() > 0.66;
    h += `<i class="${warm ? 'w' : ''}" style="left:${(r() * 100).toFixed(2)}%;top:${(r() * 100).toFixed(2)}%;--s:${(0.8 + r() * 2).toFixed(2)}px;--o:${(0.15 + r() * 0.45).toFixed(2)};--t:${(2 + r() * 2).toFixed(2)}s;--d:${(-r() * 5).toFixed(2)}s"></i>`;
  }
  for (let i = 0; i < 6; i++)
    h += `<i class="spark ${i % 2 ? 'w' : ''}" style="left:${(8 + r() * 84).toFixed(2)}%;top:${(8 + r() * 84).toFixed(2)}%;--s:${(6 + r() * 9).toFixed(2)}px;--o:${(0.5 + r() * 0.4).toFixed(2)};--t:${(2.5 + r() * 2).toFixed(2)}s;--d:${(-r() * 4).toFixed(2)}s"></i>`;
  return `<div class="starfield" aria-hidden="true">${h}</div>`;
}
