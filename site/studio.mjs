// Samples span the start, middle and end of each work, not just its first file.
export function profile(work) {
  const sizes = work.files.map(f => f.text.length);
  const length = sizes.reduce((sum, n) => sum + n, 0);
  const lines = work.files.reduce((sum, f) => sum + (f.text.match(/[^\r\n]+/g)?.length || 0), 0);
  const samples = [];
  for (const position of [0, Math.floor(length / 2), length - 1]) {
    let at = position, i = 0;
    while (i + 1 < sizes.length && at >= sizes[i]) at -= sizes[i++];
    const file = work.files[i];
    const start = Math.max(0, Math.min(at - 600, sizes[i] - 1200));
    if (!samples.some(s => s.file === i + 1 && s.start === start)) {
      samples.push({ file: i + 1, start, text: file.text.slice(start, start + 1200) });
    }
  }
  return { metrics: { files: sizes.length, textUnits: length, nonemptyLines: lines }, samples };
}

export class Studio {
  constructor(call) { this.call = call; this.reset(); }
  reset() { this.sources = []; this.guide = null; this.plan = null; this.chapters = []; this.pending = null; }
  setWorks(works) {
    const cache = new Map(this.sources.map(s => [s.work, s]));
    this.reset();
    this.sources = works.map(work => cache.get(work) || {work, ...profile(work), analysis:null});
  }
  async analyze(progress = () => {}) {
    if (!this.sources.length) throw Error('請先加入作品。');
    for (const [i, s] of this.sources.entries()) {
      if (s.analysis) continue;
      progress(`正在分析第 ${i + 1} / ${this.sources.length} 部：${s.work.name}`);
      s.analysis = await this.call('extract', { samples:s.samples, metrics:s.metrics });
    }
    progress('正在對照各部作品的共通與差異…');
    this.guide ??= await this.call('synthesize', { analyses:this.sources.map(s => s.analysis) });
  }
  async outline(count) {
    if (!this.guide || this.plan || !Number.isInteger(count) || count < 1 || count > 30) throw Error('請先完成參考分析，並選擇 1–30 章。');
    this.plan = await this.call('outline', { guidance:this.guide.guidance + '\n資料限制：' + this.guide.limits, count });
  }
  async next() {
    const number = this.chapters.length + 1;
    if (!this.plan || number > this.plan.chapters.length) throw Error('目前沒有待寫章節。');
    const previous = this.chapters.at(-1)?.memory || '';
    this.pending ??= await this.call('chapter', { guidance:this.guide.guidance, plan:this.plan, number, recent:this.chapters.slice(-5).map(c => c.body), memory:previous });
    const {memory} = await this.call('memory', { body:this.pending.body, previous });
    this.chapters.push({ number, title:this.plan.chapters[number-1], body:this.pending.body, memory });
    this.pending = null;
  }
}
