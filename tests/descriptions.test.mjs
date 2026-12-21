import test from 'node:test';
import assert from 'node:assert/strict';
import {partRow,fixture} from './fixtures.mjs';
import {checkPart,partInput,spec} from '../site/parts.mjs';
import {Studio} from '../site/studio.mjs';

for(const id of ['F40','F41','F42'])test(id+' '+spec[id].name+' rejects missing fields, invalid evidence and unsupported classifications',()=>{
  const input=partInput([id],[{id:1,text:'定位段'},{id:2,text:'對照段'}],{people:[{id:'a',aliases:['陳小文']}]});
  const row=partRow(id,1),item=row.items[0];
  const check=()=>checkPart('parts',input,{[id]:row});
  item.rule.counter=[2];check();
  item.rule.choice='陳小文';assert.throws(check);
  item.rule.choice='每章至少三段';assert.throws(check);
  item.rule=null;check();
  item.refs=[5];assert.throws(check);
  item.refs=[1];
  for(const key of spec[id].fields){
    const before=item.material[key];delete item.material[key];assert.throws(check);item.material[key]=before;
  }
  for(const key of spec[id].fields)item.material[key]=null;
  item.material[({F40:'場景原型',F41:'對象',F42:'詞彙層級'})[id]]='單一線索';
  assert.throws(check);
  if(id==='F41'){item.material.情緒觸發='表情改變';check();assert.equal(item.material.成因,null);}
});
test('F40–42 co-occurrence, disagreement, duplicate evidence counted once and separate unknown',async()=>{
  const studio=new Studio((stage,input)=>{
    const r=fixture(stage,input);
    if(stage==='describe')r.景物={status:'未見',reason:'初讀'};
    if(stage==='parts'&&input.schema.F40){
      for(const id in input.schema)r[id]=partRow(id,1);
      r.F42.items.push(structuredClone(r.F42.items[0]));
    }
    return r;
  });
  studio.setWorks([{files:[{text:'甲。乙。'}]}]);
  await studio.analyze(undefined,3);
  const {parts}=studio.research().books[0];
  assert.deepEqual(parts.statistics.channelCounts,[0,0,0,0,1]);
  assert.equal(parts.statistics.levels.輕,2);
  assert.equal(parts.statistics.sequences.length,3);
  assert.equal(parts.index.F42.length,2);
  assert.equal(parts.density[0].citedUnitShare,.5);
  assert.equal(parts.disagreements[0].id,'F40');
  assert.equal(parts.byScene[0].length,4);
});
