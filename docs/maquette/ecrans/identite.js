/* Écran « Identite » de la maquette : gabarit puis logique. */
DC.define('Identite', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 22px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px">
    <div style="flex: 1 1 420px; min-width: 0">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Identité visuelle</div>
      <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">L’allure de toutes tes vidéos</h1>
      <p style="margin: 6px 0 0; max-width: 640px; font-size: 14px; color: #AEB2BD">Couleurs, polices, cartes de texte et écran de fin. Chaque changement s’enregistre et refait les prochaines vidéos du calendrier.</p>
    </div>
    <div style="display: flex; align-items: center; gap: 10px">
      <span style="display: flex; align-items: center; gap: 6px; font-size: 12px; color: {{savedFg}}"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{savedFg}}"></span>{{saved}}</span>
      <button style="height: 34px; padding: 0 14px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #E3E5EA; font: inherit; font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 8px; cursor: pointer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4"></path></svg>Proposer une identité avec Claude</button>
    </div>
  </div>

  <div style="display: flex; flex-wrap: wrap; gap: 24px; align-items: flex-start">
    <div style="flex: 999 1 480px; min-width: 0; display: flex; flex-direction: column; gap: 16px">

      <section style="display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Couleurs</h2>
          <span style="font-size: 12px; color: #868B98">Clique une pastille pour l’essayer</span>
        </div>
        <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 8px">
          <sc-for list="{{palettes}}" as="pl" hint-placeholder-count="3">
            <button onClick="{{pl.go}}" aria-pressed="{{pl.on}}" style="display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 11px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{pl.bd}}; background: {{pl.bg}}">
              <span style="display: flex; height: 22px; border-radius: 6px; overflow: hidden">
                <sc-for list="{{pl.colors}}" as="c" hint-placeholder-count="5"><span style="flex: 1; background: {{c}}"></span></sc-for>
              </span>
              <span style="font-size: 12.5px; font-weight: 500">{{pl.name}}</span>
            </button>
          </sc-for>
        </div>
        <div style="display: flex; flex-direction: column">
          <sc-for list="{{roles}}" as="r" hint-placeholder-count="5">
            <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; padding: 10px 0; border-top: 1px solid #1F2128">
              <span style="width: 34px; height: 34px; border-radius: 9px; flex: none; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); background: {{r.value}}"></span>
              <span style="flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column">
                <span style="font-size: 13px; font-weight: 600">{{r.label}}</span>
                <span style="font-size: 12px; color: #868B98">{{r.use}}</span>
              </span>
              <span style="display: flex; align-items: center; gap: 6px">
                <sc-for list="{{r.alts}}" as="a" hint-placeholder-count="3"><button onClick="{{a.go}}" aria-label="{{a.aria}}" style="width: 20px; height: 20px; padding: 0; border-radius: 50%; cursor: pointer; border: 2px solid {{a.ring}}; background: {{a.value}}"></button></sc-for>
              </span>
              <span style="flex: 0 0 74px; font-family: 'Geist Mono', monospace; font-size: 12px; color: #C9CDD6; padding: 5px 8px; border-radius: 7px; background: #0D0E12; border: 1px solid #262830; text-align: center">{{r.value}}</span>
            </div>
          </sc-for>
        </div>
      </section>

      <div style="display: flex; flex-wrap: wrap; gap: 16px">
        <section style="flex: 1 1 260px; display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Cartes de texte</h2>
          <div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px">
            <sc-for list="{{cards}}" as="cd" hint-placeholder-count="2">
              <button onClick="{{cd.go}}" aria-pressed="{{cd.on}}" style="display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: 11px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{cd.bd}}; background: {{cd.bg}}">
                <span style="padding: 9px 10px; border-radius: 8px; font-size: 12px; font-weight: 700; line-height: 1.3; background: {{cd.cardBg}}; color: {{cd.cardFg}}; font-family: {{textFamily}}">Le gobelin se tenait <span style="color: {{cd.em}}">près d’une porte</span>.</span>
                <span style="font-size: 12.5px; font-weight: 500">{{cd.label}}</span>
              </button>
            </sc-for>
          </div>
        </section>
        <section style="flex: 1 1 260px; display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Polices</h2>
          <sc-for list="{{fonts}}" as="f" hint-placeholder-count="2">
            <div style="display: flex; flex-direction: column; gap: 6px">
              <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290">{{f.role}}</span>
              <div style="display: flex; flex-wrap: wrap; gap: 6px">
                <sc-for list="{{f.options}}" as="o" hint-placeholder-count="3">
                  <button onClick="{{o.go}}" aria-pressed="{{o.on}}" style="display: flex; flex-direction: column; align-items: flex-start; gap: 1px; padding: 7px 10px; border-radius: 9px; cursor: pointer; color: inherit; font: inherit; border: 1px solid {{o.bd}}; background: {{o.bg}}">
                    <span style="font-size: 16px; line-height: 1.2; font-family: {{o.family}}">{{o.sample}}</span>
                    <span style="font-size: 11px; color: #868B98">{{o.label}}</span>
                  </button>
                </sc-for>
              </div>
            </div>
          </sc-for>
        </section>
      </div>

      <section style="display: flex; flex-wrap: wrap; align-items: center; gap: 16px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="flex: 1 1 220px; min-width: 0">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Écran de fin</h2>
          <p style="margin: 4px 0 0; font-size: 12.5px; color: #868B98">Le logo au centre avec un contour couleur vive, le fond plein écran sous un voile. Les textes se règlent par langue dans les réglages du projet.</p>
        </div>
        <div style="display: flex; gap: 10px">
          <div style="display: flex; flex-direction: column; align-items: center; gap: 6px">
            <span style="width: 64px; height: 64px; border-radius: 14px; display: flex; align-items: center; justify-content: center; overflow: hidden; border: 1px solid #2C2F38; background: {{pal.shade}}; color: {{pal.gold}}; font-size: 20px; font-weight: 700">
              <sc-if value="{{hasIcon}}" hint-placeholder-val="{{false}}"><img src="img/o-icon.png" alt="" style="width: 54px; height: 54px"></sc-if>
              <sc-if value="{{noIcon}}" hint-placeholder-val="{{true}}">{{pshort}}</sc-if>
            </span>
            <span style="font-size: 11.5px; color: #AEB2BD">Logo</span>
          </div>
          <div style="display: flex; flex-direction: column; align-items: center; gap: 6px">
            <span style="width: 64px; height: 64px; border-radius: 14px; overflow: hidden; border: 1px solid #2C2F38; background: #1C1E25"><sc-if value="{{hasImages}}" hint-placeholder-val="{{true}}"><img src="{{endImg}}" alt="" style="width: 100%; height: 100%; object-fit: cover"></sc-if></span>
            <span style="font-size: 11.5px; color: #AEB2BD">Fond</span>
          </div>
        </div>
      </section>
    </div>

    <aside aria-label="Aperçu en direct" style="flex: 1 1 300px; max-width: 330px; display: flex; flex-direction: column; align-items: center; gap: 12px">
      <div role="tablist" aria-label="Moment de la vidéo" style="display: flex; gap: 4px; padding: 3px; border-radius: 10px; background: #15161C; border: 1px solid #24262E">
        <sc-for list="{{moments}}" as="m" hint-placeholder-count="4">
          <button role="tab" aria-selected="{{m.on}}" onClick="{{m.go}}" style="height: 28px; padding: 0 10px; border-radius: 7px; border: none; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; background: {{m.bg}}; color: {{m.fg}}">{{m.label}}</button>
        </sc-for>
      </div>
      <div style="position: relative; width: 280px; aspect-ratio: 9 / 16; border-radius: 22px; overflow: hidden; box-shadow: 0 0 0 1px #2C2F38, 0 24px 60px rgba(0,0,0,0.55); background: {{pal.shade}}">
        <sc-if value="{{hasImages}}" hint-placeholder-val="{{true}}"><img src="{{shotImg}}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: {{imgOpacity}}"></sc-if>

        <sc-if value="{{mHook}}" hint-placeholder-val="{{true}}">
          <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0) 35%, {{shadeVeil}} 100%)"></div>
          <div style="position: absolute; left: 18px; right: 18px; bottom: 70px; text-align: center; font-size: 25px; line-height: 1.12; color: #FFFFFF; font-family: {{textFamily}}; font-weight: 700; text-shadow: -2px -2px 0 {{pal.ink}}, 2px -2px 0 {{pal.ink}}, -2px 2px 0 {{pal.ink}}, 2px 2px 0 {{pal.ink}}, 0 4px 14px rgba(0,0,0,0.5)">{{hook.a}}<span style="color: {{pal.gold}}">{{hook.em}}</span>{{hook.b}}</div>
        </sc-if>

        <sc-if value="{{mTop}}" hint-placeholder-val="{{false}}">
          <div style="position: absolute; top: 40px; left: 16px; right: 16px; padding: 12px 14px; border-radius: 12px; font-size: 16px; line-height: 1.3; font-weight: 700; text-align: center; box-shadow: 0 0 0 2px {{pal.gold}}; background: {{cardBg}}; color: {{cardFg}}; font-family: {{textFamily}}">{{card.a}}<span style="color: {{cardEm}}">{{card.em}}</span>{{card.b}}</div>
        </sc-if>

        <sc-if value="{{mBottom}}" hint-placeholder-val="{{false}}">
          <div style="position: absolute; bottom: 52px; left: 16px; right: 16px; padding: 12px 14px; border-radius: 12px; font-size: 16px; line-height: 1.3; font-weight: 700; text-align: center; box-shadow: 0 0 0 2px {{pal.gold}}; background: {{cardBg}}; color: {{cardFg}}; font-family: {{textFamily}}">{{card2.a}}<span style="color: {{cardEm}}">{{card2.em}}</span>{{card2.b}}</div>
        </sc-if>

        <sc-if value="{{mEnd}}" hint-placeholder-val="{{false}}">
          <div style="position: absolute; inset: 0; opacity: 0.82; background: {{pal.shade}}"></div>
          <div style="position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 16px; padding: 24px; text-align: center">
            <span style="width: 92px; height: 92px; border-radius: 22px; display: flex; align-items: center; justify-content: center; overflow: hidden; box-shadow: 0 0 0 3px {{pal.gold}}; background: {{pal.ink}}; color: {{pal.parchment}}; font-size: 30px; font-weight: 700">
              <sc-if value="{{hasIcon}}" hint-placeholder-val="{{false}}"><img src="img/o-icon.png" alt="" style="width: 80px; height: 80px"></sc-if>
              <sc-if value="{{noIcon}}" hint-placeholder-val="{{true}}">{{pshort}}</sc-if>
            </span>
            <span style="font-size: 27px; line-height: 1.1; color: {{pal.parchment}}; font-family: {{titleFamily}}">{{endTitle}}</span>
            <span style="display: flex; flex-direction: column; gap: 4px; font-size: 14px; font-weight: 700; color: {{pal.gold}}; font-family: {{textFamily}}"><span>{{end1}}</span><span style="font-size: 12px; opacity: 0.85">{{end2}}</span></span>
          </div>
        </sc-if>
      </div>
      <p style="margin: 0; max-width: 280px; text-align: center; font-size: 12px; color: #868B98">Aperçu en direct, sans rendu : c’est le lecteur de l’Atelier.</p>
    </aside>
  </div>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { pal: null, palIndex: 0, moment: 'hook', card: null, title: null, text: null, touched: false, forId: null };
  }
  renderVals() {
    const p = this.props.project || { id: 'qatlr', name: 'Qui a tué le Roi ?', short: 'QR' };
    let s = this.state;
    const B = (id) => DC.img(id);
    const P = {
      qatlr: {
        palettes: [
          ['Actuelle', { gold: '#E3A83A', accent: '#B3122E', ink: '#2B1745', parchment: '#F8EBC8', shade: '#1A0F2B' }],
          ['Noël au château', { gold: '#F2C14E', accent: '#C8102E', ink: '#1D3B2A', parchment: '#FBF3DD', shade: '#0F2418' }],
          ['Nuit royale', { gold: '#9FD3FF', accent: '#6C4CFF', ink: '#10152E', parchment: '#EEF2FF', shade: '#0A0E22' }]
        ],
        card: 'light', title: 'New Rocker', text: 'Fredoka', icon: false, images: true,
        shot: { hook: B('1a5aca801cbf32bb79479922207d2060'), top: B('581fabea67c8d2cc6b9d62d3734b2968'), bottom: B('6b42980a2f43c73a7852e7d6dd36aca7'), end: B('4ead30f5151f926a0eda5b2769040866') },
        hook: ['Énigme n°6 : ', 'un seul', ' suspect ment. Lequel ?'], cardA: ['Le gobelin se tenait ', 'près d’une porte', '.'], cardB: ['Un seul ment : ', 'c’est le coupable', '.'],
        endTitle: 'Qui a tué le Roi ?', end: ['Gratuit sur iPhone et Android', 'App Store · Google Play'],
        titles: [['New Rocker', 'projet', '\'New Rocker\', serif'], ['Fredoka', 'projet', 'Fredoka, sans-serif'], ['Geist', 'app', 'Geist, sans-serif']],
        texts: [['Fredoka', 'projet', 'Fredoka, sans-serif'], ['Geist', 'app', 'Geist, sans-serif']]
      },
      odyssea: {
        palettes: [
          ['Actuelle', { gold: '#FF8A3D', accent: '#FF8A3D', ink: '#0B0D17', parchment: '#F3EFE6', shade: '#06070C' }],
          ['Nébuleuse', { gold: '#7FD6FF', accent: '#B47CFF', ink: '#0B0D17', parchment: '#EEF4FF', shade: '#070912' }],
          ['Signal', { gold: '#D7FF3D', accent: '#FF8A3D', ink: '#0B0D17', parchment: '#F3EFE6', shade: '#0B0D17' }]
        ],
        card: 'dark', title: 'Michroma', text: 'Oxanium', icon: true, images: true,
        shot: { hook: B('50496e0be1630861d2560f9f60e94b96'), top: B('9c63add3b09d619d1c0413867268eb58'), bottom: B('f119e8ecd5f23038a223800080d07aaa'), end: B('9c63add3b09d619d1c0413867268eb58') },
        hook: ['It was the ', 'Vorn', '. Daylight burns their eyes.'], cardA: ['Four peoples, ', 'four homeworlds', '.'], cardB: ['Your commanders ', 'act while you sleep', '.'],
        endTitle: 'ODYSSEA', end: ['Play on your computer, no sign-up', 'odyssea.space'],
        titles: [['Michroma', 'projet', 'Michroma, sans-serif'], ['Oxanium', 'projet', 'Oxanium, sans-serif'], ['Geist', 'app', 'Geist, sans-serif']],
        texts: [['Oxanium', 'projet', 'Oxanium, sans-serif'], ['Geist', 'app', 'Geist, sans-serif']]
      },
      ecrire: {
        palettes: [
          ['Actuelle', { gold: '#FFC577', accent: '#D0643C', ink: '#376B58', parchment: '#E8F9F7', shade: '#1F3D33' }],
          ['Bleu d’encre', { gold: '#A3CABC', accent: '#D0643C', ink: '#273777', parchment: '#FFFFFF', shade: '#1B2655' }]
        ],
        card: 'light', title: 'Caveat', text: 'Montserrat', icon: false, images: false, shot: {},
        hook: ['Une histoire ', 'écrite en classe', ', imprimée comme un vrai livre.'], cardA: ['Les livres sont ', 'financés par les familles', '.'], cardB: ['Validé dès ', 'cinq précommandes', '.'],
        endTitle: 'Écrivons une histoire', end: ['Toujours gratuit pour l’école', 'Offre écoles sur le site'],
        titles: [['Caveat', 'projet', "'Caveat', cursive"], ['Montserrat', 'projet', "'Montserrat', sans-serif"], ['Geist', 'app', 'Geist, sans-serif']],
        texts: [['Montserrat', 'projet', "'Montserrat', sans-serif"], ['Geist', 'app', 'Geist, sans-serif']]
      },
      nakiros: {
        palettes: [
          ['Depuis DESIGN.md', { gold: '#5BC6CC', accent: '#5BC6CC', ink: '#0E1114', parchment: '#F1F2F4', shade: '#0B0D10' }]
        ],
        card: 'dark', title: 'Space Mono', text: 'Geist', icon: false, images: false, shot: {},
        hook: ['Pourquoi ', 'tes skills ratent', ', et comment le voir.'], cardA: ['Nakiros lit ', 'tes conversations', '.'], cardB: ['Tout reste ', 'sur ta machine', '.'],
        endTitle: 'Nakiros', end: ['Open source, local-first', 'github.com'],
        titles: [['Space Mono', 'projet', "'Space Mono', 'Geist Mono', monospace"], ['Geist', 'app', 'Geist, sans-serif']], texts: [['Geist', 'app', 'Geist, sans-serif']]
      },
      thomas: {
        palettes: [
          ['Par défaut', { gold: '#3FB6A8', accent: '#3FB6A8', ink: '#0D1F1D', parchment: '#F4F1EA', shade: '#0B1514' }],
          ['Encre', { gold: '#F1F2F4', accent: '#3FB6A8', ink: '#111217', parchment: '#F1F2F4', shade: '#111217' }]
        ],
        card: 'light', title: 'Geist', text: 'Geist', icon: false, images: false, shot: {},
        hook: ['Ici, ', 'ton accroche', ' avec ta couleur vive.'], cardA: ['Une carte de texte, ', 'un mot en avant', '.'], cardB: ['Une seconde carte ', 'en bas', '.'],
        endTitle: 'Thomas Ailleaume', end: ['Le texte de fin', 'se règle par langue'],
        titles: [['Geist', 'app', 'Geist, sans-serif']], texts: [['Geist', 'app', 'Geist, sans-serif']]
      }
    };
    const D = P[p.id] || P.qatlr;
    if (s.forId !== p.id) s = { pal: null, palIndex: 0, moment: s.moment, card: null, title: null, text: null, touched: false };
    const pal = s.pal || D.palettes[0][1];
    const card = s.card || D.card;
    const titleName = s.title || D.title, textName = s.text || D.text;
    const fam = (list, name) => (list.find((x) => x[0] === name) || list[0])[2];
    const titleFamily = fam(D.titles, titleName), textFamily = fam(D.texts, textName);
    const save = (patch) => this.setState(Object.assign({ forId: p.id, pal, palIndex: s.palIndex, card, title: titleName, text: textName, touched: true, moment: s.moment }, patch));
    const ROLES = [
      ['gold', 'Couleur vive', 'Mots en couleur de l’accroche, contour des cartes et du logo, lignes de fin'],
      ['accent', 'Mise en avant', 'Mots en couleur dans les cartes de texte'],
      ['ink', 'Encre', 'Contour des titres, texte des cartes claires'],
      ['parchment', 'Papier', 'Fond des cartes claires, titre de l’écran de fin'],
      ['shade', 'Fond sombre', 'Voile derrière l’accroche, fond de l’écran de fin']
    ];
    const roles = ROLES.map(([key, label, use]) => {
      const seen = [];
      D.palettes.forEach((x) => { if (seen.indexOf(x[1][key]) < 0) seen.push(x[1][key]); });
      return { label, use, value: pal[key], alts: seen.map((v) => ({ value: v, aria: label + ' ' + v, ring: v === pal[key] ? '#F1F2F4' : 'transparent', go: () => save({ pal: Object.assign({}, pal, { [key]: v }), palIndex: -1 }) })) };
    });
    const palettes = D.palettes.map(([name, colors], i) => {
      const on = s.palIndex === i && (!!s.pal || i === 0);
      return { name, on, colors: [colors.gold, colors.accent, colors.ink, colors.parchment, colors.shade], bd: on ? '#F1F2F4' : '#2A2D35', bg: on ? '#1C1E25' : 'transparent', go: () => save({ pal: colors, palIndex: i }) };
    });
    const cardLook = (kind) => kind === 'light' ? { bg: pal.parchment, fg: pal.ink, em: pal.accent } : { bg: pal.shade, fg: pal.parchment, em: pal.gold };
    const cards = [['light', 'Claire'], ['dark', 'Sombre']].map(([id, label]) => {
      const on = card === id, lk = cardLook(id);
      return { label, on, bd: on ? '#F1F2F4' : '#2A2D35', bg: on ? '#1C1E25' : 'transparent', cardBg: lk.bg, cardFg: lk.fg, em: lk.em, go: () => save({ card: id }) };
    });
    const fonts = [
      { role: 'Titres', list: D.titles, cur: titleName, key: 'title', sample: D.endTitle },
      { role: 'Textes', list: D.texts, cur: textName, key: 'text', sample: 'Un seul ment' }
    ].map((f) => ({
      role: f.role,
      options: f.list.map(([name, origin, family]) => {
        const on = f.cur === name;
        return { label: name + ' · ' + (origin === 'app' ? 'livrée avec l’app' : 'du projet'), sample: f.sample, family, on, bd: on ? '#F1F2F4' : '#2A2D35', bg: on ? '#1C1E25' : 'transparent', go: () => save({ [f.key]: name }) };
      })
    }));
    const MOM = [['hook', 'Accroche'], ['top', 'Carte haut'], ['bottom', 'Carte bas'], ['end', 'Fin']];
    const moments = MOM.map(([id, label]) => {
      const on = s.moment === id;
      return { label, on, bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#AEB2BD', go: () => this.setState({ moment: id }) };
    });
    const lk = cardLook(card);
    const hex2rgba = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
    const T = (x) => ({ a: x[0], em: x[1], b: x[2] });
    return {
      pname: p.name, pshort: p.short || 'QR', pal, palettes, roles, cards, fonts, moments,
      saved: s.touched ? 'Enregistré à l’instant · 12 vidéos à refaire' : 'Tout est enregistré', savedFg: s.touched ? '#F2B84B' : '#5CD69B',
      titleFamily, textFamily, hasIcon: D.icon, noIcon: !D.icon, hasImages: D.images,
      shotImg: D.shot[s.moment] || '', endImg: D.shot.end || '', imgOpacity: s.moment === 'end' ? 0.9 : 1,
      shadeVeil: hex2rgba(pal.shade, 0.92),
      mHook: s.moment === 'hook', mTop: s.moment === 'top', mBottom: s.moment === 'bottom', mEnd: s.moment === 'end',
      hook: T(D.hook), card: T(D.cardA), card2: T(D.cardB), cardBg: lk.bg, cardFg: lk.fg, cardEm: lk.em,
      endTitle: D.endTitle, end1: D.end[0], end2: D.end[1]
    };
  }
}
return Component;
});
