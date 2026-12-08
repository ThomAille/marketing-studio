import { invoke } from '@tauri-apps/api/core';
import type { Detail } from './atelierApi';

/** Types et commandes de la voix off (src-tauri/src/engine/voice, dite par VoxCPM2 sur ce Mac). */

/** La voix d'une langue d'un projet : une voix créée dans l'app. */
export type VoiceDef = { id: string; name: string };

/** Une voix de l'app : sa fiche, son fichier (l'essai gardé) et les projets qui l'ont choisie. */
export type SavedVoice = { id: string; name: string; description: string; lang: string; text: string; path: string; usedBy: string[] };

/** Les voix de l'app, et si le modèle de voix est installé. */
export type VoiceLibrary = { ready: boolean; model: string; licence: string; voices: SavedVoice[] };

/** Un essai de voix décrite : le fichier à écouter, la phrase dite. */
export type VoiceTake = { path: string; text: string; seed: number };

export type LangVoice = { lang: string; label: string; main: boolean; voice: VoiceDef | null };

export const voiceApi = {
  library: () => invoke<VoiceLibrary>('voice_library'),
  settings: (gameId: string) => invoke<LangVoice[]>('voice_settings', { gameId }),
  set: (gameId: string, lang: string, voice: VoiceDef | null) => invoke<LangVoice[]>('voice_set', { gameId, lang, voice }),
  sample: (gameId: string, lang: string, voice: VoiceDef) => invoke<string>('voice_sample', { gameId, lang, voice }),
  tryVoice: (lang: string, description: string) => invoke<VoiceTake>('voice_try', { lang, description }),
  keepVoice: (lang: string, name: string, description: string, take: VoiceTake) => invoke<VoiceDef>('voice_keep', { lang, name, description, take }),
  remove: (id: string) => invoke<VoiceLibrary>('voice_remove', { id }),
  atelier: (gameId: string, id: string) => invoke<Detail>('atelier_voice', { gameId, id }),
};
