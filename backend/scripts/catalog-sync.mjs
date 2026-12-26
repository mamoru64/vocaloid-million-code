import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const catalog = new URL('../../catalog/changes/', import.meta.url);
const live = 'https://vocaloid-million-code-api.mamoru64-net-pfu-jp.workers.dev/api/songs';
const allowed = /^(voice|genre|mood|tag|feel)$/;
const norm = s => s.normalize('NFKC').trim().toLowerCase();
const key = row => JSON.stringify([norm(row.producer), norm(row.title)]);
const exact = (x, keys) => x && Object.getPrototypeOf(x) === Object.prototype &&
  Object.keys(x).every(k => keys.includes(k));
const str = (x,max) => typeof x === 'string' && x.length > 0 && x.length <= max &&
  x === x.trim() && !/[\u0000-\u001f\u007f]/.test(x);
const num = (x,min,max) => Number.isFinite(x) && x >= min && x <= max;
const check = (ok,msg) => { if(!ok) throw new Error(msg); };
export function validate(b) {
  check(exact(b,['version','id','songs']) && b.version === 1 &&
    typeof b.id === 'string' && /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,48}$/.test(b.id) &&
    Array.isArray(b.songs) && num(b.songs.length,1,100), 'Invalid v1 batch');
  const keys=new Set(), ids=new Set();
  for (const s of b.songs) {
    check(exact(s,['producer','title','year','clue','video','attributes']) &&
      str(s.producer,200) && str(s.title,300) && Number.isInteger(s.year) && num(s.year,2000,2100) &&
      (s.clue === undefined || str(s.clue,600)) && Array.isArray(s.attributes) &&
      num(s.attributes.length,1,40), 'Invalid song record');
    check(!keys.has(key(s)), 'Duplicate song in batch'); keys.add(key(s));
    const v=s.video;
    check(exact(v,['provider','id','source']) && str(v.id,40) && str(v.source,350),
      'Video provider, ID and source are required');
    check((v.provider === 'nico' && /^(sm|so)\d+$/.test(v.id) &&
        v.source === 'https://www.nicovideo.jp/watch/'+v.id) ||
      (v.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(v.id) &&
        v.source === 'https://www.youtube.com/watch?v='+v.id), 'Invalid canonical video reference');
    const vk=v.provider+':'+v.id;
    check(!ids.has(vk), 'Duplicate video in batch'); ids.add(vk);
    const attrs=new Set();
    for (const a of s.attributes) {
      check(exact(a,['kind','name','weight','confidence']) && typeof a.kind==='string' &&
        allowed.test(a.kind) && str(a.name,120) && num(a.weight,-1,1) && num(a.confidence,0,1),
        'Invalid attribute record');
      const ak=a.kind+':'+norm(a.name);
      check(!attrs.has(ak), 'Duplicate attribute'); attrs.add(ak);
    }
    check(s.attributes.some(a=>a.kind==='voice' && a.weight>0), 'A positive voice is required');
  }
  return b;
}

export function plan(b,liveRows) {
  const byKey=new Map(), byVideo=new Map();
  for (const s of liveRows) {
    const k=key(s);
    byKey.set(k,[...(byKey.get(k)??[]),s]);
    if(s.video_id && s.video_provider) {
      const vk=s.video_provider+':'+s.video_id;
      byVideo.set(vk,[...(byVideo.get(vk)??[]),k]);
    }
  }
  return b.songs.map(s=>{
    const k=key(s), matches=byKey.get(k)??[], p=matches[0], v=s.video;
    const others=(byVideo.get(v.provider+':'+v.id)??[]).some(x=>x!==k);
    const conflict=others || matches.length>1 || p &&
      (p.producer!==s.producer || p.title!==s.title ||
      (p.year!=null && p.year!==s.year) ||
      (p.video_id && p.video_id!==v.id) ||
      (p.video_provider && p.video_provider!==v.provider));
    const attrs=new Set((p?.attributes??[]).map(a=>JSON.stringify([a.kind,a.name])));
    const missing=s.attributes.filter(a=>!attrs.has(JSON.stringify([a.kind,a.name])));
    const fieldsMissing=p && (!p.year || !p.video_id || !p.video_provider || !p.source || (s.clue && !p.clue));
    return {producer:s.producer,title:s.title,operation:conflict?'conflict':!p?'insert':fieldsMissing||missing.length?'fill':'unchanged'};
  });
}

export function sql(b) {
  const data=JSON.stringify(b.songs);
  const get=path=>"json_extract(j.value,'$."+path+"')";
  const keys=get('producer')+','+get('title');
  const fields=['year','clue','video.provider','video.id','video.source'].map(get);
  return [
    {sql:`INSERT INTO songs(producer,title,year,clue,video_provider,video_id,source)
SELECT ${keys},${fields[0]},COALESCE(${fields[1]},''),${fields.slice(2).join(',')}
FROM json_each(?) j WHERE 1
ON CONFLICT(producer,title) DO UPDATE SET
 year=COALESCE(songs.year,excluded.year),
 clue=COALESCE(NULLIF(songs.clue,''),excluded.clue),
 video_provider=COALESCE(NULLIF(songs.video_provider,''),excluded.video_provider),
 video_id=COALESCE(NULLIF(songs.video_id,''),excluded.video_id),
 source=CASE WHEN NULLIF(songs.video_id,'') IS NULL THEN excluded.source ELSE COALESCE(NULLIF(songs.source,''),excluded.source) END,
 updated_at=datetime('now')
WHERE (songs.year IS NULL OR songs.year=excluded.year)
 AND (NULLIF(songs.video_provider,'') IS NULL OR songs.video_provider=excluded.video_provider)
 AND (NULLIF(songs.video_id,'') IS NULL OR songs.video_id=excluded.video_id)
 AND (songs.year IS NULL OR (songs.clue='' AND excluded.clue<>'') OR NULLIF(songs.video_provider,'') IS NULL
 OR NULLIF(songs.video_id,'') IS NULL OR NULLIF(songs.source,'') IS NULL)`,params:[data]},
    {sql:`INSERT OR IGNORE INTO attributes(kind,name)
SELECT DISTINCT json_extract(a.value,'$.kind'),json_extract(a.value,'$.name')
FROM json_each(?) j JOIN json_each(j.value,'$.attributes') a`,params:[data]},
    {sql:`INSERT OR IGNORE INTO song_attributes(song_id,attribute_id,weight,confidence)
SELECT s.id,t.id,json_extract(a.value,'$.weight'),json_extract(a.value,'$.confidence')
FROM json_each(?) j
JOIN songs s ON s.producer=${get('producer')} AND s.title=${get('title')}
 AND s.year=${get('year')} AND s.video_provider=${get('video.provider')} AND s.video_id=${get('video.id')}
JOIN json_each(j.value,'$.attributes') a
JOIN attributes t ON t.kind=json_extract(a.value,'$.kind') AND t.name=json_extract(a.value,'$.name')`,params:[data]},
  ];
}

export function verify(b,rows) {
  const byKey = new Map(rows.map(r=>[key(r),r]));
  const missed=b.songs.filter(s=>{
    const p=byKey.get(key(s));
    return !p || p.producer!==s.producer || p.title!==s.title || p.year!==s.year ||
      p.video_provider!==s.video.provider || p.video_id!==s.video.id ||
      s.attributes.some(a=>!p.attributes?.some(x=>x.kind===a.kind && x.name===a.name));
  });
  return missed.map(s=>s.producer+' / '+s.title);
}

export function batches() {
  return readdirSync(catalog).filter(f=>f.endsWith('.json')).sort().map(file=>{
    const raw=readFileSync(new URL(file,catalog),'utf8');
    const b=validate(JSON.parse(raw));
    check(file===b.id+'.json','Batch ID must match filename');
    return {b,digest:createHash('sha256').update(raw).digest('hex')};
  });
}
const SELECT = 'SELECT producer,title,year,clue,video_id,video_provider,source FROM songs';
async function publicRows() {
  const res=await fetch(live+'?catalog_check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(30000)});
  check(res.ok,'Public songs API failed: HTTP '+res.status);
  const {songs}=await res.json();
  check(Array.isArray(songs)&&songs.length>100,'Unexpected public catalogue response');
  return songs;
}
const env=process.env;
async function query(sql,params=[]) {
  const url='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+
      '/d1/database/'+env.CLOUDFLARE_D1_DATABASE_ID+'/query';
  const res=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,
    'content-type':'application/json'}, body:JSON.stringify({sql,params}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const body=await res.json();
  check(res.ok && body.success===true && Array.isArray(body.result) &&
    body.result.every(x=>x.success===true),'D1 query failed: HTTP '+res.status);
  return body.result.flatMap(x=>x.results??[]);
}

async function main() {
  const mode=process.argv[2]??'check';
  check(['check','preview','apply'].includes(mode),'Use check, preview, or apply');
  const entries=batches();
  check(entries.length>0,'No catalog manifests');
  if(mode==='check') {
    for(const {b} of entries) console.log(b.id+': '+b.songs.length+' valid records');
    return;
  }
  if(mode==='preview') {
    const id=process.argv[3];
    const picks=id ? entries.filter(x=>x.b.id===id) : entries;
    check(picks.length>0,'Unknown manifest');
    const rows=await publicRows();
    for(const {b} of picks) console.log(b.id,JSON.stringify(plan(b,rows)));
    return;
  }
  check(process.env.GITHUB_ACTIONS==='true' && process.env.GITHUB_REPOSITORY==='mamoru64/vocaloid-million-code' &&
    process.env.GITHUB_REF==='refs/heads/main','Apply requires this repository main branch in GitHub Actions');
  check(/^[a-f0-9]{32}$/i.test(env.CLOUDFLARE_ACCOUNT_ID??'') &&
    /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(env.CLOUDFLARE_D1_DATABASE_ID??'') &&
    env.CLOUDFLARE_API_TOKEN,'Configure production D1 account, database and token before applying');
  const identity=rows=>JSON.stringify(rows.map(key).sort());
  check(identity(await query(SELECT))===identity(await publicRows()),
    'Configured D1 and public catalogue differ; refusing to import');
  await query('CREATE TABLE IF NOT EXISTS catalog_imports (id TEXT PRIMARY KEY, digest TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const ledger=new Map((await query('SELECT id,digest FROM catalog_imports')).map(r=>[r.id,r.digest]));
  for(const {b,digest} of entries) {
    if(ledger.has(b.id)) {
      check(ledger.get(b.id)===digest,'Already applied manifest was modified: '+b.id);
      continue;
    }
    const remote=await query(SELECT);
    const liveRows=await publicRows();
    check(identity(remote)===identity(liveRows),
      'Configured D1 and public catalogue differ; refusing to import');
    const ops=plan(b,remote);
    console.log(b.id,JSON.stringify(ops.reduce((acc,x)=>(acc[x.operation]=(acc[x.operation]??0)+1,acc),{})));
    const conflicts=ops.filter(x=>x.operation==='conflict');
    check(!conflicts.length,'Existing song or video conflict: '+JSON.stringify(conflicts));
    for(const op of sql(b)) await query(op.sql,op.params);
    let missed;
    for(let i=0;i<4;i++) {
      if(i) await new Promise(resolve=>setTimeout(resolve,5000));
      missed=verify(b,await publicRows());
      if(!missed.length) break;
    }
    check(missed.length===0,'Live verification failed: '+missed.join(', '));
    await query('INSERT INTO catalog_imports(id,digest) VALUES(?,?)',[b.id,digest]);
    console.log(b.id+': verified '+b.songs.length+' song records via public API');
  }
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  main().catch(e=>{console.error(e.message);process.exitCode=1;});
}
