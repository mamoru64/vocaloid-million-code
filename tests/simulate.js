const fs=require('fs'),assert=require('assert/strict');
const {parseSongs,makeQuestions,rank,nextQuestion}=require('../dist/engine.js');
const songs=parseSongs(fs.readFileSync(require('path').join(__dirname,'fixtures/catalog-baseline.tsv'),'utf8')), qs=makeQuestions(songs);
assert.equal(new Set(songs.map(s=>s.producer+'|'+s.title)).size,songs.length);
assert(songs.every(s=>s.year>=2007&&s.year<=2026&&s.voices.length));
const counts={}, cache=new Map();
let correct=0, lengths=[], failed=[], direct=0;
let top10=0,top30=0;
for(let i=0;i<songs.length;i++){
 let history=[];
 for(let n=0;n<28;n++){
  const path=history.map(h=>h.answer).join(',');
  if(!cache.has(path)){
  let r=rank(songs,history), t=r[0];
  let answered=history.filter(h=>h.answer!=='unknown').length;
  if((answered>=7&&t.p>=.84&&t.p>=r[1].p*4)||(answered>=12&&t.p>=.68&&t.p>=r[1].p*2.5))cache.set(path,null);
  else cache.set(path,nextQuestion(qs,r,history));
  }
  const q=cache.get(path);if(!q)break;
  const group=/^(alias:|p:latin|p:jp)/.test(q.id)?"direct":q.kind;counts[group]=(counts[group]||0)+1;
  history.push({q,answer:q.values[i]===true?'yes':q.values[i]===false?'no':'unknown'});
 }
 let r=rank(songs,history);
 const pos=r.findIndex(row=>row.index===i);top10+=pos<10;top30+=pos<30;
 if(r[0].index===i){correct++;lengths.push(history.length)}else failed.push([songs[i].title,r[0].song.title,history.length]);
}
console.log({songs:songs.length,producers:new Set(songs.map(x=>x.producer)).size,questions:qs.length,perfectAnswerCorrect:correct,avgQuestions:(lengths.reduce((a,b)=>a+b,0)/lengths.length).toFixed(1),maxQuestions:Math.max(...lengths),failed:failed.slice(0,10)});
console.log({counts,top10,top30});
assert(correct/songs.length>=.95);
console.log(counts)
assert.equal(counts.direct||0,0);
assert(counts['公演・文化']>100);
