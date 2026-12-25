const e=require(process.argv[2]||'../dist/engine.js'),s=e.parseSongs(require('fs').readFileSync(__dirname+'/../dist/song-data.tsv','utf8')),qs=e.makeQuestions(s),i=s.findIndex(x=>x.title==='フィクサー');
for(let mode=0;mode<4;mode++){
 const h=[];
 for(;;){
 let r=e.rank(s,h),n=h.filter(x=>x.answer!=='unknown').length;
 if(h.length===28||n>=7&&r[0].p>=.84||n>=12&&r[0].p>=.68){console.log(mode,r[0].song.title,h.length,h.map(x=>x.q.id).join(' '));break}
 let q=e.nextQuestion(qs,r,h);if(!q)break;
 let a=q.values[i]==null?'unknown':q.values[i]?'yes':'no';
 if(mode&&/^(upload|live|p|fan):/.test(q.id))a='unknown';
 if(mode>=2&&/^(genres|moods|tag):/.test(q.id))a=a==='yes'?'likely':'unlikely';
 if(mode===3&&/^(since|era|cast):/.test(q.id))a='unknown';
 h.push({q,answer:a})
 }
 if(!process.argv[2]){const assert=require("node:assert/strict");assert.equal(e.rank(s,h)[0].index,i);assert(h.filter(x=>/^(era|since):/.test(x.q.id)).length<=2);assert(h.filter(x=>/^(cast:|voices:|multi$)/.test(x.q.id)).length<=3);assert(h.length<=18)}
}
