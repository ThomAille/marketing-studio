import { api } from './api';
import { atelierApi, type Post } from './atelierApi';
import { A, fail, hooks, projectId } from './atelierState';
import { noteTag } from './atelierView';
import { sendChat } from './chat';
import { chat } from './chatState';
import { currentProject, toast } from './state';
import { autoVoice } from './atelierVoice';
import { templateName } from './templates';

/** Modifications d'une vidéo depuis l'interface, retours envoyés à Claude, ajout au calendrier. */

export async function save(mutate: (post: Post) => void, label: string) {
  const d = A.detail;
  if (!d?.post || !A.open) return;
  const post = structuredClone(d.post);
  mutate(post);
  try {
    A.detail = await atelierApi.save(projectId(), A.open, post, label);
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
    else if (field === 'zone') s.zone = value;
    else if (field === 'moment' && value) {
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

/** Met un visuel (et un cadrage, ou le passage d'un clip) dans une scène, ou dans une nouvelle scène. */
export function pick(image: string, zone?: string, to?: number | 'new', moment?: string) {
  const target = to ?? A.pickFor ?? 'new';
  const count = A.detail?.post?.scenes.length ?? 0;
  if (target === 'new' && count >= 6) return toast('6 scènes au plus', 'error');
  A.pickFor = null;
  // On revient sur la scène qui a reçu le visuel.
  A.tab = 'style';
  A.selected = target === 'new' ? count : target;
  A.screen = A.selected === 0 ? 'hook' : 'scene';
  A.el = null;
  void save((post) => {
    if (target !== 'new' && !post.scenes[target]) return;
    const scene = target === 'new' ? { image } : { ...post.scenes[target], image };
    const clip = isClip(image);
    if (zone) scene.zone = zone;
    else delete scene.zone;
    delete scene.start;
    if (clip && moment) scene.moment = moment;
    else delete scene.moment;
    if (!clip) delete scene.sound;
    // La durée d'un passage, ou celle d'une image : l'ancienne ne vaut plus.
    if (clip || (scene.seconds ?? 0) > 5) delete scene.seconds;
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

export async function toCalendar(kind: string) {
  const d = A.detail;
  if (!d || !A.open) return;
  try {
    const postId = await atelierApi.toCalendar(projectId(), A.open, kind !== 'end');
    toast(kind === 'approve' ? 'Validée : elle entre dans la file d’attente.' : kind === 'update' ? 'Calendrier mis à jour.' : kind === 'next' ? 'Ajoutée : elle part au prochain créneau libre.' : 'Ajoutée à la fin de la réserve.');
    void api.render(projectId(), postId).catch(() => {});
    await Promise.all([hooks.loadDetail(), hooks.refresh()]);
  } catch (e) {
    fail(e);
  }
}
