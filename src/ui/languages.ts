import { ALL_NETWORKS, MANUAL_NETWORKS } from './kinds';
import { api, NETWORKS, SITE_KINDS, type LanguageForm, type LanguageOption, type Project, type Site, type Slot } from './api';
import { connectionOf, isDirect } from './direct';
import { esc, languageLabel } from './format';
import { icon } from './icons';
import { app, rerender } from './state';

const DAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const SHORT = ['', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
const AUTO = NETWORKS.filter((n) => !n.manual);
/** Réseaux affichés pour une langue : les quatre habituels, plus ceux que le projet a choisis (LinkedIn…). */
const autoFor = (f: LanguageForm) => [...AUTO, ...ALL_NETWORKS.filter((n) => !MANUAL_NETWORKS.has(n.id) && !AUTO.some((a) => a.id === n.id) && f.platforms.includes(n.id))];
const NET_HINT: Record<string, string> = {
  tiktok: '@compte ou https://www.tiktok.com/@…',
  instagram: '@compte ou https://www.instagram.com/…',
  youtube: '@chaîne ou https://www.youtube.com/@…',
  x: '@compte ou https://x.com/…',
  linkedin: 'https://www.linkedin.com/in/…',
};

const l = {
  tab: new Map<string, string>(),
  form: null as LanguageForm | null,
  formFor: '',
  confirmRemove: '',
  /** Langues qu'on peut ajouter, par projet (détectées dans les captures du jeu). */
  options: new Map<string, LanguageOption[]>(),
  /** Langues dont Claude écrit les textes : « jeu@lang ». */
  preparing: new Set<string>(),
};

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

const slotRow = (s: Slot, i: number) => `
  <div class="rhythm slot-row" data-slot="${i}">
    ${DAYS.map((d, j) => `<label class="day-check"><input type="checkbox" data-slot-day value="${j + 1}" ${s.days.includes(j + 1) ? 'checked' : ''} /><span>${d}</span></label>`).join('')}
    <span>à</span><input type="time" data-slot-time value="${esc(s.time)}" />
    <button type="button" class="ghost icon-btn" data-slot-remove="${i}" aria-label="Retirer">${icon('x', 14)}</button>
  </div>`;

function slotsBlock(f: LanguageForm) {
  if (f.main && f.strategySlots.length)
    return `<p>Fixés par la stratégie de contenu : <strong>${esc(slotText(f.strategySlots))}</strong>. <button type="button" class="ghost small" data-page="content">Voir la stratégie</button></p>`;
  const own = f.slots;
  const toggle = f.main
    ? ''
    : `<label class="check"><input type="checkbox" data-lang-own-slots ${own ? 'checked' : ''} /> Horaires propres à cette langue</label>
       ${own ? '' : `<p class="muted">Comme la langue principale : ${esc(slotText(f.inheritedSlots) || 'aucun horaire')}</p>`}`;
  return `${toggle}${own ? `<div class="slot-list">${own.map(slotRow).join('')}</div><button type="button" class="small" data-slot-add>${icon('plus', 14)} Ajouter un horaire</button>` : ''}`;
}

const opt = (value: string, label: string, current: string) => `<option value="${esc(value)}" ${current === value ? 'selected' : ''}>${esc(label)}</option>`;

const siteRow = (s: Site, i: number, passwordSet: boolean) => `
  <div class="site-row" data-site="${i}">
    <select data-field="kind">${SITE_KINDS.map((k) => opt(k.id, k.label, s.kind)).join('')}</select>
    <input data-field="label" placeholder="Libellé" value="${esc(s.label)}" />
    <input data-field="url" placeholder="https://…" value="${esc(s.url)}" />
    <button type="button" class="ghost icon-btn" data-site-remove="${i}" aria-label="Retirer">${icon('x', 15)}</button>
    ${s.kind === 'blog' ? `<div class="site-wp"><input data-field="user" placeholder="Identifiant WordPress" value="${esc(s.user ?? '')}" /><input data-field="password" type="password" autocomplete="off" placeholder="${passwordSet ? 'Mot de passe d’application enregistré ✓' : 'Mot de passe d’application'}" /></div>` : ''}
  </div>`;

function networksBlock(p: Project, f: LanguageForm) {
  const account = (f.ownAccount ? f.profile : f.studioProfile) || p.id;
  const rows = autoFor(f).map((n) => {
    const on = f.platforms.includes(n.id);
    const value = f.socials.find((s) => s.platform === n.id)?.profile ?? '';
    const c = isDirect(n.id) ? connectionOf(app.health, n.id, account) : null;
    const status = !isDirect(n.id)
      ? '<span class="muted">pas encore relié : l’app prépare le post, tu le publies</span>'
      : c
        ? `<span class="chip ok">${icon('check', 12)} ${esc(c.name)}</span>`
        : '<span class="muted">pas relié</span><button type="button" class="link-btn" data-settings-section="networks">Relier dans Réglages</button>';
    return `<div class="net-row ${on ? '' : 'off'}">
      <input type="checkbox" data-lang-platform value="${n.id}" ${on ? 'checked' : ''} title="Publier sur ${esc(n.label)}" />
      <div class="net-name"><strong>${esc(n.label)}</strong></div>
      <input type="text" data-lang-social="${n.id}" value="${esc(value)}" placeholder="${esc(NET_HINT[n.id] ?? '')}" />
      <div class="net-status">${status}</div>
    </div>`;
  }).join('');
  return `<section class="card fieldset"><h3>Compte et réseaux</h3>
    <div class="choice">
      <label class="check"><input type="radio" name="lang-account" value="studio" ${f.ownAccount ? '' : 'checked'} /> Compte du studio${f.studioProfile ? ` (${esc(f.studioProfile)})` : ''}</label>
      <label class="check"><input type="radio" name="lang-account" value="own" ${f.ownAccount ? 'checked' : ''} /> Compte propre :</label>
      <input data-lang="profile" value="${esc(f.profile ?? '')}" placeholder="identifiant du compte (ex. royal-whodunit)" style="max-width:280px" />
    </div>
    <p class="hint">Ce projet publie avec le compte <code>${esc(account)}</code>. Chaque compte se relie une seule fois, dans <button type="button" class="link-btn" data-settings-section="networks">Réglages › Réseaux et comptes</button> : enregistre d’abord si tu viens d’en changer.</p>
    <div class="net-table">${rows}</div>
  </section>`;
}

function translationsBlock(p: Project, f: LanguageForm) {
  if (f.main) return '';
  const c = p.languages.find((x) => x.lang === f.lang)?.coverage;
  if (!c) return '';
  const todo = c.missing.length + c.stale.length + c.invalid.length;
  const busy = app.translating.has(`${p.id}@${f.lang}`);
  return `<section class="card fieldset"><h3>Traductions</h3>
    <p>${c.ready} post${c.ready > 1 ? 's' : ''} prêt${c.ready > 1 ? 's' : ''} en ${esc(languageLabel(f.lang))}${c.missing.length ? ` · <strong>${c.missing.length} manquant${c.missing.length > 1 ? 's' : ''}</strong>` : ''}${c.stale.length ? ` · ${c.stale.length} à refaire` : ''}${c.invalid.length ? ` · ${c.invalid.length} refusé${c.invalid.length > 1 ? 's' : ''}` : ''}${c.waiting.length ? ` · ${c.waiting.length} en attente de leur énigme ou solution` : ''}.</p>
    <p class="hint">Les posts s’écrivent en ${esc(languageLabel(p.language))} ; Claude les adapte pour cette langue chaque jour tant qu’elle est active. Le détail est sur la vue d’ensemble du projet.</p>
    <button type="button" class="small" data-translate="${esc(p.id)}|${esc(f.lang)}" ${busy || !todo ? 'disabled' : ''}>${icon('sparkles', 14)} ${busy ? 'Traduction…' : 'Traduire maintenant'}</button>
  </section>`;
}

function tabs(p: Project, current: string) {
  void loadOptions(p.id);
  const options = l.options.get(p.id) ?? [];
  const option = (o: LanguageOption) =>
    `<option value="${esc(o.code)}">${esc(languageLabel(o.code))} · ${o.captures}/${o.total} captures${o.storeName ? ` · « ${esc(o.storeName)} »` : ''}</option>`;
  return `<div class="lang-tabs">
    ${p.languages.map((x) => `<button type="button" class="lang-tab ${x.lang === current ? 'active' : ''}" data-lang-tab="${esc(x.lang)}">
      <span class="lang-badge">${esc(x.lang.toUpperCase())}</span> ${esc(languageLabel(x.lang))}${x.main ? ' · principale' : ''}${x.active ? '' : ' · <span class="muted">en pause</span>'}${l.preparing.has(`${p.id}@${x.lang}`) ? ' · <span class="muted">Claude écrit ses textes…</span>' : ''}</button>`).join('')}
    <span class="lang-add">
      <select data-lang-new>${options.map(option).join('')}<option value="">Autre code…</option></select>
      <input data-lang-custom placeholder="code, ex. ja" size="7" />
      <button type="button" class="small" data-lang-add>${icon('plus', 14)} Ajouter une langue</button>
    </span>
  </div>`;
}

/** Section « Langues » de Réglages du projet : une langue à la fois (onglets). */
export function languagesSection(p: Project) {
  const lang = tabOf(p);
  const title = `<h2 class="settings-title">Langues, comptes et liens</h2>
    <p class="hint">Chaque langue publie de son côté, avec son nom, son compte, ses réseaux, ses horaires et ses liens. Les posts s’écrivent une fois en ${esc(languageLabel(p.language))} ; Claude les adapte pour les autres langues.</p>`;
  if (l.formFor !== keyOf(p.id, lang) || !l.form) {
    void ensure(p.id, lang);
    return `${title}${tabs(p, lang)}<p class="muted">Chargement…</p>`;
  }
  const f = l.form;
  const removing = l.confirmRemove === keyOf(p.id, lang);
  return `${title}${tabs(p, lang)}
  <form class="form" data-lang-form>
    <section class="card fieldset lang-head">
      <div class="row"><h3>${esc(languageLabel(f.lang))}${f.main ? ' · langue principale' : ''}</h3>
        <span class="${f.active ? 'chip ok' : 'chip'}">${f.active ? 'Active' : 'En pause'}</span>
        <button type="button" class="${f.active ? 'ghost' : 'primary'} small" data-lang-active="${f.active ? 'off' : 'on'}">${f.active ? 'Mettre en pause' : 'Activer'}</button></div>
      ${f.main && !f.active ? '<p class="hint">La langue principale en pause : tout le projet est en pause.</p>' : ''}
      <label>Nom affiché (titres, écran de fin)<input data-lang="name" value="${esc(f.name)}" required /></label>
    </section>
    ${networksBlock(p, f)}
    <section class="card fieldset"><h3>Horaires des vidéos</h3>${slotsBlock(f)}</section>
    <section class="card fieldset"><h3>Liens</h3>
      <p class="hint">Dans les légendes et l’écran de fin : la fiche store de ce pays, le site dans cette langue…</p>
      <div class="sites-list">${f.sites.map((s, i) => siteRow(s, i, f.sitePasswordsSet.includes(s.id))).join('') || '<p class="hint">Aucun lien.</p>'}</div>
      <button type="button" class="small" data-site-add style="justify-self:start">${icon('plus', 14)} Ajouter un lien</button>
    </section>
    <details class="card fieldset lang-texts" ${l.preparing.has(`${p.id}@${f.lang}`) ? 'open' : ''}><summary><h3>Textes des vidéos et règles de cette langue</h3><span class="muted">écrits par Claude à l’ajout de la langue</span></summary>
      ${f.main ? '' : `<p><button type="button" class="small" data-lang-prepare ${l.preparing.has(`${p.id}@${f.lang}`) ? 'disabled' : ''}>${icon('sparkles', 14)} ${l.preparing.has(`${p.id}@${f.lang}`) ? 'Claude écrit les textes…' : 'Faire écrire les textes par Claude'}</button> <span class="muted">nom du jeu dans cette langue, phrases d’appel, écran de fin, hashtags, règles (remplace ce qui est écrit ci-dessous)</span></p>`}
      <div class="grid2">
        <label>Phrase Instagram<input data-lang="ctaInstagram" value="${esc(f.ctaInstagram)}" /></label>
        <label>Phrase avant les liens<input data-lang="ctaLinks" value="${esc(f.ctaLinks)}" /></label>
        <label>Titre de l’écran de fin<input data-lang="endTitle" value="${esc(f.endTitle)}" /></label>
        <label>Lignes de l’écran de fin (une par ligne)<textarea data-lang-lines="endLines" rows="2">${esc(f.endLines.join('\n'))}</textarea></label>
      </div>
      <label>Hashtags (les 3 premiers sont toujours mis)<input data-lang-words="hashtags" value="${esc(f.hashtags.join(' '))}" /></label>
      <label>Règles propres à cette langue (une par ligne) : mots du jeu, ce qu’on ne dit jamais…<textarea data-lang-lines="rules" rows="5">${esc(f.rules.join('\n'))}</textarea></label>
    </details>
    ${translationsBlock(p, f)}
    <section class="card fieldset"><h3>Captures</h3>
      <p>${f.captures} capture${f.captures > 1 ? 's' : ''} trouvée${f.captures > 1 ? 's' : ''}${f.missing.length ? ` · <span class="warn-text">${f.missing.length} manquante${f.missing.length > 1 ? 's' : ''}</span>` : ' · rien ne manque'}.</p>
      ${f.missing.length ? `<ul>${f.missing.map((m) => `<li><code>${esc(m)}</code></li>`).join('')}</ul><p class="hint">Un fichier peut contenir <code>{lang}</code> (captures/…-{lang}.png) : chaque langue prend le sien.</p>` : ''}
    </section>
    ${f.main ? '' : `<section class="card fieldset"><h3>Retirer cette langue</h3>
      <p class="hint">Plus rien ne part dans cette langue. Ses traductions restent dans posts.json, au cas où tu la remettrais.</p>
      <button type="button" class="danger" data-lang-remove style="justify-self:start">${icon('trash', 14)} ${removing ? `Confirmer : retirer ${esc(languageLabel(f.lang))}` : 'Retirer la langue'}</button></section>`}
    <div class="form-actions"><button class="primary" type="submit">Enregistrer ${esc(languageLabel(f.lang))}</button></div>
  </form>`;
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
  f.ownAccount = root.querySelector<HTMLInputElement>('input[name="lang-account"]:checked')?.value === 'own';
  f.platforms = [...root.querySelectorAll<HTMLInputElement>('[data-lang-platform]:checked')].map((el) => el.value);
  f.socials = [...root.querySelectorAll<HTMLInputElement>('[data-lang-social]')].map((el) => ({ platform: el.dataset.langSocial!, profile: el.value.trim() })).filter((s) => s.profile);
  const slotRows = [...root.querySelectorAll<HTMLElement>('.slot-row')];
  if (f.slots && slotRows.length) {
    f.slots = slotRows.map((row) => ({
      days: [...row.querySelectorAll<HTMLInputElement>('[data-slot-day]:checked')].map((el) => Number(el.value)),
      time: row.querySelector<HTMLInputElement>('[data-slot-time]')?.value || '18:30',
    }));
  }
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
        notify(`${languageLabel(lang)} ajouté, en pause, sur le compte ${p.id}-${lang}. Claude écrit ses textes (une minute environ) ; connecte ses réseaux puis active-la.`);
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
        notify(`Claude écrit les textes en ${languageLabel(f.lang)} (une minute environ)`);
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
    } else if (t.closest('[data-slot-add]')) {
      collect(root);
      f.slots = [...(f.slots ?? []), { days: [1, 2, 3, 4, 5, 6, 7], time: '18:30' }];
      rerender();
    } else if (t.closest('[data-slot-remove]')) {
      collect(root);
      f.slots?.splice(Number(t.closest<HTMLElement>('[data-slot-remove]')!.dataset.slotRemove), 1);
      rerender();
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
  document.addEventListener('change', (ev) => {
    const t = ev.target as HTMLElement;
    const root = formRoot();
    if (!root || !l.form || !root.contains(t)) return;
    if (t.matches('[data-lang-own-slots]')) {
      collect(root);
      l.form.slots = (t as HTMLInputElement).checked ? l.form.inheritedSlots.map((s) => ({ days: [...s.days], time: s.time })) : null;
      if (l.form.slots && !l.form.slots.length) l.form.slots = [{ days: [1, 2, 3, 4, 5, 6, 7], time: '18:30' }];
      rerender();
    } else if (t.matches('.site-row [data-field="kind"]') || t.matches('[data-lang-platform]')) {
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
