import { mkdir, copyFile, readFile, writeFile, readdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist', { recursive: true });
await import('./prepare-vision-runtime.mjs');
// Keep the OCR worker, WebAssembly cores and English data inside the APK.
await mkdir('dist/ocr/core', { recursive: true });
await mkdir('dist/ocr/lang', { recursive: true });
await copyFile('node_modules/tesseract.js/dist/tesseract.min.js', 'dist/ocr/tesseract.min.js');
await copyFile('node_modules/tesseract.js/dist/worker.min.js', 'dist/ocr/worker.min.js');
for (const file of await readdir('node_modules/tesseract.js-core')) {
  if (/^tesseract-core.*\.(js|wasm)$/.test(file)) {
    await copyFile(`node_modules/tesseract.js-core/${file}`, `dist/ocr/core/${file}`);
  }
}
await copyFile('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'dist/ocr/lang/eng.traineddata.gz');
for (const file of ['styles.css', 'app.js', 'vision-worker.js', 'sw.js', 'manifest.webmanifest', 'icon.svg']) {
  await copyFile(file, `dist/${file}`);
}
const html = await readFile('index.html', 'utf8');
await writeFile('dist/index.html', html.replace(
  '<script type="module" src="./app.js"></script>',
  '<script src="./native.js"></script>\n  <script type="module" src="./app.js"></script>'
));
await build({
  entryPoints: ['native-entry.js'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  outfile: 'dist/native.js'
});
