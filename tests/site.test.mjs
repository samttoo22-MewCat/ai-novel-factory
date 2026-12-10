import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import { createSiteServer } from '../server.mjs';

test('網站載入流程與靜態資源，不提供工作區檔案', async (t) => {
  const server = createSiteServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(base);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<html lang="zh-Hant">/);
  for (const id of ['selection', 'quota', 'outline', 'production', 'review']) {
    assert.ok(html.includes(`id="${id}"`));
  }
  assert.equal((await fetch(`${base}/app.js`)).status, 200);
  const head = await fetch(`${base}/styles.css`, { method: 'HEAD' });
  assert.match(head.headers.get('content-type'), /text\/css/);
  assert.equal(await head.text(), '');
  for (const path of ['/.git/config', '/README.md', '/tools/quota_analysis.py', '/%2e%2e%2fAGENTS.md']) {
    assert.equal((await fetch(`${base}${path}`)).status, 404);
  }
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});
