import '../styles/iris.css';
import { chat } from './chatState';
import { icon } from './icons';
import { app } from './state';

type Iris = HTMLElement & {
  lookAt(x: number, y: number): void;
  react(): void;
};

const face = document.createElement('button');
const iris = document.createElement('nakiros-iris') as Iris;
let readyTimer: number | undefined;
let readyFor = '';

function projectColor() {
  // Les conversations ont les formes projet, projet#fil et projet/contenu.
  const id = chat.context.split(/[/#]/, 1)[0];
  const color = app.projects.find((p) => p.id === id)?.color;
  return color && /^#[\da-f]{6}$/i.test(color) ? color : 'iris';
}

function pose() {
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

  const state = pose();
  const color = projectColor();
  iris.setAttribute('color', color);
  iris.setAttribute('state', state);
  face.style.setProperty('--iris-color', color === 'iris' ? '#9a75ff' : color);
  const badge = document.querySelector('[data-go="assistant"] nakiros-iris');
  badge?.setAttribute('state', state);
  badge?.setAttribute('color', color);
}

/** La démo a son propre document, sans accès aux commandes du chat via ses boutons. */
function showDemo() {
  const dialog = document.createElement('dialog');
  dialog.className = 'iris-demo';
  dialog.setAttribute('aria-label', 'Les animations d’Iris');
  dialog.innerHTML = `<button type="button" class="iris-close" aria-label="Fermer la démo" title="Fermer la démo">${icon('x', 18)}</button>`;
  const frame = document.createElement('iframe');
  frame.title = 'Essayer Iris';
  // Les touches reçues dans la démo ne remontent pas au dialogue parent.
  frame.addEventListener('load', () => {
    frame.contentDocument?.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !frame.contentDocument?.body.classList.contains('isolated')) {
        event.preventDefault();
        dialog.close();
      }
    }, true);
  });
  const color = projectColor();
  frame.src = '/iris/index.html' + (color === 'iris' ? '' : '?color=' + encodeURIComponent(color));
  dialog.append(frame);
  document.body.append(dialog);
  dialog.querySelector('button')!.onclick = () => dialog.close();
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  dialog.showModal();
}

export function initIris() {
  const head = document.querySelector<HTMLElement>('.chat-head')!;
  const demo = document.createElement('button');
  demo.type = 'button';
  demo.className = 'iris-try';
  demo.innerHTML = `${icon('play', 14)} Essayer Iris`;
  demo.addEventListener('click', showDemo);
  head.append(demo);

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
