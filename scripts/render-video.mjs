// Rend une liste de vidéos Remotion. Appelé par l'app Rust :
//   node scripts/render-video.mjs <jobs.json>
// jobs.json : { "publicDir": "...", "jobs": [{ "id", "props", "out", "poster" }] }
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

let serveUrl;
try {
  // Lien vers data/assets plutôt qu'une copie : les clips vidéo y pèsent lourd.
  serveUrl = await bundle({ entryPoint: path.join(root, 'src/video/index.ts'), publicDir, symlinkPublicDir: process.platform !== 'win32' });
} catch (err) {
  for (const job of jobs) report({ id: job.id, ok: false, error: `bundle: ${err.message}` });
  process.exit(1);
}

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
    report({ id: job.id, ok: true });
  } catch (err) {
    report({ id: job.id, ok: false, error: err?.message ?? String(err) });
  }
}
