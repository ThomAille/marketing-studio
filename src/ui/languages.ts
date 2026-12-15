import { api, SITE_KINDS, type LanguageForm, type LanguageOption, type Project, type Site, type Slot } from './api';
import { esc, languageLabel } from './format';
import { icon } from './icons';
import { app, rerender } from './state';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const SHORT = ['', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];

const l = {
  tab: new Map<string, string>(),
  form: null as LanguageForm | null,
  formFor: '',
  confirmRemove: '',
  /** Langues qu'on peut ajouter, par projet (détectées dans les captures du jeu). */
  options: new Map<string, LanguageOption[]>(),
  /** Langues dont Claude écrit les textes : « jeu@lang ». */
  preparing: new Set<string>(),
  /** Le choix d'une langue à ajouter est ouvert. */
  adding: false,
  /** Le détail de la langue (nom, liens, textes, captures) est déplié. */
  detail: false,
};

/** La page Réseaux a changé les réseaux ou le compte d'une langue : relire le formulaire à la prochaine visite. */
export function forgetLanguageForm(gameId: string) {
  if (l.formFor.startsWith(`${gameId}|`)) l.formFor = '';
}

/** Après un changement fait ailleurs (Claude a écrit les textes) : relire la langue affichée. */
export function languageDone(gameId: string, lang: string) {
  l.preparing.delete(`${gameId}@${lang}`);
  l.options.delete(gameId);
  if (l.formFor === keyOf(gameId, lang)) l.formFor = '';
}

async function loadOptions(id: string) {
  if (l.options.has(id)) return;
  l.options.set(id, []);
  try {
    l.options.set(id, await api.languageOptions(id));
  } catch (e) {
    notify(String(e), 'error');
  }
  rerender();
}
let notify: (msg: string, kind?: 'info' | 'error') => void = () => {};
let refreshApp: () => Promise<void> = async () => {};

const keyOf = (id: string, lang: string) => `${id}|${lang}`;
const tabOf = (p: Project) => {
  const t = l.tab.get(p.id);
  return t && p.languages.some((x) => x.lang === t) ? t : p.language;
};
/** La langue dont les Réglages du projet montrent les réseaux, le rythme et le détail. */
export const currentLanguage = tabOf;

async function ensure(id: string, lang: string) {
  const k = keyOf(id, lang);
  if (l.formFor === k && l.form) return;
  try {
    l.form = await api.languageForm(id, lang);
    l.formFor = k;
  } catch (e) {
    notify(String(e), 'error');
  }
  rerender();
}

const slotText = (slots: Slot[]) =>
  slots.map((s) => `${s.days.length === 7 ? 'chaque jour' : s.days.map((d) => SHORT[d]).join(', ')} à ${s.time}`).join(' · ');

const opt = (value: string, label: string, current: string) => `<option value="${esc(value)}" ${current === value ? 'selected' : ''}>${esc(label)}</option>`;

const siteRow = (s: Site, i: number, passwordSet: boolean) => `
  <div class="site-row" data-site="${i}">
    <select data-field="kind">${SITE_KINDS.map((k) => opt(k.id, k.label, s.kind)).join('')}</select>
    <input data-field="label" placeholder="Libellé" value="${esc(s.label)}" />
    <input data-field="url" placeholder="https://…" value="${esc(s.url)}" />
    <button type="button" class="ghost icon-btn" data-site-remove="${i}" aria-label="Retirer">${icon('x', 15)}</button>
    ${s.kind === 'blog' ? `<div class="site-wp"><input data-field="user" placeholder="Identifiant WordPress" value="${esc(s.user ?? '')}" /><input data-field="password" type="password" autocomplete="off" placeholder="${passwordSet ? 'Mot de passe d’application enregistré ✓' : 'Mot de passe d’application'}" /></div>` : ''}
  </div>`;

function translationsBlock(p: Project, f: LanguageForm) {
  if (f.main) return '';
  const c = p.languages.find((x) => x.lang === f.lang)?.coverage;
  if (!c) return '';
  const todo = c.missing.length + c.stale.length + c.invalid.length;
  const busy = app.translating.has(`${p.id}@${f.lang}`);
  return `<section class="card fieldset"><h3>Traductions</h3>
    <p>${c.ready} post${c.ready > 1 ? 's' : ''} prêt${c.ready > 1 ? 's' : ''} en ${esc(languageLabel(f.lang))}${c.missing.length ? ` · <strong>${c.missing.length} manquant${c.missing.length > 1 ? 's' : ''}</strong>` : ''}${c.stale.length ? ` · ${c.stale.length} à refaire` : ''}${c.invalid.length ? ` · ${c.invalid.length} refusé${c.invalid.length > 1 ? 's' : ''}` : ''}${c.waiting.length ? ` · ${c.waiting.length} en attente de leur énigme ou solution` : ''}.</p>
    <p class="hint">Les posts s’écrivent en ${esc(languageLabel(p.language))} ; Iris les adapte pour cette langue chaque jour tant qu’elle est active. Le détail est sur la vue d’ensemble du projet.</p>
    <button type="button" class="small" data-translate="${esc(p.id)}|${esc(f.lang)}" ${busy || !todo ? 'disabled' : ''}>${icon('sparkles', 14)} ${busy ? 'Traduction…' : 'Traduire maintenant'}</button>
  </section>`;
}

/** Le rythme, la langue choisie : ses jours et son heure, enregistrés à chaque clic. */
const strip = (s: Slot, i: number | null, removable: boolean) => `
  <div class="rs-strip">
    ${DAYS.map((d, j) => `<button type="button" class="${s.days.includes(j + 1) ? 'on' : ''}" ${i == null ? 'disabled' : `data-rs-day="${i}|${j + 1}"`} aria-pressed="${s.days.includes(j + 1)}" aria-label="${SHORT[j + 1]}"><b>${d}</b></button>`).join('')}
    <span class="rs-time">${icon('clock', 14)}<input type="time" value="${esc(s.time)}" ${i == null ? 'disabled' : `data-rs-time="${i}"`} aria-label="Heure" /></span>
    ${i != null && removable ? `<button type="button" class="ghost icon-btn" data-rs-remove="${i}" aria-label="Retirer cet horaire">${icon('x', 14)}</button>` : ''}
  </div>`;

export function rhythmSection(p: Project) {
  const lang = tabOf(p);
  const head = (sub: string) => `<div class="sec-head"><h2>Rythme</h2>${sub ? `<p>${esc(sub)}</p>` : ''}</div>`;
  if (l.formFor !== keyOf(p.id, lang) || !l.form) {
    void ensure(p.id, lang);
    return `<section class="rsec">${head('')}<p class="muted">Chargement…</p></section>`;
  }
  const f = l.form;
  const iris = `<p class="rs-note"><nakiros-iris still bare style="width:22px"></nakiros-iris>${f.main && f.strategySlots.length ? 'La stratégie de contenu reprend ces horaires. ' : ''}Iris ne les change pas sans toi : elle te propose d’ajuster quand les échos le demandent.</p>`;
  let body: string;
  let sub: string;
  // Les horaires sont les tiens (0.5.2) : la stratégie de contenu les reprend, Iris ne les change pas sans toi.
  if (!f.main && !f.slots) {
    sub = `comme la langue principale : ${slotText(f.inheritedSlots) || 'aucun horaire'}`;
    body = `${f.inheritedSlots.map((x) => strip(x, null, false)).join('')}<button type="button" class="small" data-rs-own>${icon('clock', 13)} Des horaires propres à ${esc(languageLabel(f.lang))}</button>`;
  } else {
    const slots = f.slots ?? [];
    sub = slots.length ? slotText(slots) : 'aucun horaire : les vidéos attendent';
    body = `${slots.map((x, i) => strip(x, i, slots.length > 1)).join('')}
      <div class="row"><button type="button" class="ghost small" data-rs-add>${icon('plus', 13)} Ajouter un horaire</button>
      ${f.main ? '' : `<button type="button" class="ghost small" data-rs-inherit>Reprendre ceux de la langue principale</button>`}</div>`;
  }
  return `<section class="rsec">${head(sub)}<div class="card pad rs-card">${body}${iris}</div></section>`;
}

/** Section « Langues » : une pastille par langue (celle choisie règle les sections du dessus), l'ajout, puis son détail replié. */
export function languagesBlock(p: Project) {
  const lang = tabOf(p);
  void loadOptions(p.id);
  const options = l.options.get(p.id) ?? [];
  const langs = p.languages.length ? p.languages : [{ lang: p.language, main: true, active: p.active }];
  const chips = langs.map((x) => `<button type="button" class="lchip ${x.lang === lang ? 'on' : ''}" data-lang-tab="${esc(x.lang)}" aria-pressed="${x.lang === lang}">
      ${esc(languageLabel(x.lang))}${x.main ? ' · principale' : ''}${x.active ? '' : ' · en pause'}${l.preparing.has(`${p.id}@${x.lang}`) ? ' · Iris écrit ses textes…' : ''}</button>`).join('');
  const option = (o: LanguageOption) =>
    `<option value="${esc(o.code)}">${esc(languageLabel(o.code))} · ${o.captures}/${o.total} captures${o.storeName ? ` · « ${esc(o.storeName)} »` : ''}</option>`;
  const add = l.adding
    ? `<span class="lang-add"><select data-lang-new>${options.map(option).join('')}<option value="">Autre code…</option></select>
        <input data-lang-custom placeholder="code, ex. ja" size="7" />
        <button type="button" class="small" data-lang-add>${icon('plus', 14)} Ajouter</button><button type="button" class="ghost small" data-lang-adding="off">Annuler</button></span>`
    : `<button type="button" class="lchip add" data-lang-adding="on">${icon('plus', 13)} Ajouter une langue</button>`;
  const head = `<div class="sec-head"><h2>Langues</h2>${langs.length > 1 ? '<p>Celle choisie règle les réseaux et le rythme du dessus.</p>' : `<p>Les posts s’écrivent une fois en ${esc(languageLabel(p.language))} ; Iris les adapte pour les autres langues.</p>`}</div>`;
  const top = `<section class="rsec">${head}<div class="row lchips">${chips}${add}</div>`;
  if (l.formFor !== keyOf(p.id, lang) || !l.form) {
    void ensure(p.id, lang);
    return `${top}<p class="muted">Chargement…</p></section>`;
  }
  const f = l.form;
  const removing = l.confirmRemove === keyOf(p.id, lang);
  return `${top}
  <details class="card lang-detail" ${l.detail || l.preparing.has(`${p.id}@${f.lang}`) ? 'open' : ''} data-lang-detail><summary>${icon('right', 14)}<span>Nom, liens, textes des vidéos et captures${langs.length > 1 ? ` en ${esc(languageLabel(f.lang))}` : ''}</span><span class="${f.active ? 'who-chip done' : 'who-chip you'}">${f.active ? 'Active' : 'En pause'}</span></summary>
  <form class="form" data-lang-form>
    <section class="fieldset lang-head">
      <div class="row"><h3>${esc(languageLabel(f.lang))}${f.main ? ' · langue principale' : ''}</h3>
        <button type="button" class="${f.active ? 'ghost' : 'primary'} small" data-lang-active="${f.active ? 'off' : 'on'}">${f.active ? 'Mettre en pause' : 'Activer'}</button></div>
      ${f.main && !f.active ? '<p class="hint">La langue principale en pause : tout le projet est en pause.</p>' : ''}
      <label>Nom affiché (titres, écran de fin)<input data-lang="name" value="${esc(f.name)}" required /></label>
    </section>
    <section class="fieldset"><h3>Liens</h3>
      <p class="hint">Dans les légendes et l’écran de fin : la fiche store de ce pays, le site dans cette langue…</p>
      <div class="sites-list">${f.sites.map((s, i) => siteRow(s, i, f.sitePasswordsSet.includes(s.id))).join('') || '<p class="hint">Aucun lien.</p>'}</div>
      <button type="button" class="small" data-site-add style="justify-self:start">${icon('plus', 14)} Ajouter un lien</button>
    </section>
    <section class="fieldset lang-texts"><h3>Textes des vidéos et règles de cette langue</h3>
      ${f.main ? '' : `<p><button type="button" class="small" data-lang-prepare ${l.preparing.has(`${p.id}@${f.lang}`) ? 'disabled' : ''}>${icon('sparkles', 14)} ${l.preparing.has(`${p.id}@${f.lang}`) ? 'Iris écrit les textes…' : 'Faire écrire les textes par Iris'}</button> <span class="muted">nom du jeu dans cette langue, phrases d’appel, écran de fin, hashtags, règles (remplace ce qui est écrit ci-dessous)</span></p>`}
      <div class="grid2">
        <label>Phrase Instagram<input data-lang="ctaInstagram" value="${esc(f.ctaInstagram)}" /></label>
        <label>Phrase avant les liens<input data-lang="ctaLinks" value="${esc(f.ctaLinks)}" /></label>
        <label>Titre de l’écran de fin<input data-lang="endTitle" value="${esc(f.endTitle)}" /></label>
        <label>Lignes de l’écran de fin (une par ligne)<textarea data-lang-lines="endLines" rows="2">${esc(f.endLines.join('\n'))}</textarea></label>
      </div>
      <label>Hashtags (${f.fixedTags > 1 ? `les ${f.fixedTags} premiers sont toujours mis` : 'le premier est toujours mis'})<input data-lang-words="hashtags" value="${esc(f.hashtags.join(' '))}" /></label>
      <label>Règles propres à cette langue (une par ligne) : mots du jeu, ce qu’on ne dit jamais…<textarea data-lang-lines="rules" rows="5">${esc(f.rules.join('\n'))}</textarea></label>
    </section>
    ${translationsBlock(p, f)}
    <section class="fieldset"><h3>Captures</h3>
      <p>${f.captures} capture${f.captures > 1 ? 's' : ''} trouvée${f.captures > 1 ? 's' : ''}${f.missing.length ? ` · <span class="warn-text">${f.missing.length} manquante${f.missing.length > 1 ? 's' : ''}</span>` : ' · rien ne manque'}.</p>
      ${f.missing.length ? `<ul>${f.missing.map((m) => `<li><code>${esc(m)}</code></li>`).join('')}</ul><p class="hint">Un fichier peut contenir <code>{lang}</code> (captures/…-{lang}.png) : chaque langue prend le sien.</p>` : ''}
    </section>
    <div class="form-actions">${f.main ? '' : `<button type="button" class="danger small" data-lang-remove>${icon('trash', 14)} ${removing ? `Confirmer : retirer ${esc(languageLabel(f.lang))}` : 'Retirer la langue'}</button>`}
      <button class="primary" type="submit">Enregistrer ${esc(languageLabel(f.lang))}</button></div>
  </form></details></section>`;
}

/** Enregistre les horaires d'une langue tout de suite (relue avant, pour ne rien écraser). */
async function saveSlots(p: Project, lang: string, slots: Slot[] | null) {
  try {
    const f = await api.languageForm(p.id, lang);
    f.slots = slots;
    await api.languageSave(p.id, f);
    if (l.form && l.formFor === keyOf(p.id, lang)) l.form.slots = slots;
    notify(slots ? `Rythme enregistré : ${slotText(slots) || 'aucun horaire'}` : `${languageLabel(lang)} reprend les horaires de la langue principale`);
    await refreshApp();
  } catch (e) {
    notify(String(e), 'error');
  }
}

/** Clic dans le Rythme : un jour, un horaire en plus ou en moins, ou les horaires de la langue principale. */
async function onRhythm(t: HTMLElement, p: Project) {
  const f = l.form;
  if (!f || l.formFor !== keyOf(p.id, tabOf(p))) return false;
  const copy = () => (f.slots ?? []).map((x) => ({ days: [...x.days], time: x.time }));
  const day = t.closest<HTMLElement>('[data-rs-day]')?.dataset.rsDay;
  if (day) {
    const [i, d] = day.split('|').map(Number);
    const slots = copy();
    const days = new Set(slots[i].days);
    if (days.has(d)) days.delete(d);
    else days.add(d);
    if (!days.size) {
      notify('Garde au moins un jour, ou retire l’horaire', 'error');
      return true;
    }
    slots[i].days = [...days].sort((a, b) => a - b);
    await saveSlots(p, f.lang, slots);
    return true;
  }
  if (t.closest('[data-rs-add]')) {
    await saveSlots(p, f.lang, [...copy(), { days: [1, 2, 3, 4, 5, 6, 7], time: '18:30' }]);
    return true;
  }
  const remove = t.closest<HTMLElement>('[data-rs-remove]')?.dataset.rsRemove;
  if (remove != null) {
    await saveSlots(p, f.lang, copy().filter((_, i) => i !== Number(remove)));
    return true;
  }
  if (t.closest('[data-rs-own]')) {
    const own = f.inheritedSlots.map((x) => ({ days: [...x.days], time: x.time }));
    await saveSlots(p, f.lang, own.length ? own : [{ days: [1, 2, 3, 4, 5, 6, 7], time: '18:30' }]);
    return true;
  }
  if (t.closest('[data-rs-inherit]')) {
    await saveSlots(p, f.lang, null);
    return true;
  }
  return false;
}

/** Relit la page dans `l.form`. */
function collect(root: HTMLElement) {
  const f = l.form;
  if (!f) return;
  const rec = f as unknown as Record<string, unknown>;
  root.querySelectorAll<HTMLInputElement>('[data-lang]').forEach((el) => (rec[el.dataset.lang!] = el.value.trim()));
  root.querySelectorAll<HTMLTextAreaElement>('[data-lang-lines]').forEach((el) => (rec[el.dataset.langLines!] = el.value.split('\n').map((x) => x.trim()).filter(Boolean)));
  root.querySelectorAll<HTMLInputElement>('[data-lang-words]').forEach((el) => (rec[el.dataset.langWords!] = el.value.split(/\s+/).filter(Boolean)));
  f.profile = f.profile || null;
  f.sites = [...root.querySelectorAll<HTMLElement>('.site-row')].map((row, i) => {
    const v = (field: string) => row.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.value.trim() ?? '';
    return { id: f.sites[i]?.id ?? '', kind: v('kind'), label: v('label'), url: v('url'), user: v('user') || null };
  });
}

const formRoot = () => document.querySelector<HTMLFormElement>('form[data-lang-form]');
const project = () => (app.route.view === 'project' ? app.projects.find((x) => x.id === (app.route as { id: string }).id) : undefined);

async function reload(p: Project, lang: string) {
  l.tab.set(p.id, lang);
  l.formFor = '';
  l.form = null;
  await refreshApp();
}

export function initLanguages(toast: typeof notify, refresh: () => Promise<void>) {
  notify = toast;
  refreshApp = refresh;
  document.addEventListener('click', async (ev) => {
    const t = ev.target as HTMLElement;
    const p = project();
    if (!p) return;
    const tab = t.closest<HTMLElement>('[data-lang-tab]');
    if (tab) {
      l.tab.set(p.id, tab.dataset.langTab!);
      l.confirmRemove = '';
      rerender();
      return;
    }
    const adding = t.closest<HTMLElement>('[data-lang-adding]');
    if (adding) {
      l.adding = adding.dataset.langAdding === 'on';
      rerender();
      return;
    }
    if (await onRhythm(t, p)) return;
    if (t.closest('[data-lang-add]')) {
      const custom = document.querySelector<HTMLInputElement>('[data-lang-custom]')?.value.trim() ?? '';
      const lang = custom || document.querySelector<HTMLSelectElement>('[data-lang-new]')?.value || '';
      if (!lang) {
        notify('Choisis une langue, ou écris son code (de, pt-BR, ja…)', 'error');
        return;
      }
      try {
        await api.languageAdd(p.id, lang);
        l.preparing.add(`${p.id}@${lang}`);
        l.options.delete(p.id);
        l.adding = false;
        notify(`${languageLabel(lang)} ajouté, en pause, sur le compte ${p.id}-${lang}. Iris écrit ses textes (une minute environ) ; relie ses réseaux (Réglages du projet) puis active-la.`);
        await reload(p, lang);
      } catch (e) {
        notify(String(e), 'error');
      }
      return;
    }
    const root = formRoot();
    if (!root || !l.form) return;
    const f = l.form;
    if (t.closest('[data-lang-prepare]')) {
      try {
        await api.languagePrepare(p.id, f.lang);
        l.preparing.add(`${p.id}@${f.lang}`);
        notify(`Iris écrit les textes en ${languageLabel(f.lang)} (une minute environ)`);
        rerender();
      } catch (e) {
        notify(String(e), 'error');
      }
      return;
    }
    if (t.closest('[data-lang-active]')) {
      const on = t.closest<HTMLElement>('[data-lang-active]')!.dataset.langActive === 'on';
      try {
        await api.languageActive(p.id, f.lang, on);
        notify(on ? `${languageLabel(f.lang)} : active, les vidéos partiront aux prochains créneaux` : `${languageLabel(f.lang)} : en pause, plus rien ne part`);
        await reload(p, f.lang);
      } catch (e) {
        notify(String(e), 'error');
      }
    } else if (t.closest('[data-lang-remove]')) {
      const k = keyOf(p.id, f.lang);
      if (l.confirmRemove !== k) {
        collect(root);
        l.confirmRemove = k;
        rerender();
        return;
      }
      try {
        await api.languageRemove(p.id, f.lang);
        notify(`${languageLabel(f.lang)} retiré du projet`);
        l.confirmRemove = '';
        await reload(p, p.language);
      } catch (e) {
        notify(String(e), 'error');
      }
    } else if (t.closest('[data-site-add]')) {
      collect(root);
      f.sites.push({ id: '', label: '', url: '', kind: 'site' });
      rerender();
    } else if (t.closest('[data-site-remove]')) {
      collect(root);
      f.sites.splice(Number(t.closest<HTMLElement>('[data-site-remove]')!.dataset.siteRemove), 1);
      rerender();
    }
  });
  document.addEventListener('toggle', (ev) => {
    const d = ev.target as HTMLElement;
    if (d.matches?.('[data-lang-detail]')) l.detail = (d as HTMLDetailsElement).open;
  }, true);
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    const time = t.closest<HTMLInputElement>('[data-rs-time]');
    const p = project();
    if (time && p && l.form && time.value) {
      const slots = (l.form.slots ?? []).map((x) => ({ days: [...x.days], time: x.time }));
      const i = Number(time.dataset.rsTime);
      if (slots[i] && slots[i].time !== time.value) {
        slots[i].time = time.value;
        void saveSlots(p, l.form.lang, slots);
      }
      return;
    }
    const root = formRoot();
    if (!root || !l.form || !root.contains(t)) return;
    if (t.matches('.site-row [data-field="kind"]')) {
      collect(root);
      rerender();
    }
  });
  document.addEventListener('submit', async (ev) => {
    const root = ev.target as HTMLFormElement;
    if (!root.matches('form[data-lang-form]') || !l.form) return;
    ev.preventDefault();
    const p = project();
    if (!p) return;
    collect(root);
    const f = l.form;
    const passwords = [...root.querySelectorAll<HTMLElement>('.site-row')].map((row) => row.querySelector<HTMLInputElement>('[data-field="password"]')?.value.trim() ?? '');
    try {
      await api.languageSave(p.id, f);
      const saved = await api.languageForm(p.id, f.lang);
      for (const [i, pw] of passwords.entries()) if (pw && saved.sites[i]) await api.projectSecret(p.id, saved.sites[i].id, pw);
      notify(`${languageLabel(f.lang)} enregistré`);
      await reload(p, f.lang);
    } catch (e) {
      notify(String(e), 'error');
    }
  });
}
