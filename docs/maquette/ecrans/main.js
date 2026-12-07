/* Écran « Main » de la maquette : gabarit puis logique. */
DC.define('Main', `
<div style="min-height: 100vh; display: flex; flex-wrap: wrap; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, 'Segoe UI', sans-serif; font-size: 13.5px; line-height: 1.45; -webkit-font-smoothing: antialiased">

  <nav aria-label="Navigation principale" style="flex: 0 0 64px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 14px 0 16px; background: #09090C; border-right: 1px solid #1C1D23">
    <button onClick="{{goPlanning}}" aria-label="Marketing Studio" title="Marketing Studio" style="width: 38px; height: 38px; border-radius: 11px; border: none; background: #F1F2F4; color: #0D0E12; display: flex; align-items: center; justify-content: center; margin-bottom: 10px">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"></path></svg>
    </button>
    <sc-for list="{{rail}}" as="r" hint-placeholder-count="3">
      <button class="ms-hov" onClick="{{r.go}}" aria-label="{{r.label}}" title="{{r.label}}" style="position: relative; width: 40px; height: 40px; border-radius: 10px; border: none; display: flex; align-items: center; justify-content: center; background: {{r.bg}}; color: {{r.fg}}">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{r.icon}}"></path></svg>
        <sc-if value="{{r.hasBadge}}" hint-placeholder-val="{{false}}"><span style="position: absolute; top: 2px; right: 1px; min-width: 17px; height: 17px; padding: 0 4px; box-sizing: border-box; border-radius: 9px; background: #F2B84B; color: #1A1406; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; border: 2px solid #09090C">{{r.badge}}</span></sc-if>
      </button>
    </sc-for>
    <div style="width: 26px; height: 1px; background: #22232A; margin: 8px 0"></div>
    <sc-for list="{{pastilles}}" as="p" hint-placeholder-count="3">
      <button class="ms-past" onClick="{{p.go}}" aria-label="{{p.name}}" title="{{p.name}}" style="position: relative; width: 40px; height: 40px; border-radius: 12px; border: none; font-size: 13px; font-weight: 700; letter-spacing: 0.02em; display: flex; align-items: center; justify-content: center; transition: transform 0.12s; background: {{p.bg}}; color: {{p.fg}}; box-shadow: {{p.ring}}; opacity: {{p.opacity}}">
        {{p.short}}
        <sc-if value="{{p.alert}}" hint-placeholder-val="{{false}}"><span title="Réserve bientôt vide" style="position: absolute; top: -3px; right: -3px; width: 11px; height: 11px; border-radius: 50%; background: #F2B84B; border: 2px solid #09090C"></span></sc-if>
      </button>
    </sc-for>
    <button class="ms-ghost" onClick="{{goNew}}" aria-label="Nouveau projet" title="Nouveau projet" style="width: 40px; height: 40px; border-radius: 12px; border: 1px dashed #353843; background: transparent; color: {{newFg}}; display: flex; align-items: center; justify-content: center">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>
    </button>
    <div style="flex-grow: 1; min-height: 24px"></div>
    <div role="group" aria-label="Maquette : installation affichée" title="Maquette seulement : chaque Mac a sa propre installation" style="width: 50px; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; gap: 3px; padding: 5px 0 6px; margin-bottom: 8px; border-radius: 12px; border: 1px dashed #3A3D47">
      <span style="font-family: 'Geist Mono', monospace; font-size: 8.5px; letter-spacing: 0.06em; text-transform: uppercase; color: #6B7080">Maquette</span>
      <sc-for list="{{installs}}" as="i" hint-placeholder-count="2">
        <button onClick="{{i.go}}" aria-pressed="{{i.on}}" title="{{i.title}}" style="width: 40px; height: 24px; padding: 0; border-radius: 7px; border: none; font-size: 11px; font-weight: 600; background: {{i.bg}}; color: {{i.fg}}">{{i.label}}</button>
      </sc-for>
    </div>
    <button class="ms-hov" onClick="{{goSettings}}" aria-label="Réglages" title="Réglages" style="width: 40px; height: 40px; border-radius: 10px; border: none; display: flex; align-items: center; justify-content: center; background: {{setBg}}; color: {{setFg}}">
      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{icons.settings}}"></path></svg>
    </button>
  </nav>

  <aside style="flex: 0 0 244px; box-sizing: border-box; display: flex; flex-direction: column; gap: 20px; padding: 18px 12px 16px; background: #111217; border-right: 1px solid #1C1D23">

    <sc-if value="{{isProject}}" hint-placeholder-val="{{false}}">
      <div style="display: flex; align-items: center; gap: 11px; padding: 2px 6px">
        <div style="width: 38px; height: 38px; border-radius: 11px; flex: none; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; color: #0D0E12; background: {{proj.color}}">{{proj.short}}</div>
        <div style="min-width: 0">
          <div style="font-size: 15px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{proj.name}}</div>
          <div style="font-size: 12px; color: #868B98">{{proj.status}}</div>
        </div>
      </div>
      <sc-for list="{{menu}}" as="g" hint-placeholder-count="4">
        <div style="display: flex; flex-direction: column; gap: 2px">
          <sc-if value="{{g.hasLabel}}" hint-placeholder-val="{{true}}"><div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290; padding: 0 10px 6px">{{g.label}}</div></sc-if>
          <sc-for list="{{g.items}}" as="it" hint-placeholder-count="3">
            <button class="ms-hov" onClick="{{it.go}}" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px; border: none; border-radius: 8px; font-size: 13.5px; font-weight: 500; text-align: left; background: {{it.bg}}; color: {{it.fg}}">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex: none; color: {{it.ic}}"><path d="{{it.icon}}"></path></svg>
              <span style="flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{it.label}}</span>
              <sc-if value="{{it.isCheck}}" hint-placeholder-val="{{false}}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#5CD69B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Construit avec OpenClaudia"><path d="M20 6 9 17l-5-5"></path></svg></sc-if>
              <sc-if value="{{it.isTodo}}" hint-placeholder-val="{{false}}"><span role="img" aria-label="À construire avec OpenClaudia" title="À construire" style="flex: none; width: 9px; height: 9px; margin-right: 2px; border-radius: 50%; border: 1.5px dashed #6B7080"></span></sc-if>
              <sc-if value="{{it.hasCount}}" hint-placeholder-val="{{false}}"><span style="font-family: 'Geist Mono', monospace; font-size: 11.5px; color: #868B98">{{it.count}}</span></sc-if>
            </button>
          </sc-for>
        </div>
      </sc-for>
      <div style="flex-grow: 1"></div>
      <button class="ms-ghost" onClick="{{goAssistant}}" style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 36px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; font-size: 13px; font-weight: 500">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{icons.sparkles}}"></path></svg>
        Demander à l’assistant
      </button>
    </sc-if>

    <sc-if value="{{isPlanning}}" hint-placeholder-val="{{true}}">
      <div style="padding: 2px 6px">
        <div style="font-size: 15px; font-weight: 600">Planning</div>
        <div style="font-size: 12.5px; color: #868B98; margin-top: 2px">Les posts de tous les projets : vidéos, carrousels, posts texte.</div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 2px">
        <div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290; padding: 0 10px 6px">Projets affichés</div>
        <sc-for list="{{filters}}" as="f" hint-placeholder-count="3">
          <button class="ms-hov" onClick="{{f.toggle}}" aria-pressed="{{f.on}}" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px; border: none; border-radius: 8px; background: transparent; font-size: 13.5px; font-weight: 500; text-align: left; color: {{f.fg}}">
            <span style="width: 14px; height: 14px; border-radius: 4px; flex: none; box-sizing: border-box; background: {{f.box}}; border: 1.5px solid {{f.color}}"></span>
            <span style="flex-grow: 1">{{f.name}}</span>
            <span style="font-family: 'Geist Mono', monospace; font-size: 11.5px; color: #868B98">{{f.week}}</span>
          </button>
        </sc-for>
      </div>
      <div style="display: flex; flex-direction: column; gap: 8px; padding: 0 10px">
        <div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290; padding-bottom: 2px">Statuts</div>
        <sc-for list="{{legend}}" as="l" hint-placeholder-count="5">
          <div style="display: flex; align-items: center; gap: 9px; font-size: 12.5px; color: #AEB2BD"><span style="width: 8px; height: 8px; border-radius: 50%; background: {{l.color}}"></span>{{l.label}}</div>
        </sc-for>
      </div>
      <div style="flex-grow: 1"></div>
      <div style="display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid #24262E; border-radius: 12px; background: #15161C">
        <div style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600"><span style="width: 8px; height: 8px; border-radius: 50%; background: #5CD69B; box-shadow: 0 0 0 4px rgba(92,214,155,0.15)"></span>Pilote automatique</div>
        <div style="font-size: 12px; color: #868B98; line-height: 1.5">Passage chaque matin à 07:00, publication toutes les 15 min. Dernier passage à 07:02 : tout est bon.</div>
        <div style="display: flex; gap: 6px">
          <button class="ms-prim" style="flex-grow: 1; height: 32px; border: none; border-radius: 8px; background: #F1F2F4; color: #0D0E12; font-size: 12.5px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex: none"><path d="M7 4l13 8-13 8z"></path></svg>Lancer</button>
          <button class="ms-ghost" style="height: 32px; padding: 0 10px; border: 1px solid #2C2F38; border-radius: 8px; background: transparent; color: #AEB2BD; font-size: 12.5px">Journal</button>
        </div>
      </div>
    </sc-if>

    <sc-if value="{{isDrafts}}" hint-placeholder-val="{{false}}">
      <div style="padding: 2px 6px">
        <div style="font-size: 15px; font-weight: 600">À valider</div>
        <div style="font-size: 12.5px; color: #868B98; margin-top: 2px">Les posts qui attendent ton accord, et ceux des canaux où l’app ne publie pas seule.</div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 2px">
        <div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290; padding: 0 10px 6px">Canaux</div>
        <sc-for list="{{channels}}" as="c" hint-placeholder-count="4">
          <button class="ms-hov" onClick="{{c.go}}" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px; border: none; border-radius: 8px; font-size: 13.5px; font-weight: 500; text-align: left; background: {{c.bg}}; color: {{c.fg}}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{c.icon}}"></path></svg>
            <span style="flex-grow: 1">{{c.label}}</span>
            <span style="font-family: 'Geist Mono', monospace; font-size: 11.5px; color: #868B98">{{c.count}}</span>
          </button>
        </sc-for>
      </div>
    </sc-if>

    <sc-if value="{{isAssistant}}" hint-placeholder-val="{{false}}">
      <div style="padding: 2px 6px">
        <div style="font-size: 15px; font-weight: 600">Assistant</div>
        <div style="font-size: 12.5px; color: #868B98; margin-top: 2px">La stratégie, avec la méthode OpenClaudia, projet par projet.</div>
      </div>
      <button class="ms-ghost" style="display: flex; align-items: center; justify-content: center; gap: 8px; height: 34px; border-radius: 9px; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; font-size: 13px; font-weight: 500"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>Nouvelle discussion</button>
      <sc-for list="{{convs}}" as="g" hint-placeholder-count="3">
        <div style="display: flex; flex-direction: column; gap: 2px">
          <div style="display: flex; align-items: center; gap: 7px; font-family: 'Geist Mono', monospace; font-size: 10.5px; font-weight: 500; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290; padding: 0 10px 6px"><span style="width: 7px; height: 7px; border-radius: 2px; background: {{g.color}}"></span>{{g.label}}</div>
          <sc-for list="{{g.items}}" as="it" hint-placeholder-count="2">
            <button class="ms-hov" style="display: flex; flex-direction: column; align-items: flex-start; gap: 1px; width: 100%; padding: 7px 10px; border: none; border-radius: 8px; text-align: left; background: {{it.bg}}; color: {{it.fg}}">
              <span style="font-size: 13px; font-weight: 500">{{it.title}}</span>
              <span style="font-size: 11.5px; color: #868B98">{{it.meta}}</span>
            </button>
          </sc-for>
        </div>
      </sc-for>
    </sc-if>

    <sc-if value="{{isSettings}}" hint-placeholder-val="{{false}}">
      <div style="padding: 2px 6px">
        <div style="font-size: 15px; font-weight: 600">Réglages</div>
        <div style="font-size: 12.5px; color: #868B98; margin-top: 2px">Les réglages de ce Mac : réseaux, commentaires et passage automatique.</div>
      </div>
      <div style="display: flex; flex-direction: column; gap: 2px">
        <sc-for list="{{settingsMenu}}" as="s" hint-placeholder-count="6">
          <button class="ms-hov" onClick="{{s.go}}" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 34px; padding: 0 10px; border: none; border-radius: 8px; font-size: 13.5px; font-weight: 500; text-align: left; background: {{s.bg}}; color: {{s.fg}}">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="{{s.icon}}"></path></svg>
            <span style="flex-grow: 1">{{s.label}}</span>
            <sc-if value="{{s.warn}}" hint-placeholder-val="{{false}}"><span title="Une action t’attend" style="width: 7px; height: 7px; border-radius: 50%; background: #F2B84B"></span></sc-if>
          </button>
        </sc-for>
      </div>
    </sc-if>

    <sc-if value="{{isNew}}" hint-placeholder-val="{{false}}">
      <div style="padding: 2px 6px">
        <div style="font-size: 15px; font-weight: 600">Nouveau projet</div>
        <div style="font-size: 12.5px; color: #868B98; margin-top: 2px">Un jeu, un logiciel, toi sur LinkedIn, une activité, une page Instagram… Tu dis ce que c’est et où ça se passe ; OpenClaudia propose le reste.</div>
      </div>
    </sc-if>
  </aside>

  <main style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column">
    <header style="min-height: 52px; flex: none; box-sizing: border-box; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 28px; border-bottom: 1px solid #1C1D23">
      <div style="display: flex; align-items: center; gap: 8px; flex-grow: 1; min-width: 0; font-size: 13px">
        <sc-if value="{{hasParent}}" hint-placeholder-val="{{false}}"><span style="color: #868B98">{{crumbParent}}</span><span aria-hidden="true" style="color: #3A3D47">/</span></sc-if>
        <span style="font-weight: 500">{{crumb}}</span>
      </div>
      <div style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 12px; border-radius: 999px; background: #15161C; border: 1px solid #24262E; font-size: 12px; color: #AEB2BD">
        <span style="width: 7px; height: 7px; border-radius: 50%; background: #5CD69B"></span>Automatique<span style="font-family: 'Geist Mono', monospace; color: #868B98">· prochaine publication {{nextPub}}</span>
      </div>
      <button class="ms-ghost" style="display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px 0 10px; border-radius: 8px; border: 1px solid #24262E; background: transparent; color: #868B98; font-size: 12.5px">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3"></path></svg>
        Rechercher<span style="font-family: 'Geist Mono', monospace; font-size: 11px; padding: 1px 5px; border-radius: 5px; background: #1C1E25; color: #AEB2BD">⌘K</span>
      </button>
    </header>

    <div style="flex-grow: 1; min-width: 0">
      <sc-if value="{{isPlanning}}" hint-placeholder-val="{{true}}"><dc-import name="Planning" install="{{install}}" hidden="{{hidden}}" on-open="{{openAtelier}}" hint-size="100%,1000px"></dc-import></sc-if>
      <sc-if value="{{isDrafts}}" hint-placeholder-val="{{false}}"><dc-import name="Valider" install="{{install}}" channel="{{channel}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{isAssistant}}" hint-placeholder-val="{{false}}"><dc-import name="Assistant" install="{{install}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{isSettings}}" hint-placeholder-val="{{false}}"><dc-import name="Reglages" install="{{install}}" section="{{settings}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{pOverview}}" hint-placeholder-val="{{false}}"><dc-import name="Projet" project="{{proj}}" on-go="{{goPage}}" hint-size="100%,1000px"></dc-import></sc-if>
      <sc-if value="{{pStrategy}}" hint-placeholder-val="{{false}}"><dc-import name="Strategie" project="{{proj}}" section="{{page}}" hint-size="100%,1000px"></dc-import></sc-if>
      <sc-if value="{{pAtelier}}" hint-placeholder-val="{{false}}"><dc-import name="Atelier" project="{{proj}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{pAtelierPost}}" hint-placeholder-val="{{false}}"><dc-import name="AtelierPost" project="{{proj}}" on-go="{{goPage}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{pMedia}}" hint-placeholder-val="{{false}}"><dc-import name="Mediatheque" project="{{proj}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{pIdentity}}" hint-placeholder-val="{{false}}"><dc-import name="Identite" project="{{proj}}" hint-size="100%,900px"></dc-import></sc-if>
      <sc-if value="{{pReview}}" hint-placeholder-val="{{false}}"><dc-import name="Bilan" project="{{proj}}" hint-size="100%,1000px"></dc-import></sc-if>
      <sc-if value="{{pSettings}}" hint-placeholder-val="{{false}}"><dc-import name="ReglagesProjet" project="{{proj}}" hint-size="100%,900px"></dc-import></sc-if>

      <sc-if value="{{isNew}}" hint-placeholder-val="{{false}}"><dc-import name="Nouveau" install="{{install}}" on-cancel="{{goPlanning}}" hint-size="100%,1000px"></dc-import></sc-if>
    </div>
  </main>

</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { install: 'thomas', view: 'planning', project: 'qatlr', page: 'overview', hidden: {}, channel: 'all', settings: 'networks' };
    let hash = (typeof location !== 'undefined' ? location.hash : '').replace('#', '').split('/');
    if (hash[0] === 'elle') { Object.assign(this.state, { install: 'eh', project: 'ecrire' }); hash = hash.slice(1); }
    if (hash[0] === 'projet') Object.assign(this.state, { view: 'project', project: hash[1] || 'qatlr', page: hash[2] || 'overview' });
    else if (['planning', 'drafts', 'assistant', 'settings', 'new'].indexOf(hash[0]) >= 0) Object.assign(this.state, { view: hash[0], settings: hash[1] || 'networks' });
  }
  renderVals() {
    const s = this.state;
    const I = {
      calendar: 'M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18',
      inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z',
      sparkles: 'M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4M5 17v4M7 19H3',
      settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
      grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
      target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12zM12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
      megaphone: 'M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8M19 5a9 9 0 0 1 0 14',
      rocket: 'M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09zM12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5',
      trending: 'M22 7l-8.5 8.5-5-5L2 17M16 7h6v6',
      clapper: 'M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8H4zM4 11l-.88-3.24a2 2 0 0 1 1.4-2.46l11.6-3.12a2 2 0 0 1 2.45 1.41L19.5 7 4 11zM8.5 4.5l3 3.5M13.5 3.2l3 3.5',
      calRange: 'M8 2v4M16 2v4M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 10h18M7 14h5M12 18h5',
      image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM9 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM21 15l-5-5L5 21',
      palette: 'M12 22a10 10 0 1 1 10-10c0 2.5-2 3.5-4 3.5h-2a2 2 0 0 0-1.5 3.3c.4.5.5 1 .5 1.4 0 1-.9 1.8-3 1.8zM7.5 11.5h.01M10.5 7.5h.01M15.5 8.5h.01',
      chart: 'M3 3v18h18M8 17v-5M13 17V8M18 17v-9',
      sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
      message: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
      send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
      link: 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
      clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
      file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
      layers: 'M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5',
      history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2',
      external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
      user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'
    };
    const eh = s.install === 'eh';
    const ALL = [
      { id: 'qatlr', name: 'Qui a tué le Roi ?', short: 'QR', color: '#8B6CFF', light: '#BBA9FF', soft: 'rgba(139,108,255,0.16)', kind: 'Jeu mobile', status: 'Jeu mobile · iOS et Android', langs: 'FR · EN · ES', active: true, alert: false, week: 9, media: '96', atelier: '2', atelierKind: 'video', sections: ['positioning', 'content', 'launch', 'growth'], built: ['positioning', 'content', 'launch', 'growth', 'calendar', 'review'], empty: false },
      { id: 'odyssea', name: 'Odyssea', short: 'O', color: '#FF8A3D', light: '#FFB47F', soft: 'rgba(255,138,61,0.16)', kind: 'Jeu navigateur', status: 'Jeu navigateur · beta fermée', langs: 'EN', active: true, alert: true, week: 3, media: '22', atelier: '', atelierKind: 'video', sections: ['positioning', 'content', 'launch', 'growth'], built: ['positioning'], empty: false },
      { id: 'thomas', name: 'Thomas Ailleaume', short: 'TA', color: '#3FB6A8', light: '#86DACF', soft: 'rgba(63,182,168,0.16)', kind: 'Marque perso', status: 'Marque perso · LinkedIn', langs: 'FR', active: true, alert: false, week: 0, media: '', atelier: '2', atelierKind: 'post', sections: ['positioning', 'content', 'growth'], built: ['positioning', 'content'], empty: false },
      { id: 'ecrire', name: 'Écrivons une histoire', short: 'EH', color: '#F07AA8', light: '#F7B3CE', soft: 'rgba(240,122,168,0.16)', kind: 'Livres écrits en classe', status: 'Livres de classe · Instagram', langs: 'FR', active: true, alert: false, week: 0, media: '', atelier: '3', atelierKind: 'post', sections: ['positioning', 'content', 'growth'], built: ['positioning', 'content'], empty: false },
      { id: 'nakiros', name: 'Nakiros', short: 'N', color: '#C6E35B', light: '#DCEF9C', soft: 'rgba(198,227,91,0.14)', kind: 'Logiciel open source', status: 'Créé aujourd’hui · à démarrer', langs: 'EN', active: false, alert: false, week: 0, media: '0', atelier: '', atelierKind: 'post', sections: ['positioning', 'content', 'launch', 'growth'], built: [], empty: true }
    ];
    const VALIDATION = { qatlr: 'auto', odyssea: 'auto', thomas: 'me', ecrire: 'me', nakiros: 'me' };
    const PROJECTS = ALL.filter((p) => eh ? p.id === 'ecrire' : p.id !== 'ecrire').map((p) => Object.assign({ validation: VALIDATION[p.id] }, p));
    const proj = PROJECTS.find((p) => p.id === s.project) || PROJECTS[0];
    const view = s.view;
    const set = (patch) => () => this.setState(patch);
    const on = (active) => active ? { bg: '#1C1E25', fg: '#F1F2F4' } : { bg: 'transparent', fg: '#868B98' };

    const rail = [
      { v: 'planning', icon: I.calendar, label: 'Planning de tous les projets' },
      { v: 'drafts', icon: I.inbox, label: 'À valider', badge: eh ? '3' : '4' },
      { v: 'assistant', icon: I.sparkles, label: 'Assistant marketing' }
    ].map((r) => Object.assign({}, r, on(view === r.v), { hasBadge: !!r.badge, go: set({ view: r.v }) }));

    const pastilles = PROJECTS.map((p) => {
      const active = view === 'project' && s.project === p.id;
      return {
        name: p.name, short: p.short, alert: p.alert,
        bg: active ? p.color : p.soft, fg: active ? '#0D0E12' : p.light,
        ring: active ? '0 0 0 2px #09090C, 0 0 0 4px ' + p.color : 'none',
        opacity: p.active ? 1 : 0.55,
        go: () => this.setState({ view: 'project', project: p.id, page: view === 'project' ? s.page : 'overview' })
      };
    });

    const MENU = [
      { label: '', items: [['overview', 'grid', 'Vue d’ensemble']] },
      { label: 'Stratégie', items: [['positioning', 'target', 'Positionnement'], ['content', 'megaphone', 'Stratégie de contenu'], ['launch', 'rocket', 'Lancement'], ['growth', 'trending', 'Croissance']] },
      { label: 'Contenus', items: [['atelier', 'clapper', 'Atelier'], ['calendar', 'calRange', 'Calendrier et idées'], ['media', 'image', 'Médiathèque'], ['identity', 'palette', 'Identité visuelle'], ['review', 'chart', 'Bilan']] },
      { label: 'Configuration', items: [['psettings', 'sliders', 'Réglages du projet']] }
    ];
    const SECTIONED = ['positioning', 'content', 'launch', 'growth', 'calendar', 'review'];
    const LABELS = {};
    MENU.forEach((g) => g.items.forEach(([page, ic, label]) => { LABELS[page] = label; }));
    const menu = MENU.map((g) => ({
      label: g.label, hasLabel: !!g.label,
      items: g.items.filter(([page]) => ['positioning', 'content', 'launch', 'growth'].indexOf(page) < 0 || proj.sections.indexOf(page) >= 0).map(([page, ic, label]) => {
        LABELS[page] = label;
        const active = view === 'project' && s.page === page;
        const sectioned = SECTIONED.indexOf(page) >= 0;
        const built = proj.built.indexOf(page) >= 0;
        const count = page === 'media' ? proj.media : page === 'psettings' ? String(proj.langs.split('·').length) : page === 'atelier' ? proj.atelier : '';
        return {
          label, icon: I[ic], bg: active ? '#1C1E25' : 'transparent', fg: active ? '#F1F2F4' : '#AEB2BD',
          ic: active ? proj.light : '#7D8290',
          isCheck: sectioned && built, isTodo: sectioned && !built, hasCount: !!count, count,
          go: set({ page })
        };
      })
    }));

    const filters = PROJECTS.map((p) => {
      const off = !!s.hidden[p.id];
      return {
        name: p.name, week: String(p.week), color: p.color, on: !off,
        box: off ? 'transparent' : p.color, fg: off ? '#7D8290' : '#E3E5EA',
        toggle: () => this.setState({ hidden: Object.assign({}, s.hidden, { [p.id]: !off }) })
      };
    });
    const legend = [
      { label: 'Prévu', color: '#868B98' }, { label: 'Programmé', color: '#6EA8FF' },
      { label: 'À publier à la main', color: '#F2B84B' }, { label: 'Publié', color: '#5CD69B' }, { label: 'Échec', color: '#FF6E6E' }
    ];
    const channels = (eh ? [
      ['all', I.layers, 'Tout', '3'], ['instagram', I.image, 'Instagram', '3'], ['done', I.history, 'Déjà publiés', '0']
    ] : [
      ['all', I.layers, 'Tout', '4'], ['linkedin', I.user, 'LinkedIn', '1'], ['discord', I.message, 'Discord', '1'], ['reddit', I.send, 'Reddit', '1'], ['articles', I.file, 'Articles', '1'], ['done', I.history, 'Déjà publiés', '12']
    ]).map(([id, icon, label, count]) => Object.assign({ icon, label, count, go: set({ channel: id }) }, on(s.channel === id)));
    const convs = (eh ? [
      { label: 'Écrivons une histoire', color: '#F07AA8', items: [['Le coin des enseignants', 'Aujourd’hui · social-content', true], ['Les premiers carrousels', 'Jeu. 4 déc. · content-calendar', false]] }
    ] : [
      { label: 'Qui a tué le Roi ?', color: '#8B6CFF', items: [['Calendrier de l’Avent', 'Aujourd’hui · content-calendar', true], ['Bilan de novembre', 'Lun. 1 déc. · content-calendar', false]] },
      { label: 'Odyssea', color: '#FF8A3D', items: [['Plan de lancement de la beta', 'Jeu. 4 déc. · launch-strategy', false]] },
      { label: 'Thomas Ailleaume', color: '#3FB6A8', items: [['Ma ligne éditoriale LinkedIn', 'Ven. 5 déc. · linkedin-content', false]] },
      { label: 'Nakiros', color: '#C6E35B', items: [['La proposition de départ', 'Aujourd’hui · product-marketing', false]] }
    ]).map((g) => ({ label: g.label, color: g.color, items: g.items.map(([title, meta, a]) => ({ title, meta, bg: a ? '#1C1E25' : 'transparent', fg: a ? '#F1F2F4' : '#C9CDD6' })) }));
    const settingsId = ['networks', 'comments', 'auto'].indexOf(s.settings) >= 0 ? s.settings : 'networks';
    const settingsMenu = [
      ['networks', I.link, 'Réseaux et comptes', true], ['comments', I.message, 'Commentaires', false], ['auto', I.clock, 'Automatisation', !eh]
    ].map(([id, icon, label, warn]) => Object.assign({ icon, label, warn, go: set({ settings: id }) }, on(settingsId === id)));
    const installs = [['thomas', 'Toi', 'Ton installation : 4 projets'], ['eh', 'Elle', 'L’installation de ta femme, sur son Mac : Écrivons une histoire']].map(([id, label, title]) => {
      const active = s.install === id;
      return { label, title, on: active, bg: active ? '#F1F2F4' : 'transparent', fg: active ? '#0D0E12' : '#AEB2BD', go: () => this.setState({ install: id, view: 'planning', project: id === 'eh' ? 'ecrire' : 'qatlr', page: 'overview', hidden: {}, channel: 'all', settings: 'networks' }) };
    });

    const isProject = view === 'project';
    const page = s.page;
    const strategyPages = ['positioning', 'content', 'launch', 'growth', 'calendar'];
    const crumbs = {
      planning: ['', 'Planning · aujourd’hui, dimanche 6 décembre'], drafts: ['', 'À valider'], assistant: ['Assistant', eh ? 'Le coin des enseignants' : 'Calendrier de l’Avent'],
      settings: ['Réglages', (settingsMenu.find((x) => x.bg !== 'transparent') || {}).label || ''], new: ['', 'Nouveau projet']
    };
    const crumb = isProject ? [proj.name, LABELS[page]] : crumbs[view];
    const setOn = on(view === 'settings');

    return {
      icons: I, rail, pastilles, menu, filters, legend, channels, convs, settingsMenu, installs, proj,
      install: s.install, nextPub: eh ? 'lun. 12:00' : '18:00',
      hidden: s.hidden, channel: s.channel, settings: settingsId, page,
      newFg: view === 'new' ? '#F1F2F4' : '#868B98', setBg: setOn.bg, setFg: setOn.fg,
      isProject, isPlanning: view === 'planning', isDrafts: view === 'drafts', isAssistant: view === 'assistant', isSettings: view === 'settings', isNew: view === 'new',
      pOverview: isProject && page === 'overview', pStrategy: isProject && strategyPages.indexOf(page) >= 0, pAtelier: isProject && page === 'atelier' && proj.atelierKind === 'video', pAtelierPost: isProject && page === 'atelier' && proj.atelierKind !== 'video',
      pMedia: isProject && page === 'media', pIdentity: isProject && page === 'identity', pReview: isProject && page === 'review', pSettings: isProject && page === 'psettings',
      hasParent: !!crumb[0], crumbParent: crumb[0], crumb: crumb[1],
      goPlanning: set({ view: 'planning' }), goNew: set({ view: 'new' }), goSettings: set({ view: 'settings' }), goAssistant: set({ view: 'assistant' }),
      goPage: (p) => this.setState({ view: 'project', page: p }),
      openAtelier: (projectId) => this.setState({ view: 'project', project: projectId || PROJECTS[0].id, page: 'atelier' })
    };
  }
}
return Component;
});
