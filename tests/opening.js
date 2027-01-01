const assert=require('node:assert/strict')
const {makeOpening,parseSongs,makeQuestions,nextQuestion,rank}=require('../dist/engine')
const songs=parseSongs(require('fs').readFileSync(__dirname+'/fixtures/catalog-baseline.tsv','utf8'))
const qs=makeQuestions(songs),i=songs.findIndex(x=>x.title==='フィクサー')
let seed=421,recent=[],wins=0
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
const starts=new Set(),paths=new Set(),lengths=[]
for(let k=0;k<30;k++){
 const plan=makeOpening(recent,random),h=[]
 while(h.length<28){
  const r=rank(songs,h),n=h.filter(x=>x.answer!=='unknown').length
  if(n>=7&&r[0].p>=.84||n>=12&&r[0].p>=.68)break
  const q=nextQuestion(qs,r,h,plan)
  if(!q)break
  if(h.length===2)assert.equal(q.id,nextQuestion(qs,r,h,JSON.parse(JSON.stringify(plan))).id)
  assert(!h.some(a=>a.q.id===q.id))
  h.push({q,answer:q.values[i]==null?'unknown':q.values[i]?'yes':'no'})
 }
 const first=h[0].q.id
 assert(!recent.includes(first),[first,recent])
 recent=[first,...recent].slice(0,9)
 starts.add(first)
 paths.add(h.slice(0,5).map(a=>a.q.id).join(' '))
 lengths.push(h.length)
 wins+=rank(songs,h)[0].index===i
}
console.log(starts,paths.size,wins,lengths)
assert(paths.size>=25)

// New qualitative opening options are used only when sufficiently supported.
const synth=Array.from({length:10},(_,i)=>({id:String(i),title:'曲'+i,producer:'P',year:2024,voices:['ミク'],genres:[],moods:[],tags:[],weights:{}}));
const question=(id,kind,values)=>({id,kind,text:id,values,weight:1});
const broad=question('moods:切ない','音楽性',synth.map((_,i)=>i<5));
const sparse=question('feel:明るさ','曲の雰囲気',[true,false,...Array(8).fill(null)]);
const dense=question('feel:明るさ','曲の雰囲気',synth.map((_,i)=>i<5));
const planned={ids:['feel:明るさ'],seed:41,recent:[]};
assert.equal(nextQuestion([sparse,broad],rank(synth,[]),[],planned).id,broad.id,'Sparse feel data must not be forced by opening');
assert.equal(nextQuestion([dense,broad],rank(synth,[]),[],planned).id,dense.id,'A supported feel axis can open the round');
const electronic=question('tag:電子','楽曲の特徴',synth.map((_,i)=>i<5));
const electronicFeel=question('feel:電子感','曲の雰囲気',synth.map((_,i)=>i%2===0));
const brightness=question('feel:明るさ','曲の雰囲気',electronicFeel.values);
const previous=[{q:electronic,answer:'yes'}];
assert.equal(nextQuestion([electronicFeel,brightness],rank(synth,previous),previous).id,brightness.id,'Related questions are cooled down across display kinds');
assert.equal(nextQuestion([dense,broad],rank(synth,[]),[],{ids:[dense.id],seed:41,recent:[dense.id]}).id,broad.id,'Prefer a credible fresh first question');
console.log('Passed: opening diversity, feel coverage, related-question cooldown and fresh first question.');
