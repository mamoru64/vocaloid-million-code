/* Browser-level UI checks. All catalogue and play calls are intercepted; no production D1. */
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(process.env.UI_APP_ROOT || path.join(__dirname, '..'), 'dist');
const tags = ['コール','合唱','低音','物語','静寂','高速','電子','ロック','弾幕','ダンス','ネットミーム','複数歌唱','ゲーム','マジミラ過去公演曲','夏','花','宇宙','ピアノ','創作','企業企画'];
const songs = Array.from({length: 120}, (_, i) => ({
  id: i+1, producer: 'モックP'+(i%8), title: 'テスト曲'+(i+1), year: 2008+i%19,
  clue: 'これは長いヒントの表示確認です。曲名を入力する操作とヒントを読み返す操作が重ならず、最新の文章の先頭から最後まで読めることを確認します。',
  attributes: [
    {kind:'voice',name:['リン','レン','ミク','KAITO','MEIKO','テト'][i%6],weight:1},
    ...['ロック','ポップ','電子','ジャズ'].filter((_,j)=>(i+j)%4<2).map(name=>({kind:'genre',name,weight:1})),
    ...['疾走','切ない','不穏','かわいい'].filter((_,j)=>(i+j)%4<2).map(name=>({kind:'mood',name,weight:1})),
    ...tags.filter((_,j)=>(i+j)%5<2).map(name=>({kind:'tag',name,weight:1}))
  ]
}));
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json'};
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost');
  const file=path.resolve(root, '.'+(url.pathname==='/'?'/index.html':url.pathname));
  if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
  try{res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(fs.readFileSync(file));}
  catch{res.writeHead(404).end();}
});
const failures=[];
function check(condition,message){if(!condition){failures.push(message);console.error('FAIL:',message);}}
async function state(page){
 return page.evaluate(()=>{
   const rect=s=>{const n=document.querySelector(s);if(!n)return null;const b=n.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:b.height};};
   const list=document.querySelector('.rev-hints'), input=document.querySelector('#rev-answer');
   const current=document.activeElement;
   return {height:innerHeight,y:scrollY,active:current?.id||current?.dataset.act||current?.dataset.answer||current?.tagName,
     latest:rect('.rev-hints .latest'),list:rect('.rev-hints'),bar:rect('.rev-answer-bar'),
     input:rect('#rev-answer'),value:input?.value, hint:rect('[data-act=rev-hint]'),
     scrollTop:list?.scrollTop,clientHeight:list?.clientHeight,scrollHeight:list?.scrollHeight,
     overflow:document.documentElement.scrollWidth>innerWidth};
 });
}
function visibleLatest(s,label){
 check(!s.overflow,label+' no horizontal overflow');
 check(s.latest&&s.list,label+' latest hint and list present');
 if(!s.latest||!s.list)return;
 const top=Math.max(s.list.top,0),bottom=Math.min(s.list.bottom,s.height);
 const fits=s.latest.height<=s.clientHeight-2;
 if(fits)check(s.latest.top>=top-2&&s.latest.bottom<=bottom+2,label+' latest hint fully visible');
 else check(s.latest.top>=top-2&&s.latest.top<bottom,label+' long hint begins inside visible list');
 check(!s.bar||s.latest.bottom<=s.bar.top+2,label+' answer controls do not cover the latest hint');
}
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
 for(const [width,height] of [[320,568],[375,667],[390,844],[844,390],[1024,768]]){
  const label=width+'x'+height, blocked=[];
  const page=await browser.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900,deviceScaleFactor:1,reducedMotion:'reduce'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let catalogCalls=0;
  await page.route('**/*',route=>{
   const u=route.request().url();
   if(u===base+'/config.js')return route.fulfill({contentType:'text/javascript',body:'window.MILLION_CODE_API=location.origin;'});
   if(u===base+'/api/songs'){catalogCalls++;return route.fulfill({json:{songs}});}
   if(u===base+'/api/plays')return route.fulfill({json:{}});
   if(u.startsWith(base+'/'))return route.continue();
   blocked.push(u);return route.abort();
  });
  await page.addInitScript(()=>{Math.random=()=>.01;});
  await page.goto(base);
  const btn=act=>page.locator('[data-act="'+act+'"]');
  await btn('reverse').click();await btn('rev-hard').click();
  await page.waitForTimeout(100);
  let s=await state(page); console.log(label,'start',JSON.stringify(s));
  check(s.active!=='rev-answer',label+' does not auto-focus the answer input');
  visibleLatest(s,label+' first hint');
  check(s.hint.top>=-2&&s.hint.bottom<=height+2,label+' first hint button in view');
  check(await page.locator('#modeToggle').isDisabled(),label+' mode locked during play');
  const total=Number((await page.locator('.game-status').innerText()).split('/').at(-1));
  check(total>=6,label+' mock provides enough hints');
  await page.evaluate(()=>{window.__answerNode=document.querySelector('#rev-answer');window.__mascotNode=document.querySelector('.kaito-stage .mascot');});
  for(let i=1;i<total;i++){
   if(i===Math.ceil(total/2))await page.locator('.rev-hints').evaluate(el=>{el.scrollTop=0;});
   await page.locator('#rev-answer').fill('取り下げる入力');
   await btn('rev-hint').click();await page.waitForTimeout(80);
   s=await state(page);
   visibleLatest(s,label+' hint '+(i+1));
   check(s.value==='',label+' hint clears input');
   check(await page.evaluate(()=>window.__answerNode===document.querySelector('#rev-answer')&&window.__mascotNode===document.querySelector('.kaito-stage .mascot')),label+' hint does not replace answer or mascot');
   check(s.hint.top>=-2&&s.hint.bottom<=height+2,label+' hint button remains in view');
   check(s.active===(i+1===total?'rev-guess':'rev-hint'),label+' hint retains a usable focus target');
   if(i===total-1)console.log(label,'last hint',JSON.stringify(s));
  }
  check(await btn('rev-hint').isDisabled(),label+' last hint disables further hints');
  await page.locator('#rev-answer').fill('変換中');
  await page.locator('#rev-answer').dispatchEvent('keydown',{key:'Enter',isComposing:true,bubbles:true});
  check((await page.locator('#rev-answer').inputValue())==='変換中',label+' IME Enter does not submit');
  await btn('rev-guess').click();
  check((await page.locator('.reverse-game .tip').innerText()).includes('違う'),label+' incorrect guess shows feedback');
  await btn('rev-giveup').click();await page.waitForTimeout(80);
  check(await page.locator('.reverse-game .result-card h1').isVisible(),label+' give up reveals result');
  const result=await page.locator('.reverse-game .result-card h1').boundingBox();
  check(result.y>=-2&&result.y+result.height<=height+2,label+' result title is in viewport');
  await btn('rev-home').click();await btn('start').click();
  for(let i=0;i<5;i++)await page.locator('[data-answer=unknown]').click();
  check((await page.locator('.game-top').innerText()).includes('06'),label+' normal mode still advances');
  await btn('evidence').click();
  await page.locator('.evidence li').last().scrollIntoViewIfNeeded();
  await page.locator('[data-answer=unknown]').click();
  check((await page.evaluate(()=>scrollY))<=2,label+' new normal question returns to top');
  check(await page.evaluate(()=>document.activeElement?.dataset.answer)==='unknown',label+' normal answer focus retained');
  check(catalogCalls===1,label+' only mock catalogue load');
  check(!errors.length,label+' no page errors: '+errors.join('; '));
  check(!blocked.length,label+' no external requests: '+blocked.join('; '));
  await page.close();
  const rest=await browser.newPage({viewport:{width,height},isMobile:width<900,hasTouch:width<900,deviceScaleFactor:1,reducedMotion:'reduce'});
  const roll=width===375?.4:width===390?.8:0;
  const expected=roll===.4?'kaito':roll===.8?'ichika':'miku';
  await rest.addInitScript(value=>{Math.random=()=>value;},roll);
  const restErrors=[],restBlocked=[];
  rest.on('pageerror',e=>restErrors.push(e.message));
  let restCalls=0;
  await rest.route('**/*',route=>{
   const u=route.request().url();
   if(u===base+'/config.js')return route.fulfill({contentType:'text/javascript',body:'window.MILLION_CODE_API=location.origin;'});
   if(u===base+'/api/songs'){restCalls++;return route.fulfill({status:500,json:{error:"D1_ERROR: Your account has exceeded D1's free tier daily row read limit."}});}
   if(u.startsWith(base+'/'))return route.continue();
   restBlocked.push(u);return route.abort();
  });
  await rest.goto(base);
  await rest.locator('.quota-rest-art').waitFor();
  await rest.locator('.quota-rest-art').evaluate(img=>img.decode());
  const layout=await rest.evaluate(()=>{
   const rect=selector=>document.querySelector(selector).getBoundingClientRect();
   const art=document.querySelector('.quota-rest-art');
   return {src:art.getAttribute('src'),width:art.naturalWidth,h1:rect('.quota-rest h1').width,main:rect('main').width,
    message:rect('.quota-rest .intro').bottom,overflow:document.documentElement.scrollWidth>innerWidth};
  });
  check(layout.src==='sleep-'+expected+'.webp'&&layout.width>0,label+' correct random sleeping art loaded');
  check(layout.h1>=layout.main-2&&!layout.overflow,label+' rest title uses full width without horizontal overflow');
  check(layout.message<=height+2,label+' rest message is visible');
  check(restCalls===1&&!restErrors.length&&!restBlocked.length,label+' rest uses one mocked API request only');
  await rest.close();
 }
 }finally{await browser.close();server.close();}
 assert.deepEqual(failures,[],'UI mock regressions');
 console.log('Mock UI passed all viewport sizes without production API calls.');
})().catch(e=>{console.error(e);server.close();process.exit(1);});
