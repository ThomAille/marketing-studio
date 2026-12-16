import { blueprintApi } from './blueprintApi';
import { clean, type CarouselDetail, type Element, type SlideDesign } from './carouselApi';
import { C, openCarousel } from './carouselState';
import { changeSlide, close, fail, flush, hooks, load, renderCarousel, snapshot, take } from './carousel';
import { onEl } from './carouselFreeActs';
import { titleFont } from './carouselFree';
import { isField, layoutOfType, typeOf } from './carouselModel';
import { setFamily } from './identityFamilies';
import { goProject, toast } from './state';

/** Les clics et saisies de l'éditeur qui touchent au modèle d'un contenu, ou au modèle qu'on retouche (carouselModel.ts). */

let asking = '';
/** « Fermer » a été cliqué une fois sur un modèle retouché : un second clic ferme sans enregistrer. */
let closing = false;

/** Le contenu essayé dans chaque modèle de son format (feuille « Changer de modèle »). */
export function ensureTrials() {
  const d = C.detail;
  if (!d || d.editing) return;
  const key = `${d.id}:${d.versions[d.versions.length - 1]?.n ?? 0}:${d.design.slides.length}`;
  if (C.trials?.key === key || asking === key) return;
  asking = key;
  blueprintApi
    .trials(d.gameId, d.id, clean(d.design))
    .then((list) => {
      if (asking !== key) return;
      asking = '';
      C.trials = { key, list };
      renderCarousel();
    })
    .catch((e) => {
      asking = '';
      fail(e);
    });
}

/** Ouvre un modèle dans l'éditeur (un brouillon d'édition) ; `from` : le contenu où revenir en le fermant. */
export async function openModelEditor(project: string, model: string, o: { type?: number; from?: string } = {}) {
  const draft = await blueprintApi.edit(project, model);
  if (o.from) sessionStorage.setItem(`bpfrom:${draft}`, o.from);
  C.goSlide = o.type ?? null;
  openCarousel(project, draft);
  goProject(project, 'atelier');
  hooks.rerender();
}

async function busy(job: () => Promise<void>) {
  if (C.bpBusy) return;
  await flush();
  C.bpBusy = true;
  renderCarousel();
  try {
    await job();
  } catch (e) {
    fail(e);
  } finally {
    C.bpBusy = false;
    renderCarousel();
  }
}

async function closeModel(d: CarouselDetail) {
  if (C.undo.length && !closing) {
    closing = true;
    toast('Tes retouches du modèle ne sont pas enregistrées : clique encore « Identité » pour fermer sans les garder.', 'error');
    window.setTimeout(() => (closing = false), 6000);
    return;
  }
  closing = false;
  const from = sessionStorage.getItem(`bpfrom:${d.id}`);
  sessionStorage.removeItem(`bpfrom:${d.id}`);
  await flush();
  try {
    await blueprintApi.close(d.gameId, d.id);
  } catch (e) {
    fail(e);
  }
  if (from) {
    openCarousel(d.gameId, from);
    hooks.rerender();
  } else {
    close();
    setFamily(d.gameId, 'slides');
    goProject(d.gameId, 'identity');
  }
}

/** La diapositive reprend la mise en page de son type : ses textes et ses images restent. */
function backToType(d: CarouselDetail) {
  const ty = typeOf(d);
  const t = ty && layoutOfType(d, ty.t);
  if (!t) return;
  changeSlide((s: SlideDesign) => {
    const old = s.elements ?? [];
    s.elements = t.elements.map((te) => {
      const ne = structuredClone(te);
      const from = old.find((e) => e.id === te.id) ?? (isField(te) ? old.find((e) => e.role === te.role) : undefined);
      if (from && isField(te)) Object.assign(ne, { text: from.text, src: from.src, prompt: from.prompt, focus: from.focus, zoom: from.zoom, size: from.size ?? te.size });
      return ne;
    });
    if (t.background) Object.assign(s, { background: t.background, effect: t.effect });
    s.foot = t.foot;
    s.layout = t.id;
  }, 'revenir au modèle');
  toast(`${d.format === 'story' ? 'L’écran' : 'La diapositive'} suit de nouveau « ${ty.t.name} ». ⌘Z pour revenir.`);
}

/** Le calque reprend le style du modèle : son texte ou son image restent. */
function backLayer(d: CarouselDetail) {
  const ty = typeOf(d);
  const t = ty && layoutOfType(d, ty.t);
  if (!t) return;
  onEl((e, list) => {
    const te = t.elements.find((x) => x.id === e.id);
    if (!te) return;
    list[list.indexOf(e)] = { ...structuredClone(te), text: e.text, src: e.src, prompt: e.prompt, focus: e.focus, zoom: e.zoom, size: e.size ?? te.size };
  }, 'calque comme dans le modèle');
}

const num = (v: string, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(Number(v) || lo)));

export function onModelClick(t: HTMLElement, d: CarouselDetail): boolean {
  const q = (sel: string) => t.closest<HTMLElement>(sel);
  const edit = q('[data-bp-edit]');
  if (edit) {
    const type = edit.dataset.bpType;
    void busy(() => openModelEditor(d.gameId, edit.dataset.bpEdit!, { type: type ? Number(type) : undefined, from: d.editing ? undefined : d.id }));
    return true;
  }
  if (q('[data-bp-close]')) return void closeModel(d), true;
  const apply = q('[data-bp-apply]')?.dataset.bpApply;
  if (apply) {
    const name = d.models.find((m) => m.id === apply)?.name ?? apply;
    void busy(async () => {
      snapshot();
      try {
        const fresh = await blueprintApi.apply(d.gameId, d.id, apply);
        take(fresh, false);
      } catch (e) {
        C.undo.pop();
        throw e;
      }
      Object.assign(C, { tab: 'slide', whole: true, el: null, trials: null });
      toast(`« ${name} » appliqué : tes textes et tes images passent dans ses champs. ⌘Z pour revenir.`);
    });
    return true;
  }
  const back = q('[data-bp-back]')?.dataset.bpBack;
  if (back) return back === 'layer' ? backLayer(d) : backToType(d), true;
  if (q('[data-bp-take]')) {
    const ty = typeOf(d);
    if (!ty) return true;
    void busy(async () => {
      await blueprintApi.takeSlide(d.gameId, d.id, C.slide, ty.t.id, null, false);
      toast(`« ${ty.t.name} » du modèle ${ty.m.name} prend cette mise en page : les nouveaux contenus aussi. Tes autres brouillons gardent la leur.`);
      await load();
    });
    return true;
  }
  const replace = q('[data-bp-replace]')?.dataset.bpReplace;
  if (replace) {
    const form = t.closest('form');
    const when = (form?.querySelector<HTMLTextAreaElement>('[name="when"]')?.value ?? '').trim();
    void busy(async () => {
      await blueprintApi.fromContent(d.gameId, d.id, '', when || null, replace);
      toast(`Le modèle ${d.model?.name ?? ''} reprend ce contenu. Ses brouillons gardent leurs diapositives.`);
      C.tab = 'slide';
      await load();
    });
    return true;
  }
  if (q('[data-bp-save]')) {
    void busy(async () => {
      const r = await blueprintApi.save(d.gameId, d.id, C.bpDrafts);
      const more = C.bpDrafts && r.updated ? ` · ${r.updated} brouillon${r.updated > 1 ? 's' : ''} mis à jour` : '';
      toast(`Modèle « ${d.model?.name ?? ''} » enregistré${more}. Les contenus validés ou publiés n’ont pas changé.`);
      C.tab = 'slide';
      await load();
    });
    return true;
  }
  if (q('[data-bp-saveas]')) {
    const name = `${d.model?.name ?? 'Modèle'} (copie)`;
    void busy(async () => {
      await blueprintApi.saveAs(d.gameId, d.id, name);
      toast(`Copie « ${name} » enregistrée : l’original ne change pas. Tu retouches maintenant la copie.`);
      C.tab = 'slide';
      await load();
    });
    return true;
  }
  const repeat = q('[data-bp-repeat]')?.dataset.bpRepeat;
  if (repeat) {
    changeSlide((s) => void (s.part = { ...(s.part ?? { name: 'Nouveau type' }), min: 1, max: repeat === '1' ? 1 : Math.max(s.part?.max ?? 1, 5) }), 'répétition du type');
    return true;
  }
  const kind = q('[data-bp-kind]')?.dataset.bpKind;
  if (kind) {
    onEl((e: Element) => {
      if (kind === 'field') e.role = e.type === 'image' ? 'image' : titleFont(e) ? 'title' : 'text';
      else {
        delete e.role;
        delete e.field;
      }
    }, kind === 'field' ? 'calque devenu champ' : 'calque devenu fixe');
    return true;
  }
  return false;
}

export function onModelInput(t: HTMLInputElement, d: CarouselDetail): boolean {
  const part = t.dataset.bpPart;
  if (part && d.editing) {
    changeSlide((s) => {
      const p = { ...(s.part ?? { name: 'Nouveau type', min: 1, max: 1 }) };
      if (part === 'name') p.name = t.value;
      if (part === 'min') p.min = num(t.value, 0, 20);
      if (part === 'max') p.max = num(t.value, 1, 20);
      if (p.min > p.max) p.min = p.max;
      s.part = p;
    }, undefined, `bp-part-${C.slide}-${part}`);
    return true;
  }
  const field = t.dataset.bpField as 'name' | 'max' | 'hint' | undefined;
  if (field && d.editing) {
    onEl((e) => {
      const f = { ...(e.field ?? {}) };
      if (field === 'max') f.max = t.value.trim() ? num(t.value, 1, 500) : undefined;
      else f[field] = t.value;
      e.field = f.name || f.max || f.hint ? f : undefined;
    }, undefined, `bp-field-${C.el}-${field}`);
    return true;
  }
  return false;
}

export function onModelChange(t: HTMLInputElement, d: CarouselDetail): boolean {
  if (t.dataset.bpDrafts) {
    C.bpDrafts = t.dataset.bpDrafts === '1';
    return true;
  }
  const set = t.dataset.bpSet as 'name' | 'when' | 'pillar' | undefined;
  if (set && d.editing) {
    const model = d.editing;
    const value = t.value.trim();
    if (set === 'name' && !value) return renderCarousel(), true;
    void blueprintApi
      .settings(d.gameId, model, { [set]: value })
      .then(() => load())
      .catch(fail);
    return true;
  }
  return false;
}

export function onModelSubmit(form: HTMLFormElement, d: CarouselDetail): boolean {
  if (form.matches('[data-bp-fromcontent]')) {
    const name = (form.elements.namedItem('name') as HTMLInputElement).value.trim();
    const when = (form.elements.namedItem('when') as HTMLTextAreaElement).value.trim();
    if (!name) return toast('Donne un nom au modèle', 'error'), true;
    void busy(async () => {
      await blueprintApi.fromContent(d.gameId, d.id, name, when || null);
      toast(`Modèle « ${name} » créé : il est dans Identité › Modèles, et ce contenu le suit.`);
      C.tab = 'slide';
      await load();
    });
    return true;
  }
  if (form.matches('[data-bp-addtype]')) {
    const name = (form.elements.namedItem('name') as HTMLInputElement).value.trim() || 'Nouveau type';
    void busy(async () => {
      await blueprintApi.takeSlide(d.gameId, d.id, C.slide, null, name, false);
      toast(`« ${name} » rejoint le modèle ${d.model?.name ?? ''} comme type de ${d.format === 'story' ? 'écran' : 'diapositive'}.`);
      await load();
    });
    return true;
  }
  return false;
}
