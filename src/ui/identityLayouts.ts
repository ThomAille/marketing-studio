import { $, paint } from './atelierState';
import { layoutsApi } from './carouselApi';
import { openCarousel } from './carouselState';
import { esc, shortDay } from './format';
import { icon } from './icons';
import { sec } from './identityView';
import { currentProject, goProject, toast } from './state';

/**
 * Identité › Mises en page : ce que Claude peut faire des diapositives (composer librement dans la charte, ou
 * s'en tenir aux mises en page du projet), les mises en page du projet (les tiennes, celles que Claude a
 * inventées) et celles de départ, dessinées avec les réglages en cours. « Composer une mise en page » part de
 * l'une d'elles : un brouillon d'une diapositive s'ouvre dans l'éditeur, on la compose à la souris et on l'enregistre.
 */

export type LayoutTile = { id: string; name: string; by: 'app' | 'claude' | 'toi'; note: string; when: string; used: number; elements: number; html: string };

/** « 2026-12-12 » devient « 12 déc. » ; Claude peut aussi écrire autre chose. */
const day = (w: string) => (/^\d{4}-\d{2}-\d{2}$/.test(w) ? shortDay(w) : w);

const L = { renaming: null as string | null, removing: null as string | null, composing: false, making: false };
const hooks = {
  refresh: () => {},
  /** Relit les projets et leurs contenus. */
  reload: async () => {},
  tiles: () => [] as LayoutTile[] | undefined,
  freedom: () => 'libre' as string | undefined,
};

function tile(t: LayoutTile, k: number) {
  const w = Math.round(1080 * k);
  const h = Math.round(1350 * k);
  const own = t.by !== 'app';
  const name = L.renaming === t.id
    ? `<form class="cs-row" data-tpl-rename="${esc(t.id)}"><input data-tpl-name value="${esc(t.name)}" maxlength="60" aria-label="Nom de la mise en page"><button class="small primary" type="submit">OK</button></form>`
    : `<span class="nm">${esc(t.name)}</span>`;
  const meta = own ? `${t.by === 'claude' ? 'Inventée par Claude' : 'Enregistrée par toi'}${t.when ? ` · ${esc(day(t.when))}` : ''}${t.used ? ` · ${t.used} contenu${t.used > 1 ? 's' : ''}` : ''}` : t.used ? `${t.used} contenu${t.used > 1 ? 's' : ''}` : '';
  const acts = L.composing
    ? `<div class="acts"><button class="small primary" data-tpl-compose="${esc(t.id)}" ${L.making ? 'disabled' : ''}>Partir d’ici</button></div>`
    : own
    ? L.removing === t.id
      ? `<div class="acts"><button class="small danger" data-tpl-remove="${esc(t.id)}">Vraiment supprimer ?</button><button class="ghost small" data-tpl-keep>Garder</button></div>`
      : `<div class="acts"><button class="ghost small" data-tpl-rename-open="${esc(t.id)}">Renommer</button><button class="ghost small danger" data-tpl-remove-ask="${esc(t.id)}" title="Les contenus qui l’utilisent gardent leurs diapositives">${icon('trash', 12)}</button></div>`
    : '';
  return `<div class="id-tpl" title="${esc(t.note)}">
    <span class="cs-mini" style="width:${w}px;height:${h}px"><span class="cs-scale" style="transform:scale(${k})">${t.html}</span></span>
    ${name}${meta ? `<span class="meta">${meta}</span>` : ''}${t.note && own ? `<span class="meta">${esc(t.note)}</span>` : ''}${acts}</div>`;
}

/** La carte, sous les deux colonnes de la page. */
export function layoutsCard(tiles: LayoutTile[] | undefined, freedom: string | undefined) {
  if (!tiles) return '';
  const own = tiles.filter((t) => t.by !== 'app');
  const base = tiles.filter((t) => t.by === 'app');
  const radio = (v: string, title: string, text: string) =>
    `<label><input type="radio" name="id-freedom" data-tpl-freedom value="${v}" ${(freedom ?? 'libre') === v ? 'checked' : ''}><span><b>${title}</b>${text}</span></label>`;
  return sec('layout', 'Mises en page', `
    <p class="muted small-text">Les diapositives des carrousels, posts image et stories sont faites d’éléments (textes, images, formes, décors) que tu déplaces à la souris. Une mise en page est une diapositive type : dans l’éditeur, un clic l’applique et garde les textes.</p>
    <div class="id-tpl-radios">
      ${radio('libre', 'Composer librement, dans la charte (conseillé)', 'Claude crée la mise en page que la demande appelle, avec tes couleurs et tes polices, et ajoute ici les styles qu’il invente.')}
      ${radio('strict', 'S’en tenir aux mises en page du projet', 'Claude reprend seulement celles d’ici (les tiennes, puis celles de départ) et n’en invente pas.')}
    </div>
    ${L.composing ? '<p class="id-warn small-text">Choisis d’où partir. La diapositive s’ouvre dans l’éditeur : déplace, ajoute ou retire textes, images et formes à la souris, puis onglet « Mises en page » › « Enregistrer cette diapositive comme mise en page ». Le brouillon se supprime ensuite, ou devient un post.</p>' : ''}
    <p class="cs-label">Du projet · ${own.length}</p>
    ${own.length ? `<div class="id-tpls">${own.map((t) => tile(t, 0.142)).join('')}</div>` : '<p class="muted small-text">Pas encore de mise en page à toi : « Composer une mise en page » part d’une de celles de départ ; dans l’éditeur d’un contenu, l’onglet « Mises en page » garde aussi une diapositive réussie. Claude peut en inventer sur demande.</p>'}
    <p class="cs-label">De départ · ${base.length}</p>
    <div class="id-tpls small">${base.map((t) => tile(t, 0.096)).join('')}</div>`,
  `<button class="ghost small" data-tpl-compose-open>${icon(L.composing ? 'x' : 'plus', 13)} ${L.composing ? 'Annuler' : 'Composer une mise en page'}</button>`);
}

const repaint = () => paint($('#identity-layouts'), layoutsCard(hooks.tiles(), hooks.freedom()));
const fail = (e: unknown) => toast(String(e), 'error');

/** Un brouillon d'une diapositive depuis la mise en page `from`, ouvert dans l'éditeur de l'Atelier. */
async function compose(project: string, from: string) {
  if (!project || L.making) return;
  L.making = true;
  repaint();
  try {
    const id = await layoutsApi.compose(project, from);
    Object.assign(L, { composing: false, making: false });
    openCarousel(project, id);
    await hooks.reload();
    goProject(project, 'atelier');
    toast('Compose la diapositive à la souris, puis onglet « Mises en page » › « Enregistrer cette diapositive comme mise en page ».');
  } catch (e) {
    L.making = false;
    repaint();
    fail(e);
  }
}

async function run(job: () => Promise<void>, done: string) {
  try {
    await job();
    toast(done);
    hooks.refresh();
  } catch (e) {
    fail(e);
  }
}

export function initLayouts(root: HTMLElement, h: typeof hooks) {
  Object.assign(hooks, h);
  const project = () => currentProject()?.id ?? '';
  root.addEventListener('click', (ev) => {
    const t = ev.target as HTMLElement;
    const q = (sel: string) => t.closest<HTMLElement>(sel);
    if (q('[data-tpl-compose-open]')) return void (Object.assign(L, { composing: !L.composing, renaming: null, removing: null }), repaint());
    const from = q('[data-tpl-compose]')?.dataset.tplCompose;
    if (from) return void compose(project(), from);
    const open = q('[data-tpl-rename-open]')?.dataset.tplRenameOpen;
    if (open) {
      Object.assign(L, { renaming: open, removing: null });
      repaint();
      const input = $<HTMLInputElement>('[data-tpl-name]');
      input?.focus();
      input?.select();
      return;
    }
    const ask = q('[data-tpl-remove-ask]')?.dataset.tplRemoveAsk;
    if (ask) return void ((L.removing = ask), repaint());
    if (q('[data-tpl-keep]')) return void ((L.removing = null), repaint());
    const remove = q('[data-tpl-remove]')?.dataset.tplRemove;
    if (remove) {
      L.removing = null;
      void run(() => layoutsApi.remove(project(), remove), 'Mise en page supprimée : les contenus qui l’utilisaient gardent leurs diapositives.');
    }
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (t.matches('[data-tpl-freedom]') && t.checked)
      void run(() => layoutsApi.freedom(project(), t.value), t.value === 'strict' ? 'Claude s’en tient aux mises en page du projet.' : 'Claude compose librement, dans la charte.');
  });
  root.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    const id = form.dataset.tplRename;
    if (!id) return;
    ev.preventDefault();
    const name = form.querySelector<HTMLInputElement>('[data-tpl-name]')?.value.trim() ?? '';
    L.renaming = null;
    if (!name) return repaint();
    void run(() => layoutsApi.rename(project(), id, name), `Mise en page renommée « ${name} »`);
  });
  root.addEventListener('keydown', (ev) => {
    if ((ev.target as HTMLElement).matches('[data-tpl-name]') && ev.key === 'Escape') {
      L.renaming = null;
      repaint();
    }
  });
}

/** Changer de projet ferme ce qui était ouvert. */
export const resetLayouts = () => Object.assign(L, { renaming: null, removing: null, composing: false, making: false });
