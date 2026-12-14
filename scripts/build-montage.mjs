// Compile un montage propre à un projet pour l'aperçu de l'Atelier. Appelé par l'app Rust :
//   node scripts/build-montage.mjs <config/games/<projet>/montages/<nom>.tsx>
// Écrit sur la sortie standard un script qui définit `__montage` (son export par défaut est le
// composant de la vidéo). React, Remotion et les briques de l'app (@studio/video) n'y sont pas :
// le lecteur de l'app donne les siens (globalThis.__studioModules), pour qu'il n'y ait qu'un React.
// Le rendu (render-video.mjs) monte le même fichier : l'aperçu montre ce qui sera monté.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = process.argv[2];
if (!entry) {
  console.error('usage: node scripts/build-montage.mjs <montage.tsx>');
  process.exit(2);
}

// esbuild vient avec @remotion/bundler, dans le moteur vidéo installé.
const fromRoot = createRequire(path.join(root, 'package.json'));
const esbuild = createRequire(fromRoot.resolve('@remotion/bundler'))('esbuild');

const SHARED = /^(react|react\/jsx-runtime|remotion|@studio\/video)$/;
const shared = {
  name: 'studio-shared',
  setup(build) {
    build.onResolve({ filter: SHARED }, (a) => ({ path: a.path, namespace: 'studio' }));
    build.onLoad({ filter: /.*/, namespace: 'studio' }, (a) => ({
      contents: `module.exports = globalThis.__studioModules[${JSON.stringify(a.path)}];`,
      loader: 'js',
    }));
  },
};

try {
  const out = await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    globalName: '__montage',
    jsx: 'automatic',
    platform: 'browser',
    target: 'es2022',
    nodePaths: [path.join(root, 'node_modules')],
    plugins: [shared],
    logLevel: 'silent',
  });
  process.stdout.write(out.outputFiles[0].text);
} catch (err) {
  const where = (l) => (l ? `${path.relative(root, path.resolve(root, l.file))}:${l.line} : ` : '');
  const lines = err?.errors?.length ? err.errors.map((e) => `${where(e.location)}${e.text}`) : [String(err?.message ?? err)];
  console.error(lines.slice(0, 5).join('\n'));
  process.exit(1);
}
