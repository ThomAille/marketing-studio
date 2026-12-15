import type { CarouselDetail, SlideDesign, Sticker } from './carouselApi';
import { esc } from './format';
import { icon } from './icons';

/**
 * Les stories Instagram dans l'éditeur des carrousels : 1 à 7 écrans en 9:16. Un écran peut prévoir
 * un sticker (sondage, question…) qu'Instagram ne pose pas par son API : la story se publie alors
 * depuis le téléphone ; sans sticker, elle part toute seule à son heure.
 */

export const MAX_SCREENS = 7;
export const isStory = (d: { format: string }) => d.format === 'story';
/** « Écran » pour une story, « Diapositive » sinon. */
export const unitOf = (d: { format: string }) => (isStory(d) ? 'Écran' : 'Diapositive');

const HINT: Record<string, string> = {
  sondage: 'deux à quatre réponses : on vote d’un geste',
  quiz: 'une bonne réponse parmi deux à quatre',
  question: 'les abonnés écrivent leur réponse',
  curseur: 'on fait glisser un emoji pour dire combien',
  'compte-a-rebours': 'un rappel avant une date : une sortie, un live',
  lien: 'un bouton vers une adresse',
  mention: 'cite un autre compte',
};

const input = (field: string, label: string, value: string, placeholder: string) =>
  `<label>${label}<input data-cs-sticker="${field}" value="${esc(value)}" placeholder="${esc(placeholder)}" /></label>`;

function fieldsOf(k: Sticker) {
  switch (k.kind) {
    case 'sondage':
    case 'quiz':
      return `${input('text', 'Question', k.text ?? '', 'Qui est le coupable ?')}
        <label>Réponses (une par ligne, 2 à 4)<textarea data-cs-sticker="options" rows="3" placeholder="Le cuisinier&#10;Le bouffon">${esc((k.options ?? []).join('\n'))}</textarea></label>
        ${k.kind === 'quiz' ? `<label>Bonne réponse<select data-cs-sticker-answer><option value="">À choisir</option>${(k.options ?? []).map((o, i) => `<option value="${i}" ${k.answer === i ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>` : ''}`;
    case 'curseur':
      return `<div class="cs-row two">${input('text', 'Question', k.text ?? '', 'Tu as aimé ?')}${input('emoji', 'Emoji', k.emoji ?? '', '😍')}</div>`;
    case 'compte-a-rebours':
      return `<div class="cs-row two">${input('text', 'Titre', k.text ?? '', 'Sortie du jeu')}${input('date', 'Fin', k.date ?? '', '2026-12-24 18:00')}</div>`;
    case 'lien':
      return `${input('url', 'Adresse', k.url ?? '', 'https://…')}${input('text', 'Texte du bouton', k.text ?? '', 'Jouer maintenant')}`;
    case 'mention':
      return input('text', 'Compte', k.text ?? '', '@compte');
    default:
      return input('text', 'Question posée aux abonnés', k.text ?? '', 'Pose-moi tes questions');
  }
}

/** Le sticker de l'écran affiché (onglet Écran). */
export function stickerBox(d: CarouselDetail, s: SlideDesign) {
  const k = s.sticker;
  const kinds = d.stickerKinds
    .map(([id, label]) => `<button class="small ${k?.kind === id ? 'on' : ''}" data-cs-sticker-kind="${esc(id)}" title="${esc(HINT[id] ?? '')}">${esc(label)}</button>`)
    .join('');
  const video = s.video
    ? `<div class="cs-group"><span class="cs-label">Écran vidéo</span>
    <p class="muted small-text">Cet écran passe la vidéo du post telle qu’elle est montée (60 s au plus, le reste est coupé). Elle doit être montée avant la publication de la story.</p></div>`
    : '';
  return `${video}<div class="cs-group cs-sticker"><span class="cs-label">Sticker · à poser dans Instagram</span>
    <div class="cs-row"><button class="small ${k ? '' : 'on'}" data-cs-sticker-kind="">Aucun</button>${kinds}</div>
    ${k ? fieldsOf(k) : ''}
    <p class="muted small-text">${
      k
        ? 'Instagram ne pose pas de sticker par son API : cette story se publiera depuis ton téléphone, l’app te dira lequel poser et sur quel écran. Glisse-le sur l’aperçu pour lui garder sa place.'
        : 'Sans sticker, la story part toute seule à son heure. Un sondage ou une question fait participer : elle se publie alors depuis ton téléphone.'
    }</p>
  </div>`;
}

/** Le sticker en quelques mots : « Sondage « Qui ? » : Le bouffon / La reine ». */
export function describe(d: CarouselDetail, k: Sticker) {
  const label = d.stickerKinds.find(([id]) => id === k.kind)?.[1] ?? 'Sticker';
  const said = k.kind === 'lien' ? (k.url ?? '') : k.text ? `« ${k.text} »` : '';
  const options = k.options?.length ? ` : ${k.options.map((o, i) => (k.kind === 'quiz' && k.answer === i ? `${o} ✓` : o)).join(' / ')}` : '';
  return `${label}${said ? ` ${said}` : ''}${options}`;
}

export function storyEmptyChat(d: CarouselDetail) {
  const n = d.design.slides.length;
  const ideas = n
    ? ['Ajoute un sondage sur le dernier écran pour faire réagir', 'Raccourcis : une idée par écran, vingt mots au plus', 'Mets une image de la médiathèque en plein écran sur le premier']
    : ['Propose-moi une story pour aujourd’hui, d’après la stratégie de contenu', 'Une story coulisses en 3 écrans, avec une question à la fin', 'Une story qui renvoie vers notre dernier post, avec un sondage'];
  return `<div class="chat-empty">
    <p>${n ? 'Dis à Iris ce qu’il faut changer, ou commente directement un écran. Tu peux aussi tout retoucher à la souris.' : `Décris la story que tu veux : Iris écrit les écrans (${MAX_SCREENS} au plus) et prévoit un sticker là où il fait participer. Tu les vois tout de suite à côté.`}</p>
    <div class="suggestions">${ideas.map((x) => `<button class="suggestion" data-suggest="${esc(x)}">${esc(x)}</button>`).join('')}</div>
  </div>`;
}

export const storyEmptyStage = () => `<div class="cs-empty">
    <p>Décris la story à Iris dans la conversation : elle la monte ici, écran par écran, aux couleurs du projet.</p>
    <button class="small" data-cs-add>${icon('plus', 13)} Ou ajoute un écran toi-même</button>
  </div>`;
