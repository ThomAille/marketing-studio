import { invoke } from '@tauri-apps/api/core';
import type { Detail } from './atelierApi';

/** Types et commandes de la voix off (src-tauri/src/engine/voice, VoiceStudio). */

export type VoiceDef = { profile?: string; preset?: string; engine?: string; name: string; speed?: number };

export type VoiceStatus = { installed: boolean; running: boolean; engine: string | null; device: string | null; version: string | null };

export type VoiceChoice = {
  voice: VoiceDef;
  kind: 'profile' | 'preset';
  language: string | null;
  description: string | null;
  demo: boolean;
  engine: string;
  model: string | null;
  installed: boolean | null;
  licence: string | null;
  commercial: boolean | null;
};

/** Le moteur qui crée les voix : description libre puis copie de l'essai gardé (VoxCPM2), ou mots d'OmniVoice. */
export type VoiceDesigner = { engine: string; label: string; freeform: boolean; model: string | null; licence: string | null; commercial: boolean | null };

export type VoiceCatalog = { status: VoiceStatus; voices: VoiceChoice[]; designer: VoiceDesigner | null };

/** Un essai de voix décrite : le fichier à écouter, la phrase dite. */
export type VoiceTake = { path: string; text: string; seed: number };

export type LangVoice = { lang: string; label: string; main: boolean; voice: VoiceDef | null };

export const voiceApi = {
  status: () => invoke<VoiceStatus>('voice_status'),
  catalog: (lang: string, start: boolean) => invoke<VoiceCatalog>('voice_catalog', { lang, start }),
  settings: (gameId: string) => invoke<LangVoice[]>('voice_settings', { gameId }),
  set: (gameId: string, lang: string, voice: VoiceDef | null) => invoke<LangVoice[]>('voice_set', { gameId, lang, voice }),
  sample: (gameId: string, lang: string, voice: VoiceDef) => invoke<string>('voice_sample', { gameId, lang, voice }),
  design: (lang: string, name: string, words: string[]) => invoke<VoiceDef>('voice_design', { lang, name, words }),
  tryVoice: (engine: string, lang: string, description: string) => invoke<VoiceTake>('voice_try', { engine, lang, description }),
  keepVoice: (engine: string, lang: string, name: string, description: string, take: VoiceTake) =>
    invoke<VoiceDef>('voice_keep', { engine, lang, name, description, take }),
  atelier: (gameId: string, id: string) => invoke<Detail>('atelier_voice', { gameId, id }),
};

/** Même voix (enregistrée ou d'un moteur). */
export const sameVoice = (a: VoiceDef | null | undefined, b: VoiceDef | null | undefined) =>
  !!a && !!b && (a.profile ?? '') === (b.profile ?? '') && (a.preset ?? '') === (b.preset ?? '') && (a.preset ? (a.engine ?? '') === (b.engine ?? '') : true);
