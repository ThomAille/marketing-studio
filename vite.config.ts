import { defineConfig } from 'vite';

// Serveur de dev pour Tauri (port fixe attendu par src-tauri/tauri.conf.json).
export default defineConfig({
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: { ignored: ['**/src-tauri/**', '**/data/**', '**/config/**'] },
  },
  build: { target: 'safari15', outDir: 'dist', emptyOutDir: true },
});
