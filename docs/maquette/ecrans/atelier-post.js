/* Écran « AtelierPost » de la maquette : gabarit puis logique. */
DC.define('AtelierPost', `
<div style="box-sizing: border-box; padding: 24px 36px 40px; display: flex; flex-direction: column; gap: 16px; background: #0D0E12; color: #F1F2F4; font-family: Geist, -apple-system, sans-serif; font-size: 13.5px; line-height: 1.45">

  <sc-if value="{{empty}}" hint-placeholder-val="{{false}}">
    <section style="display: flex; flex-direction: column; gap: 12px; align-items: flex-start; padding: 28px; border-radius: 14px; border: 1px dashed #2C2F38; max-width: 720px">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Atelier</div>
      <h1 style="margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -0.02em">Rien à retoucher pour l’instant</h1>
      <p style="margin: 0; font-size: 14px; line-height: 1.55; color: #AEB2BD">L’Atelier s’adapte aux formats du projet : montage vidéo, post texte, carrousel. Ils viennent de la stratégie de contenu, qui vient elle-même du positionnement.</p>
      <button class="ms-prim" onClick="{{goPositioning}}" style="height: 36px; padding: 0 16px; border: none; border-radius: 9px; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600">Construire le positionnement avec OpenClaudia</button>
    </section>
  </sc-if>

  <sc-if value="{{full}}" hint-placeholder-val="{{true}}">
  <div style="display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 16px">
    <div style="flex: 1 1 420px; min-width: 0">
      <div style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: #868B98">{{pname}} · Atelier · {{post.format}}</div>
      <h1 style="margin: 6px 0 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -0.02em">{{post.a}}<span style="color: {{light}}">{{post.em}}</span>{{post.b}}</h1>
    </div>
    <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap">
      <span style="display: inline-flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px; border-radius: 9px; border: 1px solid #24262E; font-size: 12.5px; color: {{status.fg}}"><span style="width: 7px; height: 7px; border-radius: 50%; background: {{status.fg}}"></span>{{status.label}}</span>
      <button class="ms-prim" onClick="{{primary}}" style="height: 34px; padding: 0 14px; border: none; border-radius: 9px; background: #F1F2F4; color: #0D0E12; font: inherit; font-size: 13px; font-weight: 600">{{primaryLabel}}</button>
    </div>
  </div>

  <div role="tablist" aria-label="Posts" style="display: flex; flex-wrap: wrap; align-items: center; gap: 6px">
    <sc-for list="{{tabs}}" as="t" hint-placeholder-count="3">
      <button role="tab" aria-selected="{{t.on}}" onClick="{{t.go}}" style="max-width: 280px; height: 32px; padding: 0 12px; border-radius: 9px; font: inherit; font-size: 12.5px; font-weight: 500; display: flex; align-items: center; gap: 8px; cursor: pointer; border: 1px solid {{t.bd}}; background: {{t.bg}}; color: {{t.fg}}"><span style="width: 7px; height: 7px; flex: none; border-radius: 50%; background: {{t.dot}}"></span><span style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{t.label}}</span></button>
    </sc-for>
    <button style="height: 32px; padding: 0 12px; border-radius: 9px; border: 1px dashed #353843; background: transparent; color: #868B98; font: inherit; font-size: 12.5px; cursor: pointer">+ Nouveau post</button>
  </div>

  <div style="display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start">

    <section aria-label="Claude" style="flex: 1 1 280px; max-width: 320px; min-width: 0; display: flex; flex-direction: column; gap: 12px; padding: 14px; border-radius: 14px; border: 1px solid #24262E; background: #15161C">
      <div style="display: flex; align-items: baseline; justify-content: space-between; gap: 8px"><span style="font-size: 13.5px; font-weight: 600">Claude</span><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #7D8290">{{post.skill}}</span></div>
      <sc-for list="{{chat}}" as="c" hint-placeholder-count="3">
        <div style="display: flex; flex-direction: column; gap: 6px; align-self: {{c.align}}; max-width: 100%">
          <span style="padding: {{c.pad}}; border-radius: 10px; background: {{c.bg}}; font-size: 12.5px; line-height: 1.55; color: #D9DCE2">{{c.text}}</span>
          <sc-if value="{{c.hasTag}}" hint-placeholder-val="{{false}}"><span style="align-self: flex-start; font-family: 'Geist Mono', monospace; font-size: 10.5px; padding: 2px 7px; border-radius: 6px; border: 1px solid #2C2F38; color: #868B98">{{c.tag}}</span></sc-if>
        </div>
      </sc-for>
      <div style="display: flex; align-items: flex-end; gap: 8px; padding: 10px 12px; border-radius: 11px; border: 1px solid #2C2F38; background: #0D0E12">
        <input value="{{draft}}" onChange="{{setDraft}}" aria-label="Demander une retouche" placeholder="Demande une retouche…" style="flex: 1; min-width: 0; height: 28px; border: none; background: transparent; color: #F1F2F4; font: inherit; font-size: 12.5px; outline: none">
        <button onClick="{{send}}" aria-label="Envoyer" style="width: 28px; height: 28px; flex: none; border-radius: 8px; border: none; background: #F1F2F4; color: #0D0E12; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"></path></svg></button>
      </div>
    </section>

    <section aria-label="Aperçu" style="flex: 2 1 380px; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 12px">
      <sc-if value="{{isText}}" hint-placeholder-val="{{false}}">
        <article style="width: 100%; max-width: 520px; box-sizing: border-box; border-radius: 12px; background: #FFFFFF; color: #1D2226; padding: 16px 16px 10px; display: flex; flex-direction: column; gap: 12px; font-family: -apple-system, 'Segoe UI', Geist, sans-serif">
          <div style="display: flex; align-items: center; gap: 10px">
            <span style="width: 44px; height: 44px; border-radius: 50%; flex: none; background: {{color}}; color: #0D0E12; font-size: 15px; font-weight: 700; display: flex; align-items: center; justify-content: center">{{short}}</span>
            <div style="display: flex; flex-direction: column; min-width: 0">
              <span style="font-size: 14px; font-weight: 600">{{pname}}</span>
              <span style="font-size: 12px; color: #56687A">Développeur indé · jeux et outils avec Claude</span>
              <span style="font-size: 12px; color: #56687A">{{post.whenShort}} · Visible par tous</span>
            </div>
          </div>
          <div style="font-size: 14px; line-height: 1.5; white-space: pre-line">{{shownText}}<sc-if value="{{canExpand}}" hint-placeholder-val="{{true}}"><button onClick="{{toggleMore}}" style="border: none; background: transparent; padding: 0 0 0 4px; color: #56687A; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer">… voir plus</button></sc-if></div>
          <div style="display: flex; justify-content: space-around; padding-top: 8px; border-top: 1px solid #E8E8E8; font-size: 13px; font-weight: 600; color: #56687A"><span>J’aime</span><span>Commenter</span><span>Republier</span><span>Envoyer</span></div>
        </article>
        <span style="font-size: 12px; color: #868B98">{{previewNote}}</span>
      </sc-if>
      <sc-if value="{{isCarousel}}" hint-placeholder-val="{{true}}">
        <div style="position: relative; width: 100%; max-width: 420px; aspect-ratio: 4 / 5; box-sizing: border-box; border-radius: 14px; overflow: hidden; padding: 34px 32px; display: flex; flex-direction: column; justify-content: center; gap: 16px; background: {{st.bg}}">
          <span aria-hidden="true" style="position: absolute; left: 0; top: 0; right: 0; height: 8px; background: {{st.band}}"></span>
          <span style="font-family: 'Geist Mono', monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: {{st.sub}}">{{slide.kicker}}</span>
          <span style="font-family: {{st.font}}; font-size: {{slide.size}}; line-height: 1.12; font-weight: 700; color: {{st.fg}}">{{slide.title}}</span>
          <span style="font-family: {{st.body}}; font-size: 16px; line-height: 1.5; color: {{st.text}}">{{slide.body}}</span>
          <span style="position: absolute; left: 32px; bottom: 22px; font-size: 12px; font-weight: 600; color: {{st.sub}}">{{handle}}</span>
          <span style="position: absolute; right: 22px; bottom: 22px; font-family: 'Geist Mono', monospace; font-size: 12px; font-weight: 600; color: {{st.sub}}">{{slide.n}} / {{slide.total}}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 10px">
          <button onClick="{{prevSlide}}" aria-label="Image précédente" style="width: 32px; height: 32px; border-radius: 50%; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"></path></svg></button>
          <span style="display: flex; gap: 5px"><sc-for list="{{dots}}" as="dt" hint-placeholder-count="5"><button onClick="{{dt.go}}" aria-label="{{dt.label}}" style="width: 8px; height: 8px; padding: 0; border-radius: 50%; border: none; cursor: pointer; background: {{dt.c}}"></button></sc-for></span>
          <button onClick="{{nextSlide}}" aria-label="Image suivante" style="width: 32px; height: 32px; border-radius: 50%; border: 1px solid #2C2F38; background: #15161C; color: #C9CDD6; display: flex; align-items: center; justify-content: center; cursor: pointer"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"></path></svg></button>
        </div>
        <span style="font-size: 12px; color: #868B98">{{previewNote}}</span>
      </sc-if>
    </section>

    <section style="flex: 1 1 300px; max-width: 360px; min-width: 0; display: flex; flex-direction: column; gap: 12px">
      <sc-if value="{{isCarousel}}" hint-placeholder-val="{{true}}">
        <div style="display: flex; flex-direction: column; gap: 6px">
          <span style="font-size: 13.5px; font-weight: 600">Images</span>
          <sc-for list="{{slides}}" as="sl" hint-placeholder-count="5">
            <button onClick="{{sl.go}}" style="display: flex; align-items: center; gap: 10px; padding: 7px 9px; border-radius: 10px; text-align: left; font: inherit; color: inherit; cursor: pointer; border: 1px solid {{sl.bd}}; background: {{sl.bg}}">
              <span style="width: 30px; height: 37px; flex: none; border-radius: 5px; background: {{st.bg}}; border-top: 3px solid {{st.band}}; box-sizing: border-box"></span>
              <span style="display: flex; flex-direction: column; min-width: 0"><span style="font-family: 'Geist Mono', monospace; font-size: 10.5px; color: #868B98">{{sl.n}}</span><span style="font-size: 12.5px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{{sl.title}}</span></span>
            </button>
          </sc-for>
        </div>
      </sc-if>
      <label style="display: flex; flex-direction: column; gap: 6px; font-size: 13.5px; font-weight: 600">{{textLabel}}
        <textarea value="{{text}}" onChange="{{setText}}" rows="{{rows}}" style="resize: vertical; padding: 10px 12px; border-radius: 10px; border: 1px solid #2C2F38; background: #0D0E12; color: #E3E5EA; font: inherit; font-size: 12.5px; font-weight: 400; line-height: 1.55"></textarea>
      </label>
      <div style="display: flex; flex-direction: column; gap: 7px; padding: 12px 14px; border-radius: 12px; border: 1px solid #24262E; background: #15161C">
        <span style="font-size: 13px; font-weight: 600">Vérifié avant publication</span>
        <sc-for list="{{checks}}" as="ck" hint-placeholder-count="4">
          <span style="display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; line-height: 1.45; color: #C9CDD6"><span style="width: 7px; height: 7px; margin-top: 6px; flex: none; border-radius: 50%; background: {{ck.c}}"></span><span><span style="color: #F1F2F4; font-weight: 500">{{ck.label}}</span> · {{ck.text}}</span></span>
        </sc-for>
      </div>
      <sc-if value="{{hasWho}}" hint-placeholder-val="{{false}}">
        <div style="display: flex; flex-direction: column; gap: 6px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(240,122,168,0.3); background: rgba(240,122,168,0.06)">
          <span style="font-size: 13px; font-weight: 600">Validé par une autre personne</span>
          <span style="font-size: 12.5px; line-height: 1.5; color: #C9CDD6">{{who}}</span>
        </div>
      </sc-if>
    </section>
  </div>
  </sc-if>
</div>
`, function (DCLogic) {
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { forId: null, tab: 0, slide: 0, more: false, text: {}, ok: {}, draft: '', sent: {} };
  }
  renderVals() {
    let s = this.state;
    const p = this.props.project || { id: 'thomas', name: 'Thomas Ailleaume', short: 'TA', color: '#3FB6A8', light: '#86DACF' };
    const go = (page) => () => { if (this.props.onGo) this.props.onGo(page); };
    const STYLE = {
      thomas: { bg: '#FFFFFF', band: '#3FB6A8', fg: '#0D0E12', text: '#3A4048', sub: '#56687A', font: 'Geist, sans-serif', body: 'Geist, sans-serif', big: '34px', small: '28px' },
      ecrire: { bg: '#E8F9F7', band: '#FFC577', fg: '#376B58', text: '#2F4F44', sub: '#376B58', font: "'Caveat', cursive", body: "'Montserrat', sans-serif", big: '46px', small: '40px' }
    };
    const DATA = {
      thomas: { handle: 'Thomas Ailleaume', posts: [
        { id: 't1', kind: 'text', a: 'Je déteste faire de la com. ', em: 'Alors j’ai codé l’outil qui la fait à ma place', b: '.', whenShort: 'Mar. 8 déc. 08:30', status: 'val', skill: 'linkedin-content',
          text: 'Je déteste faire de la com.\nAlors j’ai codé l’outil qui la fait à ma place.\n\nIl y a un mois, je sortais mon jeu « Qui a tué le Roi ? » et je n’avais aucune envie de passer mes soirées sur TikTok.\nAlors j’ai écrit Marketing Studio : il planifie, monte et publie une vidéo par jour sur 3 réseaux.\n\nPremière semaine :\n→ 24 publications sur 27\n→ 2 670 vues, dont 77 % sur TikTok\n→ 5 téléchargements\n\nCe qui marche : les vidéos qui se comprennent seules.\nCe qui ne marche pas : les énigmes numérotées, autour de 60 vues.\n\nEt toi, ta com, tu la fais à la main ?',
          chat: [['claude', 'Écrit avec linkedin-content : l’accroche tient en 2 lignes avant « voir plus », les chiffres viennent du bilan du 5 décembre, et le post finit sur une question.', 'Lu · qui-a-tue-le-roi › review.json'], ['me', 'Moins de flèches, plus de phrases ?'], ['claude', 'Je garde les 3 flèches des chiffres : c’est ce qui se lit en premier sur mobile. Le reste est déjà en phrases.', '']] },
        { id: 't2', kind: 'carousel', a: '27 vidéos en 7 jours : ', em: 'ce qui a marché', b: ', chiffres à l’appui.', whenShort: 'Jeu. 10 déc. 08:30', status: 'prog', skill: 'linkedin-content',
          text: 'J’ai publié 27 vidéos en une semaine pour mon jeu. Les chiffres, sans arrondi, et les 3 choses que je change. Le carrousel ↓',
          slides: [['Bilan · semaine 1', '27 vidéos en 7 jours : ce qui a marché', 'Chiffres à l’appui, sans arrondi.'], ['Le contexte', 'Un jeu, zéro budget', 'Comptes ouverts le 29 novembre. Une vidéo par jour, publiée toute seule sur TikTok, Instagram et YouTube.'], ['Les vues', '2 670 vues', '77 % sur TikTok, 13 % sur YouTube, 10 % sur Instagram. 24 publications sur 27 prévues.'], ['Ce qui marche', 'Les vidéos qui se comprennent seules', '« Un sudoku… mais avec un meurtre » : 561 vues. « Une seule règle à retenir » : 544.'], ['Ce qui ne marche pas', 'Les énigmes numérotées', 'Autour de 60 vues : le numéro dit à un inconnu qu’il a raté le début.'], ['Ce que je change', '3 décisions', 'Une accroche qui tient seule. Le numéro passe dans la légende. Les suspects au choix en fin de vidéo.'], ['À toi', 'Et ta com, tu la fais comment ?', 'Le lien de l’outil est en premier commentaire.']],
          chat: [['claude', 'Carrousel PDF de 7 pages, 1080 × 1350. Validé vendredi ; il part jeudi à 08:30.', 'Lu · qui-a-tue-le-roi › review.json']] }
      ] },
      ecrire: { handle: '@ecrivonsunehistoire', posts: [
        { id: 'e1', kind: 'carousel', a: 'Une histoire ', em: 'écrite en classe', b: ', imprimée comme un vrai livre.', whenShort: 'Lun. 7 déc. 12:00', status: 'val', skill: 'social-content',
          text: 'L’enseignant lance la classe dans l’écriture d’une histoire… et chaque élève repart avec un vrai livre, imprimé en qualité professionnelle. On vous explique tout en 5 images.',
          slides: [['Offre écoles', 'Une histoire écrite en classe, imprimée comme un vrai livre', ''], ['1 · En classe', 'L’enseignant lance la classe', 'L’enseignant lance les élèves dans l’élaboration d’une histoire.'], ['2 · Pédagogique', 'Un objectif concret', 'Les apprentissages du programme, avec un but : produire un livre.'], ['3 · Pluridisciplinaire', 'Écrire, dessiner, raconter', 'Arts plastiques, écriture, français : de nombreuses compétences sont approfondies.'], ['4 · Gratuit', 'Toujours gratuit pour l’école', 'Les livres sont financés par les précommandes des familles.']],
          chat: [['claude', 'Écrit avec social-content d’après la page « Offre écoles » du site. Aucune photo d’enfant : seulement des textes et des pages de livres.', 'Lu · site › offre écoles'], ['claude', 'Il part lundi à 12:00 dès que tu le valides. Tu peux encore le retoucher ici.', '']] },
        { id: 'e2', kind: 'carousel', a: 'Un projet ', em: 'toujours gratuit', b: ' pour l’école.', whenShort: 'Mer. 9 déc. 12:00', status: 'val', skill: 'social-content',
          text: 'Pas un euro pour la coopérative : les livres sont financés par les précommandes des familles. Le projet est validé dès cinq précommandes ; sinon, tout le monde est remboursé.',
          slides: [['Comment ça marche', 'Un projet toujours gratuit pour l’école', ''], ['Les familles', 'Elles précommandent en ligne', 'Sur un site dédié et sécurisé, en quelques clics.'], ['Le seuil', 'Validé dès 5 précommandes', 'Sinon, les familles sont intégralement remboursées.'], ['L’école', 'Et la coopérative ?', 'Elle ne paie rien : ce sont les précommandes qui financent les livres.']],
          chat: [['claude', 'Les chiffres viennent du site : validé dès cinq précommandes, remboursé sinon. Je n’ai mis aucun délai d’impression.', 'Lu · site › offre écoles']] },
        { id: 'e3', kind: 'carousel', a: 'Voyage scolaire, olympiades… ', em: 'tout peut devenir un livre', b: '.', whenShort: 'Ven. 11 déc. 12:00', status: 'val', skill: 'social-content',
          text: 'Premières années à l’école, voyage scolaire, olympiades, projet caritatif : l’équipe pédagogique envoie les photos et les légendes, on en fait un livre de qualité professionnelle.',
          slides: [['Livre photo', 'Voyage scolaire, olympiades… tout peut devenir un livre', ''], ['1 · Les photos', 'L’équipe envoie ses photos', 'L’équipe pédagogique transmet les photos et les légendes.'], ['2 · Les souvenirs', 'Des souvenirs impérissables', 'Enfants et parents se remémorent les moments clés de la vie scolaire.'], ['3 · Les occasions', 'Tout s’immortalise', 'Premières années à l’école, voyage scolaire, olympiades, projet caritatif, vie associative…'], ['4 · Le livre', 'Qualité professionnelle', 'Un vrai livre, imprimé comme en librairie.'], ['5 · Gratuit', 'Toujours gratuit', 'Financé par les précommandes des familles, validé dès cinq précommandes.']],
          chat: [['claude', 'Ce carrousel est en texte pour l’instant. Dépose des photos de livres photo terminés dans la médiathèque : je les mettrai à la place des images 2 à 5.', '']] }
      ] }
    };
    const D = DATA[p.id];
    if (!D) return { empty: true, full: false, pname: p.name, goPositioning: go('positioning') };
    if (s.forId !== p.id) { s = Object.assign({}, s, { forId: p.id, tab: 0, slide: 0, more: false }); this.state = s; }
    const post = D.posts[Math.min(s.tab, D.posts.length - 1)];
    const st = STYLE[p.id];
    const text = s.text[post.id] !== undefined ? s.text[post.id] : post.text;
    const validated = !!s.ok[post.id];
    const statusKey = validated ? 'prog' : post.status;
    const mine = (p.validation || 'me') !== 'other';
    const STATUS = { val: [mine ? 'À valider par toi' : 'Attend la personne choisie', '#F2B84B'], prog: ['Programmé · ' + post.whenShort, '#6EA8FF'] };
    const tabs = D.posts.map((x, i) => {
      const on = x.id === post.id;
      const k = s.ok[x.id] ? 'prog' : x.status;
      return { label: x.a + x.em + x.b, on, dot: k === 'val' ? '#F2B84B' : '#6EA8FF', bd: on ? '#3A3D47' : '#24262E', bg: on ? '#1C1E25' : 'transparent', fg: on ? '#F1F2F4' : '#AEB2BD', go: () => this.setState({ tab: i, slide: 0, more: false }) };
    });
    const chat = post.chat.concat(s.sent[post.id] ? [['me', s.sent[post.id]], ['claude', 'Je m’en occupe : nouvelle version dans un instant.', 'En cours…']] : []).map(([who, txt, tag]) => ({
      text: txt, tag: tag || '', hasTag: !!tag, align: who === 'me' ? 'flex-end' : 'flex-start', bg: who === 'me' ? '#23252E' : 'transparent', pad: who === 'me' ? '9px 12px' : '0'
    }));
    const lines = text.split('\n');
    const head = lines.slice(0, 3).join('\n');
    const canExpand = post.kind === 'text' && !s.more && lines.length > 3;
    const slides = post.slides || [];
    const si = Math.min(s.slide, Math.max(slides.length - 1, 0));
    const cur = slides[si] || ['', '', ''];
    const len = text.length;
    const checks = post.kind === 'text' ? [
      ['Accroche', head.length <= 210 ? 'tient avant « voir plus » (' + head.length + ' caractères)' : 'trop longue pour tenir avant « voir plus »', head.length <= 210],
      ['Longueur', len + ' caractères, sous les 1 300 conseillés', len <= 1300],
      ['Lien', /https?:/.test(text) ? 'un lien dans le post fait baisser la portée : mets-le en commentaire' : 'aucun dans le post : il part en premier commentaire', !/https?:/.test(text)],
      ['Hashtags', (text.match(/#/g) || []).length + ', 3 au plus', (text.match(/#/g) || []).length <= 3]
    ] : [
      ['Images', slides.length + (p.id === 'thomas' ? ' pages en PDF 1080 × 1350' : ' images en 1080 × 1350'), true],
      ['Légende', len + ' caractères' + (p.id === 'thomas' ? '' : ', 2 200 au plus'), len <= 2200],
      [p.id === 'ecrire' ? 'Enfants' : 'Chiffres', p.id === 'ecrire' ? 'aucun visage d’enfant, aucun prénom' : 'tous tirés du bilan du 5 décembre', true],
      ['Promesses', p.id === 'ecrire' ? 'rien qui ne soit écrit sur le site' : 'rien d’arrondi, rien d’inventé', true]
    ];
    const primaryLabel = mine ? (statusKey === 'val' ? 'Valider : part ' + post.whenShort.toLowerCase() : 'Retirer la validation') : (s.ok['resent' + post.id] ? 'Lien renvoyé' : 'Renvoyer le lien de validation');
    return {
      empty: false, full: true, pname: p.name, short: p.short, color: p.color, light: p.light, handle: D.handle, st,
      post: { a: post.a, em: post.em, b: post.b, format: post.kind === 'text' ? 'post texte LinkedIn' : (p.id === 'thomas' ? 'carrousel LinkedIn' : 'carrousel Instagram'), skill: post.skill, whenShort: post.whenShort },
      status: { label: STATUS[statusKey][0], fg: STATUS[statusKey][1] },
      primaryLabel,
      primary: () => {
        if (mine) this.setState({ ok: Object.assign({}, s.ok, { [post.id]: !validated }) });
        else this.setState({ ok: Object.assign({}, s.ok, { ['resent' + post.id]: true }) });
      },
      tabs, chat, draft: s.draft,
      setDraft: (e) => this.setState({ draft: e.target.value }),
      send: () => { if (s.draft.trim()) this.setState({ sent: Object.assign({}, s.sent, { [post.id]: s.draft.trim() }), draft: '' }); },
      isText: post.kind === 'text', isCarousel: post.kind === 'carousel',
      shownText: canExpand ? head : text, canExpand, toggleMore: () => this.setState({ more: true }),
      previewNote: post.kind === 'text' ? 'Aperçu tel qu’il s’affichera dans le fil LinkedIn.' : 'Aperçu de l’image ' + (si + 1) + ' sur ' + slides.length + ', aux couleurs de l’identité visuelle du projet.',
      slide: { kicker: cur[0], title: cur[1], body: cur[2], n: String(si + 1), total: String(slides.length), size: si === 0 ? st.big : st.small },
      dots: slides.map((x, i) => ({ c: i === si ? '#F1F2F4' : '#3A3D47', label: 'Image ' + (i + 1), go: () => this.setState({ slide: i }) })),
      prevSlide: () => this.setState({ slide: Math.max(0, si - 1) }), nextSlide: () => this.setState({ slide: Math.min(slides.length - 1, si + 1) }),
      slides: slides.map((x, i) => ({ n: String(i + 1).padStart(2, '0'), title: x[1], bd: i === si ? '#3A3D47' : '#24262E', bg: i === si ? '#1C1E25' : 'transparent', go: () => this.setState({ slide: i }) })),
      textLabel: post.kind === 'text' ? 'Texte du post' : 'Légende', text, rows: post.kind === 'text' ? '14' : '5',
      setText: (e) => this.setState({ text: Object.assign({}, s.text, { [post.id]: e.target.value }) }),
      checks: checks.map(([label, txt, ok]) => ({ label, text: txt, c: ok ? '#5CD69B' : '#F2B84B' })),
      hasWho: !mine, who: 'Lien envoyé, pas encore ouvert. La personne voit le post et sa légende, puis valide ou demande une retouche, sans installer l’app.',
      goPositioning: go('positioning')
    };
  }
}
return Component;
});
