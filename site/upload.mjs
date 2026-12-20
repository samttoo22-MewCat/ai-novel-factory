import { LIMITS, buildReferenceSet, loadWorks, planImport } from './library.mjs';
import { Studio } from './studio.mjs';

const get = (id) => document.getElementById(id);
const picker = get('folder-picker');
const pickButtons = [get('pick-collection'), get('pick-work')];
const exportButton = get('export-library');
const status = get('import-status');
const list = get('work-list');
const preview = get('preview');
const supported = 'webkitdirectory' in picker;
let works = [];
let mode = 'collection';
let busy = false;
let serial = 0;
let ready = false;
const studio = new Studio(async (stage,input) => {
  const r = await fetch('./api/studio', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stage,input})});
  const data = await r.json();
  if (!r.ok) throw Error(data.error || '模型請求失敗。');
  return data;
});

async function modelStatus() {
  try {
    ready = (await (await fetch('./api/model-status', {cache:'no-store'})).json()).ready === true;
  } catch { ready = false; }
  get('model-note').textContent = ready ? '模型端點已設定，分析結果依實際回應顯示。' : '本機統計可用；模型分析與創作需要依 README 設定端點並以 npm start 啟動。';
}

function renderStudio() {
  const rows = studio.sources.map(s => {
    const box = node('details');
    box.append(node('summary', `${s.work.name} · ${s.metrics.files} 檔 · ${s.metrics.nonemptyLines} 個非空行`));
    box.append(node('p', s.analysis ? `${s.analysis.techniques}\n限制：${s.analysis.limits}` : '文字已統計，尚未完成模型分析。'));
    return box;
  });
  get('source-analysis').replaceChildren(...rows);
  const guide = get('shared-guidance');
  guide.hidden = !studio.guide;
  guide.textContent = studio.guide ? `${studio.guide.guidance}\n零件索引：${studio.guide.parts}\n限制：${studio.guide.limits}\n配額依據：${studio.reference.works} 部、${studio.reference.sections} 個章節單位；章長中位 ${studio.reference.chars.median} 字，對話佔比中位 ${(100*studio.reference.dialogueRatio.median).toFixed(1)}%。` : '';
  const plan = studio.plan;
  get('novel-plan').replaceChildren();
  if (plan) {
    const ol = node('ol');
    for (const [i,beat] of plan.chapters.entries()) ol.append(node('li',`${beat}｜配額：${plan.quotas[i]}｜親密／信任／權力：${plan.relations[i].join('／')}`));
    get('novel-plan').append(node('h3',plan.title),node('p',plan.bible),ol);
  }
  get('new-chapters').replaceChildren(...studio.chapters.map(c => {
    const d = node('details','', 'preview');
    d.append(node('summary',`第 ${c.number} 章`),node('pre',c.body));
    if(c.deviations.length)d.append(node('p',`超出參考作品範圍（供審讀）：${c.deviations.join('、')}`));
    return d;
  }));
  get('retry-analysis').disabled = busy || !works.length || studio.analyzed;
  get('save-analysis').disabled = busy || !studio.sources.some(s=>s.cuts.length);
  get('make-plan').disabled = busy || !ready || !studio.guide || Boolean(plan);
  get('chapter-count').disabled = busy || Boolean(plan);
  get('next-chapter').disabled = busy || !plan || studio.chapters.length >= plan.chapters.length;
  get('save-novel').disabled = !studio.chapters.length;
}

async function runStudio(action) {
  if (busy) return;
  busy = true;
  controls(); renderStudio();
  try { await action(); }
  catch (e) { get('studio-status').textContent = `本步未完成：${e.message}。可重新操作本步。`; }
  finally { busy = false; controls(); renderStudio(); }
}

async function analyze() {
  await modelStatus();
  if (!ready) { get('studio-status').textContent = '已完成逐部文字統計。設定模型後按「繼續分析」。'; return; }
  await studio.analyze(message => {get('studio-status').textContent = message; renderStudio();});
  get('studio-status').textContent = studio.guide ? '五層分析完成。可下載研究紀錄。' : '已完成核對，尚無適合交付的規則。可下載研究紀錄。';
}

function changeSources() {
  studio.setWorks(works);
  get('studio-status').textContent = '';
  renderStudio();
}
get('retry-analysis').onclick = () => runStudio(analyze);
get('save-analysis').onclick = () => {
  const href=URL.createObjectURL(new Blob([JSON.stringify(studio.research(),null,2)],{type:'application/json'}));
  const a=node('a');
  a.href=href; a.download='novel-extraction.json'; a.click();
  setTimeout(()=>URL.revokeObjectURL(href),1000);
};
get('make-plan').onclick = () => runStudio(async () => {
  get('studio-status').textContent = '正在根據分析建立總綱…';
  await studio.outline(get('chapter-count').valueAsNumber);
  get('studio-status').textContent = '總綱完成，可以開始第一章。';
});
get('next-chapter').onclick = () => runStudio(async () => {
  get('studio-status').textContent = '正在撰寫本章並核對故事記憶…';
  await studio.next();
  get('studio-status').textContent = `已完成 ${studio.chapters.length} / ${studio.plan.chapters.length} 章。`;
});
get('save-novel').onclick = () => {
  const txt = [studio.plan.title,...studio.chapters.map(c => `第 ${c.number} 章\n\n${c.body}`)].join('\n\n');
  const href = URL.createObjectURL(new Blob([txt], {type:'text/plain;charset=utf-8'}));
  const a = node('a'); a.href=href; a.download='原創小說.txt'; document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(href),1000);
};

function note(text, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function node(tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  return el;
}

function controls() {
  for (const field of list.querySelectorAll('input')) field.disabled=busy || Boolean(studio.plan);
  for (const button of pickButtons) button.disabled = !supported || busy || works.length >= LIMITS.works;
  exportButton.disabled = busy || !works.length;
  list.setAttribute('aria-busy', String(busy));
}

function showPreview(work, file) {
  get('preview-title').textContent = file.path;
  const truncated = file.text.length > 6000;
  get('preview-note').textContent = `${work.name}${truncated ? ' · 只顯示開頭，匯出保留全文' : ''}`;
  get('preview-body').textContent = truncated ? `${file.text.slice(0, 6000)}…` : file.text;
  preview.dataset.work = work.id;
  preview.hidden = false;
  get('preview-title').focus();
}

function render() {
  controls();
  get('work-count').textContent = `${works.length} / ${LIMITS.works} 部`;
  get('empty-library').hidden = Boolean(works.length);
  list.replaceChildren();
  for (const work of works) {
    const row = node('article', '', 'work-row');
    const title = node('h3', work.name);
    const details = node('details');
    details.append(node('summary', `查看 ${work.files.length} 個檔案`));
    const label = node('label','作者代號（選填，同作者用相同代號）');
    const author = node('input');
    author.value=work.author || '';
    author.disabled=busy || Boolean(studio.plan);
    author.onchange=()=>{
      work.author=author.value.trim();
      changeSources();
      get('studio-status').textContent='作者分組已更新。按「繼續分析」重新跨書核對。';
    };
    label.append(author);
    details.append(label);
    const files = node('ul', '', 'chapter-list');
    for (const file of work.files) {
      const li = node('li');
      const button = node('button', file.path, 'text-button');
      button.type = 'button';
      button.addEventListener('click', () => showPreview(work, file));
      li.append(button);
      files.append(li);
    }
    details.append(files);
    const remove = node('button', '移除', 'text-button remove-work');
    remove.type = 'button';
    remove.setAttribute('aria-label', `移除 ${work.name}`);
    remove.addEventListener('click', () => {
      if (busy) return;
      works = works.filter(({ id }) => id !== work.id);
      changeSources();
      if (preview.dataset.work === work.id) {
        preview.hidden = true;
        get('preview-body').textContent = '';
        get('preview-title').textContent = '檔案預覽';
        get('preview-note').textContent = '';
        delete preview.dataset.work;
      }
      render();
      get('library-title').focus();
      note(`已移除「${work.name}」。`);
      if (works.length) void runStudio(analyze);
    });
    row.append(title, remove, details);
    list.append(row);
  }
}

pickButtons.forEach((button, index) => button.addEventListener('click', () => {
  mode = index === 0 ? 'collection' : 'work';
  picker.value = '';
  picker.click();
}));

picker.addEventListener('change', async () => {
  if (busy || !picker.files.length) return;
  const files = [...picker.files];
  picker.value = '';
  busy = true;
  controls();
  note('正在讀取檔案…');
  try {
    const plan = planImport(files, mode, works);
    if (!plan.works.length) {
      throw new Error(mode === 'collection'
        ? '沒有找到可匯入的子資料夾。如果檔案直接放在作品資料夾裡，請改用「逐部加入」。'
        : '這個資料夾沒有可讀取的 .txt 或 .md。');
    }
    const added = await loadWorks(plan);
    works.push(...added.map((work) => ({ ...work, id: String(++serial) })));
    changeSources();
    const ignored = Object.values(plan.skipped).reduce((sum, n) => sum + n, 0);
    note(`已加入 ${added.length} 部作品。${ignored ? `略過 ${ignored} 個隱藏檔、不支援的檔案或母資料夾根目錄檔案。` : ''}`);
    render();
    get('library-title').focus();
    try { await analyze(); } catch(e) { get('studio-status').textContent = `分析未完成：${e.message}。可按「繼續分析」。`; }
  } catch (error) {
    note(error.message, true);
  } finally {
    busy = false;
    controls();
    renderStudio();
  }
});

exportButton.addEventListener('click', () => {
  if (busy || !works.length) return;
  const blob = new Blob([buildReferenceSet(works)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = node('a');
  link.href = url;
  link.download = 'novel-reference-set.json';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  note('已開始下載參考集。JSON 含原始全文，請勿上傳到公開倉庫。');
});

render();
void modelStatus().then(renderStudio);
if (!supported) note('這個瀏覽器不支援資料夾選取，請改用桌面 Chrome 或 Edge。', true);
