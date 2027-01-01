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
// Clue-derived questions are positive-only: confirmed tag/explicit phrase
// = true, explicitly negated clue = false, participation-only/other/no
// clue = null (unknown, never NO).
const clueSongs=parseSongs([
 'P|入賞曲A|2024|ミク|||ボカコレ1位|',
 'P|入賞曲B|2024|ミク||||ボカコレ2024冬で入賞した曲',
 'P|入賞曲C|2024|ミク|||プロセカNEXT|',
 'P|足んないわ|2024|ミク||||ボカコレ2024冬ルーキー曲',
 'P|トロンプルイユ|2024|ミク||||ボカコレ2024冬ルーキー曲',
 'P|別の記載曲|2024|ミク||||冬の曲',
 'P|記載なし曲|2024|ミク||||',
 'P|合作曲A|2024|ミク|||合作|',
 'P|合作曲B|2024|ミク||||別のPとの合作曲',
 'P|合作曲C|2024|ミク|||合作|',
 'P|企画曲|2024|ミク||||企業とのコラボ企画曲',
 'P|披露曲|2024|ミク||||周年イベントで披露された曲',
 'P|言及曲|2024|ミク||||Project DIVAの話題で言及された曲',
 'P|入賞なし曲|2024|ミク||||コンテストに応募したが入賞できなかった',
 'P|明示なし曲|2024|ミク||||投稿祭は入賞なし',
 'P|テーマ曲A|2024|ミク|||マジミラテーマ|',
 'P|テーマ曲B|2024|ミク||||作品の主題歌として作られた曲',
 'P|テーマ曲C|2024|ミク|||雪ミク|',
 'P|落選曲|2024|ミク||||イベントのテーマ曲には選ばれなかった曲',
 'P|関連曲|2024|ミク|||ミクエキスポ|',
 'P|候補曲|2024|ミク||||テーマ曲候補だった曲',
 '柊マグネタイト|テトリス|2024|テト||||テトリスのテーマ曲として知られる民謡の旋律を用いる',
 'P|合作否定曲|2024|ミク||||合作ではなく一人で作った曲',
 'P|グランプリ未達曲|2024|ミク||||投稿祭に応募したがグランプリには届かなかった',
 'P|モチーフ否定曲|2024|ミク||||神話はモチーフではなく、実体験を基にした',
 'P|周年否定曲|2024|ミク||||周年のために作られたわけではない',
 'P|DIVA見送り曲|2024|ミク||||Project DIVAへの収録は見送られた',
 'P|DIVA未収録曲|2024|ミク||||未収録のままProject DIVAが終了した',
].join('\n'));
const cqs=makeQuestions(clueSongs),cq=id=>cqs.find(x=>x.id===id);
const contest=cq('clue:contest');
assert(contest,'clue:contest exists');
assert.match(contest.text,/公募.*採用/,'プロセカNEXT (公募採用) is included in the wording');
assert.deepEqual([0,1,2,3,4,5,6,13,14].map(i=>contest.values[i]),
 [true,true,true,null,null,null,null,false,false],
 'prize/participation-only/other/no-clue/explicit-no are distinguished');
const yesRank=rank(clueSongs,[{q:contest,answer:'yes'}]);
assert(['入賞曲A','入賞曲B','入賞曲C'].includes(yesRank[0].song.title),'YES lifts confirmed');
const pOf=(r,t)=>r.find(x=>x.song.title===t).p;
assert(pOf(yesRank,'記載なし曲')>pOf(yesRank,'入賞なし曲'),'unknown is not treated as NO on YES');
assert(pOf(yesRank,'足んないわ')===pOf(yesRank,'記載なし曲'),'participation-only is unknown, same as no clue');
assert(pOf(yesRank,'記載なし曲')>0.01,'unknown keeps plausible mass on YES');
const noRank=rank(clueSongs,[{q:contest,answer:'no'}]);
assert(pOf(noRank,'記載なし曲')>pOf(noRank,'入賞曲A'),'NO only penalizes confirmed');
const theme=cq('clue:theme');
assert(theme,'clue:theme exists');
assert.deepEqual([15,16,17,18,19,20].map(i=>theme.values[i]),
 [true,true,true,false,null,null],
 'theme tag/explicit phrase, negated, ミクエキスポ related, candidate are distinguished');
assert.equal(cq('clue:collab').values[10],null,'コラボ企画 is not 合作');
// Pseudo-affirmative negations must never become YES on any enabled axis,
// and a quoted theme melody is not this song being a theme song.
assert.equal(theme.values[21],null,'テトリス: quoting the Tetris theme melody is not being a theme song');
assert.notEqual(cq('clue:collab').values[22],true,'合作ではなく一人で作った曲 is not 合作');
assert.notEqual(contest.values[23],true,'グランプリには届かなかった is not a prize');
// Axes without confirmed tags / 3+ confirmed songs stay disabled instead
// of guessing from free text, whatever the clue says.
for(const id of ['clue:motif','clue:anniv','clue:diva'])
 assert.equal(cq(id),undefined,id+' is not enabled from ambiguous free text');
// Real fixture: テトリス must not be clue:theme, and every enabled
// sparse axis has at least 3 confirmed songs.
const tetris=songs.findIndex(x=>x.title==='テトリス');
assert(tetris>=0&&q('clue:theme').values[tetris]===null,'fixture テトリス is clue:theme null');
for(const sq of qs.filter(x=>x.sparse))
 assert(sq.indices.size>=3,sq.id+' has 3+ confirmed songs in fixture');
const uniform=clueSongs.map((song,index)=>({song,index,p:1/clueSongs.length}));
assert.equal(nextQuestion([contest],uniform,[])?.id,'clue:contest','sparse question is selectable by positive gain');
console.log('Passed: clue questions are positive-only (true/false/null) with neutral unknowns.');

// Low-confidence feel estimates (confidence 0.35, e.g. VocaDB-derived
// initial values) are weak evidence: an answer that disagrees with an
// estimate must not bury the song like a confirmed attribute, while
// evaluated feel (confidence >= 0.5) keeps full strength.
const feelSongs=parseSongs([
 'P|実評価はい曲|2024|ミク||||',
 'P|推定はい曲|2024|ミク||||',
 'P|未評価曲|2024|ミク||||',
 'P|推定いいえ曲|2024|ミク||||',
 'P|実評価いいえ曲|2024|ミク||||',
].join('\n'));
feelSongs[0].weights={'feel:電子感':0.6};feelSongs[0].confidences={'feel:電子感':0.9};
feelSongs[1].weights={'feel:電子感':0.6};feelSongs[1].confidences={'feel:電子感':0.35};
feelSongs[3].weights={'feel:電子感':-0.52};feelSongs[3].confidences={'feel:電子感':0.35};
feelSongs[4].weights={'feel:電子感':-0.6};feelSongs[4].confidences={'feel:電子感':0.9};
const feelQ=makeQuestions(feelSongs).find(x=>x.id==='feel:電子感');
assert(feelQ,'feel:電子感 exists');
assert.deepEqual(feelQ.values,[true,true,null,false,false]);
assert.equal(feelQ.strengths[0],1,'evaluated feel keeps full strength');
assert(Math.abs(feelQ.strengths[1]-0.49)<1e-9,'estimate strength is (0.35/0.5)^2');
assert.equal(feelQ.strengths[4],1,'evaluated feel keeps full strength');
const fp=(r,t)=>r.find(x=>x.song.title===t).p;
const feelYes=rank(feelSongs,[{q:feelQ,answer:'yes'}]);
assert(fp(feelYes,'実評価はい曲')>fp(feelYes,'推定はい曲'),'confirmed yes outranks estimated yes');
assert(fp(feelYes,'推定はい曲')>fp(feelYes,'未評価曲'),'estimated yes still lifts above unknown');
assert(fp(feelYes,'未評価曲')>fp(feelYes,'推定いいえ曲'),'unknown outranks estimated no');
assert(fp(feelYes,'推定いいえ曲')>fp(feelYes,'実評価いいえ曲'),'estimated no is penalized less than confirmed no');
// The yes/no likelihood ratio for an estimate is shrunk toward neutral
// (about 4x here), far below the confirmed ratio (about 19x).
const estRatio=fp(feelYes,'推定はい曲')/fp(feelYes,'推定いいえ曲');
const confRatio=fp(feelYes,'実評価はい曲')/fp(feelYes,'実評価いいえ曲');
assert(estRatio>2&&estRatio<6,'estimate ratio shrunk toward neutral: '+estRatio);
assert(confRatio>15,'confirmed ratio unchanged: '+confRatio);
// Disagreement cases: the player answers against the estimate in either
// direction -- the song keeps plausible mass instead of being buried as
// a confirmed contradiction.
assert(fp(feelYes,'推定いいえ曲')>0.05,'disagreeing estimate keeps plausible mass on yes');
const feelNo=rank(feelSongs,[{q:feelQ,answer:'no'}]);
assert(fp(feelNo,'推定はい曲')>fp(feelNo,'実評価はい曲'),'disagreeing estimate penalized less on no');
assert(fp(feelNo,'推定はい曲')>0.05,'disagreeing estimate keeps plausible mass on no');
console.log('Passed: low-confidence feel estimates are weak evidence, evaluated feel unchanged.');
