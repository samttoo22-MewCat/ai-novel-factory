const axes=['處境','關係','認知','情緒'];
const text=x=>typeof x==='string'&&!!x.trim();
const nullable=x=>x===null||text(x);
const list=(a,f)=>Array.isArray(a)&&a.every(f);
const statuses=['發生','計畫','否定','假設','傳聞','未判'];
const evidence='判讀用 {text:簡述,refs:[有關事件id]}，無據用 null。不可增補原文或預測讀者。';
export const narrativePrompts={
  events:'只抽本片段，before/after 不能作證。依敘述順序輸出 {mentions:[{id:全書人物字串代號,surface:原字,ref:單位id,role:角色,knowledge:此時新知,basis:指代依據}],voices:[{kind:對話/心聲/自由間接/未判,speaker:人物代號或null,ref:單位id}],events:[{actor:人物代號或null,target:同前,status:發生/計畫/否定/假設/傳聞/未判,kind:鋪墊/衝突/行動/轉折/解決/回報/伏筆/揭露/其他,time:故事時間,summary:事件或狀態,function:情節功能,refs:[單位id]}],goal:目標,action:行動,response:反應,info:新增資訊,expansion:展開手法}。role knowledge time function 及最後五欄可為 null。無項目填空陣列。分開宣告和計畫內容。依 people 延續人物，僅同名不足，歧義另建代號。保留代詞與別名，不倒灌新知。',
  chapterCard:evidence+'僅依本節輸出 {summary:判讀,axes:{處境:變化,關係:變化,認知:變化,情緒:變化},narrator:敘述情緒判讀,emotions:[{person:人物id,text,refs}],turn:情緒轉折判讀,payoff:含母題的判讀另加 intensity 為局部/關係/主線（影響範圍）,reversal:預期逆轉判讀,drag:重複且無新增資訊判讀,hook:末段懸念判讀另加 type 鉤子類型}。變化用 {status:改變/持平,before:文字,after:文字,refs:[事件id]} 或 {status:未判,reason:缺口}。有事件須摘要。窗不是章。',
  book:evidence+'整合本次所列全部章窗或分卷摘要，分卷保留未解線索的事件id供後續整合，不以末節取代前文。輸出 {synopsis:全書判讀,theme:判讀,values:判讀,motif:判讀,world:判讀,ending:判讀,arcs:[{text:弧線,refs,volume:卷,desire:目標,opposition:對立,helpers:協助,changes:陣營轉換}],growth:[{person:人物id,text,refs}],relationships:[{from:人物id,to:人物id,text,refs}],exceptions:[判讀],hypotheses:[判讀],links:[{type:先於/因果/重述/回收/承接/證實/揭露/解決,from:事件id,to:事件id,reason:依據}]}。弧線可重疊，volume及後四欄可null。先於為故事時間，因果須兩端發生。重述從初述連向後述。回收與揭露從伏筆起，須解釋語義不能只看同詞。解決從衝突連到已發生的解決。承接從章末hook所引事件連到後章。證實從計畫或傳聞連到後文發生。complete 不為真禁填結局。有事件必須摘要並涵蓋首末有事件的節。'
};
export function checkNarrative(stage,input,r){
  function verify(ok){if(!ok)throw Error('抽取驗證失敗：'+stage);}
  verify(r&&typeof r==='object');
  const people=new Set(input.people.map(p=>p.id));
  const known=id=>id===null||people.has(id);
  const refs=(a,set)=>a?.length>0&&list(a,x=>set.has(x))&&new Set(a).size===a.length;
  if(stage==='events'){
    const units=new Map(input.units.filter(u=>text(u.text)).map(u=>[u.id,u.text]));
    verify(list(r.mentions,m=>m&&text(m.id)&&text(m.surface)&&units.get(m.ref)?.includes(m.surface)&&
      nullable(m.role)&&nullable(m.knowledge)&&text(m.basis)));
    r.mentions.forEach(m=>people.add(m.id));
    verify(list(r.voices,v=>v&&known(v.speaker)&&units.has(v.ref)&&['對話','心聲','自由間接','未判'].includes(v.kind)));
    let previous=0;
    verify(list(r.events,e=>e&&known(e.actor)&&known(e.target)&&statuses.includes(e.status)&&
      ['鋪墊','衝突','行動','轉折','解決','回報','伏筆','揭露','其他'].includes(e.kind)&&
      nullable(e.time)&&nullable(e.function)&&text(e.summary)&&refs(e.refs,units)&&
      Math.min(...e.refs)>=previous&&(previous=Math.min(...e.refs))));
    verify(['goal','action','response','info','expansion'].every(k=>nullable(r[k])));
    return r;
  }
  const events=new Map(input.events.map(e=>[e.id,e]));
  const claim=x=>x&&text(x.text)&&refs(x.refs,events);
  const optional=x=>x===null||claim(x);
  const character=x=>claim(x)&&people.has(x.person);
  if(stage==='chapterCard'){
    verify((events.size?claim(r.summary):r.summary===null)&&list(r.emotions,character));
    verify(['narrator','turn','payoff','reversal','drag','hook'].every(k=>optional(r[k])));
    verify(!r.payoff||['局部','關係','主線'].includes(r.payoff.intensity));
    verify(!r.hook||(text(r.hook.type)&&r.hook.refs.includes(input.events.at(-1).id)));
    for(const key of axes){
      const a=r.axes?.[key];
      verify(a&&(a.status==='未判'?text(a.reason)&&!a.refs:
        refs(a.refs,events)&&text(a.before)&&text(a.after)&&a.status===(a.before===a.after?'持平':'改變')));
    }
    return r;
  }
  verify(stage==='book'&&['synopsis','theme','values','motif','world','ending'].every(k=>optional(r[k])));
  if(events.size)verify(r.synopsis&&[input.events[0],input.events.at(-1)].every(e=>
    r.synopsis.refs.some(id=>events.get(id).section===e.section)));
  verify(input.complete===true||r.ending===null);
  verify(list(r.relationships,x=>claim(x)&&people.has(x.from)&&people.has(x.to)&&x.from!==x.to));
  verify(list(r.exceptions,claim)&&list(r.hypotheses,claim));
  verify(list(r.growth,character)&&list(r.arcs,x=>claim(x)&&
    ['volume','desire','opposition','helpers','changes'].every(k=>nullable(x[k]))));
  const retold=new Set();
  const graph=new Map(),order=new Map(input.events.map((e,i)=>[e.id,i]));
  verify(Array.isArray(r.links));
  for(const link of r.links){
    verify(link);
    const {from,to,type,reason}=link,a=events.get(from),b=events.get(to);
    verify(a&&b&&a!==b&&text(reason));
    if(type==='因果'||type==='先於'){
      if(type==='因果')verify(a.status==='發生'&&b.status==='發生');
      if(!graph.has(from))graph.set(from,[]);
      graph.get(from).push(to);
    }else{
      verify(order.get(from)<order.get(to));
      if(type==='證實')verify(['計畫','傳聞'].includes(a.status)&&b.status==='發生');
      else if(type==='解決')verify(a.kind==='衝突'&&b.kind==='解決'&&b.status==='發生');
      else if(type==='承接')verify(b.section>a.section&&input.cards?.find(c=>c.section===a.section)?.hook?.refs.includes(from));
      else if(type==='回收'||type==='揭露')verify(a.kind==='伏筆');
      else {
        verify(type==='重述'&&a.status===b.status&&!retold.has(to));
        retold.add(to);
      }
    }
  }
  const visiting=new Set(),done=new Set();
  function visit(id){
    if(done.has(id))return;
    verify(!visiting.has(id));
    visiting.add(id);
    for(const next of graph.get(id)||[])visit(next);
    visiting.delete(id);done.add(id);
  }
  graph.forEach((_,id)=>visit(id));
  return r;
}
export function readEvidence(source,id){
  const e=source.book.events.find(x=>x.id===id);
  const w=source.windows[e.window-1];
  return e.refs.map(ref=>{
    const u=w.units.find(x=>x.id===ref);
    const raw=source.work.files[u.file-1].text.slice(u.start,u.end);
    if(raw!==u.text)throw Error('原文已變更');
    return raw;
  });
}

// Compress only the input of the final synthesis. Keep all original cards, links and events.
export async function combine(events,cards,complete,volumes,ask){
  const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).length;
  if(bytes({events,cards})<=180000)return ask('book',{events,cards,complete});
  const bySection=new Map(cards.map(c=>[c.section,[]]));
  for(const e of events)bySection.get(e.section).push(e);
  const groups=[];
  let size=0;
  for(const c of cards){
    const rows=bySection.get(c.section),n=bytes([c,rows]);
    if(!groups.length||size+n>180000){
      groups.push({cards:[],events:[],complete:false});
      size=0;
    }
    groups.at(-1).cards.push(c);
    groups.at(-1).events.push(...rows);
    size+=n;
  }
  if(groups.length===1)return ask('book',{events,cards,complete});
  const keep=new Set(),summaries=[];
  for(const [j,g] of groups.entries()){
    const r=volumes[j]??=await ask('book',g);
    summaries.push({first:g.cards[0].section,last:g.cards.at(-1).section,synopsis:r.synopsis,theme:r.theme});
    for(const e of [g.events[0],g.events.at(-1)])if(e)keep.add(e.id);
    for(const item of [r.synopsis,r.theme,...g.cards.map(c=>c.hook)])
      for(const id of item?.refs||[])keep.add(id);
    for(const e of g.events)if(e.kind==='伏筆'||['計畫','傳聞'].includes(e.status))keep.add(e.id);
  }
  const top=await ask('book',{complete,summaries,events:events.filter(e=>keep.has(e.id)),
    cards:cards.filter(c=>c.hook).map(({section,hook})=>({section,hook}))});
  for(const k of ['links','relationships','growth','arcs','exceptions','hypotheses']){
    const key=x=>k==='links'?JSON.stringify([x.type,x.from,x.to]):JSON.stringify(x);
    top[k]=[...new Map([...volumes.flatMap(v=>v[k]),...top[k]].map(x=>[key(x),x])).values()];
  }
  return top;
}

export async function integrate(s,call,progress){
  if(s.book)return;
  const events=[],people=new Map(),scenes=[],cards=[],voices=[];
  async function ask(task,data){
    progress(task+' · '+(cards.length+1));
    const input={task,...data,people:[...people.values()].map(({id,aliases,timeline})=>({id,aliases,last:timeline.at(-1)}))};
    return checkNarrative(task,input,await call(task,input));
  }
  let i=0;
  s.cards??=[];
  for(const [j,sec] of s.sections.entries()){
    const section=j+1,start=events.length,parts=[],debuts=[];
    while(s.windows[i]?.units[0].section===section){
      const w=s.windows[i++],window=i;
      const {units,before,after,kind,scene,style}=w;
      w.record??=await ask('events',{units,before,after,kind,scene,style,previous:events.slice(-5)});
      const {mentions,voices:lines,events:rows,goal,action,response,info,expansion}=w.record;
      for(const m of mentions){
        if(!people.has(m.id)){
          people.set(m.id,{id:m.id,aliases:[],timeline:[]});
          debuts.push(m.id);
        }
        const p=people.get(m.id);
        if(!p.aliases.includes(m.surface))p.aliases.push(m.surface);
        p.timeline.push({...m,window,section});
      }
      voices.push(...lines.map(v=>({...v,window,section})));
      const part={window,section,goal,action,response,info,expansion};
      parts.push(part);
      scenes[scene-1]??={scene,kind,parts:[]};
      scenes[scene-1].parts.push(part);
      rows.forEach((e,k)=>{
        const u=units.find(x=>x.id===Math.min(...e.refs));
        events.push({...e,id:window+'.'+(k+1),window,section,file:u.file,offset:u.start,order:events.length+1});
      });
    }
    const current=events.slice(start);
    const {chapter,number,window,kind}=sec;
    s.cards[j]??=await ask('chapterCard',{section,chapter,number,window,kind,events:current,parts});
    cards.push({...s.cards[j],section,chapter,number,window,kind,debuts,
      conflict:current.find(e=>e.kind==='衝突'&&e.status==='發生')?.id??null,
      returns:current.filter(e=>e.kind==='回報'&&e.status==='發生').map(e=>e.id)});
  }
  s.volumes??=[];
  const result=await combine(events,cards,s.meta.complete,s.volumes,ask);
  checkNarrative('book',{events,cards,complete:s.meta.complete,people:[...people.values()]},result);
  const {links}=result;
  const unresolvedConflicts=events.filter(e=>e.kind==='衝突'&&!links.some(l=>l.from===e.id&&l.type==='解決')).map(e=>e.id);
  const repeats=new Map(links.filter(l=>l.type==='重述').map(l=>[l.to,l.from]));
  const frequency=new Map();
  for(const e of events){
    let id=e.id;
    while(repeats.has(id))id=repeats.get(id);
    e.original=id;
    frequency.set(id,(frequency.get(id)||0)+1);
  }
  for(const c of cards){
    c.follow=links.filter(l=>l.type==='承接'&&c.hook?.refs.includes(l.from)).map(l=>{
      const next=events.find(e=>e.id===l.to).section;
      const end=cards[next-1];
      const gap=c.number&&end.number?end.number-c.number:null;
      return {to:l.to,section:next,timing:gap===1?'次章':gap>1?'延遲':'章距未判'};
    });
  }
  const numbered=cards.some(c=>c.number!=null);
  const opening=[1,2,3].map(n=>cards.find(c=>c.chapter&&(numbered?c.number:c.chapter)===n)??null);
  const unresolved=events.filter(e=>e.kind==='伏筆'&&!links.some(l=>l.from===e.id&&l.type==='回收')).map(e=>e.id);
  const emotions=cards.map(({section,narrator,emotions,turn})=>({section,narrator,characters:emotions,turn,reader:null}));
  s.book={...result,volumes:s.volumes,cards,opening,scenes,events,voices,people:[...people.values()],emotions,
    frequency:Object.fromEntries(frequency),unresolved,unresolvedConflicts,complete:s.meta.complete};
}
