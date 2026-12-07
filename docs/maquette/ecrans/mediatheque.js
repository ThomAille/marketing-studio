/* Écran « Mediatheque » de la maquette : gabarit puis logique. */
DC.define('Mediatheque', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 18px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px">
    <div style="flex: 1 1 420px; min-width: 0">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Médiathèque</div>
      <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">{{title}}</h1>
      <p style="margin: 6px 0 0; font-size: 14px; color: #AEB2BD">Claude regarde chaque visuel, le décrit et propose des cadrages pour le format vertical.</p>
    </div>
    <div style="display: flex; gap: 8px">
      <sc-if value="{{hasPending}}" hint-placeholder-val="{{true}}"><button style="height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #E3E5EA; font: inherit; font-size: 13px; cursor: pointer">Analyser les 2 en attente</button></sc-if>
      <button style="height: 34px; padding: 0 14px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer">Ajouter des fichiers</button>
    </div>
  </div>

  <sc-if value="{{empty}}" hint-placeholder-val="{{false}}">
    <div style="display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 80px 24px; border: 1.5px dashed #353843; border-radius: 16px; text-align: center">
      <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#868B98" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"></path></svg>
      <span style="font-size: 16px; font-weight: 600">Dépose ici tes photos, illustrations ou clips</span>
      <span style="max-width: 460px; font-size: 13px; color: #AEB2BD">HEIC, WebP et TIFF sont convertis, les photos redressées. Sous 700 px, l’image est refusée : elle serait floue une fois publiée. Claude décrit chaque visuel et propose ses cadrages.</span>
    </div>
  </sc-if>

  <sc-if value="{{full}}" hint-placeholder-val="{{true}}">
    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px">
      <sc-for list="{{filters}}" as="f" hint-placeholder-count="6">
        <button onClick="{{f.go}}" aria-pressed="{{f.on}}" style="height: 30px; padding: 0 11px; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 7px; cursor: pointer; border: 1px solid {{f.bd}}; background: {{f.bg}}; color: {{f.fg}}">{{f.label}}<span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: {{f.cfg}}">{{f.count}}</span></button>
      </sc-for>
      <span style="flex-grow: 1"></span>
      <span style="font-size: 12px; color: #7D8290">Glisse des fichiers n’importe où sur la page</span>
    </div>

    <div style="display: flex; flex-wrap: wrap; gap: 18px; align-items: flex-start">
      <div style="flex: 999 1 460px; min-width: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(132px, 1fr)); gap: 12px">
        <sc-for list="{{tiles}}" as="t" hint-placeholder-count="8">
          <button onClick="{{t.pick}}" aria-label="{{t.name}}" style="display: flex; flex-direction: column; gap: 7px; padding: 0; border: none; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer">
            <span style="position: relative; display: block; width: 100%; aspect-ratio: 9 / 14; border-radius: 10px; overflow: hidden; background: #1C1E25; box-shadow: {{t.ring}}">
              <img src="{{t.img}}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: {{t.op}}">
              <sc-if value="{{t.isClip}}" hint-placeholder-val="{{false}}"><span style="position: absolute; inset: 0; display: flex; align-items: center; justify-content: center"><span style="width: 34px; height: 34px; border-radius: 50%; background: rgba(255,255,255,0.9); color: #0D0E12; display: flex; align-items: center; justify-content: center"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7z"></path></svg></span></span></sc-if>
              <span style="position: absolute; top: 6px; left: 6px; font-family: 'Geist Mono', monospace; font-size: 10px; font-weight: 600; padding: 1px 6px; border-radius: 5px; background: rgba(0,0,0,0.6); color: #FFFFFF">{{t.badge}}</span>
              <sc-if value="{{t.pending}}" hint-placeholder-val="{{false}}"><span style="position: absolute; left: 0; right: 0; bottom: 0; padding: 6px 8px; background: rgba(242,184,75,0.92); color: #1A1406; font-size: 11px; font-weight: 600">À analyser</span></sc-if>
              <sc-if value="{{t.warn}}" hint-placeholder-val="{{false}}"><span style="position: absolute; left: 0; right: 0; bottom: 0; padding: 6px 8px; background: rgba(255,110,110,0.9); color: #2A0A0A; font-size: 11px; font-weight: 600">Révèle le coupable</span></sc-if>
            </span>
            <span style="display: flex; align-items: center; gap: 6px; min-width: 0">
              <span style="width: 7px; height: 7px; border-radius: 50%; flex: none; background: {{t.dot}}"></span>
              <span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #C9CDD6; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{t.name}}</span>
            </span>
          </button>
        </sc-for>
      </div>

      <sc-if value="{{hasSel}}" hint-placeholder-val="{{true}}">
        <aside aria-label="Fiche du visuel" style="flex: 1 1 320px; max-width: 350px; box-sizing: border-box; display: flex; flex-direction: column; gap: 14px; padding: 16px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
          <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
            <span style="font-family: 'Geist Mono', monospace; font-size: 12px; color: #E3E5EA; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{{sel.file}}</span>
            <button onClick="{{close}}" aria-label="Fermer la fiche" style="width: 28px; height: 28px; flex: none; border-radius: 8px; border: none; background: #1C1E25; color: #AEB2BD; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg></button>
          </div>
          <div style="position: relative; align-self: center; width: 200px; aspect-ratio: 9 / 19.5; border-radius: 12px; overflow: hidden; background: #1C1E25">
            <img src="{{sel.img}}" alt="{{sel.alt}}" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover">
            <sc-for list="{{sel.crops}}" as="c" hint-placeholder-count="3">
              <span style="position: absolute; box-sizing: border-box; border-radius: 6px; left: {{c.x}}; top: {{c.y}}; width: {{c.w}}; height: {{c.h}}; border: {{c.border}}; background: {{c.fill}}"><span style="position: absolute; top: 4px; left: 4px; font-family: 'Geist Mono', monospace; font-size: 9.5px; font-weight: 600; padding: 1px 5px; border-radius: 4px; background: {{c.tagBg}}; color: {{c.tagFg}}">{{c.name}}</span></span>
            </sc-for>
          </div>
          <div style="display: flex; flex-wrap: wrap; gap: 6px">
            <sc-for list="{{sel.crops}}" as="c" hint-placeholder-count="3">
              <button onClick="{{c.go}}" aria-pressed="{{c.on}}" style="height: 26px; padding: 0 9px; border-radius: 999px; font: inherit; font-size: 11.5px; cursor: pointer; border: 1px solid {{c.chipBd}}; background: {{c.chipBg}}; color: {{c.chipFg}}">{{c.name}}</button>
            </sc-for>
          </div>
          <p style="margin: 0; font-size: 12.5px; line-height: 1.55; color: #C9CDD6">{{sel.desc}}</p>
          <sc-if value="{{sel.isClip}}" hint-placeholder-val="{{false}}">
            <div style="display: flex; flex-direction: column; gap: 6px">
              <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290">Moments proposés</span>
              <sc-for list="{{sel.moments}}" as="mo" hint-placeholder-count="3">
                <div style="display: flex; align-items: center; gap: 8px; font-size: 12.5px"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #6EA8FF">{{mo.range}}</span><span>{{mo.name}}</span></div>
              </sc-for>
            </div>
          </sc-if>
          <label style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 10px; background: #0D0E12; border: 1px solid #22242B; cursor: pointer">
            <span style="display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 500">Utilisable dans les vidéos</span><span style="font-size: 11.5px; color: #868B98">{{sel.usableNote}}</span></span>
            <input type="checkbox" checked="{{sel.usable}}" onChange="{{toggleUsable}}" style="width: 18px; height: 18px; accent-color: #5CD69B">
          </label>
          <div style="display: flex; gap: 8px">
            <button style="flex: 1; height: 34px; border-radius: 9px; border: 1px solid #2C2F38; background: transparent; color: #E3E5EA; font: inherit; font-size: 12.5px; cursor: pointer">Citer à Claude</button>
            <button style="flex: 1; height: 34px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 12.5px; font-weight: 600; cursor: pointer">Mettre dans une scène</button>
          </div>
        </aside>
      </sc-if>
    </div>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { filter: 'all', sel: 'avent-01-dessus', crop: 0, usable: {}, forId: null };
  }
  renderVals() {
    const p = this.props.project || { id: 'qatlr', name: 'Qui a tué le Roi ?' };
    let s = this.state;
    const B = (id) => DC.img(id);
    const IMG = { dessus: B('1a5aca801cbf32bb79479922207d2060'), suspects: B('6b42980a2f43c73a7852e7d6dd36aca7'), temo: B('581fabea67c8d2cc6b9d62d3734b2968'), campagne: B('4ead30f5151f926a0eda5b2769040866'), jeu: B('26f26d5dd083a479fa2e0d45c71682b8'), solution: B('d53a09d3fba85050f947535e6a2435be'), elarans: B('f119e8ecd5f23038a223800080d07aaa'), mareth: B('9c63add3b09d619d1c0413867268eb58'), vorn: B('50496e0be1630861d2560f9f60e94b96'), icon: B('9a02fcf61407d9686d5e3cdf0f840574') };
    const C = (name, x, y, w, h) => ({ name, x, y, w, h });
    const LIB = {
      qatlr: { total: '96 visuels, 92 utilisables', first: 'avent-01-dessus', items: [
        { id: 'avent-01-dessus', kind: 'capture', img: IMG.dessus, usable: true, file: 'captures/noel/avent/avent-01-dessus.png', desc: 'Décor de Noël, énigme n°1 de l’Avent : le château vu de dessus, les 3 suspects placés, le panneau « Qui a volé les cadeaux ? » avec le premier témoignage. Personne n’est encore accusé.', crops: [C('ensemble', 0, 0, 100, 100), C('château', 8, 13, 84, 38), C('panneau', 4, 62, 92, 30)] },
        { id: 'avent-01-temoignages', kind: 'capture', img: IMG.temo, usable: true, file: 'captures/noel/avent/avent-01-temoignages.png', desc: 'Le carnet d’indices ouvert sur les témoignages de l’énigme n°1 : le mage, la chevaleresse et le gobelin.', crops: [C('ensemble', 0, 0, 100, 100), C('témoignages', 6, 18, 88, 50), C('suspects', 6, 52, 88, 36)] },
        { id: 'avent-01-suspects', kind: 'capture', img: IMG.suspects, usable: true, file: 'captures/noel/avent/avent-01-suspects.png', desc: 'Le carnet, page des suspects : chapeau, barbe, bâton qui tape le sol ; casque, cape et armure.', crops: [C('ensemble', 0, 0, 100, 100), C('suspects', 6, 34, 88, 48)] },
        { id: 'interface-jeu', kind: 'capture', img: IMG.jeu, usable: true, file: 'captures/store-iphone-interface-jeu-fr.png', desc: 'Niveau 9 en cours : le château 6 × 6, deux suspects placés sur trois, l’indice du gobelin affiché en bas.', crops: [C('ensemble', 0, 0, 100, 100), C('château', 6, 16, 88, 46), C('indice', 4, 74, 92, 20)] },
        { id: 'interface-campagne', kind: 'capture', img: IMG.campagne, usable: true, file: 'captures/store-iphone-interface-campagne-fr.png', desc: 'La carte de la campagne : le chemin des niveaux dans la forêt, le niveau 10 en cours.', crops: [C('ensemble', 0, 0, 100, 100), C('chemin', 20, 22, 60, 56)] },
        { id: 'avent-01-solution', kind: 'capture', img: IMG.solution, usable: false, warn: true, file: 'captures/noel/avent/avent-01-solution.png', desc: 'L’écran « Bravo ! » de l’énigme n°1 : il nomme le coupable (le gobelin). À n’utiliser qu’après la publication de la solution.', crops: [C('ensemble', 0, 0, 100, 100), C('bravo', 8, 18, 84, 34)] },
        { id: 'partie-niveau-9.mov', kind: 'clip', img: IMG.jeu, usable: true, dur: '0:42', file: 'medias/partie-niveau-9.mov', desc: 'Une partie filmée du niveau 9, du premier suspect placé jusqu’à l’accusation. Son coupé par défaut.', crops: [C('ensemble', 0, 0, 100, 100)], moments: [['0:03–0:08', 'Premier suspect placé'], ['0:19–0:25', 'L’indice qui débloque tout'], ['0:36–0:42', 'Accusation et victoire']] },
        { id: 'affiche-noel.png', kind: 'générée', img: IMG.dessus, usable: true, file: 'generated/affiche-noel.png', desc: 'Image générée par Codex pendant une réponse de l’Atelier : le château enneigé pour une couverture.', crops: [C('ensemble', 0, 0, 100, 100)] },
        { id: 'IMG_2041.HEIC', kind: 'en attente', img: IMG.campagne, pending: true, usable: false, file: 'medias/IMG_2041.jpg', desc: 'Pas encore analysée : Claude la décrira et proposera ses cadrages.', crops: [] },
        { id: 'IMG_2042.HEIC', kind: 'en attente', img: IMG.temo, pending: true, usable: false, file: 'medias/IMG_2042.jpg', desc: 'Pas encore analysée : Claude la décrira et proposera ses cadrages.', crops: [] }
      ] },
      odyssea: { total: '22 visuels, 9 utilisables', first: 'portrait-vorn', items: [
        { id: 'portrait-vorn', kind: 'capture', img: IMG.vorn, usable: true, file: 'visuels/portrait-vorn-web-en.png', desc: 'Portrait réaliste et isolé de deux Vorn, des êtres longilignes en robes noires, devant une planète géante.', crops: [C('ensemble', 0, 0, 100, 100), C('visages', 10, 10, 80, 30)] },
        { id: 'portrait-mareth', kind: 'capture', img: IMG.mareth, usable: true, file: 'visuels/portrait-mareth-web-en.png', desc: 'Portrait de deux Mareth, des êtres amphibies à la peau bleu ardoise, devant une cité au bord de l’eau.', crops: [C('ensemble', 0, 0, 100, 100), C('visages', 8, 8, 84, 30)] },
        { id: 'portrait-elarans', kind: 'capture', img: IMG.elarans, usable: true, file: 'visuels/portrait-elarans-web-en.png', desc: 'Portrait de deux Elarans humains, une femme et un homme en tenue de voyage, devant une ville et des collines.', crops: [C('ensemble', 0, 0, 100, 100), C('visages', 6, 14, 88, 28)] },
        { id: 'icone', kind: 'illustration', img: IMG.icon, usable: true, file: 'assets/brand/odyssea-512.png', desc: 'Icône d’Odyssea. Réservée à l’écran de fin.', crops: [C('ensemble', 0, 0, 100, 100)] }
      ] }
    };
    const L = LIB[p.id];
    if (!L) return { pname: p.name, title: 'Médiathèque', empty: true, full: false, hasPending: false };
    if (s.forId !== p.id) s = { filter: 'all', sel: L.first, crop: 0, usable: s.usable };
    const set = (patch) => this.setState(Object.assign({ forId: p.id, filter: s.filter, sel: s.sel, crop: s.crop }, patch));
    const isUsable = (it) => (s.usable[it.id] !== undefined ? s.usable[it.id] : it.usable);
    const KINDS = [['all', 'Tout'], ['capture', 'Captures'], ['clip', 'Clips'], ['illustration', 'Illustrations'], ['générée', 'Générées'], ['en attente', 'En attente']];
    const filters = KINDS.map(([id, label]) => {
      const count = id === 'all' ? L.items.length : L.items.filter((x) => x.kind === id).length;
      const on = s.filter === id;
      return { label, count: String(count), on, show: count > 0, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#C9CDD6', cfg: on ? '#4A4E5B' : '#868B98', go: () => set({ filter: id }) };
    }).filter((f) => f.show);
    const tiles = L.items.filter((x) => s.filter === 'all' || x.kind === s.filter).map((x) => {
      const u = isUsable(x);
      return {
        name: x.id, img: x.img, isClip: x.kind === 'clip', pending: !!x.pending, warn: !!x.warn && !u,
        badge: x.kind === 'clip' ? 'clip ' + x.dur : x.kind,
        dot: x.pending ? '#F2B84B' : u ? '#5CD69B' : '#5A5F6B', op: x.pending ? 0.6 : 1,
        ring: s.sel === x.id ? '0 0 0 2px #0D0E12, 0 0 0 4px #F1F2F4' : 'none',
        pick: () => set({ sel: s.sel === x.id ? null : x.id, crop: 0 })
      };
    });
    const it = L.items.find((x) => x.id === s.sel);
    const sel = it ? {
      file: it.file, img: it.img, alt: it.desc, desc: it.desc, isClip: it.kind === 'clip', usable: isUsable(it),
      usableNote: it.pending ? 'en attente de l’analyse' : it.warn ? 'Claude l’a mise de côté' : 'Claude l’utilise quand il écrit',
      moments: (it.moments || []).map(([range, name]) => ({ range, name })),
      crops: it.crops.map((c, i) => {
        const on = s.crop === i;
        return {
          name: c.name, on, x: c.x + '%', y: c.y + '%', w: c.w + '%', h: c.h + '%',
          border: on ? '2px solid #FFD866' : (i === 0 ? '1px dashed rgba(255,255,255,0.35)' : '1px solid rgba(255,255,255,0.55)'),
          fill: on && i > 0 ? 'rgba(255,216,102,0.12)' : 'transparent',
          tagBg: on ? '#FFD866' : 'rgba(0,0,0,0.6)', tagFg: on ? '#1A1406' : '#FFFFFF',
          chipBd: on ? '#FFD866' : '#2C2F38', chipBg: on ? 'rgba(255,216,102,0.12)' : 'transparent', chipFg: on ? '#FFD866' : '#C9CDD6',
          go: () => set({ crop: i })
        };
      })
    } : {};
    return {
      pname: p.name, title: L.total, empty: false, full: true, hasPending: L.items.some((x) => x.pending),
      filters, tiles, hasSel: !!it, sel,
      close: () => set({ sel: null }),
      toggleUsable: () => { if (it) this.setState({ forId: p.id, filter: s.filter, sel: s.sel, crop: s.crop, usable: Object.assign({}, s.usable, { [it.id]: !isUsable(it) }) }); }
    };
  }
}
return Component;
});
