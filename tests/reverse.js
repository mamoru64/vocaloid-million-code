const fs=require('fs'),assert=require('assert/strict');
const app=fs.readFileSync(__dirname+'/../dist/app.js','utf8');
// Indexed (Proxy) questions must be read by index, not Array.from
assert(app.includes('q.values[idx]===true'));
assert(app.includes('q.indices?q.indices.size'));
// Reverse mode must not clear the saved normal round
assert(app.includes("case 'rev-home':rev=null;showHome();"));
assert(!/data-act="home">ホーム<\/button><\/div><div class="visual">/.test(app));
// Empty normalized answers never match; long vowel mark is kept
const normTitle=t=>String(t).normalize('NFKC').toLowerCase().replace(/[\s　・･!！?？.。,、~〜\-_=+*＊'’"“”「」『』()（）[\]]/g,'');
assert.equal(normTitle('！！！'),'');
assert.equal(normTitle('テレパシ'),'テレパシ');
assert.notEqual(normTitle('カー'),normTitle('カ'));
assert.notEqual(normTitle('ルマ'),normTitle('ルーマー'));
assert.equal(normTitle('ＫＩＮＧ'),'king');
assert(app.includes('normTitle(v)&&normTitle(v)===normTitle(rev.song.title)'));
// Empty catalog guard
assert(app.includes('if(!pool.length)'));
console.log('Passed: reverse mode hints, round preservation, title normalization.');

// DOM-level check: run the real app.js and verify the toggle label always
// names the destination, whichever entry/exit is used.
(async()=>{
 const vm=require('vm');
 const els={};
 const mk=()=>({innerHTML:'',textContent:'',title:'',dataset:{},attrs:{},setAttribute(k,v){this.attrs[k]=v},addEventListener(t,f){this['on_'+t]=f},querySelector:()=>mk(),showModal(){},close(){}});
 const document={body:{dataset:{}},getElementById:id=>els[id]||(els[id]=mk()),addEventListener(){}};
 const tsv=fs.readFileSync(__dirname+'/fixtures/catalog-baseline.tsv','utf8');
 const ctx={document,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},console,
  MILLION_CODE_API:'https://catalog.test',
  fetch:async u=>u==='videos.json'?{ok:true,json:async()=>({})}:{ok:true,json:async()=>({songs:rows})}};
 ctx.window=ctx;ctx.scrollTo=()=>{};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(__dirname+'/../dist/engine.js','utf8'),ctx);
 const rows=vm.runInContext('parseSongs',ctx)(tsv).slice(0,120).map(s=>({...s,attributes:Object.entries({voice:s.voices,genre:s.genres,mood:s.moods,tag:s.tags}).flatMap(([kind,names])=>names.map(name=>({kind,name,weight:1})))}));
 vm.runInContext(fs.readFileSync(__dirname+'/../dist/app.js','utf8'),ctx);
 await new Promise(r=>setTimeout(r,50));
 const toggle=els.modeToggle,click=act=>els.app.on_click({target:{closest:()=>({dataset:{act}})}});
 const label=()=>toggle.attrs['aria-label']+'/'+toggle.title;
 assert.equal(label(),'曲当てモードに切り替え/曲当てモード','home: destination is reverse');
 click('reverse');
 assert.equal(label(),'推理モードに切り替え/推理モード','home button entry: destination is normal');
 click('rev-home');
 assert.equal(label(),'曲当てモードに切り替え/曲当てモード','in-screen exit: destination is reverse');
 toggle.onclick();
 assert.equal(label(),'推理モードに切り替え/推理モード','header entry: destination is normal');
 toggle.onclick();
 assert.equal(label(),'曲当てモードに切り替え/曲当てモード','header exit: destination is reverse');
 console.log('Passed: toggle label destination via DOM for both entries/exits.');
 // A hint dropped by the per-kind cap must not consume its concept:
 // with both feel slots taken, feel:速さ感 is skipped, so moods:疾走
 // (same 'speed' concept, mood slot free) must still be shown.
 const hintTexts=vm.runInContext(`(()=>{
  const mk=(id,text,tc)=>({id,kind:'曲の雰囲気',text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[]}));
  questions=[mk('feel:明るさ','明るい',2),mk('feel:物語性','物語',3),mk('feel:速さ感','速い',4),mk('moods:疾走','疾走',5)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(!hintTexts.includes('速い'),'feel cap drops the third feel hint');
 assert(hintTexts.includes('疾走'),'skipped hint must not consume its concept');
 console.log('Passed: concept registered only for adopted hints.');
 // tag:初期 and era are one concept; nico culture is a separate concept (max 1).
 // So 黎明期 blocks 2009年以前, but a nico hint still shows alongside it.
 const nicoTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[]}));
  questions=[mk('tag:初期','楽曲の特徴','黎明期',2),mk('nico:comments','ニコニコ文化','コメント1万',3),mk('nico:legend','ニコニコ文化','ミリオン',4),mk('era:pre2010','年代','2009年以前',5)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(nicoTexts.includes('黎明期')&&nicoTexts.includes('コメント1万'),'era-frame and nico-frame hints coexist');
 assert(!nicoTexts.includes('ミリオン'),'second nico hint deduped');
 assert(!nicoTexts.includes('2009年以前'),'era hint deduped against tag:初期');
 console.log('Passed: tag:初期/era dedupe, nico separate.');
 // A 2020s song: nico million (reception) and post2020 era (年代) must both show.
 const modernTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[]}));
  questions=[mk('nico:legend','ニコニコ文化','ミリオン',2),mk('era:post2020','年代','2020年以降',3)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(modernTexts.includes('ミリオン')&&modernTexts.includes('2020年以降'),'nico million and post2020 era coexist');
 console.log('Passed: nico culture and modern era coexist.');
 // Rock hints are one concept: genre/tag/producer must not repeat.
 const rockTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[]}));
  questions=[mk('genres:ロック','音楽性','ロック',2),mk('tag:バンド','楽曲の特徴','バンド',3),mk('tag:ギター','楽曲の特徴','ギター',4),mk('p:バンドP','クリエイター','バンドP',5)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert.equal(rockTexts.filter(t=>['ロック','バンド','ギター','バンドP'].includes(t)).length,1,'rock hints deduped to one');
 console.log('Passed: rock concept dedupe.');
 // Vocal hints: individual voices (max 2, duet names kept) replace the
 // inclusive multi/cast questions, and producer voice-profile hints that
 // repeat an adopted voice are suppressed.
 const vocalTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[]}));
  questions=[mk('voices:レン','歌唱音源','レン',2),mk('voices:リン','歌唱音源','リン',3),mk('voices:ミク','歌唱音源','ミク',4),mk('multi','歌唱音源','2種類以上',2),mk('cast:yellow','歌唱音源','リンかレン',3),mk('cast:piapro','歌唱音源','6人の中だけ',4),mk('p:鏡音P','クリエイター','鏡音代表曲',2),mk('p:複数P','クリエイター','複数音源P',3)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(vocalTexts.includes('レン')&&vocalTexts.includes('リン'),'duet voice names both kept');
 assert(!vocalTexts.includes('ミク'),'individual voices capped at 2');
 assert(!vocalTexts.includes('2種類以上')&&!vocalTexts.includes('リンかレン')&&!vocalTexts.includes('6人の中だけ'),'inclusive vocal hints excluded when individual voices shown');
 assert(!vocalTexts.includes('鏡音代表曲')&&!vocalTexts.includes('複数音源P'),'producer voice-profile hints suppressed');
 console.log('Passed: vocal hint dedupe.');
 // Multi-singer songs: inclusive hints (penlight colour, several voices)
 // come before individual names, and only one individual voice is shown.
 const multiTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:['複数歌唱'],voices:['リン','レン','ミク','ルカ','MEIKO','KAITO']}));
  questions=[mk('voices:レン','歌唱音源','レン',2),mk('voices:リン','歌唱音源','リン',3),mk('voices:ミク','歌唱音源','ミク',4),mk('multi','歌唱音源','2種類以上',5),mk('cast:yellow','歌唱音源','ペンライト黄色かオレンジ',5),mk('tag:複数歌唱','楽曲の特徴','複数歌唱',2)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(multiTexts.includes('ペンライト黄色かオレンジ'),'penlight hint displayed');
 assert(multiTexts.indexOf('ペンライト黄色かオレンジ')<multiTexts.indexOf('レン'),'penlight hint before individual voice');
 assert.equal(multiTexts.filter(t=>['2種類以上','複数歌唱'].includes(t)).length,1,'multi and tag share one inclusive slot');
 assert.equal(multiTexts.filter(t=>['レン','リン','ミク'].includes(t)).length,1,'individual voices capped at 1 for multi-singer');
 console.log('Passed: multi-singer vocal priority.');
 // One shown voice + multi: the second voice is too rare to show
 // (trueCount 1), so multi and cast:yellow must coexist with ミク.
 const rareTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[],voices:['ミク','リン']}));
  questions=[mk('voices:ミク','歌唱音源','ミク',4),mk('voices:リン','歌唱音源','リン',1),mk('multi','歌唱音源','2種類以上',2),mk('cast:yellow','歌唱音源','リンかレン',3)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(rareTexts.includes('ミク')&&rareTexts.includes('2種類以上'),'one shown voice coexists with multi');
 assert(rareTexts.includes('リンかレン')&&!rareTexts.includes('リン'),'cast:yellow kept for unshown Rin');
 console.log('Passed: rare second voice keeps multi/cast hints.');
 // Low-confidence estimates (strength < 1) are not certain hints:
 // the estimated feel hint is dropped, while a confirmed feel hint,
 // a same-concept mood hint and other hints remain.
 const lowConfTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc,st)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc),...(st?{strengths:Array.from({length:10},()=>st)}:{})});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'手がかり',tags:[],voices:['ミク']}));
  questions=[mk('feel:速さ感','曲の雰囲気','推定の速さ',2,0.49),mk('feel:明るさ','曲の雰囲気','確定の明るさ',3,1),mk('moods:疾走','音楽性','疾走',4),mk('voices:ミク','歌唱音源','ミク',5)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(!lowConfTexts.includes('推定の速さ'),'low-confidence feel excluded from hints');
 assert(lowConfTexts.includes('確定の明るさ')&&lowConfTexts.includes('疾走'),'confirmed feel and same-concept mood kept');
 assert(lowConfTexts.includes('ミク')&&lowConfTexts.includes('手がかり'),'voice and clue hints kept');
 console.log('Passed: low-confidence estimates excluded from reverse hints.');
 // Solo songs: individual voice first, inclusive hints excluded.
 const soloTexts=vm.runInContext(`(()=>{
  const mk=(id,kind,text,tc)=>({id,kind,text,values:Array.from({length:10},(_,i)=>i<tc)});
  songs=Array.from({length:10},(_,i)=>({title:'曲'+i,producer:'P',clue:'',tags:[],voices:['リン']}));
  questions=[mk('voices:リン','歌唱音源','リン',3),mk('cast:yellow','歌唱音源','ペンライト黄色かオレンジ',2)];
  return revHints(songs[0]).map(h=>h.text);
 })()`,ctx);
 assert(soloTexts.includes('リン')&&!soloTexts.includes('ペンライト黄色かオレンジ'),'solo voice prioritized over inclusive');
 console.log('Passed: solo vocal priority.');
})().catch(e=>{console.error(e);process.exit(1)});

// penlight multi wording
{const fs=require('fs');const e=fs.readFileSync('dist/engine.js','utf8');if(!e.includes('何色のペンライトにするか迷っちゃう？'))throw new Error('multi penlight wording missing');console.log('multi penlight wording ok');}
