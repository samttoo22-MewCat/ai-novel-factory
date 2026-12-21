import {statistics,dictionaries,lexical} from '../site/materials.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spec,checkPart,partInput} from '../site/parts.mjs';
import {fixture,partRow} from './fixtures.mjs';
import {Studio} from '../site/studio.mjs';
import {audit} from '../tools/audit.mjs';

test('F37 exact original thresholds, chapter titles and continuous runs',()=>{
  const text=['第1章','「'+'字'.repeat(15),'「'+'字'.repeat(16),'字'.repeat(60),'字'.repeat(120),'字'.repeat(59),'第2章','甲'].join('\n');
  const s={work:{files:[{text}]},windows:[],sections:[{file:1,start:0,end:text.indexOf('第2章')},{file:1,start:text.indexOf('第2章'),end:text.length}]};
  const r=statistics(s);
  assert.deepEqual(Object.values(r.lines[0].counts),[1,1,1,1,1]);
  assert.equal(r.bookRun,2);assert.equal(r.lines[0].max,1);
  const t=dictionaries('- Z 類（2 項，測試）：甲／乙。\n#### L1 分級（1 詞）\n| 甲 | 99 | 88 |\n');
  assert.equal(lexical(s,t).total.L1[0].count,1);
  assert.throws(()=>dictionaries('- Z 類（2 項，測試）：甲。'));
});
test('synthesis cannot silently lose evidence or combine different subjects',()=>{
  const input={task:'synthesis',axis:'F31',units:[{id:'a',text:'控制',subjects:['A']},{id:'b',text:'控制',subjects:['B']}]};
  const result=fixture('synthesis',input);
  const run=()=>checkPart('synthesis',input,result);
  run();
  result.cards.pop();assert.throws(run);
  result.cards[0].support.push('b');assert.throws(run);
});
for(const id of ['F31','F32','F33','F34','F35','F36','F37','F38','F39','F43']){
  test(id+' '+spec[id].name+' checks materials, conditions, boundaries and evidence',()=>{
    const input=partInput([id],[{id:1,text:'原始定位'},{id:2,text:'對照位置'}],{people:[{id:'A'},{id:'B'}]});
    const row=partRow(id,1);
    const run=()=>checkPart('parts',input,{[id]:row});
    assert.equal(run()[id].items.length,1);
    const item=row.items[0];
    item.rule.counter=[2];run();
    item.rule.counter=[1];assert.throws(run);
    item.rule.counter=[];
    item.refs=[3];assert.throws(run);
    item.refs=[1];
    item.rule.exception='';assert.throws(run);
    item.rule.exception='有其他條件';
    delete item.material[spec[id].fields[0]];
    assert.throws(run);
  });
}
test('independent L3 stop, retries, L4 handoff, independent reread',async()=>{
  let fail=true,first=0;
  const work={files:[{path:'file.txt',text:'甲。乙。'}]};
  const studio=new Studio((stage,input)=>{
    const r=fixture(stage,input);
    if(stage==='events')r.mentions=['A','B'].map((id,i)=>({id,ref:i+1,surface:i?'乙':'甲',role:null,knowledge:null,basis:'測試'}));
    if(stage==='parts'){
      if(input.schema.F36)first++;
      if(input.schema.F40&&fail){fail=false;throw Error('暫停');}
      for(const id of Object.keys(input.schema))r[id]=partRow(id,input.units[0].id);
    }
    assert.ok(!['outline','chapter','memory'].includes(stage));
    return r;
  });
  studio.setWorks([work]);
  await assert.rejects(studio.analyze(undefined,3),/暫停/);
  assert.equal(studio.research().layers.third,false);
  await studio.analyze(undefined,3);
  assert.equal(first,1);
  const rep=JSON.parse(JSON.stringify(studio.research()));
  assert.ok(rep.layers.third&&!rep.groups);
  const b=rep.books[0];
  assert.equal(Object.keys(b.parts.index).length,13);
  const rows=await audit(3,work,b,async()=>({status:'未判',reason:'測試'}));
  for(const id of Object.keys(spec))assert.ok(rows.some(r=>r.task.includes(id)));
  await studio.analyze();
  assert.ok(studio.groups.some(g=>g.axis===spec.F34.name&&g.records[0].status==='有據'));
});
