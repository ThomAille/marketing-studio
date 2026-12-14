/*
 * Le rendu d'un écran de vidéo (1080 × 1920) : le visuel de la scène en fond, puis les éléments libres du
 * style posés en % de l'écran. Dans l'app, ce rendu vit dans le moteur vidéo (Remotion) : le même code
 * sert à l'aperçu de l'Atelier et à la vidéo montée. Ici, c'est du HTML et des animations CSS.
 */
(function () {
  const W = 1080, H = 1920;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let n = 0;
  const uid = () => `e${Date.now().toString(36)}${(n++).toString(36)}`;

  /** Une couleur de la charte par son nom (vive, accent, encre, papier, sombre, blanc), ou #rrggbb. */
  const col = (name, b) => (name === 'blanc' ? '#ffffff' : b[name] || name || b.encre);
  const FONT = (f, b) => `'${f === 'titre' ? b.titre : b.texte}', Geist, system-ui, sans-serif`;
  const grain = (alpha) =>
    `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .35 0 0 0 0 .28 0 0 0 0 .2 0 0 0 ${alpha} 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`)}')`;

  // ---------------------------------------------------------------- formes
  const SHAPES = {
    scotch: { label: 'Scotch', fit: 'none', svg: (c) => `<path d="M3 6 L97 0 L94 16 L100 30 L95 46 L100 62 L95 78 L99 92 L97 100 L2 95 L5 80 L0 66 L5 50 L0 36 L4 20 L0 10 Z" fill="${c}" opacity=".78"/>` },
    carte: { label: 'Carte', fit: 'none', svg: (c) => `<rect width="100" height="100" rx="2.5" fill="${c}"/>` },
    rond: { label: 'Rond', fit: 'none', svg: (c) => `<ellipse cx="50" cy="50" rx="50" ry="50" fill="${c}"/>` },
    etoile: { label: 'Étoile', fit: 'meet', svg: (c) => `<path d="M50 6 L61 37 L94 38 L68 58 L78 91 L50 72 L22 91 L32 58 L6 38 L39 37 Z" fill="${c}" stroke="${c}" stroke-width="5" stroke-linejoin="round"/>` },
    fleche: { label: 'Flèche dessinée', fit: 'meet', svg: (c) => `<path d="M90 86 C 64 84, 34 66, 18 22" fill="none" stroke="${c}" stroke-width="5.5" stroke-linecap="round"/><path d="M8 38 L17 19 L35 28" fill="none" stroke="${c}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>` },
    bulle: { label: 'Bulle', fit: 'none', svg: (c) => `<path d="M10 4 H90 Q97 4 97 11 V64 Q97 71 90 71 H42 L22 96 L27 71 H10 Q3 71 3 64 V11 Q3 4 10 4 Z" fill="${c}"/>` },
    coeur: { label: 'Cœur', fit: 'meet', svg: (c) => `<path d="M50 88 C 20 66, 4 46, 14 27 C 22 11, 42 11, 50 29 C 58 11, 78 11, 86 27 C 96 46, 80 66, 50 88 Z" fill="${c}"/>` },
  };

  // ---------------------------------------------------------------- mot en valeur
  /** Les façons de mettre un mot en valeur (*mot* dans le texte). */
  const MARKS = { couleur: 'Couleur', surligne: 'Surligné', souligne: 'Souligné à la main', entoure: 'Entouré' };
  const UNDER = '<svg class="mk-u" viewBox="0 0 300 24" preserveAspectRatio="none" aria-hidden="true"><path d="M5 15 C 60 7, 150 21, 295 8" pathLength="1"/></svg>';
  const CIRCLE = '<svg class="mk-o" viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true"><path d="M104 9 C 34 4, 4 30, 9 56 C 15 90, 168 97, 192 58 C 206 30, 160 6, 88 14" pathLength="1"/></svg>';

  function markHtml(inner, m, b, delay) {
    const style = m?.style || 'couleur';
    const c = col(m?.color || 'vive', b);
    const font = m?.font === 'titre' ? `font-family:${FONT('titre', b)};font-size:1.32em;font-weight:700;line-height:1;` : '';
    const deco = style === 'souligne' ? UNDER : style === 'entoure' ? CIRCLE : '';
    return `<mark class="mk mk-${style}" style="--hi:${c};--dd:${delay}s;${font}">${inner}${deco}</mark>`;
  }

  /**
   * Le texte d'un élément : `*mot*` mis en valeur, retours à la ligne gardés. Avec l'apparition « mot à
   * mot », chaque mot (ou mot en valeur) a son délai.
   */
  function rich(text, e, b, base, perWord) {
    const parts = String(text ?? '').trim().split('*');
    const units = [];
    parts.forEach((p, i) => {
      if (i % 2) units.push({ mark: true, text: p });
      else p.split(/(\s+)/).forEach((w) => w && units.push({ mark: false, text: w }));
    });
    let k = 0;
    const html = units
      .map((u) => {
        if (!u.mark && /^\s+$/.test(u.text)) return u.text.includes('\n') ? '<br>' : ' ';
        const d = base + (perWord ? k++ * 0.11 : 0);
        const inner = esc(u.text);
        const body = u.mark ? markHtml(inner, e.mark, b, d + (perWord ? 0.25 : 0.45)) : inner;
        return perWord ? `<span class="w" style="--d:${d.toFixed(2)}s">${body}</span>` : body;
      })
      .join('');
    return html;
  }

  // ---------------------------------------------------------------- éléments
  function place(e, b) {
    let s = `left:${e.x}%;top:${e.y}%;width:${e.w}%;`;
    if (e.h != null) s += `height:${e.h}%;`;
    if (e.rot) s += `transform:rotate(${e.rot}deg);`;
    if (e.type === 'text') {
      s += `font-family:${FONT(e.font, b)};font-size:${e.size}px;font-weight:${e.weight ?? 700};color:${col(e.color, b)};`;
      s += `text-align:${e.align || 'left'};line-height:${e.lh ?? 1.2};`;
      if (e.upper) s += 'text-transform:uppercase;';
    }
    if (e.shadow) s += 'filter:drop-shadow(0 16px 26px rgb(30 20 10 / .32));';
    return s;
  }

  /** Le fond d'un texte : aucun, contour (texte cerné), carte, pastille, bandeau, surligné. */
  const BGS = { aucun: 'Aucun', contour: 'Contour', carte: 'Carte', pastille: 'Pastille', bandeau: 'Bandeau', surligne: 'Surligné' };
  function bgStyle(e, b) {
    const bg = e.bg?.style;
    if (!bg) return '';
    const c = col(e.bg.color || 'papier', b);
    switch (bg) {
      case 'contour': return `-webkit-text-stroke:.13em ${c};paint-order:stroke fill;`;
      case 'carte': return `display:block;background:${c};padding:.55em .75em .6em;border-radius:.42em;box-shadow:0 .2em .7em rgb(0 0 0 / .22);`;
      case 'pastille': return `display:inline-block;background:${c};padding:.2em .75em .26em;border-radius:999px;`;
      case 'bandeau': return `display:block;background:${c};padding:.3em .5em .34em;`;
      case 'surligne': return `background:linear-gradient(transparent 50%, ${c} 50%, ${c} 92%, transparent 92%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .12em;`;
      default: return '';
    }
  }

  /** Le texte qu'affiche un élément : celui de la vidéo pour son rôle, sinon son propre texte. */
  const PLACEHOLDER = { accroche: 'Ton accroche', texte: 'Le texte de la scène', numero: '1', 'titre-fin': 'Titre', 'lignes-fin': 'Une ligne', compte: '@compte' };
  const textOf = (e, content) => {
    const v = content[e.role];
    if (Array.isArray(v)) return v.join('\n');
    return v ?? e.text ?? PLACEHOLDER[e.role] ?? '';
  };

  function el(e, b, ctx, i) {
    const base = 0.2 + i * 0.18;
    const anim = ctx.play && e.anim && e.anim.effect !== 'aucune' ? e.anim : null;
    const perWord = !!anim && anim.by === 'mot';
    const cls = `el el-${e.type}${anim && !perWord ? ` an an-${anim.effect}` : ''}${perWord ? ` by-mot an-${anim.effect}` : ''}`;
    const attrs = `class="${cls}" data-el="${e.id}" style="${place(e, b)}--d:${base.toFixed(2)}s"`;
    if (e.type === 'text') {
      const editing = ctx.editing === e.id;
      const body = editing ? esc(textOf(e, ctx.content)) : rich(textOf(e, ctx.content), e, b, base, perWord);
      return `<div ${attrs}><span class="tx" style="${bgStyle(e, b)}" ${editing ? 'contenteditable="true" spellcheck="false"' : ''}>${body}</span></div>`;
    }
    if (e.type === 'image') {
      const url = e.role === 'logo' ? ctx.src('@logo') : ctx.src(ctx.content.image);
      const veil = e.veil ? `<span class="veil" style="background:linear-gradient(to top, rgb(20 30 26 / ${e.veil}) 0%, transparent 70%)"></span>` : '';
      return `<div ${attrs}><div class="im"><img src="${url}" alt="" style="object-fit:${e.role === 'logo' ? 'contain' : 'cover'}">${veil}</div></div>`;
    }
    if (e.type === 'shape') {
      const s = SHAPES[e.kind] || SHAPES.rond;
      return `<div ${attrs}><svg viewBox="0 0 100 100" preserveAspectRatio="${s.fit === 'none' ? 'none' : 'xMidYMid meet'}">${s.svg(col(e.color, b))}</svg></div>`;
    }
    return '';
  }

  /**
   * Un écran. o : { elements, content (textes par rôle, image), bg (url du visuel, ou couleur de la charte
   * pour l'écran de fin), b (charte), k (échelle), play (lance les apparitions), editing, cls, src }.
   */
  function screen(o) {
    const b = o.b;
    const k = o.k ?? 0.2;
    const back = o.bgColor
      ? `<div class="vbg" style="background:${grain(0.12)}, ${col(o.bgColor, b)}"></div>`
      : `<div class="vbg"><img class="blur" src="${o.bg}" alt=""><img class="pic ${o.play ? 'kb' : ''}" src="${o.bg}" alt=""></div>`;
    const body = o.elements.map((e, i) => el(e, b, o, i)).join('');
    const safe = o.safe ? '<div class="safe top"></div><div class="safe bottom"></div>' : '';
    const grid = o.grid ? '<div class="cropmask"></div><div class="crop34"><span>Grille du profil (3:4)</span></div><div class="crop11"><span>Ancienne grille (1:1)</span></div>' : '';
    return `<div class="vs-wrap ${o.cls || ''}" style="width:${Math.round(W * k)}px;height:${Math.round(H * k)}px"><div class="vs ${o.play ? 'playing' : ''}" style="width:${W}px;height:${H}px;transform:scale(${k});font-family:${FONT('texte', b)}">${back}${body}${safe}${grid}</div></div>`;
  }

  window.R = { W, H, esc, clone, uid, col, FONT, SHAPES, MARKS, BGS, place, screen, textOf };
})();
