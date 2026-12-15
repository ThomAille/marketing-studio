import type { Draft, Project } from './api';
import type { CarouselDetail } from './carouselApi';
import { esc } from './format';
import { byHand } from './kinds';
import { icon } from './icons';
import { whenOf } from './lexicon';
import { musicGroup, type MusicTarget } from './musicPick';
import { netName } from './posts';
import { describe, isStory, MAX_SCREENS } from './storyView';
import { checks as textChecks, TEXT_NETWORKS } from './textPostView';
import { alsoOn, phoneBox, takenBy } from './twins';

/**
 * L'onglet Publication, le même dans les cinq éditeurs : Où · Quand · Texte · Comment il part ·
 * Vérifié avant publication. Ici, celui des posts (carrousel, image, story, post texte) ; la vidéo
 * reprend `howBox` et `checksGroup` (atelierView.ts).
 */

export const MAX: Record<string, number> = { linkedin: 3000, x: 280, threads: 500, bluesky: 300, instagram: 2200, facebook: 63206, tiktok: 4000 };
export const RATIOS: [string, string][] = [['4:5', '4:5 · portrait (Instagram, LinkedIn)'], ['1:1', '1:1 · carré'], ['3:4', '3:4 · portrait haut'], ['9:16', '9:16 · plein écran (TikTok, story)']];

export type Check = { ok: boolean; label: string; text: string; go?: string };

/** La légende, réseau par réseau (méthode social-content). */
export function captionChecks(channel: string, text: string): Check[] {
  const n = [...text].length;
  const first = text.split('\n').find((l) => l.trim()) ?? '';
  const out: Check[] = [];
  if (MAX[channel]) out.push({ ok: n <= MAX[channel], label: 'Longueur', text: `${n.toLocaleString('fr-FR')} caractères sur ${MAX[channel].toLocaleString('fr-FR')}` });
  out.push({ ok: !/\*\*|^#+ /m.test(text), label: 'Texte brut', text: `${netName(channel)} n’affiche pas le Markdown` });
  if (channel === 'instagram') {
    out.push({ ok: [...first].length <= 125, label: 'Accroche', text: 'la première ligne tient avant « plus » (125 caractères)' });
    const tags = (text.match(/#[\p{L}\d_]+/gu) ?? []).length;
    out.push({ ok: tags >= 5 && tags <= 15, label: 'Hashtags', text: `${tags} hashtag${tags > 1 ? 's' : ''}, 5 à 15 conseillés` });
  }
  if (channel === 'linkedin') {
    const hook = text.split('\n').filter((l) => l.trim()).slice(0, 2).join('\n');
    out.push({ ok: [...hook].length <= 210, label: 'Accroche', text: 'les 2 premières lignes tiennent avant « voir plus » (210 caractères)' });
    out.push({ ok: !/https?:\/\//.test(text), label: 'Lien', text: 'aucun lien dans le post : il va en premier commentaire' });
  }
  return out;
}

const group = (label: string, body: string) => `<div class="pub-group"><span class="new-label">${label}</span>${body}</div>`;

export const checksGroup = (list: Check[]) =>
  group(
    'Vérifié avant publication',
    `<div class="post-checks flat">${list
      .map((c) => `<span class="check-line ${c.ok ? 'ok' : 'ko'}">${icon(c.ok ? 'ok' : 'alert', 13)}<span>${c.go ? `<button class="link-btn" ${c.go}>${esc(c.label)}</button>` : `<strong>${esc(c.label)}</strong>`}${c.text ? ` · ${esc(c.text)}` : ''}</span></span>`)
      .join('') || '<span class="muted small-text">Rien à signaler.</span>'}</div>`,
  );

/** Comment il partira : tout seul, ou depuis ton téléphone (et pourquoi). */
export const howBox = (auto: boolean, text: string) => group('Comment il part', `<div class="howbox ${auto ? '' : 'main'}">${icon(auto ? 'zap' : 'phone', 16)}<span>${text}</span></div>`);

type Slotted = { status: string; planned: boolean; slot: string | null; localDate: string | null; localTime: string | null };

/** Quand : le prochain créneau libre du projet, ou une date précise. `attr` : le préfixe des attributs de l'éditeur (cs, tp). */
export function whenGroup(d: Slotted, attr: 'cs' | 'tp', videoProject: boolean) {
  const done = d.status === 'done';
  const fixed = !!d.slot && !d.planned;
  const free = d.planned && d.localDate ? `${whenOf(d)}${d.status === 'ready' ? '' : ' pour l’instant'}` : videoProject ? 'les créneaux de ce projet vont aux vidéos : choisis une date' : 'pas de créneau libre pour l’instant';
  const value = fixed ? `${d.localDate}T${d.localTime ?? '12:00'}` : '';
  return group(
    'Quand',
    `<button class="pub-radio ${fixed ? '' : 'on'}" data-${attr}-slot-free ${done || !fixed ? 'disabled' : ''}><span class="o"></span><span><strong>Prochain créneau libre</strong><span class="hint">${esc(free)}</span></span></button>
     <label class="pub-radio ${fixed ? 'on' : ''}"><span class="o"></span><span><strong>Date précise</strong>
       <input type="datetime-local" data-${attr}-set="slot" value="${esc(value)}" ${done ? 'disabled' : ''} /></span></label>`,
  );
}

/** La façon dont un post partira, en une phrase ; s'il ne part pas seul, la vraie raison et où la régler. */
function route(p: Project, d: { auto: boolean; channel: string; format: string; localDate: string | null; localTime: string | null; image?: string | null }, stickers: number) {
  const when = whenOf(d);
  if (d.auto) return `Part tout seul sur ${esc(netName(d.channel))}${when ? ` ${esc(when)}` : ''}, une fois validé.`;
  if (d.format === 'story' && stickers)
    return 'À publier depuis ton téléphone : Instagram ne pose pas les stickers par son API. Le jour venu, ses écrans arrivent dans Photos et elle t’attend dans Aujourd’hui, avec les stickers à poser.';
  const what =
    d.format === 'text' ? (d.image ? 'avec son texte à copier et son image' : 'avec son texte à copier')
    : d.format === 'story' ? 'avec ses images' : 'avec ses images et sa légende';
  const waits = `le jour venu, il t’attend dans Aujourd’hui, ${what}`;
  const page = `data-go-project="${esc(p.id)}|settings"`;
  if (byHand(p)) return `Tu publies toi-même ce projet : ${waits}.`;
  if (!p.active) return `Projet en pause : il ne part pas tout seul, ${waits}. <button class="link-btn" ${page}>Activer le projet</button> pour qu’il parte à son heure.`;
  return `À publier depuis ton téléphone : ${waits}. <button class="link-btn" ${page}>Relier ${esc(netName(d.channel))}</button> pour qu’il parte tout seul.`;
}

/** Le morceau d'un carrousel ou d'un post image ; ceux d'une story, un par écran (elle part sur Instagram). */
export const musicOf = (d: CarouselDetail): MusicTarget => ({
  gameId: d.gameId,
  contentId: d.id,
  nets: isStory(d) ? ['instagram'] : [d.channel],
  pick: d.music,
  ...(isStory(d) ? { screens: d.design.slides.map((_, i) => (i ? (d.musicScreens?.[String(i + 1)] ?? null) : d.music)) } : {}),
});

/** Publication d'un carrousel, d'un post image ou d'une story. */
export function postPublishTab(p: Project, d: CarouselDetail, caption: string, videoProject: boolean) {
  const story = isStory(d);
  const done = d.status === 'done';
  const max = MAX[d.channel];
  const where = story
    ? '<p class="muted small-text">Instagram : une story ne part que là, en 9:16.</p>'
    : `<div class="cs-row two">
        <label>Réseau<select data-cs-set="channel" ${done ? 'disabled' : ''}>${d.networks.filter((n) => n === d.channel || !takenBy(d).has(n)).map((n) => `<option value="${esc(n)}" ${n === d.channel ? 'selected' : ''}>${esc(netName(n))}</option>`).join('')}</select></label>
        <label>Format<select data-cs-ratio>${RATIOS.map(([r, l]) => `<option value="${r}" ${r === d.design.ratio ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>
      ${alsoOn(d, d.networks)}`;
  const text = story
    ? '<p class="muted small-text">Une story n’a pas de légende.</p>'
    : `<label>Légende ${max ? `<span class="counter ${[...caption].length > max ? 'over' : ''}">${[...caption].length}/${max}</span>` : ''}
        <textarea data-cs-caption rows="8" placeholder="L’accroche, puis l’appel à l’action et les hashtags : Iris peut te la proposer">${esc(caption)}</textarea></label>`;
  const stickers = d.design.slides.flatMap((s, i) => (s.sticker ? [[i, s.sticker] as const] : []));
  const n = d.design.slides.length;
  const list: Check[] = [
    ...(story ? [{ ok: n <= MAX_SCREENS, label: 'Écrans', text: `${n} sur ${MAX_SCREENS} au plus` }] : []),
    ...(story ? [] : captionChecks(d.channel, caption)),
    ...stickers.map(([i, k]) => ({ ok: false, label: `Écran ${i + 1}`, text: `${describe(d, k)}, à poser dans Instagram`, go: `data-cs-go="${i}"` })),
    ...d.problems.map((p) => ({ ok: false, label: p.text, text: '', go: p.slide !== null ? `data-cs-go="${p.slide}"` : undefined })),
  ];
  return `<div class="side-body">
    ${group('Où', where)}
    ${whenGroup(d, 'cs', videoProject)}
    ${group('Texte', text)}
    ${musicGroup(musicOf(d), { alone: d.auto, done })}
    ${howBox(d.auto, route(p, d, stickers.length))}
    ${phoneBox(d)}
    ${checksGroup(list)}
  </div>`;
}

/** Publication d'un post texte (son texte se règle en Édition). */
export function textPublishTab(p: Project, d: Draft, text: string, videoProject: boolean) {
  const done = d.status === 'done';
  const nets = [...new Set([d.channel, ...p.platforms.filter((x) => TEXT_NETWORKS.includes(x))])];
  const own = nets.filter((x) => x === d.channel || !takenBy(d).has(x));
  const instagram = p.platforms.includes('instagram') ? 'Instagram ne prend pas de post texte : passe-le en post image pour l’y mettre aussi.' : '';
  return `<div class="side-body">
    ${group('Où', `<select data-tp-set="channel" ${done ? 'disabled' : ''}>${own.map((x) => `<option value="${esc(x)}" ${x === d.channel ? 'selected' : ''}>${esc(netName(x))}</option>`).join('')}</select>${alsoOn(d, nets, instagram)}`)}
    ${whenGroup(d, 'tp', videoProject)}
    ${group('Texte', '<p class="muted small-text">Le texte du post et son image se règlent en <button class="link-btn" data-tp-tab="text">Édition</button>.</p>')}
    ${howBox(d.auto, route(p, d, 0))}
    ${phoneBox(d)}
    ${d.status === 'ready' && d.error ? `<p class="hint warn-text">${icon('alert', 13)} Envoi automatique arrêté : ${esc(d.error)}</p>` : ''}
    ${checksGroup(textChecks(d.channel, text, d))}
  </div>`;
}

/** Les remarques d'Iris épinglées à côté de l'aperçu (maquette) : les points à revoir, trois au plus. */
export const irisPins = (list: Check[], more: string) => {
  const ko = list.filter((c) => !c.ok);
  if (!ko.length) return '';
  return `<div class="ed-pins" aria-label="Remarques d’Iris">${ko.slice(0, 3).map((c) => `<div class="ed-pin"><i></i><div class="pin-b">
      <nakiros-iris bare still style="width:22px"></nakiros-iris><span><b>${esc(c.label)}</b> · ${esc(c.text)}</span>
      ${c.go ? `<button class="small" ${c.go}>Voir</button>` : ''}</div></div>`).join('')}
    ${ko.length > 3 ? `<button class="link-btn ed-pins-more" ${more}>+${ko.length - 3} dans Publication</button>` : ''}</div>`;
};
