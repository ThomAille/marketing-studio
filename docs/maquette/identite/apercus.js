/*
 * L'aperçu de la charte : chaque format que publie le projet, dessiné avec ses couleurs, ses polices,
 * son logo et son ton. Les tailles imitent les vrais rendus (diapositive de 1080 px réduite à 180 px).
 */
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const em = (s) => esc(s).replace(/\*(.+?)\*/g, '<mark>$1</mark>');
  const lum = (hex) => {
    const n = parseInt(String(hex).slice(1), 16);
    const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** La couleur de texte lisible sur ce fond : l'encre ou le papier. */
  const on = (bg, b) => (lum(bg) > 0.42 ? b.encre : b.papier);

  /** Le texte du projet dans son ton : tu ou vous, et autant d'emojis que voulu. */
  function said(p) {
    let s = p.say[p.ton.tu ? 'tu' : 'vous'];
    if (p.ton.emojis === 0) s = s.replace(/\s?\p{Extended_Pictographic}️?/gu, '');
    if (p.ton.emojis === 2) s = s.replace(/\?(\s|$)/, ' ? 🤔$1') + ' ✨';
    return s;
  }

  const logo = (p, b, cls) =>
    p.logo ? `<img class="${cls} ${p.logo.wide ? 'wide' : ''}" src="${p.logo.src}" alt="">` : `<span class="${cls} ini" style="background:${b.vive};color:${on(b.vive, b)}">${esc(p.short)}</span>`;

  const tile = (kind, ratio, label, body, style, extra = '') =>
    `<figure class="pv pv-${kind}"><div class="pv-box" style="aspect-ratio:${ratio};${style}">${body}</div><figcaption>${label}${extra}</figcaption></figure>`;

  const foot = (p, right, color) => `<div class="pv-foot" style="color:${color}"><span>${esc(p.handle)}</span><span class="sw">${right}</span></div>`;

  function carousel(p, b) {
    const s = p.slides;
    const cover = p.cover
      ? `<img class="pv-bg" src="${p.cover}" alt=""><span class="pv-veil"></span>`
      : '';
    const tiles = [
      tile('slide', '4 / 5', 'Carrousel · couverture',
        `${cover}<span class="pv-band"></span><div class="pv-in bottom"><span class="pv-kick">${esc(s.kicker)}</span><strong class="pv-title big">${em(s.title)}</strong></div>${foot(p, 'Glisse →', b.papier)}`,
        `background:${b.sombre};color:${b.papier}`),
      tile('slide', '4 / 5', 'Carrousel · diapositive',
        `<span class="pv-band"></span><div class="pv-in"><span class="pv-num">${esc(s.n)}</span><strong class="pv-title">${em(s.t2)}</strong><p class="pv-text">${esc(s.p2)}</p></div>${foot(p, `${s.n} / 6`, b.encre)}`,
        `background:${b.papier};color:${b.encre}`),
    ];
    if (p.where.includes('fin')) {
      tiles.push(tile('slide', '4 / 5', 'Carrousel · dernière diapositive',
        `<div class="pv-in center">${logo(p, b, 'pv-logo')}<strong class="pv-title">${p.ton.tu ? 'Abonne-toi' : 'Abonnez-vous'} pour la suite</strong><span class="pv-cta">${esc(p.handle)}</span></div>`,
        `background:${b.vive};color:${on(b.vive, b)}`));
    }
    return tiles.join('');
  }

  function textCard(p, b, cls = '') {
    const dark = (p.video?.cards ?? 'light') === 'dark';
    const style = dark ? `background:${b.sombre};color:${b.papier};border:1px solid ${b.vive};border-radius:3px` : `background:${b.papier};color:${b.encre};border:2px solid ${b.vive};border-radius:7px`;
    return `<span class="pv-card ${cls}" style="${style}">${em(p.slides.card)}</span>`;
  }

  function image(p, b) {
    const corner = p.where.includes('coin') ? logo(p, b, 'pv-corner') : '';
    const caption = `<span class="pv-caption">${esc(said(p))}${p.ton.tags ? ` <b>${esc(p.ton.tags)}</b>` : ''}</span>`;
    return tile('image', '4 / 5', 'Image et sa légende', `<img class="pv-bg" src="${p.photo}" alt="">${textCard(p, b, 'low')}${corner}`, `background:${b.sombre}`, caption);
  }

  function story(p, b) {
    const s = p.slides;
    return tile('story', '9 / 16', 'Story',
      `<span class="pv-bars"><i></i><i></i><i></i></span><div class="pv-in center"><strong class="pv-title">${em(s.story)}</strong>
        <span class="pv-poll"><span>${esc(s.poll[0])}</span><span>${esc(s.poll[1])}</span></span></div>`,
      `background:${b.accent};color:${on(b.accent, b)}`);
  }

  function video(p, b) {
    const v = p.video;
    const hook = em(p.slides.hook).replace(/<mark>/g, `<mark style="color:${b.vive}">`);
    return (
      tile('video', '9 / 16', 'Vidéo · accroche',
        `<img class="pv-bg" src="${p.hookImg}" alt=""><span class="pv-shade" style="background:${b.sombre}"></span>
         <strong class="pv-hook" style="color:${b.papier};-webkit-text-stroke:2px ${b.encre}">${hook}</strong>${textCard(p, b, 'low')}`, `background:${b.sombre}`) +
      tile('video', '9 / 16', 'Vidéo · écran de fin',
        `<img class="pv-bg" src="${v.endBg}" alt=""><span class="pv-shade end" style="background:${b.sombre}"></span>
         <div class="pv-in center">${p.where.includes('video') ? logo(p, b, 'pv-logo round') : ''}<strong class="pv-title end" style="color:${b.papier}">${esc(v.endTitle)}</strong>
         ${v.endLines.map((l) => `<span class="pv-line" style="color:${b.vive}">${esc(l)}</span>`).join('')}</div>`, `background:${b.sombre}`)
    );
  }

  function post(p, b) {
    const text = esc(said(p)).replace(/\n/g, '<br>');
    return `<figure class="pv pv-post"><div class="li">
        <div class="li-h"><span class="li-av" style="background:${b.vive};color:${on(b.vive, b)}">${esc(p.short)}</span><div><strong>${esc(p.name)}</strong><span>Développeur indépendant · 1 h</span></div></div>
        <p class="li-t">${text}<span class="li-more">… voir plus</span></p>${p.ton.tags ? `<p class="li-tags">${esc(p.ton.tags)}</p>` : ''}
      </div><figcaption>Post LinkedIn · le ton</figcaption></figure>`;
  }

  /** Les formats du projet, dans l'ordre de ses publications. */
  function board(p, b) {
    const vars = `--vive:${b.vive};--accent:${b.accent};--encre:${b.encre};--papier:${b.papier};--sombre:${b.sombre};--ft:"${b.titre}",Geist,sans-serif;--fx:"${b.texte}",Geist,sans-serif`;
    const parts = { video, carrousel: carousel, image, story, texte: post };
    return `<div class="pv-row" style='${vars}'>${p.formats.map((f) => parts[f](p, b)).join('')}</div>`;
  }

  window.PV = { board, said, esc, em, on };
})();
