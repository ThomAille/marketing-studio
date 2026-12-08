/*
 * Données de la maquette de la médiathèque : un projet de livres jeunesse, ses dossiers (un par livre) et
 * ses visuels. Les images sont des illustrations dessinées en SVG, aux vrais formats (couverture en portrait,
 * double page en paysage, clip vertical), pour juger la grille.
 */
(function () {
  const PAL = {
    lou: { sky: ['#f8dcae', '#f1b47a'], sun: '#fff4da', far: '#d39352', mid: '#ad5a2e', near: '#6f3b20', trees: ['#d9682b', '#eaa63c', '#b8401f', '#8a9a3c'], hero: '#f2c230', title: '#3b1f12', band: '#fff8ea' },
    noel: { sky: ['#1c2a4d', '#465b92'], sun: '#f6f1e2', far: '#dfe6f0', mid: '#cdd6e4', near: '#ffffff', trees: ['#2f6b4f', '#24563f', '#3f7d5c'], hero: '#c8342f', title: '#ffffff', band: 'none', snow: true },
    pim: { sky: ['#c4e6f3', '#8ac6e2'], sun: '#ffe7a3', far: '#78b9d6', mid: '#3d8fb8', near: '#ead5a5', trees: ['#2f8f6b', '#3aa37a'], hero: '#e2603a', title: '#123a52', band: '#ffffffd9', sea: true },
    phare: { sky: ['#f3d9d0', '#c9a9c6'], sun: '#fff', far: '#9db4c8', mid: '#6d8aa6', near: '#3f566e', trees: ['#57707f'], hero: '#f0b429', title: '#22313f', band: '#ffffffcc', sea: true },
  };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const hill = (r, w, h, y, amp, color) => {
    let d = `M0 ${h} L0 ${y.toFixed(1)}`;
    const n = 3 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const x1 = ((i + 0.5) * w) / n, x2 = ((i + 1) * w) / n;
      d += ` Q${x1.toFixed(1)} ${(y - amp * (0.3 + r())).toFixed(1)} ${x2.toFixed(1)} ${(y + (r() - 0.5) * amp * 0.6).toFixed(1)}`;
    }
    return `<path d="${d} L${w} ${h} Z" fill="${color}"/>`;
  };

  function tree(r, x, y, s, colors) {
    const c = colors[Math.floor(r() * colors.length)];
    if (r() < 0.5) return `<rect x="${x - s * 0.06}" y="${y - s * 0.4}" width="${s * 0.12}" height="${s * 0.4}" fill="#5b3a24"/><path d="M${x} ${y - s * 1.5} L${x + s * 0.45} ${y - s * 0.3} L${x - s * 0.45} ${y - s * 0.3} Z" fill="${c}"/>`;
    return `<rect x="${x - s * 0.06}" y="${y - s * 0.5}" width="${s * 0.12}" height="${s * 0.5}" fill="#5b3a24"/><circle cx="${x}" cy="${y - s * 0.85}" r="${s * 0.45}" fill="${c}"/>`;
  }

  /** Un petit personnage : manteau de la couleur du livre, bonnet rouge à Noël. */
  function hero(x, y, s, p) {
    const hat = p.snow ? `<path d="M${x - s * 0.2} ${y - s * 0.98} Q${x} ${y - s * 1.45} ${x + s * 0.22} ${y - s * 1.0} Z" fill="#d63a33"/><circle cx="${x + s * 0.24}" cy="${y - s * 1.02}" r="${s * 0.06}" fill="#fff"/>` : '';
    return `<ellipse cx="${x}" cy="${y + s * 0.02}" rx="${s * 0.32}" ry="${s * 0.06}" fill="#000" opacity=".15"/>
      <path d="M${x - s * 0.28} ${y} Q${x} ${y - s * 0.95} ${x + s * 0.28} ${y} Z" fill="${p.hero}"/>
      <circle cx="${x}" cy="${y - s * 0.78}" r="${s * 0.21}" fill="#f6d2b4"/>
      <circle cx="${x - s * 0.07}" cy="${y - s * 0.8}" r="${s * 0.025}" fill="#2b1d14"/><circle cx="${x + s * 0.07}" cy="${y - s * 0.8}" r="${s * 0.025}" fill="#2b1d14"/>
      <circle cx="${x - s * 0.12}" cy="${y - s * 0.72}" r="${s * 0.035}" fill="#f29b8f" opacity=".7"/><circle cx="${x + s * 0.12}" cy="${y - s * 0.72}" r="${s * 0.035}" fill="#f29b8f" opacity=".7"/>${hat}`;
  }

  function boat(x, y, s) {
    return `<path d="M${x - s * 0.6} ${y} L${x + s * 0.6} ${y} L${x + s * 0.42} ${y + s * 0.25} L${x - s * 0.42} ${y + s * 0.25} Z" fill="#8a4b2a"/>
      <rect x="${x - s * 0.02}" y="${y - s * 0.9}" width="${s * 0.04}" height="${s * 0.9}" fill="#5b3a24"/><path d="M${x + s * 0.03} ${y - s * 0.85} L${x + s * 0.5} ${y - s * 0.08} L${x + s * 0.03} ${y - s * 0.08} Z" fill="#fff"/>`;
  }

  /** Le décor d'un livre, en w × h ; `who` : le personnage est dans la scène. */
  function scene(p, r, w, h, who = true) {
    const id = `g${Math.floor(r() * 1e9)}`;
    let s = `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="1" stop-color="${p.sky[1]}"/></linearGradient></defs>
      <rect width="${w}" height="${h}" fill="url(#${id})"/>
      <circle cx="${w * (0.15 + r() * 0.7)}" cy="${h * (0.14 + r() * 0.16)}" r="${Math.min(w, h) * (0.07 + r() * 0.05)}" fill="${p.sun}" opacity=".95"/>`;
    s += hill(r, w, h, h * 0.55, h * 0.12, p.far) + hill(r, w, h, h * 0.68, h * 0.1, p.mid);
    if (p.sea) s += `<rect y="${h * 0.62}" width="${w}" height="${h * 0.38}" fill="${p.mid}"/>` + [0.68, 0.76, 0.85].map((k) => `<path d="M0 ${h * k} q${w / 16} -${h * 0.015} ${w / 8} 0 t${w / 8} 0 t${w / 8} 0 t${w / 8} 0 t${w / 8} 0 t${w / 8} 0 t${w / 8} 0 t${w / 8} 0" stroke="#fff" stroke-opacity=".45" stroke-width="${h * 0.006}" fill="none"/>`).join('') + boat(w * (0.25 + r() * 0.5), h * 0.7, Math.min(w, h) * 0.22);
    else {
      const n = 4 + Math.floor(r() * 5);
      for (let i = 0; i < n; i++) s += tree(r, w * (0.05 + r() * 0.9), h * (0.62 + r() * 0.12), Math.min(w, h) * (0.16 + r() * 0.12), p.trees);
    }
    s += hill(r, w, h, h * 0.84, h * 0.06, p.near);
    if (who) s += hero(w * (0.3 + r() * 0.4), h * 0.9, Math.min(w, h) * 0.32, p);
    if (p.snow) for (let i = 0; i < 70; i++) s += `<circle cx="${(r() * w).toFixed(1)}" cy="${(r() * h).toFixed(1)}" r="${(1 + r() * Math.min(w, h) * 0.008).toFixed(1)}" fill="#fff" opacity="${(0.5 + r() * 0.5).toFixed(2)}"/>`;
    return s;
  }

  const lines = (x, y, w, n, color) => Array.from({ length: n }, (_, i) => `<rect x="${x}" y="${y + i * 16}" width="${w * (i === n - 1 ? 0.6 : 1)}" height="7" rx="3.5" fill="${color}" opacity=".55"/>`).join('');

  function cover(p, r, w, h, title) {
    const band = p.band === 'none' ? '' : `<rect x="${w * 0.07}" y="${h * 0.05}" width="${w * 0.86}" height="${h * 0.2}" rx="${w * 0.04}" fill="${p.band}"/>`;
    const words = title.split(' ');
    const mid = Math.ceil(words.length / 2);
    const fs = w * 0.085;
    return scene(p, r, w, h) + band + `<text x="${w / 2}" y="${h * 0.135}" font-family="Georgia, serif" font-weight="700" font-size="${fs}" text-anchor="middle" fill="${p.title}">${words.slice(0, mid).join(' ')}</text>
      <text x="${w / 2}" y="${h * 0.135 + fs * 1.1}" font-family="Georgia, serif" font-weight="700" font-size="${fs}" text-anchor="middle" fill="${p.title}">${words.slice(mid).join(' ')}</text>`;
  }

  function spread(p, r, w, h) {
    const left = r() < 0.5;
    const tx = left ? w * 0.06 : w * 0.58;
    return scene(p, r, w, h) + `<rect x="${tx - 14}" y="${h * 0.1}" width="${w * 0.36 + 28}" height="${h * 0.24}" rx="12" fill="#fff" opacity=".82"/>${lines(tx, h * 0.1 + 18, w * 0.36, 4, '#3b3b3b')}
      <rect x="${w / 2 - 6}" width="12" height="${h}" fill="#000" opacity=".08"/><rect x="${w / 2 - 1}" width="2" height="${h}" fill="#000" opacity=".12"/>`;
  }

  /** Une photo : le livre posé sur une table, sur un plaid ou sur une table de salon du livre. */
  function photo(p, r, w, h, title, where) {
    const bg = where === 'salon' ? ['#6b4a3a', '#3e2a22'] : where === 'plaid' ? ['#d8c3a5', '#b89d7d'] : ['#8a5f40', '#5d3d27'];
    const id = `b${Math.floor(r() * 1e9)}`;
    const bw = Math.min(w, h) * 0.46, bh = bw * 1.3;
    const bx = w * (0.3 + r() * 0.2), by = h * (0.22 + r() * 0.12);
    const book = `<g transform="translate(${bx} ${by}) rotate(${(r() * 16 - 8).toFixed(1)})"><rect x="6" y="8" width="${bw}" height="${bh}" rx="4" fill="#000" opacity=".3"/><svg width="${bw}" height="${bh}" viewBox="0 0 300 390">${cover(p, r, 300, 390, title)}</svg><rect width="${bw}" height="${bh}" rx="3" fill="none" stroke="#000" stroke-opacity=".2"/></g>`;
    let extra = '';
    if (where === 'salon') extra = Array.from({ length: 9 }, (_, i) => `<rect x="${(i * w) / 9}" y="0" width="${w / 9 - 6}" height="${h * 0.18}" fill="${['#c8342f', '#2f6b4f', '#e9a23b', '#3d8fb8', '#8a4b2a'][i % 5]}" opacity=".75"/>`).join('');
    else if (where === 'plaid') extra = Array.from({ length: 14 }, (_, i) => `<rect x="${(i * w) / 7 - w}" y="-20" width="${w / 28}" height="${h * 2}" fill="#fff" opacity=".18" transform="rotate(-30)"/>`).join('');
    else extra = Array.from({ length: 8 }, (_, i) => `<path d="M0 ${(i + 0.5) * (h / 8)} q${w / 3} ${(r() - 0.5) * 14} ${w} 0" stroke="#000" stroke-opacity=".08" stroke-width="2" fill="none"/>`).join('');
    return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id})"/>${extra}${book}`;
  }

  const FOLDERS = [
    { id: 'lou', name: 'Lou et la forêt', pal: 'lou', note: 'Album jeunesse 3-6 ans, paru en 2024. Lou, une petite fille au ciré jaune, suit un renard dans la forêt en automne. Ton doux, couleurs chaudes ; le livre qui se vend le mieux en salon.' },
    { id: 'noel', name: 'Noël à la ferme', pal: 'noel', note: 'Nouveauté du 15 novembre 2026 : les animaux de la ferme préparent la fête sous la neige. À mettre en avant jusqu’au 24 décembre, idéal en cadeau.' },
    { id: 'pim', name: 'Le voyage de Pim', pal: 'pim', note: '' },
    { id: 'salons', name: 'Salons et dédicaces', pal: 'lou', note: 'Photos des salons du livre et des séances de dédicace (Montreuil, librairies de la région) : pour les posts « coulisses ».' },
    { id: 'phare', name: 'Le petit phare', pal: 'phare', note: 'Album en préparation, sortie au printemps 2027. Rien à montrer avant février.' },
  ];

  const V = [];
  let seed = 7;
  const add = (f, kind, ratio, desc, tags, o = {}) => V.push({ id: `v${V.length + 1}`, f, kind, ratio, desc, tags, used: o.used ?? 0, edited: !!o.edited, usable: o.usable !== false, waiting: !!o.waiting, where: o.where, pal: o.pal || (f && f !== 'salons' ? f : 'lou'), seed: (seed += 101), duration: o.duration, zones: o.zones ?? (kind === 'photo' ? 1 : 2) });

  add('lou', 'couverture', 0.75, 'Couverture de « Lou et la forêt » : Lou en ciré jaune au milieu des arbres d’automne, titre en haut sur un bandeau crème.', ['couverture'], { used: 4 });
  add('lou', 'double', 2, 'Double page : Lou suit le renard entre les chênes, feuilles orange qui tombent ; texte en haut à gauche.', ['renard', 'automne'], { used: 2 });
  add('lou', 'double', 2, 'Double page : Lou traverse le ruisseau sur des pierres, le renard l’attend sur l’autre rive.', ['renard']);
  add('lou', 'illustration', 0.8, 'Page seule : Lou ramasse des champignons au pied d’un grand pin.', ['automne'], { used: 1 });
  add('lou', 'photo', 1.33, 'Photo du livre posé sur une table en bois, à côté d’une tasse de chocolat chaud.', ['ambiance'], { where: 'table', used: 3 });
  add('lou', 'double', 2, 'Double page : la cabane du renard sous les racines, lumière du soir.', ['renard', 'soir']);
  add('lou', 'clip', 0.5625, 'Clip vertical : on feuillette le livre, de la couverture à la cabane du renard (14 s).', ['feuilletage'], { duration: 14, used: 1 });
  add('lou', 'illustration', 1.25, 'Vignette : le renard roux endormi dans les feuilles.', ['renard']);
  add('lou', 'double', 2, 'Double page de fin : Lou rentre à la maison, le renard la regarde partir depuis la colline.', ['fin', 'soir'], { edited: true });
  add('lou', 'photo', 0.8, 'Photo du livre ouvert sur un plaid, lumière douce de fenêtre.', ['ambiance'], { where: 'plaid' });
  add('lou', 'double', 2, 'Double page : orage dans la forêt, Lou s’abrite sous un grand chêne.', ['orage']);
  add('lou', 'illustration', 0.8, 'Page seule : portrait de Lou, sourire, capuche relevée.', ['personnage', 'lou'], { used: 2 });
  add('lou', 'double', 2, 'Double page : les animaux de la forêt se cachent derrière les troncs.', ['animaux']);
  add('lou', 'illustration', 1, 'Carré : feuilles d’automne et empreintes de renard, pour un fond de post.', ['fond']);

  add('noel', 'couverture', 0.75, 'Couverture de « Noël à la ferme » : la ferme sous la neige, un petit personnage au bonnet rouge, titre blanc.', ['couverture', 'noël'], { used: 3 });
  add('noel', 'double', 2, 'Double page : les animaux décorent le sapin dans la grange, guirlandes lumineuses.', ['sapin', 'noël'], { used: 1 });
  add('noel', 'double', 2, 'Double page : bataille de boules de neige devant la ferme.', ['neige']);
  add('noel', 'illustration', 0.8, 'Page seule : le personnage au bonnet rouge porte un cadeau plus gros que lui.', ['cadeau', 'personnage']);
  add('noel', 'photo', 1.33, 'Photo du livre au pied d’un sapin, à côté de paquets cadeaux.', ['cadeau', 'ambiance'], { where: 'table', used: 2 });
  add('noel', 'double', 2, 'Double page : la nuit de Noël, la neige tombe sur les toits.', ['nuit', 'neige']);
  add('noel', 'clip', 0.5625, 'Clip vertical : la couverture qui s’anime sous la neige (9 s).', ['animation'], { duration: 9 });
  add('noel', 'illustration', 1, 'Carré : flocons et bonnet rouge, pour un fond de story.', ['fond']);
  add('noel', 'double', 2, 'Double page : le repas de fête, tous les animaux autour de la table.', ['fête']);
  add('noel', 'photo', 0.8, 'Photo du livre emballé avec un ruban rouge.', ['cadeau'], { where: 'plaid' });

  add('pim', 'couverture', 0.75, 'Couverture du « Voyage de Pim » : un petit bateau à voile sur la mer, ciel clair.', ['couverture'], { used: 1 });
  add('pim', 'double', 2, 'Double page : Pim hisse la voile, des mouettes autour du bateau.', ['mer']);
  add('pim', 'double', 2, 'Double page : tempête, les vagues soulèvent le bateau.', ['tempête']);
  add('pim', 'illustration', 0.8, 'Page seule : Pim regarde l’horizon avec une longue-vue.', ['personnage']);
  add('pim', 'double', 2, 'Double page : arrivée sur l’île, le sable doré et les palmiers.', ['île']);
  add('pim', 'illustration', 1.25, 'Vignette : le bateau de Pim au coucher du soleil.', ['mer']);
  add('pim', 'photo', 1.33, 'Photo du livre sur une table, à côté d’un coquillage.', ['ambiance'], { where: 'table' });

  add('salons', 'photo', 1.5, 'Photo du stand au salon de Montreuil : les trois livres sur la table, affiche derrière.', ['salon', 'montreuil'], { where: 'salon', used: 2, pal: 'lou' });
  add('salons', 'photo', 1.33, 'Photo d’une séance de dédicace en librairie, pile de « Noël à la ferme ».', ['dédicace', 'librairie'], { where: 'salon', pal: 'noel', used: 1 });
  add('salons', 'photo', 0.75, 'Photo verticale du présentoir, « Lou et la forêt » en tête de gondole.', ['librairie'], { where: 'salon', pal: 'lou' });
  add('salons', 'photo', 1.5, 'Photo de la table de dédicace, stylos et marque-pages.', ['dédicace'], { where: 'salon', pal: 'pim' });
  add('salons', 'photo', 1.33, 'Photo d’enfants qui lisent « Le voyage de Pim » sur le stand.', ['salon', 'lecteurs'], { where: 'salon', pal: 'pim' });
  add('salons', 'photo', 1, 'Photo carrée des marque-pages offerts avec chaque livre.', ['goodies'], { where: 'salon', pal: 'noel' });

  add(null, 'photo', 1.33, 'Photo d’un atelier de lecture à la médiathèque, enfants assis en cercle.', ['atelier'], { where: 'salon', pal: 'pim' });
  add(null, 'photo', 0.8, 'Photo du bureau : crayons, carnet de croquis et aquarelles.', ['coulisses'], { where: 'table', pal: 'phare' });
  add(null, 'illustration', 1, 'Croquis de recherche pour un nouveau personnage, encore en noir et blanc.', ['croquis'], { pal: 'phare', usable: false });
  add(null, 'illustration', 1, '', [], { waiting: true, pal: 'pim' });
  add(null, 'photo', 1.33, '', [], { waiting: true, where: 'plaid', pal: 'noel' });

  const cache = new Map();
  /** L'image d'un visuel (data: SVG), mise en cache. */
  function src(v) {
    if (cache.has(v.id)) return cache.get(v.id);
    const r = rng(v.seed);
    const w = v.ratio >= 1 ? 600 : Math.round(600 * v.ratio), h = v.ratio >= 1 ? Math.round(600 / v.ratio) : 600;
    const p = PAL[v.pal];
    const title = (FOLDERS.find((f) => f.id === v.pal) || FOLDERS[0]).name;
    const body = v.kind === 'couverture' ? cover(p, r, w, h, title) : v.kind === 'double' ? spread(p, r, w, h) : v.kind === 'photo' ? photo(p, r, w, h, title, v.where) : scene(p, r, w, h, v.kind !== 'illustration' || r() < 0.7);
    const url = 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
    cache.set(v.id, url);
    return url;
  }

  /** Nouveaux fichiers (dépôt simulé) : ils arrivent dans le dossier ouvert. */
  function fresh(folder, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      add(folder, i === 0 ? 'photo' : 'double', i === 0 ? 1.33 : 2, '', [], { pal: folder && folder !== 'salons' ? folder : 'lou', where: 'plaid' });
      out.push(V[V.length - 1]);
    }
    return out;
  }

  window.MEDIA = { folders: FOLDERS, visuals: V, src, fresh, palettes: PAL };
})();
