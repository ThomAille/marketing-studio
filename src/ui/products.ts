import type { Offer, Positioning, Product, Project, Strategy } from './api';
import { audienceName } from './audiences';
import { esc } from './format';
import { icon } from './icons';

/**
 * Offres et produits d'un projet : on ne parle pas de chacun de la même façon. Une offre (un service aux écoles,
 * une précommande pour les familles) a sa cible, son message, son prix et ce qu'on demande de faire ; elle range
 * ses produits (des livres, des gammes), qui précisent son message et son ton et ont leur dossier de la
 * médiathèque. Le reste du positionnement vaut pour la marque.
 */

const productsOf = (s: Strategy | null) => s?.positioning?.products ?? [];
const offersOf = (s: Strategy | null) => s?.positioning?.offers ?? [];

/** Nom d'un produit d'après son id (l'id lui-même si le positionnement ne le connaît pas). */
export const productName = (s: Strategy | null, id: string) => productsOf(s).find((x) => x.id === id)?.name || id;
/** Nom d'une offre d'après son id. */
export const offerName = (s: Strategy | null, id: string) => offersOf(s).find((x) => x.id === id)?.name || id;

/** « offre · produit » d'une idée ou d'une fiche : l'offre se déduit du produit quand elle n'est pas dite. */
export function offerLabel(s: Strategy | null, offer?: string | null, product?: string | null) {
  const of = offer || (product ? productsOf(s).find((x) => x.id === product)?.offer : null) || '';
  return [of ? offerName(s, of) : '', product ? productName(s, product) : ''].filter(Boolean).join(' · ');
}

/** Un jeu est lui-même le produit : la page ne propose un catalogue qu'aux autres (une marque perso peut vendre des livres). */
const sells = (p: Project) => p.kind !== 'jeu';

const row = (title: string, text: string, more = '') =>
  text ? `<div class="audience-say"><h5>${title}</h5><p>${esc(text)}</p>${more ? `<p class="muted">${esc(more)}</p>` : ''}</div>` : '';
const pills = (s: Strategy, ids: string[] | undefined) => (ids ?? []).map((id) => `<span class="pill">${esc(audienceName(s, id))}</span>`).join('');

function productCard(s: Strategy, project: Project, x: Product) {
  const folder = project.folders?.find((f) => f.id === x.folder);
  return `<article class="card audience">
    <header><h3>${esc(x.name || x.id)}</h3>${pills(s, x.audiences)}</header>
    ${x.what ? `<p>${esc(x.what)}</p>` : ''}
    ${row('Ce qu’on en dit', x.message, x.proof)}
    ${row('Son ton', x.tone)}
    ${x.doNotSay?.length ? row('À ne jamais dire', x.doNotSay.join(' · ')) : ''}
    <p class="muted product-foot">${icon('folder', 13)} ${folder ? `Visuels : dossier « ${esc(folder.name)} »` : 'Pas encore de dossier dans la médiathèque'}${x.link ? ` · <a href="${esc(x.link)}" data-link>Sa page</a>` : ''}</p>
  </article>`;
}

function offerCard(s: Strategy, project: Project, o: Offer) {
  const mine = productsOf(s).filter((x) => x.offer === o.id);
  return `<article class="card audience offer">
    <header><h3>${esc(o.name || o.id)}</h3>${pills(s, o.audiences)}${o.price ? `<span class="pill offer-price">${esc(o.price)}</span>` : ''}</header>
    ${o.what ? `<p>${esc(o.what)}</p>` : ''}
    <div class="offer-says">
      ${row('Ce qu’on en dit', o.message, o.proof)}
      ${row('Ce qu’on demande', o.action)}
      ${row('Son ton', o.tone)}
      ${o.doNotSay?.length ? row('À ne jamais dire', o.doNotSay.join(' · ')) : ''}
    </div>
    ${o.link ? `<p class="muted product-foot">${icon('link', 13)} <a href="${esc(o.link)}" data-link>Sa page</a></p>` : ''}
    <div class="offer-products">
      <div class="audience-head"><h5>${mine.length ? `Ses produits (${mine.length})` : 'Pas encore de produit dans cette offre'}</h5>
        <button class="ghost small" data-build="product:${esc(o.id)}">${icon('plus', 13)} Ajouter un produit</button></div>
      ${mine.length ? `<div class="audiences many">${mine.map((x) => productCard(s, project, x)).join('')}</div>` : ''}
    </div>
  </article>`;
}

/** Les offres et produits dans la page Positionnement, et les boutons pour en ajouter avec Claude. */
export function productsBlock(s: Strategy, project: Project) {
  const offers = offersOf(s);
  const all = productsOf(s);
  if (!offers.length && !all.length && !sells(project)) return '';
  const loose = all.filter((x) => !x.offer || !offers.some((o) => o.id === x.offer));
  const title = offers.length ? `Offres (${offers.length})` : all.length ? `Produits (${all.length})` : 'Offres et produits';
  const hint = offers.length
    ? 'Chaque contenu parle d’une seule offre (et au plus d’un de ses produits), avec sa cible, son message, son prix et ce qu’on demande, ou de la marque.'
    : all.length
      ? 'Chaque contenu parle d’un seul produit, avec son message, son ton et ses visuels, ou de la marque. Tu proposes plusieurs offres (aux écoles, aux familles…) ? Ajoute-les : les produits s’y rangent.'
      : 'Tu proposes plusieurs offres (un service aux écoles, une précommande pour les familles…) ou vends plusieurs livres, gammes ou ateliers ? Chaque offre a sa cible, son message, son prix et ce qu’on demande ; chaque produit, son message, son ton et ses visuels.';
  return `<div class="audience-head"><h4>${title}</h4><span class="row">
      <button class="small" data-build="offer">${icon('plus', 14)} Ajouter une offre</button>
      ${offers.length ? '' : `<button class="small" data-build="product">${icon('plus', 14)} Ajouter un produit</button>`}</span></div>
    <p class="hint">${hint}</p>
    ${offers.length ? `<div class="audiences offers">${offers.map((o) => offerCard(s, project, o)).join('')}</div>` : ''}
    ${loose.length && offers.length ? `<div class="audience-head"><h4>Produits hors offre (${loose.length})</h4><button class="ghost small" data-build="product">${icon('plus', 14)} Ajouter un produit</button></div>` : ''}
    ${loose.length ? `<div class="audiences many">${loose.map((x) => productCard(s, project, x)).join('')}</div>` : ''}`;
}

/** Ce qu'une autre langue change dans les offres et les produits. */
export const productDiff = (p: Positioning, changes: (Partial<Product> & { id: string })[], offers: (Partial<Offer> & { id: string })[] = []) =>
  [
    ...offers.map((c) => ({ kind: 'Offre', name: c.name || p.offers?.find((x) => x.id === c.id)?.name || c.id, text: c.message || c.what || c.action || '' })),
    ...changes.map((c) => ({ kind: 'Produit', name: c.name || p.products?.find((x) => x.id === c.id)?.name || c.id, text: c.message || c.what || '' })),
  ]
    .map((c) => `<p><strong>${c.kind} ${esc(c.name)}</strong>${c.text ? ` : ${esc(c.text)}` : ''}</p>`)
    .join('');

const files = (project: Project) =>
  `Lis d'abord config/prompts/sections.md (\`offers\` et \`products\`), la fiche produit, config/games/${project.id}/media.json (\`folders\` et leurs notes) et config/games/${project.id}/strategy/positioning.json.`;

/** Message pour l'assistant : ajouter un produit au positionnement (dans une offre, si `section` est « product:<offre> »), sans refaire le reste. */
export function productPrompt(project: Project, s: Strategy, section = 'product') {
  const all = productsOf(s);
  const offer = section.startsWith('product:') ? offersOf(s).find((o) => o.id === section.slice('product:'.length)) : undefined;
  const free = (project.folders ?? []).filter((f) => !all.some((x) => x.folder === f.id)).map((f) => `« ${f.name} »`);
  const into = offer ? ` dans l'offre « ${offer.name} » (\`"offer": "${offer.id}"\`)` : '';
  const same = offer ? all.filter((x) => x.offer === offer.id) : all;
  return `Ajoute un produit${into} au positionnement de ${project.name} avec la méthode OpenClaudia product-marketing.${same.length ? ` Produits actuels${offer ? ' de cette offre' : ''}, à garder tels quels : ${same.map((x) => x.name || x.id).join(', ')}.` : ''}${free.length ? ` Dossiers de la médiathèque pas encore reliés à un produit : ${free.join(', ')} ; demande-moi lesquels en sont.` : ''} ${files(project)} Demande-moi ce qui rend ce produit différent des autres${offer ? ' de son offre' : ''}, à qui il parle et sur quel ton, si les documents ne le disent pas, puis ajoute-le au fichier sans changer le reste.`;
}

/** Message pour l'assistant : ajouter une offre, et y ranger les produits qui en font partie. */
export function offerPrompt(project: Project, s: Strategy) {
  const offers = offersOf(s);
  const loose = productsOf(s).filter((x) => !x.offer || !offers.some((o) => o.id === x.offer));
  return `Ajoute une offre au positionnement de ${project.name} avec la méthode OpenClaudia product-marketing.${offers.length ? ` Offres actuelles, à garder telles quelles : ${offers.map((o) => o.name || o.id).join(', ')}.` : ''}${loose.length ? ` Produits rangés dans aucune offre : ${loose.map((x) => x.name || x.id).join(', ')} ; demande-moi lesquels font partie de la nouvelle offre et range-les-y (\`offer\`).` : ''} ${files(project)} Demande-moi ce qu'on propose dans cette offre, à qui, à quel prix ou à quelles conditions, ce qu'on demande de faire et ce qui la distingue des autres, si les documents ne le disent pas, puis ajoute-la au fichier sans changer le reste.`;
}
