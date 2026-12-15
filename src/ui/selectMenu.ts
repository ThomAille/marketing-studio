/**
 * Les listes déroulantes de l'app : un `<select>` ordinaire dans le code, mais la liste qui s'ouvre est dessinée par l'app
 * (au lieu du menu du système). Le select garde sa valeur et reçoit `input` puis `change`, comme avec la vraie liste :
 * aucun écran n'a besoin de savoir que la liste est maison.
 * Souris : un clic ouvre, un clic choisit. Clavier sur le select : ↓ ↑ Entrée Espace ouvrent ; dans la liste : ↓ ↑ Début Fin,
 * Entrée ou Espace choisit, Échap ou Tab referme, les lettres sautent à l'option qui commence ainsi.
 */
import { icon } from './icons';

type Item = { el: HTMLElement; opt: HTMLOptionElement };

let open: { sel: HTMLSelectElement; pop: HTMLElement; items: Item[]; active: number } | null = null;
let typed = '';
let typedAt = 0;

/** Le select peut-il s'ouvrir avec la liste maison ? (pas les listes multiples ni celles déjà affichées en entier). */
function handles(t: EventTarget | null): t is HTMLSelectElement {
  return t instanceof HTMLSelectElement && !t.disabled && !t.multiple && t.size <= 1;
}

/** Fait voir une option en ne faisant défiler que la liste (jamais la page derrière, qui refermerait la liste). */
function reveal(el: HTMLElement, center = false) {
  const pop = el.parentElement;
  if (!pop) return;
  const top = el.offsetTop;
  const bottom = top + el.offsetHeight;
  if (center) pop.scrollTop = top - (pop.clientHeight - el.offsetHeight) / 2;
  else if (top < pop.scrollTop) pop.scrollTop = top - 5;
  else if (bottom > pop.scrollTop + pop.clientHeight) pop.scrollTop = bottom - pop.clientHeight + 5;
}

function close(refocus = false) {
  if (!open) return;
  const { sel, pop } = open;
  open = null;
  pop.remove();
  sel.classList.remove('sel-open');
  sel.setAttribute('aria-expanded', 'false');
  if (refocus && sel.isConnected) sel.focus({ preventScroll: true });
}

function setActive(i: number, scroll = true) {
  if (!open) return;
  const { items } = open;
  const n = items.length;
  if (!n) return;
  // On saute les options désactivées, dans le sens du déplacement.
  const dir = i >= open.active ? 1 : -1;
  let k = Math.max(0, Math.min(n - 1, i));
  while (items[k]?.opt.disabled && k + dir >= 0 && k + dir < n) k += dir;
  if (items[k].opt.disabled) return;
  items[open.active]?.el.classList.remove('active');
  open.active = k;
  items[k].el.classList.add('active');
  if (scroll) reveal(items[k].el);
}

function choose(i: number) {
  if (!open) return;
  const { sel, items } = open;
  const it = items[i];
  if (!it || it.opt.disabled) return;
  close(true);
  if (!sel.isConnected || sel.value === it.opt.value && sel.selectedIndex === it.opt.index) return;
  sel.selectedIndex = it.opt.index;
  sel.dispatchEvent(new Event('input', { bubbles: true }));
  sel.dispatchEvent(new Event('change', { bubbles: true }));
}

/** Place la liste sous le champ, ou au-dessus s'il n'y a pas la place, sans sortir de la fenêtre. */
function place(sel: HTMLSelectElement, pop: HTMLElement) {
  const r = sel.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.max(r.width, 180);
  pop.style.minWidth = `${width}px`;
  pop.style.maxWidth = `${Math.max(width, Math.min(380, vw - 16))}px`;
  const below = vh - r.bottom - 12;
  const above = r.top - 12;
  const want = Math.min(pop.scrollHeight, 320);
  const down = below >= want || below >= above;
  pop.style.maxHeight = `${Math.max(120, Math.min(320, down ? below : above))}px`;
  const h = pop.offsetHeight;
  pop.style.top = `${down ? r.bottom + 6 : r.top - 6 - h}px`;
  const w = pop.offsetWidth;
  pop.style.left = `${Math.max(8, Math.min(r.left, vw - w - 8))}px`;
  pop.classList.toggle('up', !down);
}

function show(sel: HTMLSelectElement) {
  close();
  const pop = document.createElement('div');
  pop.className = 'sel-pop';
  pop.setAttribute('role', 'listbox');
  pop.setAttribute('aria-label', sel.getAttribute('aria-label') || sel.title || sel.name || 'Choix');
  const items: Item[] = [];
  const add = (opt: HTMLOptionElement) => {
    if (opt.hidden) return;
    const el = document.createElement('div');
    el.className = 'sel-item';
    el.setAttribute('role', 'option');
    el.setAttribute('aria-selected', String(opt.selected));
    if (opt.disabled) el.setAttribute('aria-disabled', 'true');
    el.innerHTML = `<span class="sel-check">${opt.selected ? icon('check', 13) : ''}</span><span class="sel-text"></span>`;
    el.querySelector('.sel-text')!.textContent = opt.label || opt.text || ' ';
    el.dataset.i = String(items.length);
    items.push({ el, opt });
    pop.append(el);
  };
  for (const child of Array.from(sel.children)) {
    if (child instanceof HTMLOptGroupElement) {
      const g = document.createElement('div');
      g.className = 'sel-group';
      g.textContent = child.label;
      pop.append(g);
      child.querySelectorAll('option').forEach(add);
    } else if (child instanceof HTMLOptionElement) add(child);
  }
  if (!items.length) return;
  document.body.append(pop);
  open = { sel, pop, items, active: 0 };
  sel.classList.add('sel-open');
  sel.setAttribute('aria-expanded', 'true');
  place(sel, pop);
  const current = items.findIndex((it) => it.opt.selected);
  open.active = Math.max(0, current);
  items[open.active].el.classList.add('active');
  reveal(items[open.active].el, true);

  pop.addEventListener('pointerdown', (ev) => ev.preventDefault()); // le select garde le focus
  pop.addEventListener('pointermove', (ev) => {
    const el = (ev.target as HTMLElement).closest<HTMLElement>('.sel-item');
    if (el && open && Number(el.dataset.i) !== open.active) setActive(Number(el.dataset.i), false);
  });
  pop.addEventListener('click', (ev) => {
    // Le clic reste dans la liste : un menu ouvert autour du select (ex. barre de l'éditeur) ne se referme pas.
    ev.stopPropagation();
    const el = (ev.target as HTMLElement).closest<HTMLElement>('.sel-item');
    if (el) choose(Number(el.dataset.i));
  });
}

/** Saute à l'option qui commence par les lettres tapées (elles s'additionnent pendant 0,7 s). */
function typeAhead(ch: string) {
  if (!open) return;
  const now = Date.now();
  typed = now - typedAt > 700 ? ch : typed + ch;
  typedAt = now;
  const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const q = norm(typed);
  const n = open.items.length;
  const start = typed.length === 1 ? open.active + 1 : open.active;
  for (let k = 0; k < n; k++) {
    const i = (start + k) % n;
    const it = open.items[i];
    if (!it.opt.disabled && norm(it.opt.label || it.opt.text).trim().startsWith(q)) {
      open.items[open.active]?.el.classList.remove('active');
      open.active = i;
      it.el.classList.add('active');
      reveal(it.el);
      return;
    }
  }
}

export function initSelectMenu() {
  // Un clic sur un select ouvre la liste maison (et empêche celle du système) ; un second clic la referme.
  document.addEventListener(
    'mousedown',
    (ev) => {
      if (ev.button !== 0) return;
      const t = ev.target;
      if (open && !open.pop.contains(t as Node)) {
        const same = t === open.sel;
        close();
        if (same) {
          ev.preventDefault();
          return;
        }
      }
      if (!handles(t)) return;
      ev.preventDefault();
      t.focus({ preventScroll: true });
      show(t);
    },
    true,
  );

  document.addEventListener(
    'keydown',
    (ev) => {
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (!open) {
        if (handles(ev.target) && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(ev.key)) {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          show(ev.target);
        }
        return;
      }
      const k = ev.key;
      if (k === 'Tab') {
        close();
        return;
      }
      // Tant que la liste est ouverte, les touches sont pour elle (Échap ne ferme pas la fenêtre derrière).
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (k === 'Escape') close(true);
      else if (k === 'ArrowDown') setActive(open.active + 1);
      else if (k === 'ArrowUp') setActive(open.active - 1);
      else if (k === 'Home') setActive(0);
      else if (k === 'End') setActive(open.items.length - 1);
      else if (k === 'PageDown') setActive(open.active + 8);
      else if (k === 'PageUp') setActive(open.active - 8);
      else if (k === 'Enter' || k === ' ') choose(open.active);
      else if (k.length === 1) typeAhead(k);
    },
    true,
  );

  // La liste suit son champ : elle se ferme si la page bouge sous elle, si la fenêtre change ou perd le focus.
  document.addEventListener('scroll', (ev) => open && !open.pop.contains(ev.target as Node) && close(), true);
  window.addEventListener('resize', () => close());
  window.addEventListener('blur', () => close());
  document.addEventListener('focusout', (ev) => {
    if (open && ev.target === open.sel && !open.pop.contains(ev.relatedTarget as Node)) close();
  });
}
