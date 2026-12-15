import DOMPurify from 'dompurify';
import { marked } from 'marked';
import type { Project } from './api';
import { colorSection, editorPage, ensureForm } from './editor';
import { languagesBlock, rhythmSection } from './languages';
import { libraryPage } from './libraryView';
import { esc } from './format';
import { overviewPage } from './overview';
import { knowledgePage } from './knowledge';
import { sectionView, type SectionId } from './sections';
import { app } from './state';
import { musicPage } from './music';
import { accountSection, networksSection } from './networksPage';
import { voicePage } from './voice';


const md = (text: string) => DOMPurify.sanitize(marked.parse(text, { async: false }) as string);

/** Fiche libre du projet (product.md), sous le positionnement : un produit, une activité ou une personne. */
export const productBlock = (p: Project, editing: boolean) => {
  const actions = `<div class="row"><button class="ghost small" data-product-edit="${esc(p.id)}">Modifier</button><button class="ghost small" data-ask="product|${esc(p.id)}">${p.product ? 'Améliorer avec Iris' : 'Rédiger avec Iris'}</button></div>`;
  if (editing) {
    return `<form class="product-edit" data-product-form="${esc(p.id)}">
      <textarea name="markdown" rows="16">${esc(p.product ?? '')}</textarea>
      <div class="row" style="margin-top:8px"><button class="primary small">Enregistrer la fiche</button><button type="button" class="ghost small" data-product-cancel>Annuler</button></div>
    </form>`;
  }
  return `<div class="card block">${p.product ? `<details><summary class="muted">Fiche du projet (product.md)</summary><div class="md" style="margin-top:10px">${md(p.product)}</div></details>` : '<p class="muted">Rien pour l’instant. Écris ici ce qu’Iris doit toujours garder en tête : ce qu’on ne dit jamais, un nom à respecter, une date à taire.</p>'}${actions}</div>`;
};

export const askPrompt = (kind: string, project: Project | undefined) => {
  if (!project) return '';
  if (kind === 'identity') {
    return `Propose la charte de ${project.name} (page Identité), pour tout ce qu’il publie : regarde son logo ou son icône et ses meilleurs visuels (config/games/${project.id}/media.json et game.json), relis product.md et la stratégie, puis propose :
- 5 couleurs qui s’accordent : couleur vive (brand.gold : mots en couleur, bandeau des diapositives, bordures, accroche des vidéos), mise en avant (brand.accent : fonds de couleur des diapositives et des stories), encre (brand.ink : texte sur fond clair), papier (brand.parchment : fonds clairs), fond sombre (brand.shade : fonds sombres et voile sur les photos) ;
- où va le logo (brand.logoOn : "fin" dernière diapositive, "coin" coin des diapositives et des images, "video" écran de fin) et la signature des diapositives (brand.handle, vide pour le compte de chaque réseau) ;
- le style des visuels (brand.style : refs = 3 à 6 ids d’images de la médiathèque qui ressemblent au projet, text = ce qui lui ressemble, avoid = ce qu’il faut éviter) ;
- le ton (tone en une ou deux phrases ; toneRules : address "tu" ou "vous", emojis 0, 1 ou 2, words = ses mots, avoid = les mots à ne jamais écrire) et les hashtags de chaque post (hashtags.core).
Montre-moi la proposition section par section et explique tes choix ; ne modifie game.json qu’après mon accord, et seulement ces champs.`;
  }
  // La fiche dit ce que le projet présente : un jeu, une app, une activité, une page… ou une personne.
  const person = project.kind === 'perso';
  const what = person
    ? 'qui tu es, ce que tu fais, pour qui tu écris, ce que tu veux qu’on retienne de toi, ce que tu ne dis jamais, tes liens'
    : 'ce qu’il présente, pour qui, la promesse, ce qui le rend unique, ce qu’on ne dit pas, les liens';
  return project.product
    ? `Relis la fiche de ${project.name} (config/games/${project.id}/product.md) et ce que tu sais du projet, puis propose-moi des améliorations concrètes avant de modifier le fichier.`
    : `Rédige la fiche de ${project.name} dans config/games/${project.id}/product.md : ${what}. Pars de ce que tu sais du projet (game.json, ses visuels, ses sites et ses comptes), pose-moi les questions qui manquent, et montre-moi la fiche avant de l’écrire.`;
};

const SECTION_PAGES = new Set(['knowledge', 'positioning', 'content', 'calendar', 'launch', 'growth', 'review']);

/** Page du projet ouverte dans le menu. */
export function renderProjectPage() {
  const root = document.querySelector('#view-project') as HTMLElement;
  const r = app.route;
  if (r.view !== 'project') return;
  const p = app.projects.find((x) => x.id === r.id);
  if (!p) {
    root.innerHTML = '<div class="page"><p class="empty">Projet introuvable.</p></div>';
    return;
  }
  if (r.page === 'settings' || r.page === 'networks') {
    void ensureForm(p.id);
    root.innerHTML = `<div class="page settings-page reglages" style="--project:${esc(p.color)}">
      <header class="page-head"><div><h1>Réglages du projet</h1>
        <p class="lead">Où ça part, avec quels comptes, qui publie, à quel rythme. L’app de chaque réseau se branche une fois pour tout le studio, dans <button type="button" class="link-btn" data-settings-section="networks">Réglages › Apps des réseaux</button>.</p></div></header>
      ${networksSection(p)}
      ${rhythmSection(p)}
      ${colorSection(p)}
      ${languagesBlock(p)}
      ${accountSection(p)}
      ${editorPage(p.id)}
    </div>`;
  } else if (r.page === 'media') {
    // La fiche ouverte garde sa position quand la page se redessine.
    const keep = root.querySelector('.lib-panel')?.scrollTop ?? 0;
    root.innerHTML = libraryPage(p);
    root.querySelector('.lib-panel')?.scrollTo(0, keep);
  } else if (r.page === 'voice') {
    root.innerHTML = voicePage(p);
  } else if (r.page === 'music') {
    root.innerHTML = musicPage(p);
  } else if (SECTION_PAGES.has(r.page)) {
    root.innerHTML =
      app.strategy && app.strategyFor === p.id
        ? r.page === 'knowledge'
          ? knowledgePage(p, app.strategy, productBlock(p, app.editingProduct === p.id))
          : sectionView(r.page as SectionId, app.strategy, p, app.stats, productBlock(p, app.editingProduct === p.id))
        : '<div class="page"><p class="muted">Chargement…</p></div>';
  } else {
    root.innerHTML = overviewPage(p, app.strategyFor === p.id ? app.strategy : null);
  }
}
