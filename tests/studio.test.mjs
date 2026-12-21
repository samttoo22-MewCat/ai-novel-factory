import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createSiteServer } from '../server.mjs';
import { Studio, profile } from '../site/studio.mjs';
import {generate} from '../creative.mjs';
import {fixture} from './fixtures.mjs';

test('outline accepts no quotas and validates chapter and relationship arrays for every chapter',async()=>{
  const model={title:'書',bible:'綱',characters:['人'],chapters:[],relations:[['漲','跌','持平']]};
  const run=()=>generate('outline',{count:1},{NOVEL_API_BASE:'http://example.invalid',NOVEL_MODEL:'mock'},
    async()=>Response.json({choices:[{message:{content:JSON.stringify(model)}}]}));
  await assert.rejects(run(),/必要欄位/);
  model.chapters=['第一章'];
  assert.ok(!('quotas' in await run()));
  model.relations=[['漲','不明','持平']];
  await assert.rejects(run(),/必要欄位/);
});

test('persistent direction conflict stops after three rewrites; a short draft never enters memory', async()=>{
  let writes=0,reads=0;
  const studio=new Studio(async stage=>{
    if(stage==='chapter') { writes++;return {body:'字'.repeat(writes===1?499:500)}; }
    assert.equal(stage,'memory');reads++;return {memory:'已抽取',directions:['跌','跌','跌']};
  });
  studio.setWorks([{files:[{text:'參考書'}]}]);
  studio.guide={guidance:'規律'};studio.plan={chapters:['第一章'],relations:[['漲','持平','持平']]};
  await assert.rejects(studio.next(),/不足/);assert.equal(reads,0);
  await assert.rejects(studio.next(),/仍與總綱衝突/);
  assert.equal(reads,4);assert.equal(studio.chapters.length,0);
});

test('full input reaches extraction in order, including interior chapters and the last character; retry resumes', async () => {
  const texts=['前'.repeat(7999)+'🌲中段記號'+ '末'.repeat(9400), '# 一\n段一\n# 二\n段二\n'];
  const work={files:texts.map(text=>({text}))};
  const p=profile(work);
  assert.equal(p.sections.length,3);
  const seen=[];let fail=true;
  const studio=new Studio(async(stage,input)=>{
    if (stage==='segment') {
      if(seen.length===1&&fail){fail=false;throw Error('暫停');}
      seen.push(...input.units);
    }
    return fixture(stage,input);
  });
  studio.setWorks([work]); await assert.rejects(studio.analyze(),/暫停/);
  assert.equal(studio.guide,null);
  await studio.analyze();
  texts.forEach((text,i)=>assert.equal(seen.filter(b=>b.file===i+1).map(b=>b.text).join(''),text));
  assert.ok(seen.every(b=>b.text.isWellFormed()));
});

test('intent alone works without a library and is kept out of source analysis and memory',async()=>{
  const intent='短篇，自由選擇節奏';
  const stages=[];
  const studio=new Studio((stage,input)=>{
    stages.push(stage);
    if(stage==='memory'){
      assert.ok(!('intent' in input));
      return {memory:'測試',directions:['持平','持平','持平']};
    }
    assert.equal(input.intent,intent);
    assert.ok(!('anchors' in input));
    if(stage==='outline')return {title:'測試',characters:['甲'],bible:'控制',chapters:['一'],relations:[['持平','持平','持平']]};
    if(stage==='review')return {pass:true};
    if(stage==='chapter')return {body:'字'};
    assert.fail(stage);
  });
  await assert.rejects(studio.outline(1,'  '),/創作需求/);
  await studio.outline(1,intent);
  await studio.next();
  assert.deepEqual(stages,['outline','review','chapter','memory']);
  assert.deepEqual(studio.chapters[0].deviations,[]);
  assert.ok(!JSON.stringify(studio.research()).includes(intent));
});

test('reference → extraction → synthesis → original outline → chapter → memory; retry keeps draft', async t => {
  const calls = []; let memoryFails = true, reviewFails=true, wrongDirection=true;
  const mock = async (_, req) => {
    assert.deepEqual(JSON.parse(req.body).response_format,{type:'json_object'});
    const [{content:system},{content:raw}] = JSON.parse(req.body).messages;
    const input = JSON.parse(raw);
    calls.push(input);
    let out;
    if(input.task)out=fixture(input.task,input);
    else if ('first' in input) out=fixture('segment',input);
    else if (input.units) out=fixture(input.style?'describe':'style',input);
    else if (input.records) out=fixture('compare',input);
    else if (input.candidates) out=fixture('distill',input);
    else if (input.count) out = {title:'新故事',characters:['新角色'],bible:'原創人物',chapters:['初遇','回答'],relations:[['漲','漲','持平'],['持平','持平','持平']]};
    else if (input.prior) {out={pass:!reviewFails,reason:'核對骨架'};reviewFails=false;}
    else if (input.number) out = {body:`第 ${input.number} 章正文`+'字'.repeat(500)};
    else if (memoryFails) { memoryFails=false; return new Response('{}',{status:503}); }
    else {out={memory:`已核對 ${input.body}`,directions:[wrongDirection?'跌':'漲','漲','持平']};wrongDirection=false;}
    assert.ok(system.includes('JSON'));
    return Response.json({choices:[{message:{content:JSON.stringify(out)}}]});
  };
  const server=createSiteServer({env:{NOVEL_API_BASE:'http://example.invalid/v1',NOVEL_MODEL:'fixture'},transport:mock}).listen(0,'127.0.0.1');
  t.after(()=>server.close()); await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const studio = new Studio(async(stage,input)=>{
    const r=await fetch(base+'/api/studio',{method:'POST', headers:{'Content-Type':'application/json'},body:JSON.stringify({stage,input})});
    const data=await r.json(); if (!r.ok) throw Error(data.error); return data;
  });
  const works=['霧','燈'].map(text=>({files:[{path:'1.txt',text}]}));
  studio.setWorks(works);
  await studio.analyze(); await assert.rejects(studio.outline(2),/核對未通過/);
  assert.equal(studio.plan,null); await studio.outline(2,'舒緩，避免衝突');
  assert.deepEqual(calls.find(c=>c.records).records.map(r=>r.work),[1,2]);
  assert.match(calls.find(c=>c.count).guidance,/語氣.*延後回答/);
  assert.doesNotMatch(calls.find(c=>c.count).guidance,/霧|燈|refs/);
  assert.equal(studio.reference.chars.median,1);
  assert.ok(!('anchors' in calls.find(c=>c.count)));
  assert.match(calls.find(c=>c.count).parts,/R1 .*視角/);
  await assert.rejects(studio.next(),/503/);
  assert.equal(studio.chapters.length,0);
  assert.equal(calls.filter(c=>c.number===1).length,1);
  await studio.next(); await studio.next();
  assert.equal(calls.filter(c=>c.number===1).length,2);
  assert.match(calls.filter(c=>c.number===1)[1].correction,/衝突/);
  assert.ok(calls.filter(c=>c.number||c.prior||c.count).slice(2).every(c=>c.intent==='舒緩，避免衝突'));
  const second=calls.find(c=>c.number===2);
  assert.equal(second.memory,'已核對 '+studio.chapters[0].body); assert.deepEqual(second.recent,[studio.chapters[0].body]);
  await assert.rejects(studio.next(),/沒有待寫/);
  studio.setWorks(works.slice(0,1)); await studio.analyze();
  assert.equal(studio.plan,null); assert.equal(studio.chapters.length,0);
  assert.equal(calls.filter(c=>'first' in c).length,2);
  assert.equal(studio.groups[0].records.length,1);
  assert.doesNotMatch(studio.guide.guidance,/燈/);
});
