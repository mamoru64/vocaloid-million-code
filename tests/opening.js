const assert=require('node:assert/strict')
const {makeOpening,parseSongs,makeQuestions,nextQuestion,rank}=require('../dist/engine')
const songs=parseSongs(require('fs').readFileSync(__dirname+'/../dist/song-data.tsv','utf8'))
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
