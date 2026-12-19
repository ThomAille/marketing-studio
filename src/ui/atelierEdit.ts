import { atelierApi, type Post, type Scene } from './atelierApi';
import { A, fail, hooks, projectId } from './atelierState';
import { noteTag } from './atelierView';
import { sendChat } from './chat';
import { chat } from './chatState';
import { currentProject, toast } from './state';
import { autoVoice } from './atelierVoice';
import { templateName } from './templates';

/** Modifications d'une vidéo depuis l'interface, retours envoyés à Claude. La valider, et choisir quand elle part : when.ts. */

/** La dernière retouche en cours d'enregistrement : valider l'attend. */
export let saving: Promise<unknown> = Promise.resolve();

export async function save(mutate: (post: Post) => void, label: string, undoable = true) {
  const d = A.detail;
  if (!d?.post || !A.open) return;
  const post = structuredClone(d.post);
  mutate(post);
  const before = d.post;
  try {
    const call = atelierApi.save(projectId(), A.open, post, label);
    saving = call.catch(() => {});
    A.detail = await call;
    if (undoable) A.undo = [...A.undo.slice(-59), before];
  } catch (e) {
    fail(e);
  }
  hooks.render();
  autoVoice();
}

export function setSceneField(i: number, field: string, value: string) {
  void save((post) => {
    const s = post.scenes[i];
    if (!s) return;
    if (field === 'text') {
      if (value.trim()) s.text = value.trim();
      else delete s.text;
    } else if (field === 'seconds') {
      const n = Number(value.replace(',', '.'));
      const max = isClip(s.image) ? 10 : 5;
      if (Number.isFinite(n)) s.seconds = Math.round(Math.min(max, Math.max(1.2, n)) * 10) / 10;
    } else if (field === 'position') s.position = value === 'bottom' ? 'bottom' : 'top';
    else if (field === 'zone') {
      // Un cadrage de la médiathèque remplace celui fait à la main.
      s.zone = value;
      delete s.crop;
    } else if (field === 'moment' && value) {
      // Un autre passage : sa propre durée.
      s.moment = value;
      delete s.start;
      delete s.seconds;
    } else if (field === 'sound') {
      if (value === 'true') s.sound = true;
      else delete s.sound;
    } else if (field === 'say') {
      if (value.trim()) s.say = value.trim();
      else delete s.say;
    }
  }, field === 'say' ? `Voix de la scène ${i + 1} modifiée` : `Scène ${i + 1} modifiée`);
}

export function setPostField(field: string, value: string) {
  void save((post) => {
    if (field === 'hashtags') {
      post.hashtags = value.split(/[\s,]+/).filter(Boolean).map((t) => (t.startsWith('#') ? t : `#${t}`));
    } else if (field === 'question') {
      if (value.trim()) post.question = value.trim();
      else delete post.question;
    } else if (field === 'template') {
      if (value === 'classique') delete post.template;
      else post.template = value;
    } else if (field === 'voice') {
      // Le choix du modèle n'est pas écrit : la vidéo suit son modèle tant qu'on ne la change pas.
      const on = value === 'true';
      if (on === (A.detail?.voice?.byTemplate ?? false)) delete post.voice;
      else post.voice = on;
    } else if (field === 'hook' || field === 'caption' || field === 'youtubeTitle' || field === 'pillar') {
      post[field] = value.trim();
    }
  }, field === 'hook' ? 'Accroche modifiée' : field === 'template' ? `Modèle ${templateName(value)}` : field === 'voice' ? (value === 'true' ? 'Voix off mise' : 'Voix off retirée') : 'Textes modifiés');
}

const isClip = (image: string) => !!currentProject()?.media.find((m) => m.id === image)?.video;

/** Le passage d'un clip réglé au curseur : son début, et sa durée à l'écran (à la vitesse de la scène). */
export function setClipWindow(i: number, start: number, end: number) {
  return save((post) => {
    const s = post.scenes[i];
    if (!s) return;
    s.start = Math.round(start * 10) / 10;
    s.seconds = onScreen(end - start, s.speed);
    delete s.moment;
  }, `Passage de la scène ${i + 1}`);
}

const onScreen = (seconds: number, speed = 1) => Math.round(Math.min(10, Math.max(1.2, seconds / speed)) * 10) / 10;

/** La vitesse d'un clip : la scène garde le même passage, qui dure donc plus ou moins longtemps à l'écran. */
export function setSpeed(i: number, speed: number) {
  return save((post) => {
    const s = post.scenes[i];
    if (!s) return;
    // Sans durée choisie, c'est celle du passage nommé : le moteur la recalcule.
    if (s.seconds != null) s.seconds = onScreen(s.seconds * (s.speed ?? 1), speed);
    if (speed === 1) delete s.speed;
    else s.speed = speed;
  }, `Vitesse de la scène ${i + 1}`);
}

/** Comment une scène arrive après la précédente : celle du modèle n'est pas écrite, la vidéo la suit s'il change. */
export function setTransition(i: number, id: string, base: string) {
  return save((post) => {
    const s = post.scenes[i];
    if (!s || i === 0) return;
    if (id === base) delete s.transition;
    else s.transition = id;
  }, `Transition de la scène ${i + 1}`);
}

/** La première scène ouvre la vidéo : après un déplacement ou un retrait, elle n'a plus de transition. */
export const opening = (post: Post) => void delete post.scenes[0]?.transition;

/** Met un visuel (et un cadrage, ou le passage d'un clip) dans une scène, ou dans une nouvelle scène. */
export function pick(image: string, target: number | 'new', how: { zone?: string; moment?: string; start?: number; end?: number } = {}) {
  const { zone, moment } = how;
  const count = A.detail?.post?.scenes.length ?? 0;
  if (target === 'new' && count >= 6) return toast('6 scènes au plus', 'error');
  // On revient sur la scène qui a reçu le visuel.
  A.tab = 'style';
  A.selected = target === 'new' ? count : target;
  A.screen = A.selected === 0 ? 'hook' : 'scene';
  A.el = null;
  void save((post) => {
    if (target !== 'new' && !post.scenes[target]) return;
    const scene: Scene = target === 'new' ? { image } : { ...post.scenes[target], image };
    const clip = isClip(image);
    if (zone) scene.zone = zone;
    else delete scene.zone;
    // Le recadrage, le passage et la vitesse étaient ceux de l'ancien visuel.
    delete scene.crop;
    delete scene.start;
    delete scene.speed;
    if (clip && moment) scene.moment = moment;
    else delete scene.moment;
    if (!clip) delete scene.sound;
    // La durée d'un passage, ou celle d'une image : l'ancienne ne vaut plus.
    if (clip || (scene.seconds ?? 0) > 5) delete scene.seconds;
    if (clip && how.start != null && how.end != null) Object.assign(scene, { start: how.start, seconds: onScreen(how.end - how.start) });
    if (target === 'new') post.scenes.push(scene);
    else post.scenes[target] = scene;
  }, target === 'new' ? 'Scène ajoutée' : `Visuel de la scène ${target + 1} changé`);
}

export async function sendNotes() {
  const d = A.detail;
  if (!d || !A.open) return;
  if (chat.context !== d.context) return toast('Iris répond dans une autre conversation : envoie tes retours à la fin de sa réponse.', 'error');
  const open = d.notes.filter((n) => !n.sent);
  if (!open.length) return;
  const v = d.current ?? d.versions.at(-1)?.n;
  const text = `Mes retours sur la vidéo${v ? ` (version ${v})` : ''} :\n${open.map((n) => `- [${noteTag(d, n)}] ${n.text}`).join('\n')}`;
  try {
    d.notes = await atelierApi.notesSent(projectId(), A.open, open.map((n) => n.id));
  } catch (e) {
    return fail(e);
  }
  void sendChat(text);
  hooks.render();
}

export async function addNote(text: string) {
  const d = A.detail;
  if (!d || !A.open || !A.pin || !text.trim()) return;
  try {
    d.notes = await atelierApi.addNote(projectId(), A.open, { frame: A.pin.frame, x: A.pin.x, y: A.pin.y, text });
    A.pin = null;
  } catch (e) {
    fail(e);
  }
  hooks.render();
}
