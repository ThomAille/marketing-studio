/* Écran « Bilan » de la maquette : gabarit puis logique. */
DC.define('Bilan', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 20px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <sc-if value="{{empty}}" hint-placeholder-val="{{false}}">
    <div style="display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; padding: 90px 24px; border: 1px dashed #2C2F38; border-radius: 16px">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Bilan</div>
      <h1 style="margin: 0; font-size: 26px; font-weight: 600; letter-spacing: -0.02em">Pas encore de bilan</h1>
      <p style="margin: 0; max-width: 480px; color: #AEB2BD; font-size: 14px">{{emptyText}}</p>
      <button style="margin-top: 6px; height: 38px; padding: 0 18px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer">Construire avec OpenClaudia</button>
    </div>
  </sc-if>

  <sc-if value="{{full}}" hint-placeholder-val="{{true}}">
    <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px">
      <div style="flex: 1 1 420px; min-width: 0">
        <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Bilan · content-calendar</div>
        <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">Du 29 novembre au 5 décembre</h1>
        <p style="margin: 6px 0 0; font-size: 14px; color: #AEB2BD">Première semaine de vidéos. Bilan écrit le 5 décembre ; le prochain arrive le 2 janvier.</p>
      </div>
      <button style="height: 34px; padding: 0 14px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #E3E5EA; font: inherit; font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 8px; cursor: pointer"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 1-15 6.7L3 16M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M3 21v-5h5"></path></svg>Mettre à jour avec OpenClaudia</button>
    </div>

    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px">
      <sc-for list="{{kpis}}" as="k" hint-placeholder-count="4">
        <div style="display: flex; flex-direction: column; gap: 6px; padding: 16px 18px; border-radius: 13px; border: 1px solid #24262E; background: #15161C">
          <span style="font-size: 12.5px; color: #AEB2BD">{{k.label}}</span>
          <span style="font-size: 26px; line-height: 1.1; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums">{{k.value}}</span>
          <sc-if value="{{k.warn}}" hint-placeholder-val="{{false}}"><span style="align-self: flex-start; display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; color: #F2B84B; padding: 1px 7px; border-radius: 999px; background: rgba(242,184,75,0.12)"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 8v5M12 17h.01"></path></svg>Sous le repère</span></sc-if>
          <span style="font-size: 12px; color: #868B98">{{k.sub}}</span>
        </div>
      </sc-for>
    </div>

    <section style="display: flex; flex-direction: column; gap: 14px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px">
        <div style="flex: 1 1 260px">
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Vues par vidéo</h2>
          <span style="font-size: 12px; color: #868B98">Relevées 2 à 5 jours après la publication. Survole une barre pour le détail.</span>
        </div>
        <div role="group" aria-label="Réseau" style="display: flex; gap: 4px; padding: 3px; border-radius: 10px; background: #0D0E12; border: 1px solid #24262E">
          <sc-for list="{{netFilters}}" as="f" hint-placeholder-count="4">
            <button onClick="{{f.go}}" aria-pressed="{{f.on}}" style="height: 26px; padding: 0 10px; border-radius: 7px; border: none; font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; display: flex; align-items: center; gap: 6px; background: {{f.bg}}; color: {{f.fg}}"><sc-if value="{{f.hasDot}}" hint-placeholder-val="{{true}}"><span style="width: 8px; height: 8px; border-radius: 2px; background: {{f.c}}"></span></sc-if>{{f.label}}</button>
          </sc-for>
        </div>
        <button onClick="{{toggleTable}}" aria-pressed="{{asTable}}" style="height: 32px; padding: 0 11px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12px; cursor: pointer">{{tableLabel}}</button>
      </div>

      <div style="display: flex; flex-wrap: wrap; gap: 14px">
        <sc-for list="{{legend}}" as="l" hint-placeholder-count="3"><span style="display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: #C9CDD6"><span style="width: 10px; height: 10px; border-radius: 3px; background: {{l.c}}"></span>{{l.label}}<span style="font-family: 'Geist Mono', monospace; color: #868B98">{{l.total}}</span></span></sc-for>
      </div>

      <sc-if value="{{asChart}}" hint-placeholder-val="{{true}}">
        <div style="display: flex; flex-direction: column; gap: 4px">
          <sc-for list="{{rows}}" as="r" hint-placeholder-count="9">
            <div onMouseEnter="{{r.enter}}" onMouseLeave="{{r.leave}}" style="display: flex; flex-wrap: wrap; align-items: center; gap: 4px 14px; padding: 5px 8px; border-radius: 8px; background: {{r.rowBg}}">
              <span style="flex: 0 0 280px; min-width: 0; font-size: 12.5px; color: #D9DCE2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{r.label}}</span>
              <div style="flex: 1 1 240px; display: flex; align-items: center; gap: 8px; min-width: 0">
                <div style="flex: none; display: flex; gap: 2px; height: 14px; width: {{r.width}}">
                  <sc-for list="{{r.segs}}" as="sg" hint-placeholder-count="3"><span title="{{sg.title}}" style="height: 100%; flex-basis: 0; flex-grow: {{sg.v}}; background: {{sg.c}}; border-radius: {{sg.radius}}"></span></sc-for>
                </div>
                <span style="font-family: 'Geist Mono', monospace; font-size: 11.5px; color: #C9CDD6; white-space: nowrap">{{r.value}}</span>
              </div>
              <sc-if value="{{r.hover}}" hint-placeholder-val="{{false}}"><span style="flex: 1 1 100%; padding-left: 294px; box-sizing: border-box; font-size: 11.5px; color: #AEB2BD">{{r.detail}}</span></sc-if>
            </div>
          </sc-for>
        </div>
      </sc-if>
      <sc-if value="{{asTable}}" hint-placeholder-val="{{false}}">
        <div style="overflow-x: auto">
          <table style="width: 100%; min-width: 560px; border-collapse: collapse; font-size: 12.5px">
            <thead><tr>
              <th style="text-align: left; padding: 7px 10px; color: #868B98; font-weight: 500; border-bottom: 1px solid #22242B">Vidéo</th>
              <th style="text-align: right; padding: 7px 10px; color: #868B98; font-weight: 500; border-bottom: 1px solid #22242B">TikTok</th>
              <th style="text-align: right; padding: 7px 10px; color: #868B98; font-weight: 500; border-bottom: 1px solid #22242B">YouTube</th>
              <th style="text-align: right; padding: 7px 10px; color: #868B98; font-weight: 500; border-bottom: 1px solid #22242B">Instagram</th>
              <th style="text-align: right; padding: 7px 10px; color: #868B98; font-weight: 500; border-bottom: 1px solid #22242B">Total</th>
            </tr></thead>
            <tbody>
              <sc-for list="{{tableRows}}" as="t" hint-placeholder-count="9">
                <tr>
                  <td style="padding: 7px 10px; border-bottom: 1px solid #1F2128">{{t.label}}</td>
                  <td style="padding: 7px 10px; border-bottom: 1px solid #1F2128; text-align: right; font-family: 'Geist Mono', monospace">{{t.tt}}</td>
                  <td style="padding: 7px 10px; border-bottom: 1px solid #1F2128; text-align: right; font-family: 'Geist Mono', monospace">{{t.yt}}</td>
                  <td style="padding: 7px 10px; border-bottom: 1px solid #1F2128; text-align: right; font-family: 'Geist Mono', monospace">{{t.ig}}</td>
                  <td style="padding: 7px 10px; border-bottom: 1px solid #1F2128; text-align: right; font-family: 'Geist Mono', monospace; font-weight: 600">{{t.total}}</td>
                </tr>
              </sc-for>
            </tbody>
          </table>
        </div>
      </sc-if>
    </section>

    <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">
      <section style="flex: 1 1 380px; min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div>
          <h2 style="margin: 0; font-size: 15px; font-weight: 600">Piliers en décembre</h2>
          <span style="font-size: 12px; color: #868B98">Part prévue et publiée, la marque blanche indique la part visée</span>
        </div>
        <sc-for list="{{pillars}}" as="pl" hint-placeholder-count="5">
          <div style="display: flex; flex-direction: column; gap: 5px">
            <div style="display: flex; justify-content: space-between; gap: 8px; font-size: 12.5px"><span>{{pl.name}}</span><span style="font-family: 'Geist Mono', monospace; color: {{pl.fg}}">{{pl.label}}</span></div>
            <div style="position: relative; height: 8px; border-radius: 4px; background: #22242B">
              <span style="position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; background: #8E93A0; width: {{pl.w}}"></span>
              <span style="position: absolute; top: -3px; bottom: -3px; width: 2px; border-radius: 1px; background: #F1F2F4; left: {{pl.target}}"></span>
            </div>
          </div>
        </sc-for>
      </section>

      <section style="flex: 1 1 380px; min-width: 0; display: flex; flex-direction: column; gap: 10px">
        <div style="display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
          <h2 style="margin: 0; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#5CD69B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 7l-8.5 8.5-5-5L2 17M16 7h6v6"></path></svg>Ce qui marche</h2>
          <sc-for list="{{tops}}" as="t" hint-placeholder-count="3">
            <div style="font-size: 12.5px; line-height: 1.5"><span style="font-weight: 600">{{t.title}}</span> <span style="color: #AEB2BD">{{t.why}}</span></div>
          </sc-for>
        </div>
        <div style="display: flex; flex-direction: column; gap: 10px; padding: 16px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
          <h2 style="margin: 0; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#F2B84B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 17l-8.5-8.5-5 5L2 7M16 17h6v-6"></path></svg>Ce qui ne marche pas</h2>
          <sc-for list="{{flops}}" as="t" hint-placeholder-count="2">
            <div style="font-size: 12.5px; line-height: 1.5"><span style="font-weight: 600">{{t.title}}</span> <span style="color: #AEB2BD">{{t.why}}</span></div>
          </sc-for>
        </div>
      </section>
    </div>

    <section style="display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <h2 style="margin: 0; font-size: 15px; font-weight: 600">Ce qu’on change</h2>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px">
        <sc-for list="{{decisions}}" as="d" hint-placeholder-count="4">
          <div style="display: flex; gap: 10px; padding: 12px; border-radius: 11px; background: #0D0E12; border: 1px solid #22242B">
            <span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: #7D8290; flex: none; padding-top: 1px">{{d.n}}</span>
            <span style="font-size: 12.5px; line-height: 1.5; color: #D9DCE2">{{d.text}}</span>
          </div>
        </sc-for>
      </div>
    </section>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { net: 'all', table: false, hover: -1 };
  }
  renderVals() {
    const s = this.state;
    const p = this.props.project || { id: 'qatlr', name: 'Qui a tué le Roi ?' };
    if (p.id !== 'qatlr') {
      return {
        empty: true, full: false, pname: p.name,
        emptyText: p.id === 'odyssea'
          ? 'Les chiffres de TikTok et YouTube arrivent déjà. Construis la stratégie de contenu d’abord : le bilan compare ce qui est publié à ce qui était prévu.'
          : 'Le projet n’a encore rien publié. Le premier bilan arrive une semaine après le premier post, avec la métrique choisie dans la croissance.'
      };
    }
    const NETS = [['tt', 'TikTok', '#338CED'], ['yt', 'YouTube', '#E76624'], ['ig', 'Instagram', '#00A888']];
    const VIDEOS = [
      ['Un sudoku… mais avec un meurtre', 561, 50, 76],
      ['Cette nuit, quelqu’un a volé les cadeaux du château', 533, 164, 31],
      ['Une seule règle à retenir', 544, 0, 0],
      ['Tu es sur Android ? Ce jeu est enfin pour toi.', 194, 15, 48],
      ['Le château en novembre… et en décembre', 32, 41, 39],
      ['Énigme n°2 : un seul suspect ment. Lequel ?', 63, 21, 18],
      ['Énigme n°3 : tu trouves le voleur ?', 64, 19, 17],
      ['Énigme n°4 : quelqu’un ment… mais qui ?', 58, 18, 19],
      ['Cette nuit, quelqu’un va voler les cadeaux du château', 0, 30, 16]
    ];
    const fmt = (n) => n >= 1000 ? Math.floor(n / 1000) + ' ' + String(n % 1000).padStart(3, '0') : String(n);
    const active = NETS.filter((n) => s.net === 'all' || s.net === n[0]);
    const val = (v, key) => v[1 + NETS.findIndex((n) => n[0] === key)];
    const totalOf = (v) => active.reduce((a, n) => a + val(v, n[0]), 0);
    const sorted = VIDEOS.slice().sort((a, b) => totalOf(b) - totalOf(a));
    const max = Math.max.apply(null, sorted.map(totalOf)) || 1;
    const rows = sorted.map((v, i) => {
      const total = totalOf(v);
      const segs = active.filter((n) => val(v, n[0]) > 0);
      return {
        label: v[0], value: fmt(total) + ' vues', width: 'calc((100% - 84px) * ' + Math.max(0.005, total / max).toFixed(4) + ')',
        segs: segs.map((n, j) => ({ v: val(v, n[0]), c: n[2], title: n[1] + ' : ' + val(v, n[0]) + ' vues', radius: segs.length === 1 ? '4px' : j === 0 ? '4px 0 0 4px' : j === segs.length - 1 ? '0 4px 4px 0' : '0' })),
        hover: s.hover === i, rowBg: s.hover === i ? '#1C1E25' : 'transparent',
        detail: NETS.map((n) => n[1] + ' ' + val(v, n[0])).join(' · '),
        enter: () => this.setState({ hover: i }), leave: () => this.setState({ hover: -1 })
      };
    });
    const sums = NETS.map((n) => VIDEOS.reduce((a, v) => a + val(v, n[0]), 0));
    const legend = active.map((n) => ({ label: n[1], c: n[2], total: fmt(sums[NETS.indexOf(n)]) }));
    const netFilters = [['all', 'Tous', '']].concat(NETS).map(([id, label, c]) => {
      const on = s.net === id;
      return { label, c, hasDot: !!c, on, bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#C9CDD6', go: () => this.setState({ net: id, hover: -1 }) };
    });
    const PILLARS = [['Énigmes', 71, 25], ['Apprendre à démasquer', 12, 30], ['Le jeu', 12, 20], ['Défis du détective', 3, 15], ['Histoire du jeu', 3, 10]];
    return {
      empty: false, full: true, pname: p.name,
      kpis: [
        { label: 'Vues', value: '2 670', sub: 'TikTok 77 % · YouTube 13 % · Instagram 10 %' },
        { label: 'Publications en ligne', value: '24 sur 27', sub: 'le teaser n’est jamais parti sur TikTok' },
        { label: 'J’aime par vue sur TikTok', value: '0,8 %', sub: 'repère de la méthode : 2 à 6 %', warn: true },
        { label: 'Téléchargements iOS', value: '5', sub: '18 la semaine d’avant, par le bouche-à-oreille' }
      ],
      netFilters, legend, rows,
      asTable: s.table, asChart: !s.table, tableLabel: s.table ? 'Voir le graphique' : 'Voir en tableau',
      toggleTable: () => this.setState({ table: !s.table }),
      tableRows: VIDEOS.map((v) => ({ label: v[0], tt: v[1], yt: v[2], ig: v[3], total: v[1] + v[2] + v[3] })),
      pillars: PILLARS.map(([name, got, aim]) => ({ name, w: got + '%', target: aim + '%', label: got + ' % · visé ' + aim + ' %', fg: Math.abs(got - aim) > 10 ? '#F2C66E' : '#AEB2BD' })),
      tops: [
        { title: 'Les vidéos qui se comprennent seules.', why: 'Sudoku-meurtre, une seule règle et l’énigme n°1 font environ 9 fois plus que les énigmes numérotées.' },
        { title: '« Un sudoku… mais avec un meurtre ».', why: 'Les 2 seuls commentaires de la semaine : la question se répond en un mot.' },
        { title: 'La sortie Android.', why: '234 vues en 6 heures, plus que chacune des énigmes n°2 à 5 en plusieurs jours.' }
      ],
      flops: [
        { title: 'Les énigmes n°2 à 4.', why: 'Autour de 60 vues sur TikTok, 0 commentaire : le numéro dit à un inconnu qu’il a raté le début.' },
        { title: 'Le teaser « ce soir ».', why: '42 vues : resté en brouillon dans la boîte TikTok, qui fait 77 % des vues.' }
      ],
      decisions: [
        'Énigmes n°8 à 24 : une accroche qui tient seule pour qui n’a pas vu le début, le numéro passe dans la légende.',
        'Proposer les suspects au choix (« Le mage, la sorcière ou le gobelin ? ») pour qu’un commentaire ne coûte qu’un mot.',
        'Plus jamais deux vidéos à moins de 6 heures d’écart le même jour.',
        'En janvier, revenir aux parts de la stratégie, avec plus de vidéos qui expliquent le jeu en une phrase.'
      ].map((text, i) => ({ text, n: String(i + 1).padStart(2, '0') }))
    };
  }
}
return Component;
});
