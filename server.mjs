import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
]);

export function createSiteServer() {
  return createServer(async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    // Match only literal public paths; no filesystem path is derived from input.
    const asset = assets.get(req.url?.split('?', 1)[0]);
    if (!asset) {
      res.writeHead(404).end();
      return;
    }
    try {
      const body = await readFile(new URL(`./site/${asset[0]}`, import.meta.url));
      res.writeHead(200, {
        'Content-Type': `${asset[1]}; charset=utf-8`,
        'Content-Length': body.length,
        'X-Content-Type-Options': 'nosniff',
      }).end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(500).end();
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  createSiteServer().listen(4173, '127.0.0.1', () => {
    console.log('AI Novel Factory: http://127.0.0.1:4173');
  });
}
