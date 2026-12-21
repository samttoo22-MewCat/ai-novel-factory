import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture} from './fixtures.mjs';
import {Studio} from '../site/studio.mjs';
import {checkPart} from '../site/parts.mjs';
import {audit} from '../tools/audit.mjs';
const pair={a:'A',b:'B',refs:['1.1'],reason:'共同決策'};
const score={value:0,refs:[1],reason:'控制'};
test('F44 rejects self, reversed duplicate, unrelated person, deleted flags and unrelated event',()=>{
  const input={task:'pairs',units:[{id:'1.1',people:['A','B'],text:'控制'}],people:['A','B','C'].map(id=>({id}))};
  const run=pairs=>checkPart('pairs',input,{pairs});
  run([pair]);run([]);
  for(const p of [{b:'A'},{b:'C'},{b:'D'},{refs:['1.2']},{extra:true}])assert.throws(()=>run([{...pair,...p}]));
  assert.throws(()=>run([pair,{...pair,a:'B',b:'A'}]));
});
test('F45 bounded independent axes with no implicit defaults',()=>{
  const input={task:'points',a:'A',b:'B',units:[{id:1,text:'控制'}]};
  const run=power=>checkPart('points',input,{intimacy:null,trust:score,power});
  run(null);run(score);run({...score,value:100});
  assert.throws(()=>checkPart('points',{...input,events:[{actor:'A',target:'C',refs:[1]}]},
    {intimacy:score,trust:null,power:null}));
  for(const p of [{value:101},{value:-1},{value:1.2},{refs:[]},{refs:[2]},{reason:''},{extra:true}])
    assert.throws(()=>run({...score,...p}));
});
test('F44–45 track ordered pair, skip unrelated windows and preserve zero versus null',async()=>{
  const work={files:[{path:'x',text:'甲乙。\n甲。\n甲乙。'}]};
  let count=0;
  const s=new Studio((stage,input)=>{
    const r=fixture(stage,input);
    if(stage==='segment')r.scenes=input.units.map(u=>({end:u.id,kind:'場景',boundary:'新場',reason:'測試'}));
    if(stage==='events'){
      const u=input.units[0],both=u.id!==2;
      r.mentions=(both?['A','B']:['A']).map((id,i)=>({id,ref:u.id,surface:i?'乙':'甲',role:null,knowledge:null,basis:'測試'}));
      Object.assign(r.events[0],{actor:'A',target:both?'B':null});
    }
    if(stage==='pairs')r.pairs=[pair];
    if(stage==='points'&&++count===1)r.power=score;
    return r;
  });
  s.setWorks([work]);await s.analyze(undefined,3);
  const book=s.research().books[0],p=book.parts.pairs[0];
  assert.equal(count,2);assert.equal(p.points.length,1);
  assert.equal(p.points[0].power.value,0);assert.equal(p.points[0].trust,null);
  assert.equal(p.points[0].window,1);
  const rows=await audit(3,work,book,()=>({status:'未判',reason:'控制'}));
  assert.ok(rows.some(r=>r.task.includes('F44'))&&rows.some(r=>r.task.includes('F45')));
});
