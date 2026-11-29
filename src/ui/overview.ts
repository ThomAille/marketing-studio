import type { Project, Strategy } from './api';
import { NETWORKS } from './api';
import { dateTime, esc, hookHtml, languageLabel, shortDay } from './format';
import { icon, type IconName } from './icons';
import { initials } from './shell';

const METHODS: { section: string; page: string; icon: IconName; title: string; skill: string; text: string }[] = [
  { section: 'positioning', page: 'positioning', icon: 'target', title: 'Positionnement', skill: 'product-marketing', text: 'Ce qui rend le jeu unique, pour qui, et les 3 promesses avec leurs preuves.' },
  { section: 'content', page: 'content', icon: 'megaphone', title: 'Stratégie de contenu', skill: 'content-calendar', text: 'Piliers, règle 80/20, jours thématiques et fréquence par réseau : ce que l’app publie.' },
  { section: 'ideas', page: 'calendar', icon: 'calendarRange', title: 'Calendrier et idées', skill: 'content-calendar', text: 'La réserve d’idées par pilier et ce qu’on peut recycler.' },
  { section: 'launch', page: 'launch', icon: 'rocket', title: 'Lancement', skill: 'launch-strategy', text: 'Le type de lancement, le plan semaine par semaine et les chiffres à suivre.' },
  { section: 'growth', page: 'growth', icon: 'trending', title: 'Croissance', skill: 'growth-strategy', text: 'La métrique principale, l’entonnoir AARRR et les expériences à tenter.' },
  { section: 'review', page: 'review', icon: 'chart', title: 'Bilan', skill: 'content-calendar', text: 'Régularité, piliers couverts, ce qui marche et ce qu’on change.' },
];

export function overviewPage(p: Project, s: Strategy | null) {
  const lead = s?.positioning?.statement || p.product?.split('\n').find((l) => l.trim() && !l.startsWith('#'))?.replace(/\*\*/g, '') || '';
  const built = METHODS.filter((m) => p.sections.includes(m.section)).length;
  const networks = NETWORKS.filter((n) => p.platforms.includes(n.id));
  const socials = NETWORKS.map((n) => ({ n, s: p.socials.find((x) => x.platform === n.id) }));
  return `<div class="page" style="--project:${esc(p.color)}">
    <section class="card hero">
      <div class="hero-top">
        <div class="hero-mark">${esc(initials(p.name))}</div>
        <div><p class="eyebrow">${p.status === 'sorti' ? 'Sorti' : p.status === 'beta' ? 'Beta' : 'En développement'} · vidéos en ${languageLabel(p.language)}${p.active ? '' : ' · en pause'}</p>
          <h1>${esc(p.name)}</h1></div>
      </div>
      ${lead ? `<p class="lead">${esc(lead)}</p>` : '<p class="lead muted">Construis le positionnement avec OpenClaudia pour résumer le jeu ici.</p>'}
    </section>

    <div class="kpis">
      <div class="card kpi"><span>À venir</span><strong>${p.queued} vidéos</strong><small>${p.until ? `réserve jusqu’au ${esc(shortDay(p.until))}` : 'réserve vide'}</small></div>
      <div class="card kpi"><span>Publiées (30 j)</span><strong>${p.published30d}</strong><small>${esc(p.rhythm)}</small></div>
      <div class="card kpi"><span>Prochaine vidéo</span>${p.next ? `<strong style="font-size:14px">${hookHtml(p.next.hook)}</strong><small>${esc(dateTime(p.next.slot))}</small>` : '<strong>—</strong><small>rien de prévu</small>'}</div>
      <div class="card kpi"><span>Réseaux</span><strong>${networks.length}</strong><small>${networks.map((n) => esc(n.label)).join(' · ') || 'aucun'}</small></div>
    </div>

    <div class="block-title"><span>Méthodes OpenClaudia · ${built} / ${METHODS.length} construites</span></div>
    <div class="method-grid">${METHODS.map((m) => {
      const done = p.sections.includes(m.section);
      return `<button class="card method" data-page="${m.page}">
        <span class="m-top"><h3>${icon(m.icon, 16)} ${m.title}</h3>${done ? `<span class="status-built">${icon('ok', 13)} construite</span>` : `<span class="status-todo">${icon('circle', 13)} à construire</span>`}</span>
        <p>${m.text}</p><code>${m.skill}</code>
      </button>`;
    }).join('')}</div>

    <div class="two-cols">
      <section class="card block">
        <div class="block-title"><span>Comptes sur les réseaux</span><button class="ghost small" data-page="socials">Modifier</button></div>
        <div class="link-list">${socials.map(({ n, s }) => `<div class="link-row"><span class="net">${esc(n.label)}</span>${s ? (s.url ? `<a href="${esc(s.url)}" data-link>${esc(s.profile)}</a>` : `<span class="val">${esc(s.profile)}</span>`) : '<span class="muted">non renseigné</span>'}${p.platforms.includes(n.id) ? '' : ' <span class="pill">inactif</span>'}</div>`).join('')}</div>
      </section>
      <section class="card block">
        <div class="block-title"><span>Sites</span><button class="ghost small" data-page="sites">Modifier</button></div>
        <div class="link-list">${p.sites.map((s) => `<div class="link-row"><span class="net">${esc(s.label)}</span><a href="${esc(s.url)}" data-link>${esc(s.url.replace(/^https?:\/\//, ''))}</a></div>`).join('') || '<p class="muted">Aucun site.</p>'}</div>
      </section>
    </div>
  </div>`;
}
