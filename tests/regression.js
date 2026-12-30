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
// 光景想像型の言い換え（2026-12-30）: 判定属性を直接聞く文言であること
const wording={'tag:大サビ':'最後のサビで一段ギアが上がる盛り上がりがある？','tag:合唱':'みんなで一緒にメロディを歌う、合唱のような場面が似合う曲？','tag:コール':'みんなで叫ぶ、決まった掛け声がある？','tag:低音':'ベースやキックの低音が前面に出ている曲？'};
for(const [id,text] of Object.entries(wording))assert.equal(q(id).text,text,id);
for(const id of ['tag:拳','tag:跳ね','tag:静寂','tag:弾幕'])assert(!/想像できる|客席|スピーカーで|ペンライトを振るより/.test(q(id).text),id+' must not ask to imagine a live scene');
assert.notEqual(q('tag:合唱').text,q('tag:コール').text,'合唱とコールは区別できる文言');
console.log('Passed: scene-imagination wording rewritten to judged properties.');
// 正解集合を狭めないこと（2026-12-30再レビュー）: Tell Your World/メルト（合唱）、千本桜/アルカリレットウセイ（拳）、初音ミクの消失（弾幕）、太陽系デスコ（コール）が該当する文言
assert(!/合唱パート/.test(q('tag:合唱').text),'合唱は原曲の歌唱編成に限定しない');
assert(!/重いビート|叫ぶようなサビ/.test(q('tag:拳').text),'拳は重いビートと叫ぶサビを両方要求しない');
assert(!/同じ言葉の繰り返し/.test(q('tag:弾幕').text),'弾幕は歌詞の繰り返しを必須にしない');
assert(!/曲の合間/.test(q('tag:コール').text),'コールはサビ中の掛け声も含む');
console.log('Passed: wording does not narrow the judged tag sets.');
