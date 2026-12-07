import { invoke } from '@tauri-apps/api/core';

/** Les modèles de vidéo (src-tauri/src/engine/templates.rs), chargés une fois au démarrage. */

export type TemplateInfo = { id: string; name: string; summary: string; source: string };

export let templates: TemplateInfo[] = [];

export async function loadTemplates() {
  if (!templates.length) templates = await invoke<TemplateInfo[]>('video_templates').catch(() => []);
}

export const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? id;
