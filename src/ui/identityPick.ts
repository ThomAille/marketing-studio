import type { MediaItem, Project } from './api';
import type { Charter, EndSlot, Look } from './identityView';
import { openPicker, type PickOptions } from './mediaPicker';

/** Les visuels choisis dans la page Identité (logo, fond de fin, couleurs, références, fonds), dans la fenêtre Médiathèque. */

type Opts = Pick<PickOptions, 'target' | 'use' | 'none' | 'first' | 'many'> & { current?: string | null | string[]; onPick?: (image: string) => void };

/** Un visuel décrit par Iris : l'identité garde son id, qu'un fichier en attente n'a pas encore. */
export const pickVisual = (p: Project, o: Opts) =>
  openPicker({
    ...o,
    project: p.id,
    kind: 'image',
    described: true,
    current: Array.isArray(o.current) ? o.current : o.current ? [o.current] : [],
    onPick: o.onPick && ((x) => o.onPick!(x.key)),
  });

/** Les logos et les éléments graphiques d'abord. */
const graphic = (m: MediaItem) => m.endCard || m.kind === 'asset' || m.kind === 'marketing';
/** Autant que le moteur en garde (identity/charter.rs › MAX_REFS). */
const MAX_REFS = 8;

type Host = { look: Look; charter: Charter; change: (m: (l: Look) => void) => void; charterChange: (m: (c: Charter) => void) => void; palette: (image: string) => void };

export function pickFor(p: Project, what: EndSlot | 'palette' | 'refs', h: Host) {
  if (what === 'palette')
    return pickVisual(p, { target: 'les couleurs du projet', use: 'Tirer les couleurs de cette image', first: graphic, onPick: h.palette });
  if (what === 'refs') {
    let refs = [...h.charter.style.refs];
    return pickVisual(p, {
      target: 'le style des visuels', use: 'Ajouter', current: refs,
      many: {
        max: MAX_REFS,
        toggle: (id) => {
          refs = refs.includes(id) ? refs.filter((x) => x !== id) : refs.length < MAX_REFS ? [...refs, id] : refs;
          h.charterChange((c) => void (c.style.refs = [...refs]));
          return refs;
        },
      },
    });
  }
  const logo = what === 'icon';
  return pickVisual(p, {
    target: logo ? 'le logo' : 'le fond de l’écran de fin',
    use: logo ? 'En faire le logo' : 'Mettre en fond',
    current: h.look[what],
    first: logo ? graphic : undefined,
    none: { label: logo ? 'Sans logo' : 'Sans fond', run: () => h.change((l) => void (l[what] = null)) },
    onPick: (id) => h.change((l) => void (l[what] = id)),
  });
}
