const fs=require('node:fs'),assert=require('node:assert/strict');
const engine=require(process.argv[2]||'../dist/engine.js');
const {parseSongs,makeQuestions,rank,nextQuestion}=engine;
const songs=parseSongs(fs.readFileSync(__dirname+'/fixtures/catalog-baseline.tsv','utf8'));
function play(list,qs,i,skip){
 const history=[];
 for(;;){
  const r=rank(list,history),t=r[0],n=history.filter(h=>h.answer!=='unknown').length;
  if(history.length>=28||(n>=7&&t.p>=.84&&t.p>=r[1].p*4)||(n>=12&&t.p>=.68&&t.p>=r[1].p*2.5))return [t.index===i&&t.p>r[1].p,history.length];
  const q=nextQuestion(qs,r,history);
  if(!q)return [t.index===i&&t.p>r[1].p,history.length];
  const v=q.values[i];
  history.push({q,answer:v==null||skip(q,history.length)?'unknown':v?'yes':'no'});
 }
}
function run(name,list,qs,indices,skip){
 let wins=0,total=0,max=0;
 for(const i of indices){const [ok,n]=play(list,qs,i,skip);wins+=Number(ok);total+=n;max=Math.max(max,n)}
 console.log(name,{wins,count:indices.length,avg:(total/indices.length).toFixed(2),max});
 return wins;
}
const qs=makeQuestions(songs);
const real=run('no individual clues',songs,qs,songs.map((_,i)=>i),q=>q.id.startsWith('fact:'));
const partial=run('every fourth unknown',songs,qs,songs.map((_,i)=>i),(_,n)=>n%4===1);
// Artificial titles and years only. Each group of 22 shares all music labels.
const large=songs.slice(0,320).flatMap((s,i)=>Array.from({length:22},(_,j)=>({...s,id:String(i*22+j+1),title:s.title+' '+String(j+10),year:2007+(i+j)%20,clue:'テスト用の特徴'+i+'-'+j})));
const start=performance.now(),lq=makeQuestions(large);
console.log('build',large.length,Math.round(performance.now()-start)+'ms',Math.round(process.memoryUsage().heapUsed/1048576)+'MiB');
const indices=Array.from({length:32},(_,i)=>(i*211+11)%large.length);
const largeWins=run('large, no individual clues',large,lq,indices,q=>q.id.startsWith('fact:'));
if(!process.argv[2]){assert(real>=songs.length*.95);assert(partial>=songs.length*.95);assert(largeWins>=30)}
