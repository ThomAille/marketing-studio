import type { Positioning, Product, Project, Strategy } from './api';
import { audienceName } from './audiences';
import { esc } from './format';
import { icon } from './icons';

/**
 * Produits d'un projet (des livres, des gammes) : on ne parle pas de chacun de la même façon. Chacun a son message, sa
 * preuve, son ton et ses cibles, et son dossier de la médiathèque ; le reste du positionnement vaut pour la marque.
 */

const productsOf = (s: Strategy | null) => s?.positioning?.products ?? [];

/** Nom d'un produit d'après son id (l'id lui-même si le positionnement ne le connaît pas). */
export const productName = (s: Strategy | null, id: string) => productsOf(s).find((x) => x.id === id)?.name || id;

/** Un jeu est lui-même le produit : la page ne propose un catalogue qu'aux autres (une marque perso peut vendre des livres). */
const sells = (p: Project) => p.kind !== 'jeu';

function card(s: Strategy, project: Project, x: Product) {
  const folder = project.folders?.find((f) => f.id === x.folder);
  const row = (title: string, text: string, more = '') => (text ? `<div class="audience-say"><h5>${title}</h5><p>${esc(text)}</p>${more ? `<p class="muted">${esc(more)}</p>` : ''}</div>` : '');
  return `<article class="card audience">
    <header><h3>${esc(x.name || x.id)}</h3>${(x.audiences ?? []).map((id) => `<span class="pill">${esc(audienceName(s, id))}</span>`).join('')}</header>
    ${x.what ? `<p>${esc(x.what)}</p>` : ''}
    ${row('Ce qu’on en dit', x.message, x.proof)}
    ${row('Son ton', x.tone)}
    ${x.doNotSay?.length ? row('À ne jamais dire', x.doNotSay.join(' · ')) : ''}
    <p class="muted product-foot">${icon('folder', 13)} ${folder ? `Visuels : dossier « ${esc(folder.name)} »` : 'Pas encore de dossier dans la médiathèque'}${x.link ? ` · <a href="${esc(x.link)}" data-link>Sa page</a>` : ''}</p>
  </article>`;
}

/** Les produits dans la page Positionnement, et le bouton pour en ajouter un avec Claude. */
export function productsBlock(s: Strategy, project: Project) {
  const all = productsOf(s);
  if (!all.length && !sells(project)) return '';
  return `<div class="audience-head"><h4>Produits${all.length ? ` (${all.length})` : ''}</h4><button class="small" data-build="product">${icon('plus', 14)} Ajouter un produit</button></div>
    <p class="hint">${all.length
      ? 'Chaque contenu parle d’un seul produit, avec son message, son ton et ses visuels, ou de la marque.'
      : 'Tu vends plusieurs livres, gammes ou ateliers ? Chacun peut avoir son message, son ton, sa cible et ses visuels.'}</p>
    ${all.length ? `<div class="audiences many">${all.map((x) => card(s, project, x)).join('')}</div>` : ''}`;
}

/** Ce qu'une autre langue change dans les produits. */
export const productDiff = (p: Positioning, changes: (Partial<Product> & { id: string })[]) =>
  changes
    .map((c) => ({ name: c.name || p.products?.find((x) => x.id === c.id)?.name || c.id, text: c.message || c.what || '' }))
    .map((c) => `<p><strong>Produit ${esc(c.name)}</strong>${c.text ? ` : ${esc(c.text)}` : ''}</p>`)
    .join('');

/** Message pour l'assistant : ajouter un ou plusieurs produits au positionnement, sans refaire le reste. */
export function productPrompt(project: Project, s: Strategy) {
  const all = productsOf(s);
  const free = (project.folders ?? []).filter((f) => !all.some((x) => x.folder === f.id)).map((f) => `« ${f.name} »`);
  return `Ajoute un produit au positionnement de ${project.name} avec la méthode OpenClaudia product-marketing.${all.length ? ` Produits actuels, à garder tels quels : ${all.map((x) => x.name || x.id).join(', ')}.` : ''}${free.length ? ` Dossiers de la médiathèque pas encore reliés à un produit : ${free.join(', ')} ; demande-moi lesquels en sont.` : ''} Lis d'abord config/prompts/sections.md (\`products\`), la fiche produit, config/games/${project.id}/media.json (\`folders\` et leurs notes) et config/games/${project.id}/strategy/positioning.json. Demande-moi ce qui rend ce produit différent des autres, à qui il parle et sur quel ton, si les documents ne le disent pas, puis ajoute-le au fichier sans changer le reste.`;
}
