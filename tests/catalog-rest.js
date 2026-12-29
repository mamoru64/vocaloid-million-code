const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const app=fs.readFileSync(__dirname+'/../dist/app.js','utf8');
async function boot(response,random=.01){
 const els={}, handlers={}, calls=[];
 const mk=()=>({innerHTML:'',dataset:{},setAttribute(){},addEventListener(){},querySelector:()=>mk()});
 const document={body:{dataset:{}},getElementById:id=>els[id]??=mk(),addEventListener(){}};
 const ctx={document,localStorage:{getItem:()=>null},location:{hash:'#/challenge'},MILLION_CODE_API:'https://catalog.test',
  addEventListener:(event,fn)=>handlers[event]=fn,
  fetch:async url=>{calls.push(url);return response()}};
 ctx.Math=Object.create(Math);ctx.Math.random=()=>random;
 ctx.window=ctx;
 vm.runInNewContext(app,ctx);
 await new Promise(resolve=>setImmediate(resolve));
 const html=els.app.innerHTML;
 assert.equal(els.modeToggle.disabled,true);
 handlers.hashchange();
 els.modeToggle.onclick();
 assert.equal(els.app.innerHTML,html);
 assert.deepEqual(calls,['https://catalog.test/api/songs']);
 return html;
}
async function verifyVideoPrecedence(){
 const els={},calls=[];
 const mk=()=>({innerHTML:'',dataset:{},setAttribute(){},addEventListener(){},querySelector:()=>mk()});
 const document={body:{dataset:{}},getElementById:id=>els[id]??=mk(),addEventListener(){}};
 const rows=Array.from({length:100},(_,i)=>({id:i+1,producer:'モックP',title:'曲'+i,year:2025,
  ...(i===0?{video_provider:'youtube',video_id:'NewVideo001',source:'https://www.youtube.com/watch?v=NewVideo001'}:{}),
  attributes:[{kind:'voice',name:'ミク',weight:1}]}));
 const videoMap={'モックP|曲0':{provider:'youtube',id:'OldVideo001'},'モックP|曲1':{provider:'nico',id:'sm12345'}};
 const ctx={document,localStorage:{getItem:()=>null},location:{hash:'#/challenge'},MILLION_CODE_API:'https://catalog.test',
  makeQuestions:()=>[],addEventListener(){},
  fetch:async url=>{calls.push(url);return {ok:true,json:async()=>url.endsWith('/api/songs')?{songs:rows}:videoMap}}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(app,ctx);
 await new Promise(resolve=>setImmediate(resolve));
 const first=vm.runInContext('videoMarkup(songs[0])',ctx);
 const second=vm.runInContext('videoMarkup(songs[1])',ctx);
 const third=vm.runInContext('videoMarkup(songs[2])',ctx);
 assert.match(first,/youtube-nocookie\.com\/embed\/NewVideo001/);
 assert.match(first,/youtube\.com\/watch\?v=NewVideo001/);
 assert.doesNotMatch(first,/OldVideo001/);
 assert.match(second,/embed\.nicovideo\.jp\/watch\/sm12345/);
 assert.match(third,/YouTubeで曲を探す/);
 assert.deepEqual(calls,['https://catalog.test/api/songs','videos.json']);
 console.log('Passed: D1 video correction overrides stale static reference; legacy missing-video behavior preserved.');
}
(async()=>{
 const failure=error=>({ok:false,status:500,json:async()=>({error})});
 for(const [random,name] of [[0,'miku'],[.34,'kaito'],[.999,'ichika']]){
  const quota=await boot(()=>failure("D1_ERROR: Your account has exceeded D1's free tier daily row read limit."),random);
  assert.match(quota,/たくさん遊んでお休み中だよ/);
  assert.match(quota,/午前9時ごろにまた来てね/);
  assert.match(quota,/class="quota-rest" role="status"/);
  assert.match(quota,new RegExp('src="sleep-'+name+'\\.webp"'));
  assert.equal((quota.match(/sleep-[a-z]+\.webp/g)||[]).length,1);
 }
 for(const request of [()=>failure('unexpected'),()=>Promise.reject(new Error('offline')),()=>({ok:true,json:async()=>({songs:[]})})]){
  const html=await boot(request);
  assert.match(html,/今は曲を読み込めないみたい/);
  assert.doesNotMatch(html,/午前9時|quota-rest|sleep-.*\.webp/);
 }
 console.log('Passed: quota, unrelated error, offline, empty response; no fallback requests.');
 await verifyVideoPrecedence();
})().catch(error=>{console.error(error);process.exitCode=1});
