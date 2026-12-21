import test from 'node:test';
import assert from 'node:assert/strict';
import { profile, Studio } from '../site/studio.mjs';
import { segmentInput, check, sceneWindows, styleKeys, descriptionKeys } from '../site/extraction.mjs';
import { findings, fixture } from './fixtures.mjs';

const windowInput = {units:[{id:3,text:'觀察段'}]};
const sample = {axis:'語氣', records:[1,2,3].map(id=>({id,work:id,tags:["甲"],author:id===3?'乙':'甲',status:'有據'}))};
const candidate = {scope:'類型',support:[1,3],counter:[2],finding:'話語轉折',sameContext:'相似情境有不同回應',sameForm:'未找到'};
test('L4 scopes claims by work and author and checks both directions of counterevidence',()=>{
  const compare = changes=>check('compare',sample,{claims:[{...candidate,...changes}],limits:'範圍有限'});
  assert.equal(compare({}).claims[0].scope,'類型');
  assert.throws(()=>check('compare',{records:sample.records.map(r=>({...r,tags:[]}))},{claims:[candidate],limits:'限制'}));
  for (const changes of [{support:[1]},{support:[1,2],counter:[]},{counter:[4]},{counter:[3]},{sameForm:''},{scope:'作者'}])
    assert.throws(()=>compare(changes));
  assert.equal(compare({scope:'作者',support:[1,2],counter:[]}).claims[0].scope,'作者');
  assert.equal(compare({scope:'待驗',support:[1],counter:[]}).claims[0].scope,'待驗');
});

test('L5 checks one complete rule per eligible claim and strips private metadata',()=>{
  const input={candidates:[{id:1,scope:'情境'}]};
  const rule={id:1,condition:'回應未明時',choice:'延後揭露',reason:'保留資訊差',effect:'可能引發疑問',exception:'資訊已明',pending:'視角待驗'};
  const run=rules=>check('distill',input,{rules}).rules;
  assert.deepEqual(run([{...rule,refs:[5],quote:'來源'}]),[rule]);
  for (const rules of [[],[rule,rule],[{...rule,id:2}],[{...rule,exception:''}],[{...rule,choice:'必須每段寫3句'}]])
    assert.throws(()=>run(rules));
});
test('L2 requires seven axes and grounded observations, permits stable voice', () => {
  const output=findings(styleKeys,3);
  assert.equal(Object.keys(check('style',windowInput,output)).length,7);
  assert.throws(()=>check('style',windowInput,{...output,語氣:null}));
  output.語氣.refs=[2];
  assert.throws(()=>check('style',windowInput,output));
  output.語氣={status:'未判',reason:'發話者不明'};
  assert.equal(check('style',windowInput,output).語氣.status,'未判');
});

test('L3 supports co-occurrence and distinguishes absent, omitted and unknown', () => {
  const output=findings(descriptionKeys,3);
  assert.equal(Object.keys(check('describe',windowInput,output)).length,3);
  delete output.感情.details.感受者;
  assert.throws(()=>check('describe',windowInput,output));
  delete output.感情;
  assert.throws(()=>check('describe',windowInput,output));
  output.感情={status:'未見',reason:'僅見動作'};
  output.親密={status:'未判',reason:'欠缺對方反應'};
  assert.equal(check('describe',windowInput,output).感情.status,'未見');
  output.感情.refs=[3];
  assert.throws(()=>check('describe',windowInput,output));
  assert.throws(()=>check('describe',windowInput,{techniques:'只有對話',limits:'未知'}));
});

test('L1 preserves offsets, Unicode, continuation and rejects incomplete partitions', () => {
  const text = '一行\r\n' + '長'.repeat(7994) + '🌲後文\n# 下一章\n續';
  const source = profile({files:[{text}]});
  const cuts = source.batches.map((_, i) => {
    const input = segmentInput(source, i);
    for (const u of input.units) {
      assert.equal(text.slice(u.start,u.end), u.text);
      assert.ok(u.text.isWellFormed());
    }
    const end = input.units.at(-1).id;
    const scene = {kind:'場景',end, boundary:i?'延續':'新場', reason:'同一行動'};
    const result = {scenes:[scene]};
    assert.throws(()=>check('segment',input,{scenes:[{...scene,end:end+1}]}));
    assert.throws(()=>check('segment',input,{scenes:[scene,scene]}));
    if (!i) assert.throws(()=>check('segment',input,{scenes:[{...scene,boundary:'延續'}]}));
    return check('segment',input,result);
  });
  const windows = sceneWindows(source,cuts);
  assert.equal(new Set(windows.map(w=>w.scene)).size,1);
  assert.equal(windows.flatMap(w=>w.units).map(u=>u.text).join(''),text);
  assert.ok(windows[0].after && windows[1].before);
});

test('analysis stops at delivery, retries only the failed layer and omits raw text from the export', async()=>{
  const calls=[];
  let fail=true;
  const studio=new Studio(async(stage,input)=>{
    calls.push(stage);
    const out=fixture(stage,input);
    if (stage==='describe' && fail) {fail=false;delete out.親密;}
    return out;
  });
  studio.setWorks([{files:[{path:'book.txt',text:'私有段落不可出現在匯出結果'}]}]);
  await assert.rejects(studio.analyze(),/describe/);
  assert.equal(studio.research().complete,false);
  await studio.analyze();
  const report=studio.research();
  assert.deepEqual(calls.slice(0,7),['segment','style','events','chapterCard','book','describe','describe']);
  assert.equal(report.complete,true);
  assert.equal(report.groups.length,20);
  assert.equal(report.books[0].windows[0].units[0].start,0);
  assert.doesNotMatch(JSON.stringify(report),/私有段落/);
  assert.equal(studio.plan,null);
  assert.deepEqual(studio.chapters,[]);
  assert.equal(calls.at(-1),'distill');
});

test('L4 unknown authors cannot imply genre and L5 withholds personal or inconclusive findings',async()=>{
  const unknown={...sample,records:sample.records.map(r=>({...r,author:null}))};
  assert.throws(()=>check('compare',unknown,{claims:[candidate],limits:'未知'}));
  const studio=new Studio(async(stage,input)=>{
    assert.notEqual(stage,'distill');
    const out=fixture(stage,input);
    if (stage==='compare') out.claims[0].scope='人物';
    return out;
  });
  studio.setWorks([{files:[{text:'片段'}]}]);
  await studio.analyze();
  assert.equal(studio.guide,null);
  assert.ok(studio.analyzed);
});

test('L1 uncertain scene boundaries remain distinct and L3 all absent can abstain',async()=>{
  const studio=new Studio(async(stage,input)=>{
    if(stage==='segment')return {scenes:[{kind:'場景',end:1,boundary:'新場',reason:'開始'},{kind:'場景',end:2,boundary:'未定',reason:'時間不明'}]};
    if(input.task)return fixture(stage,input);
    assert.ok(['style','describe'].includes(stage));
    return Object.fromEntries((stage==='style'?styleKeys:descriptionKeys).map(k=>[k,{status:'未見',reason:'未觀察到'}]));
  });
  studio.setWorks([{files:[{text:'甲\n乙'}]}]);
  await studio.analyze();
  assert.deepEqual(studio.sources[0].windows.map(w=>w.scene),[1,2]);
  assert.equal(studio.guide,null);
  assert.ok(studio.analyzed);
});
