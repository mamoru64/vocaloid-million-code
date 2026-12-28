const fs=require('fs'),assert=require('assert/strict');
const app=fs.readFileSync(__dirname+'/../dist/app.js','utf8');
// Indexed (Proxy) questions must be read by index, not Array.from
assert(app.includes('q.values[idx]===true'));
assert(app.includes('q.indices?q.indices.size'));
// Reverse mode must not clear the saved normal round
assert(app.includes("case 'rev-home':rev=null;showHome();break;"));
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
 const tsv=fs.readFileSync(__dirname+'/../dist/song-data.tsv','utf8');
 const ctx={document,localStorage:{getItem:()=>null,setItem(){},removeItem(){}},console,
  fetch:async u=>u.includes('videos')?{ok:true,json:async()=>({})}:{ok:true,text:async()=>tsv}};
 ctx.window=ctx;vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(__dirname+'/../dist/engine.js','utf8'),ctx);
 ctx.API='';
 vm.runInContext(fs.readFileSync(__dirname+'/../dist/app.js','utf8'),ctx);
 await new Promise(r=>setTimeout(r,50));
 const toggle=els.modeToggle,click=act=>els.app.on_click({target:{closest:()=>({dataset:{act}})}});
 const label=()=>toggle.attrs['aria-label']+'/'+toggle.title;
 assert.equal(label(),'逆アキネイターに切り替え/逆アキネイター','home: destination is reverse');
 click('reverse');
 assert.equal(label(),'推理モードに切り替え/推理モード','home button entry: destination is normal');
 click('rev-home');
 assert.equal(label(),'逆アキネイターに切り替え/逆アキネイター','in-screen exit: destination is reverse');
 toggle.onclick();
 assert.equal(label(),'推理モードに切り替え/推理モード','header entry: destination is normal');
 toggle.onclick();
 assert.equal(label(),'逆アキネイターに切り替え/逆アキネイター','header exit: destination is reverse');
 console.log('Passed: toggle label destination via DOM for both entries/exits.');
})().catch(e=>{console.error(e);process.exit(1)});
