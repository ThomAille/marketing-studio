import { stylesApi } from './atelierApi';
import { openVideoModel } from './atelierModel';
import { baseOfTemplate } from './atelierStyle';
import { blueprintApi, FORMAT_NAME, repeatLabel, type Gallery, type ModelFormat, type Tile } from './blueprintApi';
import { layoutsApi } from './carouselApi';
import { ensureCss } from './carouselCanvas';
import { openModelEditor } from './carouselModelEvents';
import { openCarousel } from './carouselState';
import { esc } from './format';
import { icon } from './icons';
import { loadVideoStyles, mountVideoThumbs, videoCatalog } from './identityVideoStyles';
import { currentProject, goProject, toast } from './state';
import { loadTemplates, templateName, templates } from './templates';

/**
 * Identité › les modèles d'une famille (carrousels, posts image et stories ; vidéos) : la seule chose qu'on y
 * compose. Un modèle est un contenu entier tout fait : ses types de diapositive dans l'ordre, chacun une mise en
 * page ; pour une vidéo, ses trois écrans (l'accroche, la scène, l'écran de fin : son style) et son montage
 * (engine/blueprint). Les miniatures sont dessinées avec l'identité enregistrée de la famille. Une mise en page ou un
 * style du projet qu'aucun modèle n'utilise y est un modèle comme un autre (`loose`), adopté à la première retouche.
 * En bas, ce qu'Iris peut faire de la famille et, pour les vidéos, le style des nouvelles vidéos.
 */

export type Fam = 'slides' | 'video';

const G = {
  project: '',
  data: null as Gallery | null,
  loading: false,
  /** Le filtre des diapositives : un format, ou tous. */
  kind: '' as '' | ModelFormat,
  menu: false,
  /** Le modèle dont les réglages sont ouverts. */
  open: null as string | null,
  removing: null as string | null,
  busy: false,
  /** Le dernier rendu demandé (la galerie se redessine quand elle arrive). */
  fam: null as Fam | null,
};
const hooks = {
  /** Relit les projets et leurs contenus (un brouillon vient d'être créé). */
  reload: async () => {},
  /** « libre » ou « strict » pour les diapositives (identity samples). */
  freedom: () => undefined as string | undefined,
  /** La liberté des diapositives a changé : l'aperçu de la page se refait. */
  refresh: () => {},
  /** Le style des nouvelles vidéos a changé : la vidéo d'exemple de la page aussi. */
  restyled: () => {},
};

const BY: Record<Tile['by'], string> = { toi: 'par toi', claude: 'par Iris', app: 'de départ' };
const SCREENS: [string, string][] = [['hook', 'Accroche'], ['scene', 'Scène'], ['end', 'Écran de fin']];
const fail = (e: unknown) => toast(String(e), 'error');
const inFam = (t: Tile, fam: Fam) => (fam === 'video') === (t.format === 'video');
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

/** Relit la galerie (après un enregistrement de l'identité, une retouche de modèle). */
export async function loadBlueprints(force = false) {
  const p = currentProject();
  if (!p) return;
  if (G.project !== p.id) Object.assign(G, { project: p.id, data: null, kind: '', menu: false, open: null, removing: null });
  else if (G.data && !force) return;
  if (G.loading) return;
  G.loading = true;
  try {
    const [g] = await Promise.all([blueprintApi.gallery(p.id), loadTemplates()]);
    if (G.project !== p.id) return;
    ensureCss(g.css);
    G.data = g;
  } catch (e) {
    fail(e);
  } finally {
    G.loading = false;
  }
  renderBlueprints(G.fam);
}

/** Le style qui dessine un modèle de vidéo : le sien, sinon celui des nouvelles vidéos, sinon celui de son montage. */
const styleOf = (t: Tile) => t.style ?? videoCatalog()?.default ?? baseOfTemplate(t.montage ?? undefined);

function strip(t: Tile, h: number) {
  if (t.format === 'video') {
    const w = Math.round((h * 9) / 16);
    return SCREENS.map(([s, name]) => `<span class="bpc-th"><span class="vst-thumb" style="width:${w}px;height:${h}px" data-vthumb="${esc(styleOf(t))}|${s}"></span><small>${name}</small></span>`).join('');
  }
  const k = h / t.height;
  const w = Math.round(t.width * k);
  return t.screens
    .map((s) => `<span class="bpc-th" title="${esc(s.name)} · ${esc(repeatLabel(s))}${s.fields.length ? ` · champs : ${esc(s.fields.map((f) => f.name).join(', '))}` : ''}">
      <span class="cs-mini" style="width:${w}px;height:${Math.round(h)}px"><span class="cs-scale" style="transform:scale(${k})">${s.html}</span></span>
      <small>${esc(s.name)}${s.min !== 1 || s.max !== 1 ? ` · ${esc(repeatLabel(s))}` : ''}</small></span>`)
    .join('');
}

const montageOf = (t: Tile) => t.montageName ?? (t.montage ? templateName(t.montage) : 'Classique');
/** Le modèle dont le style fait les nouvelles vidéos (le premier, si plusieurs le partagent). */
const isDefault = (t: Tile) => {
  const def = videoCatalog()?.default;
  return !!def && G.data?.models.find((m) => m.format === 'video' && m.style === def)?.id === t.id;
};

/** Les réglages d'un modèle ouverts dans sa carte : nom, quand s'en servir, pilier ; d'une vidéo, style et montage. */
function settingsForm(t: Tile) {
  const cat = videoCatalog();
  const video = t.format === 'video'
    ? `<label class="id-field"><span class="font-role">Montage <span class="muted">· l’ordre des scènes, leur rythme</span></span><select data-bpg-montage>
        ${templates.map((m) => `<option value="${esc(m.id)}" ${m.id === t.montage ? 'selected' : ''} title="${esc(m.summary)}">${esc(m.name)}</option>`).join('')}</select></label>
      <label class="id-field"><span class="font-role">Écrans <span class="muted">· repris d’un autre modèle ; « Modifier » les retouche</span></span><select data-bpg-style>
        ${(cat?.styles ?? []).map((s) => `<option value="${esc(s.id)}" ${s.id === t.style ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}
        ${t.style && !cat?.styles.some((s) => s.id === t.style) ? `<option value="${esc(t.style)}" selected>${esc(t.styleName ?? t.style)}</option>` : ''}</select></label>`
    : '';
  const removal = t.by === 'app'
    ? ''
    : G.removing === t.id
    ? `<button type="button" class="small danger" data-bpg-remove="${esc(t.id)}">${t.replaces ? 'Vraiment revenir au modèle de départ ?' : 'Vraiment supprimer ?'}</button><button type="button" class="ghost small" data-bpg-keep>Garder</button>`
    : `<button type="button" class="ghost small danger" data-bpg-remove-ask="${esc(t.id)}" title="Les contenus qui le suivent gardent leur mise en page">${t.replaces ? `${icon('undo', 12)} Revenir au modèle de départ` : `${icon('trash', 12)} Supprimer`}</button>`;
  return `<form class="bpc-form" data-bpg-settings="${esc(t.id)}">
    <label class="id-field"><span class="font-role">Nom</span><input data-bpg-name value="${esc(t.name)}" maxlength="60" /></label>
    <label class="id-field"><span class="font-role">Quand s’en servir <span class="muted">· Iris le lit pour choisir</span></span><textarea data-bpg-when rows="2" maxlength="240">${esc(t.when ?? '')}</textarea></label>
    <label class="id-field"><span class="font-role">Par défaut pour le pilier <span class="muted">· vide : aucun</span></span><input data-bpg-pillar value="${esc(t.pillar ?? '')}" maxlength="60" placeholder="Énigme, Coulisses…" /></label>
    ${video}
    <div class="acts"><button class="small primary" type="submit" ${G.busy ? 'disabled' : ''}>Enregistrer</button><button type="button" class="ghost small" data-bpg-more="${esc(t.id)}">Fermer</button><span class="grow"></span>${removal}</div>
  </form>`;
}

function card(t: Tile) {
  const video = t.format === 'video';
  const h = video || t.height > 1400 ? 118 : 96;
  const count = video ? '3 écrans' : plural(t.screens.length, 'type', 'types de diapositive');
  const pillar = t.pillar ? `<span class="chip bpc-def">${icon('star', 11)} ${esc(t.pillar)}</span>` : '';
  const fresh = video && isDefault(t) ? `<span class="chip bpc-def" title="Le style des nouvelles vidéos (en bas de la page)">${icon('sparkles', 11)} Nouvelles vidéos</span>` : '';
  const use = video
    ? `<button class="ghost small" data-ask-iris="${esc(`Fais une vidéo avec le modèle « ${t.name} » : `)}">${icon('sparkles', 13)} Une vidéo avec Iris</button>`
    : `<button class="ghost small" data-bpg-use="${esc(t.id)}" ${G.busy ? 'disabled' : ''}>${icon('plus', 13)} Nouveau contenu</button>`;
  const used = t.used ? plural(t.used, video ? 'vidéo' : 'contenu', video ? 'vidéos' : 'contenus') : 'pas encore utilisé';
  return `<article class="bpc">
    <button class="bpc-strip" data-bpg-open="${esc(t.id)}" title="Modifier le modèle">${strip(t, h)}</button>
    <div class="bpc-b"><b>${esc(t.name)}</b><span class="chip">${esc(FORMAT_NAME[t.format])}</span>${pillar}${fresh}</div>
    <span class="meta">${count}${video ? ` · montage ${esc(montageOf(t))}` : ''} · ${BY[t.by]}${t.replaces ? ' (remplace celui de départ)' : ''} · ${used}</span>
    ${t.when ? `<p class="hint">${esc(t.when)}</p>` : ''}
    ${G.open === t.id ? settingsForm(t) : `<div class="acts"><button class="small" data-bpg-open="${esc(t.id)}" ${G.busy ? 'disabled' : ''}>${icon('filePen', 13)} Modifier</button>${use}
      <button class="ghost small" data-bpg-dup="${esc(t.id)}" ${G.busy ? 'disabled' : ''} title="Une copie à retoucher sans changer celui-ci">${icon('duplicate', 13)}</button>
      <span class="grow"></span><button class="ghost icon-btn" data-bpg-more="${esc(t.id)}" title="Renommer, quand s’en servir, pilier par défaut${video ? ', montage' : ''}, supprimer">${icon('more', 15)}</button></div>`}
  </article>`;
}

function mini(t: Tile) {
  const video = t.format === 'video';
  const h = video || t.height > 1400 ? 84 : 70;
  const fresh = video && isDefault(t) ? `<span class="chip bpc-def">${icon('sparkles', 11)} Nouvelles vidéos</span>` : '';
  return `<article class="bpc mini">
    <button class="bpc-strip" data-bpg-open="${esc(t.id)}" title="Le retoucher : il devient celui du projet">${strip(t, h)}</button>
    <div class="bpc-b"><b>${esc(t.name)}</b><span class="chip">${esc(FORMAT_NAME[t.format])}</span>${fresh}</div>
    ${t.when ? `<p class="hint">${esc(t.when)}</p>` : ''}
    <div class="acts">${video
      ? `<button class="ghost small" data-bpg-dup="${esc(t.id)}" ${G.busy ? 'disabled' : ''}>${icon('copy', 13)} Copier dans le projet</button>`
      : `<button class="ghost small" data-bpg-use="${esc(t.id)}" ${G.busy ? 'disabled' : ''}>${icon('plus', 13)} Nouveau contenu</button>`}
      <button class="ghost small" data-bpg-open="${esc(t.id)}" ${G.busy ? 'disabled' : ''}>${icon('filePen', 13)} Retoucher</button></div>
  </article>`;
}

function newMenu(fam: Fam) {
  if (!G.menu) return '';
  if (fam === 'video')
    return `<div class="bpg-menu"><button data-bpg-new="video">${icon('plus', 14)}<span><b>Partir du modèle classique</b><small>Une copie que tu retouches dans l’éditeur : ses trois écrans, son montage</small></span></button>
      <button data-ask-iris="Propose-moi un modèle de vidéo pour ce projet (ses écrans et son montage) : ">${icon('sparkles', 14)}<span><b>Demander à Iris</b><small>Décris-le : elle le propose, tu valides</small></span></button></div>`;
  const kinds: ModelFormat[] = G.kind ? [G.kind] : ['carousel', 'image', 'story'];
  return `<div class="bpg-menu">${kinds.map((k) => `<button data-bpg-new="${k}">${icon('plus', 14)}<span><b>${esc(FORMAT_NAME[k])} : partir de zéro</b><small>Un modèle simple que tu retouches dans l’éditeur : ses types de diapositive, leurs champs</small></span></button>`).join('')}
    <button data-bpg-from-content>${icon('copy', 14)}<span><b>Depuis un contenu</b><small>Dans l’éditeur d’un contenu réussi : « Enregistrer comme modèle »</small></span></button>
    <button data-ask-iris="Propose-moi un modèle de carrousel pour ce projet (ses types de diapositive, ce qui change à chaque fois) : ">${icon('sparkles', 14)}<span><b>Demander à Iris</b><small>Décris-le : elle le propose, tu valides</small></span></button></div>`;
}

/** En bas de la galerie : ce qu'Iris peut faire de la famille ; pour les vidéos, le style des nouvelles vidéos. */
function rules(fam: Fam) {
  const cat = videoCatalog();
  const freedom = (fam === 'video' ? cat?.freedom : hooks.freedom()) ?? 'libre';
  const what = fam === 'video' ? 'le modèle de vidéo' : 'la mise en page';
  const radio = (v: string, title: string, text: string) =>
    `<label class="bp-opt"><input type="radio" name="bpg-freedom-${fam}" data-bpg-freedom="${fam}" value="${v}" ${freedom === v ? 'checked' : ''} ${G.busy ? 'disabled' : ''}><span><b>${title}</b><small>${text}</small></span></label>`;
  const iris = `<div class="bpg-rule"><h4>Ce qu’Iris peut faire</h4>
    ${radio('libre', 'Composer librement, dans l’identité (conseillé)', `Quand tu lui demandes un contenu, Iris crée ${what} que la demande appelle, avec tes couleurs et tes polices, et l’ajoute aux modèles.`)}
    ${radio('strict', 'S’en tenir aux modèles du projet', 'Iris reprend seulement ceux d’ici (les tiens, puis ceux de départ) et n’en invente pas.')}</div>`;
  if (fam !== 'video' || !cat || !G.data) return `<div class="bpg-rules">${iris}</div>`;
  // Un choix par style : deux modèles qui partagent leurs écrans sont un seul choix.
  const byStyle = new Map<string, string[]>();
  for (const t of G.data.models.filter((m) => m.format === 'video' && m.style)) byStyle.set(t.style!, [...(byStyle.get(t.style!) ?? []), t.name]);
  const def = cat.default ?? '';
  const options = [`<option value="" ${def ? '' : 'selected'}>Les écrans de leur montage</option>`,
    ...[...byStyle].map(([id, names]) => `<option value="${esc(id)}" ${id === def ? 'selected' : ''}>Les écrans de « ${esc(names.join(' » / « '))} »</option>`)];
  if (def && !byStyle.has(def)) options.push(`<option value="${esc(def)}" selected>${esc(cat.styles.find((s) => s.id === def)?.name ?? def)}</option>`);
  return `<div class="bpg-rules">${iris}<div class="bpg-rule"><h4>Les nouvelles vidéos</h4>
    <select data-bpg-default ${G.busy ? 'disabled' : ''}>${options.join('')}</select>
    <p class="muted small-text">Une vidéo qui ne choisit pas de modèle prend ces écrans. Chacune peut en changer dans l’Atelier.</p></div></div>`;
}

/** La galerie de la famille dans `#identity-blueprints` ; rien pour l'onglet Commun. */
export function renderBlueprints(fam: Fam | null) {
  G.fam = fam;
  const box = document.querySelector<HTMLElement>('#identity-blueprints');
  const p = currentProject();
  if (!box || !p) return;
  if (!fam) {
    box.innerHTML = '';
    return;
  }
  if (G.project !== p.id || !G.data) {
    box.innerHTML = '<section class="card identity-card bpg"><p class="muted small-text">Chargement des modèles…</p></section>';
    void loadBlueprints();
    return;
  }
  const all = G.data.models.filter((t) => inFam(t, fam));
  const shown = (t: Tile) => fam === 'video' || !G.kind || t.format === G.kind;
  const own = all.filter((t) => t.by !== 'app' && shown(t));
  const base = all.filter((t) => t.by === 'app' && shown(t));
  const filters = fam === 'slides'
    ? `<div class="bpg-filters">${([['', 'Tous'], ['carousel', 'Carrousels'], ['image', 'Posts image'], ['story', 'Stories']] as const)
      .map(([k, l]) => `<button class="chip-btn ${G.kind === k ? 'on' : ''}" data-bpg-kind="${k}">${l}</button>`).join('')}</div>`
    : '';
  const say = fam === 'video'
    ? 'Un modèle de vidéo, c’est la mise en page de ses trois écrans (l’accroche, chaque scène, l’écran de fin) et son montage (l’ordre des scènes, leur rythme). « Modifier » l’ouvre dans l’éditeur, sur une vidéo d’exemple. Il suit l’identité des vidéos.'
    : 'Un modèle, c’est un contenu entier tout fait : ses types de diapositive dans l’ordre, et pour chacun ce qui change d’un contenu à l’autre (les champs) et ce qui reste (le logo, une forme, une phrase fixe). Il suit l’identité : change une couleur, il change avec.';
  box.innerHTML = `<section class="card identity-card bpg">
    <header class="bpg-h"><h3>${icon('layers', 15)} Modèles ${fam === 'video' ? 'des vidéos' : 'des carrousels, images et stories'} <span class="muted">· ${own.length}</span></h3>
      <span class="grow"></span><span class="bpg-new"><button class="primary small" data-bpg-menu ${G.busy ? 'disabled' : ''}>${icon('plus', 14)} Nouveau modèle ${icon('chevronDown', 12)}</button>${newMenu(fam)}</span></header>
    <p class="muted small-text bpg-say">${say}</p>${filters}
    ${own.length ? `<div class="bpg-grid">${own.map(card).join('')}</div>` : `<p class="muted small-text">Pas encore de modèle à toi ${G.kind ? 'pour ce format ' : ''}: retouche un de ceux de départ, pars de zéro${fam === 'video' ? '' : ', ou enregistre un contenu réussi comme modèle depuis son éditeur'}.</p>`}
    ${base.length ? `<h4 class="bpg-sub">De départ <span class="muted">· fournis par l’app ; retouché, un modèle de départ devient celui du projet</span></h4>
    <div class="bpg-grid small">${base.map(mini).join('')}</div>` : ''}
    ${rules(fam)}
  </section>`;
  if (fam === 'video') mountVideoThumbs(box);
}

const repaint = () => renderBlueprints(G.fam);
/** Redessine la galerie affichée (l'aperçu des diapositives ou le catalogue des styles vient d'arriver). */
export const repaintBlueprints = repaint;

async function run(job: () => Promise<void>) {
  if (G.busy) return;
  G.busy = true;
  repaint();
  try {
    await job();
  } catch (e) {
    fail(e);
  } finally {
    G.busy = false;
  }
  await loadBlueprints(true);
}

const tileOf = (id: string) => G.data?.models.find((x) => x.id === id);
/** Le modèle lui-même : une mise en page ou un style hors modèle le devient d'abord. */
const real = async (project: string, id: string) => (tileOf(id)?.loose ? blueprintApi.adopt(project, id) : id);

/** Ouvre un modèle dans son éditeur : l'Atelier sur une vidéo d'exemple, ou l'éditeur de diapositives. */
async function edit(project: string, id: string) {
  const video = tileOf(id)?.format === 'video';
  const model = await real(project, id);
  if (video) await openVideoModel(project, model);
  else await openModelEditor(project, model);
}

async function removeTile(project: string, t: Tile) {
  if (!t.loose) {
    await blueprintApi.remove(project, t.id);
    return toast('Modèle retiré ; ses contenus gardent leur mise en page.');
  }
  const [kind, id] = [t.id.slice(0, t.id.indexOf(':')), t.id.slice(t.id.indexOf(':') + 1)];
  if (kind === 'style') {
    await stylesApi.remove(project, id);
    await loadVideoStyles(true);
  } else await layoutsApi.remove(project, id);
  toast('Modèle retiré ; ses contenus gardent leur mise en page.');
}

function onClick(t: HTMLElement) {
  const p = currentProject();
  const data = (sel: string) => t.closest<HTMLElement>(`[${sel}]`)?.getAttribute(sel) ?? null;
  if (!p || !t.closest('#identity-blueprints')) return;
  if (t.closest('[data-bpg-menu]')) {
    G.menu = !G.menu;
    return repaint();
  }
  if (t.closest('[data-ask-iris]')) return void (G.menu = false);
  const kind = data('data-bpg-kind');
  if (kind !== null) {
    G.kind = kind as '' | ModelFormat;
    return repaint();
  }
  const format = data('data-bpg-new') as ModelFormat | null;
  if (format) {
    G.menu = false;
    return void run(async () => {
      const name = format === 'video' ? 'Nouvelle vidéo' : `Nouveau ${FORMAT_NAME[format].toLowerCase()}`;
      const id = await blueprintApi.create(p.id, format, name);
      if (format === 'video') {
        await openVideoModel(p.id, id);
        toast('Le modèle est ouvert sur une vidéo d’exemple : retouche ses trois écrans, puis « Enregistrer le modèle ».');
        return;
      }
      openCarousel(p.id, id);
      goProject(p.id, 'atelier');
      toast('Le modèle est ouvert dans l’éditeur : retouche ses types de diapositive, puis « Enregistrer le modèle ».');
    });
  }
  if (t.closest('[data-bpg-from-content]')) {
    G.menu = false;
    repaint();
    return toast('Ouvre un contenu réussi dans l’Atelier, puis « Toute la publication » › « Enregistrer comme modèle ».');
  }
  const more = data('data-bpg-more');
  if (more) {
    G.open = G.open === more ? null : more;
    G.removing = null;
    return repaint();
  }
  const open = data('data-bpg-open');
  if (open) return void run(() => edit(p.id, open));
  const use = data('data-bpg-use');
  if (use) {
    return void run(async () => {
      const draft = await blueprintApi.use(p.id, await real(p.id, use));
      await hooks.reload();
      openCarousel(p.id, draft);
      goProject(p.id, 'atelier');
      toast('Nouveau contenu dans ce modèle : écris ses textes, ou demande-les à Iris.');
    });
  }
  const dup = data('data-bpg-dup');
  if (dup) {
    return void run(async () => {
      G.open = await blueprintApi.duplicate(p.id, await real(p.id, dup));
      toast('Copie ajoutée au projet : renomme-la et dis quand t’en servir.');
    });
  }
  const ask = data('data-bpg-remove-ask');
  if (ask) {
    G.removing = ask;
    return repaint();
  }
  if (t.closest('[data-bpg-keep]')) {
    G.removing = null;
    return repaint();
  }
  const remove = data('data-bpg-remove');
  const tile = remove ? tileOf(remove) : null;
  if (tile) {
    return void run(async () => {
      await removeTile(p.id, tile);
      Object.assign(G, { open: null, removing: null });
    });
  }
  return null;
}

function onChange(t: HTMLInputElement | HTMLSelectElement) {
  const p = currentProject();
  if (!p || !t.closest('#identity-blueprints')) return;
  const fam = t.dataset.bpgFreedom;
  if (fam && (t as HTMLInputElement).checked) {
    const v = t.value;
    return void run(async () => {
      if (fam === 'video') {
        await stylesApi.set(p.id, 'freedom', v);
        await loadVideoStyles(true);
      } else {
        await layoutsApi.freedom(p.id, v);
        hooks.refresh();
      }
      toast(v === 'strict' ? 'Iris s’en tient aux modèles du projet.' : 'Iris compose librement, dans l’identité.');
    });
  }
  if (t.matches('[data-bpg-default]')) {
    const v = t.value;
    return void run(async () => {
      await stylesApi.set(p.id, 'default', v);
      await loadVideoStyles(true);
      hooks.restyled();
      toast(v ? 'Les nouvelles vidéos prennent ces écrans.' : 'Les nouvelles vidéos prennent les écrans de leur montage.');
    });
  }
}

function onSubmit(form: HTMLFormElement) {
  const p = currentProject();
  const id = form.dataset.bpgSettings;
  if (!p || !id) return;
  const val = (sel: string) => form.querySelector<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(sel)?.value;
  const s = { name: val('[data-bpg-name]') ?? undefined, when: val('[data-bpg-when]') ?? undefined, pillar: val('[data-bpg-pillar]') ?? undefined, style: val('[data-bpg-style]'), montage: val('[data-bpg-montage]') };
  void run(async () => {
    await blueprintApi.settings(p.id, await real(p.id, id), s);
    G.open = null;
    toast('Modèle enregistré.');
  });
}

export function initBlueprints(root: HTMLElement, h: Partial<typeof hooks>) {
  Object.assign(hooks, h);
  root.addEventListener('click', (ev) => onClick(ev.target as HTMLElement));
  root.addEventListener('change', (ev) => onChange(ev.target as HTMLInputElement));
  root.addEventListener('submit', (ev) => {
    const form = (ev.target as HTMLElement).closest<HTMLFormElement>('[data-bpg-settings]');
    if (!form) return;
    ev.preventDefault();
    onSubmit(form);
  });
}
