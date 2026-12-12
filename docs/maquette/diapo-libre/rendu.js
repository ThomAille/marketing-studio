/*
 * Le rendu d'une diapositive libre : une liste d'éléments (texte, image, forme, décor) posés en % de la
 * diapositive (1080 px de large), avec leur rotation et leur style. Le même rendu sert à la diapositive
 * qu'on retouche, aux vignettes, aux mises en page et à l'export : c'est du HTML, comme aujourd'hui.
 */
(function () {
  const W = 1080;
  const HEIGHTS = { '4:5': 1350, '1:1': 1080, '9:16': 1920 };
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  /** `**mot**` en couleur de mise en avant, retours à la ligne gardés : la même règle que l'app. */
  const rich = (s) => esc(String(s ?? '').trim()).split('**').map((p, i) => (i % 2 ? `<mark>${p}</mark>` : p)).join('').replace(/\n/g, '<br>');
  const clone = (x) => JSON.parse(JSON.stringify(x));
  let n = 0;
  const uid = () => `e${Date.now().toString(36)}${(n++).toString(36)}`;

  const lum = (hex) => {
    const h = String(hex).replace('#', '');
    if (h.length !== 6) return 0.5;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };

  // ---------------------------------------------------------------- couleurs et fonds
  /** Une couleur de la charte par son nom (vive, accent, encre, papier, sombre, blanc), ou #rrggbb. */
  const col = (name, b) => (name === 'blanc' ? '#ffffff' : b[name] || name || b.encre);

  /** Un grain de papier en SVG ; guillemets simples autour de l'adresse : le style vit dans un attribut entre guillemets doubles. */
  const grain = (alpha, tint) =>
    `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="260" height="260"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${tint} 0 0 0 0 ${tint * 0.8} 0 0 0 0 ${tint * 0.6} 0 0 0 ${alpha} 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`)}')`;

  /** Les fonds du projet (page Identité › Fonds des visuels) : `base` sert à choisir la couleur du pied de page. */
  const FONDS = {
    'papier-noel': { name: 'Papier de Noël', base: '#FBF3E4', css: () => `radial-gradient(120% 80% at 30% 10%, rgb(255 255 255 / .7), transparent 60%), ${grain(0.16, 0.35)}, #FBF3E4` },
    kraft: { name: 'Kraft', base: '#CFA878', css: () => `repeating-linear-gradient(97deg, rgb(120 80 40 / .05) 0 2px, transparent 2px 9px), ${grain(0.3, 0.3)}, linear-gradient(160deg, #D6B285, #C49A68)` },
    sapin: { name: 'Nuit de sapin', base: '#1F3D34', css: () => `radial-gradient(circle, rgb(255 255 255 / .8) 0 3px, transparent 4px) 0 0 / 96px 96px, radial-gradient(circle, rgb(255 255 255 / .45) 0 2px, transparent 3px) 40px 52px / 72px 72px, ${grain(0.18, 0.1)}, #1F3D34` },
  };
  const bgBase = (bg, b) => (FONDS[bg] ? FONDS[bg].base : col(bg === 'clair' ? 'papier' : bg, b));
  const bgCss = (bg, b) => (FONDS[bg] ? FONDS[bg].css() : col(bg === 'clair' ? 'papier' : bg, b));

  // ---------------------------------------------------------------- formes et décors
  /** Les formes : `none` étire le dessin au cadre (scotch, bandeau, rond), `meet` le garde entier. */
  const SHAPES = {
    scotch: { label: 'Scotch', fit: 'none', svg: (c) => `<path d="M3 6 L97 0 L94 16 L100 30 L95 46 L100 62 L95 78 L99 92 L97 100 L2 95 L5 80 L0 66 L5 50 L0 36 L4 20 L0 10 Z" fill="${c}" opacity=".72"/><path d="M6 14 L92 10" stroke="#fff" stroke-opacity=".35" stroke-width="3"/>` },
    rond: { label: 'Rond', fit: 'none', svg: (c) => `<ellipse cx="50" cy="50" rx="50" ry="50" fill="${c}"/>` },
    carte: { label: 'Carte', fit: 'none', svg: (c) => `<rect width="100" height="100" rx="2.5" fill="${c}"/>` },
    etoile: { label: 'Étoile', fit: 'meet', svg: (c) => `<path d="M50 6 L61 37 L94 38 L68 58 L78 91 L50 72 L22 91 L32 58 L6 38 L39 37 Z" fill="${c}" stroke="${c}" stroke-width="5" stroke-linejoin="round"/>` },
    fleche: { label: 'Flèche dessinée', fit: 'meet', svg: (c) => `<path d="M90 86 C 64 84, 34 66, 18 22" fill="none" stroke="${c}" stroke-width="5.5" stroke-linecap="round"/><path d="M8 38 L17 19 L35 28" fill="none" stroke="${c}" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>` },
    vague: { label: 'Vague', fit: 'none', svg: (c) => `<path d="M2 50 Q 14 14 26 50 T 50 50 T 74 50 T 98 50" fill="none" stroke="${c}" stroke-width="12" stroke-linecap="round"/>` },
    coeur: { label: 'Cœur', fit: 'meet', svg: (c) => `<path d="M50 88 C 20 66, 4 46, 14 27 C 22 11, 42 11, 50 29 C 58 11, 78 11, 86 27 C 96 46, 80 66, 50 88 Z" fill="${c}"/>` },
    bulle: { label: 'Bulle', fit: 'none', svg: (c) => `<path d="M10 4 H90 Q97 4 97 11 V64 Q97 71 90 71 H42 L22 96 L27 71 H10 Q3 71 3 64 V11 Q3 4 10 4 Z" fill="${c}"/>` },
    guillemet: { label: 'Guillemets', fit: 'meet', svg: (c) => `<path d="M14 62 Q14 26 42 16 L45 24 Q30 32 30 44 Q44 44 44 60 Q44 76 29 76 Q14 76 14 62 Z M56 62 Q56 26 84 16 L87 24 Q72 32 72 44 Q86 44 86 60 Q86 76 71 76 Q56 76 56 62 Z" fill="${c}"/>` },
    flocon: { label: 'Flocon', fit: 'meet', svg: (c) => [0, 60, 120].map((a) => `<g transform="rotate(${a} 50 50)"><path d="M50 6 V94 M38 16 L50 28 L62 16 M38 84 L50 72 L62 84" fill="none" stroke="${c}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></g>`).join('') },
  };
  /** Les décors : des dessins sans texte (dans l'app, Codex les dessine sur fond transparent). */
  const DECORS = {
    houx: {
      label: 'Brin de houx',
      svg: () => `<path d="M100 70 C 70 40, 30 38, 6 52 C 24 54, 18 66, 30 70 C 26 80, 40 84, 44 92 C 56 80, 80 82, 100 70 Z" fill="#2f6b4f"/>
        <path d="M100 70 C 76 62, 40 60, 18 58" stroke="#1d4a34" stroke-width="2.5" fill="none"/>
        <path d="M102 66 C 120 34, 158 22, 190 30 C 172 38, 182 50, 170 58 C 176 68, 162 74, 160 84 C 144 74, 122 82, 102 66 Z" fill="#3f7d5c"/>
        <path d="M102 66 C 124 52, 154 42, 178 36" stroke="#24563f" stroke-width="2.5" fill="none"/>
        <circle cx="96" cy="80" r="13" fill="#c8342f"/><circle cx="114" cy="86" r="12" fill="#b52b27"/><circle cx="104" cy="98" r="11" fill="#d63a33"/>
        <circle cx="92" cy="76" r="3.5" fill="#fff" opacity=".7"/><circle cx="110" cy="82" r="3" fill="#fff" opacity=".6"/>`,
      box: '0 0 200 112',
    },
  };

  // ---------------------------------------------------------------- éléments
  const FONT = (f, b) => `'${f === 'titre' ? b.titre : f === 'texte' ? b.texte : f}', Geist, system-ui, sans-serif`;

  /** Le style de place d'un élément : celui que l'éditeur réécrit pendant qu'on le glisse. */
  function place(e, b) {
    let s = `left:${e.x}%;top:${e.y}%;width:${e.w}%;`;
    if (e.h != null) s += `height:${e.h}%;`;
    if (e.rot) s += `transform:rotate(${e.rot}deg);`;
    if (e.opacity != null && e.opacity < 1) s += `opacity:${e.opacity};`;
    if (e.type === 'text') {
      s += `font-family:${FONT(e.font, b)};font-size:${e.size}px;font-weight:${e.weight ?? (e.font === 'titre' ? 700 : 500)};color:${col(e.color, b)};`;
      s += `text-align:${e.align || 'left'};line-height:${e.lh ?? (e.font === 'titre' ? 0.98 : 1.38)};--hi:${col(e.hi || 'vive', b)};`;
      if (e.ls) s += `letter-spacing:${e.ls}em;`;
      if (e.upper) s += 'text-transform:uppercase;';
      if (e.shadow) s += 'text-shadow:0 3px 14px rgb(0 0 0 / .35);';
    }
    if ((e.type === 'image' || e.type === 'decor' || e.type === 'shape') && e.shadow) s += 'filter:drop-shadow(0 14px 22px rgb(40 24 10 / .28));';
    return s;
  }

  function textInner(e, b, editing) {
    const bg = e.bg && e.bg.style ? e.bg : null;
    const bc = bg ? col(bg.color || 'accent', b) : '';
    const style = !bg ? '' : bg.style === 'pastille' ? `background:${bc};padding:.16em .7em .2em;border-radius:999px;display:inline-block;` : bg.style === 'bandeau' ? `background:${bc};padding:.22em .45em;display:block;` : `background:linear-gradient(transparent 52%, ${bc} 52%, ${bc} 90%, transparent 90%);-webkit-box-decoration-break:clone;box-decoration-break:clone;padding:0 .12em;`;
    const body = e.list && !editing
      ? String(e.text).split('\n').filter((l) => l.trim()).map((l) => `<span class="li"><i></i>${rich(l)}</span>`).join('')
      : rich(e.text);
    return `<span class="tx ${e.list && !editing ? 'is-list' : ''}" style="${style}" ${editing ? 'contenteditable="true" spellcheck="false"' : ''}>${body}</span>`;
  }

  function frameCss(e) {
    const px = (e.w / 100) * W;
    switch (e.frame) {
      case 'polaroid': return { box: `background:#fffdf8;padding:${Math.round(px * 0.045)}px ${Math.round(px * 0.045)}px ${Math.round(px * 0.16)}px;box-shadow:0 2px 0 rgb(0 0 0 / .04);`, img: '' };
      case 'arrondi': return { box: '', img: `border-radius:${Math.round(px * 0.05)}px;` };
      case 'rond': return { box: '', img: `border-radius:50%;border:${Math.round(px * 0.025)}px solid #fffdf8;` };
      case 'arche': return { box: '', img: `border-radius:${Math.round(px / 2)}px ${Math.round(px / 2)}px ${Math.round(px * 0.04)}px ${Math.round(px * 0.04)}px;` };
      case 'dechire': return { box: '', img: 'clip-path:polygon(0 3%,8% 0,17% 2.5%,26% .5%,36% 3%,47% 0,58% 2.5%,69% .5%,80% 3%,90% 0,100% 2.5%,99% 30%,100% 62%,99% 97%,90% 100%,79% 97.5%,68% 100%,57% 97%,46% 99.5%,35% 97%,24% 100%,13% 97.5%,3% 100%,0 97%,1% 64%,0 33%);' };
      default: return { box: '', img: '' };
    }
  }

  function el(e, b, ctx) {
    const attrs = `class="el el-${e.type}${e.hidden ? ' is-hidden' : ''}" data-el="${e.id}" style="${place(e, b)}"`;
    if (e.type === 'text') return `<div ${attrs}>${textInner(e, b, ctx.editing === e.id)}</div>`;
    if (e.type === 'image') {
      const f = frameCss(e);
      const veil = e.veil ? `<span class="veil" style="background:linear-gradient(to top, ${b.sombre}${Math.round(e.veil * 255).toString(16).padStart(2, '0')} 0%, transparent 75%)"></span>` : '';
      return `<div ${attrs}><div class="im" style="${f.box}"><img src="${ctx.src(e.src)}" alt="" style="${f.img}object-fit:${e.fit || 'cover'};object-position:${(e.focus || [50, 50]).join('% ')}%">${veil}</div></div>`;
    }
    if (e.type === 'shape') {
      const s = SHAPES[e.kind] || SHAPES.rond;
      return `<div ${attrs}><svg viewBox="0 0 100 100" preserveAspectRatio="${s.fit === 'none' ? 'none' : 'xMidYMid meet'}">${s.svg(col(e.color, b))}</svg></div>`;
    }
    if (e.type === 'decor') {
      const d = DECORS[e.kind] || DECORS.houx;
      return `<div ${attrs}><svg viewBox="${d.box}" preserveAspectRatio="xMidYMid meet">${d.svg()}</svg></div>`;
    }
    return '';
  }

  /**
   * Une diapositive. ctx : { b (la charte), k (échelle), i et n (son rang), handle, src (visuel → url),
   * editing (l'élément dont on écrit le texte), cls }.
   */
  function slide(s, ctx) {
    const b = ctx.b;
    const H = HEIGHTS[ctx.ratio || '4:5'];
    const k = ctx.k ?? 0.2;
    const base = bgBase(s.background, b);
    const fg = lum(base) > 0.4 ? b.sombre : '#ffffff';
    const foot = s.foot === false ? '' : `<div class="foot" style="color:${fg}"><span>${esc(ctx.handle)}</span><span>${ctx.i === 0 ? 'Glisse →' : `${(ctx.i ?? 0) + 1} / ${ctx.n ?? 1}`}</span></div>`;
    const body = s.elements.map((e) => el(e, b, ctx)).join('');
    return `<div class="ds-wrap ${ctx.cls || ''}" style="width:${Math.round(W * k)}px;height:${Math.round(H * k)}px"><div class="ds" style="width:${W}px;height:${H}px;transform:scale(${k});background:${bgCss(s.background, b)};font-family:${FONT('texte', b)}">${body}${foot}</div></div>`;
  }

  // ---------------------------------------------------------------- mises en page
  /**
   * Appliquer une mise en page à une diapositive : chaque élément de la mise en page qui a un rôle (titre,
   * texte, surtitre, chiffre, note, image) reprend le contenu de la diapositive pour ce rôle ; les formes et
   * décors viennent de la mise en page. Renvoie la diapositive et ce qui n'a pas trouvé de place.
   */
  /** Ce qu'une mise en page montre quand la diapositive n'a rien pour ce rôle : jamais le texte d'un autre contenu. */
  const PLACEHOLDERS = { title: 'Ton titre', text: 'Ton texte', kicker: 'Surtitre', number: '1', note: 'Une note à la main', handle: '@compte' };

  function apply(s, tpl) {
    const by = {};
    for (const e of s.elements) {
      const has = e.type === 'text' ? String(e.text || '').trim() : e.src;
      if (e.role && has && !by[e.role]) by[e.role] = e;
    }
    const used = new Set();
    const plain = (t) => String(t || '').replace(/\*\*/g, '').trim().length;
    const elements = tpl.elements.map((te) => {
      const ne = { ...clone(te), id: uid() };
      const from = te.role && by[te.role];
      if (from && from.type === te.type) {
        if (te.type === 'text') {
          ne.text = from.text;
          // Un texte plus long que celui de la mise en page se resserre pour tenir à sa place.
          const a = plain(te.text), b = plain(from.text);
          if (a && b > a * 1.15 && !te.list) ne.size = Math.round(te.size * Math.max(0.6, Math.sqrt(a / b)));
        } else ne.src = from.src;
        used.add(from.id);
      } else if (te.type === 'text' && PLACEHOLDERS[te.role]) ne.text = PLACEHOLDERS[te.role];
      else if (te.type === 'image' && te.role === 'image') ne.src = null;
      return ne;
    });
    const dropped = Object.values(by).filter((e) => !used.has(e.id));
    return { slide: { ...s, layout: tpl.id, background: tpl.background, foot: tpl.foot, elements }, dropped };
  }

  /** Le nombre d'éléments de texte d'une diapositive : ce qui reste modifiable. */
  const texts = (s) => s.elements.filter((e) => e.type === 'text').length;

  window.R = { W, HEIGHTS, esc, rich, clone, uid, lum, col, FONDS, SHAPES, DECORS, place, slide, apply, texts, bgBase };
})();
