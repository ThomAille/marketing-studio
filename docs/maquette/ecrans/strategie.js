/* Écran « Strategie » de la maquette : gabarit puis logique. */
DC.define('Strategie', `
<div style="box-sizing: border-box; padding: 28px 36px 48px; display: flex; flex-direction: column; gap: 20px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 14px">
    <div style="flex: 1 1 420px; min-width: 0">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · méthode OpenClaudia · {{skill}}</div>
      <h1 style="margin: 6px 0 0; font-size: 30px; line-height: 1.15; font-weight: 600; letter-spacing: -0.025em">{{title}}</h1>
      <p style="margin: 6px 0 0; max-width: 680px; font-size: 14px; color: #AEB2BD">{{lead}}</p>
    </div>
    <div style="display: flex; align-items: center; gap: 10px">
      <sc-if value="{{built}}" hint-placeholder-val="{{true}}"><span style="font-size: 12px; color: #868B98">Mis à jour le {{updated}}</span></sc-if>
      <button style="height: 34px; padding: 0 14px; border-radius: 9px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; display: flex; align-items: center; gap: 8px; border: {{btnBorder}}; background: {{btnBg}}; color: {{btnFg}}"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 3v4M21 5h-4"></path></svg>{{btnLabel}}</button>
    </div>
  </div>

  <sc-if value="{{notBuilt}}" hint-placeholder-val="{{false}}">
    <div style="display: flex; flex-direction: column; gap: 14px; padding: 26px; border: 1px dashed #2E313B; border-radius: 16px">
      <span style="font-size: 15px; font-weight: 600">Ce que cette section contiendra</span>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px">
        <sc-for list="{{preview}}" as="pv" hint-placeholder-count="3">
          <div style="padding: 14px; border-radius: 12px; background: #15161C; border: 1px solid #24262E; font-size: 12.5px; color: #C9CDD6; line-height: 1.5">{{pv}}</div>
        </sc-for>
      </div>
      <span style="font-size: 12.5px; color: #868B98">Claude lit les sources du projet, la médiathèque et les sections déjà construites, applique la méthode {{skill}} et te pose ses questions dans l’assistant.</span>
    </div>
  </sc-if>

  <sc-if value="{{isPositioning}}" hint-placeholder-val="{{true}}">
    <section style="padding: 24px 26px; border-radius: 16px; border: 1px solid #24262E; background: #15161C">
      <div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290; margin-bottom: 10px">L’énoncé</div>
      <p style="margin: 0; font-size: 18px; line-height: 1.55; letter-spacing: -0.01em; color: #E9EBEF">{{pos.statement}}</p>
    </section>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px">
      <sc-for list="{{pos.promises}}" as="pr" hint-placeholder-count="3">
        <div style="display: flex; flex-direction: column; gap: 8px; padding: 16px 18px; border-radius: 13px; border: 1px solid #24262E; background: #15161C">
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; color: {{light}}">Promesse {{pr.n}}</span>
          <span style="font-size: 14px; font-weight: 600; line-height: 1.4">{{pr.benefit}}</span>
          <span style="font-size: 12px; line-height: 1.5; color: #AEB2BD">Preuve : {{pr.proof}}</span>
        </div>
      </sc-for>
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 12px">
      <section style="flex: 1 1 340px; display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
        <div style="display: flex; align-items: center; gap: 12px">
          <span style="width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-weight: 700; color: #0D0E12; background: {{light}}">{{pos.initial}}</span>
          <div><div style="font-size: 15px; font-weight: 600">{{pos.persona}}</div><div style="font-size: 12px; color: #868B98">Persona</div></div>
        </div>
        <p style="margin: 0; font-size: 12.5px; line-height: 1.55; color: #C9CDD6">{{pos.personaText}}</p>
        <sc-for list="{{pos.pains}}" as="pa" hint-placeholder-count="3"><div style="display: flex; gap: 8px; font-size: 12.5px; color: #AEB2BD"><span style="color: #7D8290">—</span>{{pa}}</div></sc-for>
      </section>
      <section style="flex: 1 1 300px; display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; border-radius: 14px; border: 1px solid rgba(255,110,110,0.25); background: rgba(255,110,110,0.04)">
        <span style="font-size: 15px; font-weight: 600">À ne jamais dire</span>
        <sc-for list="{{pos.dont}}" as="dn" hint-placeholder-count="2"><div style="font-size: 12.5px; line-height: 1.5; color: #D9DCE2">{{dn}}</div></sc-for>
      </section>
    </div>
  </sc-if>

  <sc-if value="{{isContent}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-wrap: wrap; gap: 18px; padding: 20px 22px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <div style="flex: 2 1 360px">
        <div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290">Objectif</div>
        <p style="margin: 6px 0 0; font-size: 15px; line-height: 1.5">{{content.goal}}</p>
      </div>
      <div style="flex: 1 1 220px; display: flex; flex-direction: column; gap: 8px">
        <div style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #7D8290">Règle 80 / 20</div>
        <div style="display: flex; gap: 2px; height: 10px"><span style="flex: 80; border-radius: 4px 0 0 4px; background: #C9CDD6"></span><span style="flex: 20; border-radius: 0 4px 4px 0; background: #5A5F6B"></span></div>
        <span style="font-size: 12px; color: #AEB2BD">{{content.mix}}</span>
      </div>
    </section>
    <section style="display: flex; flex-direction: column; gap: 4px; border-radius: 14px; border: 1px solid #24262E; background: #15161C; overflow: hidden">
      <sc-for list="{{pillars}}" as="pl" hint-placeholder-count="5">
        <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 10px 18px; padding: 14px 20px; border-bottom: 1px solid #1F2128">
          <div style="flex: 0 0 200px; display: flex; flex-direction: column; gap: 6px">
            <span style="font-size: 14px; font-weight: 600">{{pl.name}}</span>
            <div style="display: flex; align-items: center; gap: 8px"><span style="flex: 1; height: 6px; border-radius: 3px; background: #22242B; overflow: hidden"><span style="display: block; height: 100%; border-radius: 3px; background: #C9CDD6; width: {{pl.w}}"></span></span><span style="font-family: 'Geist Mono', monospace; font-size: 11.5px; color: #C9CDD6">{{pl.share}}</span></div>
          </div>
          <span style="flex: 1 1 320px; font-size: 12.5px; line-height: 1.5; color: #AEB2BD">{{pl.text}}</span>
          <span style="display: flex; gap: 6px; flex-wrap: wrap"><sc-for list="{{pl.formats}}" as="f" hint-placeholder-count="1"><span style="font-size: 11.5px; padding: 2px 8px; border-radius: 999px; border: 1px solid {{f.bd}}; color: {{f.fg}}">{{f.label}}</span></sc-for></span>
        </div>
      </sc-for>
    </section>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px">
      <sc-for list="{{themeDays}}" as="td" hint-placeholder-count="3">
        <div style="display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border-radius: 12px; border: 1px solid #24262E; background: #15161C">
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: {{light}}">{{td.day}}</span>
          <span style="font-size: 13px; line-height: 1.45">{{td.text}}</span>
        </div>
      </sc-for>
    </div>
  </sc-if>

  <sc-if value="{{isLaunch}}" hint-placeholder-val="{{false}}">
    <div style="display: flex; flex-direction: column; gap: 10px">
      <sc-for list="{{phases}}" as="ph" hint-placeholder-count="5">
        <section style="display: flex; gap: 16px; padding: 16px 18px; border-radius: 13px; border: 1px solid #24262E; background: #15161C">
          <span style="width: 28px; height: 28px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center; font-family: 'Geist Mono', monospace; font-size: 12px; font-weight: 600; background: {{ph.dotBg}}; color: {{ph.dotFg}}">{{ph.n}}</span>
          <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px">
            <div style="display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 8px"><span style="font-size: 14px; font-weight: 600">{{ph.name}}</span><span style="font-size: 12px; color: {{ph.stateFg}}">{{ph.state}}</span></div>
            <sc-for list="{{ph.tasks}}" as="tk" hint-placeholder-count="2">
              <label style="display: flex; gap: 10px; align-items: flex-start; font-size: 12.5px; line-height: 1.45; cursor: pointer; color: {{tk.fg}}"><input type="checkbox" checked="{{tk.done}}" onChange="{{tk.toggle}}" style="margin: 2px 0 0; width: 15px; height: 15px; accent-color: #5CD69B; flex: none"><span style="text-decoration: {{tk.deco}}">{{tk.label}}</span></label>
            </sc-for>
          </div>
        </section>
      </sc-for>
    </div>
  </sc-if>

  <sc-if value="{{isGrowth}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-direction: column; gap: 8px; padding: 22px 24px; border-radius: 16px; border: 1px solid {{line}}; background: {{wash}}">
      <span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; letter-spacing: 0.1em; text-transform: uppercase; color: #AEB2BD">Métrique principale</span>
      <span style="font-size: 21px; line-height: 1.3; font-weight: 600; letter-spacing: -0.015em">Joueurs qui résolvent au moins un défi du jour dans la semaine</span>
      <span style="font-size: 12.5px; color: #C9CDD6">En attendant le suivi dans le jeu : les appareils actifs par semaine dans App Store Connect.</span>
    </section>
    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px">
      <sc-for list="{{funnel}}" as="fn" hint-placeholder-count="5">
        <div style="display: flex; flex-direction: column; gap: 6px; padding: 14px; border-radius: 12px; border: 1px solid #24262E; background: #15161C">
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: {{light}}">{{fn.stage}}</span>
          <span style="font-size: 12.5px; line-height: 1.45; color: #D9DCE2">{{fn.metric}}</span>
          <span style="font-size: 11.5px; color: #868B98">Actuel : pas encore mesuré</span>
        </div>
      </sc-for>
    </div>
    <section style="display: flex; flex-direction: column; gap: 10px">
      <h2 style="margin: 0; font-size: 16px; font-weight: 600">Expériences à tenter</h2>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 10px">
        <sc-for list="{{experiments}}" as="ex" hint-placeholder-count="4">
          <div style="display: flex; flex-direction: column; gap: 6px; padding: 14px 16px; border-radius: 12px; border: 1px solid #24262E; background: #15161C">
            <span style="font-size: 13.5px; font-weight: 600">{{ex.name}}</span>
            <span style="font-size: 12px; line-height: 1.5; color: #AEB2BD">{{ex.text}}</span>
          </div>
        </sc-for>
      </div>
    </section>
  </sc-if>

  <sc-if value="{{isCalendar}}" hint-placeholder-val="{{false}}">
    <div style="display: flex; flex-wrap: wrap; gap: 6px">
      <sc-for list="{{ideaFilters}}" as="f" hint-placeholder-count="5">
        <button onClick="{{f.go}}" aria-pressed="{{f.on}}" style="height: 30px; padding: 0 11px; border-radius: 999px; font: inherit; font-size: 12.5px; font-weight: 500; cursor: pointer; border: 1px solid {{f.bd}}; background: {{f.bg}}; color: {{f.fg}}">{{f.label}}</button>
      </sc-for>
    </div>
    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 10px">
      <sc-for list="{{ideas}}" as="i" hint-placeholder-count="6">
        <div style="display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px; border: 1px solid #24262E; background: #15161C">
          <span style="display: flex; justify-content: space-between; gap: 8px"><span style="font-size: 11.5px; color: #AEB2BD">{{i.pillar}}</span><span style="font-size: 11.5px; font-weight: 500; color: {{i.stFg}}">{{i.status}}</span></span>
          <span style="font-size: 13px; line-height: 1.45">{{i.title}}</span>
          <button style="align-self: flex-start; height: 28px; padding: 0 10px; border-radius: 8px; border: 1px solid #2C2F38; background: transparent; color: #C9CDD6; font: inherit; font-size: 12px; cursor: pointer">Ouvrir dans l’Atelier</button>
        </div>
      </sc-for>
    </div>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { tasks: {}, idea: 'all' };
  }
  renderVals() {
    const s = this.state;
    const p = Object.assign({ id: 'qatlr', name: 'Qui a tué le Roi ?', color: '#8B6CFF', light: '#BBA9FF', built: ['positioning', 'content', 'launch', 'growth', 'calendar', 'review'] }, this.props.project || {});
    const section = this.props.section || 'positioning';
    const hexA = (hex, a) => 'rgba(' + parseInt(hex.slice(1, 3), 16) + ',' + parseInt(hex.slice(3, 5), 16) + ',' + parseInt(hex.slice(5, 7), 16) + ',' + a + ')';
    const META = {
      positioning: ['Positionnement', 'product-marketing', 'Ce qui rend le projet unique, pour qui, et les 3 promesses avec leurs preuves. Claude s’en sert pour chaque accroche.', ['L’énoncé de positionnement en une phrase', '3 promesses, chacune avec sa preuve visible dans le projet', 'Le persona, ses frustrations, et ce qu’il ne faut jamais dire']],
      content: ['Stratégie de contenu', 'content-calendar', 'Les piliers, la règle 80/20, les jours thématiques et les formats : c’est ce que l’app publie chaque jour.', ['Les piliers et leur part', 'Le rythme par réseau et les meilleurs horaires', 'Les formats conseillés par pilier : vidéo, carrousel, post texte, selon les réseaux']],
      launch: ['Lancement', 'launch-strategy', 'Le plan du lancement, phase par phase. Coche au fil de l’eau : l’assistant voit ce qui reste.', ['Le type de lancement et sa date', 'Le plan semaine par semaine, en tâches à cocher', 'Les chiffres à suivre pendant le premier mois']],
      growth: ['Croissance', 'growth-strategy', 'La métrique qui compte pour ce projet, l’entonnoir AARRR et les expériences à tenter.', ['La métrique principale et pourquoi', 'L’entonnoir acquisition → recommandation', 'Les expériences, chacune avec son hypothèse']],
      calendar: ['Calendrier et idées', 'content-calendar', 'La réserve d’idées par pilier. Claude y pioche quand la réserve de posts baisse ; tu peux en ouvrir une dans l’Atelier.', ['Les idées retenues par pilier', 'Les dates clés de l’année', 'Ce qu’on peut recycler et quand']]
    };
    const SKILLS = { thomas: { positioning: 'icp-builder, linkedin-content', content: 'linkedin-content, content-calendar' }, ecrire: { content: 'social-content, content-calendar' } };
    const M0 = META[section] || META.positioning;
    const M = [M0[0], ((SKILLS[p.id] || {})[section]) || M0[1], M0[2], M0[3]];
    const built = p.built.indexOf(section) >= 0;
    const DATES = { positioning: { odyssea: '28 novembre', thomas: '5 décembre', ecrire: '4 décembre' }[p.id] || '29 novembre', content: { thomas: '5 décembre', ecrire: '4 décembre' }[p.id] || '29 novembre', launch: '4 décembre', growth: '29 novembre', calendar: '29 novembre' };
    const POS = {
      qatlr: {
        statement: 'Pour les amateurs de casse-tête qui font chaque jour leur sudoku et veulent un défi qui raconte quelque chose, Qui a tué le Roi ? transforme la grille en enquête : tu places les suspects grâce aux indices, puis tu démasques celui qui ment. Une seule solution, sans jamais deviner, et un nouveau château chaque jour.',
        promises: [['Un casse-tête juste : une seule solution, trouvée par la logique, jamais au hasard', 'les indices placés dans le décor, un personnage par ligne et par colonne'], ['À la fin, la grille devient une enquête : un seul suspect ment, et c’est le coupable', 'le carnet, les témoignages et la fiche des suspects'], ['Un nouveau château chaque jour, le même pour tout le monde', 'le calendrier des défis du jour et la série en cours']],
        persona: 'Claire, 32 ans', personaText: 'Elle fait sa grille de sudoku ou de logique tous les jours dans le train et le soir. Elle adore les séries policières et cherche un casse-tête qui la surprenne encore.',
        pains: ['Son sudoku du jour est devenu mécanique', 'Les jeux d’enquête essayés finissaient en devinette, ou vendaient la solution', 'Les pubs qui s’ouvrent au milieu d’une grille'],
        dont: ['« Murder sudoku » comme catégorie : on dit « un sudoku qui devient une enquête », et la différence, c’est le menteur.', 'Le nom d’un concurrent ou d’une marque : on parle du genre, jamais d’un titre.']
      },
      odyssea: {
        statement: 'Pour les joueurs de stratégie spatiale sur ordinateur qui veulent un univers persistant sans veiller devant l’écran, Odyssea est un jeu de stratégie spatiale persistant, gratuit dans le navigateur, qui se gouverne depuis un OS d’empereur : ici, l’absence est une délégation, et à ton retour chaque responsable de l’empire te rend compte.',
        promises: [['Quand tu n’es pas là, tes commandants décident, selon le plan que tu leur as écrit', 'le programme d’un commandant et le rapport de la bataille livrée dans la nuit'], ['Toute la carte est un terrain : l’endroit où tu frappes compte autant que ce que tu alignes', 'une flotte en patrouille hors de toute planète, un convoi pris dans le vide'], ['Tu gouvernes depuis un OS d’empereur, pas depuis un tableau de chiffres', 'le bureau, ses fenêtres posées sur la carte de la galaxie']],
        persona: 'Alex, 34 ans', personaText: 'Salarié dans la tech, il a passé ses années de lycée sur les jeux de stratégie spatiale par navigateur et ne joue plus qu’à des 4X solo, quand il a un week-end libre.',
        pains: ['Les minuteurs qui obligent à être là', 'Une absence qui expose sa flotte', 'Des écrans en tableaux de chiffres'],
        dont: ['Le nom d’un jeu concurrent : on parle du genre.', 'Promettre une date de sortie publique avant la fin de la beta.']
      }
    };
    POS.thomas = {
      statement: 'Pour les développeurs et les indés curieux de l’IA qui veulent voir ce qu’on construit vraiment seul, Thomas Ailleaume raconte, chiffres à l’appui, comment un développeur sort des jeux et des outils avec Claude, sans équipe ni budget. Contrairement aux posts « 10 prompts magiques », chaque post montre un vrai projet, ses vrais chiffres et ce qui n’a pas marché.',
      promises: [['Des chiffres vrais, jamais arrondis', 'le bilan de Qui a tué le Roi ? : 2 670 vues et 5 téléchargements la première semaine'], ['Du concret : ce qui est construit se montre à l’écran', 'Marketing Studio, Nakiros, Odyssea : des captures, pas des promesses'], ['Ce qui rate autant que ce qui marche', 'le teaser oublié dans les brouillons TikTok, les énigmes à 60 vues']],
      persona: 'Julien, 38 ans', personaText: 'Développeur dans une ESN, il suit l’IA de près et rêve de sortir son propre produit le soir. Il lit LinkedIn dans les transports et passe vite sur tout ce qui ressemble à de la pub.',
      pains: ['Les posts sur l’IA qui promettent sans rien montrer', 'Pas le temps de faire la com de ses propres projets', 'Ne sait pas par où commencer un projet perso'],
      dont: ['Un chiffre arrondi ou gonflé.', 'Le ton du gourou : on raconte ce qu’on a fait, on ne donne pas de leçon.']
    };
    POS.ecrire = {
      statement: 'Pour les enseignants du primaire qui cherchent un projet d’écriture motivant, avec un vrai aboutissement, Écrivons une histoire fait de l’histoire inventée en classe un livre imprimé de qualité professionnelle. Contrairement à un atelier d’écriture classique, chaque élève repart avec son livre, et le projet reste gratuit pour l’école : les précommandes des familles le financent.',
      promises: [['Un vrai livre, imprimé comme en librairie', 'les livres des classes, montrés page par page'], ['Gratuit pour l’école', 'financé par les précommandes des familles, validé dès cinq exemplaires, remboursé sinon'], ['Un projet qui travaille le programme', 'écriture, français, arts plastiques : les compétences approfondies']],
      persona: 'Sophie, 41 ans', personaText: 'Professeure des écoles en CM1, elle cherche chaque année un projet qui motive toute la classe et dont les familles se souviendront.',
      pains: ['Les projets qui coûtent à la coopérative scolaire', 'Les ateliers qui ne laissent aucune trace à la fin de l’année', 'Monter seule un projet de A à Z'],
      dont: ['Un enfant reconnaissable sans l’accord écrit de ses parents.', 'Un délai d’impression qui n’est pas confirmé.']
    };
    const P = POS[p.id] || POS.qatlr;
    const CONTENT = {
      qatlr: { goal: 'Faire télécharger le jeu aux amateurs de casse-tête francophones, et les faire revenir chaque jour au défi du jour.', mix: '80 % de valeur · 20 % de promotion · 3 vidéos par semaine' },
      thomas: { goal: 'Se faire connaître des développeurs et des indés comme celui qui construit vraiment avec Claude, et leur faire découvrir les jeux et les outils du studio.', mix: '80 % de valeur · 20 % de promotion · 2 posts par semaine',
        pillars: [['Les coulisses', 35, 'Ce que je construis cette semaine, avec une capture et un chiffre.', ['Post texte', 'Carrousel']], ['Ce que j’apprends avec Claude', 30, 'Une méthode, une erreur, un réglage : ce qui marche pour coder et publier avec un agent.', ['Carrousel']], ['Les bilans', 20, 'Les chiffres de la semaine ou du mois, sans arrondi, et ce que je change.', ['Post texte', 'Carrousel']], ['Les projets du studio', 15, 'Un jeu ou un outil présenté par son créateur, avec son lien en commentaire.', ['Post texte']]],
        themeDays: [['Mardi', 'Les coulisses : ce qui avance, ce qui coince'], ['Jeudi', 'Ce que j’apprends avec Claude, ou le bilan du mois']] },
      ecrire: { goal: 'Faire connaître l’offre aux enseignants du primaire avant les projets du printemps, et donner envie aux familles de précommander.', mix: '80 % de valeur · 20 % de promotion · 3 posts par semaine',
        pillars: [['Les livres des classes', 35, 'Un livre terminé : sa couverture, ses plus belles pages, l’histoire de la classe.', ['Carrousel', 'Photo']], ['Le coin des enseignants', 30, 'Des idées pour lancer l’écriture, le déroulé du projet, les compétences du programme.', ['Carrousel']], ['Comment ça marche', 20, 'Gratuit pour l’école, précommandes des familles, délais : les questions d’avant le projet.', ['Carrousel']], ['Le podcast', 15, 'Un extrait d’épisode en vidéo courte.', ['Reel']]],
        themeDays: [['Lundi', 'Comment ça marche : une question d’enseignant'], ['Mercredi', 'Le coin des enseignants : une idée pour la classe'], ['Vendredi', 'Le livre de la semaine']] }
    };
    const C = CONTENT[p.id] || CONTENT.qatlr;
    const PILLARS = C.pillars || [
      ['Énigmes', 25, 'Un vrai château du jeu, ses indices ou ses témoignages, et la question « qui ment ? » : le joueur répond en commentaire.', ['Défi', 'Récit']],
      ['Apprendre à démasquer', 30, 'La solution expliquée de l’énigme de la veille, les règles en 10 secondes, les astuces de détective.', ['Tuto', 'Liste']],
      ['Le jeu', 20, 'Une fonctionnalité réelle par vidéo : la campagne du 4×4 au 10×10, les rangs, le défi du jour.', ['Avant / après']],
      ['Défis du détective', 15, 'Le défi du dimanche, trois étoiles sans perdre un cœur, garder sa série.', ['Défi']],
      ['Histoire du jeu', 10, 'Le jeu indé raconté par son créateur : la règle du menteur, les premières versions.', []]
    ];
    const THEME_DAYS = C.themeDays || [['Mercredi', 'L’énigme de la semaine, solution le lendemain'], ['Jeudi', 'La solution expliquée de l’énigme d’hier'], ['Dimanche', 'Le défi du dimanche, une semaine sur deux ; l’autre, le jeu en vrai']];
    const PHASES = [
      ['Maintenant, en attendant Google : préparer', [['Obtenir la validation du compte développeur entreprise', true], ['Mettre en ligne la politique de confidentialité Android', true]]],
      ['Dès la validation : créer l’app et tester en interne', [['Créer l’app dans la Play Console : fiche, classification, sécurité des données', true], ['Tester chez 5 à 14 proches sur de vrais téléphones', true]]],
      ['Production : envoyer et attendre la vérification', [['Passer la release en production, tous pays', true]]],
      ['Jour de la sortie : annoncer', [['Publier la vidéo « Le jeu arrive sur Android » sur les 3 réseaux', true], ['Remplacer « Bientôt sur Android » par « Gratuit sur iPhone et Android » dans les bios', false]]],
      ['Semaines 1 à 4 : mesurer et ajuster', [['Suivre la Play Console : visiteurs de la fiche, installations, plantages', false], ['Noter chaque lundi les téléchargements à côté des vues', false]]]
    ];
    const phases = PHASES.map(([name, tasks], i) => {
      const list = tasks.map(([label, done0], j) => {
        const key = i + '-' + j;
        const done = s.tasks[key] !== undefined ? s.tasks[key] : done0;
        return { label, done, fg: done ? '#7D8290' : '#E3E5EA', deco: done ? 'line-through' : 'none', toggle: () => this.setState({ tasks: Object.assign({}, s.tasks, { [key]: !done }) }) };
      });
      const doneAll = list.every((t) => t.done), some = list.some((t) => t.done);
      return { n: String(i + 1), name, tasks: list, state: doneAll ? 'Fait' : some ? 'En cours' : 'À venir', stateFg: doneAll ? '#5CD69B' : some ? '#F2B84B' : '#868B98', dotBg: doneAll ? 'rgba(92,214,155,0.16)' : '#1C1E25', dotFg: doneAll ? '#5CD69B' : '#C9CDD6' };
    });
    const IDEAS = [
      ['Apprendre', 'retenue', '« J’ai vu » ou « J’ai entendu » : la différence qui démasque un menteur'],
      ['Apprendre', 'retenue', 'Une cape, un chapeau, un bâton qui tape le sol : comment la fiche des suspects désigne le fuyard'],
      ['Histoire', 'retenue', 'Mes premiers joueurs bloquaient sur les témoignages : ce que j’ai changé'],
      ['Défis', 'retenue', 'Défi : tenir ta série une semaine entière, du petit château du lundi au plus grand'],
      ['Le jeu', 'retenue', 'Gratuit, et jamais de pub pendant l’enquête : un seul achat « Sans pub »'],
      ['Histoire', 'retenue', 'Apple a refusé mon jeu deux fois : le testeur ne trouvait pas l’achat « Sans pub »'],
      ['Défis', 'retenue', 'POV : il te reste un seul cœur, et tu hésites encore entre deux témoignages'],
      ['Apprendre', 'retenue', 'Les portes trahissent le fuyard : par laquelle il a pu passer, et qui pouvait la voir'],
      ['Histoire', 'idée', 'Pourquoi chaque château n’a qu’une seule solution : le jeu vérifie chaque enquête']
    ];
    const ideaFilters = ['all', 'Apprendre', 'Défis', 'Histoire', 'Le jeu'].map((id) => {
      const on = s.idea === id;
      return { label: id === 'all' ? 'Toutes · ' + IDEAS.length : id, on, bd: on ? '#F1F2F4' : '#2C2F38', bg: on ? '#F1F2F4' : 'transparent', fg: on ? '#0D0E12' : '#C9CDD6', go: () => this.setState({ idea: id }) };
    });
    const show = built && (section !== 'content' && section !== 'launch' && section !== 'growth' && section !== 'calendar' || p.id === 'qatlr' || (section === 'content' && !!CONTENT[p.id]));
    return {
      pname: p.name, light: p.light, line: hexA(p.color, 0.28), wash: hexA(p.color, 0.07),
      title: M[0], skill: M[1], lead: M[2], preview: M[3], updated: DATES[section], built: show, notBuilt: !show,
      btnLabel: show ? 'Mettre à jour avec OpenClaudia' : 'Construire avec OpenClaudia',
      btnBg: show ? '#15161C' : '#F1F2F4', btnFg: show ? '#E3E5EA' : '#0D0E12', btnBorder: show ? '1px solid #2C2F38' : 'none',
      isPositioning: show && section === 'positioning', isContent: show && section === 'content', isLaunch: show && section === 'launch', isGrowth: show && section === 'growth', isCalendar: show && section === 'calendar',
      pos: { statement: P.statement, promises: P.promises.map(([benefit, proof], i) => ({ n: i + 1, benefit, proof })), persona: P.persona, initial: P.persona.charAt(0), personaText: P.personaText, pains: P.pains, dont: P.dont },
      pillars: PILLARS.map(([name, share, text, formats]) => ({ name, share: share + ' %', w: (share / 35 * 100) + '%', text, formats: formats.length ? formats.map((f) => ({ label: f, bd: '#3A3D47', fg: '#C9CDD6' })) : [{ label: 'format à choisir', bd: 'rgba(242,184,75,0.4)', fg: '#F2C66E' }] })),
      themeDays: THEME_DAYS.map(([day, text]) => ({ day, text })), content: { goal: C.goal, mix: C.mix },
      phases,
      funnel: [['Acquisition', 'Impressions et conversion des fiches App Store et Google Play'], ['Activation', 'Didacticiel fini, puis première enquête résolue, menteur démasqué'], ['Rétention', 'J1 / J7 / J28, puis les séries du défi du jour'], ['Revenus', 'Revenus pub par joueur actif et achats « Sans pub »'], ['Recommandation', 'Avis sur les stores, puis résultats du défi du jour partagés']].map(([stage, metric]) => ({ stage, metric })),
      experiments: [['Demander un avis au bon moment', 'La demande d’avis native après une victoire à trois étoiles, à partir de la cinquième enquête.'], ['Tester la première capture de la fiche', '« L’un d’eux ment. Lequel ? » au lieu de « Le roi est mort. Qui l’a tué ? ».'], ['Un rappel pour ne pas casser sa série', 'Un rappel quotidien facultatif, proposé après le premier défi du jour réussi.'], ['Partager son résultat du défi du jour', 'En un geste : date, taille du château, étoiles, série et lien du jeu.']].map(([name, text]) => ({ name, text })),
      ideaFilters,
      ideas: IDEAS.filter((x) => s.idea === 'all' || x[0] === s.idea).map(([pillar, status, title]) => ({ pillar, status: status === 'retenue' ? 'Retenue' : 'Idée', stFg: status === 'retenue' ? '#5CD69B' : '#AEB2BD', title }))
    };
  }
}
return Component;
});
