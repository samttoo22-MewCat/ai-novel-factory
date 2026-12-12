import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createSiteServer } from '../server.mjs';
import { Studio, profile } from '../site/studio.mjs';

test('samples span files without treating every file as a separate work', () => {
  const p = profile({files:['頭','中','尾'].map(t => ({text:t.repeat(2000)}))});
  assert.deepEqual(p.samples.map(s => s.file), [1,2,3]);
  assert.equal(p.metrics.textUnits,6000);
  assert.ok(p.samples.every(s => s.text.length === 1200));
});

test('reference → extraction → synthesis → original outline → chapter → memory; retry keeps draft', async t => {
  const calls = []; let memoryFails = true;
  const mock = async (_, req) => {
    const [{content:system},{content:raw}] = JSON.parse(req.body).messages;
    const input = JSON.parse(raw);
    calls.push(input);
    let out;
    if (input.samples) out = {techniques:`觀察：${input.samples[0].text}`,limits:'單段'};
    else if (input.analyses) out = {guidance:input.analyses.map(a=>a.techniques).join('、'), limits:'合成測試'};
    else if (input.count) out = {title:'新故事',bible:'原創人物',chapters:['初遇','回答']};
    else if (input.number) out = {body:`第 ${input.number} 章正文`};
    else if (memoryFails) { memoryFails=false; return new Response('{}',{status:503}); }
    else out={memory:`已核對 ${input.body}`};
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
  await studio.analyze(); await studio.outline(2);
  assert.match(calls.find(c=>c.count).guidance,/霧.*燈/);
  await assert.rejects(studio.next(),/503/);
  assert.equal(studio.chapters.length,0);
  await studio.next(); await studio.next();
  assert.equal(calls.filter(c=>c.number===1).length,1);
  const second=calls.find(c=>c.number===2);
  assert.equal(second.memory,'已核對 第 1 章正文'); assert.deepEqual(second.recent,['第 1 章正文']);
  await assert.rejects(studio.next(),/沒有待寫/);
  studio.setWorks(works.slice(0,1)); await studio.analyze();
  assert.equal(studio.plan,null); assert.equal(studio.chapters.length,0);
  assert.equal(calls.filter(c=>c.samples).length,2);
  assert.doesNotMatch(studio.guide.guidance,/燈/);
});
