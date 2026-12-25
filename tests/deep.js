const fs=require('fs'), assert=require('node:assert/strict')
const {parseSongs,makeQuestions,rank,nextQuestion}=require(process.argv[2]||'../dist/engine.js')
const raw=fs.readFileSync(__dirname+'/../dist/song-data.tsv','utf8')
const songs=parseSongs(process.argv[3]?fs.readFileSync(process.argv[3],'utf8'):raw),qs=makeQuestions(songs)
let ok=0,asked=0,n=0
raw.trim().split(/\r?\n/).filter(l=>l&&!l.startsWith('#')).forEach((l,i)=>{
 const prompt=l.split('|')[8]
 if(!prompt)return
 n++
 if(!process.argv[2])assert(qs.some(q=>q.text===prompt&&q.values[i]))
 const h=[]
 while(h.length<28){
  const r=rank(songs,h),a=h.filter(x=>x.answer!=='unknown').length
  if(a>=7&&r[0].p>=.84||a>=12&&r[0].p>=.68)break
  const q=nextQuestion(qs,r,h);if(!q)break
  h.push({q,answer:q.values[i]==null?'unknown':q.values[i]?'yes':'no'})
 }
 const hit=rank(songs,h)[0].index===i
 ok+=hit;asked+=h.some(x=>x.q.text===prompt)
 console.log(songs[i].title,hit,h.length)
})
console.log({n,ok,asked})
