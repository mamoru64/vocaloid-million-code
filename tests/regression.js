const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const {parseSongs,makeQuestions,rank,nextQuestion,isLockedQuestion,latestLocks,effectiveHistory}=require('../dist/engine.js');
const songs=parseSongs(fs.readFileSync(path.join(__dirname,'fixtures/catalog-baseline.tsv'),'utf8'));
const qs=makeQuestions(songs),q=id=>qs.find(x=>x.id===id);
const eras=qs.filter(x=>x.id.startsWith('era:'));
const modern={q:q('era:post2020'),answer:'yes'};
const history=[modern,{q:q('genres:ロック'),answer:'yes'}];
const ranked=rank(songs,history);
assert(eras.every(x=>isLockedQuestion(x,ranked,history)),'Confirmed era must suppress other era queries');
assert(!nextQuestion(qs,ranked,history).id.startsWith('era:'));
const probable=[{q:q('era:post2020'),answer:'likely'}];
assert(isLockedQuestion(q('era:2015-19'),rank(songs,probable),probable));
assert(!isLockedQuestion(q('voices:ミク'),ranked,history),'Different voices may coexist');
const old={q:q('era:2015-19'),answer:'yes'};
assert.equal(latestLocks([modern,old]).era.q.id,'era:2015-19');
assert.deepEqual(effectiveHistory([modern,old]),[old]);
const early=songs.map((s,index)=>({song:s,index,p:0})).filter(r=>r.song.year<2020);
const rescueRanking=early.slice(0,3).map((r,i)=>({...r,p:[.4,.35,.25][i]}));
const long=[modern,...Array.from({length:9},(_,i)=>({q:qs.find(x=>x.id==='fact:'+(i+1)),answer:'unknown'}))];
assert(isLockedQuestion(q('era:2015-19'),rescueRanking,long.slice(0,9)));
assert(!isLockedQuestion(q('era:2015-19'),rescueRanking,long),'Late uncertainty permits recheck');
const videos=JSON.parse(fs.readFileSync(path.join(__dirname,'../dist/videos.json'),'utf8'));
for(const s of songs){const v=videos[s.producer+'|'+s.title];assert(v,'Missing video: '+s.title);assert(v.provider==='nico'?/^sm\d+$/.test(v.id):v.provider==='youtube'&&/^[A-Za-z0-9_-]{11}$/.test(v.id));}
console.log('Passed: era locking, probable-answer suppression, exceptional recheck, 3000 valid video records.');
const filler=Array.from({length:8},(_,i)=>({q:q('fact:'+(i+1)),answer:'unknown'}));
function suppressed(id,answer,next){
 const h=[{q:q(id),answer},...filler];
 assert(q(id)&&q(next));
 assert.equal(nextQuestion([q(next)],rank(songs,h),h),null,next);
}
suppressed('era:post2020','yes','since:2017');
suppressed('era:post2020','no','since:2022');
assert(!qs.some(q=>/^(length|char|motif|upload):/.test(q.id)));
assert.deepEqual(qs.filter(q=>q.id.startsWith('title:')).map(q=>q.id).sort(),['title:hira','title:kana','title:kanji']);
const few=parseSongs('P|青空|2021|ミク|||\nP|夕空|2021|ミク|ポップ||\nP|夜空|2021|ミク|ロック||');
const fq=makeQuestions(few);
assert(!fq.some(x=>x.id.startsWith('fact:')));
assert.equal(fq.find(x=>x.id==='genres:ロック').values[0],null);
few[0].clue='朝の曲';
const clue=makeQuestions(few).find(q=>q.id.startsWith('fact:'));
assert.equal(rank(few,[{q:clue,answer:'yes'}])[0].song.title,'青空');
assert.equal(rank(few,[{q:clue,answer:'no'}]).at(-1).song.title,'青空');
assert.equal(rank(few,[{q:clue,answer:'yes'}],['1']).at(-1).p,0);
console.log('Passed: script types and year bounds, sparse clues, missing labels and exclusions.');
// Wording describes the existing attribute without changing its positive set.
const wording={
 'tag:大サビ':'最後のサビで一段ギアが上がる盛り上がりがある？',
 'tag:拳':'サビや盛り上がる場面で、拳を突き上げたくなる曲？',
 'tag:合唱':'ライブで観客も一緒にメロディを歌いたくなるパートがある？',
 'tag:コール':'曲に合わせてみんなで入れる、決まった掛け声がある？',
 'tag:跳ね':'リズムが跳ねていて、思わず身体でリズムを取りたくなる曲？',
 'tag:低音':'ベースやキックの低音が前面に出ている曲？',
 'tag:静寂':'静かな入りや、音がすっと引く間が印象的な曲？',
 'tag:弾幕':'ニコ動で特定の場面にコメントが一斉に流れ、画面を埋める曲？'
};
for(const [id,text] of Object.entries(wording))assert.equal(q(id).text,text,id);
few[0].weights={'feel:ライブ熱':1};few[1].weights={'feel:ライブ熱':-1};
assert.equal(makeQuestions(few).find(x=>x.id==='feel:ライブ熱').text,'ライブでみんなが盛り上がれる、熱量の高い曲？');
for(const [id,titles] of Object.entries({
 'tag:合唱':['Tell Your World','メルト'],
 'tag:拳':['千本桜','アルカリレットウセイ'],
 'tag:弾幕':['初音ミクの消失'],
 'tag:コール':['太陽系デスコ']
}))for(const title of titles){
 const idx=songs.findIndex(s=>s.title===title);
 assert(idx>=0&&q(id).values[idx]===true,id+' example '+title);
}
assert.notEqual(q('tag:合唱').text,q('tag:コール').text,'合唱とコールは区別できる文言');
console.log('Passed: concise wording and existing real-song positive examples.');
