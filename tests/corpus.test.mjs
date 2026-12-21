import {test} from 'node:test';
import assert from 'node:assert/strict';
import {profile} from '../site/studio.mjs';
import {prepare,verifyCorpus} from '../site/corpus.mjs';
import {segmentInput,sceneWindows} from '../site/extraction.mjs';
const book=(text,meta={})=>{
  const work={files:[{path:'a.txt',text}],...meta};
  return {work,...profile(work)};
};
test('F01–03 coverage, versions and duplicate votes',async()=>{
  const a=book('第1章 開始\n甲\n第3章 結束\n乙',{bookId:'x',coverage:'全文',version:'A',platform:'站'});
  const b=book(a.work.files[0].text,{bookId:'y'});
  const c=book('另一版本',{bookId:'x',platform:'站'});
  const report=await prepare([a,b,c]);
  assert.deepEqual(report.selected,[1]);
  assert.equal(report.manifest[0].complete,false);
  assert.deepEqual(report.manifest[0].missing,[2]);
  assert.equal(report.manifest[1].excluded,'正文重複');
  assert.equal(report.manifest[2].excluded,'同書異版');
  assert.equal(report.manifest[0].version,'A');
  assert.equal(report.manifest[0].author,null);
});
test('F04–06 sentence boundaries, non-scenes, CRLF, gap and file offsets',()=>{
  const text='甲。乙！\r\n🌲丙。';
  const s=book(text);
  const {units}=segmentInput(s,0);
  assert.equal(units.map(u=>u.text).join(''),text);
  assert.equal(units[1].line,1);
  assert.equal(units.at(-1).line,2);
  assert.equal(units.at(-1).start,text.indexOf('🌲'));
  const windows=sceneWindows(s,[{scenes:[{kind:'非場景',end:1,boundary:'新場',reason:'概述'},
    {kind:'場景',end:units.length,boundary:'新場',reason:'時間變化'}]}]);
  assert.equal(windows[0].kind,'非場景');
  assert.equal(s.sections[0].chapter,null);
  assert.ok(verifyCorpus(s));
  s.batches[0].end--;
  assert.throws(()=>verifyCorpus(s));
});
test('F07–12 script audit, lexical contrast, register, length and density',async()=>{
  const s=book('「你突然学习。」\n夜色。夜色。夜色。🐈\nEnglish text. 吻。',{language:'zh-Hant'});
  const r=await prepare([s,book('海洋和天空。')]);
  assert.ok(s.scan.changes.some(c=>c.from==='学'&&c.to==='學'));
  assert.ok(s.scan.scripts.Latin>0);
  assert.match(s.work.files[0].text,/学/);
  assert.ok(s.scan.terms.some(t=>t.tfidf>0));
  assert.ok(s.scan.pairs.length && s.scan.diversity.ttr>0);
  const m=s.sections[0];
  assert.equal(m.dialogueLines,1);
  assert.ok(m.lengths.length>3 && m.speech.pronouns['你']===1);
  assert.ok(m.speech.fatigue['突然']===1);
  assert.ok(m.explicitDensity>0 && r.manifest[0].hash);
});
test('F13–14 ordered curves, exact tags, logged relaxation and no false match',async()=>{
  const a=book('# A\n夜。\n# B\n風來了。\n# C\n光。',{tags:['甲','乙']});
  const b=book('書',{tags:['乙']});
  assert.deepEqual((await prepare([a,b],['甲','乙'])).selected,[1]);
  assert.equal(a.scan.curves.chars.values.length,3);
  assert.equal(a.scan.curves.chars.shape.length,3);
  assert.equal((await prepare([a,b],['丙','乙'])).selection,'任一命中');
  assert.deepEqual((await prepare([a,b],['丙'])).selected,[]);
});

test('F03–09 filename chapter, missing tail, window separation, exact TF-IDF and long sentence',async()=>{
  const work={files:[{path:'ch_01.txt',text:'cloud cloud wind.'}],language:'en',status:'完結',coverage:'全文',expected:3};
  const s={work,...profile(work)},other=book('wind.');
  await prepare([s,other]);
  assert.deepEqual(s.meta.missing,[2,3]);
  assert.equal(s.meta.complete,false);
  assert.equal(s.scan.terms.find(t=>t.term==='cloud').tfidf,2/3*Math.log(2));
  const long=book('One two three. '.repeat(1800));
  assert.ok(long.sections.length>1&&long.sections.every(c=>!c.chapter));
  assert.ok(verifyCorpus(long));
  const echo=book('same',{bookId:'B'}),version=book('changed',{bookId:'B'});
  assert.deepEqual((await prepare([book('same'),echo,version])).selected,[1]);
});
