import {collect,extraAxes,spec} from './parts.mjs';
import {integrate} from './narrative.mjs';
import {sentences} from './corpus.mjs';
const text = value => typeof value === 'string' && value.trim().length > 0;
const list = a => Array.isArray(a) && a.length > 0;
const unique = a => new Set(a).size === a.length;
export const styleKeys = ['視角','速度','語氣','句型','段落','敘述距離','資訊控制'];
export const descriptionKeys = ['景物','感情','親密'];
const ruleFields = ['condition','choice','reason','effect','exception','pending'];
const scopes = ['類型','亞類','作者','人物','情境','待驗'];
const detailKeys = {
  景物:['感知者','環境與感官','景物與事件'],
  感情:['感受者','對象','成因','內外表現'],
  親密:['發起方','回應','動機依據','關係變化']
};

function requireField(ok, layer) {
  if (!ok) throw Error('抽取驗證失敗：' + layer);
}

// A transport boundary is not a paragraph boundary. Do not split a surrogate in context.
const tail = s => (s || '').slice(-500).replace(/^[\uDC00-\uDFFF]/,'');
const head = s => (s || '').slice(0,500).replace(/[\uD800-\uDBFF]$/,'');

// IDs are local to a transport batch. Offsets refer to the original UTF-16 file.
export function segmentInput(source, index) {
  const b = source.batches[index], units = [];
  let start=b.start, line=b.line;
  for(const part of b.text.match(/[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/g)||[]){
    for(const text of sentences(part,b.language)){
      units.push({id:units.length+1,file:b.file,section:b.section,line,start,end:start+text.length,text});
      start+=text.length;
    }
    line++;
  }
  return {units, first:index===0, before:tail(source.batches[index-1]?.text),
    after:head(source.batches[index+1]?.text)};
}

export function sceneWindows(source, cuts) {
  requireField(cuts.length === source.batches.length, 'segment');
  let scene = 0;
  const windows = [];
  cuts.forEach((cut,i) => {
    const input = segmentInput(source,i);
    let begin = 0;
    for (const row of check('segment',input,cut).scenes) {
      if (row.boundary !== '延續') scene++;
      else requireField(windows.at(-1)?.kind===row.kind,'segment');
      windows.push({scene,kind:row.kind, batch:i+1, boundary:row.boundary, reason:row.reason,
        units:input.units.slice(begin,row.end)});
      begin = row.end;
    }
  });
  for (const [i,w] of windows.entries()) {
    w.before = tail(windows[i-1]?.units.map(u=>u.text).join(''));
    w.after = head(windows[i+1]?.units.map(u=>u.text).join(''));
  }
  return windows;
}

export function check(stage, input, result) {
  const verify = ok => requireField(ok,stage);
  if (stage === 'segment') {
    verify(list(result?.scenes));
    let previous = 0;
    const scenes = result.scenes.map(row=>{
      verify(row);
      const {end,boundary,reason,kind}=row;
      verify(['場景','非場景','未定'].includes(kind));
      verify(Number.isInteger(end) && end>previous && text(reason));
      verify(['新場','未定'].includes(boundary) || (boundary==='延續' && !previous && !input.first));
      previous=end;
      return {end,boundary,reason,kind};
    });
    verify(previous === input.units.at(-1).id);
    return {scenes};
  }
  if (stage === 'style' || stage === 'describe') {
    const keys = stage==='style' ? styleKeys : descriptionKeys;
    const ids = new Set(input.units.filter(u=>text(u.text)).map(u=>u.id));
    return Object.fromEntries(keys.map(key=>{
      const item = result?.[key];
      verify(item && ['有據','未見','未判'].includes(item.status));
      const {status,refs,observation,interpretation,reason,details} = item;
      if (status!=='有據') {
        verify(text(reason) && refs===undefined && observation===undefined && details===undefined && interpretation===undefined);
        return [key,{status,reason}];
      }
      verify(list(refs) && unique(refs) && refs.every(id=>ids.has(id)));
      verify(text(observation) && text(interpretation));
      const record = {status,refs,observation,interpretation};
      if (stage==='describe') {
        verify(detailKeys[key].every(k=>text(details?.[k])));
        record.details=Object.fromEntries(detailKeys[key].map(k=>[k,details[k]]));
      }
      return [key,record];
    }));
  }
  if (stage==='compare') {
    verify(Array.isArray(result?.claims) && text(result.limits));
    const byId=new Map(input.records.map(r=>[r.id,r]));
    verify(byId.size===input.records.length);
    const claims=result.claims.map(row=>{
      verify(row);
      const {scope,support,counter,finding,sameContext,sameForm}=row;
      verify(scopes.includes(scope) && [finding,sameContext,sameForm].every(text));
      verify(list(support) && Array.isArray(counter) && unique([...support,...counter]));
      verify(support.every(id=>byId.get(id)?.status==='有據'));
      verify(counter.every(id=>byId.has(id) && byId.get(id).status!=='未判'));
      const works=new Set(support.map(id=>byId.get(id).work));
      const authors=new Set(support.map(id=>byId.get(id).author).filter(text));
      if (scope==='類型'||scope==='亞類') verify(works.size>=2 && authors.size>=2 &&
        byId.get(support[0]).tags?.some(t=>support.every(id=>byId.get(id).tags.includes(t))));
      if (scope==='作者') verify(works.size>=2 && authors.size===1 && support.every(id=>text(byId.get(id).author)));
      return {scope,support,counter,finding,sameContext,sameForm};
    });
    return {claims,limits:result.limits};
  }
  if (stage==='distill') {
    const ids=new Set(input.candidates.map(c=>c.id));
    verify(list(result?.rules) && result.rules.length===ids.size);
    const rules=result.rules.map(row=>{
      verify(ids.delete(row?.id));
      const rule={id:row.id};
      for (const key of ruleFields) {
        verify(text(row[key]) && !/[\p{N}%％「」『』“”"]|每[句段章]|必須|一律|至少[一二三四五六七八九十]|例如|原文如下/u.test(row[key]));
        rule[key]=row[key].trim();
      }
      return rule;
    });
    return {rules};
  }
  throw Error('未知抽取階段');
}

async function step(call, stage, input) {
  return check(stage,input,await call(stage,input));
}

export async function analyzeWork(source,call,progress,through=5) {
  const {cuts,batches} = source;
  while(cuts.length<batches.length) {
    progress('場景 '+(cuts.length+1)+'/'+batches.length);
    const input=segmentInput(source,cuts.length);
    input.previousKind=cuts.at(-1)?.scenes.at(-1).kind;
    const cut=await step(call,'segment',input);
    if(cut.scenes[0].boundary==='延續')requireField(input.previousKind===cut.scenes[0].kind,'segment');
    cuts.push(cut);
  }
  source.windows ??= sceneWindows(source,cuts);
  if(through===1)return;
  for (const [i,w] of source.windows.entries()) {
    if (w.description) continue;
    const {scene,units,before,after,boundary,reason}=w;
    const input={scene,units,before,after,boundary,reason,kind:w.kind};
    const position=(i+1)+'/'+source.windows.length;
    if (!w.style) {
      progress('文學寫法 '+position);
      w.style=await step(call,'style',input);
    }
  }
  await integrate(source,call,progress);
  if(through===2)return;
  for(const [i,w] of source.windows.entries()){
    if(w.description)continue;
    const {scene,units,before,after,boundary,reason,kind}=w;
    const input={scene,units,before,after,boundary,reason,kind};
    const position=(i+1)+'/'+source.windows.length;
    progress('三類描寫 '+position);
    w.description=await step(call,'describe',{...input,style:w.style});
  }
  await collect(source,call,progress);
  const observations=source.windows.flatMap(w=>Object.values({...w.style,...w.description}));
  const count=status=>observations.filter(o=>o.status===status).length;
  source.analysis={techniques:source.windows.at(-1).scene+' 個場景，'+source.windows.length+' 個分析片段，有據 '+count('有據')+' 項',
    limits:'未見 '+count('未見')+' 項，未判 '+count('未判')+' 項'};
}

// Interleave works so that a long work cannot occupy the entire first group.
export function comparisons(sources) {
  const groups=[];
  const authors=new Map();
  const books=sources.map(s=>{
    const name=s.work.author?.trim();
    if (name && !authors.has(name)) authors.set(name,'A'+(authors.size+1));
    return {source:s,id:s.meta?.id,tags:s.meta?.tags,windows:s.windows,author:authors.get(name) || null};
  });
  const length=Math.max(...books.map(b=>b.windows.length));
  for (const axis of [...styleKeys,...descriptionKeys,...extraAxes.map(([,v])=>v.name)]) {
    let records=[], size=0;
    for (let i=0;i<length;i++) for (const [j,book] of books.entries()) {
      const w=book.windows[i];
      if (!w) continue;
      const id=Object.keys(spec).find(k=>spec[k].name===axis);
      const part=w.parts?.[id];
      const item=part??w.style[axis]??w.description[axis];
      if(!item)continue;
      const safe=part?.items?{status:part.status,items:part.items.map(({material,rule})=>({material,rule:rule&&
        Object.fromEntries(Object.entries(rule).filter(([k])=>k!=='counter'))}))}:item;
      const section=w.units?.[0].section;
      const row={work:book.id??j+1,tags:book.tags,section,chapter:book.source.sections?.[section-1]?.chapter,
        events:w.record?.events.map((_,k)=>(i+1)+'.'+(k+1)),author:book.author,scene:w.scene,window:i+1,context:w.reason,...safe};
      const bytes=new TextEncoder().encode(JSON.stringify(row)).length;
      if (records.length && size+bytes>90000) {
        if(records.length)groups.push({axis,records});
        records=[];size=0;
      }
      records.push({id:records.length+1,...row});
      size+=bytes;
    }
    if(records.length)groups.push({axis,records});
  }
  return groups;
}

export async function summarize(groups,call,progress) {
  for (const [i,g] of groups.entries()) {
    const {axis,records}=g;
    if (!g.comparison) {
      progress('跨書比較 '+axis+' '+(i+1)+'/'+groups.length);
      g.comparison=records.some(r=>r.status==='有據') ?
        await step(call,'compare',{axis,records}) : {claims:[],limits:'本組無可歸納證據'};
    }
  }
  const parts=[], index=[], limits=[];
  for (const [i,g] of groups.entries()) {
    const {axis,comparison}=g;
    limits.push(axis+'：'+comparison.limits);
    const candidates=comparison.claims.flatMap(({scope,finding,sameContext,sameForm},k)=>
      ['類型','亞類','情境'].includes(scope)?[{id:k+1,scope,finding,sameContext,sameForm}]:[]);
    if (!candidates.length) { g.done=true; continue; }
    if (!g.delivery) {
      progress('規則交付 '+axis+' '+(i+1)+'/'+groups.length);
      g.delivery=await step(call,'distill',{axis,candidates});
    }
    g.done=true;
    for (const r of g.delivery.rules) {
      const scope=comparison.claims[r.id-1].scope;
      index.push('R'+(parts.length+1)+' '+axis+'・'+scope+'：'+r.condition+' → '+r.choice);
      parts.push('【'+axis+'・'+scope+'】適用情境：'+r.condition+'。可選寫法：'+r.choice+'。理由：'+r.reason+
        '。可能效果：'+r.effect+'。例外：'+r.exception+'。待驗：'+r.pending);
    }
  }
  if (!parts.length) return null;
  return {guidance:parts.join('\n'),parts:index.join('\n'),limits:limits.join('\n')};
}
