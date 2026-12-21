import test from 'node:test';
import assert from 'node:assert/strict';
import {checkNarrative,readEvidence,combine} from '../site/narrative.mjs';
import {Studio} from '../site/studio.mjs';
import {fixture} from './fixtures.mjs';
import {audit,isolate,maskedRoles} from '../tools/audit.mjs';

test('F15–30 L1 and L2 stop independently, retain early evidence, unknown gaps and shared scene',async()=>{
  const calls=[];
  const s=new Studio((stage,input)=>{calls.push(stage);return fixture(stage,input);});
  s.setWorks([{files:[{text:'第1章\n甲。\n第3章\n乙。'}]}]);
  await s.analyze(undefined,1);
  assert.deepEqual(calls,['segment','segment']);
  await s.analyze(undefined,2);
  const source=s.sources[0],b=source.book;
  assert.equal(b.opening[1],null);
  assert.equal(b.opening[2].section,2);
  assert.equal(b.scenes[0].parts.length,2);
  assert.match(readEvidence(source,'1.1').join(''),/第1章/);
  assert.equal(b.events.length,2);
  assert.equal(b.emotions.length,2);
  assert.equal(b.ending,null);
  assert.ok(!calls.includes('describe'));
  assert.equal(s.plan,null);
});
test('F16–21 reject unsupported endings, plan as cause, circular time and invented evidence',()=>{
  const events=['發生','計畫','發生'].map((status,i)=>({status,id:String(i),section:i+1}));
  const input={events,complete:false,people:[]};
  const out=fixture('book',input);
  const check=x=>checkNarrative('book',input,{...out,...x});
  assert.throws(()=>check({ending:{text:'終',refs:['2']}}));
  assert.throws(()=>check({theme:{text:'主題',refs:['3']}}));
  const edge=(from,to,type='先於')=>({from,to,type,reason:'日期'});
  assert.throws(()=>check({links:[edge('1','2','因果')]}));
  assert.throws(()=>check({links:[edge('0','2'),edge('2','0')]}));
  check({links:[edge('1','2','證實')]});
});
test('F25, F29 refuse unsupported speaker and contradictory change',()=>{
  const input={units:[{id:1,text:'甲'}],people:[],events:[]};
  const row=fixture('events',input);
  row.voices=[{ref:1,speaker:'ghost',kind:'對話'}];
  assert.throws(()=>checkNarrative('events',input,row));
  const c=fixture('chapterCard',input);
  c.axes.處境={status:'改變',before:'甲',after:'甲',refs:[]};
  assert.throws(()=>checkNarrative('chapterCard',input,c));
});

test('F18–29 distinct namesakes, disclosure, delayed hook, repetition, unresolved conflict and blind controls',async()=>{
  const work={author:'A',bookId:'a',status:'完結',coverage:'全文',
    files:[{path:'a',text:'第1章\n甲\n第2章\n甲\n第3章\n她'}]};
  const studio=new Studio((stage,input)=>{
    const r=fixture(stage,input);
    if(stage==='events'){
      const n=input.units[0].section,id=n===2?'B':'A';
      r.mentions=[{id,ref:2,surface:n===3?'她':'甲',role:'學生',knowledge:n===3?'新知':null,basis:'位置'}];
      r.voices=[{kind:'心聲',speaker:id,ref:2}];
      Object.assign(r.events[0],{actor:id,kind:['伏筆','衝突','揭露'][n-1],refs:[2]});
      if(n===3)r.events.push({...r.events[0],kind:'伏筆'});
    }
    if(stage==='chapterCard'&&input.section===1){
      r.hook={type:'疑問',text:'未知',refs:['1.1']};
      r.axes.關係={status:'持平',before:'同學',after:'同學',refs:['1.1']};
    }
    if(stage==='book'){
      r.links=['回收','承接','重述'].map(type=>({from:'1.1',to:type==='重述'?'3.2':'3.1',type,reason:'控制'}));
      r.growth=[{person:'A',text:'甲得知',refs:['3.1']}];
      r.arcs=[{text:'支線',refs:['1.1','3.1'],volume:'卷一',desire:'得知',opposition:null,helpers:null,changes:null}];
      r.ending={text:'結束',refs:['3.1']};
    }
    return r;
  });
  studio.setWorks([work]);
  await studio.analyze(undefined,2);
  const saved=JSON.parse(JSON.stringify(studio.research())).books[0],b=saved.book;
  assert.equal(b.people.length,2);
  assert.equal(b.people[0].timeline[0].knowledge,null);
  assert.equal(b.people[0].timeline[1].section,3);
  assert.equal(b.cards[0].follow[0].timing,'延遲');
  assert.deepEqual(b.unresolvedConflicts,['2.1']);
  assert.equal(b.frequency['1.1'],2);
  assert.equal(b.voices[2].speaker,'A');
  const [q]=maskedRoles(b);
  assert.equal(q.question.description,'□得知');
  assert.equal(q.question.candidates.length,2);
  assert.throws(()=>isolate([saved.meta],[saved.meta]));
  isolate([saved.meta],[{hash:'new',bookId:'new',author:'B'}]);
  const review=async()=>({status:'未判',reason:'模擬控制'});
  assert.equal((await audit(1,work,saved,review)).length,3);
  assert.ok((await audit(2,work,saved,review)).length>=28);
  await assert.rejects(audit(2,work,saved,async()=>({status:'支持',reason:'控制',quote:'不存在'})));
});

test('F15 oversized book keeps each volume, early event and open clue, retries only final synthesis',async()=>{
  const events=[1,2,3,4,5,6].map(n=>({section:n,id:String(n),kind:n===2?'伏筆':'其他'}));
  const cards=events.map(({section})=>({section,summary:'x'.repeat(70000)}));
  const volumes=[];
  let fail=true,calls=0;
  const ask=(stage,input)=>{
    calls++;
    if(input.complete){
      assert.equal(input.summaries.length,3);
      if(fail){fail=false;throw Error('暫停');}
    }
    return fixture(stage,input);
  };
  const run=()=>combine(events,cards,true,volumes,ask);
  await assert.rejects(run(),/暫停/);
  assert.equal(volumes.length,3);
  assert.deepEqual((await run()).synopsis.refs,events.map(e=>e.id));
  assert.equal(calls,5);
});
