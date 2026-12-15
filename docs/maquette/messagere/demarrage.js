/* Démarrage : premier rendu, puis Iris finit d’écrire les énigmes et l’île passe à « C’est prêt ». */
(() => {
  const theme = new URLSearchParams(location.search).get('theme');
  if (theme === 'light') { M.st.theme = 'light'; document.documentElement.dataset.theme = 'light'; }
  M.render();
  const step = () => {
    if (!M.st.auto || M.st.island !== 'thinking') return;
    if (M.st.progress < 3) {
      M.st.progress += 1;
      M.setIsland('thinking');
      setTimeout(step, 9000);
    } else {
      M.setIsland('ready');
    }
  };
  setTimeout(step, 9000);
})();
