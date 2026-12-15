import { listen } from '@tauri-apps/api/event';
import { api } from './api';
import { $ } from './atelierState';
import {
  addSlide, carouselShown, change, changeSlide, close, draw, ensureChat, exportAs, fail, flush, hooks, load, moveSlide, playSlide, reloadSoon,
  renderCarousel, save, settings, snapshot, status, take, undoRedo,
} from './carousel';
import { carouselApi, type CarouselDetail } from './carouselApi';
import { bindCanvas, blockSize, nudge, pinMessage, place, sizesNow } from './carouselCanvas';
import { C, openCarousel, type SideTab } from './carouselState';
import { free } from './carouselFree';
import { freeKey } from './carouselFreeActs';
import { groupKey } from './carouselFreeGroup';
import { onFreeChange, onFreeClick, onFreeInput, onFreeSubmit } from './carouselFreeEvents';
import { onModelChange, onModelClick, onModelInput, onModelSubmit } from './carouselModelEvents';
import { beforeFormatChange } from './formatSwitch';
import { refreshWaiting } from './media';
import { emptyChat, layoutOf } from './carouselView';
import { MAX_SCREENS, isStory } from './storyView';
import { onMusicClick, onMusicSubmit } from './musicPick';
import { musicOf } from './publishTab';
import { addTwin, sendToPhone } from './twins';
import { prefillChat } from './chat';
import { chat, hooks as chatHooks, type ChatEvent } from './chatState';
import { currentProject, toast } from './state';

/** Les clics, saisies, gestes et raccourcis de l'Atelier des carrousels. */

function onClick(t: HTMLElement, shift = false) {
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  const opened = data('data-cs-open');
  if (opened) {
    const p = currentProject();
    if (p) openCarousel(p.id, opened);
    return hooks.rerender();
  }
  const d = C.detail;
  if (!d || !t.closest('.cs-work')) return;
  if (onMusicClick(t, musicOf(d), () => void load())) return;
  const twin = t.closest<HTMLElement>('[data-twin-add]')?.dataset.twinAdd;
  if (twin) return void flush().then(() => addTwin(d, twin, async () => (await hooks.refresh(), await load())));
  const phone = t.closest<HTMLButtonElement>('[data-phone-send]');
  if (phone) return void flush().then(() => sendToPhone(d, phone, load));
  if (t.closest('[data-cs-back]')) return close();
  if (!t.closest('[data-cs-remove]') && C.confirmRemove) C.confirmRemove = false;
  if (t.closest('[data-cs-remove]')) {
    if (!C.confirmRemove) {
      C.confirmRemove = true;
      return renderCarousel();
    }
    return void api.draftDelete(d.gameId, d.id).then(async () => {
      toast(`« ${d.title} » est à la corbeille`);
      close();
      await hooks.refresh();
    }).catch(fail);
  }
  // Le niveau du panneau : tout le contenu, ou une diapositive (« data-cs-scope »). Un clic sur l'image y revient.
  const scope = data('data-cs-scope');
  if (scope) {
    Object.assign(C, { whole: scope === 'whole', el: null, block: null, editing: null, shapes: false, naming: false, tab: 'slide', group: { at: '', ids: [] } });
    const to = Number(data('data-cs-go') ?? C.slide);
    if (to >= 0 && to < d.design.slides.length) C.slide = to;
    return renderCarousel();
  }
  if (C.whole && t.closest('#cs-box, #cs-strip')) {
    C.whole = false;
    renderCarousel();
  }
  if (t.closest('[data-cs-play]')) return playSlide();
  if (t.closest('[data-cs-undo]')) return undoRedo(true);
  if (t.closest('[data-cs-redo]')) return undoRedo(false);
  const exp = data('data-cs-export');
  if (exp) return void exportAs(exp as 'pdf' | 'png' | 'mp4');
  if (t.closest('[data-cs-validate]')) return void status('ready');
  if (t.closest('[data-cs-unvalidate]')) return void status('draft');
  if (t.closest('[data-cs-done]')) return void status('done');
  if (t.closest('[data-cs-slot-free]')) return void settings('slot', '');
  const go = data('data-cs-go');
  if (go !== null) {
    const n = Number(go);
    if (n < 0 || n >= d.design.slides.length) return;
    if (n !== C.slide) Object.assign(C, { slide: n, block: null, pin: null, el: null, shapes: false, naming: false });
    if (t.closest('.side-body')) C.tab = 'slide';
    return renderCarousel();
  }
  if (t.closest('[data-cs-comment]')) {
    Object.assign(C, { commenting: !C.commenting, pin: null, block: null, el: null });
    return renderCarousel(true);
  }
  if (t.closest('[data-cs-pin-cancel]')) {
    C.pin = null;
    return renderCarousel(true);
  }
  if (t.closest('[data-cs-add]')) return addSlide();
  const tab = data('data-cs-tab');
  if (tab || t.closest('[data-cs-bgphoto]')) {
    // « Une photo en fond… » ouvre la médiathèque pour le fond ; les autres boutons, pour l'image de la diapositive.
    C.mediaFor = tab ? 'image' : 'fond';
    C.tab = (tab ?? 'media') as SideTab;
    C.naming = false;
    if (C.tab === 'media') refreshWaiting(d.gameId);
    return renderCarousel();
  }
  if (t.closest('[data-cs-media-image]')) {
    C.mediaFor = 'image';
    return renderCarousel();
  }
  if (onModelClick(t, d)) return;
  if (onFreeClick(t, shift)) return;
  return onSlideClick(t, data, d);
}

/** Les réglages de la diapositive (panneau de droite). */
function onSlideClick(t: HTMLElement, data: (sel: string) => string | null, d: CarouselDetail) {
  const lay = data('data-cs-layout');
  if (lay) return changeSlide((s) => void (s.layout = lay), 'mise en page');
  const bg = data('data-cs-bg');
  if (bg !== null) return changeSlide((s) => void (s.background = bg || undefined), 'fond');
  const effect = data('data-cs-effect');
  if (effect !== null) return changeSlide((s) => void (s.effect = effect || undefined), 'effet du fond');
  if (t.closest('[data-cs-veil-auto]')) return changeSlide((s) => void delete s.veil, 'voile automatique');
  const fsize = data('data-cs-fsize');
  if (fsize) {
    const [b, by] = fsize.split('|');
    const now = d.design.slides[C.slide]?.edits?.[b]?.size ?? sizesNow()[b] ?? 40;
    return changeSlide((s) => void (s.edits = { ...s.edits, [b]: { ...s.edits?.[b], size: Math.max(12, Math.round(now + Number(by))) } }), undefined, `size-${C.slide}-${b}`);
  }
  const size = data('data-cs-size');
  if (size && C.block) {
    const now = d.design.slides[C.slide]?.edits?.[C.block]?.size ?? blockSize() ?? 40;
    return changeSlide((s) => void (s.edits = { ...s.edits, [C.block!]: { ...s.edits?.[C.block!], size: Math.max(12, Math.round(now + Number(size))) } }), undefined, `size-${C.slide}-${C.block}`);
  }
  const align = data('data-cs-align');
  if (align && C.block) {
    const b = C.block;
    return changeSlide((s) => {
      const e = { ...s.edits?.[b] };
      e.align = e.align === align ? undefined : align;
      s.edits = { ...s.edits, [b]: e };
    }, 'alignement');
  }
  const where = data('data-cs-place');
  if (where && C.block) return place(where);
  const color = data('data-cs-color');
  if (color !== null && C.block) {
    const b = C.block;
    return changeSlide((s) => void (s.edits = { ...s.edits, [b]: { ...s.edits?.[b], color: color || undefined } }), 'couleur');
  }
  if (t.closest('[data-cs-unplace]') && C.block) {
    const b = C.block;
    return changeSlide((s) => {
      const e = { ...s.edits };
      delete e[b];
      s.edits = e;
    }, 'bloc remis en place');
  }
  if (t.closest('[data-cs-reset]')) return changeSlide((s) => void delete s.edits, 'diapositive remise en page');
  const fit = data('data-cs-fit');
  if (fit) return changeSlide((s) => void (s.fit = fit === 'cover' ? undefined : fit), 'cadre de l’image');
  if (t.closest('[data-cs-noimage]'))
    return changeSlide((s) => {
      delete s.image;
      if (s.background === 'image') delete s.background;
    }, 'image retirée');
  const use = data('data-cs-use');
  if (use && C.mediaFor === 'fond') {
    Object.assign(C, { tab: 'slide', mediaFor: 'image' });
    return changeSlide((s) => void (s.background = `photo:${use}`), 'photo de fond');
  }
  if (use) {
    C.tab = 'slide';
    return changeSlide((s) => {
      s.image = use;
      if (!layoutOf(d, s).blocks.includes('image')) s.layout = 'image-haut';
    }, 'image choisie');
  }
  const sticker = data('data-cs-sticker-kind');
  if (sticker !== null)
    return changeSlide((s) => {
      // Changer de sorte garde la question ; les réponses ne vont qu'au sondage et au quiz.
      s.sticker = sticker ? { kind: sticker, text: s.sticker?.text, options: ['sondage', 'quiz'].includes(sticker) ? s.sticker?.options : undefined } : undefined;
      if (!sticker && s.edits?.sticker) {
        const e = { ...s.edits };
        delete e.sticker;
        s.edits = e;
      }
    }, sticker ? 'sticker' : 'sticker retiré');
  const move = data('data-cs-move');
  if (move) return moveSlide(C.slide, C.slide + Number(move));
  if (t.closest('[data-cs-dup]') && d.format !== 'image' && !(isStory(d) && d.design.slides.length >= MAX_SCREENS)) {
    change((design) => {
      const copy = structuredClone(design.slides[C.slide]);
      // Dans un modèle, la copie est un nouveau type.
      if (d.editing && copy.part) copy.part = { name: `${copy.part.name} (2)`, min: copy.part.min, max: copy.part.max };
      design.slides.splice(C.slide + 1, 0, copy);
    }, { label: 'diapositive dupliquée' });
    C.slide += 1;
    return renderCarousel();
  }
  if (t.closest('[data-cs-delete]')) {
    const at = C.slide;
    change((design) => void design.slides.splice(at, 1), { label: `diapositive ${at + 1} supprimée` });
    Object.assign(C, { slide: Math.max(0, at - 1), block: null, el: null });
    toast('Diapositive supprimée : ⌘Z pour la retrouver');
    return renderCarousel();
  }
  return null;
}

/** Le voile suit le curseur sur l'aperçu ; le rendu (et la couleur du texte) suit au relâché. */
function liveVeil(v: number) {
  const slide = $('#cs-frame .cs');
  const img = slide?.querySelector('.bgimg');
  if (!slide || !img) return;
  let veil = slide.querySelector<HTMLElement>('.veil');
  if (!veil) {
    veil = document.createElement('i');
    veil.className = 'veil';
    img.after(veil);
  }
  veil.className = 'veil';
  veil.style.background = `rgba(${v < 0 ? '255,255,255' : '0,0,0'},${Math.abs(v)})`;
}

export async function initCarousel(refresh: () => Promise<void>, rerender: () => void) {
  // Changer de format : une retouche en attente s'enregistre d'abord.
  beforeFormatChange(flush);
  hooks.refresh = refresh;
  hooks.rerender = rerender;
  bindCanvas(changeSlide, (stale) => renderCarousel(stale));
  Object.assign(free, { slide: changeSlide, design: (fn: Parameters<typeof change>[0], label: string) => change(fn, { label }), redraw: renderCarousel, reload: load });
  const before = chatHooks.emptyView;
  chatHooks.emptyView = (context) => (C.detail && context === C.detail.context ? emptyChat(C.detail) : (before?.(context) ?? null));
  // Les cartes des créations vivent aussi hors de l'éditeur (accueil de l'Atelier).
  document.addEventListener('click', (ev) => onClick(ev.target as HTMLElement, ev.shiftKey));
  const root = $('#view-atelier')!;
  root.addEventListener('input', (ev) => {
    const t = ev.target as HTMLInputElement;
    const d = C.detail;
    if (!d || !t.closest('.cs-work') || onModelInput(t, d) || onFreeInput(t)) return;
    const field = t.dataset.csField;
    if (field) return changeSlide((s) => void ((s as Record<string, unknown>)[field] = t.value), undefined, `field-${C.slide}-${field}`);
    const part = t.dataset.csSticker;
    if (part)
      return changeSlide((s) => {
        if (!s.sticker) return;
        if (part === 'options') s.sticker.options = t.value.split('\n').map((o) => o.trim()).filter(Boolean).slice(0, 4);
        else (s.sticker as Record<string, unknown>)[part] = t.value;
      }, undefined, `sticker-${C.slide}-${part}`);
    if (t.matches('[data-cs-caption]')) {
      snapshot('caption');
      d.caption = t.value;
      save(800, null);
      const counter = t.closest('label')?.querySelector('.counter');
      if (counter) {
        const max = Number(counter.textContent?.split('/')[1] ?? 0);
        counter.textContent = `${[...t.value].length}/${max}`;
        counter.classList.toggle('over', [...t.value].length > max);
      }
      return;
    }
    if (t.matches('[data-cs-filter]')) {
      C.filter = t.value;
      const q = t.value.trim().toLowerCase();
      root.querySelectorAll<HTMLElement>('.cs-work .pick').forEach((el) => (el.hidden = !!q && !(el.title.toLowerCase().includes(q) || (el.dataset.csUse ?? '').includes(q))));
      return;
    }
    // Aperçu direct pendant qu'on tire un curseur ; l'enregistrement se fait au relâché.
    const el = (sel: string) => $(`#cs-frame [data-b="${sel}"]`) ?? null;
    if (t.matches('[data-cs-size-range]') && C.block) {
      const b = el(C.block);
      if (b) b.style.fontSize = `${t.value}px`;
      return;
    }
    if (t.matches('[data-cs-veil]')) return liveVeil(Number(t.value) / 100);
    if (t.matches('[data-cs-focus]')) {
      const axis = Number(t.dataset.csFocus);
      const s = d.design.slides[C.slide];
      const f: [number, number] = [...(s?.focus ?? [50, 50])] as [number, number];
      f[axis] = Number(t.value);
      $('#cs-frame .cs')?.querySelectorAll<HTMLElement>('.b-image img, .bgimg').forEach((img) => (img.style.objectPosition = `${f[0]}% ${f[1]}%`));
    }
  });
  root.addEventListener('change', (ev) => {
    const t = ev.target as HTMLInputElement;
    if (!C.detail || !t.closest('.cs-work') || onModelChange(t, C.detail) || onFreeChange(t)) return;
    if (t.matches('[data-cs-version]')) {
      const d = C.detail;
      return void carouselApi.restore(d.gameId, d.id, Number(t.value)).then((x) => (take(x, true), renderCarousel(true))).catch(fail);
    }
    const set = t.dataset.csSet as 'title' | 'channel' | 'slot' | undefined;
    if (set) return void settings(set, t.value);
    if (t.matches('[data-cs-ratio]')) return change((design) => void (design.ratio = t.value), { label: 'format' });
    if (t.matches('[data-cs-sticker-answer]'))
      return changeSlide((s) => void (s.sticker && (s.sticker.answer = t.value === '' ? undefined : Number(t.value))), 'bonne réponse');
    if (t.matches('[data-cs-size-range]') && C.block) {
      const b = C.block;
      return changeSlide((s) => void (s.edits = { ...s.edits, [b]: { ...s.edits?.[b], size: Number(t.value) } }), 'taille du texte');
    }
    if (t.matches('[data-cs-veil]')) return changeSlide((s) => void (s.veil = Number(t.value) / 100), 'voile');
    if (t.matches('[data-cs-focus]')) {
      const axis = Number(t.dataset.csFocus);
      return changeSlide((s) => {
        const f: [number, number] = [...(s.focus ?? [50, 50])] as [number, number];
        f[axis] = Number(t.value);
        s.focus = f;
      }, 'cadrage');
    }
  });
  // Le panneau se redessine dès qu'on quitte un champ (vérifications, compteurs).
  root.addEventListener('focusout', (ev) => {
    if ((ev.target as HTMLElement).closest('#cs-side')) window.setTimeout(() => renderCarousel(), 0);
  });
  root.addEventListener('submit', (ev) => {
    const form = ev.target as HTMLFormElement;
    if (C.detail && onModelSubmit(form, C.detail)) return ev.preventDefault();
    if (onFreeSubmit(form)) return ev.preventDefault();
    if (onMusicSubmit(form, C.detail ? musicOf(C.detail) : null, () => void load())) return ev.preventDefault();
    if (form.matches('[data-cs-validate-at]')) {
      ev.preventDefault();
      const at = (form.elements.namedItem('at') as HTMLInputElement).value;
      if (at) void status('ready', at);
      return;
    }
    if (form.matches('[data-cs-draw]')) {
      ev.preventDefault();
      return void draw(form);
    }
    if (form.matches('[data-cs-pin-form]')) {
      ev.preventDefault();
      const text = form.querySelector<HTMLTextAreaElement>('[data-cs-pin-text]')?.value.trim() ?? '';
      if (!text) return;
      const input = $<HTMLTextAreaElement>('#chat-input');
      const before = input?.value.trim() ? `${input.value.trimEnd()}\n` : '';
      prefillChat(`${before}${pinMessage(text)}`);
      Object.assign(C, { pin: null, commenting: false });
      renderCarousel(true);
    }
  });
  root.addEventListener('keydown', (ev) => {
    const t = ev.target as HTMLElement;
    if (!t.matches('[data-cs-pin-text]')) return;
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      ev.preventDefault();
      t.closest<HTMLFormElement>('[data-cs-pin-form]')?.requestSubmit();
    } else if (ev.key === 'Escape') {
      C.pin = null;
      renderCarousel(true);
    }
  });
  // Diapositives réordonnées en glissant leur vignette.
  root.addEventListener('dragstart', (ev) => {
    const th = (ev.target as HTMLElement).closest<HTMLElement>('[data-cs-drag]');
    if (th) ev.dataTransfer?.setData('text/x-cs-slide', th.dataset.csDrag!);
  });
  root.addEventListener('dragover', (ev) => {
    if ((ev.target as HTMLElement).closest('[data-cs-drag]') && ev.dataTransfer?.types.includes('text/x-cs-slide')) ev.preventDefault();
  });
  root.addEventListener('drop', (ev) => {
    const th = (ev.target as HTMLElement).closest<HTMLElement>('[data-cs-drag]');
    const from = ev.dataTransfer?.getData('text/x-cs-slide');
    if (!th || from === undefined || from === '') return;
    ev.preventDefault();
    moveSlide(Number(from), Number(th.dataset.csDrag));
  });
  document.addEventListener('keydown', (ev) => {
    if (!C.mounted || !carouselShown()) return;
    const t = ev.target;
    if (t instanceof Element && t.closest('input, textarea, select, [contenteditable]')) return;
    const cmd = ev.metaKey || ev.ctrlKey;
    if (cmd && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      return undoRedo(!ev.shiftKey);
    }
    if (groupKey(ev) || freeKey(ev)) return;
    if (cmd) return;
    if (ev.key === 'Escape') {
      // Échap remonte d'un niveau : une feuille (médiathèque, mises en page) se ferme, un bloc ou un mode se
      // quitte, puis la diapositive laisse la place au contenu entier.
      const several = (C.detail?.design.slides.length ?? 0) > 1;
      if (C.tab === 'media' || C.tab === 'layouts') C.tab = 'slide';
      else if (C.block || C.commenting || C.pin || C.shapes || C.tab === 'post' || !several) Object.assign(C, { block: null, commenting: false, pin: null, el: null, shapes: false });
      else C.whole = true;
      return renderCarousel(true);
    }
    const step = ev.shiftKey ? 2 : 0.5;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const a = arrows[ev.key];
    if (!a) return;
    ev.preventDefault();
    if (C.block) return void nudge(a[0], a[1]);
    const n = C.detail?.design.slides.length ?? 0;
    const to = C.slide + (ev.key === 'ArrowLeft' ? -1 : ev.key === 'ArrowRight' ? 1 : 0);
    if (to !== C.slide && to >= 0 && to < n) {
      Object.assign(C, { slide: to, el: null });
      renderCarousel();
    }
  });
  await listen<ChatEvent>('chat-event', (ev) => {
    const d = C.detail;
    if (!d || !C.mounted) return;
    const e = ev.payload;
    if (e.kind === 'done' || e.kind === 'error') {
      if (chat.context === d.context) {
        void load();
        void hooks.refresh();
      } else window.setTimeout(() => void ensureChat(), 50);
    } else if (e.kind === 'item' && e.item.kind === 'tool' && chat.context === d.context) reloadSoon();
  });
}
