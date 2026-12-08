import { convertFileSrc } from '@tauri-apps/api/core';
import type { Project } from './api';
import { esc } from './format';
import { icon } from './icons';
import { identityTabs } from './shell';
import { app, rerender, toast } from './state';
import { voiceApi, type LangVoice, type SavedVoice, type VoiceDef, type VoiceLibrary, type VoiceTake } from './voiceApi';

/**
 * Page « Voix off » d'un projet : la voix de chaque langue, choisie parmi les voix créées dans l'app.
 * Une voix se crée d'après une description libre : on écoute des essais, l'essai gardé devient la voix
 * (elle reste ainsi la même d'une vidéo à l'autre). Tout est dit sur ce Mac par VoxCPM2, installé
 * depuis Réglages › Modèles IA.
 */

type Take = VoiceTake & { description: string; lang: string };
const freshFree = () => ({ description: '', name: '', take: null as Take | null, tries: 0 });

const VO = {
  project: null as string | null,
  settings: null as LangVoice[] | null,
  library: null as VoiceLibrary | null,
  lang: null as string | null,
  /** Ce qui travaille : `sample`, `set`, `try`, `keep`, `remove:<id>`. */
  busy: null as string | null,
  /** Voix dont la suppression attend sa confirmation. */
  removing: null as string | null,
  audio: null as HTMLAudioElement | null,
  playing: null as string | null,
  designOpen: false,
  free: freshFree(),
};

async function load(project: string) {
  try {
    const [settings, library] = await Promise.all([voiceApi.settings(project), voiceApi.library()]);
    if (VO.project !== project) return;
    VO.settings = settings;
    VO.library = library;
    VO.lang = settings.find((l) => l.lang === VO.lang)?.lang ?? settings[0]?.lang ?? null;
  } catch (e) {
    toast(String(e), 'error');
  }
  rerender();
}

const LANGS: Record<string, string> = { fr: 'français', en: 'anglais', es: 'espagnol', de: 'allemand', it: 'italien', pt: 'portugais' };
const langName = (lang: string) => LANGS[lang.split('-')[0]] ?? lang;

function voiceRow(v: SavedVoice, chosen: VoiceDef | null) {
  const isChosen = chosen?.id === v.id;
  const confirming = VO.removing === v.id;
  const used = v.usedBy.length ? `Choisie pour ${v.usedBy.join(', ')}` : 'Choisie par aucun projet';
  const removeBtn = v.usedBy.length
    ? ''
    : confirming
      ? `<button class="small danger" data-vo-remove-confirm="${esc(v.id)}" ${VO.busy ? 'disabled' : ''}>Supprimer</button><button class="ghost small" data-vo-remove-cancel>Annuler</button>`
      : `<button class="ghost icon-btn" data-vo-remove="${esc(v.id)}" title="Supprimer cette voix" aria-label="Supprimer cette voix">${icon('trash', 13)}</button>`;
  return `<div class="vo-row ${isChosen ? 'chosen' : ''}">
    <div class="vo-main">
      <strong>${esc(v.name)}</strong>
      <span class="muted small-text">Créée en ${esc(langName(v.lang))} · ${esc(used)}</span>
      ${v.description ? `<span class="small-text vo-desc">${esc(v.description)}</span>` : ''}
    </div>
    <div class="vo-actions">
      <button class="ghost small" data-vo-play="${esc(v.id)}">${icon(VO.playing === v.id ? 'stop' : 'volume', 13)} ${VO.playing === v.id ? 'Arrêter' : 'Écouter'}</button>
      ${isChosen ? `<span class="vo-chosen">${icon('check', 13)} Choisie</span>` : `<button class="small" data-vo-choose="${esc(v.id)}" ${VO.busy ? 'disabled' : ''}>Choisir</button>`}
      ${removeBtn}
    </div>
  </div>`;
}

function createBox(lib: VoiceLibrary) {
  const f = VO.free;
  const lang = VO.settings?.find((l) => l.lang === VO.lang)?.label;
  const off = VO.busy || !lib.ready ? 'disabled' : '';
  const take = f.take
    ? `<div class="vo-take">
        <span class="small-text">${icon('volume', 13)} Essai ${f.tries} · ${esc(f.take.description)}</span>
        <div class="vo-design-row">
          <button class="ghost small" data-vo-replay>${icon('volume', 13)} Réécouter</button>
          <label class="grow">Nom<input data-vo-free="name" value="${esc(f.name)}" placeholder="La conteuse" /></label>
          <button class="small" data-vo-keep ${off}>${VO.busy === 'keep' ? 'Enregistrement…' : 'Garder cette voix'}</button>
        </div>
        <p class="muted small-text">La voix gardée est copiée de cet essai : elle restera la même dans toutes les vidéos. « Autre essai » tire une autre voix sur la même description.</p>
      </div>`
    : '';
  const open = VO.designOpen || !lib.voices.length || VO.busy === 'try' || VO.busy === 'keep';
  return `<details class="card vo-design" ${open ? 'open' : ''}>
    <summary>${icon('sparkles', 14)} Créer une voix d’après une description</summary>
    <div class="vo-design-body">
    <p class="muted small-text">Décris la voix en anglais : ${esc(lib.model)} suit mieux une description anglaise. Elle parlera quand même ${lang ? `en ${esc(lang.toLowerCase())}` : 'la langue de l’onglet'}. La voix est inventée : elle n’imite personne.</p>
    <label class="vo-free">Description<textarea data-vo-free="description" rows="2" maxlength="300" placeholder="A middle-aged woman, low and warm voice, calm storyteller">${esc(f.description)}</textarea></label>
    <div class="vo-design-row">
      <button class="small" data-vo-try ${off}>${VO.busy === 'try' ? 'La voix parle… (20 à 40 s)' : f.take ? 'Autre essai' : 'Essayer'}</button>
    </div>
    ${take}
    </div>
  </details>`;
}

function modelCard(lib: VoiceLibrary) {
  if (lib.ready) return `<p class="vo-status on">${icon('ok', 14)} Voix dites sur ce Mac par ${esc(lib.model)} · licence ${esc(lib.licence)}, usage commercial permis</p>`;
  return `<div class="card vo-missing">
    <span>${icon('alert', 15)} Le modèle de voix (${esc(lib.model)}, 5 Go) n’est pas installé : les vidéos restent sans voix off.</span>
    <button class="small" data-settings-section="models">Installer dans Réglages › Modèles IA</button>
  </div>`;
}

export function voicePage(p: Project) {
  if (VO.project !== p.id) {
    Object.assign(VO, { project: p.id, settings: null, library: null, lang: null, busy: null, removing: null, free: freshFree() });
    void load(p.id);
  }
  const lib = VO.library;
  const langs = VO.settings ?? [];
  const current = langs.find((l) => l.lang === VO.lang) ?? null;
  const chosen = current?.voice ?? null;
  const tabs = langs.length > 1
    ? `<div class="side-tabs vo-tabs">${langs.map((l) => `<button class="side-tab ${l.lang === VO.lang ? 'active' : ''}" data-vo-lang="${esc(l.lang)}">${esc(l.label)}${l.voice ? '' : ' · sans voix'}</button>`).join('')}</div>`
    : '';
  const gone = !!chosen && !!lib && !lib.voices.some((v) => v.id === chosen.id);
  const currentCard = chosen
    ? `<span>${icon('mic', 15)} Voix ${current && langs.length > 1 ? `en ${esc(current.label.toLowerCase())}` : 'du projet'} : <strong>${esc(chosen.name)}</strong>${gone ? ' <em class="vo-gone">(n’existe plus : choisis-en une autre)</em>' : ''}</span>
       <button class="ghost small" data-vo-sample ${VO.busy || !lib?.ready || gone ? 'disabled' : ''}>${icon('volume', 13)} ${VO.busy === 'sample' ? 'La voix parle…' : 'Essai avec le projet'}</button>
       <button class="ghost small" data-vo-unset ${VO.busy ? 'disabled' : ''}>Retirer</button>`
    : `<span class="muted">${icon('mic', 15)} Pas de voix${current && langs.length > 1 ? ` en ${esc(current.label.toLowerCase())}` : ''} : les vidéos restent sans voix off.</span>`;
  const body = lib
    ? `${modelCard(lib)}
    ${tabs}
    <div class="card vo-current">${currentCard}</div>
    ${lib.voices.length ? `<h2 class="vo-h">Voix de l’app</h2>${lib.voices.map((v) => voiceRow(v, chosen)).join('')}
      <p class="muted small-text">Une voix sert à tous les projets, dans toutes les langues.</p>` : ''}
    ${createBox(lib)}`
    : '<p class="muted">Chargement…</p>';
  return `<div class="page voice-page" style="--project:${esc(p.color)}">
    <header class="page-head"><div><p class="eyebrow">${esc(p.name)}</p><h1>Identité</h1></div></header>
    ${identityTabs(p, 'voice')}
    <header class="page-head sub"><div><p class="lead">La voix qui lit les vidéos, créée ici et dite sur ce Mac. Elle est mise d’office avec les modèles Récit, Pas à pas et Liste ; dans l’Atelier, chaque vidéo peut la mettre ou la retirer, et chaque scène peut dire une autre phrase que son texte. Si la voix ne marche pas, la vidéo part sans elle et le journal le signale.</p></div></header>
    ${body}
  </div>`;
}

// ---------------------------------------------------------------- actions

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
  const { project, lang } = VO;
  if (!project || !lang) return;
  await run('set', async () => {
    VO.settings = await voiceApi.set(project, lang, voice);
    VO.library = await voiceApi.library();
    toast(voice ? `Voix choisie : ${voice.name}. Les prochaines vidéos la prendront.` : 'Voix retirée : les vidéos restent sans voix off.');
  });
}

function stop() {
  VO.audio?.pause();
  VO.playing = null;
}

async function play(path: string, key: string | null = null) {
  stop();
  VO.audio = new Audio(convertFileSrc(path));
  VO.playing = key;
  VO.audio.onended = () => {
    VO.playing = null;
    rerender();
  };
  await VO.audio.play();
}

async function sample() {
  const { project, lang } = VO;
  const voice = VO.settings?.find((l) => l.lang === lang)?.voice;
  if (!voice || !project || !lang) return;
  stop();
  await run('sample', async () => play(await voiceApi.sample(project, lang, voice)));
}

async function tryFree() {
  const lang = VO.lang;
  const description = VO.free.description.trim();
  if (!lang) return;
  if (!description) return toast('Décris d’abord la voix.', 'error');
  stop();
  await run('try', async () => {
    const take = await voiceApi.tryVoice(lang, description);
    VO.free.take = { ...take, description, lang };
    VO.free.tries += 1;
    await play(take.path);
  });
}

async function keepFree() {
  const take = VO.free.take;
  const { lang, project } = VO;
  if (!take || !lang || !project) return;
  await run('keep', async () => {
    const voice = await voiceApi.keepVoice(lang, VO.free.name.trim() || 'Voix du projet', take.description, { path: take.path, text: take.text, seed: take.seed });
    VO.settings = await voiceApi.set(project, lang, voice);
    VO.library = await voiceApi.library();
    VO.free = { ...freshFree(), description: VO.free.description };
    toast(`Voix « ${voice.name} » gardée et choisie pour le projet.`);
  });
}

async function remove(id: string) {
  await run(`remove:${id}`, async () => {
    VO.library = await voiceApi.remove(id);
    VO.removing = null;
    toast('Voix supprimée.');
  });
}

const onPage = () => app.route.view === 'project' && app.route.page === 'voice';

/** En quittant la page : elle se recharge à la prochaine visite (le modèle a pu s'installer entre-temps). */
export function voiceRouteChanged() {
  if (onPage()) return;
  stop();
  VO.project = null;
}

function onClick(t: HTMLElement) {
  const el = (name: string) => t.closest<HTMLElement>(`[${name}]`);
  const lang = el('data-vo-lang')?.dataset.voLang;
  if (lang) {
    if (lang !== VO.lang) VO.free = { ...freshFree(), description: VO.free.description };
    VO.lang = lang;
    return rerender();
  }
  const playId = el('data-vo-play')?.dataset.voPlay;
  if (playId) {
    if (VO.playing === playId) {
      stop();
      return rerender();
    }
    const v = VO.library?.voices.find((x) => x.id === playId);
    if (v) void play(v.path, v.id).then(rerender, (e) => toast(String(e), 'error'));
    return;
  }
  const chooseId = el('data-vo-choose')?.dataset.voChoose;
  const chosen = chooseId ? VO.library?.voices.find((x) => x.id === chooseId) : undefined;
  if (chosen) return void choose({ id: chosen.id, name: chosen.name });
  if (el('data-vo-unset')) return void choose(null);
  if (el('data-vo-sample')) return void sample();
  if (el('data-vo-try')) return void tryFree();
  if (el('data-vo-replay') && VO.free.take) return void play(VO.free.take.path).catch((e) => toast(String(e), 'error'));
  if (el('data-vo-keep')) return void keepFree();
  const removeId = el('data-vo-remove')?.dataset.voRemove;
  if (removeId || el('data-vo-remove-cancel')) {
    VO.removing = removeId ?? null;
    return rerender();
  }
  const confirmId = el('data-vo-remove-confirm')?.dataset.voRemoveConfirm;
  if (confirmId) return void remove(confirmId);
}

export function initVoice() {
  const root = document.querySelector('#view-project') as HTMLElement;
  root.addEventListener('click', (ev) => {
    if (onPage()) onClick(ev.target as HTMLElement);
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
}
