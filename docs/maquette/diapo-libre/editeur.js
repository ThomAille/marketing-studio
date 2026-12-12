/*
 * La diapositive qu'on retouche : choisir un élément, le glisser (avec aimant sur les marges, le centre et
 * les autres éléments), l'agrandir par ses poignées, le tourner, écrire dedans par double-clic, et la barre
 * flottante au-dessus de l'élément choisi.
 */
(function () {
  const H = 1350;
  const MARGIN = 7.4, TOP = 6, BOTTOM = 92, PULL = 1.2;
  const ROLE = { title: 'titre', text: 'texte', kicker: 'surtitre', number: 'chiffre', note: 'note à la main', handle: 'compte', image: 'image', logo: 'logo', illustration: 'illustration', decor: 'décor' };
  const CN = { encre: 'Encre', vive: 'Couleur vive', accent: 'Mise en avant', papier: 'Papier', sombre: 'Fond sombre', blanc: 'Blanc' };
  const BG = { '': 'Sans fond', pastille: 'Pastille', bandeau: 'Bandeau', surligne: 'Surligné' };
  const FRAME = { '': 'Sans cadre', polaroid: 'Polaroïd', arrondi: 'Arrondi', rond: 'Rond', arche: 'Arche', dechire: 'Déchiré' };

  let drag = null;
  let last = { id: null, t: 0 };

  const host = () => document.getElementById('host');
  const node = (id) => host()?.querySelector(`.ds [data-el="${id}"]`);
  const find = (id) => curSlide().elements.find((x) => x.id === id);
  /** La hauteur d'un élément en % : la sienne, ou celle de ses lignes pour un texte. */
  const hPct = (e) => (e.h != null ? e.h : ((node(e.id)?.offsetHeight || 0) / H) * 100);
  const label = (e) => (e.type === 'shape' ? (R.SHAPES[e.kind]?.label || 'forme').toLowerCase() : ROLE[e.role] || (e.type === 'text' ? 'texte' : e.type));
  const r1 = (v) => Math.round(v * 10) / 10;

  // ---------------------------------------------------------------- sélection et barre flottante
  function toolbar(e) {
    const dots = Object.keys(CN).map((c) => `<button class="tb-dot ${e.color === c ? 'on' : ''}" data-act="color" data-arg="${c}" title="${CN[c]}" style="background:${R.col(c, D.brand)}"></button>`).join('');
    let main = '';
    if (e.type === 'text') {
      const fonts = [['titre', `Titres · ${D.brand.titre}`], ['texte', `Textes · ${D.brand.texte}`], ['Fredoka', 'Fredoka']];
      main = `<select data-act="font" title="Police">${fonts.map(([v, l]) => `<option value="${v}" ${e.font === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <span class="tb-size"><button data-act="size" data-arg="-6" title="Plus petit">−</button><b>${Math.round(e.size)}</b><button data-act="size" data-arg="6" title="Plus grand">+</button></span>
        <span class="tb-sep"></span>${dots}<span class="tb-sep"></span>
        <button class="${(e.weight ?? (e.font === 'titre' ? 700 : 500)) >= 700 ? 'on' : ''}" data-act="bold" title="Gras"><b>G</b></button>
        <button data-act="bgcycle" title="Fond du texte : sans fond, pastille, bandeau, surligné">${BG[e.bg?.style || '']}</button>`;
    } else if (e.type === 'image') {
      main = `<button data-act="replace">${ic('image', 14)} Remplacer</button><button data-act="framecycle" title="Cadre : polaroïd, arrondi, rond, arche, déchiré">${FRAME[e.frame || '']}</button>`;
    } else if (e.type === 'shape') {
      main = dots;
    } else {
      main = `<button data-act="redraw" title="Codex le redessine, toujours sans texte">${ic('sparkles', 14)} Redessiner</button>`;
    }
    return `<div id="ftb" class="ftb">${main}<span class="tb-sep"></span>
      ${e.rot ? `<button data-act="rot0" title="Remettre droit">${X('rot')} ${Math.round(e.rot)}°</button>` : ''}
      <button data-act="dup" title="Dupliquer (⌘D)">${ic('copy', 14)}</button>
      <button data-act="lock" class="${e.locked ? 'on' : ''}" title="${e.locked ? 'Déverrouiller' : 'Verrouiller : il ne bouge plus, et Claude n’y touche pas'}">${X(e.locked ? 'lock' : 'unlock')}</button>
      <button data-act="del" title="Supprimer (⌫)">${ic('trash', 14)}</button>
      <span class="tb-sep"></span><button class="tb-claude" data-act="claude" title="Écrire à Claude à propos de cet élément">${ic('sparkles', 14)} Claude</button></div>`;
  }

  /** Le cadre de l'élément choisi, ses poignées et sa barre ; la diapositive elle-même n'est pas redessinée. */
  function overlay() {
    const h = host();
    if (!h) return;
    h.querySelector('#sel')?.remove();
    h.querySelector('#ftb')?.remove();
    if (S.mode === 'avant') {
      if (S.bakedSel) h.insertAdjacentHTML('beforeend', `<div id="sel" class="sel whole" style="left:0;top:0;width:100%;height:100%"><span class="sel-tag warn">image · noel-carrousel-${S.slide + 1}.png</span></div>`);
      return;
    }
    const e = cur();
    const nd = e && node(e.id);
    if (!nd) return;
    const W = h.clientWidth, HH = h.clientHeight, k = W / R.W;
    const left = (e.x / 100) * W, top = (e.y / 100) * HH, width = (e.w / 100) * W;
    const height = e.h != null ? (e.h / 100) * HH : nd.offsetHeight * k;
    const names = e.type === 'text' ? ['nw', 'ne', 'sw', 'se', 'w', 'e'] : ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    const hs = S.editing || e.locked ? '' : names.map((x) => `<i class="hd hd-${x}" data-h="${x}"></i>`).join('') + `<i class="hd-rot" data-h="rot" title="Tourner (⇧ : par 15°)">${X('rot', 12)}</i>`;
    h.insertAdjacentHTML('beforeend', `<div id="sel" class="sel ${S.editing ? 'editing' : ''} ${e.locked ? 'locked' : ''}" style="left:${left}px;top:${top}px;width:${width}px;height:${height}px;transform:rotate(${e.rot || 0}deg)">${hs}<span class="sel-tag">${e.locked ? X('lock', 10) : ''}${S.editing ? 'tu écris · Échap pour finir' : label(e)}</span></div>`);
    if (drag || S.editing) return;
    h.insertAdjacentHTML('beforeend', toolbar(e));
    const tb = h.querySelector('#ftb');
    const tl = Math.max(-60, Math.min(W - tb.offsetWidth + 60, left + width / 2 - tb.offsetWidth / 2));
    let tt = top - tb.offsetHeight - 44;
    if (tt < -52) tt = top + height + 34;
    tb.style.left = `${tl}px`;
    tb.style.top = `${tt}px`;
  }

  function guides(lines) {
    const g = document.getElementById('guides');
    if (g) g.innerHTML = lines.map(([d, p]) => `<i class="guide ${d}" style="${d === 'v' ? 'left' : 'top'}:${p}%"></i>`).join('');
  }

  // ---------------------------------------------------------------- glisser, agrandir, tourner
  /** L'aimant : bords et centre de l'élément contre les marges, le centre et les autres éléments. */
  function pull(e, hp) {
    const tx = [MARGIN, 50, 100 - MARGIN], ty = [TOP, 50, BOTTOM];
    for (const o of curSlide().elements) {
      if (o.id === e.id || o.hidden) continue;
      const oh = hPct(o);
      tx.push(o.x, o.x + o.w / 2, o.x + o.w);
      ty.push(o.y, o.y + oh / 2, o.y + oh);
    }
    const best = (pos, size, targets) => {
      let b = null;
      for (const off of [0, size / 2, size]) for (const t of targets) {
        const d = t - (pos + off);
        if (Math.abs(d) < PULL && (!b || Math.abs(d) < Math.abs(b[0]))) b = [d, t];
      }
      return b;
    };
    const lines = [];
    const bx = best(e.x, e.w, tx);
    if (bx) { e.x += bx[0]; lines.push(['v', bx[1]]); }
    const by = best(e.y, hp, ty);
    if (by) { e.y += by[0]; lines.push(['h', by[1]]); }
    return lines;
  }

  function resize(e, o, h, dx, dy, shift) {
    const corner = h.length === 2;
    if (e.type === 'text') {
      // Un côté change la largeur ; un coin agrandit le texte avec son cadre.
      if (!corner) {
        e.w = Math.max(6, h === 'e' ? o.w + dx : o.w - dx);
        if (h === 'w') e.x = o.x + o.w - e.w;
        return;
      }
      const w = Math.max(6, o.w + (h.includes('e') ? dx : -dx));
      const s = w / o.w;
      e.w = w;
      e.size = Math.max(12, Math.round(o.size * s));
      if (h.includes('w')) e.x = o.x + o.w - w;
      if (h.includes('n')) e.y = o.y + o.hp - o.hp * s;
      return;
    }
    let w = o.w, hh = o.h;
    if (h.includes('e')) w = o.w + dx;
    if (h.includes('w')) w = o.w - dx;
    if (h.includes('s')) hh = o.h + dy;
    if (h.includes('n')) hh = o.h - dy;
    // Images et décors gardent leurs proportions par les coins (⇧ les libère) ; les formes, l'inverse.
    const keep = corner && (e.type === 'image' || e.type === 'decor') !== shift;
    if (keep) hh = w * (o.h / o.w);
    w = Math.max(3, w);
    hh = Math.max(2, hh);
    e.w = w;
    e.h = hh;
    e.x = h.includes('w') ? o.x + o.w - w : o.x;
    e.y = h.includes('n') ? o.y + o.h - hh : o.y;
  }

  function rotate(e, o, ev) {
    const r = host().getBoundingClientRect();
    const cx = r.left + ((o.x + o.w / 2) / 100) * r.width, cy = r.top + ((o.y + o.hp / 2) / 100) * r.height;
    let a = (Math.atan2(ev.clientY - cy, ev.clientX - cx) * 180) / Math.PI + 90;
    if (a > 180) a -= 360;
    if (ev.shiftKey) a = Math.round(a / 15) * 15;
    else for (const t of [0, 90, -90, 180, -180]) if (Math.abs(a - t) < 4) a = t;
    e.rot = r1(a);
  }

  function onDown(ev) {
    if (ev.button !== 0 || ev.target.closest('#ftb')) return;
    const h = host();
    if (S.mode === 'avant') {
      const now = Date.now();
      S.bakedSel = true;
      if (S.bakedSel && now - last.t < 380) toast('Ce texte est dessiné dans l’image : on ne peut pas écrire dedans. Pour changer un mot, Codex doit redessiner la diapositive.');
      last = { id: null, t: now };
      overlay();
      App.renderPanel();
      return;
    }
    const hd = ev.target.closest('[data-h]');
    const nd = ev.target.closest('.ds [data-el]');
    if (S.editing) {
      if (nd && nd.dataset.el === S.editing) return; // le curseur se place dans le texte
      commitEdit();
    }
    const start = (kind, e, extra) => {
      drag = { kind, id: e.id, sx: ev.clientX, sy: ev.clientY, o: { ...e, hp: hPct(e) }, before: snap(), moved: false, W: h.clientWidth, H: h.clientHeight, ...extra };
      h.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    };
    if (hd && cur()) return start(hd.dataset.h === 'rot' ? 'rot' : 'size', cur(), { h: hd.dataset.h });
    if (!nd) {
      if (S.sel) {
        S.sel = null;
        overlay();
        App.renderPanel();
      }
      return;
    }
    const id = nd.dataset.el;
    const now = Date.now();
    const again = last.id === id && now - last.t < 380;
    last = { id, t: now };
    const e = find(id);
    if (S.sel !== id) {
      S.sel = id;
      S.shapes = false;
      overlay();
      App.renderPanel();
    }
    if (again && e.type === 'text') {
      // Sans ça, le clic redonne le focus à la page et ferme aussitôt le texte qu'on vient d'ouvrir.
      ev.preventDefault();
      return startEdit(id);
    }
    if (!e.locked) start('move', e);
  }

  function onMove(ev) {
    if (!drag) return;
    const e = find(drag.id);
    if (!e) return;
    const px = ev.clientX - drag.sx, py = ev.clientY - drag.sy;
    if (!drag.moved && Math.hypot(px, py) < 3) return;
    drag.moved = true;
    const dx = (px / drag.W) * 100, dy = (py / drag.H) * 100, o = drag.o;
    let lines = [];
    if (drag.kind === 'move') {
      e.x = o.x + dx;
      e.y = o.y + dy;
      if (!ev.altKey) lines = pull(e, o.hp);
    } else if (drag.kind === 'size') resize(e, o, drag.h, dx, dy, ev.shiftKey);
    else rotate(e, o, ev);
    for (const k of ['x', 'y', 'w', 'h']) if (e[k] != null) e[k] = r1(e[k]);
    const nd = node(e.id);
    if (nd) nd.style.cssText = R.place(e, D.brand);
    overlay();
    guides(lines);
  }

  function onUp() {
    if (!drag) return;
    const d = drag;
    drag = null;
    guides([]);
    if (d.moved) {
      push(d.before);
      App.renderEditor();
    } else overlay();
  }

  // ---------------------------------------------------------------- écrire sur la diapositive
  function fromHtml(html) {
    const t = document.createElement('textarea');
    t.innerHTML = html.replace(/<mark[^>]*>/gi, '**').replace(/<\/mark>/gi, '**').replace(/<br\s*\/?>/gi, '\n').replace(/<div[^>]*>/gi, '\n').replace(/<\/div>/gi, '').replace(/<[^>]+>/g, '');
    return t.value.replace(/\*\*\*\*/g, '').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  }

  function startEdit(id) {
    S.sel = id;
    S.editing = id;
    App.renderStage();
    App.renderPanel();
    const tx = node(id)?.querySelector('.tx');
    if (!tx) return;
    tx.focus();
    const range = document.createRange();
    range.selectNodeContents(tx);
    const sel = getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    tx.addEventListener('input', overlay);
    tx.addEventListener('blur', commitEdit, { once: true });
    tx.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') { ev.preventDefault(); tx.blur(); }
      else if (ev.key === 'Enter') { ev.preventDefault(); document.execCommand('insertLineBreak'); }
    });
  }

  function commitEdit() {
    const id = S.editing;
    if (!id) return;
    S.editing = null;
    const e = find(id);
    const tx = node(id)?.querySelector('.tx');
    if (e && tx) {
      const text = fromHtml(tx.innerHTML);
      if (text !== e.text) {
        push();
        e.text = text;
      }
    }
    App.renderEditor();
  }

  // ---------------------------------------------------------------- actions (barre, panneau, clavier)
  function act(name, arg) {
    const s = curSlide();
    const e = cur();
    if (!e && !['claude'].includes(name)) return;
    const i = s.elements.indexOf(e);
    switch (name) {
      case 'del': push(); s.elements.splice(i, 1); S.sel = null; break;
      case 'dup': {
        push();
        const c = { ...R.clone(e), id: R.uid(), x: r1(e.x + 3), y: r1(e.y + 3), locked: false };
        s.elements.splice(i + 1, 0, c);
        S.sel = c.id;
        break;
      }
      case 'front': case 'back': {
        const j = name === 'front' ? i + 1 : i - 1;
        if (j < 0 || j >= s.elements.length) return;
        push();
        [s.elements[i], s.elements[j]] = [s.elements[j], s.elements[i]];
        break;
      }
      case 'size': push(); e.size = Math.max(12, e.size + Number(arg)); break;
      case 'color': push(); e.color = arg; break;
      case 'font': push(); e.font = arg; break;
      case 'bold': push(); e.weight = (e.weight ?? (e.font === 'titre' ? 700 : 500)) >= 700 ? 500 : 700; break;
      case 'bgcycle': {
        push();
        const order = Object.keys(BG);
        const next = order[(order.indexOf(e.bg?.style || '') + 1) % order.length];
        e.bg = next ? { style: next, color: e.bg?.color || 'accent' } : null;
        break;
      }
      case 'framecycle': {
        push();
        const order = Object.keys(FRAME);
        e.frame = order[(order.indexOf(e.frame || '') + 1) % order.length] || undefined;
        break;
      }
      case 'rot0': push(); e.rot = 0; break;
      case 'lock': push(); e.locked = !e.locked; break;
      case 'hide': push(); e.hidden = !e.hidden; break;
      case 'replace': S.tab = 'media'; App.renderPanel(); toast('Choisis l’image dans la médiathèque, à droite.'); return;
      case 'redraw': toast('Codex redessine le décor, sur fond transparent et sans texte (simulé).'); return;
      case 'claude': App.askClaude(e); return;
      default: return;
    }
    App.renderEditor();
  }

  function onKey(ev) {
    if (S.mode !== 'apres' || S.editing) return;
    const mod = ev.metaKey || ev.ctrlKey;
    if (ev.target.closest?.('input, textarea, select, [contenteditable="true"]')) return;
    if (mod && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      return ev.shiftKey ? redo() : undo();
    }
    const e = cur();
    if (!e) return;
    if (mod && ev.key.toLowerCase() === 'd') { ev.preventDefault(); act('dup'); }
    else if (ev.key === 'Backspace' || ev.key === 'Delete') { ev.preventDefault(); act('del'); }
    else if (ev.key === 'Escape') { S.sel = null; overlay(); App.renderPanel(); }
    else if (ev.key === 'Enter' && e.type === 'text') { ev.preventDefault(); startEdit(e.id); }
    else if (ev.key.startsWith('Arrow') && !e.locked) {
      ev.preventDefault();
      push();
      const st = ev.shiftKey ? 2 : 0.5;
      if (ev.key === 'ArrowLeft') e.x = r1(e.x - st);
      if (ev.key === 'ArrowRight') e.x = r1(e.x + st);
      if (ev.key === 'ArrowUp') e.y = r1(e.y - st);
      if (ev.key === 'ArrowDown') e.y = r1(e.y + st);
      App.renderEditor();
    }
  }

  window.ED = { overlay, onDown, onMove, onUp, onKey, act, startEdit, commitEdit, label, CN, BG, FRAME, ROLE };
})();
