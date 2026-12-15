// Le Planning, vue Mois : le calendrier du mois en semaines entières, du lundi au dimanche. Chaque jour liste ses posts
// en une ligne (couleur du projet, heure, titre) ; le trait de gauche dit à qui revient le dernier geste
// (ambre : toi, violet : Iris, vert : fait). Un clic sur un post l'ouvre, un clic sur un jour montre sa semaine.
import type { Overview } from './api';
import { esc, todayIso } from './format';
import { icon } from './icons';
import { whoOf, type Chip } from './lanes';

const DOW = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const MONTH = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const DAY = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
/** Au-delà, un jour montre « + N autres » (ouvre sa semaine). */
const MAX = 4;

/** « Décembre 2026 » */
export const monthTitle = (first: string) => {
  const s = MONTH.format(at(first));
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** « En décembre » : l'étiquette de la barre du haut. */
export const monthSpanLabel = (first: string) => `En ${MONTH.format(at(first)).replace(/\s\d{4}$/, '')}`;

/** Les posts du mois lui-même (pas ceux des jours d'avant et d'après qui complètent les semaines). */
export const inMonth = (chips: Chip[], first: string) => chips.filter((c) => c.date.startsWith(first.slice(0, 7)));

export function monthView(ov: Overview, first: string, chips: Chip[]) {
  const today = todayIso(ov.now);
  const month = first.slice(0, 7);
  const cells = ov.days
    .map((d) => {
      const these = chips.filter((c) => c.date === d.date).sort((a, b) => a.time.localeCompare(b.time));
      const shown = these.slice(0, these.length > MAX ? MAX - 1 : MAX);
      const more = these.length - shown.length;
      const name = DAY.format(at(d.date));
      const cls = [!d.date.startsWith(month) && 'out', d.date === today && 'today', d.date < today && 'gone'].filter(Boolean).join(' ');
      return `<div class="mo-cell ${cls}">
        <button class="mo-num" data-week-of="${esc(d.date)}" title="Voir la semaine du ${esc(name)}" aria-label="${esc(name)} : voir sa semaine">${Number(d.date.slice(8))}${d.date === today ? '<em>aujourd’hui</em>' : ''}</button>
        ${shown
          .map((c) => `<button class="mc ${whoOf(c.tone)}" ${c.open} style="--project:${esc(c.color)}" title="${esc(`${c.time} · ${c.label} · ${c.tip}`)}"><i class="mc-dot"></i><b>${esc(c.time)}</b><span>${esc(c.label)}</span></button>`)
          .join('')}
        ${more ? `<button class="mo-more" data-week-of="${esc(d.date)}">+ ${more} autre${more > 1 ? 's' : ''}</button>` : ''}
      </div>`;
    })
    .join('');
  return `<div class="month">
      <div class="mo-head">${DOW.map((d) => `<span>${d}</span>`).join('')}</div>
      <div class="mo-grid">${cells}</div>
    </div>
    <p class="wk-foot">${icon('idea', 14)} Le point a la couleur du projet, le trait dit à qui revient le dernier geste : <span class="who-chip you">toi</span> <span class="who-chip iris">Iris</span> <span class="who-chip done">fait</span>. Clique un jour pour voir sa semaine.</p>`;
}
