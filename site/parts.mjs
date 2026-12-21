import {statistics,lexical} from './materials.mjs';

// A field is required even when its value is unknown (null). Each item has its own evidence.
const define=(name,fields,focus)=>({name,fields:fields.split(' '),focus});
export const spec={
  F31:define('人物原型','角色功能 外在特徵 動機 內在衝突 語言特徵 行為模式 關係 成長弧 失控與物證','同一人物分時期追蹤，區分自述和行為。'),
  F32:define('關係原型','角色類型 權力結構 親密起點 引爆點 權力翻轉 和解條件','人物配對與可遷移關係結構分開。'),
  F33:define('世界規則','設定 制度 限制 代價 例外 留白 可復用功能','單次事件或人物猜測不構成制度。'),
  F34:define('情節模組','觸發 發展 轉折 回報 可遷移功能 不可照搬部分','區別事件順序與因果。專屬部分僅寫不可復用的類別。'),
  F35:define('節奏','開篇分工 鋪墊 衝突 回報 期待落差 鉤子 場景銜接 收束','分析開篇與後文承接。未見結尾不可判全書收束。'),
  F36:define('文體','詞彙 語域 句法 修辭 語篇 視角 語氣 資訊控制 破例','計量由程式另算，解釋何時破例仍成立。'),
  F37:define('句種譜','情境 句式 句內揉合 語義綁定 切換 人物指稱 動作歸屬','同義重說不算綁定。保留同情境的不同句式。'),
  F38:define('敘事速度','模式 故事時間 敘述距離 快轉 慢放 省略標記 分寸','模式限場景、概要、停頓、省略、延展，切換需拆項。'),
  F39:define('聲音與段落','聲音輪轉 語氣延續 稱呼切換 連續動作 分段重音 未分段對照','情緒改變未必變調。未知排版來源不推斷作者意圖。'),
  F40:define('景物','感知者 場景原型 空間狀態 視覺 聽覺 嗅味覺 觸覺 季節 時間 景情連結 後續行動','只提地名不足。檢查停頓、以景寫情、感官綁定、分段換氣。'),
  F41:define('感情','情緒觸發 感受者 對象 成因 情緒階段 心理句式 生理反應 內外反差 關係升降 實物','對象不必是成因。檢查心理口氣、總結句、情緒落實物，區分明示與推論。'),
  F42:define('親密','發起方 回應 動機依據 界線 同意確認 權力 關係變化 詞彙層級 感官句式 互動階段 敘事功能','詞彙層級限輕、中、重。區分單向與相互回應，接觸不證明同意或權力轉移。分析慢放、動作鏈、心理口氣與話語配合。'),
  F43:define('適用邊界','依據類別 適用情境 失敗模式 失效原因 例外 抽象改法','依據類別限作品明示或研究假設。未提供讀者資料，不能代言讀者。')
};
export const extraAxes=Object.entries(spec).filter(([id])=>!['F40','F41','F42'].includes(id));
const axes=['intimacy','trust','power'];
const text=x=>typeof x==='string'&&x.trim().length>0;
const unique=a=>Array.isArray(a)&&new Set(a).size===a.length;
const exact=(obj,keys)=>obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>Object.hasOwn(obj,k));
const ruleKeys=['condition','choice','reason','effect','exception','diagnostic','counter'];
export const partPrompts={
  synthesis:'按單書同類發現整合。輸出 {cards:[{support:[零件key],counter:[相反key],subjects:[人物代號],pattern:抽象結構與前後變化,limit:適用界線}]}。每個輸入key都要出現在support中一次，反例可重用。按人物、配對及情境分開，保留同境異寫與破例。孤例明示範圍。人物不可混合，無姓名、原句或配額。只歸納已知材料；全書情節僅供理解。',
  parts:'逐一回覆 schema 中每個 F 編號。只從 units 取證，其他上下文僅供理解。每個編號填 {status:有據,items:[{refs:[單位id],subjects:[人物代號],material:{各fields鍵:抽象文字或null},rule:{condition:情境,choice:寫法,reason:人物或敘事原因,effect:可能讀感,exception:失效邊界,diagnostic:辨別問題,counter:[相反單位id]}}]}。每一項獨立留證，同類可有多項。rule 無法歸納填null。F31每項一人，F32每項兩人，其他可空陣列。逐欄核對，未知填null。不得含姓名、代號、原句、範例、書名、配額或硬性命令。全無用 {status:未見,reason:範圍}，有歧義用 {status:未判,reason:原因}。三種描寫可共現，重新讀原文，不照抄先前判斷。counter 無反例用空陣列。',
  pairs:'依全書證據定位需追蹤關係的主要人物配對，保留並行關係，不因同場就配對。輸出 {pairs:[{a:人物代號,b:人物代號,refs:[直接關係事件id],reason:定位依據}]}。無可確認配對用空陣列。每對一次，固定方向。',
  points:'只依 units 中指定配對的實際互動估計原始點。輸出 {intimacy:{value:整數,refs:[單位id],reason:依據},trust:同格式,power:同格式}。每軸refs須覆蓋雙方提及或所屬事件，無直接依據填null，不補中值，不因同場推定互動。尺度0至100。intimacy 為本窗親密峰值，0疏遠、40主動靠近、60明顯親近、100高度親密。trust 為窗末信任，0背叛、40戒備合作、60倚賴、100無保留託付。power 僅依決策與協商，0由b主導、50均衡、100由a主導，接觸不代表支配。'
};
export function partInput(ids,units,context={}){
  return {...context,task:'parts',units,schema:Object.fromEntries(ids.map(id=>[id,spec[id]]))};
}
export function validPart(stage,input){
  if(input?.task!==stage||!Array.isArray(input.units)||!input.units.every(u=>u&&
    (Number.isInteger(u.id)||text(u.id))&&typeof u.text==='string')||!unique(input.units.map(u=>u.id)))return false;
  if(stage==='synthesis')return Object.hasOwn(spec,input.axis)&&input.units.length>0&&input.units.every(u=>Array.isArray(u.subjects));
  if(stage==='parts')return !!input.schema&&Object.keys(input.schema).length>0&&
    Object.keys(input.schema).every(id=>Object.hasOwn(spec,id))&&(!input.people||Array.isArray(input.people));
  if(stage==='pairs')return Array.isArray(input.people)&&input.people.every(p=>text(p?.id));
  return stage==='points'&&text(input.a)&&text(input.b)&&input.a!==input.b;
}

export function checkPart(stage,input,r){
  const check=ok=>{if(!ok)throw Error('抽取驗證失敗：'+stage);};
  check(validPart(stage,input));
  const ids=new Set(input.units.filter(u=>text(u.text)).map(u=>u.id));
  const people=new Set((input.people||[]).map(p=>p.id));
  const refs=a=>unique(a)&&a.length&&a.every(id=>ids.has(id));
  if(stage==='pairs'){
    check(exact(r,['pairs'])&&Array.isArray(r.pairs));
    const seen=new Set();
    for(const p of r.pairs){
      check(exact(p,['a','b','refs','reason'])&&people.has(p.a)&&people.has(p.b)&&p.a!==p.b&&refs(p.refs)&&text(p.reason));
      const key=JSON.stringify([p.a,p.b].sort());
      check(!seen.has(key));seen.add(key);
      check(p.refs.every(id=>input.units.find(u=>u.id===id).people?.includes(p.a)&&input.units.find(u=>u.id===id).people.includes(p.b)));
    }
    return r;
  }
  if(stage==='points'){
    check(exact(r,axes));
    if(input.events)for(const v of Object.values(r))if(v!==null){
      check(Array.isArray(v?.refs));
      const linked=new Set((input.mentions||[]).filter(m=>v.refs.includes(m.ref)).map(m=>m.id));
      for(const e of input.events)if(e.refs.some(n=>v.refs.includes(n))){
        linked.add(e.actor);linked.add(e.target);
      }
      check(linked.has(input.a)&&linked.has(input.b));
    }
    for(const x of Object.values(r))check(x===null||(exact(x,['value','refs','reason'])&&Number.isInteger(x.value)&&
      x.value>=0&&x.value<=100&&refs(x.refs)&&text(x.reason)));
    return r;
  }
  const names=(input.people||[]).flatMap(p=>p.aliases||[]).filter(n=>n.length>1&&!/^(他們|她們|自己|我們|你們|對方)$/.test(n));
  const phrases=input.units.map(u=>u.text.trim()).filter(t=>t.length>=8);
  const abstract=s=>text(s)&&!/[「」『』“”"]|例如|原文如下|一律|必須|每章至少/u.test(s)&&
    !names.some(n=>s.includes(n))&&!phrases.some(t=>s.includes(t));
  if(stage==='synthesis'){
    check(exact(r,['cards'])&&Array.isArray(r.cards));
    const remaining=new Set(ids);
    for(const c of r.cards){
      check(exact(c,['subjects','support','counter','pattern','limit'])&&refs(c.support)&&unique(c.counter)&&
        c.counter.every(id=>ids.has(id)&&!c.support.includes(id))&&abstract(c.pattern)&&abstract(c.limit)&&unique(c.subjects));
      for(const key of c.support){
        const row=input.units.find(u=>u.id===key);
        check(remaining.delete(key)&&row.subjects.length===c.subjects.length&&row.subjects.every(p=>c.subjects.includes(p)));
      }
    }
    check(!remaining.size);
    return r;
  }
  check(exact(r,Object.keys(input.schema)));
  for(const [id,row] of Object.entries(r)){
    if(row?.status!=='有據'){
      check(exact(row,['status','reason'])&&['未見','未判'].includes(row.status)&&text(row.reason));
      continue;
    }
    check(exact(row,['status','items'])&&Array.isArray(row.items)&&row.items.length);
    for(const item of row.items){
      check(exact(item,['material','rule','refs','subjects']));
      const {material:m,rule,subjects}=item;
      check(refs(item.refs)&&unique(subjects)&&subjects.every(x=>people.has(x)));
      if(id==='F31'||id==='F32')check(subjects.length===(id==='F31'?1:2));
      check(exact(m,spec[id].fields)&&Object.values(m).some(text)&&Object.values(m).every(v=>v===null||abstract(v)));
      if(id==='F38')check(['場景','概要','停頓','省略','延展'].includes(m.模式));
      if(id==='F40')check(text(m.空間狀態)||[m.視覺,m.聽覺,m.嗅味覺,m.觸覺].some(text));
      if(id==='F41')check(text(m.情緒觸發)||text(m.情緒階段));
      if(id==='F42')check([null,'輕','中','重'].includes(m.詞彙層級)&&[m.發起方,m.回應,m.互動階段].some(text));
      if(id==='F43')check(['作品明示','研究假設'].includes(m.依據類別));
      if(rule!==null)check(exact(rule,ruleKeys)&&ruleKeys.slice(0,-1).every(k=>abstract(rule[k])&&!/[\p{N}%％]/u.test(rule[k]))&&
        unique(rule.counter)&&rule.counter.every(n=>ids.has(n)&&!item.refs.includes(n)));
    }
  }
  return r;
}
export async function collect(s,call,progress){
  const b=s.book;
  const ask=async(stage,input)=>checkPart(stage,input,await call(stage,input));
  const batches=[['F36','F37','F38','F39'],['F40','F41','F42'],['F31','F32','F33','F34','F35','F43']];
  const index=Object.fromEntries(Object.keys(spec).map(k=>[k,[]]));
  const bySubject=new Map(),byArc=b.arcs.map(()=>[]),byScene=[],bySection=[];
  const people=b.people.map(({id,aliases})=>({id,aliases}));
  const participants=s.windows.map(w=>new Set([...w.record.mentions.map(m=>m.id),
    ...w.record.voices.map(v=>v.speaker),...w.record.events.flatMap(e=>[e.actor,e.target])].filter(Boolean)));
  const byWindow=s.windows.map(()=>[]);
  const pairUnits=b.events.map(e=>{
    byWindow[e.window-1].push(e);
    const involved=new Set([e.actor,e.target].filter(Boolean));
    for(const rel of b.relationships)if(rel.refs.includes(e.id)){involved.add(rel.from);involved.add(rel.to);}
    return {id:e.id,text:e.summary,people:[...involved],status:e.status};
  }).filter(u=>u.people.length>=2);
  // Pair discovery is independent of individual scores. Batch on event boundaries.
  const selected=new Map();
  s.pairBatches??=[];
  for(let start=0;start<pairUnits.length;start+=150){
    const j=start/150;
    progress('關係配對 '+(j+1));
    const input={task:'pairs',units:pairUnits.slice(start,start+150),people,synopsis:b.synopsis};
    const out=s.pairBatches[j]??=await ask('pairs',input);
    for(const p of out.pairs){
      const key=JSON.stringify([p.a,p.b].sort());
      if(!selected.has(key))selected.set(key,{...p,refs:[],points:[]});
      selected.get(key).refs.push(...p.refs);
    }
  }
  const density=[],disagreements=[];
  for(const [i,w] of s.windows.entries()){
    const window=i+1,section=w.units[0].section,scene=w.scene;
    const units=w.units.map(({id,text,line})=>({id,text,line}));
    const events=byWindow[i];
    const arcs=b.arcs.flatMap((a,j)=>events.some(e=>a.refs.includes(e.id))?[j+1]:[]);
    const context={window,section,scene,arcs};
    const local=people.filter(p=>participants[i].has(p.id));
    const {explicitDensity,dialogueRatio,sentenceLength,blankRatio}=s.sections[section-1];
    const features={explicitDensity,dialogueRatio,sentenceLength,blankRatio,breaks:s.meta.breaks};
    w.parts??={};
    for(const ids of batches){
      if(w.parts[ids[0]])continue;
      progress(ids[0]+'–'+ids.at(-1)+' · '+window+'/'+s.windows.length);
      const data={...context,people:local,style:w.style,kind:w.kind,before:w.before,after:w.after,
        features,events,voices:w.record.voices,card:b.cards[section-1],complete:b.complete,
        story:{synopsis:b.synopsis,world:b.world,theme:b.theme,arcs:arcs.map(n=>b.arcs[n-1]),
          growth:b.growth.filter(g=>participants[i].has(g.person)),opening:b.opening.map(c=>c?.section??null)}};
      if(ids[0]==='F40')data.preliminary=w.description;
      const input=partInput(ids,units,data);
      Object.assign(w.parts,await ask('parts',input));
    }
    for(const [id,row] of Object.entries(w.parts)){
      const preliminary=w.description[spec[id].name];
      if(preliminary&&preliminary.status!==row.status)disagreements.push({window,id,first:preliminary.status,second:row.status});
      for(const [k,item] of (row.items||[]).entries()){
        const key=id+'.'+window+'.'+(k+1);
        index[id].push({...context,key,item:k+1});
        (byScene[scene-1]??=[]).push(key);
        (bySection[section-1]??=[]).push(key);
        for(const n of arcs)byArc[n-1].push(key);
        if(item.subjects.length){
          const subject=JSON.stringify([...item.subjects].sort());
          if(!bySubject.has(subject))bySubject.set(subject,[]);
          bySubject.get(subject).push(key);
        }
      }
    }
    const cited=new Set((w.parts.F42.items||[]).flatMap(x=>x.refs));
    const size=u=>[...u.text.replace(/\s/gu,'')].length;
    const count=rows=>rows.reduce((sum,u)=>sum+size(u),0);
    const chars=count(units);
    density.push({window,section,lexicalPerThousandInSection:explicitDensity,
      citedUnitShare:chars&&w.parts.F42.status!=='未判'?count(units.filter(u=>cited.has(u.id)))/chars:null});
    w.scores??=new Map();
    for(const [key,p] of selected){
      const {a,b:other}=p;
      if(!participants[i].has(a)||!participants[i].has(other))continue;
      if(!w.scores.has(key)){
        progress('關係觀測 '+window+'/'+s.windows.length);
        const input={task:'points',a,b:other,people:local,units,events,mentions:w.record.mentions};
        w.scores.set(key,await ask('points',input));
      }
      const score=w.scores.get(key);
      if(axes.some(k=>score[k]!==null))p.points.push({...context,...score});
    }
  }
  const cards={};
  s.synthesis??={};
  for(const [id,entries] of Object.entries(index)){
    cards[id]=[];
    const groups=s.synthesis[id]??=[];
    const ordered=[...entries].sort((a,b)=>{
      const group=e=>JSON.stringify([...s.windows[e.window-1].parts[id].items[e.item-1].subjects].sort());
      return group(a).localeCompare(group(b));
    });
    for(let j=0;j<ordered.length;j+=36){
      const units=ordered.slice(j,j+36).map(({key,window,item,section,scene,arcs})=>{
        const {subjects,material,rule}=s.windows[window-1].parts[id].items[item-1];
        return {id:key,text:JSON.stringify(material),subjects,rule,section,scene,arcs};
      });
      progress('單書整合 '+id+' · '+(j+1)+'/'+entries.length);
      const result=groups[j]??=await ask('synthesis',{task:'synthesis',axis:id,units,people,story:b.synopsis});
      cards[id].push(...result.cards);
    }
  }
  s.parts={index,cards,statistics:statistics(s),lexical:lexical(s,{}),byScene,bySection,byArc,bySubject:Object.fromEntries(bySubject),
    density,disagreements,pairs:[...selected.values()]};
}
