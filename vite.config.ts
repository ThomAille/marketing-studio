import { defineConfig } from 'vite';

// Serveur de dev pour Tauri (port fixe attendu par src-tauri/tauri.conf.json). Pas 1420 : c'est
// le port par défaut des modèles Tauri/trunk, souvent pris par un autre projet ; en IPv4 explicite,
// sinon Vite se met sur ::1 à côté du serveur qui tient 127.0.0.1 et la fenêtre affiche l'autre app.
export default defineConfig({
  clearScreen: false,
  // .env garde les secrets du studio, pas des réglages de l'interface. L'app le réécrit à chaque
  // renouvellement de jeton (TikTok) : Vite ne doit pas le lire, sinon il redémarre et recharge la fenêtre.
  envDir: false,
  server: {
    host: '127.0.0.1',
    port: 1450,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/data/**', '**/config/**'] },
  },
  build: { target: 'safari15', outDir: 'dist', emptyOutDir: true },
});
