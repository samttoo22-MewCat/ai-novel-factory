// The caller provides a separate reviewer. Never feed audit results back into extraction.
import {profile,prepare} from '../site/corpus.mjs';
import {segmentInput,sceneWindows,styleKeys} from '../site/extraction.mjs';
import {readEvidence} from '../site/narrative.mjs';

export function isolate(dev,test){
  const seen=new Set();
  for(const [i,rows] of [dev,test].entries()){
    if(!rows.length)throw Error('缺少分組');
    const keys=new Set();
    for(const r of rows){
      if(!r.author||!r.hash||!r.bookId)throw Error('隔離依據不足');
      for(const k of ['author:'+r.author,'hash:'+r.hash,'book:'+JSON.stringify([r.platform,r.bookId])]){
        if(i&&seen.has(k))throw Error('保留作品與開發組重疊');
        keys.add(k);
      }
    }
    keys.forEach(k=>seen.add(k));
  }
}

export async function audit(layer,work,saved,review){
  if(![1,2].includes(layer))throw Error('僅支援第一、二層');
  const s={work,...profile(work)};
  await prepare([s]);
  if(s.meta.sourceHash!==saved.meta.sourceHash||s.meta.hash!==saved.meta.hash||s.metrics.language!==saved.metrics.language||
     JSON.stringify(work.files.map(f=>f.path))!==JSON.stringify(saved.files))throw Error('來源不符');
  s.windows=sceneWindows(s,saved.cuts);
  const rows=[];
  async function probe(task,source,claim){
    const res=await review({layer,task,source,claim});
    if(!['支持','反駁','未判'].includes(res?.status)||!res.reason?.trim()||
      (res.status!=='未判'&&(!res.quote?.trim()||!source.some(line=>line.includes(res.quote)))))throw Error('複核缺少原文');
    rows.push({task,...res});
  }
  if(layer===1){
    for(const [i,b] of s.batches.entries()){
      const {before,after,units}=segmentInput(s,i);
      await probe('核對所有句界、場景起訖與非場景，找漏切或過切',
        [before,...units.map(u=>u.text),after],{batch:i+1,line:b.line,cut:saved.cuts[i]});
    }
    return rows;
  }
  s.book=saved.book;
  for(const [i,w] of s.windows.entries()){
    for(const axis of styleKeys)await probe('核對寫法及反例',w.units.map(u=>u.text),
      {window:i+1,axis,item:saved.windows[i].style[axis]});
  }
  for(const e of s.book.events)await probe('核對事件及實現狀態',readEvidence(s,e.id),e);
  for(const l of s.book.links)await probe('檢查方向、因果與同詞假回收',
    [...readEvidence(s,l.from),...readEvidence(s,l.to)],l);
  for(const p of s.book.people){
    const source=p.timeline.map(m=>s.windows[m.window-1].units.find(u=>u.id===m.ref).text);
    await probe('檢查同名、別名及知情時間',source,p);
  }
  for(const c of [...s.book.cards,s.book]){
    for(const [key,item] of Object.entries(c)){
      if(['events','voices','cards','scenes','opening','people','links'].includes(key))continue;
      const items=key==='axes'?Object.values(item):Array.isArray(item)?item:[item];
      for(const x of items)if(x?.refs?.length)
        await probe('找出不支持的判讀 '+key,x.refs.flatMap(id=>readEvidence(s,id)),x);
    }
  }
  return rows;
}

export function maskedRoles(book){
  const mask=[...new Set(book.people.flatMap(p=>[p.id,...p.aliases]))].sort((a,b)=>b.length-a.length);
  return book.growth.flatMap(g=>{
    const role=book.people.find(p=>p.id===g.person).timeline[0].role;
    const candidates=book.people.filter(p=>p.timeline[0].role===role).map(p=>p.id).sort();
    if(!role||candidates.length<2)return [];
    const description=mask.reduce((s,name)=>s.replaceAll(name,'□'),g.text);
    return [{question:{description,candidates},answer:g.person}];
  });
}
