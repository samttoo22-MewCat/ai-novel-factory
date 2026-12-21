export function findings(keys, id) {
  const details = {
    景物:{感知者:'敘述者',環境與感官:'光線',景物與事件:'行動暫停'},
    感情:{感受者:'甲',對象:'乙',成因:'未知',內外表現:'語氣平穩'},
    親密:{發起方:'甲',回應:'未明',動機依據:'未知',關係變化:'未判'}
  };
  return Object.fromEntries(keys.map(key=>[key,{
    ...(details[key] ? {details:details[key]} : {}),
    status:'有據',refs:[id], observation:key+'的線索延續', interpretation:'可能維持距離'
  }]));
}

export function fixture(stage,input) {
  switch(stage) {
    case 'events': return {mentions:[],voices:[],goal:null,action:null,response:null,info:null,expansion:null,
      events:[{actor:null,target:null,kind:'其他',status:'發生',time:null,function:null,summary:'控制',refs:[input.units[0].id]}]};
    case 'chapterCard': return {summary:input.events.length?{text:'摘要',refs:[input.events[0].id]}:null,
      axes:Object.fromEntries(['處境','關係','認知','情緒'].map(k=>[k,{status:'未判',reason:'無資料'}])),
      narrator:null,emotions:[],turn:null,payoff:null,reversal:null,drag:null,hook:null};
    case 'book': return {synopsis:input.events.length?{text:'控制',refs:input.events.map(e=>e.id)}:null,
      theme:null,values:null,motif:null,world:null,ending:null,arcs:[],relationships:[],exceptions:[],hypotheses:[],growth:[],links:[]};
    case 'segment': return {scenes:[{kind:'場景',end:input.units.at(-1).id,boundary:input.first?'新場':'延續',reason:'事件延續'}]};
    case 'style': return findings(['視角','速度','語氣','句型','段落','敘述距離','資訊控制'],input.units[0].id);
    case 'describe': return findings(['景物','感情','親密'],input.units[0].id);
    case 'compare': return {limits:'僅供控制測試',claims:[{scope:'情境',support:input.records.map(r=>r.id),counter:[],
      finding:'回應遲疑',sameContext:'未找到',sameForm:'未找到'}]};
    case 'distill': return {rules:input.candidates.map(c=>({id:c.id,condition:'態度未明',choice:'延後回答',
      reason:'維持資訊差',effect:'可能增加懸念',exception:'已知答案',pending:'跨場景待驗'}))};
    default: throw Error('unexpected '+stage);
  }
}
