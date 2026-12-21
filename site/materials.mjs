// Load only the original research dictionaries, never the surrounding notes or examples.
export function dictionaries(text){
  const terms={};
  for(const [,key,count,line] of text.matchAll(/^- ([ZBF]) 類（(\d+) 項[^：]*）：([^\r\n]+)/gm)){
    const words=line.trim().replace(/。$/,'').split('／');
    if(words.length!==Number(count))throw Error('情緒詞表筆數不符');
    terms[key]=words;
  }
  for(const [,key,count,body] of text.matchAll(/^#### (L[123]) [^\n]*?（(\d+) 詞）([\s\S]*?)(?=^#|(?![\s\S]))/gm)){
    const words=[...body.matchAll(/^\|\s*([^|\r\n]+?)\s*\|\s*[\d,]+\s*\|/gm)].map(x=>x[1]);
    if(words.length!==Number(count))throw Error('分級詞表筆數不符');
    terms[key]=words;
  }
  if(!Object.keys(terms).length)throw Error('未找到原版 emotion.md 或 erotica.md 詞表');
  return terms;
}

export function lexical(s,terms){
  const groups={字形:['脣','唇','溼','濕','著','着','裡','裏'],...terms};
  const sections=s.sections.map(r=>{
    const text=s.work.files[r.file-1].text.slice(r.start,r.end);
    return Object.fromEntries(Object.entries(groups).map(([k,words])=>[k,words.map(w=>text.split(w).length-1)]));
  });
  const total=Object.fromEntries(Object.entries(groups).map(([k,words])=>[k,words.map((word,i)=>({
    word,count:sections.reduce((n,r)=>n+r[k][i],0)}))]));
  return {total,sections};
}

const fields=['短對白','對白行','短敘述','中敘述','長敘述'];
const channels=['視覺','聽覺','嗅味覺','觸覺'];
export function statistics(s){
  let run=0,bookRun=0;
  const lines=s.sections.map(r=>{
    const text=s.work.files[r.file-1].text.slice(r.start,r.end);
    const counts=Object.fromEntries(fields.map(k=>[k,0]));
    let max=0,local=0;
    for(const raw of text.split(/\r\n?|\n/)){
      const line=raw.trim();
      if(!line||/^(?:#{1,3}\s|第[一二三四五六七八九十百千零〇\d]+[章回節]|chapter\s+\d+)/i.test(line))continue;
      const n=[...line].length;
      const kind=/^[「『“"«]/.test(line)?(n<=16?0:1):n>=120?4:n>=60?3:2;
      counts[fields[kind]]++;
      if(kind===0||kind===2){run++;local++;}else{run=0;local=0;}
      max=Math.max(max,local);bookRun=Math.max(bookRun,run);
    }
    return {counts,max};
  });
  const sensory=new Map(),speed={},levels={},forms=new Map(),sequences=[];
  for(const [i,w] of s.windows.entries()){
    for(const {refs,material:m} of w.parts.F40.items||[]){
      for(const id of refs){
        const u=w.units.find(x=>x.id===id),key=u.file+'.'+u.line;
        if(!sensory.has(key))sensory.set(key,new Set());
        for(const c of channels)if(m[c])sensory.get(key).add(c);
      }
    }
    for(const {material:m} of w.parts.F37.items||[]){
      if(!m.情境||!m.句式)continue;
      if(!forms.has(m.情境))forms.set(m.情境,new Set());
      forms.get(m.情境).add(m.句式);
    }
    for(const {material:m} of w.parts.F38.items||[])speed[m.模式]=(speed[m.模式]||0)+1;
    for(const {material:m} of w.parts.F42.items||[])if(m.詞彙層級)levels[m.詞彙層級]=(levels[m.詞彙層級]||0)+1;
    for(const [id,key] of [['F41','情緒階段'],['F42','互動階段']]){
      for(const {material,refs} of w.parts[id].items||[])if(material[key])
        sequences.push({id,window:i+1,scene:w.scene,first:Math.min(...refs),stage:material[key]});
    }
  }
  const channelCounts=[0,0,0,0,0];
  for(const set of sensory.values())channelCounts[set.size]++;
  return {lines,bookRun,channelCounts,speed,levels,forms:[...forms].map(([context,set])=>({context,forms:[...set]})),
    sequences:sequences.sort((a,b)=>a.window-b.window||a.first-b.first)};
}
