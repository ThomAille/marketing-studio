import { invoke } from '@tauri-apps/api/core';
import { toast } from './state';

/** Les passages nommés d'un clip de la médiathèque (src-tauri/src/engine/media/clips.rs). */

const tenth = (s: number) => Math.round(s * 10) / 10;

export const momentApi = {
  /** Sans nom : un nouveau passage ; renvoie son nom. */
  set: (gameId: string, imageId: string, name: string | null, start: number, end: number) =>
    invoke<string>('media_set_moment', { gameId, imageId, name, start: tenth(start), end: tenth(end) }),
  remove: (gameId: string, imageId: string, name: string) => invoke<void>('media_remove_moment', { gameId, imageId, name }),
};

export const clipStoreFailed = (e: unknown) => toast(String(e), 'error');
