import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { generate, providerReady, validTask } from './creative.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ['/index.html', ['index.html', 'text/html']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/workflow-v1.html', ['workflow-v1.html', 'text/html']],
  ['/library.mjs', ['library.mjs', 'text/javascript']],
  ['/upload.mjs', ['upload.mjs', 'text/javascript']],
  ['/studio.mjs', ['studio.mjs', 'text/javascript']],
  ['/extraction.mjs', ['extraction.mjs', 'text/javascript']],
  ['/corpus.mjs', ['corpus.mjs', 'text/javascript']],
  ['/materials.mjs', ['materials.mjs', 'text/javascript']],
  ['/parts.mjs', ['parts.mjs', 'text/javascript']],
  ['/narrative.mjs', ['narrative.mjs', 'text/javascript']],
]);

export function createSiteServer({env = process.env, transport = fetch} = {}) {
  return createServer(async (req, res) => {
    const json = (code, value) => res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }).end(JSON.stringify(value));
    if (req.url === '/api/model-status' && req.method === 'GET') return json(200, { ready: providerReady(env) });
    if (req.url === '/api/studio' && req.method === 'POST') {
      const host = req.headers.host;
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host || '') ||
          (req.headers.origin && req.headers.origin !== `http://${host}`)) return json(403, { error: '僅限本機工作台。' });
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, { error: '需要 JSON 請求。' });
      if (!providerReady(env)) return json(503, { error: '請先依 README 設定模型端點並重啟本機工作台。' });
      const chunks = []; let bytes = 0;
      try {
        for await (const chunk of req) {
          bytes += chunk.length;
          if (bytes > 1024 * 1024) return json(413, { error: '本次輸入過大。' });
          chunks.push(chunk);
        }
        const {stage, input} = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!validTask(stage, input)) return json(400, { error: '工作階段或輸入格式錯誤。' });
        try { return json(200, await generate(stage, input, env, transport)); }
        catch (e) {
          const msg = /^(抽取驗證失敗：(parts|pairs|points|synthesis|segment|events|chapterCard|book|style|describe|compare|distill)|模型端點回應 HTTP \d{3}|模型未回傳可解析的 JSON|模型輸出缺少必要欄位或章數不符)$/.test(e.message) ? e.message : '連線失敗或模型逾時';
          return json(502, { error: msg });
        }
      } catch { return json(400, { error: '無法讀取請求。' }); }
    }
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
