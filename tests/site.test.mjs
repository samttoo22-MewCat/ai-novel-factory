import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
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

const client = readFileSync(new URL('../site/app.js', import.meta.url), 'utf8');

function loadChecklist(localStorage) {
  const panel = { hidden: true };
  const label = { textContent: '' };
  const bar = { value: 0 };
  const boxes = ['selection', 'quota', 'outline', 'production'].map((step) => ({
    dataset: { step },
    label: { hidden: true },
    closest() { return this.label; },
    addEventListener(_, fn) { this.change = fn; },
  }));
  const document = {
    querySelectorAll: () => boxes,
    getElementById: (id) => ({ 'progress-panel': panel, 'progress-label': label, 'progress-bar': bar })[id],
  };
  runInNewContext(client, { document, localStorage });
  return { boxes, panel, label, bar };
}

test('勾選會更新進度，重新載入後還原', () => {
  let stored = '{invalid JSON';
  const storage = { getItem: () => stored, setItem: (_, value) => { stored = value; } };
  const first = loadChecklist(storage);
  assert.equal(first.panel.hidden, false);
  assert.equal(first.bar.value, 0);
  assert.equal(first.boxes[0].label.hidden, false);
  first.boxes[0].checked = true;
  first.boxes[0].change();
  assert.match(first.label.textContent, /1 \/ 4/);
  const second = loadChecklist(storage);
  assert.equal(second.bar.value, 1);
  assert.equal(second.boxes[0].checked, true);
});

test('瀏覽器禁用儲存時仍能使用本頁，顯示不會保存', () => {
  const denied = () => { throw new Error('storage denied'); };
  const { boxes, bar, label } = loadChecklist({ getItem: denied, setItem: denied });
  boxes[1].checked = true;
  boxes[1].change();
  assert.equal(bar.value, 1);
  assert.match(label.textContent, /無法儲存/);
});
