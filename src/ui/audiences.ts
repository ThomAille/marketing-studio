import type { Audience, Persona, Pillar, Positioning, Strategy } from './api';
import { esc } from './format';
import { icon } from './icons';

/**
 * Cibles d'un projet : une à quatre, la principale d'abord. Le projet peut parler à plusieurs publics ; chaque
 * contenu, lui, parle à une seule cible, celle de son pilier ou de sa fiche.
 */
export const MAX_AUDIENCES = 4;

const label = (a: Partial<Audience>) => a.name || a.persona?.name || 'Cible principale';
const audiencesOf = (s: Strategy | null) => s?.positioning?.audiences ?? [];

/** Nom d'une cible d'après son id (l'id lui-même si le positionnement ne la connaît pas). */
export function audienceName(s: Strategy | null, id: string) {
  const a = audiencesOf(s).find((x) => x.id === id);
  return a ? label(a) : id;
}

const list = (items?: string[]) => (items?.length ? `<ul>${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '<p class="muted">—</p>');

const portrait = (p: Persona) => `<p>${esc(p.description)}</p>
  <div class="grid2"><div><h5>Ce qui bloque</h5>${list(p.pains)}</div><div><h5>Ce que cette personne cherche</h5>${list(p.goals)}</div>
  <div><h5>Ses objections</h5>${list(p.objections)}</div><div><h5>Où la trouver</h5>${list(p.channels)}</div></div>`;

function card(a: Audience, i: number, many: boolean) {
  const persona = a.persona?.name ? a.persona : null;
  return `<article class="card audience">
    <header><h3>${esc(label(a))}</h3>${many && !i ? '<span class="pill">principale</span>' : ''}</header>
    ${a.who ? `<p>${esc(a.who)}</p>` : ''}
    ${a.situation ? `<p class="muted">${esc(a.situation)}</p>` : ''}
    ${a.message ? `<div class="audience-say"><h5>Ce qu’on lui dit</h5><p>${esc(a.message)}</p>${a.proof ? `<p class="muted">${esc(a.proof)}</p>` : ''}</div>` : ''}
    ${persona ? `<details ${many ? '' : 'open'}><summary>Portrait${a.name ? ` : ${esc(persona.name)}` : ''}</summary>${portrait(persona)}</details>` : ''}
  </article>`;
}

/** Les cibles dans la page Positionnement, et le bouton pour en ajouter une avec Claude. */
export function audiencesBlock(p: Positioning) {
  const all = p.audiences ?? [];
  const many = all.length > 1;
  const add = all.length < MAX_AUDIENCES ? `<button class="small" data-build="audience">${icon('plus', 14)} Ajouter une cible</button>` : '';
  return `<div class="audience-head"><h4>${many ? `Cibles (${all.length})` : 'Cible'}</h4>${add}</div>
    ${many ? '<p class="hint">Chaque contenu parle à une seule de ces cibles, avec ses mots et sa preuve.</p>' : ''}
    <div class="audiences ${many ? 'many' : ''}">${all.map((a, i) => card(a, i, many)).join('')}</div>`;
}

/** À qui parle un pilier (rien à dire quand le projet n'a qu'une cible). */
export function pillarAudiences(s: Strategy, p: Pillar) {
  if (audiencesOf(s).length < 2) return '';
  const names = p.audiences?.length ? p.audiences.map((id) => audienceName(s, id)) : ['toutes les cibles'];
  return `<p class="bar-desc formats">${icon('target', 12)} ${names.map((n) => `<span class="pill">${esc(n)}</span>`).join(' ')}</p>`;
}

/** Plusieurs cibles, mais des piliers qui n'en visent aucune en particulier ou qui en oublient une. */
export function coverageHint(s: Strategy) {
  const all = audiencesOf(s);
  const pillars = s.content?.pillars ?? [];
  if (all.length < 2 || !pillars.length) return '';
  if (!pillars.some((p) => p.audiences?.length))
    return `<p class="hint">Le projet a ${all.length} cibles, mais la stratégie ne dit pas encore quel pilier parle à laquelle : « Mettre à jour avec Claude » l’ajoute.</p>`;
  const forgotten = all.filter((a) => !pillars.some((p) => !p.audiences?.length || p.audiences.includes(a.id)));
  return forgotten.length
    ? `<p class="warn-text">Aucun pilier ne parle à : ${esc(forgotten.map(label).join(', '))}. « Mettre à jour avec Claude » rééquilibre la stratégie.</p>`
    : '';
}

/** Ce qu'une autre langue change dans les cibles. */
export function audienceDiff(p: Positioning, changes: (Partial<Audience> & { id: string })[]) {
  return changes
    .filter((c) => c.who || c.message)
    .map((c) => {
      const base = p.audiences.find((a) => a.id === c.id);
      const name = p.audiences.length > 1 || !base ? `Cible ${label({ ...base, ...c })}` : 'Cible';
      return `<p><strong>${esc(name)}</strong> : ${esc(c.who || c.message)}</p>${c.who && c.situation ? `<p class="muted">${esc(c.situation)}</p>` : ''}`;
    })
    .join('');
}
