import DOMPurify from 'dompurify';
import { marked } from 'marked';
import type { MediaItem, Project } from './api';
import { editorPage, ensureForm } from './editor';
import { esc, fileUrl } from './format';
import { icon } from './icons';
import { overviewPage } from './overview';
import { sectionView, type SectionId } from './sections';
import { app } from './state';

const KIND_LABEL: Record<string, string> = {
  capture: 'Capture', maquette: 'Maquette', illustration: 'Illustration', asset: 'Élément graphique', marketing: 'Visuel marketing',
};

const md = (text: string) => DOMPurify.sanitize(marked.parse(text, { async: false }) as string);

const mediaCard = (p: Project, m: MediaItem) => {
  const img = fileUrl(m.thumb);
  const base = KIND_LABEL[m.kind ?? ''] ?? 'Capture';
  const kind = m.endCard ? (m.zones.length ? `${base} · écran de fin` : 'Écran de fin') : base;
  return `
  <figure class="card media-item ${m.usable ? '' : 'off'}" title="${esc(m.description)}">
    <div class="media-thumb">${img ? `<img src="${img}" alt="" loading="lazy" />` : '<span class="muted">pas encore converti</span>'}</div>
    <figcaption>
      <div class="media-meta"><span class="kind">${esc(kind)}</span>${m.usedBy ? `<span class="muted">${m.usedBy} post${m.usedBy > 1 ? 's' : ''}</span>` : ''}</div>
      <p>${esc(m.description)}</p>
      ${m.endCard && !m.zones.length ? '' : `<label class="toggle"><input type="checkbox" data-usable="${esc(p.id)}|${esc(m.id)}" ${m.usable ? 'checked' : ''} ${m.zones.length ? '' : 'disabled'} /> Utilisable en vidéo</label>`}
    </figcaption>
  </figure>`;
};

const mediaPage = (p: Project, scanning: boolean) => {
  const usable = p.media.filter((m) => m.usable).length;
  return `<div class="page" style="--project:${esc(p.color)}">
    <header class="page-head">
      <div><p class="eyebrow">${esc(p.name)}</p><h1>Médiathèque</h1>
        <p class="lead">${usable} visuel${usable > 1 ? 's' : ''} utilisable${usable > 1 ? 's' : ''} sur ${p.media.length}. Claude regarde chaque visuel, le classe (vraie capture, maquette, illustration…) et propose des cadrages pour la vidéo verticale.</p></div>
      <div class="page-actions">
        ${p.pendingMedia ? `<span class="muted">${p.pendingMedia} nouveau${p.pendingMedia > 1 ? 'x' : ''}</span>` : ''}
        <button class="${p.pendingMedia ? 'primary' : ''}" data-scan="${esc(p.id)}" ${scanning || !p.pendingMedia ? 'disabled' : ''}>${icon('sparkles', 15)} ${scanning ? 'Claude regarde les visuels…' : 'Analyser les nouveaux visuels'}</button>
      </div>
    </header>
    <div class="media-grid">${p.media.map((m) => mediaCard(p, m)).join('')}</div>
  </div>`;
};

/** Fiche produit libre (product.md), sous le positionnement. */
export const productBlock = (p: Project, editing: boolean) => {
  const actions = `<div class="row"><button class="ghost small" data-product-edit="${esc(p.id)}">Modifier</button><button class="ghost small" data-ask="product|${esc(p.id)}">${p.product ? 'Améliorer avec l’assistant' : 'Rédiger avec l’assistant'}</button></div>`;
  if (editing) {
    return `<form class="product-edit" data-product-form="${esc(p.id)}">
      <textarea name="markdown" rows="16">${esc(p.product ?? '')}</textarea>
      <div class="row" style="margin-top:8px"><button class="primary small">Enregistrer la fiche</button><button type="button" class="ghost small" data-product-cancel>Annuler</button></div>
    </form>`;
  }
  return `<div class="card block">${p.product ? `<details><summary class="muted">Fiche produit (product.md)</summary><div class="md" style="margin-top:10px">${md(p.product)}</div></details>` : '<p class="muted">Pas encore de fiche libre.</p>'}${actions}</div>`;
};

export const askPrompt = (kind: string, project: Project | undefined) => {
  if (!project) return '';
  return project.product
    ? `Relis la fiche produit de ${project.name} (config/games/${project.id}/product.md) et les documents du jeu, puis propose-moi des améliorations concrètes avant de modifier le fichier.`
    : `Rédige la fiche produit de ${project.name} dans config/games/${project.id}/product.md à partir des documents du jeu : ce qu'on vend, pour qui, la promesse, ce qui le rend unique, ce qu'on ne dit pas, les liens.`;
};

const SECTION_PAGES = new Set(['positioning', 'content', 'calendar', 'launch', 'growth', 'review']);

/** Page du projet ouverte dans le menu (ou formulaire de nouveau projet). */
export function renderProjectPage() {
  const root = document.querySelector('#view-project') as HTMLElement;
  const r = app.route;
  if (r.view === 'new-project') {
    void ensureForm(null);
    root.innerHTML = editorPage('new', null);
    return;
  }
  if (r.view !== 'project') return;
  const p = app.projects.find((x) => x.id === r.id);
  if (!p) {
    root.innerHTML = '<div class="page"><p class="empty">Projet introuvable.</p></div>';
    return;
  }
  if (r.page === 'socials' || r.page === 'sites' || r.page === 'settings') {
    void ensureForm(p.id);
    root.innerHTML = editorPage(r.page, p.id);
  } else if (r.page === 'media') {
    root.innerHTML = mediaPage(p, app.scanning.has(p.id));
  } else if (SECTION_PAGES.has(r.page)) {
    root.innerHTML =
      app.strategy && app.strategyFor === p.id
        ? sectionView(r.page as SectionId, app.strategy, p, app.stats, productBlock(p, app.editingProduct === p.id))
        : '<div class="page"><p class="muted">Chargement…</p></div>';
  } else {
    root.innerHTML = overviewPage(p, app.strategyFor === p.id ? app.strategy : null);
  }
}
