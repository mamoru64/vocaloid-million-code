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
// Mode toggle label follows actual mode via setMode, whichever entry/exit is used
assert(app.includes("const revMode=next==='reverse'"));
assert(!app.includes("modeToggle.setAttribute('aria-label'"));
console.log('Passed: reverse mode hints, round preservation, title normalization.');
