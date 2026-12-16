import { $ } from './atelierState';
import { carouselApi, layoutsApi, type Element } from './carouselApi';
import { showCrop } from './carouselCrop';
import { C } from './carouselState';
import { curEl, free, freeSlide } from './carouselFree';
import { act, add, onEl } from './carouselFreeActs';
import { groupAct, setPicked, toggle } from './carouselFreeGroup';
import { playOnSave } from './carousel';
import { toast } from './state';

/**
 * Les clics et saisies du panneau d'une diapositive libre (`data-fr-*`), les mises en page appliquées,
 * enregistrées ou rendues libres. La scène (glisser, poignées, écrire) est dans carouselFree.ts.
 */

const fail = (e: unknown) => toast(String(e), 'error');

// ---------------------------------------------------------------- mises en page

/** Ce que montrent les aperçus : la diapositive affichée telle qu'elle est, et les mises en page connues. */
function previewKey() {
  const d = C.detail;
  const s = d?.design.slides[C.slide];
  return d && s ? `${d.id}|${C.slide}|${d.design.ratio}|${JSON.stringify(s)}|${d.templates.map((t) => `${t.id}:${t.name}`).join(',')}` : '';
}

let asking = '';
/** Demande au moteur chaque mise en page appliquée à la diapositive affichée (l'onglet « Mises en page »). */
export function ensurePreviews() {
  const d = C.detail;
  const key = previewKey();
  if (!d || !key || C.previews?.key === key || asking === key) return;
  asking = key;
  carouselApi
    .previews(d.gameId, d.id, d.design, C.slide)
    .then((list) => {
      if (asking !== key) return;
      asking = '';
      C.previews = { key, list };
      free.redraw();
    })
    .catch((e) => {
      asking = '';
      fail(e);
    });
}

function applyTemplate(id: string) {
  const d = C.detail;
  const t = d?.templates.find((x) => x.id === id);
  const pv = C.previews?.key === previewKey() ? C.previews.list.find((x) => x.id === id) : undefined;
  if (!d || !t) return;
  if (!pv) {
    ensurePreviews();
    return toast('Les aperçus se préparent : réessaie dans un instant.');
  }
  C.el = null;
  free.design((design) => void (design.slides[C.slide] = structuredClone(pv.slide)), `mise en page « ${t.name} »`);
  const lost = pv.dropped.map((x) => `« ${x} »`).join(', ');
  toast(`Mise en page « ${t.name} » appliquée.${lost ? ` Pas de place pour ${lost} : ⌘Z pour revenir.` : ' ⌘Z pour revenir.'}`);
}

async function saveTemplate(name: string) {
  const d = C.detail;
  const s = freeSlide();
  if (!d || !s) return;
  // Sans fond choisi, la diapositive prend celui de sa mise en page fixe : il part avec elle.
  const background = s.background ?? (d.defaultBackdrop ? undefined : d.layouts.find((l) => l.id === s.layout)?.background);
  try {
    const id = await layoutsApi.saveSlide(d.gameId, name, { ...s, background });
    C.naming = false;
    free.slide((x) => Object.assign(x, { layout: id, background }), 'mise en page enregistrée');
    toast(`« ${name} » rejoint les mises en page du projet : Iris pourra repartir d’elle.`);
  } catch (e) {
    fail(e);
  }
}

async function makeFree(all: boolean) {
  const d = C.detail;
  if (!d) return;
  try {
    const design = await carouselApi.makeFree(d.gameId, d.id, d.design, all ? null : C.slide);
    Object.assign(C, { block: null, el: null });
    free.design((x) => void (x.slides = design.slides), all ? 'carrousel rendu libre' : 'diapositive rendue libre');
    toast(all ? 'Toutes les diapositives sont libres : ⌘Z pour revenir.' : 'La diapositive est libre : ⌘Z pour revenir.');
  } catch (e) {
    fail(e);
  }
}

// ---------------------------------------------------------------- panneau

function set(prop: string, v: string) {
  const e = curEl();
  if (!e) return;
  const label: Record<string, string> = { font: 'police', align: 'alignement', color: 'couleur', hi: 'mots en couleur', frame: 'cadre', fit: 'remplissage', shape: 'forme', 'bg.style': 'fond du texte', 'bg.color': 'fond du texte', 'anim.effect': 'apparition', 'anim.by': 'apparition' };
  if (prop.startsWith('anim.') && v) playOnSave();
  onEl((x) => {
    if (prop === 'anim.effect') x.anim = v ? { effect: v, by: x.anim?.by } : undefined;
    else if (prop === 'anim.by') x.anim = { effect: x.anim?.effect ?? 'fondu', by: v === 'tout' ? undefined : v };
    else if (prop === 'bg.style') x.bg = v ? { style: v, color: x.bg?.color ?? 'accent' } : undefined;
    else if (prop === 'bg.color') x.bg = { style: x.bg?.style ?? 'pastille', color: v };
    else if (prop === 'align') x.align = v === 'left' ? undefined : v;
    else if (prop === 'fit') x.fit = v === 'cover' ? undefined : v;
    else (x as Record<string, unknown>)[prop] = v || undefined;
  }, label[prop] ?? prop);
}

/** Tout animer (chaque texte monte, une liste point par point, le reste arrive en fondu ; les choix déjà faits
 * restent), ou plus aucune animation. */
function animateSlide(on: boolean) {
  if (on) playOnSave();
  free.slide((s) => {
    for (const e of s.elements ?? []) {
      if (e.hidden || (on && e.anim)) continue;
      e.anim = !on ? undefined : e.type === 'text' ? { effect: 'montee', by: e.list ? 'point' : undefined } : { effect: 'fondu' };
    }
  }, on ? 'animation de la diapositive' : 'sans animation');
}

/** Un clic du panneau ou de la barre flottante (`shift` : Maj enfoncée) ; `false` : ce n'en était pas un. */
export function onFreeClick(t: HTMLElement, shift = false): boolean {
  const q = (sel: string) => t.closest<HTMLElement>(sel);
  const g = q('[data-fr-group]');
  if (g) return groupAct(g.dataset.frGroup!), true;
  const a = q('[data-fr-act]');
  if (a?.dataset.frAct === 'animate' || a?.dataset.frAct === 'still') return animateSlide(a.dataset.frAct === 'animate'), true;
  if (a) return act(a.dataset.frAct!, a.dataset.frArg), true;
  const s = q('[data-fr-set]');
  if (s) return set(s.dataset.frSet!, s.dataset.frV ?? ''), true;
  const plus = q('[data-fr-add]');
  if (plus) return add(plus.dataset.frAdd!), true;
  const layer = q('[data-fr-layer]');
  if (layer) {
    const la = q('[data-fr-layer-act]');
    // Maj-clic dans la liste : l'élément rejoint (ou quitte) ceux qu'on a choisis ensemble.
    if (shift && !la) return toggle(layer.dataset.frLayer!), true;
    setPicked([layer.dataset.frLayer!]);
    Object.assign(C, { editing: null, shapes: false });
    if (la) act(la.dataset.frLayerAct!);
    else free.redraw();
    return true;
  }
  if (q('[data-fr-desel]')) {
    setPicked([]);
    return free.redraw(), true;
  }
  const tpl = q('[data-fr-tpl]');
  if (tpl) return applyTemplate(tpl.dataset.frTpl!), true;
  if (q('[data-fr-save-open]')) {
    C.naming = true;
    free.redraw();
    const input = $<HTMLInputElement>('[data-fr-name]');
    input?.focus();
    input?.select();
    return true;
  }
  if (q('[data-fr-name-cancel]')) {
    C.naming = false;
    return free.redraw(), true;
  }
  const mk = q('[data-fr-makefree]');
  if (mk) return void makeFree(mk.dataset.frMakefree === 'all'), true;
  return false;
}

/** L'élément à l'écran suit un curseur ; la retouche part au relâché (`onFreeChange`). */
function live(e: Element, prop: string, v: number, input: HTMLInputElement) {
  const nd = document.querySelector<HTMLElement>(`#cs-frame .cs [data-el="${CSS.escape(e.id)}"]`);
  const out = input.parentElement?.querySelector('.cs-mono');
  if (out) out.textContent = prop === 'opacity' ? `${Math.round(v * 100)} %` : prop === 'rot' ? `${Math.round(v)}°` : prop === 'zoom' ? `×${v.toLocaleString('fr-FR')}` : `${Math.round(v)} %`;
  if (!nd) return;
  if (prop === 'rot') nd.style.transform = v ? `rotate(${v}deg)` : '';
  else if (prop === 'opacity') nd.style.opacity = String(v);
  else {
    const f: [number, number] = [...(e.focus ?? [50, 50])];
    if (prop !== 'zoom') f[Number(prop.split('.')[1])] = v;
    nd.querySelectorAll<HTMLImageElement>('img').forEach((img) => showCrop(img, { focus: f, zoom: prop === 'zoom' ? v : e.zoom ?? 1 }, true));
  }
}

export function onFreeInput(t: HTMLInputElement): boolean {
  const e = curEl();
  if (t.matches('[data-fr-text]') && e) {
    onEl((x) => void (x.text = t.value), undefined, `fr-text-${C.slide}-${e.id}`);
    return true;
  }
  const r = t.dataset.frRange;
  if (r && e) return live(e, r, Number(t.value), t), true;
  return !!t.closest('[data-fr-save]');
}

export function onFreeChange(t: HTMLInputElement): boolean {
  const e = curEl();
  const r = t.dataset.frRange;
  if (r && e) {
    const v = Number(t.value);
    onEl((x) => {
      if (r === 'rot') x.rot = v || undefined;
      else if (r === 'opacity') x.opacity = v >= 1 ? undefined : v;
      else if (r === 'zoom') x.zoom = v > 1 ? v : undefined;
      else {
        const f: [number, number] = [...(x.focus ?? [50, 50])] as [number, number];
        f[Number(r.split('.')[1])] = v;
        x.focus = f[0] === 50 && f[1] === 50 ? undefined : f;
      }
    }, r === 'rot' ? 'rotation' : r === 'opacity' ? 'opacité' : 'cadrage');
    return true;
  }
  const c = t.dataset.frCheck;
  if (c === 'slide.foot') {
    free.slide((s) => void (s.foot = t.checked ? undefined : false), t.checked ? 'pied de page' : 'sans pied de page');
    return true;
  }
  if (c && e) {
    onEl((x) => void ((x as Record<string, unknown>)[c] = t.checked || undefined), c === 'list' ? 'liste' : c === 'upper' ? 'majuscules' : 'ombre');
    return true;
  }
  if (t.matches('[data-fr-role]') && e) {
    onEl((x) => void (x.role = t.value), 'rôle');
    return true;
  }
  return false;
}

export function onFreeSubmit(form: HTMLFormElement): boolean {
  if (!form.matches('[data-fr-save]')) return false;
  const name = (form.querySelector<HTMLInputElement>('[data-fr-name]')?.value ?? '').trim();
  if (!name) {
    toast('Donne un nom à la mise en page', 'error');
    return true;
  }
  void saveTemplate(name);
  return true;
}
