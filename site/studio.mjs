import { analyzeWork, comparisons, summarize } from './extraction.mjs';

// A transport batch limit, never a limit on how much source text is read.
const BATCH = 8000;
// Unambiguous one-character conversions from the original zh-Hant SAFE_MAP.
const simplified='赵学习让话进远运连别欢难轻亲选爷单据杀乔备岁闻杂证孙齐齿龙龟忧肤浅艳萧澜隶嫔辫钗阁见记设边头严显说还们权观认识护听讲读论变点热纸线组织众种钟适释丽梦检验应爱车门开关时现过这个来强轨恶实';
const traditional='趙學習讓話進遠運連別歡難輕親選爺單據殺喬備歲聞雜證孫齊齒龍龜憂膚淺艷蕭瀾隸嬪辮釵閣見記設邊頭嚴顯說還們權觀認識護聽講讀論變點熱紙線組織眾種鐘適釋麗夢檢驗應愛車門開關時現過這個來強軌惡實';
const safeMap=new Map([...simplified].map((ch,i)=>[ch,traditional[i]]));
function finalizeText(text) {
  return [...text].map(c=>safeMap.get(c)??c).join('');
}
function chapterMetrics(text) {
  const lines = text.split(/\r?\n/);
  const nonblank = lines.filter(x => x.trim());
  const chars = [...text.replace(/\s/gu,'')].length;
  const sentences = text.split(/[。！？；…]+/u).filter(x => x.trim()).length;
  const quotes = text.match(/「[^」]*」|“[^”]*”|"[^"\n]*"/gu) || [];
  // Original BG-modern scanner's indicative zh lexicon; not a semantic classification.
  const lex=['乳','胸','呻吟','呻','裸','高潮','濕','舔','咬','喘','蜜','私密','挺','硬','撫','摸','吻','舌','腿','腰','臀','潮','液','顫','慾','欲火','胴','湿','颤','抚'];
  const explicitDensity=1000*lex.reduce((n,w)=>n+text.split(w).length-1,0)/Math.max(1,chars);
  return { chars, nonemptyLines:nonblank.length, blankRatio:1-nonblank.length/lines.length,
    explicitDensity,sentenceLength:chars/Math.max(1,sentences), dialogueRatio:quotes.reduce((n,q)=>n+[...q.slice(1,-1).replace(/\s/gu,'')].length,0)/Math.max(1,chars) };
}
export function profile(work) {
  const sections = [], batches = [];
  let length = 0, lines = 0;
  for (const [i,file] of work.files.entries()) {
    const text = file.text;
    length += text.length;
    const boundaries = [0,...Array.from(text.matchAll(/^# .+/gm), m => m.index).filter(Boolean),text.length];
    for (let k=1;k<boundaries.length;k++) {
      const begin=boundaries[k-1], end=boundaries[k];
      const metrics=chapterMetrics(text.slice(begin,end));
      lines+=metrics.nonemptyLines;
      const section=sections.length+1;
      sections.push(metrics);
      for (let start=begin;start<end;) {
        let stop=Math.min(start+BATCH,end);
        if(stop<end && /[\uD800-\uDBFF]/.test(text[stop-1])) stop--;
        batches.push({file:i+1,section,start,end:stop,text:text.slice(start,stop)});
        start=stop;
      }
    }
  }
  return { metrics:{files:work.files.length,textUnits:length,nonemptyLines:lines}, sections,batches };
}

export function anchors(sources) {
  const rows=sources.flatMap(s=>s.sections);
  const result={works:sources.length,sections:rows.length,byWork:sources.map((s,i)=>{
    const hot=s.sections.map((r,n)=>r.explicitDensity>=8?n+1:0).filter(Boolean);
    return {work:i+1,sections:s.sections.length,hotFraction:hot.length/s.sections.length,
      firstHotPosition:hot.length?hot[0]/s.sections.length:null};
  })};
  for(const key of ['chars','sentenceLength','dialogueRatio','blankRatio','explicitDensity']) {
    const sorted=rows.map(r=>r[key]).sort((a,b)=>a-b), m=Math.floor(sorted.length/2);
    result[key]={min:sorted[0],median:sorted.length%2?sorted[m]:(sorted[m-1]+sorted[m])/2,max:sorted.at(-1)};
  }
  return result;
}
export class Studio {
  constructor(call) { this.call = call; this.priorNames=new Set(); this.priorPlans=[]; this.reset(); }
  reset() { this.sources = []; this.groups=null; this.reference=null; this.guide = null; this.plan = null; this.chapters = []; this.pending = null; this.correction=''; this.rewrites=0; }
  setWorks(works) {
    const cache = new Map(this.sources.map(s => [s.work, s]));
    this.reset();
    this.sources = works.map(work => cache.get(work) || {work, ...profile(work), cuts:[], analysis:null});
  }
  get analyzed() { return this.groups!==null && this.groups.every(g=>g.done); }
  research() {
    return {schema:'novel-extraction@1', complete:this.analyzed,
      books:this.sources.map(s=>({name:s.work.name,files:s.work.files.map(f=>f.path),
        cuts:s.cuts,windows:s.windows?.map(({scene,batch,boundary,reason,units,style,description})=>({
          scene,batch,boundary,reason,style,description,units:units.map(({id,file,section,start,end})=>({id,file,section,start,end}))
        }))})),groups:this.groups};
  }
  async analyze(progress = () => {}) {
    if (!this.sources.length) throw Error('請先加入作品。');
    for (const [i,s] of this.sources.entries()) {
      if (!s.analysis) await analyzeWork(s,this.call,msg=>progress('第 '+(i+1)+'/'+this.sources.length+' 部 · '+msg));
    }
    this.reference ??= anchors(this.sources);
    this.groups ??= comparisons(this.sources);
    this.guide ??= await summarize(this.groups,this.call,progress);
  }
  async outline(count) {
    if (!this.guide || this.plan || !Number.isInteger(count) || count < 1 || count > 30) throw Error('請先完成參考分析，並選擇 1–30 章。');
    const excluded=[...this.priorNames,...this.sources.map(s=>s.work.name).filter(Boolean)];
    const plan=await this.call('outline',{guidance:this.guide.guidance,limits:this.guide.limits,parts:this.guide.parts,anchors:this.reference,excluded,count});
    if(new Set([plan.title,...plan.characters]).size!==1+plan.characters.length ||
       [plan.title,...plan.characters].some(n=>excluded.includes(n) || this.sources.some(s=>s.work.files.some(f=>f.text.includes(n))))) {
      throw Error('書名或角色名與參考作品／本輪前作重複；請重新產生總綱。');
    }
    const sources=this.sources.map(s=>({...s.analysis,events:s.windows.map(w=>w.reason)}));
    const review=await this.call('review',{plan,sources,parts:this.guide.parts,prior:this.priorPlans});
    if(!review.pass)throw Error(`總綱核對未通過：${review.reason}`);
    this.plan=plan;
    this.priorPlans.push({title:plan.title,bible:plan.bible});
    for(const n of [plan.title,...plan.characters])this.priorNames.add(n);
  }
  async next() {
    const number = this.chapters.length + 1;
    if (!this.plan || number > this.plan.chapters.length) throw Error('目前沒有待寫章節。');
    const previous = this.chapters.at(-1)?.memory || '';
    this.pending ??= await this.call('chapter', { guidance:this.guide.guidance, plan:this.plan, number, recent:this.chapters.slice(-5).map(c => c.body), memory:previous, correction:this.correction });
    this.pending.body=finalizeText(this.pending.body);
    if([...this.pending.body.trim()].length<500) { this.pending=null; this.correction='正文不足 500 字，請依本章事件重新寫作。'; throw Error('正文不足 500 字，本章未提交。'); }
    const {memory,directions} = await this.call('memory', { body:this.pending.body, previous });
    const expected=this.plan.relations[number-1];
    if(expected.some((v,i)=>v!=='持平' && directions[i]!=='持平' && v!==directions[i])) {
      this.pending=null;
      this.correction=`前版正文的關係方向為 ${directions.join('／')}，和本章計畫 ${expected.join('／')} 衝突。依本章事件重寫，記憶仍從前一章接續。`;
      if(this.rewrites<3) { this.rewrites++; return this.next(); }
      this.rewrites=0;
      throw Error('重寫後關係方向仍與總綱衝突，本章未提交。');
    }
    const metric=chapterMetrics(this.pending.body), reference=this.reference;
    const deviations=Object.keys(metric).filter(k=>reference[k] && (metric[k]<reference[k].min || metric[k]>reference[k].max));
    this.chapters.push({ number, title:this.plan.chapters[number-1], body:this.pending.body, memory:finalizeText(memory),directions,deviations });
    this.pending = null;
    this.rewrites=0;
    this.correction='';
  }
}
