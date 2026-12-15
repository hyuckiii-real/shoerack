import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = new Map([
  ['index.html', 'text/html; charset=utf-8'],
  ['styles.css', 'text/css; charset=utf-8'],
  ['app.js', 'text/javascript; charset=utf-8'],
  ['sw.js', 'text/javascript; charset=utf-8'],
  ['manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['icon.svg', 'image/svg+xml']
]);
const port = Number(process.env.PORT || 8080);
createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const name = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!files.has(name)) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const data = await readFile(new URL(name, import.meta.url));
    res.writeHead(200, { 'Content-Type': files.get(name), 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch {
    res.writeHead(500).end('Unable to read file');
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`신발장 실행 중 http://127.0.0.1:${port}`);
});
