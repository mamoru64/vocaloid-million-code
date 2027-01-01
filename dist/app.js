'use strict';
let videos={},songs=[],questions=[],history=[],excluded=[],current=null,mode='home',result=null,showEvidence=false;
const app=document.getElementById('app');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const MOODS={
 welcome:'笑顔で出迎える',think:'思案中',idea:'ひらめいた',puzzled:'首をかしげる',confident:'自信満々',celebrate:'大喜び'
};
// One sprite sheet keeps all six expressions ready without changing network requests.
const bot=(mood='welcome')=>`<span class="kaito mascot" data-mood="${MOODS[mood]?mood:'welcome'}" role="img" aria-label="${esc(detective())}：${MOODS[mood]||MOODS.welcome}"><span class="mascot-pose"></span></span>`;
const stage=(mood='think')=>`<div class="kaito-stage" data-mood="${mood}"><span class="stage-orbit" aria-hidden="true"></span><span class="stage-note note-left" aria-hidden="true">♪</span><span class="stage-note note-right" aria-hidden="true">✦</span><span class="mood-mark" aria-hidden="true"></span>${bot(mood)}</div>`;
function setMode(next){mode=next;try{window.history.replaceState(null,'',next==='reverse'?'#/challenge':'#/detective')}catch{}document.body.dataset.screen=next;document.body.dataset.reversePlay=String(next==='reverse'&&!!rev&&!rev.done);const t=document.getElementById('modeToggle');if(t){const revMode=next==='reverse';t.setAttribute('aria-label',revMode?'推理モードに切り替え':'曲当てモードに切り替え');t.title=revMode?'推理モード':'曲当てモード';t.disabled=next==='game'||(revMode&&!!rev&&!rev.done);}}
function selectMood(percent,forced){
 if(forced)return forced;
 const latest=history.at(-1)?.answer;
 if(!history.length)return 'welcome';
 if(latest==='unknown'||latest==='unlikely')return 'puzzled';
 if(percent>=70)return 'confident';
 if(current?.kind==='ディープな手がかり'||(latest==='yes'&&history.length%2===1))return 'idea';
 return 'think';
}
const wave=()=>'<div class="wave">'+Array.from({length:27},(_,i)=>`<i style="--h:${15+Math.abs(Math.sin(i*1.67)*Math.cos(i*.22))*76}%"></i>`).join('')+'</div>';
const mini=(mood='welcome')=>`<div class="mini">${bot(mood)}</div>`;
const totals=()=>({songs:songs.length,producers:new Set(songs.map(s=>s.producer)).size,questions:questions.length});
let opening=null,recentStarts=[];
function beginRound(){
 clear();
 try{const prior=JSON.parse(localStorage.getItem('million-code-starts'));if(Array.isArray(prior))recentStarts=prior.slice(0,9)}catch{}
 opening=makeOpening(recentStarts);
 advance();
 if(current){
  recentStarts=[current.id,...recentStarts].slice(0,9);
  try{localStorage.setItem('million-code-starts',JSON.stringify(recentStarts))}catch{}
 }
}
function save(){try{localStorage.setItem('million-code-round',JSON.stringify({version:1,opening,history:history.map(h=>({q:h.q.id,answer:h.answer})),excluded,mode}));}catch{}}
function restore(){try{const r=JSON.parse(localStorage.getItem('million-code-round'));if(r?.history?.length&&r.version===1){opening=Array.isArray(r.opening?.ids)?r.opening:null;history=r.history.map(h=>({q:questions.find(q=>q.id===h.q),answer:h.answer})).filter(h=>h.q);excluded=r.excluded||[];return true;}}catch{}return false}
function clear(){history=[];excluded=[];current=null;result=null;showEvidence=false;try{localStorage.removeItem('million-code-round')}catch{}}
function showHome(){setMode('home');const t=totals();app.innerHTML=`<section class="hero"><div><div class="eyebrow">プレイヤータイプ</div><h1>あなたは<br>どのタイプ<em>？</em></h1><p class="intro">好きな曲を1曲思い浮かべてね。${esc(detective())}が君の思い浮かべた曲を当ててみせるよ！</p>${chooser()}<div class="start-buttons"><button class="primary" data-act="start">推理スタート</button><button class="secondary" data-act="reverse">曲当てモード</button>${history.length?'<button class="secondary" data-act="resume">続きから</button>':''}</div></div><div class="visual">${wave()}<span class="spark spark-a">✦</span><span class="spark spark-b">✧</span><span class="spark spark-c">♪</span><span class="spark spark-d">✦</span>${bot()}<div class="lab">${esc(detective())}</div></div></section><div class="stats"><div class="stat"><b>${t.songs}</b><small>収録楽曲</small></div><div class="stat"><b>${t.producers}</b><small>クリエイター</small></div><div class="stat"><b>${t.questions}</b><small>推理の手がかり</small></div></div><p class="tip">VOCALOIDをはじめ、UTAU・CeVIO・Synthesizer Vなどの合成音声楽曲も対象。</p>`;}
function progress(ranking){return Math.min(100,Math.round((1-Math.log2(Math.max(1,1/ranking[0].p))/Math.log2(songs.length))*100))}
function advance(force=false,reaction,answerFocus){const ranked=rank(songs,history,excluded);setMode('game');const top=ranked[0];if(!top||!top.p){showMiss();return}
 const answered=history.filter(h=>h.answer!=='unknown').length;
 if(!force&&((answered>=7&&top.p>=.84&&top.p>=(ranked[1]?.p||0)*4)||(answered>=12&&top.p>=.68&&top.p>=(ranked[1]?.p||0)*2.5)||history.length>=28)){showGuess(top);return}
 current=nextQuestion(questions,ranked,history,opening,player.id);
 if(!current){showGuess(top);return}
 renderQuestion(ranked,reaction,answerFocus);save();
}
function renderQuestion(ranking,reaction,answerFocus){setMode('game');const percent=progress(ranking),mood=selectMood(percent,reaction);
 const answerList=[ANSWERS[0],ANSWERS[4],ANSWERS[1],ANSWERS[3],ANSWERS[2]];
 const symbols={yes:'○',no:'×',likely:'◉',unlikely:'△',unknown:'?'};const keys={yes:'1',no:'2',likely:'3',unlikely:'4',unknown:'5'};
 app.innerHTML=`<section class="game"><div class="game-top"><span>QUESTION <b>${String(history.length+1).padStart(2,'0')}</b></span><span class="game-status">${percent>70?'かなり絞れてきた！':percent>35?'分析中':'推理開始'}</span></div><div class="meter" role="progressbar" aria-label="推理の進捗" aria-valuenow="${percent}"><i style="width:${Math.max(3,percent)}%"></i></div>
 <div class="play-layout">${stage(mood)}<div class="play-controls"><div class="prompt"><div class="question"><span class="kind">${esc(current.kind)}</span><h2>${esc(current.text)}</h2></div></div><div class="answers">${answerList.map(a=>`<button class="answer ${a.id}" data-answer="${a.id}"><span class="symbol" aria-hidden="true">${symbols[a.id]}</span><span>${a.label}</span><span class="key" aria-hidden="true">${keys[a.id]}</span></button>`).join('')}</div><div class="tools"><button class="plain" data-act="back" ${!history.length?'disabled':''}>↶ 前の質問</button><button class="plain" data-act="evidence" aria-expanded="${showEvidence}">回答履歴 (${history.length})</button><button class="plain" data-act="quit">中断</button></div></div></div>${history.length>=12?shortlist():''}<div class="evidence ${showEvidence?'open':''}">${history.length?'<ol>'+history.map(h=>`<li>${esc(h.q.text)} <span>${ANSWERS.find(a=>a.id===h.answer).label}</span></li>`).join('')+'</ol>':'まだ回答がありません。'}</div></section>`;
 // Start each new question at the top even after viewing a long answer history.
 if(window.scrollY>0)window.scrollTo(0,0);
 if(answerFocus)app.querySelector('.answer.'+answerFocus)?.focus?.({preventScroll:true});
}
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{11}$/.test(id);
function videoMarkup(s){
 const entry=videos[s.producer+'|'+s.title],id=entry?.id;
 const search='https://www.youtube.com/results?search_query='+encodeURIComponent(s.producer+' '+s.title+' '+s.voices.join(' ')+' 公式');
 const nico=entry?.provider==='nico'&&typeof id==='string'&&/^sm\d+$/.test(id);
 if(!nico&&!validId(id))return `<div class="player-fallback"><p>この曲の動画はまだ登録されていないよ。</p><a class="video-link" href="${search}" target="_blank" rel="noopener">YouTubeで曲を探す ↗</a></div>`;
 const src=nico?'https://embed.nicovideo.jp/watch/'+id+'?jsapi=1':'https://www.youtube-nocookie.com/embed/'+id+'?rel=0';
 const link=nico?'https://www.nicovideo.jp/watch/'+id:'https://www.youtube.com/watch?v='+id;
 return `<div class="player"><div class="video-frame"><iframe src="${src}" title="${esc(s.title)} / ${esc(s.producer)} の動画" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>${entry.note?'<p class="tip">'+esc(entry.note)+'</p>':''}<a class="video-link" href="${link}" target="_blank" rel="noopener">${nico?'ニコニコ動画':'YouTube'}で開く ↗</a><p class="player-help">再生できない場合は上のリンクから聴いてね。</p></div>`;
}
function shortlist(){
 return '<details class="shortlist"><summary class="plain">候補を見て聴く（上位30曲）</summary><div></div></details>';
}
app.addEventListener('toggle',e=>{
 const panel=e.target;
 if(!panel.matches('.shortlist'))return;
 const list=panel.firstElementChild.nextElementSibling;
 if(!panel.open){list.replaceChildren();return}
 list.innerHTML=rank(songs,history,excluded).filter(r=>r.p>0).slice(0,30).map(({song:s,index})=>
  `<details data-track="${index}"><summary style="padding:10px;cursor:pointer;overflow-wrap:anywhere">${esc(s.title)} ／ ${esc(s.producer)}</summary><div></div></details>`).join('');
},true);
app.addEventListener('toggle',e=>{
 const item=e.target;
 if(!item.matches('.shortlist [data-track]'))return;
 if(item.open)for(const other of item.parentElement.querySelectorAll('details[open]'))if(other!==item)other.open=false;
 item.lastElementChild.innerHTML=item.open?videoMarkup(songs[item.dataset.track]):'';
},true);
function showGuess(top){setMode('guess');result=top.song;save();const s=result;
 app.innerHTML=`<section class="result"><div class="result-heading">${mini('confident')}<div><div class="eyebrow" id="result-label">${esc(detective())}の推理結果</div><h2 id="result-question">もしかして、この曲？</h2><p class="tip" id="result-count">${history.length}問で推理しました</p></div></div><div class="result-card"><h1>${esc(s.title)}</h1><div class="producer">${esc(s.producer)}</div><div class="meta">${s.publishedAt?esc(s.publishedAt.slice(0,7).replace('-','年'))+'月':s.year+'年'} ・ ${esc(s.voices.join(' / '))}${s.viewCount?' ・ '+Number(s.viewCount).toLocaleString()+'回再生':''}</div>${videoMarkup(s)}${s.clue?'<div class="fact">'+esc(s.clue)+'</div>':''}</div><div id="result-controls"><div class="result-actions"><button class="primary" data-act="win">正解！</button><button class="secondary" data-act="reject">違う、続けて</button></div>${shortlist()}<button class="plain" data-act="miss">収録されていないかも</button></div></section>`;
 window.scrollTo(0,0);
}
function showWin(){setMode('win');try{const r=JSON.parse(localStorage.getItem('million-code-wins')||'[]');r.push({song:result.title,producer:result.producer,questions:history.length,date:new Date().toISOString()});localStorage.setItem('million-code-wins',JSON.stringify(r));localStorage.removeItem('million-code-round')}catch{}
 // Keep the iframe mounted: a playing video should not restart on confirmation.
 document.getElementById('result-label').textContent='大正解！';
 document.getElementById('result-question').textContent='やった！ 見つけたよ！';
 document.getElementById('result-count').textContent=history.length+'問で正解';
 app.querySelector('.result').classList.add('won');
 // Swap the pose in place so the video player stays mounted.
 const mascot=app.querySelector('.result-heading .mascot');
 if(mascot){mascot.dataset.mood='celebrate';mascot.setAttribute('aria-label',detective()+'：'+MOODS.celebrate);}
 document.getElementById('result-controls').innerHTML=`<div class="result-actions"><button class="primary" data-act="start">もう1曲！</button><button class="secondary" data-act="share">結果を共有</button></div><div class="toast" id="toast"></div><button class="plain" data-act="home">推理トップへ</button>`;
 window.scrollTo(0,0);
}
function showMiss(){setMode('miss');app.innerHTML=`<section class="result"><div class="result-card">${mini('puzzled')}<h2>今回は当てられなかった…</h2><p class="subtitle">思い浮かべていた曲を教えて。次回から当てられるよう学習します。</p><div class="empty-field"><label>曲名<input id="missing-title" placeholder="曲名"></label><label>クリエイター名<input id="missing-p" placeholder="ボカロP名"></label><label>MVのURL<input id="missing-mv" placeholder="YouTube / ニコニコ動画のURL（任意）" inputmode="url"></label><label>曲の簡単な説明<textarea id="missing-desc" placeholder="どんな曲？ 例: 夏の終わりの切ないバラード（任意）" rows="2"></textarea></label><button class="primary" data-act="record">記録する</button><div class="toast" id="toast"></div></div></div><div class="result-actions"><button class="primary" data-act="start">もう1回</button><button class="secondary" data-act="home">ホーム</button></div></section>`;}

// --- Reverse mode: detective picks a song, player guesses from hints ---
let rev=null;
const CORE_TAGS=['マジミラ過去公演曲','マジミラ書下ろし','マジミラグランプリ','ミクエキスポ','雪ミク','プロセカ記念楽曲','プロセカ書下ろし'];
const fameScore=s=>(s.viewCount?Math.log10(s.viewCount+1)*10:0)+CORE_TAGS.filter(t=>s.tags.includes(t)).length*25+(s.clue?5:0);
function revPool(level){
 const sorted=[...songs].sort((a,b)=>fameScore(b)-fameScore(a));
 if(level==='easy')return sorted.slice(0,150);
 if(level==='normal')return sorted.slice(0,600);
 return sorted;
}
function revHints(song){
 const idx=songs.indexOf(song),hints=[];
 const stage=q=>q.kind==='曲の雰囲気'||q.kind==='音楽性'?0:q.kind==='楽曲の特徴'?1:q.kind==='ライブの熱気'||q.kind==='ニコニコ文化'?2:q.kind==='歌唱音源'?3:q.kind==='年代'||q.kind==='発表年'?4:q.kind==='公演・文化'?5:q.kind==='クリエイター'?6:7;
 const multiVoice=(song.voices||[]).length>1||(song.voices||[]).includes('複数')||(song.tags||[]).includes('複数歌唱')||(song.tags||[]).includes('デュエット');
 // Multi-singer songs: two individual names don't identify the cast, so
 // inclusive hints (penlight colour, several voices) come first and only
 // one individual voice is shown. Solo songs keep the individual voice.
 const vocalRank=q=>!multiVoice?0:q.id.startsWith('cast:')?0:(q.id==='multi'||q.id==='tag:複数歌唱'||q.id==='tag:デュエット')?1:q.id.startsWith('voices:')?2:0;
 // Low-confidence estimates (strength < 1, e.g. VocaDB-derived feel
 // initial values) are weak evidence in normal mode, so they must not
 // appear as certain hints here either; confirmed attributes and
 // questions without strengths stay eligible.
 const cand=questions.filter(q=>q.values[idx]===true&&(q.strengths?.[idx]??1)===1&&!/^(fact:|title:|char:|length:|alias:|since:)/.test(q.id))
  .map(q=>({q,trueCount:q.indices?q.indices.size:Array.from(q.values).filter(v=>v===true).length}))
  .filter(x=>x.trueCount>1&&x.trueCount<=songs.length*0.5)
  .sort((a,b)=>stage(a.q)-stage(b.q)||vocalRank(a.q)-vocalRank(b.q)||a.trueCount-b.trueCount);
 const usedKinds={},usedConcepts=new Set(),adoptedVoices=new Set();
 // Individual voices that will actually be shown; a rare second voice
 // (trueCount<=1) is already filtered out of cand, so it must not cause
 // the inclusive multi/cast hints to be dropped.
 const shownVoices=cand.filter(({q})=>q.id.startsWith('voices:')).slice(0,multiVoice?1:2).map(({q})=>q.id.slice(7));
 const pVoice={'p:鏡音P':['リン','レン'],'p:ミクP':['ミク'],'p:GUMIP':['GUMI'],'p:flowerP':['flower'],'p:IA P':['IA'],'p:ユキP':['ユキ'],'p:テトP':['テト'],'p:LilyP':['Lily']};
 const concept=id=>({'multi':'multiVoice','tag:複数歌唱':'multiVoice','tag:デュエット':'multiVoice','feel:速さ感':'speed','moods:疾走':'speed','tag:高速':'speed','feel:電子感':'elec','genres:電子':'elec','tag:電子':'elec','genres:EDM':'elec','feel:泣き':'cry','moods:切ない':'cry','moods:感動':'cry','moods:切実':'cry','feel:物語性':'story','tag:物語':'story','feel:明るさ':'bright','moods:爽快':'bright','moods:かわいい':'bright','feel:ライブ熱':'live','tag:コール':'live','tag:拳':'live','tag:合唱':'live','tag:大サビ':'live','genres:和風':'wafu','tag:和風':'wafu','tag:初期':'era','genres:ロック':'rock','tag:ロック':'rock','tag:バンド':'rock','tag:ギター':'rock','p:バンドP':'rock'}[id]||(/^nico:/.test(id)?'nico':/^era:/.test(id)?'era':undefined));
 for(const {q} of cand){
  const c=concept(q.id);if(c&&usedConcepts.has(c))continue;
  if((q.id==='multi'||q.id==='tag:複数歌唱'||q.id==='tag:デュエット')&&shownVoices.length>=2)continue;
  if(!multiVoice&&shownVoices.length&&q.id.startsWith('cast:'))continue;
  if(multiVoice&&q.id.startsWith('voices:')&&adoptedVoices.size>=1)continue;
  if(pVoice[q.id]&&pVoice[q.id].some(v=>adoptedVoices.has(v)))continue;
  if(q.id==='p:複数P'&&(multiVoice||adoptedVoices.size>=2))continue;
  const key=/^(voices:|cast:|multi$)/.test(q.id)?'vocal':q.id.split(':')[0];
  if((usedKinds[key]||0)>=(key==='vocal'&&multiVoice?3:2))continue;
  if(c)usedConcepts.add(c);
  usedKinds[key]=(usedKinds[key]||0)+1;
  if(q.id.startsWith('voices:'))adoptedVoices.add(q.id.slice(7));
  hints.push({kind:q.kind,text:q.text});
  if(hints.length>=18)break;
 }
 if(song.clue)hints.push({kind:'ディープな手がかり',text:song.clue});
 hints.push({kind:'クリエイター',text:'クリエイターは '+song.producer+' だよ'});
 const t=[...song.title];hints.push({kind:'タイトル',text:'タイトルは'+t.length+'文字だよ'});
 hints.push({kind:'タイトル',text:'タイトルは「'+t[0]+'」から始まるよ'});
 return hints;
}
const normTitle=t=>String(t).normalize('NFKC').toLowerCase().replace(/[\s　・･!！?？.。,、~〜\-_=+*＊'’"“”「」『』()（）[\]【】]/g,'');
function startReverse(level){
 const pool=revPool(level);
 if(!pool.length){showReverseHome();return}
 const song=pool[Math.floor(Math.random()*pool.length)];
 rev={level,song,hints:revHints(song),shown:1,misses:0,done:false};
 renderReverse('', '', true);
}
function renderReverse(msg='',focusAction='',newRound=false){
 setMode('reverse');
 const levelName={easy:'イージー',normal:'ノーマル',hard:'ハード'}[rev.level];
 app.innerHTML=`<section class="game reverse-game"><div class="game-top"><span>曲当てモード <b>${levelName}</b></span><span class="game-status">ヒント ${rev.shown} / ${rev.hints.length}</span></div><div class="meter"><i style="width:${Math.round(rev.shown/rev.hints.length*100)}%"></i></div>
 <div class="play-layout">${stage(rev.done?'celebrate':'think')}<div class="play-controls">
 <div class="prompt"><div class="question"><span class="kind">探偵が選んだ曲</span><h2 tabindex="-1">この曲、わかるかな？</h2></div></div>
 <ol class="evidence open rev-hints">${rev.hints.slice(0,rev.shown).map((h,i)=>`<li class="${i===rev.shown-1?'latest':''}"><span class="rev-hint-text">${esc(h.text)}</span><span class="rev-hint-kind">${esc(h.kind)}</span></li>`).join('')}</ol>
 ${msg?`<p class="tip rev-feedback" role="status">${esc(msg)}</p>`:''}
 ${rev.done?`<div class="result-card"><h1 tabindex="-1">${esc(rev.song.title)}</h1><div class="producer">${esc(rev.song.producer)}</div><div class="meta">${rev.song.year}年 ・ ${esc(rev.song.voices.join(' / '))}</div>${videoMarkup(rev.song)}</div>
 <div class="result-actions rev-result-actions"><button class="primary" data-act="reverse-again">もう1曲！</button><button class="secondary" data-act="reverse-level">曲当てトップへ</button><button class="plain" data-act="rev-home">推理モードへ</button></div>`
 :`<div class="rev-answer-bar"><div class="empty-field"><label>曲名<input id="rev-answer" placeholder="曲名を入力" autocomplete="off" enterkeyhint="go"></label></div>
 <div class="result-actions"><button class="primary" data-act="rev-guess">わかった！</button><button class="secondary" data-act="rev-hint" ${rev.shown>=rev.hints.length?'disabled':''}>ヒント！</button></div>
 <button class="plain" data-act="rev-giveup">答えを教えて</button></div>`}
 </div></div></section>`;
 const hintsEl=app.querySelector('.rev-hints'),latest=hintsEl?.querySelector('.latest');
 const input=document.getElementById('rev-answer');
 if(input)input.addEventListener('keydown',e=>{
  if(e.key!=='Enter'||e.isComposing||e.keyCode===229)return;
  e.preventDefault();action('rev-guess');
 });
 if(rev.done){
  const title=app.querySelector('.reverse-game .result-card h1');
  title?.focus?.({preventScroll:true});title?.scrollIntoView?.({block:'center',inline:'nearest',behavior:'instant'});
  return;
 }
 // Do not open the mobile keyboard or jump to an empty answer at round start.
 if(newRound){window.scrollTo(0,0);app.querySelector('.reverse-game .question h2')?.focus?.({preventScroll:true});}
 else if(focusAction){
  let control=app.querySelector('[data-act="'+focusAction+'"]');
  if(control?.disabled)control=app.querySelector('[data-act="rev-guess"]');
  control?.focus?.({preventScroll:true});
 }
 revealLatestHint(hintsEl,latest);
 const feedback=app.querySelector('.rev-feedback');
 if(feedback&&focusAction==='rev-guess')feedback.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
}
function revealLatestHint(hintsEl,latest){
 if(hintsEl&&latest){
  // Scroll the hint list immediately; a hint taller than the list starts at its first line.
  const listRect=hintsEl.getBoundingClientRect(), rowRect=latest.getBoundingClientRect();
  hintsEl.scrollTop=rowRect.height>hintsEl.clientHeight
   ?hintsEl.scrollTop+rowRect.top-listRect.top-hintsEl.clientTop
   :hintsEl.scrollHeight;
  // Only move the page if the latest hint would otherwise be off-screen.
  const row=latest.getBoundingClientRect(),list=hintsEl.getBoundingClientRect();
  const top=window.visualViewport?.offsetTop||0, bottom=top+(window.visualViewport?.height||window.innerHeight);
  if(Math.max(row.top,list.top)<top||Math.min(row.bottom,list.bottom)>bottom)
   hintsEl.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
  // When the latest hint and the two main controls fit together, keep both visible.
  const buttons=app.querySelector('.rev-answer-bar .result-actions');
  const actions=buttons?.getBoundingClientRect();
  const hintTop=Math.max(latest.getBoundingClientRect().top,hintsEl.getBoundingClientRect().top);
  if(actions&&actions.bottom>bottom&&actions.bottom-hintTop<=bottom-top-4)
   window.scrollBy({top:actions.bottom-bottom+4,left:0,behavior:'instant'});
 }
}
function addReverseHint(){
 if(!rev||rev.done||rev.shown>=rev.hints.length)return;
 rev.shown++;
 const list=app.querySelector('.rev-hints'),h=rev.hints[rev.shown-1];
 list.querySelector('.latest')?.classList.remove('latest');
 const row=document.createElement('li');
 row.className='latest';
 const text=document.createElement('span');text.className='rev-hint-text';text.textContent=h.text;
 const kind=document.createElement('span');kind.className='rev-hint-kind';kind.textContent=h.kind;
 row.append(text,kind);list.append(row);
 app.querySelector('.reverse-game .game-status').textContent='ヒント '+rev.shown+' / '+rev.hints.length;
 app.querySelector('.reverse-game .meter i').style.width=Math.round(rev.shown/rev.hints.length*100)+'%';
 app.querySelector('.rev-feedback')?.remove();
 const input=document.getElementById('rev-answer');input.value='';
 const btn=app.querySelector('[data-act="rev-hint"]');
 btn.disabled=rev.shown>=rev.hints.length;
 (btn.disabled?app.querySelector('[data-act="rev-guess"]'):btn).focus({preventScroll:true});
 revealLatestHint(list,row);
}

function showReverseHome(){
 setMode('reverse');
 app.innerHTML=`<section class="hero"><div><div class="eyebrow">曲当てモード</div><h1>今度は君が<br>当てる番<em>！</em></h1><p class="intro">${esc(detective())}が曲を1つ選ぶよ。ヒントを頼りに曲名を当ててね。</p>${chooser()}
 <div class="choose rev-levels" role="group" aria-label="難易度"><button type="button" data-act="rev-easy"><strong>イージー</strong><small>有名曲</small></button><button type="button" data-act="rev-normal"><strong>ノーマル</strong><small>よく知られた曲</small></button><button type="button" data-act="rev-hard"><strong>ハード</strong><small>全曲</small></button></div>
 <button class="plain" data-act="rev-home">推理モードへ</button></div><div class="visual">${wave()}${bot('idea')}<div class="lab">${esc(detective())}</div></div></section>`;
}

function respond(a){if(mode!=='game'||!current)return;history.push({q:current,answer:a});advance(false,undefined,a)}
function action(a){switch(a){
 case 'ichika':case 'kaito':case 'note':selectPlayer(a);break;
 case 'start':beginRound();break;
 case 'resume':advance(true);break;
 case 'back':if(history.length){const h=history.pop();current=h.q;renderQuestion(rank(songs,history,excluded));save()}break;
 case 'evidence':showEvidence=!showEvidence;app.querySelector('.evidence').classList.toggle('open',showEvidence);app.querySelector('[data-act=evidence]').setAttribute('aria-expanded',String(showEvidence));break;
 case 'quit':save();showHome();break;
 case 'win':reportPlay({result:'win',guessed_song_id:result?.dbId??null,correct_song_id:result?.dbId??null});showWin();break;
 case 'reject':excluded.push(result.id);if(excluded.length>=6){showMiss();break}advance(true,'puzzled');break;
 case 'miss':showMiss();break;
 case 'home':clear();showHome();break;
 case 'record':{const title=document.getElementById('missing-title').value.trim(),producer=document.getElementById('missing-p').value.trim(),mv=document.getElementById('missing-mv')?.value.trim()||'',desc=document.getElementById('missing-desc')?.value.trim()||'';if(!title){document.getElementById('toast').textContent='曲名を入力してください';return}try{let list=JSON.parse(localStorage.getItem('million-code-missing')||'[]');list.push({title,producer,date:new Date().toISOString()});localStorage.setItem('million-code-missing',JSON.stringify(list));const toast=document.getElementById('toast');toast.textContent='記録中…';reportPlay({result:'lose',guessed_song_id:result?.dbId??null,new_song:producer?{producer,title,clue:desc,...parseVideoUrl(mv)}:undefined}).then(r=>{toast.textContent=!API||!producer?'この端末に記録しました。':r?.registered_new?'新しい曲として登録しました！次回から当てられるよう学習します♪':r?'この曲は収録済みでした。属性を学習して強化しました！':'記録に失敗しました。通信を確認してね。';})}catch{document.getElementById('toast').textContent='保存できませんでした。'}break;}
 case 'reverse':if(rev&&!rev.done)renderReverse();else showReverseHome();break;
 case 'reverse-level':rev=null;showReverseHome();window.scrollTo(0,0);break;
 case 'rev-home':rev=null;showHome();window.scrollTo(0,0);break;
 case 'rev-easy':startReverse('easy');break;
 case 'rev-normal':startReverse('normal');break;
 case 'rev-hard':startReverse('hard');break;
 case 'reverse-again':startReverse(rev.level);break;
 case 'rev-hint':addReverseHint();break;
 case 'rev-giveup':rev.done=true;renderReverse('答えはこれだよ。次は当てよう！');break;
 case 'rev-guess':{const v=document.getElementById('rev-answer')?.value||'';if(!v.trim()){renderReverse('曲名を入力してね', 'rev-guess');break}
  if(normTitle(v)&&normTitle(v)===normTitle(rev.song.title)){rev.done=true;renderReverse('大正解！ ヒント'+rev.shown+'個で当てたね🎉');}
  else{rev.misses++;renderReverse('違うみたい… 次のヒントを見るか、もう一度考えてみて', 'rev-guess');}break;}
 case 'share':{const text=`ボカロ探偵 MILLION CODE が「${result.title} / ${result.producer}」を${history.length}問で当てた！\n${location.href}`;if(navigator.share){navigator.share({text}).catch(()=>{})}else if(navigator.clipboard){navigator.clipboard.writeText(text).then(()=>document.getElementById('toast').textContent='コピーしました。').catch(()=>{})}else document.getElementById('toast').textContent=text;break;}
}}
app.addEventListener('click',e=>{const btn=e.target.closest('button');if(!btn)return;if(btn.dataset.answer)respond(btn.dataset.answer);else if(btn.dataset.act)action(btn.dataset.act)});
document.addEventListener('keydown',e=>{if(mode!=='game'||e.altKey||e.metaKey||e.ctrlKey||e.target.matches('input,textarea')||document.getElementById('help').open)return;const a={1:'yes',2:'no',3:'likely',4:'unlikely',5:'unknown'}[e.key];if(a){e.preventDefault();respond(a)}});
const modeToggle=document.getElementById('modeToggle');
if(modeToggle)modeToggle.onclick=()=>{if(!songs.length)return;if(mode==='reverse'){showHome();}else if(rev&&!rev.done){renderReverse();}else{showReverseHome();}};
const help=document.getElementById('help');document.getElementById('about').onclick=()=>help.showModal();help.querySelector('.close').onclick=document.getElementById('helpClose').onclick=()=>help.close();
const players=[
 {id:'ichika',label:'重度のミク廃',name:'星乃一歌'},
 {id:'kaito',label:'ベテラン',name:'KAITO'},
 {id:'note',label:'自認ボカロ',name:'初音ミク'}
];
let player=players[0];
try{player=players.find(p=>p.id===localStorage.getItem('million-player'))||player}catch{}
document.body.dataset.player=player.id;
const detective=()=>player.name;
function chooser(){
 return `<div class="choose" role="group" aria-label="プレイヤータイプ">${players.map(p=>`<button type="button" data-act="${p.id}" aria-pressed="${player===p}"><strong>${p.label}</strong><small>${p.name}</small></button>`).join('')}</div>`;
}
function selectPlayer(id){
 player=players.find(p=>p.id===id);
 document.body.dataset.player=id;
 try{localStorage.setItem('million-player',id)}catch{}
 if(mode==='reverse')showReverseHome();else showHome();
 app.querySelector('.choose [aria-pressed=true]').focus({preventScroll:true});
}
// --- Backend API integration ---
const API=(typeof window!=='undefined'&&window.MILLION_CODE_API)||'';
function apiSongs(data){
 const kinds={voice:'voices',genre:'genres',mood:'moods',tag:'tags'};
 return data.songs.map((s,i)=>{
  const song={id:String(i+1),dbId:s.id,producer:s.producer,title:s.title,year:s.year,voices:[],genres:[],moods:[],tags:[],clue:s.clue||'',publishedAt:s.published_at||null,viewCount:s.view_count||null,weights:{},confidences:{}};
  for(const a of s.attributes||[]){
   song.weights[a.kind+':'+a.name]=a.weight;
   if(typeof a.confidence==='number')song.confidences[a.kind+':'+a.name]=a.confidence;
   if(kinds[a.kind]&&a.weight>0)song[kinds[a.kind]].push(a.name);
  }
  if(s.video_id&&!videos[s.producer+'|'+s.title])videos[s.producer+'|'+s.title]={provider:s.video_provider,id:s.video_id,source:s.source};
  // Newly learned songs may lack year/voices yet; keep them visible and guessable.
  if(!song.year)song.year=new Date().getFullYear();
  if(!song.voices.length)song.voices=['不明'];
  return song;
 }).filter(s=>s.producer&&s.title);
}
const ANSWER_VALUE={yes:1,likely:.5,unknown:0,unlikely:-.5,no:-1};
function parseVideoUrl(url){
 if(!url)return {};
 const yt=url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
 if(yt)return {video_provider:'youtube',video_id:yt[1],source:url};
 const nico=url.match(/nicovideo\.jp\/watch\/(sm\d+)/);
 if(nico)return {video_provider:'nico',video_id:nico[1],source:url};
 return {source:url};
}
function reportPlay(payload){
 if(!API)return Promise.resolve(null);
 const kinds={voices:'voice',genres:'genre',moods:'mood',tags:'tag',tag:'tag',feel:'feel'};
 const answers=history.map(h=>{
  const [field,...rest]=h.q.id.split(':');
  const base={qid:h.q.id,answer:ANSWER_VALUE[h.answer]??0};
  return kinds[field]?{...base,kind:kinds[field],name:rest.join(':')}:base;
 });
 return fetch(API+'/api/plays',{method:'POST',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({...payload,answers})}).then(r=>r.ok?r.json():null).catch(()=>null);
}
class CatalogQuotaError extends Error {}
async function loadData(){
 if(!API)throw Error('Catalog API is not configured');
 const r=await fetch(API+'/api/songs');
 if(!r.ok){
  if(r.status===429 || r.status===500 || r.status===503){
   const detail=await r.json().catch(()=>null);
   if(/exceeded D1['’]s free tier daily row (read|write) limit/i.test(String(detail?.error||'')))throw new CatalogQuotaError();
  }
  throw Error('Catalog unavailable');
 }
 const data=await r.json();
 if(!Array.isArray(data?.songs))throw Error('Invalid catalog');
 const list=apiSongs(data);
 if(list.length<100)throw Error('Incomplete catalog');
 const videoMap=await fetch('videos.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
 // The D1 catalogue is authoritative for video corrections. Static metadata
 // may fill a missing reference only; it must never overwrite a D1 video.
 videos={...videoMap,...videos};
 return list;
}
function quotaRestMarkup(){
 const sleepers=[
  {image:'sleep-miku.webp',alt:'布団で眠る初音ミク'},
  {image:'sleep-kaito.webp',alt:'布団で眠るKAITO'},
  {image:'sleep-ichika.webp',alt:'ベッドで眠る星乃一歌'}
 ];
 const sleeper=sleepers[Math.floor(Math.random()*sleepers.length)];
 return `<section class="quota-rest" role="status"><img class="quota-rest-art" src="${sleeper.image}" alt="${sleeper.alt}" width="480" height="480"><h1>たくさん遊んでお休み中だよ</h1><p class="intro">午前9時ごろにまた来てね（日本時間）</p></section>`;
}
if(modeToggle)modeToggle.disabled=true;
loadData().then(list=>{questions=makeQuestions(list);songs=list;restore();document.getElementById('footstats').textContent=`${songs.length}曲 / ${new Set(songs.map(x=>x.producer)).size}組`;if(modeToggle)modeToggle.disabled=false;((typeof location!=='undefined'&&location.hash==='#/challenge')?showReverseHome():showHome())}).catch(e=>{
 app.innerHTML=e instanceof CatalogQuotaError
  ?quotaRestMarkup()
  :'<section class="hero"><div role="status"><h1>今は曲を読み込めないみたい</h1><p class="intro">少し時間をおいて、また来てね。</p></div></section>';
});

if(window.addEventListener)window.addEventListener('hashchange',()=>{if(!songs.length)return;if(mode==='game'||(mode==='reverse'&&rev&&!rev.done))return;if(location.hash==='#/challenge'&&mode!=='reverse')showReverseHome();else if(location.hash!=='#/challenge'&&mode==='reverse')showHome();});
