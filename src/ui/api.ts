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
};
export type Connection = { name: string; id?: string | null; handle?: string | null; at: string; refreshed?: string | null };
export type DirectStatus = {
  youtubeApp: boolean;
  tiktokApp: boolean;
  instagramApp: boolean;
  /** réseau → identifiants déjà enregistrés (début de l'ID, présence du secret, adresse de retour Instagram). */
  apps: Record<string, { id: string | null; secret: boolean; redirect?: string | null }>;
  /** cloudflared installé (Instagram télécharge la vidéo par ce tunnel). */
  cloudflared: boolean;
  /** réseau → compte → connexion */
  connections: Record<string, Record<string, Connection>>;
};

export type Item = {
  key: string;
  gameId: string;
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
  error: string | null;
  scenes: { image: string | null; text: string | null }[];
  generated: boolean;
};

export type Overview = {
  now: string;
  timezone: string;
  weekStart: string;
  days: { date: string; items: Item[] }[];
  skipped: Item[];
};

export type RunSummary = {
  startedAt: string;
  finishedAt: string;
  lines: string[];
  errors: string[];
};

export type Health = {
  workspace: string;
  apiKey: boolean;
  scheduleProgram: string | null;
  currentExe: string | null;
  dailyRunTime: string;
  scheduleAheadDays: number;
  musicCount: number;
  musicDir: string;
  node: string | null;
  claude: string | null;
  platforms: string[];
  runway: { gameId: string; gameName: string; profile: string; queued: number; until: string | null; emptySoon: number }[];
  lastRun: RunSummary | null;
  configErrors: string[];
  direct: DirectStatus;
};

export type MediaItem = {
  id: string;
  file: string;
  thumb: string | null;
  kind: string | null;
  usable: boolean;
  description: string;
  zones: string[];
  usedBy: number;
  endCard: boolean;
};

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
  pendingMedia: number;
  sites: Site[];
  platforms: string[];
  socials: { platform: string; profile: string; url: string | null }[];
  sections: string[];
  next: { slot: string; hook: string; status: string } | null;
  published30d: number;
};

export type Site = { id: string; label: string; url: string; kind: string; user?: string | null };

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
  endIcon: string | null;
  endBackdrop: string | null;
  subreddits: string[];
  socials: { platform: string; profile: string }[];
  discordWebhookSet: boolean;
  sitePasswordsSet: string[];
  images: string[];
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
};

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
};

export type Positioning = {
  skill?: string; updatedAt?: string;
  alternatives: string[];
  uniqueAttributes: { attribute: string; value: string }[];
  target: { who: string; situation: string; traits: string };
  category: string;
  statement: string;
  valueProps: { benefit: string; proof: string }[];
  persona: { name: string; description: string; pains: string[]; goals: string[]; objections: string[]; channels: string[] };
  doNotSay: string[];
};
export type Pillar = { id: string; name: string; share: number; description: string; promotional: boolean };
export type ContentStrategy = {
  skill?: string; updatedAt?: string;
  goal: string;
  capacityPerWeek: number | null;
  pillars: Pillar[];
  mix: { value: number; promo: number };
  themeDays: { day: number; theme: string; pillar: string }[];
  frequency: { platform: string; perWeek: number; best: string }[];
  videoSlots: { days: number[]; time: string }[];
  keyDates: { date: string; label: string }[];
};
export type Ideas = {
  skill?: string; updatedAt?: string;
  ideas: { id: string; pillar: string; title: string; format: string; platform: string; status: string }[];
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
  platforms: { platform: string; values: [string, string][] }[];
  analyticsError: string | null;
};

export type Skill = { name: string; description: string; featured: boolean };

export type Account = { platform: string; connected: boolean; reauthRequired: boolean; handle: string | null };
export type Profile = { username: string; displayName: string | null; accounts: Account[] };
export type ProfileAccounts = { gameName: string; profile: string; accounts: Account[]; error: string | null };

export const api = {
  overview: (weekStart: string | null) => invoke<Overview>('overview', { weekStart }),
  health: () => invoke<Health>('health'),
  accounts: () => invoke<ProfileAccounts[]>('accounts'),
  skip: (gameId: string, postId: string) => invoke<void>('skip_post', { gameId, postId }),
  unskip: (gameId: string, postId: string) => invoke<void>('unskip_post', { gameId, postId }),
  render: (gameId: string, postId: string) => invoke<void>('render_post', { gameId, postId }),
  runNow: () => invoke<void>('run_daily_now'),
  saveApiKey: (key: string) => invoke<void>('save_api_key', { key }),
  installSchedule: () => invoke<void>('install_schedule'),
  uninstallSchedule: () => invoke<void>('uninstall_schedule'),
  projects: () => invoke<Project[]>('projects'),
  scanMedia: (gameId: string) => invoke<void>('scan_media', { gameId }),
  setMediaUsable: (gameId: string, imageId: string, usable: boolean) =>
    invoke<void>('set_media_usable', { gameId, imageId, usable }),
  projectForm: (id: string | null) => invoke<ProjectForm>('project_form', { id }),
  projectSave: (form: ProjectForm) => invoke<string>('project_save', { form }),
  projectDelete: (id: string) => invoke<void>('project_delete', { id }),
  productSave: (id: string, markdown: string) => invoke<void>('product_save', { id, markdown }),
  projectSecret: (id: string, site: string | null, value: string) => invoke<void>('project_secret', { id, site, value }),
  studioForm: () => invoke<StudioForm>('studio_form'),
  studioSave: (form: StudioForm) => invoke<void>('studio_save', { form }),
  uploadProfiles: () => invoke<Profile[]>('upload_profiles'),
  createProfile: (username: string, displayName: string) => invoke<void>('create_profile', { username, displayName }),
  connectProfile: (username: string, platforms: string[]) => invoke<string>('connect_profile', { username, platforms }),
  drafts: () => invoke<Draft[]>('drafts'),
  draftMark: (gameId: string, id: string, done: boolean) => invoke<void>('draft_mark', { gameId, id, done }),
  draftDelete: (gameId: string, id: string) => invoke<void>('draft_delete', { gameId, id }),
  draftDiscord: (gameId: string, id: string) => invoke<void>('draft_discord', { gameId, id }),
  draftPublish: (gameId: string, id: string, site: string, publish: boolean) =>
    invoke<string>('draft_publish', { gameId, id, site, publish }),
  skills: () => invoke<Skill[]>('skills'),
  strategy: (gameId: string) => invoke<Strategy>('strategy', { gameId }),
  strategyTask: (gameId: string, phase: number, task: string, done: boolean) => invoke<void>('strategy_task', { gameId, phase, task, done }),
  strategyValue: (gameId: string, field: string, value: string) => invoke<void>('strategy_value', { gameId, field, value }),
  strategyStatus: (gameId: string, section: string, id: string, status: string) => invoke<void>('strategy_status', { gameId, section, id, status }),
  reviewStats: (gameId: string) => invoke<ReviewStats>('review_stats', { gameId }),
  saveDirectApp: (network: string, id: string, secret: string, redirect?: string) =>
    invoke<void>('save_direct_app', { network, id, secret, redirect: redirect || null }),
  connectDirect: (network: string, account: string) => invoke<Connection>('connect_direct', { network, account }),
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
