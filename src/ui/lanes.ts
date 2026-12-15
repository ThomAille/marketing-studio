// Le Planning, vue Semaine : une ligne par projet, sept jours, aujourd'hui au milieu. Chaque post montre son visuel,
// son heure, ses réseaux et à qui revient le dernier geste (ambre : toi, violet : Iris, vert : fait).
import type { Draft, Item, Overview, Project } from './api';
import { FORMAT_CHIP } from './editorBar';
import { PLATFORM_LABEL, esc, fileUrl, plainHook, todayIso } from './format';
import { icon } from './icons';
import { cleanTitle, postStep } from './lexicon';
import { netName, postKey, postLine } from './posts';
import { projectMark, shortName } from './shell';
import { lineOf, netChip, toneOf, type Tone } from './week';

const SHORT: Record<string, string> = { tiktok: 'TT', instagram: 'IG', youtube: 'YT', x: 'X', facebook: 'FB', linkedin: 'LI', threads: 'TH', bluesky: 'BS' };
const DOW = new Intl.DateTimeFormat('fr-FR', { weekday: 'short' });
const NUM = new Intl.DateTimeFormat('fr-FR', { day: 'numeric' });
const MONTH = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
const noon = (iso: string) => new Date(`${iso}T12:00:00`);

/** Qui a le dernier geste : toi (à valider, à publier), Iris (programmé), fait, échec, ou rien encore. */
export const whoOf = (t: Tone | 'write') => (t === 'val' || t === 'hand' ? 'you' : t === 'prog' ? 'iris' : t === 'pub' ? 'done' : t === 'fail' ? 'fail' : t === 'write' ? 'write' : 'plan');

/** Un post du Planning : sa grande vignette (`html`, la Semaine) et de quoi l'écrire en une ligne (le Mois). */
export type Chip = { gameId: string; date: string; time: string; tone: Tone | 'write'; html: string; open: string; label: string; color: string; tip: string };

function videoChip(item: Item, nets: string[], past: boolean): Chip {
  const tone = toneOf(item);
  const img = fileUrl(item.poster ?? item.thumb);
  return {
    gameId: item.gameId, date: item.localDate ?? '', time: item.localTime ?? '', tone,
    open: `data-open="${esc(item.key)}"`, label: plainHook(item.hook), color: item.gameColor, tip: lineOf(item, tone),
    html: `<button class="pc ${whoOf(tone)} ${past ? 'past' : ''}" data-open="${esc(item.key)}" style="--project:${esc(item.gameColor)}" title="${esc(`${item.localTime ?? ''} · ${plainHook(item.hook)} · ${lineOf(item, tone)}`)}">
      ${img ? `<img class="pc-img" src="${img}" alt="" loading="lazy" />` : `<span class="pc-img">${icon('clapper', 13)}</span>`}
      <span class="pc-b"><span class="pc-t">${esc(item.localTime ?? '')}${item.locale ? ` · ${esc(item.locale.toUpperCase())}` : ''}</span><span class="pc-n">${esc(plainHook(item.hook))}</span>
        <span class="pc-nets">${nets.map((p) => netChip(item, p, tone)).join('')}</span><span class="pc-line">${esc(lineOf(item, tone))}</span></span>
    </button>`,
  };
}

function postChip(d: Draft, today: string): Chip {
  const line = postLine(d, today);
  const tone: Tone | 'write' = postStep(d) === 'brouillon' ? 'write' : (line.tone as Tone);
  const img = fileUrl(d.format === 'text' ? d.imageSrc : d.slides.find((s) => s.imageSrc)?.imageSrc ?? null);
  const past = !!d.localDate && d.localDate < today;
  return {
    gameId: d.gameId, date: d.localDate ?? '', time: d.localTime ?? '', tone,
    open: `data-open-post="${esc(postKey(d))}"`, label: cleanTitle(d.title, d.format), color: d.gameColor, tip: tone === 'write' ? 'Iris l’écrit' : line.text,
    html: `<button class="pc ${whoOf(tone)} ${past ? 'past' : ''}" data-open-post="${esc(postKey(d))}" style="--project:${esc(d.gameColor)}" title="${esc(`${d.localTime ?? ''} · ${cleanTitle(d.title, d.format)} · ${line.text}`)}">
      ${img ? `<img class="pc-img" src="${img}" alt="" loading="lazy" />` : `<span class="pc-img">${icon(FORMAT_CHIP[d.format]?.[0] ?? 'file', 13)}</span>`}
      <span class="pc-b"><span class="pc-t">${esc(d.localTime ?? '')}</span><span class="pc-n">${esc(cleanTitle(d.title, d.format))}</span>
        <span class="pc-nets"><span class="net t-${tone === 'write' ? 'plan' : tone}" title="${esc(`${netName(d.channel)} : ${line.text}`)}">${esc(SHORT[d.channel] ?? d.channel.slice(0, 2).toUpperCase())}</span></span>
        <span class="pc-line">${tone === 'write' ? 'Iris l’écrit' : esc(line.text)}</span></span>
    </button>`,
  };
}

/** Tous les posts des jours affichés (la semaine ou le mois) : vidéos de la file, posts texte, carrousels, images et stories. */
export function weekChips(ov: Overview, drafts: Draft[], netsOf: (i: Item) => string[]): Chip[] {
  const today = todayIso(ov.now);
  const dates = new Set(ov.days.map((d) => d.date));
  return [
    ...ov.days.flatMap((d) => d.items.map((i) => videoChip(i, netsOf(i), d.date < today))),
    ...drafts.filter((d) => d.post && d.localDate && dates.has(d.localDate)).map((d) => postChip(d, today)),
  ];
}

/** « Du 12 au 18 décembre » */
export function rangeTitle(ov: Overview) {
  const first = ov.days[0]?.date;
  const last = ov.days.at(-1)?.date;
  if (!first || !last) return '';
  const a = noon(first);
  const b = noon(last);
  return a.getMonth() === b.getMonth() ? `Du ${NUM.format(a)} au ${MONTH.format(b)}` : `Du ${MONTH.format(a)} au ${MONTH.format(b)}`;
}

/** La barre du haut : publiés, partent seuls, Iris écrit, ton geste, en échec. */
export function weekSummary(chips: Chip[], span = 'Sur ces 7 jours') {
  const count = (who: string) => chips.filter((c) => whoOf(c.tone) === who).length;
  const segs: [string, string, number, string][] = (
    [
      ['done', 'Publiés', count('done'), icon('check', 12)],
      ['iris', 'Partent seuls', count('iris'), '<span class="blob"></span>'],
      ['write', 'Iris écrit', count('write'), '<span class="blob"></span>'],
      ['you', 'Ton geste', count('you'), icon('hand', 12)],
      ['fail', 'En échec', count('fail'), icon('alert', 12)],
      ['plan', 'Prévus', count('plan'), icon('clock', 12)],
    ] as [string, string, number, string][]
  ).filter((s) => s[2]);
  return `<section class="wk-sum card">
    <div><p class="eyebrow">${esc(span)}</p><p class="wk-total"><b>${chips.length}</b> post${chips.length > 1 ? 's' : ''}</p></div>
    <div class="wk-grow">
      ${chips.length ? `<div class="wk-bar" role="img" aria-label="${esc(segs.map((s) => `${s[2]} ${s[1].toLowerCase()}`).join(', '))}">${segs.map(([k, , v]) => `<i class="${k}" style="flex:${v}"></i>`).join('')}</div>` : '<div class="wk-bar empty"></div>'}
      <div class="wk-legend">${segs.map(([k, l, v, ic]) => `<span class="who-chip ${k === 'write' ? 'iris' : k}">${ic}<b>${v}</b> ${l}</span>`).join('') || `<span class="muted">Rien de prévu ${span === 'Sur ces 7 jours' ? 'sur ces sept jours' : 'ce mois-ci'}.</span>`}</div>
    </div>
  </section>`;
}

/** La grille : une ligne par projet, une colonne par jour (aujourd'hui en surbrillance, sans marque de l'heure). */
export function lanesView(ov: Overview, projects: Project[], chips: Chip[]) {
  const today = todayIso(ov.now);
  const head = ov.days
    .map((d) => {
      const date = noon(d.date);
      return `<div class="ln-day ${d.date === today ? 'today' : ''} ${d.date < today ? 'gone' : ''}"><span>${esc(DOW.format(date))}</span><b>${esc(NUM.format(date))}</b>${d.date === today ? '<em>aujourd’hui</em>' : ''}</div>`;
    })
    .join('');
  const rows = projects
    .map((p) => {
      const nets = p.platforms.map((n) => SHORT[n] ?? PLATFORM_LABEL[n] ?? n).join(' · ');
      const cells = ov.days
        .map((d) => {
          const html = chips.filter((c) => c.gameId === p.id && c.date === d.date).sort((a, b) => a.time.localeCompare(b.time)).map((c) => c.html);
          return `<div class="ln-cell ${d.date === today ? 'today' : ''} ${d.date < today ? 'gone' : ''}">${html.join('')}</div>`;
        })
        .join('');
      return `<button class="ln-head" data-go-project="${esc(p.id)}" style="--project:${esc(p.color)}" title="Ouvrir ${esc(p.name)}"><span class="ln-pav ${p.logo ? 'has-logo' : ''}">${projectMark(p)}</span><span><b>${esc(shortName(p.name))}</b><small>${esc(nets)}</small></span></button>${cells}`;
    })
    .join('');
  return `<div class="lanes" style="--cols:${ov.days.length}"><div class="ln-corner"></div>${head}${rows || `<p class="ln-none">Aucun projet affiché.</p>`}</div>
    <p class="wk-foot">${icon('idea', 14)} Une pastille de réseau <span class="net t-prog">IG</span> part seule avec Iris, <span class="net t-hand">TT</span> demande ton geste, <span class="net t-pub">YT</span> est publiée. Clique un post pour l’ouvrir.</p>`;
}
