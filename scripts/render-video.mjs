// Rend une liste de vidéos Remotion. Appelé par l'app Rust :
//   node scripts/render-video.mjs <jobs.json>
// jobs.json : { "publicDir": "...", "jobs": [{ "id", "props", "out", "poster", "montage"?, "cover"? }] }
// `cover` : le fichier de la couverture du Reel (props.cover) : une image de la vidéo, ou la couverture dessinée.
// `montage` : le fichier d'un montage propre au projet (config/games/<projet>/montages/<nom>.tsx),
// monté à la place de celui de l'app ; il importe les briques de l'app depuis '@studio/video'.
// Chaque résultat est écrit sur une ligne "RESULT {json}" pour que l'app le lise.
import { bundle } from '@remotion/bundler';
import { renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const jobsFile = process.argv[2];
if (!jobsFile) {
  console.error('usage: node scripts/render-video.mjs <jobs.json>');
  process.exit(2);
}

const { publicDir, jobs } = JSON.parse(await fs.readFile(jobsFile, 'utf8'));
const report = (result) => console.log(`RESULT ${JSON.stringify(result)}`);

/** Les briques de l'app pour les montages des projets, et le montage à monter. */
const aliases = (montage) => (config) => ({
  ...config,
  resolve: {
    ...config.resolve,
    alias: {
      ...(config.resolve?.alias ?? {}),
      '@studio/video': path.join(root, 'src/video/kit.ts'),
      ...(montage ? { '@studio/montage': montage } : {}),
    },
  },
});

/** Un bundle par montage : celui de l'app, puis celui de chaque projet qui a le sien. */
const groups = new Map();
for (const job of jobs) {
  const key = job.montage ?? '';
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(job);
}

let failed = false;
for (const [montage, group] of groups) {
  let serveUrl;
  try {
    serveUrl = await bundle({
      entryPoint: path.join(root, montage ? 'src/video/montage-entry.tsx' : 'src/video/index.ts'),
      // Lien vers data/assets plutôt qu'une copie : les clips vidéo y pèsent lourd.
      publicDir,
      symlinkPublicDir: process.platform !== 'win32',
      webpackOverride: aliases(montage || null),
    });
  } catch (err) {
    const what = montage ? `montage ${path.basename(montage)}` : 'bundle';
    for (const job of group) report({ id: job.id, ok: false, error: `${what} : ${err.message}` });
    failed = true;
    continue;
  }
  await renderAll(serveUrl, group);
}
if (failed) process.exit(1);

async function renderAll(serveUrl, jobs) {
  for (const job of jobs) {
    try {
      const composition = await selectComposition({ serveUrl, id: 'ShortVideo', inputProps: job.props });
      await fs.mkdir(path.dirname(job.out), { recursive: true });
      const tmp = `${job.out}.tmp.mp4`;
      let lastPct = -1;
      await renderMedia({
        composition,
        serveUrl,
        codec: 'h264',
        crf: 20,
        pixelFormat: 'yuv420p',
        imageFormat: 'jpeg',
        jpegQuality: 92,
        enforceAudioTrack: true,
        inputProps: job.props,
        outputLocation: tmp,
        onProgress: ({ progress }) => {
          const pct = Math.floor(progress * 10) * 10;
          if (pct !== lastPct) {
            lastPct = pct;
            console.log(`PROGRESS ${job.id} ${pct}`);
          }
        },
      });
      await fs.rename(tmp, job.out);
      await renderStill({
        composition,
        serveUrl,
        inputProps: job.props,
        frame: 10,
        output: job.poster,
        imageFormat: 'jpeg',
        jpegQuality: 85,
        scale: 0.5,
      });
      if (job.cover && job.props.cover) {
        // Une image de la vidéo, en grand ; ou la couverture dessinée, toujours celle de l'app.
        const drawn = job.props.cover.kind === 'dessin';
        const still = drawn ? await selectComposition({ serveUrl, id: 'Cover', inputProps: job.props }) : composition;
        await renderStill({
          composition: still,
          serveUrl,
          inputProps: job.props,
          frame: drawn ? 0 : Math.min(job.props.cover.frame ?? 0, composition.durationInFrames - 1),
          output: job.cover,
          imageFormat: 'jpeg',
          jpegQuality: 92,
        });
      }
      report({ id: job.id, ok: true });
    } catch (err) {
      report({ id: job.id, ok: false, error: err?.message ?? String(err) });
    }
  }
}
