import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { createSiteServer } from '../server.mjs';
import { LIMITS, buildReferenceSet, loadWorks, planImport } from '../site/library.mjs';

test('網站載入流程與靜態資源，不提供工作區檔案', async (t) => {
  const server = createSiteServer().listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(base);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<html lang="zh-Hant">/);
  assert.match(html, /最多 30 部/);
  assert.match(html, /id="folder-picker"[^>]*webkitdirectory/);
  assert.match(html, /src="\.\/upload\.mjs"/);
  const legacy = await fetch(`${base}/workflow-v1.html`);
  assert.equal(legacy.status, 200);
  const legacyHtml = await legacy.text();
  for (const id of ['selection', 'quota', 'outline', 'production', 'review']) {
    assert.ok(legacyHtml.includes(`id="${id}"`));
  }
  assert.equal((await fetch(`${base}/app.js`)).status, 200);
  for (const module of ['upload.mjs', 'library.mjs','studio.mjs','extraction.mjs','corpus.mjs','narrative.mjs','parts.mjs','materials.mjs']) {
    const res = await fetch(`${base}/${module}`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /javascript/);
  }
  const head = await fetch(`${base}/styles.css`, { method: 'HEAD' });
  assert.match(head.headers.get('content-type'), /text\/css/);
  assert.equal(await head.text(), '');
  for (const path of ['/.git/config', '/README.md', '/tools/quota_analysis.py', '/%2e%2e%2fAGENTS.md']) {
    assert.equal((await fetch(`${base}${path}`)).status, 404);
  }
  assert.equal((await fetch(base, { method: 'POST' })).status, 405);
});

function reference(path, content = '參考內容') {
  const file = new File([content], path.split('/').at(-1));
  return Object.assign(file, { webkitRelativePath: path });
}

test('母資料夾只以第一層子資料夾分作品，保留巢狀檔名與全文', async () => {
  const plan = planImport([
    reference('藏書/作品2/全文.md'),
    reference('藏書/作品1/卷一/章10.txt', '第十章'),
    reference('藏書/作品1/卷一/章2.TXT', '<script>plain text</script>\n第二章'),
    reference('藏書/README.txt'),
    reference('藏書/作品1/封面.jpg'),
    reference('藏書/作品1/.備份/草稿.txt'),
  ], 'collection');
  assert.deepEqual(plan.works.map(({ name }) => name), ['作品1', '作品2']);
  assert.deepEqual(plan.skipped, { hidden: 1, unsupported: 1, outside: 1 });
  const works = await loadWorks(plan);
  assert.deepEqual(works[0].files.map(({ path }) => path), ['卷一/章2.TXT', '卷一/章10.txt']);
  const exported = JSON.parse(buildReferenceSet(works));
  assert.equal(exported.schema, 'ai-novel-factory/reference-set@1');
  assert.equal(exported.works[0].files[0].text, '<script>plain text</script>\n第二章');
});

test('單部可含多層章節；30 部可加入，第 31 部或過量批次整批拒絕', async () => {
  const batch = Array.from({ length: LIMITS.works }, (_, i) => reference(`藏書/書${i}/卷/章.txt`));
  const book = reference('新書/卷/章.txt');
  const existing = await loadWorks(planImport(batch, 'collection'));
  assert.equal(existing.length, 30);
  assert.throws(() => planImport([book], 'work', existing), /30 部。本批未加入/);
  assert.equal(existing.length, 30);
  assert.throws(() => planImport([...batch, reference('藏書/第31部/章.md')], 'collection'), /這次選了 31 部/);
  const one = await loadWorks(planImport([book], 'work', existing.slice(0, 29)));
  assert.equal(one[0].name, '新書');
  assert.equal(one[0].files[0].path, '卷/章.txt');
});

test('拒絕不可信路徑、重複路徑、過大檔案、空文字與非 UTF-8', async () => {
  assert.throws(() => planImport([reference('藏書/../逃逸.txt')], 'work'), /路徑/);
  assert.throws(() => planImport([reference('書/章.txt'), reference('書/章.txt')], 'work'), /重複/);
  const oversized = { webkitRelativePath: '書/章.txt', size: LIMITS.fileBytes + 1 };
  assert.throws(() => planImport([oversized], 'work'), /5 MiB/);
  const corrupt = reference('書/壞檔.txt', new Uint8Array([0xff]));
  await assert.rejects(loadWorks(planImport([reference('書/好檔.txt'), corrupt], 'work')), /UTF-8/);
  await assert.rejects(loadWorks(planImport([reference('書/空檔.txt', ' ')], 'work')), /沒有文字內容/);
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
