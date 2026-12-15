import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir('dist', { recursive: true });
for (const file of ['styles.css', 'app.js', 'sw.js', 'manifest.webmanifest', 'icon.svg']) {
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
