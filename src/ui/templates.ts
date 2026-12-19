import { invoke } from '@tauri-apps/api/core';

/** Les modèles de vidéo (src-tauri/src/engine/templates.rs), chargés une fois au démarrage. */

/** `transition` : comment ses scènes arrivent l'une après l'autre, sauf celles qui en choisissent une autre. */
export type TemplateInfo = { id: string; name: string; summary: string; source: string; transition: string };

export let templates: TemplateInfo[] = [];

/** Comment une scène peut arriver après la précédente : id, nom, ce qu'elle fait. */
export type TransitionInfo = { id: string; name: string; does: string };
export let transitions: TransitionInfo[] = [];

export async function loadTemplates() {
  if (!templates.length) templates = await invoke<TemplateInfo[]>('video_templates').catch(() => []);
  if (!transitions.length)
    transitions = (await invoke<[string, string, string][]>('video_transitions').catch(() => [])).map(([id, name, does]) => ({ id, name, does }));
}

export const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? id;
