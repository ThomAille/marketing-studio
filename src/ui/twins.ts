// Un post sur plusieurs réseaux (un brouillon chacun, liés : même visuel, même heure, validés ensemble),
// et ses images envoyées sur le téléphone quand on le publie soi-même. Partagé par les éditeurs de posts.
import { api, type Twin } from './api';
import { esc } from './format';
import { icon } from './icons';
import { netName } from './posts';
import { toast } from './state';

type Post = { gameId: string; id: string; channel: string; format: string; status: string; auto: boolean; twins: Twin[]; phone: string | null; phoneError: string | null; image?: string | null };

/** « · validé aussi pour Instagram » : les autres réseaux du post, validés avec lui. */
export const alsoValidated = (d: { twins: Twin[] }) => {
  const nets = d.twins.filter((t) => t.status !== 'done').map((t) => netName(t.channel));
  return nets.length ? ` · validé aussi pour ${nets.join(', ')}` : '';
};

/** Les réseaux qu'un autre brouillon du post occupe déjà : celui-ci ne peut pas y passer. */
export const takenBy = (d: Post) => new Set(d.twins.map((t) => t.channel));

/** « Aussi sur » : les autres réseaux du projet où ce post peut partir ; ceux où il part déjà s'ouvrent. */
export function alsoOn(d: Post, nets: string[], note = '') {
  const others = nets.filter((n) => n !== d.channel);
  if (!others.length && !d.twins.length) return note ? `<p class="muted small-text">${esc(note)}</p>` : '';
  const done = d.status === 'done';
  const chips = [...new Set([...others, ...d.twins.map((t) => t.channel)])]
    .map((n) => {
      const twin = d.twins.find((t) => t.channel === n);
      if (twin)
        return `<button class="twin-chip on" data-open-post="${esc(`${d.gameId}|${twin.id}`)}" title="Ouvre son brouillon : sa légende, sa publication">${icon('check', 12)} ${esc(netName(n))}${twin.status === 'done' ? ' · publié' : ''}</button>`;
      return `<button class="twin-chip" data-twin-add="${esc(n)}" ${done ? 'disabled' : ''} title="Le post part aussi sur ${esc(netName(n))}">${icon('plus', 12)} ${esc(netName(n))}</button>`;
    })
    .join('');
  const shared = d.format === 'text' ? 'même image, même heure' : 'même visuel, même heure';
  const how = d.twins.length
    ? `Un brouillon par réseau : ${shared}, validés ensemble. Chacun garde son ${d.format === 'text' ? 'texte' : 'sa légende'} et se publie sur son réseau.`
    : `Ajoute un réseau : le post y part aussi (${shared}), avec ${d.format === 'text' ? 'son texte' : 'sa légende'} à adapter.`;
  return `<div class="twins"><span class="hint">Aussi sur</span>${chips}</div>
    <p class="muted small-text">${esc(how)}${note ? ` ${esc(note)}` : ''}</p>`;
}

/** Ajoute un réseau au post ; `after` recharge l'éditeur. */
export async function addTwin(d: Post, network: string, after: () => Promise<unknown>) {
  try {
    await api.postAddNetwork(d.gameId, d.id, network);
    toast(`Il part aussi sur ${netName(network)} : relis ${d.format === 'text' ? 'son texte' : 'sa légende'} dans son brouillon`);
    await after();
  } catch (e) {
    toast(String(e), 'error');
  }
}

const hasVisual = (d: Post) => d.format !== 'text' || !!d.image;

/** Publié à la main : ses images arrivent dans Photos le jour venu, ou tout de suite avec le bouton. */
export function phoneBox(d: Post) {
  if (d.auto || d.status === 'done' || !hasVisual(d)) return '';
  const what = d.format === 'story' ? 'ses écrans' : d.format === 'carousel' ? 'ses images' : 'son image';
  const line = d.phone
    ? `${icon('ok', 13)} Sur ton téléphone : ${esc(d.phone)}`
    : d.phoneError
      ? `${icon('alert', 13)} Pas envoyé sur le téléphone : ${esc(d.phoneError)}`
      : `${icon('phone', 13)} ${d.status === 'ready' ? 'Le jour venu' : 'Une fois validé, le jour venu'}, ${what} arrive${d.format === 'image' || d.format === 'text' ? '' : 'nt'} dans Photos sur ton téléphone (album « Marketing Studio »)${d.format === 'carousel' ? ', la première en tête quand tu choisis les photos' : ''}.`;
  return `<div class="phone-box"><p class="hint ${d.phoneError ? 'warn-text' : ''}">${line}</p>
    <button class="small" data-phone-send>${icon('phone', 13)} ${d.phone ? 'Renvoyer sur le téléphone' : 'Envoyer sur le téléphone maintenant'}</button></div>`;
}

/** Le bouton « Envoyer sur le téléphone » ; `after` recharge l'éditeur. */
export async function sendToPhone(d: Post, button: HTMLButtonElement | null, after: () => Promise<unknown>) {
  if (button) button.disabled = true;
  try {
    const place = await api.postToPhone(d.gameId, d.id);
    toast(`Sur ton téléphone : ${place}`);
  } catch (e) {
    toast(String(e), 'error');
  }
  await after();
}
