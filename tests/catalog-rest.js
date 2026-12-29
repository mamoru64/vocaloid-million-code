const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const app=fs.readFileSync(__dirname+'/../dist/app.js','utf8');
async function boot(response){
 const els={}, handlers={}, calls=[];
 const mk=()=>({innerHTML:'',dataset:{},setAttribute(){},addEventListener(){},querySelector:()=>mk()});
 const document={body:{dataset:{}},getElementById:id=>els[id]??=mk(),addEventListener(){}};
 const ctx={document,localStorage:{getItem:()=>null},location:{hash:'#/challenge'},MILLION_CODE_API:'https://catalog.test',
  addEventListener:(event,fn)=>handlers[event]=fn,
  fetch:async url=>{calls.push(url);return response()}};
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
(async()=>{
 const failure=error=>({ok:false,status:500,json:async()=>({error})});
 const quota=await boot(()=>failure("D1_ERROR: Your account has exceeded D1's free tier daily row read limit."));
 assert.match(quota,/たくさん遊んでお休み中だよ/);
 assert.match(quota,/午前9時ごろにまた来てね/);
 for(const request of [()=>failure('unexpected'),()=>Promise.reject(new Error('offline')),()=>({ok:true,json:async()=>({songs:[]})})]){
  const html=await boot(request);
  assert.match(html,/今は曲を読み込めないみたい/);
  assert.doesNotMatch(html,/午前9時/);
 }
 console.log('Passed: quota, unrelated error, offline, empty response; no fallback requests.');
})().catch(error=>{console.error(error);process.exitCode=1});
