/* Écran « Projet » de la maquette : gabarit puis logique. */
DC.define('Projet', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 20px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <section style="display: flex; flex-wrap: wrap; gap: 24px; padding: 26px 28px; border-radius: 16px; border: 1px solid {{p.line}}; background: {{p.wash}}">
    <div style="flex: 999 1 460px; min-width: 0; display: flex; flex-direction: column; gap: 14px">
      <div style="display: flex; align-items: center; gap: 16px">
        <div style="width: 60px; height: 60px; border-radius: 16px; flex: none; display: flex; align-items: center; justify-content: center; font-size: 21px; font-weight: 700; color: #0D0E12; background: {{p.color}}">{{p.short}}</div>
        <div style="min-width: 0">
          <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #AEB2BD">{{d.eyebrow}}</div>
          <h1 style="margin: 4px 0 0; font-size: 34px; line-height: 1.1; font-weight: 600; letter-spacing: -0.03em">{{p.name}}</h1>
        </div>
      </div>
      <p style="margin: 0; max-width: 720px; font-size: 15px; line-height: 1.6; color: {{d.leadFg}}">{{d.lead}}</p>
      <sc-if value="{{d.isEmpty}}" hint-placeholder-val="{{false}}">
        <button onClick="{{goPositioning}}" style="align-self: flex-start; height: 38px; padding: 0 16px; border-radius: 9px; border: none; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13.5px; font-weight: 600; cursor: pointer">Construire le positionnement avec OpenClaudia</button>
      </sc-if>
    </div>
    <sc-if value="{{d.hasNext}}" hint-placeholder-val="{{true}}">
      <div style="flex: 1 1 250px; max-width: 300px; display: flex; gap: 14px; align-items: center; padding: 12px; border-radius: 12px; background: rgba(13,14,18,0.6); border: 1px solid #2A2D35">
        <sc-if value="{{d.next.isImg}}" hint-placeholder-val="{{true}}"><img src="{{d.next.img}}" alt="" style="width: 66px; height: 117px; object-fit: cover; border-radius: 8px; flex: none"></sc-if>
        <sc-if value="{{d.next.isText}}" hint-placeholder-val="{{false}}"><span aria-hidden="true" style="width: 66px; height: 117px; flex: none; box-sizing: border-box; border-radius: 8px; background: #FFFFFF; padding: 9px 7px; display: flex; flex-direction: column; gap: 5px"><span style="width: 14px; height: 14px; border-radius: 50%; background: {{p.color}}"></span><span style="height: 4px; border-radius: 2px; background: #1D2226"></span><span style="height: 4px; width: 75%; border-radius: 2px; background: #1D2226"></span><span style="height: 3px; border-radius: 2px; background: #B9C0C7; margin-top: 4px"></span><span style="height: 3px; border-radius: 2px; background: #B9C0C7"></span><span style="height: 3px; width: 60%; border-radius: 2px; background: #B9C0C7"></span></span></sc-if>
        <sc-if value="{{d.next.isCarousel}}" hint-placeholder-val="{{false}}"><span aria-hidden="true" style="width: 66px; height: 82px; flex: none; box-sizing: border-box; border-radius: 8px; padding: 7px; display: flex; align-items: center; font-family: {{d.next.sl.font}}; font-size: {{d.next.sl.small}}; line-height: 1.1; font-weight: 700; background: {{d.next.sl.bg}}; color: {{d.next.sl.fg}}">{{d.next.short}}</span></sc-if>
        <div style="display: flex; flex-direction: column; gap: 5px; min-width: 0">
          <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #868B98">{{d.next.label}}</span>
          <span style="font-size: 13.5px; font-weight: 600; line-height: 1.3">{{d.next.hook}}</span>
          <span style="font-size: 12px; color: #AEB2BD">{{d.next.when}}</span>
        </div>
      </div>
    </sc-if>
  </section>

  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px">
    <sc-for list="{{d.kpis}}" as="k" hint-placeholder-count="4">
      <div style="display: flex; flex-direction: column; gap: 6px; padding: 16px 18px; border-radius: 13px; border: 1px solid #24262E; background: #15161C">
        <span style="font-size: 12.5px; color: #AEB2BD">{{k.label}}</span>
        <span style="font-size: 26px; line-height: 1.1; font-weight: 600; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; color: {{k.fg}}">{{k.value}}</span>
        <sc-if value="{{k.hasSplit}}" hint-placeholder-val="{{false}}">
          <div style="display: flex; height: 6px; border-radius: 3px; overflow: hidden; gap: 2px; margin-top: 2px">
            <sc-for list="{{k.split}}" as="sp" hint-placeholder-count="3"><span title="{{sp.label}}" style="height: 100%; width: {{sp.w}}; background: {{sp.c}}"></span></sc-for>
          </div>
        </sc-if>
        <span style="font-size: 12px; color: #868B98">{{k.sub}}</span>
      </div>
    </sc-for>
  </div>

  <sc-if value="{{d.hasProposal}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-direction: column; gap: 12px; padding: 18px 20px; border-radius: 14px; border: 1px solid {{p.line}}; background: #15161C">
      <div style="display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 12px">
        <h2 style="margin: 0; display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="{{p.light}}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4"></path></svg>{{d.proposal.title}}</h2>
        <span style="font-size: 12px; color: #868B98">{{d.proposal.note}}</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px">
        <sc-for list="{{d.proposal.items}}" as="pi" hint-placeholder-count="5">
          <div style="display: flex; flex-direction: column; gap: 4px; padding: 11px 13px; border-radius: 10px; background: #0D0E12; border: 1px solid #22242B">
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #7D8290">{{pi.label}}</span>
            <span style="font-size: 13px; line-height: 1.45; color: #E3E5EA">{{pi.value}}</span>
          </div>
        </sc-for>
      </div>
    </section>
  </sc-if>

  <div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">
    <section style="flex: 999 1 520px; min-width: 0; display: flex; flex-direction: column; gap: 12px">
      <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap">
        <h2 style="margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em">La méthode OpenClaudia</h2>
        <span style="font-size: 12.5px; color: #868B98">{{d.built}}</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px">
        <sc-for list="{{methods}}" as="m" hint-placeholder-count="6">
          <button onClick="{{m.go}}" style="display: flex; flex-direction: column; gap: 8px; padding: 14px; border-radius: 12px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{m.bd}}; background: {{m.bg}}">
            <span style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
              <span style="width: 30px; height: 30px; border-radius: 8px; display: flex; align-items: center; justify-content: center; background: {{m.tile}}; color: {{m.ic}}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{m.icon}}"></path></svg></span>
              <span style="font-size: 11.5px; font-weight: 500; color: {{m.stateFg}}">{{m.state}}</span>
            </span>
            <span style="font-size: 14px; font-weight: 600">{{m.title}}</span>
            <span style="font-size: 12px; line-height: 1.5; color: #AEB2BD">{{m.text}}</span>
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #7D8290">{{m.skill}}</span>
          </button>
        </sc-for>
      </div>
    </section>

    <section style="flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <div>
        <h2 style="margin: 0; font-size: 15px; font-weight: 600">À faire</h2>
        <span style="font-size: 12px; color: #868B98">{{d.todoFrom}}</span>
      </div>
      <sc-for list="{{todos}}" as="td" hint-placeholder-count="3">
        <label style="display: flex; align-items: flex-start; gap: 10px; font-size: 13px; line-height: 1.45; cursor: pointer; color: {{td.fg}}">
          <input type="checkbox" checked="{{td.done}}" onChange="{{td.toggle}}" style="margin: 2px 0 0; width: 16px; height: 16px; accent-color: #5CD69B; flex: none">
          <span style="text-decoration: {{td.deco}}">{{td.text}}</span>
        </label>
      </sc-for>
    </section>
  </div>

  <sc-if value="{{d.hasStrip}}" hint-placeholder-val="{{true}}">
    <section style="display: flex; flex-direction: column; gap: 12px">
      <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px">
        <h2 style="margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em">Les prochains posts</h2>
        <span style="font-size: 12.5px; color: #868B98">dans l’ordre où ils partiront</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 10px">
        <sc-for list="{{d.strip}}" as="v" hint-placeholder-count="7">
          <div style="display: flex; flex-direction: column; gap: 6px">
            <div style="position: relative; aspect-ratio: 9 / 16; border-radius: 10px; overflow: hidden; background: #1C1E25">
              <sc-if value="{{v.isImg}}" hint-placeholder-val="{{true}}">
              <img src="{{v.img}}" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover">
              <div style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(8,9,12,0) 45%, rgba(8,9,12,0.92) 100%)"></div>
              <span style="position: absolute; left: 7px; right: 7px; bottom: 7px; font-size: 11px; line-height: 1.25; font-weight: 700; color: #FFFFFF">{{v.hook}}</span>
              </sc-if>
              <sc-if value="{{v.isText}}" hint-placeholder-val="{{false}}">
              <div style="position: absolute; inset: 0; box-sizing: border-box; background: #FFFFFF; color: #1D2226; padding: 12px 9px; display: flex; flex-direction: column; gap: 7px">
                <span style="display: flex; align-items: center; gap: 5px"><span style="width: 16px; height: 16px; border-radius: 50%; flex: none; background: {{p.color}}"></span><span style="font-size: 8.5px; font-weight: 600">{{p.name}}</span></span>
                <span style="font-size: 11px; line-height: 1.3; font-weight: 700">{{v.hook}}</span>
                <span style="font-size: 9px; font-weight: 600; color: #56687A">Post texte · LinkedIn</span>
              </div>
              </sc-if>
              <sc-if value="{{v.isCarousel}}" hint-placeholder-val="{{false}}">
              <div style="position: absolute; inset: 0; box-sizing: border-box; padding: 12px 10px; display: flex; flex-direction: column; justify-content: center; gap: 6px; background: {{v.sl.bg}}">
                <span style="font-family: {{v.sl.font}}; font-size: {{v.sl.size}}; line-height: 1.12; font-weight: 700; color: {{v.sl.fg}}">{{v.hook}}</span>
                <span style="position: absolute; right: 7px; bottom: 6px; font-family: 'Geist Mono', monospace; font-size: 9px; font-weight: 600; color: {{v.sl.fg}}">Carrousel</span>
              </div>
              </sc-if>
            </div>
            <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #868B98">{{v.when}}</span>
          </div>
        </sc-for>
      </div>
    </section>
  </sc-if>

  <div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: stretch">
    <section style="flex: 999 1 520px; min-width: 0; display: flex; flex-direction: column; gap: 12px">
      <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap">
        <h2 style="margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em">Ce que Claude lit pour écrire</h2>
        <span style="font-size: 12.5px; color: #868B98">les sources du projet, quelles qu’elles soient</span>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px">
        <sc-for list="{{d.sources}}" as="so" hint-placeholder-count="3">
          <div style="display: flex; flex-direction: column; gap: 6px; padding: 13px 14px; border-radius: 12px; border: 1px solid #24262E; background: #15161C">
            <span style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
              <span style="display: flex; align-items: center; gap: 8px; font-size: 13.5px; font-weight: 600"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="{{p.light}}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{so.icon}}"></path></svg>{{so.label}}</span>
              <span style="font-size: 11.5px; color: {{so.stateFg}}">{{so.state}}</span>
            </span>
            <span style="font-size: 12px; line-height: 1.5; color: #AEB2BD">{{so.detail}}</span>
          </div>
        </sc-for>
        <button style="min-height: 74px; border-radius: 12px; border: 1px dashed #353843; background: transparent; color: #868B98; font: inherit; font-size: 12.5px; cursor: pointer">+ Ajouter une source : dossier, site, photos, documents, autre projet</button>
      </div>
    </section>
    <section style="flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 16px 18px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <h2 style="margin: 0; font-size: 15px; font-weight: 600">Publication</h2>
      <sc-for list="{{d.publish}}" as="pu" hint-placeholder-count="3">
        <div style="display: flex; flex-direction: column; gap: 2px">
          <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.08em; text-transform: uppercase; color: #7D8290">{{pu.label}}</span>
          <span style="font-size: 13.5px; font-weight: 500">{{pu.value}}</span>
          <span style="font-size: 12px; color: #868B98">{{pu.sub}}</span>
        </div>
      </sc-for>
    </section>
  </div>

  <section style="display: flex; flex-direction: column; gap: 10px">
    <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 12px; flex-wrap: wrap">
      <h2 style="margin: 0; font-size: 16px; font-weight: 600; letter-spacing: -0.01em">Langues et comptes</h2>
      <span style="font-size: 12.5px; color: #868B98">les posts s’écrivent dans la langue principale, Claude les adapte chaque jour pour les autres</span>
    </div>
    <div style="overflow-x: auto; border-radius: 13px; border: 1px solid #24262E; background: #15161C">
      <table style="width: 100%; min-width: 720px; border-collapse: collapse; font-size: 13px">
        <thead><tr>
          <th style="text-align: left; padding: 10px 14px; font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: #868B98; border-bottom: 1px solid #22242B">Langue</th>
          <th style="text-align: left; padding: 10px 14px; font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: #868B98; border-bottom: 1px solid #22242B">Compte</th>
          <th style="text-align: left; padding: 10px 14px; font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: #868B98; border-bottom: 1px solid #22242B">État</th>
          <th style="text-align: left; padding: 10px 14px; font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.08em; text-transform: uppercase; color: #868B98; border-bottom: 1px solid #22242B">Textes</th>
          <th style="border-bottom: 1px solid #22242B"></th>
        </tr></thead>
        <tbody>
          <sc-for list="{{d.langs}}" as="l" hint-placeholder-count="3">
            <tr>
              <td style="padding: 11px 14px; border-bottom: 1px solid #1F2128"><span style="font-family: 'Geist Mono', monospace; font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 5px; background: #23252E; margin-right: 8px">{{l.code}}</span>{{l.name}}<br><span style="font-size: 12px; color: #868B98">{{l.title}}</span></td>
              <td style="padding: 11px 14px; border-bottom: 1px solid #1F2128">{{l.account}}<br><span style="font-size: 12px; color: #868B98">{{l.nets}}</span></td>
              <td style="padding: 11px 14px; border-bottom: 1px solid #1F2128"><span style="display: inline-flex; align-items: center; gap: 7px"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{l.dot}}"></span>{{l.state}}</span></td>
              <td style="padding: 11px 14px; border-bottom: 1px solid #1F2128; color: #AEB2BD">{{l.texts}}</td>
              <td style="padding: 11px 14px; border-bottom: 1px solid #1F2128; text-align: right"><sc-if value="{{l.hasAction}}" hint-placeholder-val="{{false}}"><button style="height: 30px; padding: 0 10px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12px; cursor: pointer; white-space: nowrap">{{l.action}}</button></sc-if></td>
            </tr>
          </sc-for>
        </tbody>
      </table>
    </div>
  </section>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { done: {} };
  }
  renderVals() {
    const s = this.state;
    const p = Object.assign({ id: 'qatlr', name: 'Qui a tué le Roi ?', short: 'QR', color: '#8B6CFF', light: '#BBA9FF', built: ['positioning', 'content', 'launch', 'growth', 'calendar', 'review'] }, this.props.project || {});
    const B = (id) => DC.img(id);
    const IMG = { dessus: B('1a5aca801cbf32bb79479922207d2060'), suspects: B('6b42980a2f43c73a7852e7d6dd36aca7'), temo: B('581fabea67c8d2cc6b9d62d3734b2968'), campagne: B('4ead30f5151f926a0eda5b2769040866'), elarans: B('f119e8ecd5f23038a223800080d07aaa'), mareth: B('9c63add3b09d619d1c0413867268eb58'), vorn: B('50496e0be1630861d2560f9f60e94b96') };
    const hexA = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
    const DATA = {
      qatlr: {
        eyebrow: 'Sorti · iPhone, iPad et Android · FR · EN · ES',
        lead: 'Un jeu d’enquête logique qui transforme la grille en enquête : tu places les suspects dans le château grâce aux indices, puis tu démasques celui qui ment. Une seule solution, jamais de hasard, un nouveau château chaque jour.',
        next: { kind: 'video', img: IMG.temo, hook: 'Énigme n°6 : un seul suspect ment. Lequel ?', when: 'Aujourd’hui 18:00 · TikTok à publier à la main' },
        kpis: [
          { label: 'Réserve', value: '18 vidéos', sub: 'jusqu’au 24 décembre' },
          { label: 'Publiées cette semaine', value: '9', sub: '24 publications sur 27 prévues' },
          { label: 'Vues cette semaine', value: '2 670', sub: 'TikTok 77 % · YouTube 13 % · Instagram 10 %', split: [['TikTok', '77%', '#338CED'], ['YouTube', '13%', '#E76624'], ['Instagram', '10%', '#00A888']] },
          { label: 'Téléchargements', value: '5', sub: 'iOS cette semaine · 1 sur Android' }
        ],
        dates: { positioning: '29 nov.', content: '29 nov.', calendar: '3 déc.', launch: '28 nov.', growth: '30 nov.', review: '5 déc.' },
        sources: [['code', 'Dossier du jeu', '~/Perso/qui-a-tue-le-roi-prototype : captures, textes de l’app, notes de version', 'Lu le 5 déc.'], ['site', 'Site', 'labs.ailleaume.com/qui-a-tue-le-roi', 'Lu le 29 nov.'], ['media', 'Médiathèque', '96 visuels, dont 92 utilisables', 'À jour']],
        publish: [['Validation', 'Publie seul', 'sauf les brouillons TikTok, à finir sur le téléphone'], ['Formats', 'Vidéo 9:16', '6 modèles, choisis par pilier'], ['Objectif', 'Téléchargements', 'relevés chaque lundi sur les stores']],
        todoFrom: 'Décidé au bilan du 5 décembre',
        todos: ['Chaque soir après 18:00, vérifier que TikTok et Instagram sont bien publiés', 'Mettre « Gratuit sur iPhone et Android » et le lien du site dans la bio des 3 comptes', 'Chaque lundi, noter les téléchargements de la semaine à côté des vues', 'Plus jamais deux vidéos à moins de 6 heures d’écart le même jour'],
        strip: [[IMG.temo, 'Énigme n°6 : un seul suspect ment.', 'Auj. 18:00'], [IMG.dessus, 'Énigme n°7 : tu trouves le voleur ?', 'Lun. 18:00'], [IMG.suspects, 'Les cadeaux ont disparu.', 'Mar. 18:00'], [IMG.temo, 'Plus un seul cadeau sous le sapin.', 'Mer. 18:00'], [IMG.dessus, '3 suspects, 3 témoignages…', 'Jeu. 18:00'], [IMG.suspects, 'Quelqu’un a vidé le pied du sapin.', 'Ven. 18:00'], [IMG.campagne, 'Les vacances : le pire ennemi…', 'Sam. 12:00']],
        langs: [
          ['FR', 'Français', 'Qui a tué le Roi ?', '@quiatueleroi', 'TikTok · Instagram · YouTube', '#5CD69B', 'Active · 1 vidéo par jour', 'langue des posts', ''],
          ['EN', 'Anglais', 'Royal Whodunit', '@royal-whodunit', 'TikTok · YouTube', '#868B98', 'En pause', '14 prêtes sur 21 · 7 à traduire', 'Traduire'],
          ['ES', 'Espagnol', '¿Quién mató al Rey?', 'aucun compte', 'aucun réseau', '#868B98', 'En pause', 'textes de la langue à écrire', 'Faire écrire par Claude']
        ]
      },
      odyssea: {
        eyebrow: 'Beta fermée · navigateur, ordinateur · EN',
        lead: 'Un jeu de stratégie spatiale persistant, gratuit dans le navigateur, qui se gouverne depuis un OS d’empereur : tes commandants appliquent le programme que tu leur as écrit, et à ton retour chaque responsable de l’empire te rend compte.',
        next: { kind: 'video', img: IMG.vorn, hook: 'It was the Vorn. Daylight burns their eyes.', when: 'Lundi 17:00 · compte Ailleaume Labs' },
        kpis: [
          { label: 'Réserve', value: '2 vidéos', sub: 'jusqu’au 9 décembre · écriture demain', fg: '#F2B84B' },
          { label: 'Publiées cette semaine', value: '3', sub: '8 publications sur 9 prévues' },
          { label: 'Vues cette semaine', value: '577', sub: 'TikTok 63 % · YouTube 27 % · X 10 %', split: [['TikTok', '63%', '#338CED'], ['YouTube', '27%', '#E76624'], ['X', '10%', '#00A888']] },
          { label: 'Inscriptions à la beta', value: '—', sub: 'pas encore relevées' }
        ],
        dates: { positioning: '28 nov.' },
        sources: [['code', 'Dossier du jeu', '~/Perso/odyssea : le jeu, ses peuples et ses textes', 'Lu le 28 nov.'], ['site', 'Site', 'odyssea.space', 'Lu le 28 nov.'], ['media', 'Médiathèque', '22 visuels en anglais', 'À jour']],
        publish: [['Validation', 'Publie seul', 'X passe par ton navigateur'], ['Formats', 'Vidéo 9:16', 'en attendant la stratégie de contenu'], ['Objectif', 'Inscriptions à la beta', 'pas encore relevées']],
        todoFrom: 'Ce qui manque pour que l’app tourne seule',
        todos: ['Construire la stratégie de contenu : piliers, rythme, formats', 'Connecter Instagram pour le compte Ailleaume Labs', 'Ajouter des captures en anglais à la médiathèque'],
        strip: [[IMG.vorn, 'It was the Vorn.', 'Lun. 17:00'], [IMG.elarans, 'Four peoples. One empire.', 'Mer. 17:00']],
        langs: [['EN', 'Anglais', 'Odyssea', 'Ailleaume Labs', 'TikTok · YouTube · X', '#5CD69B', 'Active · 3 vidéos par semaine', 'langue des posts', '']]
      },
      thomas: {
        eyebrow: 'Marque perso · LinkedIn · FR',
        lead: 'Un développeur indé qui construit seul, avec Claude, des jeux et des outils, et qui raconte ce que ça donne vraiment : les chiffres, les coulisses et ce qui rate.',
        next: { kind: 'text', hook: 'Je déteste faire de la com. Alors j’ai codé l’outil qui la fait à ma place.', when: 'Mardi 08:30 · attend ta validation' },
        kpis: [
          { label: 'Réserve', value: '4 posts', sub: 'jusqu’au 17 décembre' },
          { label: 'À valider', value: '1', sub: 'le post de mardi', fg: '#F2B84B' },
          { label: 'Impressions', value: '—', sub: 'premier relevé une semaine après le premier post' },
          { label: 'Abonnés', value: '—', sub: 'l’objectif de la croissance · relevé chaque lundi' }
        ],
        dates: { positioning: '5 déc.', content: '5 déc.' }, skills: { positioning: 'icp-builder, linkedin-content', content: 'linkedin-content, content-calendar' },
        sources: [['projects', 'Tes autres projets', 'Qui a tué le Roi ?, Odyssea, Nakiros : leurs bilans, leurs nouveautés et leurs chiffres', 'Toujours à jour'], ['profile', 'Ton profil LinkedIn', 'Titre, expériences et anciens posts, importés une fois', 'À importer'], ['notes', 'Tes notes', 'Un dossier où tu déposes tes idées de posts en vrac', 'À choisir']],
        publish: [['Validation', 'Tu valides chaque post', 'c’est ta voix : rien ne part sans ton accord'], ['Formats', 'Post texte · carrousel PDF', 'conseillés par linkedin-content'], ['Objectif', 'Abonnés et messages reçus', 'proposé par growth-strategy']],
        todoFrom: 'Pour que l’app tourne seule',
        todos: ['Relire et valider le premier post (mardi 08:30)', 'Connecter ton profil LinkedIn dans Réglages › Réseaux et comptes', 'Déposer 3 ou 4 captures de tes projets pour les carrousels'],
        strip: [[null, 'Je déteste faire de la com…', 'Mar. 08:30', 'text'], [null, '27 vidéos en 7 jours : ce qui a marché', 'Jeu. 08:30', 'carousel'], [null, 'Pourquoi mes skills Claude ratent (et comment je le vois)', 'Mar. 15 · 08:30', 'text'], [null, 'Ce que Claude fait, et ne fait pas, dans mon studio', 'Jeu. 17 · 08:30', 'carousel']],
        langs: [['FR', 'Français', 'Thomas Ailleaume', 'Profil perso', 'LinkedIn', '#F2B84B', 'À connecter', 'langue des posts', 'Connecter']]
      },
      ecrire: {
        eyebrow: 'Livres écrits en classe · Instagram · FR',
        lead: 'Une histoire inventée en classe, ou les souvenirs de l’année en photos, devient un livre imprimé de qualité professionnelle. Le projet est toujours gratuit pour l’école : les précommandes des familles le financent.',
        next: { kind: 'carousel', hook: 'Une histoire écrite en classe, imprimée comme un vrai livre.', short: 'Une histoire écrite en classe', when: 'Lundi 12:00 · attend ta validation' },
        kpis: [
          { label: 'Réserve', value: '6 carrousels', sub: 'jusqu’au 16 décembre' },
          { label: 'À valider', value: '3', sub: 'les carrousels de la semaine prochaine', fg: '#F2B84B' },
          { label: 'Portée', value: '—', sub: 'premier relevé après une semaine' },
          { label: 'Enseignants inscrits', value: '—', sub: 'l’objectif · relevé sur le site' }
        ],
        dates: { positioning: '4 déc.', content: '4 déc.' }, skills: { content: 'social-content, content-calendar' },
        sources: [['site', 'Le site', 'Offre écoles, livres photo, boutique : ce que Claude cite et ce qu’il promet', 'Lu le 4 déc.'], ['media', 'Photos des livres', 'Couvertures et pages des livres terminés, sans visage d’enfant', 'À déposer'], ['podcast', 'Le podcast', 'Les épisodes, pour en tirer de courts extraits', 'À relier']],
        publish: [['Validation', 'Tu valides chaque post', 'rien ne part sans ton accord'], ['Formats', 'Carrousel · photo · Reel', 'conseillés par social-content'], ['Objectif', 'Enseignants inscrits', 'proposé par growth-strategy']],
        todoFrom: 'Pour démarrer',
        todos: ['Valider les 3 carrousels de la semaine prochaine', 'Connecter le compte Instagram @ecrivonsunehistoire dans Réglages › Réseaux et comptes', 'Déposer les photos des livres terminés : couvertures et pages'],
        strip: [[null, 'Une histoire écrite en classe, imprimée comme un vrai livre.', 'Lun. 12:00', 'carousel'], [null, 'Un projet toujours gratuit pour l’école.', 'Mer. 12:00', 'carousel'], [null, 'Voyage scolaire, olympiades… tout peut devenir un livre.', 'Ven. 12:00', 'carousel']],
        langs: [['FR', 'Français', 'Écrivons une histoire', '@ecrivonsunehistoire', 'Instagram', '#F2B84B', 'À connecter', 'langue des posts', 'Connecter']]
      },
      nakiros: {
        eyebrow: 'Logiciel open source · créé aujourd’hui · EN', isEmpty: true,
        lead: 'Un démon local qui observe ton usage de Claude Code pour auditer, évaluer et améliorer tes skills, depuis ton navigateur. Open source : tout reste sur ta machine.',
        kpis: [
          { label: 'Réserve', value: '0', sub: 'rien n’est écrit' }, { label: 'Sources lues', value: '4', sub: 'README, PRODUCT, DESIGN, CHANGELOG' },
          { label: 'Réseaux', value: '—', sub: 'à choisir avec OpenClaudia' }, { label: 'Objectif', value: '—', sub: 'proposé : étoiles GitHub, puis installations' }
        ],
        proposal: { title: 'Ce qu’OpenClaudia propose, d’après le dépôt', note: 'Rien n’est figé : chaque section commence par ses questions dans l’assistant.', items: [['Cible', 'Les développeurs qui écrivent leurs propres skills Claude Code'], ['Réseaux', 'X, Reddit, LinkedIn, et les notes de version sur GitHub'], ['Formats', 'Démo vidéo de l’écran, post texte, thread'], ['Lancement', 'Un lancement open source : Show HN, Reddit, puis un post par nouveauté'], ['Objectif', 'Étoiles GitHub, puis installations du démon']] },
        dates: {},
        sources: [['code', 'Dossier du code', '~/Perso/nakirosai/nakiros : README, PRODUCT, DESIGN, CHANGELOG', 'Lu aujourd’hui'], ['site', 'Site', 'aucun pour l’instant', 'À ajouter'], ['projects', 'Repris sur ton LinkedIn', 'Chaque nouveauté peut devenir un post de Thomas Ailleaume', 'Proposé']],
        publish: [['Validation', 'À choisir', 'publie seul, ou tu valides chaque post'], ['Formats', '—', 'viendront de la stratégie de contenu'], ['Objectif', '—', 'viendra de la croissance']],
        todoFrom: 'Pour démarrer', todos: ['Construire le positionnement', 'Choisir les réseaux et connecter les comptes', 'Déposer des captures de l’interface'], strip: [],
        langs: [['EN', 'Anglais', 'Nakiros', 'aucun compte', 'aucun réseau', '#868B98', 'À démarrer', 'langue des posts', '']]
      }
    };
    const D = DATA[p.id] || DATA.qatlr;
    const SL = { thomas: { bg: '#FFFFFF', fg: '#0D0E12', font: 'Geist, sans-serif', size: '13px', small: '10px' }, ecrire: { bg: '#E8F9F7', fg: '#376B58', font: "'Caveat', cursive", size: '18px', small: '13px' } };
    const SRC = {
      code: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
      site: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20',
      media: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM21 15l-5-5L5 21',
      projects: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
      profile: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
      notes: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
      podcast: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zM19 10v2a7 7 0 0 1-14 0v-2M12 19v3'
    };
    const METHODS = [
      ['positioning', 'Positionnement', 'product-marketing', 'Ce qui rend le projet unique, pour qui, et 3 promesses avec leurs preuves.', 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
      ['content', 'Stratégie de contenu', 'content-calendar', 'Piliers, règle 80/20, jours thématiques et formats : ce que l’app publie.', 'M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14'],
      ['calendar', 'Calendrier et idées', 'content-calendar', 'La réserve d’idées par pilier, les dates clés et ce qu’on peut recycler.', 'M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18M7 14h5M12 18h5'],
      ['launch', 'Lancement', 'launch-strategy', 'Le type de lancement, le plan semaine par semaine et les chiffres à suivre.', 'M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5'],
      ['growth', 'Croissance', 'growth-strategy', 'La métrique principale, l’entonnoir AARRR et les expériences à tenter.', 'M22 7l-8.5 8.5-5-5L2 17M16 7h6v6'],
      ['review', 'Bilan', 'content-calendar', 'Régularité, piliers couverts, ce qui marche et ce qu’on change.', 'M3 3v18h18M8 17v-5M13 17V8M18 17v-9']
    ];
    const sections = p.sections || ['positioning', 'content', 'launch', 'growth'];
    const LIST = METHODS.filter((m) => ['calendar', 'review'].indexOf(m[0]) >= 0 || sections.indexOf(m[0]) >= 0);
    const builtCount = LIST.filter((m) => !!D.dates[m[0]]).length;
    const methods = LIST.map(([page, title, skill0, text, icon]) => {
      const date = D.dates[page];
      const skill = (D.skills || {})[page] || skill0;
      return {
        title, skill, text, icon, state: date ? 'Construit le ' + date : 'À construire', stateFg: date ? '#5CD69B' : '#F2C66E',
        bd: date ? '#24262E' : '#2E313B', bg: date ? '#15161C' : 'transparent', tile: date ? hexA(p.color, 0.16) : '#1C1E25', ic: date ? p.light : '#868B98',
        go: () => { if (this.props.onGo) this.props.onGo(page); }
      };
    });
    const todos = (D.todos || []).map((text, i) => {
      const done = !!s.done[p.id + i];
      return { text, done, fg: done ? '#7D8290' : '#D9DCE2', deco: done ? 'line-through' : 'none', toggle: () => this.setState({ done: Object.assign({}, s.done, { [p.id + i]: !done }) }) };
    });
    const d = {
      eyebrow: D.eyebrow, lead: D.lead, leadFg: D.isEmpty ? '#AEB2BD' : '#D9DCE2', isEmpty: !!D.isEmpty,
      hasNext: !!D.next, next: Object.assign({ label: D.next && D.next.kind === 'video' ? 'Prochaine vidéo' : 'Prochain post', isImg: !!(D.next && D.next.img), isText: !!(D.next && D.next.kind === 'text'), isCarousel: !!(D.next && D.next.kind === 'carousel'), sl: SL[p.id] || {} }, D.next || {}),
      hasProposal: !!D.proposal, proposal: D.proposal ? { title: D.proposal.title, note: D.proposal.note, items: D.proposal.items.map(([label, value]) => ({ label, value })) } : {},
      sources: (D.sources || []).map(([k, label, detail, state]) => ({ icon: SRC[k], label, detail, state, stateFg: /^À |^Proposé/.test(state) ? '#F2C66E' : '#5CD69B' })),
      publish: (D.publish || []).map(([label, value, sub]) => ({ label, value, sub })),
      kpis: D.kpis.map((k) => ({ label: k.label, value: k.value, sub: k.sub, fg: k.fg || '#F1F2F4', hasSplit: !!k.split, split: (k.split || []).map(([label, w, c]) => ({ label, w, c })) })),
      built: builtCount + ' sur ' + LIST.length + ' construites',
      todoFrom: D.todoFrom,
      hasStrip: D.strip.length > 0, strip: D.strip.map(([img, hook, when, kind]) => ({ img, hook, when, isImg: !!img, isText: kind === 'text', isCarousel: kind === 'carousel', sl: SL[p.id] || {} })),
      langs: D.langs.map(([code, name, title, account, nets, dot, state, texts, action]) => ({ code, name, title, account, nets, dot, state, texts, action, hasAction: !!action }))
    };
    return {
      p: Object.assign({}, p, { line: hexA(p.color, 0.28), wash: hexA(p.color, 0.07) }), d, methods, todos,
      goPositioning: () => { if (this.props.onGo) this.props.onGo('positioning'); }
    };
  }
}
return Component;
});
