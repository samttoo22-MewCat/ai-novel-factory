import { LIMITS, buildReferenceSet, loadWorks, planImport } from './library.mjs';
import {dictionaries,lexical} from './materials.mjs';
import {spec} from './parts.mjs';
import {readEvidence} from './narrative.mjs';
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
    if(s.meta?.excluded)box.append(node('p',s.meta.excluded));
    else if(s.book) {
      box.append(node('p',s.book.synopsis?.text||'無可判事件'),node('p','結局 · '+(s.book.ending?.text||'未知')));
      if(s.parts){
        box.append(node('p','第三層 · '+s.parts.pairs.length+' 組配對，兩次描寫判讀有 '+s.parts.disagreements.length+' 項差異'));
        for(const [id,items] of Object.entries(s.parts.index)){
          const d=node('details');
          d.append(node('summary',id+' '+spec[id].name+' · '+items.length+' 項'));
          d.ontoggle=()=>{
            if(!d.open||d.childElementCount>1)return;
            for(const card of s.parts.cards[id])d.append(node('p',card.pattern+' · '+card.limit));
            for(const entry of items){
              const w=s.windows[entry.window-1],item=w.parts[id].items[entry.item-1];
              const row=node('details');
              row.append(node('summary',entry.key+' · '+(item.rule?.choice||'材料')),
                node('pre',JSON.stringify(item,null,2)));
              row.ontoggle=()=>{if(row.open&&row.childElementCount===2)row.append(node('pre',
                item.refs.map(ref=>w.units.find(u=>u.id===ref).text).join('\n')));};
              d.append(row);
            }
          };
          box.append(d);
        }
      }
      for(const pair of s.parts?.pairs||[]){
        const d=node('details');
        d.append(node('summary','F44–F45 · '+pair.a+' / '+pair.b+' · '+pair.points.length+' 個觀測位置'));
        d.ontoggle=()=>{
          if(!d.open||d.childElementCount>1)return;
          d.append(node('p',pair.reason+' · '+pair.refs.join('、')));
          for(const p of pair.points){
            const row=node('details');
            const values=[p.intimacy,p.trust,p.power];
            row.append(node('summary','片段 '+p.window+' · 親密／信任／權力 '+values.map(v=>v?.value??'—').join('／')));
            for(const v of values)if(v){
              const w=s.windows[p.window-1];
              row.append(node('p',v.reason),node('pre',v.refs.map(n=>w.units.find(u=>u.id===n).text).join('\n')));
            }
            d.append(row);
          }
        };
        box.append(d);
      }
      const evidence=node('details');
      evidence.append(node('summary','回查事件與原文'));
      evidence.ontoggle=()=>{
        if(!evidence.open||evidence.childElementCount>1)return;
        for(const e of s.book.events){
          const d=node('details');
          d.append(node('summary',e.id+' · '+e.status+' · '+e.summary));
          d.ontoggle=()=>{if(d.open&&d.childElementCount===1)d.append(node('pre',readEvidence(s,e.id).join('\n')));};
          evidence.append(d);
        }
      };
      box.append(evidence);
    }else box.append(node('p',s.windows?'第一層已完成':'尚未完成場景切分'));
    if(s.analysis)box.append(node('p',s.analysis.techniques+' · '+s.analysis.limits));
    return box;
  });
  get('source-analysis').replaceChildren(...rows);
  const guide = get('shared-guidance');
  guide.hidden = !studio.guide;
  guide.textContent = studio.guide ? `${studio.guide.guidance}\n零件索引：${studio.guide.parts}\n限制：${studio.guide.limits}\n參考統計：${studio.reference.works} 部、${studio.reference.sections} 個章節單位；章長中位 ${studio.reference.chars.median} 字，對話佔比中位 ${(100*studio.reference.dialogueRatio.median).toFixed(1)}%。` : '';
  const plan = studio.plan;
  get('novel-plan').replaceChildren();
  if (plan) {
    const ol = node('ol');
    for (const [i,beat] of plan.chapters.entries()) ol.append(node('li',`${beat}｜親密／信任／權力：${plan.relations[i].join('／')}`));
    get('novel-plan').append(node('h3',plan.title),node('p',plan.bible),ol);
  }
  get('new-chapters').replaceChildren(...studio.chapters.map(c => {
    const d = node('details','', 'preview');
    d.append(node('summary',`第 ${c.number} 章`),node('pre',c.body));
    if(c.deviations.length)d.append(node('p',`超出參考作品範圍（供審讀）：${c.deviations.join('、')}`));
    return d;
  }));
  get('retry-analysis').disabled = busy || !works.length || studio.analyzed;
  get('part-terms').disabled=busy;
  for(const id of ['layer1','layer2','layer3'])get(id).disabled=busy||!works.length||Boolean(plan);
  get('target-tags').disabled=busy||Boolean(plan);
  get('save-analysis').disabled=busy||!studio.corpus;
  get('writing-intent').disabled=busy||Boolean(plan);
  updatePlanButton();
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

let terms={};
function applyTerms(){
  for(const s of studio.active)if(s.parts)s.parts.lexical=lexical(s,terms);
}
get('part-terms').onchange=()=>runStudio(async()=>{
  const files=[...get('part-terms').files];
  const loaded=await Promise.all(files.map(async f=>dictionaries(await f.text())));
  terms=Object.assign({},...loaded);
  applyTerms();
  get('studio-status').textContent='詞表已更新 · '+Object.keys(terms).join('、');
});
async function analyze(through=5) {
  await studio.analyze(undefined,0);
  await modelStatus();
  if (!ready) { get('studio-status').textContent = '已完成逐部文字統計。設定模型後按「繼續分析」。'; return; }
  await studio.analyze(message => {get('studio-status').textContent = message; renderStudio();},through);
  if(through>=3&&Object.keys(terms).length)applyTerms();
  if(through<5){get("studio-status").textContent="已完成至第 "+through+" 層，可下載研究紀錄。";return;}
  get('studio-status').textContent = studio.guide ? '五層分析完成。可下載研究紀錄。' : '已完成核對，尚無適合交付的規則。可下載研究紀錄。';
}

const tags=s=>s.split(/[,，]/).map(t=>t.trim()).filter(Boolean);
get('target-tags').onchange=changeSources;
for(const n of [1,2,3])get('layer'+n).onclick=()=>runStudio(()=>analyze(n));
function changeSources() {
  studio.setWorks(works,tags(get('target-tags').value));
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
function updatePlanButton(){
  get('make-plan').disabled=busy||!ready||Boolean(studio.plan)||(!studio.guide&&!get('writing-intent').value.trim());
}
get('writing-intent').oninput=updatePlanButton;
get('make-plan').onclick = () => runStudio(async () => {
  get('studio-status').textContent = '正在建立總綱…';
  await studio.outline(get('chapter-count').valueAsNumber,get('writing-intent').value);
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
  for (const field of list.querySelectorAll('input,select')) field.disabled=busy || Boolean(studio.plan);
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
    for(const [key,name,options] of [
      ['bookId','書號'],['platform','平台'],['version','版本'],['tags','題材（逗號分隔）'],
      ['status','狀態',['連載','完結','停更']],['coverage','範圍',['全文','試閱','付費牆','缺章','簡介']],
      ['wall','付費牆位置'],['expected','預期章數'],['breaks','換行來源',['作者','排版','混合']],
      ['language','語言',['zh-Hant','zh-Hans','en','ru','ja','ko','bg']]
    ]){
      const field=node(options?'select':'input'),caption=node('label',name);
      if(options)for(const v of ['',...options])field.add(new Option(v||'未指定',v));
      if(key==='expected'){field.type='number';field.min='1';}
      field.value=work[key]||'';
      field.name=key;
      field.onchange=()=>{
        work[key]=key==='tags'?tags(field.value):key==='expected'?Number(field.value):field.value.trim();
        changeSources();
      };
      caption.append(field);
      details.append(caption);
    }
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
