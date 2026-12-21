import { analyzeWork, comparisons, summarize } from './extraction.mjs';

import {profile, chapterMetrics, finalizeText, prepare} from './corpus.mjs';
export {profile};

export function anchors(sources) {
  const rows=sources.flatMap(s=>s.sections);
  const result={works:sources.length,sections:rows.length,byWork:sources.map((s,i)=>{
    const hot=s.sections.map((r,n)=>r.explicitDensity>=8?n+1:0).filter(Boolean);
    return {work:s.meta?.id??i+1,sections:s.sections.length,hotFraction:hot.length/s.sections.length,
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
  reset() { this.intent=''; this.corpus=null; this.active=[]; this.sources = []; this.groups=null; this.reference=null; this.guide = null; this.plan = null; this.chapters = []; this.pending = null; this.correction=''; this.rewrites=0; }
  setWorks(works,target=[]) {
    this.target=target;
    const cache = new Map(this.sources.map(s => [s.work, s]));
    this.reset();
    this.sources = works.map(work => {
      const key=JSON.stringify([work.language,work.coverage,work.status,work.wall,work.expected]);
      const old=cache.get(work);
      if(old?.key===key)return old;
      return {work,key,...profile(work),cuts:[],analysis:null};
    });
  }
  get analyzed() { return this.groups!==null && this.groups.every(g=>g.done); }
  research() {
    return {schema:'novel-extraction@3',corpus:this.corpus, complete:this.analyzed,
      layers:{first:this.active.length>0&&this.active.every(s=>!!s.windows),
        third:this.active.length>0&&this.active.every(s=>!!s.parts),
        second:this.active.length>0&&this.active.every(s=>!!s.book)},
      books:this.sources.map(s=>s.meta?.excluded?{name:s.work.name,meta:s.meta}:({name:s.work.name,meta:s.meta,sections:s.sections,metrics:s.metrics,scan:s.scan,book:s.book,parts:s.parts,files:s.work.files.map(f=>f.path),
        cuts:s.cuts,windows:s.windows?.map(({kind,scene,batch,boundary,reason,units,style,description,parts})=>({
          kind,scene,batch,boundary,reason,style,description,parts,units:units.map(({id,file,line,section,start,end})=>({id,file,line,section,start,end}))
        }))})),groups:this.groups};
  }
  async analyze(progress = () => {},through=5) {
    if (!this.sources.length) throw Error('請先加入作品。');
    this.corpus??=await prepare(this.sources,this.target);
    this.active=this.sources.filter(s=>!s.meta.excluded);
    if(!through)return;
    if(!this.active.length)throw Error('沒有題材符合的作品');
    for (const [i,s] of this.active.entries()) {
      if (!s.analysis) await analyzeWork(s,this.call,msg=>progress('第 '+(i+1)+'/'+this.active.length+' 部 · '+msg),through);
    }
    if(through<4)return;
    this.reference ??= anchors(this.active);
    this.groups ??= comparisons(this.active);
    this.guide ??= await summarize(this.groups,this.call,progress);
  }
  async outline(count,intent='') {
    intent=intent.trim();
    if ((!intent&&!this.guide) || this.plan || !Number.isInteger(count) || count < 1 || count > 30) throw Error('請先填寫創作需求或完成參考分析，並選擇 1–30 章。');
    const excluded=[...this.priorNames,...this.sources.map(s=>s.work.name).filter(Boolean)];
    const {guidance='',parts='',limits=''}=this.guide||{};
    const plan=await this.call('outline',{intent,guidance,limits,parts,excluded,count});
    if(new Set([plan.title,...plan.characters]).size!==1+plan.characters.length ||
       [plan.title,...plan.characters].some(n=>excluded.includes(n) || this.sources.some(s=>s.work.files.some(f=>f.text.includes(n))))) {
      throw Error('書名或角色名與參考作品／本輪前作重複；請重新產生總綱。');
    }
    const sources=this.active.map(s=>({...s.analysis,events:s.windows.map(w=>w.reason)}));
    const review=await this.call('review',{intent,plan,sources,parts,prior:this.priorPlans});
    if(!review.pass)throw Error(`總綱核對未通過：${review.reason}`);
    this.intent=intent;
    this.plan=plan;
    this.priorPlans.push({title:plan.title,bible:plan.bible});
    for(const n of [plan.title,...plan.characters])this.priorNames.add(n);
  }
  async next() {
    const number = this.chapters.length + 1;
    if (!this.plan || number > this.plan.chapters.length) throw Error('目前沒有待寫章節。');
    const previous = this.chapters.at(-1)?.memory || '';
    this.pending ??= await this.call('chapter', { intent:this.intent, guidance:this.guide?.guidance||'', parts:this.guide?.parts||'', plan:this.plan, number, recent:this.chapters.slice(-5).map(c => c.body), memory:previous, correction:this.correction });
    this.pending.body=finalizeText(this.pending.body);
    if(!this.intent && [...this.pending.body.trim()].length<500) { this.pending=null; this.correction='正文不足 500 字，請依本章事件重新寫作。'; throw Error('正文不足 500 字，本章未提交。'); }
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
    const deviations=Object.keys(metric).filter(k=>reference?.[k] && (metric[k]<reference[k].min || metric[k]>reference[k].max));
    this.chapters.push({ number, title:this.plan.chapters[number-1], body:this.pending.body, memory:finalizeText(memory),directions,deviations });
    this.pending = null;
    this.rewrites=0;
    this.correction='';
  }
}
