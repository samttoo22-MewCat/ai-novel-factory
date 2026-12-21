// Unambiguous one-character conversions from the original zh-Hant SAFE_MAP.
const simplified='赵学习让话进远运连别欢难轻亲选爷单据杀乔备岁闻杂证孙齐齿龙龟忧肤浅艳萧澜隶嫔辫钗阁见记设边头严显说还们权观认识护听讲读论变点热纸线组织众种钟适释丽梦检验应爱车门开关时现过这个来强轨恶实';
const traditional='趙學習讓話進遠運連別歡難輕親選爺單據殺喬備歲聞雜證孫齊齒龍龜憂膚淺艷蕭瀾隸嬪辮釵閣見記設邊頭嚴顯說還們權觀認識護聽講讀論變點熱紙線組織眾種鐘適釋麗夢檢驗應愛車門開關時現過這個來強軌惡實';
const safeMap=new Map([...simplified].map((ch,i)=>[ch,traditional[i]]));
export function finalizeText(text) {
  return [...text].map(c=>safeMap.get(c)??c).join('');
}
const lex=['乳','胸','呻吟','呻','裸','高潮','濕','舔','咬','喘','蜜','私密','挺','硬','撫','摸','吻','舌','腿','腰','臀','潮','液','顫','慾','欲火','胴','湿','颤','抚'];

const stop = new Set('的 了 是 在 和 有 也 就 都 一 個 與 著 the a an of to in is was and or'.split(' '));
const pronouns='他 她 我 你 妳 它 他們 她們 we he she they you i'.split(' ');
const titles='先生 小姐 太太 老師 教授 醫生 mr mrs ms dr sir'.split(' ');
const fatigue='突然 忽然 猛然 竟然 居然 漸漸 逐漸 依舊 仍然 默默 微微 露出 陷入 湧起 泛起 浮現 充斥 然而 不過 於是 隨即 緊接著 與此同時 瞳孔一縮 身體一僵 倒吸一口涼氣 呼吸一滯 彷彿 宛如 好像 似乎 suddenly just really'.split(' ');
const size = s=>[...s.replace(/\s/gu,'')].length;
const mean=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);
const ratio=(a,b)=>b ? a/b : 0;
const sorted=a=>[...a].sort((a,b)=>a-b);
function percentile(a,p) {
  if (!a.length) return null;
  const x=(a.length-1)*p;
  return a[Math.floor(x)]+(x%1)*(a[Math.ceil(x)]-a[Math.floor(x)]);
}
function register(s) {
  const lower=finalizeText(s).toLowerCase();
  const count=terms=>Object.fromEntries(terms.map(w=>[w,/^[a-z]+$/.test(w)
    ? (lower.match(new RegExp('\\b'+w+'\\b','g'))||[]).length : lower.split(w).length-1]).filter(([,n])=>n));
  return {chars:size(s),pronouns:count(pronouns),titles:count(titles),fatigue:count(fatigue)};
}
const quotes=/「[^」]*」|『[^』]*』|“[^”]*”|"[^"\n]*"|«[^»]*»/gu;
const languageOf=s=>/\p{Script=Han}/u.test(s)?'zh-Hant':'en';
const segmenters=new Map();
function segments(s,language,granularity) {
  const key=language+granularity;
  if(!segmenters.has(key)) segmenters.set(key,new Intl.Segmenter(language,{granularity}));
  return segmenters.get(key).segment(s);
}
export function sentences(s,language) {
  return Array.from(segments(s,language,'sentence'),x=>x.segment);
}
function words(s,language) {
  const result=[];
  for(const x of segments(s,language,'word'))if(x.isWordLike)result.push(x.segment.toLowerCase());
  return result;
}
export function chapterMetrics(s,language=languageOf(s)) {
  const lines=s.split(/\r\n?|\n/), nonblank=lines.filter(l=>l.trim());
  const chars=size(s), cjk=/^(zh|ja)/.test(language);
  const lengths=sentences(s,language).map(x=>cjk?size(x):words(x,language).length).filter(Boolean);
  const dialogue=(s.match(quotes)||[]).map(q=>q.slice(1,-1)).join('\n');
  const dialogueLines=nonblank.filter(l=>l.match(quotes)).length;
  const hits=lex.reduce((n,w)=>n+s.split(w).length-1,0);
  return {chars, lines:lines.length,nonemptyLines:nonblank.length,blankRatio:1-nonblank.length/lines.length,
    explicitHits:hits,explicitDensity:1000*ratio(hits,chars),lengths,lengthUnit:cjk?'字':'詞',
    sentenceLength:mean(lengths),shortShare:ratio(lengths.filter(n=>n<=(cjk?15:6)).length,lengths.length),
    longShare:ratio(lengths.filter(n=>n>(cjk?25:18)).length,lengths.length),
    dialogueLines,dialogueLineRatio:ratio(dialogueLines,nonblank.length),dialogueRatio:ratio(size(dialogue),chars),
    speech:register(dialogue),narration:register(s.replace(quotes,' '))};
}

function ordinal(label) {
  const raw=label.match(/^(?:第\s*|chapter\s+)?([0-9零〇一二三四五六七八九十百千]+)(?=\s|[章回節.：:]|$)/i)?.[1];
  if(!raw) return null;
  if(/^\d+$/.test(raw)) return Number(raw);
  let total=0,n=0;
  for(const ch of raw) {
    const unit={十:10,百:100,千:1000}[ch];
    if(unit){total+=(n||1)*unit;n=0;}
    else n=n*10+'零一二三四五六七八九'.indexOf(ch==='〇'?'零':ch);
  }
  return total+n;
}
function ranges(text,language,path) {
  const headers=[...text.matchAll(/^(?:#{1,3}[ \t]+[^\r\n]+|第[一二三四五六七八九十百千零〇\d]+[章回節][^\r\n]*|chapter[ \t]+\d+[^\r\n]*)/gmi)];
  if(headers.length) {
    if(headers[0].index)headers.unshift({index:0,0:''});
    return headers.map((h,i)=>({start:h.index,end:headers[i+1]?.index??text.length,
      kind:h[0]?'章':'前置',number:ordinal(h[0].replace(/^#+\s*/,''))}));
  }
  const fileChapter=path?.split('/').at(-1)?.match(/^(?:ch(?:apter)?[_ -]*|第)([0-9]+)(?:章|[ _.-]|$)/i);
  if(fileChapter)return [{start:0,end:text.length,kind:'章',number:Number(fileChapter[1])}];
  const windows=[];
  let start=0,used=0;
  for(const {segment,index} of segments(text,language,'sentence')){
    const n=words(segment,language).length;
    if(used && used+n>5000){windows.push({start,end:index,kind:'窗'});start=index;used=0;}
    used+=n;
  }
  windows.push({start,end:text.length,kind:'窗'});
  return windows;
}

export function profile(work) {
  const sections=[],batches=[];
  const language=work.language||languageOf(work.files.map(f=>f.text.slice(0,1000)).join(''));
  let length=0,lines=0,chapter=0,window=0;
  for(const [i,{text}] of work.files.entries()){
    let line=1;
    for(const r of ranges(text,language,work.files[i].path)){
      const m=chapterMetrics(text.slice(r.start,r.end),language);
      lines+=m.nonemptyLines;
      const section=sections.length+1;
      sections.push({...m,...r,file:i+1,chapter:r.kind==='章'?++chapter:null,window:r.kind==='窗'?++window:null,
        position:(length+(r.start+r.end)/2)});
      for(let start=r.start;start<r.end;){
        let end=Math.min(r.end,start+8000);
        if(end<r.end && /[\uD800-\uDBFF\r]/.test(text[end-1]))end--;
        const body=text.slice(start,end);
        batches.push({file:i+1,section,start,end,text:body,line,language});
        line+=(body.match(/\r\n?|\n/g)||[]).length;
        start=end;
      }
    }
    length+=text.length;
  }
  for(const m of sections)m.position/=length;
  return {metrics:{language,files:work.files.length,textUnits:length,nonemptyLines:lines},sections,batches};
}
export function verifyCorpus(s) {
  const offsets=s.work.files.map(()=>0);
  for(const b of s.batches){
    const file=b.file-1;
    if(b.start!==offsets[file] || b.text!==s.work.files[file].text.slice(b.start,b.end) ||
        b.end-b.start!==b.text.length || !b.text.isWellFormed())throw Error('批次定位錯誤');
    offsets[file]=b.end;
  }
  if(offsets.some((n,i)=>n!==s.work.files[i].text.length))throw Error('全文覆蓋不足');
  return true;
}
function curves(rows) {
  const keys=['chars','sentenceLength','shortShare','longShare','dialogueRatio','dialogueLineRatio','blankRatio','explicitDensity'];
  return Object.fromEntries(keys.map(k=>{
    const values=rows.map(r=>r[k]), distribution=sorted(values);
    const shape=[0,1,2].map(i=>percentile(sorted(rows.filter(r=>Math.floor(r.position*3)===i).map(r=>r[k])),.5));
    return [k,{values,distribution,shape,percentiles:[.01,.1,.25,.5,.75,.9,.99].map(p=>percentile(distribution,p))}];
  }));
}
function scan(s) {
  const scripts={Han:0,Latin:0,Cyrillic:0,Kana:0,Hangul:0,other:0},changes=[];
  const tf=new Map(),pairs=new Map(),all=[];
  const add=(map,w)=>map.set(w,(map.get(w)||0)+1);
  for(const [file,{text}] of s.work.files.entries()){
    let offset=0;
    for(const c of text){
      if(safeMap.has(c))changes.push({file:file+1,offset,from:c,to:safeMap.get(c)});
      if(/\p{L}/u.test(c))scripts[/\p{sc=Han}/u.test(c)?'Han':/\p{sc=Latin}/u.test(c)?'Latin':/\p{sc=Cyrillic}/u.test(c)?'Cyrillic':/[ぁ-ヿ]/.test(c)?'Kana':/\p{sc=Hangul}/u.test(c)?'Hangul':'other']++;
      offset+=c.length;
    }
    for(const sentence of sentences(text,s.metrics.language)){
      const tokens=words(sentence,s.metrics.language);
      for(const [i,w] of tokens.entries()){
        all.push(w);
        if(!stop.has(w))add(tf,w);
        if(i && !stop.has(tokens[i-1]) && !stop.has(w))add(pairs,tokens[i-1]+' '+w);
      }
    }
  }
  const equal=[];
  for(let i=0;i+100<=all.length;i+=100)equal.push(new Set(all.slice(i,i+100)).size/100);
  return {scripts,changes,mixed:Object.values(scripts).filter(Boolean).length>1,tf,
    diversity:{tokens:all.length,ttr:ratio(new Set(all).size,all.length),meanTTR100:equal.length?mean(equal):null},
    pairs:[...pairs].sort((a,b)=>b[1]-a[1]),curves:curves(s.sections),
    firstHot:s.sections.find(r=>r.explicitDensity>=8)?.position??null,
    hotFraction:ratio(s.sections.filter(r=>r.explicitDensity>=8).length,s.sections.length)};
}
async function digest(s) {
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));
  return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
}
export async function prepare(sources,target=[]) {
  const manifest=[],seen=new Set(),ids=new Map();
  for(const [i,s] of sources.entries()){
    verifyCorpus(s);
    const w=s.work,hash=await digest(w.files.map(f=>f.text).join('').normalize('NFC').replace(/\r\n?/g,'\n'));
    const sourceHash=await digest(JSON.stringify(w.files.map(f=>[f.path,f.text])));
    const key=w.bookId?JSON.stringify([w.platform||'',w.bookId]):null;
    const excluded=seen.has(hash)?'正文重複':ids.has(key)?'同書異版':null;
    seen.add(hash);
    if(key)ids.set(key,hash);
    const numbers=s.sections.map(r=>r.number).filter(Number.isSafeInteger);
    const missing=[];
    let last=0;
    for(const n of numbers){
      if(n>last+1 && n-last<10000)for(let j=last+1;j<n;j++)missing.push(j);
      last=n;
    }
    if(w.expected>last && w.expected-last<10000 && numbers.length)
      for(let n=last+1;n<=w.expected;n++)missing.push(n);
    const complete=(!numbers.length||!s.sections.some(r=>r.window))&&(!numbers.length||s.sections.filter(r=>r.chapter).length===numbers.length)&&w.coverage==='全文' && w.status==='完結' && !w.wall && !missing.length &&
      numbers.every((n,j)=>n===j+1) && (!w.expected || w.expected===numbers.length);
    const meta={id:i+1,hash,sourceHash,bookId:w.bookId||null,version:w.version||null,platform:w.platform||null,
      author:w.author||null,status:w.status||'未知',coverage:w.coverage||'未知',wall:w.wall||null,expected:w.expected||null,
      seen:s.sections.map(({file,chapter,number,window,start,end})=>({file,chapter,number,window,start,end})),
      language:s.metrics.language,breaks:w.breaks||'未知',tags:w.tags||[],complete,missing,excluded};
    manifest.push(meta);
    s.meta=meta;
  }
  const matches=(m,all)=>target[all?'every':'some'](t=>m.tags.includes(t));
  const exact=manifest.some(m=>!m.excluded&&matches(m,true));
  const selection=!target.length?'全部':exact?'交集':'任一命中';
  for(const m of manifest)if(!m.excluded&&!matches(m,exact))m.excluded='題材不符';
  const selected=manifest.filter(m=>!m.excluded).map(m=>m.id);
  const active=selected.map(id=>sources[id-1]);
  for(const s of active)s.scan=scan(s);
  for(const s of active){
    const peers=active.filter(t=>t.metrics.language===s.metrics.language);
    const total=[...s.scan.tf.values()].reduce((n,x)=>n+x,0);
    s.scan.terms=Array.from(s.scan.tf,([term,count])=>{
      const df=peers.filter(t=>t.scan.tf.has(term)).length;
      return {term,count,df,tfidf:count/total*Math.log(peers.length/df)};
    }).sort((a,b)=>b.tfidf-a.tfidf);
  }
  for(const s of active)delete s.scan.tf;
  return {manifest,target,selection,selected,tokenizer:'Intl.Segmenter/word+sentence@1',stop:[...stop],
    byLanguage:Object.fromEntries([...new Set(active.map(s=>s.metrics.language))].map(lang=>
      [lang,curves(active.filter(s=>s.metrics.language===lang).flatMap(s=>s.sections))]))};
}
