import { convertFileSrc } from '@tauri-apps/api/core';
import type { Project } from './api';
import { esc } from './format';
import { icon } from './icons';
import { identityTabs } from './shell';
import { app, rerender, toast } from './state';
import { sameVoice, voiceApi, type LangVoice, type VoiceCatalog, type VoiceChoice, type VoiceDef, type VoiceDesigner, type VoiceTake } from './voiceApi';

/**
 * Page « Voix off » d'un projet : la voix de chaque langue, choisie parmi celles de VoiceStudio (l'app de
 * voix IA du Mac), avec son essai, sa licence, et la création d'une voix d'après une description : libre
 * avec VoxCPM2 (essais à écouter, puis l'essai gardé est copié dans VoiceStudio), ou avec les mots d'OmniVoice.
 */

type Take = VoiceTake & { description: string; lang: string };
const freshFree = () => ({ description: '', name: '', take: null as Take | null, tries: 0 });

const VO = {
  project: null as string | null,
  settings: null as LangVoice[] | null,
  catalogs: new Map<string, VoiceCatalog>(),
  lang: null as string | null,
  starting: false,
  /** Ce qui travaille : `sample:<voix>`, `set`, `design`, `try`, `keep`. */
  busy: null as string | null,
  audio: null as HTMLAudioElement | null,
  designOpen: false,
  design: { gender: 'male', age: 'middle-aged', pitch: 'low pitch', whisper: false, name: '' },
  /** Création d'une voix décrite librement (VoxCPM2). */
  free: freshFree(),
};

const voiceKey = (v: VoiceDef) => (v.profile ? `p:${v.profile}` : `${v.engine ?? ''}:${v.preset ?? ''}`);

async function load(project: string, start = false) {
  try {
    const settings = await voiceApi.settings(project);
    if (VO.project !== project) return;
    VO.settings = settings;
    VO.lang = settings.find((l) => l.lang === VO.lang)?.lang ?? settings[0]?.lang ?? null;
    if (VO.lang) VO.catalogs.set(VO.lang, await voiceApi.catalog(VO.lang, start));
  } catch (e) {
    toast(String(e), 'error');
  }
  rerender();
}

const GENDERS: [string, string][] = [['male', 'Homme'], ['female', 'Femme']];
const AGES: [string, string][] = [['child', 'Enfant'], ['teenager', 'Ado'], ['young adult', 'Jeune adulte'], ['middle-aged', 'Adulte'], ['elderly', 'Âgée']];
const PITCHES: [string, string][] = [['very low pitch', 'Très grave'], ['low pitch', 'Grave'], ['moderate pitch', 'Moyenne'], ['high pitch', 'Aiguë'], ['very high pitch', 'Très aiguë']];

const select = (name: string, list: [string, string][], value: string) =>
  `<select data-vo-design="${name}">${list.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;

const licenceBadge = (c: Pick<VoiceChoice, 'licence' | 'commercial'>) =>
  c.commercial === true
    ? `<span class="vo-lic ok" title="${esc(c.licence ?? '')}">${icon('check', 12)} Usage commercial permis</span>`
    : c.commercial === false
      ? `<span class="vo-lic no" title="${esc(c.licence ?? '')}">${icon('alert', 12)} Non commercial : pas pour promouvoir un produit</span>`
      : `<span class="vo-lic" title="${esc(c.licence ?? 'Licence inconnue')}">Licence à vérifier</span>`;

const kindLabel = (c: VoiceChoice) => `${c.demo ? 'Démo de VoiceStudio' : c.kind === 'profile' ? 'Voix enregistrée' : 'Voix prête'} · dite par ${c.engine}`;

function voiceRow(c: VoiceChoice, chosen: VoiceDef | null) {
  const key = voiceKey(c.voice);
  const isChosen = sameVoice(c.voice, chosen);
  const sampling = VO.busy === `sample:${key}`;
  return `<div class="vo-row ${isChosen ? 'chosen' : ''}">
    <div class="vo-main">
      <strong>${esc(c.voice.name)}</strong>
      <span class="muted small-text">${esc(kindLabel(c))}${c.language ? ` · ${esc(c.language)}` : ''}${c.installed === false ? ' · modèle téléchargé au premier essai' : ''}</span>
      ${c.description ? `<span class="small-text vo-desc">${esc(c.description)}</span>` : ''}
      ${licenceBadge(c)}
    </div>
    <div class="vo-actions">
      <button class="ghost small" data-vo-sample="${esc(key)}" ${VO.busy ? 'disabled' : ''}>${icon('volume', 13)} ${sampling ? 'VoiceStudio parle…' : 'Écouter'}</button>
      ${isChosen ? `<span class="vo-chosen">${icon('check', 13)} Choisie</span>` : `<button class="small" data-vo-choose="${esc(key)}" ${VO.busy ? 'disabled' : ''}>Choisir</button>`}
    </div>
  </div>`;
}

function designBox(cat: VoiceCatalog) {
  const designer = cat.designer;
  if (!designer) return '';
  return designer.freeform ? freeBox(designer) : wordsBox(designer);
}

function freeBox(d: VoiceDesigner) {
  const f = VO.free;
  const lang = VO.settings?.find((l) => l.lang === VO.lang)?.label;
  const take = f.take
    ? `<div class="vo-take">
        <span class="small-text">${icon('volume', 13)} Essai ${f.tries} · ${esc(f.take.description)}</span>
        <div class="vo-design-row">
          <button class="ghost small" data-vo-replay ${VO.busy ? 'disabled' : ''}>${icon('volume', 13)} Réécouter</button>
          <label class="grow">Nom<input data-vo-free="name" value="${esc(f.name)}" placeholder="La conteuse" /></label>
          <button class="small" data-vo-keep ${VO.busy ? 'disabled' : ''}>${VO.busy === 'keep' ? 'VoiceStudio enregistre la voix…' : 'Garder cette voix'}</button>
        </div>
        <p class="muted small-text">La voix gardée est copiée de cet essai : elle restera la même dans toutes les vidéos. « Autre essai » tire une autre voix sur la même description.</p>
      </div>`
    : '';
  return `<details class="card vo-design" ${VO.designOpen || VO.busy === 'try' || VO.busy === 'keep' ? 'open' : ''}>
    <summary>${icon('sparkles', 14)} Créer une voix d’après une description · ${esc(d.label)}</summary>
    <div class="vo-design-body">
    ${licenceBadge(d)}
    <p class="muted small-text">Décris la voix en anglais : ${esc(d.label)} suit mieux une description anglaise. Elle parlera quand même ${lang ? `en ${esc(lang.toLowerCase())}` : 'la langue de l’onglet'}.</p>
    <label class="vo-free">Description<textarea data-vo-free="description" rows="2" maxlength="300" placeholder="A middle-aged woman, low and warm voice, calm storyteller">${esc(f.description)}</textarea></label>
    <div class="vo-design-row">
      <button class="small" data-vo-try ${VO.busy ? 'disabled' : ''}>${VO.busy === 'try' ? `${esc(d.label)} parle… (20 à 40 s)` : f.take ? 'Autre essai' : 'Essayer'}</button>
    </div>
    ${take}
    </div>
  </details>`;
}

function wordsBox(engine: VoiceDesigner) {
  const d = VO.design;
  const warn = engine.commercial === false
    ? `<p class="vo-warn">${icon('alert', 13)} Le moteur qui crée les voix (${esc(engine.label)}) a une licence non commerciale (${esc(engine.licence ?? '')}) : une voix créée ici ne convient pas à des vidéos qui font la promotion d’un produit.</p>`
    : '';
  return `<details class="card vo-design" ${VO.designOpen || VO.busy === 'design' ? 'open' : ''}>
    <summary>${icon('sparkles', 14)} Créer une voix d’après une description · ${esc(engine.label)}</summary>
    <div class="vo-design-body">
    <p class="muted small-text">VoiceStudio fabrique une voix nouvelle, qui n’imite personne, à partir de ces traits.</p>
    <div class="vo-design-row">
      <label>Genre${select('gender', GENDERS, d.gender)}</label>
      <label>Âge${select('age', AGES, d.age)}</label>
      <label>Hauteur${select('pitch', PITCHES, d.pitch)}</label>
      <label class="toggle"><input type="checkbox" data-vo-design="whisper" ${d.whisper ? 'checked' : ''} /> Chuchotée</label>
    </div>
    <div class="vo-design-row">
      <label class="grow">Nom<input data-vo-design="name" value="${esc(d.name)}" placeholder="Le conteur" /></label>
      <button class="small" data-vo-create ${VO.busy ? 'disabled' : ''}>${VO.busy === 'design' ? 'VoiceStudio crée la voix…' : 'Créer et choisir'}</button>
    </div>
    ${warn}
    </div>
  </details>`;
}

function statusCard(cat: VoiceCatalog | undefined) {
  if (!cat) return '<p class="muted">Recherche de VoiceStudio…</p>';
  const s = cat.status;
  if (s.running) return `<p class="vo-status on">${icon('ok', 14)} VoiceStudio ${esc(s.version ?? '')} est ouvert · moteur ${esc(s.engine ?? '?')} · ${esc(s.device ?? '')}</p>`;
  if (!s.installed) return `<p class="vo-status">${icon('alert', 14)} VoiceStudio n’est pas installé dans Applications : les vidéos restent sans voix off.</p>`;
  return `<p class="vo-status">${icon('alert', 14)} VoiceStudio est fermé. L’app l’ouvre seule avant chaque rendu ; ouvre-le maintenant pour choisir une voix.
    <button class="small" data-vo-start ${VO.starting ? 'disabled' : ''}>${VO.starting ? 'Ouverture… (jusqu’à 2 min)' : 'Ouvrir VoiceStudio'}</button></p>`;
}

export function voicePage(p: Project) {
  if (VO.project !== p.id) {
    Object.assign(VO, { project: p.id, settings: null, lang: null, busy: null, free: freshFree() });
    VO.catalogs.clear();
    void load(p.id);
  }
  const langs = VO.settings ?? [];
  const current = langs.find((l) => l.lang === VO.lang) ?? null;
  const cat = VO.lang ? VO.catalogs.get(VO.lang) : undefined;
  const chosen = current?.voice ?? null;
  const tabs = langs.length > 1
    ? `<div class="side-tabs vo-tabs">${langs.map((l) => `<button class="side-tab ${l.lang === VO.lang ? 'active' : ''}" data-vo-lang="${esc(l.lang)}">${esc(l.label)}${l.voice ? '' : ' · sans voix'}</button>`).join('')}</div>`
    : '';
  const profiles = cat?.voices.filter((v) => v.kind === 'profile') ?? [];
  const presets = cat?.voices.filter((v) => v.kind === 'preset') ?? [];
  const list = cat?.status.running
    ? `<h2 class="vo-h">Voix enregistrées dans VoiceStudio</h2>
       ${profiles.map((c) => voiceRow(c, chosen)).join('') || '<p class="muted">Aucune.</p>'}
       <p class="muted small-text">Ta propre voix : enregistre-la dans VoiceStudio (il te demande ton accord), elle apparaîtra ici.</p>
       ${presets.length ? `<h2 class="vo-h">Voix prêtes à l’emploi${current ? ` (${esc(current.label)})` : ''}</h2>${presets.map((c) => voiceRow(c, chosen)).join('')}` : ''}
       ${designBox(cat)}`
    : '';
  return `<div class="page voice-page" style="--project:${esc(p.color)}">
    <header class="page-head"><div><p class="eyebrow">${esc(p.name)}</p><h1>Identité</h1></div></header>
    ${identityTabs(p, 'voice')}
    <header class="page-head sub"><div><p class="lead">La voix qui lit les vidéos, générée sur ce Mac par VoiceStudio. Elle est mise d’office avec les modèles Récit, Pas à pas et Liste ; dans l’Atelier, chaque vidéo peut la mettre ou la retirer, et chaque scène peut dire une autre phrase que son texte. Si VoiceStudio ne répond pas, la vidéo part sans voix et le journal le signale.</p></div></header>
    ${statusCard(cat)}
    ${tabs}
    <div class="card vo-current">
      ${chosen
        ? `<span>${icon('mic', 15)} Voix ${current && langs.length > 1 ? `en ${esc(current.label.toLowerCase())}` : 'du projet'} : <strong>${esc(chosen.name)}</strong></span>
           <button class="ghost small" data-vo-sample="${esc(voiceKey(chosen))}" ${VO.busy || !cat?.status.running ? 'disabled' : ''}>${icon('volume', 13)} Écouter</button>
           <button class="ghost small" data-vo-remove ${VO.busy ? 'disabled' : ''}>Retirer</button>`
        : `<span class="muted">${icon('mic', 15)} Pas de voix${current && langs.length > 1 ? ` en ${esc(current.label.toLowerCase())}` : ''} : les vidéos restent sans voix off.</span>`}
    </div>
    ${list}
  </div>`;
}

// ---------------------------------------------------------------- actions

const findVoice = (key: string): VoiceDef | null => {
  const cat = VO.lang ? VO.catalogs.get(VO.lang) : undefined;
  const chosen = VO.settings?.find((l) => l.lang === VO.lang)?.voice ?? null;
  return cat?.voices.find((c) => voiceKey(c.voice) === key)?.voice ?? (chosen && voiceKey(chosen) === key ? chosen : null);
};

async function run(busy: string, job: () => Promise<void>) {
  VO.busy = busy;
  rerender();
  try {
    await job();
  } catch (e) {
    toast(String(e), 'error');
  } finally {
    VO.busy = null;
    rerender();
  }
}

async function choose(voice: VoiceDef | null) {
  const project = VO.project;
  const lang = VO.lang;
  if (!project || !lang) return;
  await run('set', async () => {
    VO.settings = await voiceApi.set(project, lang, voice);
    toast(voice ? `Voix choisie : ${voice.name}. Les prochaines vidéos la prendront.` : 'Voix retirée : les vidéos restent sans voix off.');
  });
}

async function play(path: string) {
  VO.audio?.pause();
  VO.audio = new Audio(convertFileSrc(path));
  await VO.audio.play();
}

async function sample(key: string) {
  const voice = findVoice(key);
  const project = VO.project;
  if (!voice || !project || !VO.lang) return;
  VO.audio?.pause();
  const lang = VO.lang;
  await run(`sample:${key}`, async () => play(await voiceApi.sample(project, lang, voice)));
}

const designerOf = () => (VO.lang ? VO.catalogs.get(VO.lang)?.designer ?? null : null);

async function tryFree() {
  const d = designerOf();
  const lang = VO.lang;
  const description = VO.free.description.trim();
  if (!d || !lang) return;
  if (!description) return toast('Décris d’abord la voix.', 'error');
  VO.audio?.pause();
  await run('try', async () => {
    const take = await voiceApi.tryVoice(d.engine, lang, description);
    VO.free.take = { ...take, description, lang };
    VO.free.tries += 1;
    await play(take.path);
  });
}

async function keepFree() {
  const d = designerOf();
  const take = VO.free.take;
  const { lang, project } = VO;
  if (!d || !take || !lang || !project) return;
  await run('keep', async () => {
    const voice = await voiceApi.keepVoice(d.engine, lang, VO.free.name.trim() || 'Voix du projet', take.description, { path: take.path, text: take.text, seed: take.seed });
    VO.catalogs.set(lang, await voiceApi.catalog(lang, false));
    VO.settings = await voiceApi.set(project, lang, voice);
    VO.free = { ...freshFree(), description: VO.free.description };
    toast(`Voix « ${voice.name} » gardée dans VoiceStudio et choisie pour le projet.`);
  });
}

async function create() {
  const d = VO.design;
  const lang = VO.lang;
  if (!lang) return;
  const words = [d.gender, d.age, d.pitch, ...(d.whisper ? ['whisper'] : [])];
  await run('design', async () => {
    const voice = await voiceApi.design(lang, d.name.trim() || 'Voix du projet', words);
    VO.catalogs.set(lang, await voiceApi.catalog(lang, false));
    if (VO.project) VO.settings = await voiceApi.set(VO.project, lang, voice);
    toast(`Voix « ${voice.name} » créée dans VoiceStudio et choisie pour le projet.`);
  });
}

async function start() {
  if (!VO.project || !VO.lang) return;
  VO.starting = true;
  rerender();
  try {
    VO.catalogs.set(VO.lang, await voiceApi.catalog(VO.lang, true));
  } catch (e) {
    toast(String(e), 'error');
  }
  VO.starting = false;
  rerender();
}

const onPage = () => app.route.view === 'project' && app.route.page === 'voice';

/** En quittant la page : elle se recharge à la prochaine visite (VoiceStudio a pu s'ouvrir ou se fermer). */
export function voiceRouteChanged() {
  if (onPage()) return;
  VO.audio?.pause();
  VO.project = null;
}

export function initVoice() {
  const root = document.querySelector('#view-project') as HTMLElement;
  root.addEventListener('click', (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLElement;
    const el = (name: string) => t.closest<HTMLElement>(`[${name}]`);
    const lang = el('data-vo-lang')?.dataset.voLang;
    if (lang) {
      if (lang !== VO.lang) VO.free = { ...freshFree(), description: VO.free.description };
      VO.lang = lang;
      if (!VO.catalogs.has(lang) && VO.project) void load(VO.project);
      return rerender();
    }
    const sampleKey = el('data-vo-sample')?.dataset.voSample;
    if (sampleKey) return void sample(sampleKey);
    const chooseKey = el('data-vo-choose')?.dataset.voChoose;
    if (chooseKey) return void choose(findVoice(chooseKey));
    if (el('data-vo-remove')) return void choose(null);
    if (el('data-vo-create')) return void create();
    if (el('data-vo-try')) return void tryFree();
    if (el('data-vo-replay') && VO.free.take) return void play(VO.free.take.path).catch((e) => toast(String(e), 'error'));
    if (el('data-vo-keep')) return void keepFree();
    if (el('data-vo-start')) return void start();
  });
  root.addEventListener(
    'toggle',
    (ev) => {
      const t = ev.target as HTMLDetailsElement;
      if (onPage() && t.classList?.contains('vo-design')) VO.designOpen = t.open;
    },
    true,
  );
  // La description et le nom suivent la frappe : un rafraîchissement de la page ne les perd pas.
  root.addEventListener('input', (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLInputElement;
    const field = t.dataset.voFree;
    if (field === 'description' || field === 'name') VO.free[field] = t.value;
  });
  root.addEventListener('change', (ev) => {
    if (!onPage()) return;
    const t = ev.target as HTMLInputElement;
    const field = t.dataset.voDesign as keyof typeof VO.design | undefined;
    if (!field) return;
    if (field === 'whisper') VO.design.whisper = t.checked;
    else VO.design[field] = t.value;
  });
}
