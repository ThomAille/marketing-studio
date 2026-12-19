import { invoke } from '@tauri-apps/api/core';

export type Status = 'planned' | 'scheduled' | 'published' | 'failed' | 'skipped';

export type Captions = {
  tiktok: string;
  instagram: string;
  youtubeTitle: string;
  youtubeDescription: string;
  facebookTitle: string;
  facebook: string;
  x: string;
};

export type PlatformResult = { success: boolean; url?: string; message?: string };

/**
 * Réseau publié en direct : waiting = brouillon TikTok à envoyer le jour J, ou Instagram et X à
 * publier à l'heure prévue ; sending = publication en cours.
 */
export type Direct = {
  state: 'waiting' | 'sending' | 'scheduled' | 'draft' | 'published' | 'failed';
  account: string;
  id?: string;
  url?: string;
  message?: string;
  /** Mode brouillon : tu publies toi-même depuis l'app du réseau. */
  manual?: boolean;
  /** Compte pas connecté (Instagram) : tu publies toi-même sur le site du réseau. */
  unlinked?: boolean;
};
/** Chiffres d'une vidéo sur un réseau (absents quand le réseau ne les donne pas). */
export type Counts = { views?: number; likes?: number; comments?: number; shares?: number };
export type Connection = { name: string; id?: string | null; handle?: string | null; at: string; expires?: string | null };
/** Connexion qui vient d'être faite ; `lost` : les autres comptes Instagram qu'elle a coupés. */
export type Connected = Connection & { lost?: string[] };
export type DirectStatus = {
  youtubeApp: boolean;
  tiktokApp: boolean;
  instagramApp: boolean;
  linkedinApp: boolean;
  /** réseau → identifiants déjà enregistrés (début de l'ID, présence du secret, adresse de retour et Configuration ID Instagram). */
  apps: Record<string, { id: string | null; secret: boolean; redirect?: string | null; config?: string | null }>;
  /** cloudflared installé (Instagram télécharge la vidéo par ce tunnel). */
  cloudflared: boolean;
  /** réseau → compte → connexion */
  connections: Record<string, Record<string, Connection>>;
};

export type Item = {
  key: string;
  gameId: string;
  /** Unité (jeu, langue) à donner aux actions : « jeu » ou « jeu@lang ». */
  unit: string;
  language: string;
  /** Langue du post quand ce n'est pas la langue principale du projet. */
  locale: string | null;
  gameName: string;
  gameColor: string;
  postId: string;
  pillar: string;
  hook: string;
  status: Status;
  slot: string | null;
  localDate: string | null;
  localTime: string | null;
  sendsAt: string | null;
  thumb: string | null;
  poster: string | null;
  video: string | null;
  captions: Captions;
  platforms: string[];
  results: Record<string, PlatformResult>;
  direct: Record<string, Direct>;
  /** Derniers chiffres relevés, réseau par réseau. */
  stats: Record<string, Counts>;
  /** Morceau à ajouter dans Instagram ou TikTok en publiant : choisi avec Claude, écrit à la main, ou son tendance TikTok du jour. */
  music: MusicPick | null;
  error: string | null;
  scenes: { image: string | null; text: string | null }[];
  generated: boolean;
};

/** `by` : « claude » (gardé dans la conversation), « toi » (écrit dans l'éditeur) ; absent : la tendance TikTok du jour. */
export type MusicPick = { title: string; artist: string; url?: string | null; why?: string | null; country?: string; by?: 'claude' | 'toi' | null };

export type Overview = {
  now: string;
  timezone: string;
  weekStart: string;
  days: { date: string; items: Item[] }[];
  skipped: Item[];
  /** Posts qui ont un brouillon à publier soi-même, jusqu'à deux jours après leur créneau. */
  toPublish: Item[];
};

export type RunSummary = {
  startedAt: string;
  finishedAt: string;
  lines: string[];
  errors: string[];
};

export type Health = {
  workspace: string;
  scheduleProgram: string | null;
  currentExe: string | null;
  dailyRunTime: string;
  scheduleAheadDays: number;
  musicCount: number;
  musicDir: string;
  node: string | null;
  claude: string | null;
  /** CLI Codex : elle dessine les images des diapositives. */
  codex: string | null;
  platforms: string[];
  runway: { gameId: string; gameName: string; profile: string; queued: number; until: string | null; emptySoon: number; toValidate: number }[];
  lastRun: RunSummary | null;
  configErrors: string[];
  direct: DirectStatus;
  /** App installée seule : ce qui empêche encore les vidéos (moteur vidéo en cours d'installation…). */
  videoEngine: string | null;
};

export type MediaItem = {
  id: string;
  file: string;
  thumb: string | null;
  kind: string | null;
  usable: boolean;
  description: string;
  zones: string[];
  /** Les cadrages en détail (fractions de l'image). */
  zoneDefs: { name: string; x: number; y: number; zoom: number; fit: string | null }[];
  width: number | null;
  height: number | null;
  usedBy: number;
  endCard: boolean;
  /** Clip vidéo : sa copie lisible (absente tant qu'elle n'est pas prête), sa durée, son son, ses passages. */
  video: { src: string | null; duration: number; audio: boolean; moments: Moment[] } | null;
  folder: string | null; tags: string[]; edited: boolean; usedIn: string[]; // rangement à la main (library.ts), accroches des posts
  /** Pourquoi sa copie pour l'aperçu et le montage a échoué (fichier illisible, piste que ffmpeg ne lit pas…). */
  syncError: string | null;
};

/** Un passage d'un clip, en secondes. */
export type Moment = { name: string; start: number; end: number; description: string };

export type Project = {
  id: string;
  name: string;
  status: string | null;
  color: string;
  language: string;
  active: boolean;
  profile: string | null;
  ownAccount: boolean;
  rhythm: string;
  product: string | null;
  productPath: string;
  postsTotal: number;
  queued: number;
  until: string | null;
  media: MediaItem[];
  folders: { id: string; name: string; note?: string; cover?: string }[];
  pendingMedia: number;
  sites: Site[];
  platforms: string[];
  socials: { platform: string; profile: string; url: string | null }[];
  sections: string[];
  next: { slot: string; hook: string; status: string } | null;
  published30d: number;
  languages: Language[];
  kind: ProjectKind;
  formats: string[];
  validation: 'auto' | 'me' | 'hand';
  objective: string | null;
  related: string[];
  /** Mode en vigueur sur YouTube et Instagram : celui du projet, sinon celui des Réglages. */
  publishModes: Record<string, string>;
  source: string | null;
  documents: string[];
  /** Le logo (Identité › Logo), fichier absolu ; sinon on montre les initiales. */
  logo?: string | null;
};

export type ProjectKind = 'jeu' | 'logiciel' | 'perso' | 'activite' | 'page';

export type PostRef = { id: string; hook: string; reason?: string };
export type Coverage = { ready: number; missing: PostRef[]; stale: PostRef[]; invalid: PostRef[]; waiting: PostRef[] };
export type Language = {
  lang: string;
  main: boolean;
  name: string;
  active: boolean;
  account: string | null;
  sharedAccount: boolean;
  platforms: string[];
  rhythm: string;
  queued: number;
  until: string | null;
  published30d: number;
  coverage: Coverage | null;
};

export type Site = { id: string; label: string; url: string; kind: string; user?: string | null };
export type Slot = { days: number[]; time: string };

export type LanguageOption = { code: string; captures: number; total: number; storeName: string | null };

/** Page « Langues » : ce qui change d'une langue à l'autre. */
export type LanguageForm = {
  lang: string;
  main: boolean;
  name: string;
  active: boolean;
  ownAccount: boolean;
  profile: string | null;
  platforms: string[];
  socials: { platform: string; profile: string }[];
  /** null : comme la langue principale (ou la stratégie de contenu). */
  slots: Slot[] | null;
  sites: Site[];
  ctaInstagram: string;
  ctaLinks: string;
  endTitle: string;
  endLines: string[];
  hashtags: string[];
  /** Combien des premiers hashtags sont fixes ; le reste est la réserve. */
  fixedTags: number;
  rules: string[];
  strategySlots: Slot[];
  inheritedSlots: Slot[];
  captures: number;
  missing: string[];
  studioProfile: string | null;
  sitePasswordsSet: string[];
};

export type ProjectForm = {
  id: string;
  isNew: boolean;
  name: string;
  status: string | null;
  color: string;
  language: string;
  active: boolean;
  source: string;
  ownAccount: boolean;
  profile: string | null;
  platforms: string[];
  days: number[];
  time: string;
  sites: Site[];
  mediaFolders: string[];
  chatContext: string[];
  pitch: string;
  audience: string;
  tone: string;
  features: string[];
  rules: string[];
  hashtags: string[];
  ctaInstagram: string;
  ctaLinks: string;
  endTitle: string;
  endLines: string[];
  subreddits: string[];
  socials: { platform: string; profile: string }[];
  discordWebhookSet: boolean;
  sitePasswordsSet: string[];
  kind: ProjectKind;
  formats: string[];
  validation: 'auto' | 'me' | 'hand';
  objective: string;
  related: string[];
};

export type StudioForm = {
  studio: string;
  timezone: string;
  dailyRunTime: string;
  scheduleAheadDays: number;
  platforms: string[];
  generationSkills: string[];
  studioProfile: string | null;
  studioPillars: string[];
  /** youtube, instagram → "auto" ou "draft". */
  publishModes: Record<string, string>;
  draftSessionTime: string;
};

/** Un autre réseau du même post : son brouillon, son réseau, son état. */
export type Twin = { id: string; channel: string; status: string };

export type Draft = {
  gameId: string;
  gameName: string;
  gameColor: string;
  id: string;
  channel: 'reddit' | 'discord' | 'article' | string;
  title: string;
  target: string | null;
  status: 'draft' | 'done' | string;
  url: string | null;
  body: string;
  modified: string | null;
  redditUrl: string | null;
  /** Réponse à un commentaire : le commentaire d'origine. */
  comment: { network: string; post: string; author: string; said: string; kind: string | null; lang: string | null; note: string | null } | null;
  /** Post pour un réseau (LinkedIn…) : format, heure (fixée ou calculée), diapositives d'un carrousel. */
  post: boolean;
  format: 'text' | 'carousel' | string;
  slot: string | null;
  localDate: string | null;
  localTime: string | null;
  planned: boolean;
  /** À la place d'une heure : « stock », ou « maintenant » dès qu'il est validé (when.ts). */
  when: string | null;
  /** Le prochain créneau libre qu'il prendrait (null : le projet n'en a pas pour lui). */
  free: string | null;
  /** Programmé par l'utilisateur dans l'app du réseau, à l'heure de `slot`. */
  outside: boolean;
  caption: string;
  /** `image` : comme le brouillon la désigne ; `imagePrompt` : ce qu'elle montre (consigne de Codex) ; `imageSrc` : le fichier, s'il existe. */
  slides: { kicker: string; title: string; body: string; image: string | null; imagePrompt: string; imageSrc: string | null }[];
  /** Story : les stickers à poser dans Instagram, un par ligne (« Écran 2 : sondage … ») ; s'il y en a, elle se publie à la main. */
  stickers: string[];
  /** Post texte : son image, facultative (un visuel de la médiathèque ou `@medias/…`), et le fichier s'il existe. */
  image: string | null;
  imageSrc: string | null;
  /** Validé, il part tout seul à son heure (réseau relié, projet actif). */
  auto: boolean;
  /** Envoi commencé, pas encore terminé. */
  sending: boolean;
  /** L'envoi automatique s'est arrêté : à toi de voir. */
  error: string | null;
  /** Dernier essai manqué, un autre suivra. */
  note: string | null;
  /** Morceau à ajouter sur le réseau en publiant (carrousel, image ; story : celui du premier écran). */
  music: MusicPick | null;
  /** Story : les morceaux des écrans suivants (« 2 », « 3 »… → morceau). */
  musicScreens?: Record<string, MusicPick>;
  /** Le même post sur d'autres réseaux (un brouillon chacun) ; où ses images sont allées sur le téléphone. */
  twins: Twin[];
  phone: string | null;
  phoneError: string | null;
};

/** Le bilan des commentaires écrit par Iris (« Analyser les commentaires »). */
export type CommentReport = {
  at: string;
  comments: number;
  summary: string;
  asks: string[];
  likes: string[];
  criticisms: string[];
  ideas: string[];
};

export type CommentStats = {
  total: number;
  byKind: [string, number][];
  /** Réponses parties (validées). */
  replied: number;
  toValidate: number;
  /** Commentaires qu'Iris n'a pas encore lus. */
  toAnalyze: number;
  report: CommentReport | null;
  riddles: { post: string; found: number; missed: number; pending: number }[];
  questions: string[];
};

/** Ce qu'a fait « Analyser les commentaires ». */
/** Relevé des chiffres X (xstats.rs). */
export type XStatsOutcome = { read: number; young: number; fresh: number; missed: string[]; note: string | null };
export type AnalyzeOutcome = { read: number; analyzed: number; proposed: number; ignored: number; report: boolean; notes: string[] };

export type CommentSettings = {
  reconnect: { network: string; account: string; name: string }[];
};

export type Persona = { name: string; description: string; pains: string[]; goals: string[]; objections: string[]; channels: string[] };
/** Une cible du projet ; `message` et `proof` : ce qu'on lui dit, à elle. */
export type Audience = { id: string; name: string; who: string; situation: string; traits: string; message: string; proof: string; persona: Persona };
/** Une offre du projet (un service aux écoles, une précommande) : sa cible, ce qu'on en dit, son prix, ce qu'on demande de faire. */
export type Offer = {
  id: string; name: string; what: string; audiences: string[];
  message: string; proof: string; tone: string; price: string; action: string; doNotSay: string[]; link: string | null;
};
/** Un produit du projet (un livre, une gamme) : ce qu'on en dit, à lui. `offer` : son offre ; `folder` : son dossier de la médiathèque. */
export type Product = {
  id: string; name: string; offer?: string; folder: string | null; what: string; audiences: string[];
  message: string; proof: string; tone: string; doNotSay: string[]; link: string | null;
};
export type Positioning = {
  skill?: string; updatedAt?: string;
  alternatives: string[];
  uniqueAttributes: { attribute: string; value: string }[];
  /** De une à quatre cibles, la principale d'abord. */
  audiences: Audience[];
  /** Absent : le projet n'a qu'une offre. */
  offers?: Offer[];
  /** Absent : le projet n'a qu'un produit. */
  products?: Product[];
  category: string;
  statement: string;
  valueProps: { benefit: string; proof: string }[];
  doNotSay: string[];
  /** Ce qui change dans une autre langue du projet. */
  locales?: Record<string, Partial<Omit<Positioning, 'locales' | 'audiences' | 'offers' | 'products'>> & { audiences?: (Partial<Audience> & { id: string })[]; offers?: (Partial<Offer> & { id: string })[]; products?: (Partial<Product> & { id: string })[] }>;
};
export type Pillar = { id: string; name: string; share: number; description: string; promotional: boolean; audiences?: string[]; formats?: string[] };
export type ContentStrategy = {
  skill?: string; updatedAt?: string;
  goal: string;
  capacityPerWeek: number | null;
  pillars: Pillar[];
  mix: { value: number; promo: number };
  themeDays: { day: number; theme: string; pillar: string }[];
  frequency: { platform: string; perWeek: number; best: string }[];
  /** Combien de contenus de chaque format, par semaine, sur chaque réseau. */
  formatMix?: { platform: string; video: number; carrousel: number; image: number; texte: number; story?: number; why: string }[];
  videoSlots: { days: number[]; time: string }[];
  keyDates: { date: string; label: string }[];
};
export type Ideas = {
  skill?: string; updatedAt?: string;
  ideas: { id: string; pillar: string; audience?: string; offer?: string; product?: string; title: string; format: string; platform: string; status: string }[];
  repurpose: string[];
};
export type Launch = {
  skill?: string; updatedAt?: string;
  type: string; date: string | null; summary: string;
  phases: { name: string; tasks: { id: string; label: string; done: boolean }[] }[];
  metrics: { name: string; target: string; current: string | null }[];
  channels: string[];
};
export type Growth = {
  skill?: string; updatedAt?: string;
  northStar: { metric: string; why: string; current: string | null; target: string | null };
  funnel: { stage: string; metric: string; current: string | null; benchmark: string }[];
  experiments: { id: string; name: string; hypothesis: string; impact: number; confidence: number; ease: number; status: string; result: string }[];
  roadmap: { month: number; theme: string; actions: string[] }[];
};
export type Review = {
  skill?: string; updatedAt?: string; period: string;
  top: { post: string; why: string }[]; flop: { post: string; why: string }[];
  learnings: string[]; decisions: string[];
};
export type Strategy = {
  positioning: Positioning | null; content: ContentStrategy | null; ideas: Ideas | null;
  launch: Launch | null; growth: Growth | null; review: Review | null; errors: string[];
};
export type ReviewStats = {
  weeks: { start: string; planned: number; scheduled: number; published: number; failed: number }[];
  pillars: { id: string; name: string; target: number | null; actual: number; count: number; promotional: boolean }[];
  promoShare: number | null; promoTarget: number | null; capacity: number | null;
  comments: CommentStats;
  /** Chiffres de chaque vidéo, les plus vues d'abord. */
  videos: ({ key: string; hook: string; date: string; network: string; url: string | null } & Counts)[];
  videoNotes: string[];
};

export type Skill = { name: string; description: string; featured: boolean };


export const api = {
  /** Sept jours à partir de `weekStart` ; `days` jusqu'à 42 pour le mois du Planning. */
  overview: (weekStart: string | null, days?: number) => invoke<Overview>('overview', { weekStart, days: days ?? null }),
  health: () => invoke<Health>('health'),
  skip: (gameId: string, postId: string) => invoke<void>('skip_post', { gameId, postId }),
  unskip: (gameId: string, postId: string) => invoke<void>('unskip_post', { gameId, postId }),
  render: (gameId: string, postId: string) => invoke<void>('render_post', { gameId, postId }),
  /** Publie maintenant sur X un post dont l'envoi X a échoué ; renvoie le message à montrer. */
  resendX: (key: string) => invoke<string>('resend_x', { key }),
  markXPublished: (key: string, url: string | null) => invoke<void>('mark_x_published', { key, url }),
  /** Copie la vidéo rendue dans ~/Downloads ; renvoie son chemin. */
  downloadVideo: (gameId: string, postId: string, slot: string | null) => invoke<string>('download_video', { gameId, postId, slot }),
  /** « C'est publié » d'une vidéo publiée à la main sur ce réseau. */
  markPublished: (gameId: string, postId: string, network: string, url: string | null) =>
    invoke<void>('mark_published', { gameId, postId, network, url }),
  runNow: () => invoke<void>('run_daily_now'),
  installSchedule: () => invoke<void>('install_schedule'),
  uninstallSchedule: () => invoke<void>('uninstall_schedule'),
  projects: () => invoke<Project[]>('projects'),
  translate: (gameId: string, lang: string) => invoke<void>('translate_locale', { gameId, lang }),
  languageForm: (gameId: string, lang: string) => invoke<LanguageForm>('language_form', { gameId, lang }),
  languageSave: (gameId: string, form: LanguageForm) => invoke<void>('language_save', { gameId, form }),
  languageAdd: (gameId: string, lang: string) => invoke<void>('language_add', { gameId, lang }),
  languageOptions: (gameId: string) => invoke<LanguageOption[]>('language_options', { gameId }),
  languagePrepare: (gameId: string, lang: string) => invoke<void>('language_prepare', { gameId, lang }),
  languageRemove: (gameId: string, lang: string) => invoke<void>('language_remove', { gameId, lang }),
  languageActive: (gameId: string, lang: string, on: boolean) => invoke<void>('language_active', { gameId, lang, on }),
  projectPublishMode: (gameId: string, network: string, mode: string) => invoke<void>('project_publish_mode', { gameId, network, mode }),
  setMediaUsable: (gameId: string, imageId: string, usable: boolean) =>
    invoke<void>('set_media_usable', { gameId, imageId, usable }),
  projectForm: (id: string | null) => invoke<ProjectForm>('project_form', { id }),
  projectSave: (form: ProjectForm) => invoke<string>('project_save', { form }),
  projectDelete: (id: string) => invoke<void>('project_delete', { id }),
  productSave: (id: string, markdown: string) => invoke<void>('product_save', { id, markdown }),
  projectSecret: (id: string, site: string | null, value: string) => invoke<void>('project_secret', { id, site, value }),
  studioForm: () => invoke<StudioForm>('studio_form'),
  studioSave: (form: StudioForm) => invoke<void>('studio_save', { form }),
  drafts: () => invoke<Draft[]>('drafts'),
  draftMark: (gameId: string, id: string, done: boolean) => invoke<void>('draft_mark', { gameId, id, done }),
  draftDelete: (gameId: string, id: string) => invoke<void>('draft_delete', { gameId, id }),
  draftStatus: (gameId: string, id: string, status: 'draft' | 'ready' | 'done', slot: string | null, url: string | null) =>
    invoke<void>('draft_status', { gameId, id, status, slot, url }),
  draftSave: (gameId: string, id: string, title: string, body: string, slot: string | null) => invoke<void>('draft_save', { gameId, id, title, body, slot }),
  draftCarouselPdf: (gameId: string, id: string) => invoke<string>('draft_carousel_pdf', { gameId, id }),
  /** Change le format d'un post (text, image, carousel, story) : son texte, sa photo et sa conversation le suivent. */
  postFormat: (gameId: string, id: string, format: string) => invoke<void>('post_format', { gameId, id, format }),
  /** « Faire une story » à partir d'un contenu (`video:<unité>/<post>` ou l'identifiant d'un post) ; renvoie la story. */
  storyFrom: (gameId: string, source: string) => invoke<{ id: string; context: string }>('story_from', { gameId, source }),
  postAddNetwork: (gameId: string, id: string, network: string) => invoke<string>('post_add_network', { gameId, id, network }),
  postToPhone: (gameId: string, id: string) => invoke<string>('post_to_phone', { gameId, id }),
  /** L'image d'un post texte ; null la retire. */
  postImage: (gameId: string, id: string, image: string | null) => invoke<void>('post_image', { gameId, id, image }),
  /** Codex dessine l'image d'une diapositive (index 0 = la première) ; renvoie `@generated/…`. */
  draftSlideImage: (gameId: string, id: string, index: number, wish: string, references: string[]) =>
    invoke<string>('draft_slide_image', { gameId, id, index, wish, references }),
  draftCommentSend: (gameId: string, id: string, text: string) => invoke<void>('draft_comment_send', { gameId, id, text }),
  commentSettings: () => invoke<CommentSettings>('comment_settings'),
  analyzeComments: (gameId: string) => invoke<AnalyzeOutcome>('analyze_comments', { gameId }),
  readXStats: (gameId: string) => invoke<XStatsOutcome>('read_x_stats', { gameId }),
  draftDiscord: (gameId: string, id: string) => invoke<void>('draft_discord', { gameId, id }),
  draftPublish: (gameId: string, id: string, site: string, publish: boolean) =>
    invoke<string>('draft_publish', { gameId, id, site, publish }),
  skills: () => invoke<Skill[]>('skills'),
  strategy: (gameId: string) => invoke<Strategy>('strategy', { gameId }),
  strategyTask: (gameId: string, phase: number, task: string, done: boolean) => invoke<void>('strategy_task', { gameId, phase, task, done }),
  strategyValue: (gameId: string, field: string, value: string) => invoke<void>('strategy_value', { gameId, field, value }),
  strategyStatus: (gameId: string, section: string, id: string, status: string) => invoke<void>('strategy_status', { gameId, section, id, status }),
  reviewStats: (gameId: string) => invoke<ReviewStats>('review_stats', { gameId }),
  saveDirectApp: (network: string, id: string, secret: string, redirect?: string, config?: string) =>
    invoke<void>('save_direct_app', { network, id, secret, redirect: redirect || null, configId: config || null }),
  connectDirect: (network: string, account: string) => invoke<Connected>('connect_direct', { network, account }),
  disconnectDirect: (network: string, account: string) => invoke<void>('disconnect_direct', { network, account }),
  connectX: (account: string, handle: string) => invoke<Connection>('connect_x', { account, handle }),
  checkX: (account: string) => invoke<string>('check_x', { account }),
};

export const NETWORKS: { id: string; label: string; manual?: boolean }[] = [
  { id: 'tiktok', label: 'TikTok' },
  { id: 'instagram', label: 'Instagram' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'x', label: 'X' },
  { id: 'discord', label: 'Discord', manual: true },
  { id: 'reddit', label: 'Reddit', manual: true },
];

export const SITE_KINDS: { id: string; label: string }[] = [
  { id: 'store-ios', label: 'App Store' },
  { id: 'store-android', label: 'Google Play' },
  { id: 'steam', label: 'Steam' },
  { id: 'jeu', label: 'Jeu en ligne' },
  { id: 'site', label: 'Site web' },
  { id: 'blog', label: 'Blog WordPress' },
  { id: 'discord', label: 'Discord' },
  { id: 'presse', label: 'Kit presse' },
  { id: 'autre', label: 'Autre' },
];
