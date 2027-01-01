import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const catalog = new URL('../../catalog/changes/', import.meta.url);
const correctionsDir = new URL('../../catalog/corrections/', import.meta.url);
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
const validId = id => typeof id === 'string' && /^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,48}$/.test(id);

function validVideo(v) {
  return exact(v,['provider','id','source']) && str(v.id,40) && str(v.source,350) &&
    ((v.provider === 'nico' && /^(sm|so)\d+$/.test(v.id) &&
        v.source === 'https://www.nicovideo.jp/watch/'+v.id) ||
      (v.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(v.id) &&
        v.source === 'https://www.youtube.com/watch?v='+v.id));
}

function validAttribute(a) {
  return exact(a,['kind','name','weight','confidence']) && typeof a.kind==='string' &&
    allowed.test(a.kind) && str(a.name,120) && num(a.weight,-1,1) && num(a.confidence,0,1);
}

function validAttributeRef(a) {
  return exact(a,['kind','name']) && typeof a.kind==='string' &&
    allowed.test(a.kind) && str(a.name,120);
}

export function validate(b) {
  check(exact(b,['version','id','songs']) && b.version === 1 && validId(b.id) &&
    Array.isArray(b.songs) && num(b.songs.length,1,100), 'Invalid v1 batch');
  const keys=new Set(), ids=new Set();
  for (const s of b.songs) {
    check(exact(s,['producer','title','year','clue','video','attributes']) &&
      str(s.producer,200) && str(s.title,300) && Number.isInteger(s.year) && num(s.year,2000,2100) &&
      (s.clue === undefined || str(s.clue,600)) && Array.isArray(s.attributes) &&
      num(s.attributes.length,1,40), 'Invalid song record');
    check(!keys.has(key(s)), 'Duplicate song in batch'); keys.add(key(s));
    check(validVideo(s.video), 'Invalid canonical video reference');
    const vk=s.video.provider+':'+s.video.id;
    check(!ids.has(vk), 'Duplicate video in batch'); ids.add(vk);
    const attrs=new Set();
    for (const a of s.attributes) {
      check(validAttribute(a), 'Invalid attribute record');
      const ak=a.kind+':'+norm(a.name);
      check(!attrs.has(ak), 'Duplicate attribute'); attrs.add(ak);
    }
    check(s.attributes.some(a=>a.kind==='voice' && a.weight>0), 'A positive voice is required');
  }
  return b;
}

// Corrections (contract v2): explicit, reviewed fixes to already-imported songs.
// A correction names the current key, optionally the expected current values,
// the fields to set, attributes to remove and/or add, and a reason with sources.
// Removing and re-adding the same attribute replaces its weight/confidence
// (votes reset); attributes not named here are never touched.
export function validateCorrection(b) {
  check(exact(b,['version','id','corrections']) && b.version === 1 && validId(b.id) &&
    Array.isArray(b.corrections) && num(b.corrections.length,1,100), 'Invalid correction batch');
  const targets=new Set(), results=new Set();
  for (const c of b.corrections) {
    check(exact(c,['target','expect','set','removeAttributes','addAttributes','reason','sources']) &&
      exact(c.target,['producer','title']) && str(c.target.producer,200) && str(c.target.title,300) &&
      str(c.reason,600) && Array.isArray(c.sources) && num(c.sources.length,1,10) &&
      c.sources.every(u=>str(u,350) && /^https:\/\/[^\s]+$/.test(u)), 'Invalid correction record');
    check(!targets.has(key(c.target)), 'Duplicate correction target'); targets.add(key(c.target));
    const set=c.set??{};
    check(exact(set,['producer','title','year','clue','video']) &&
      (set.producer===undefined || str(set.producer,200)) &&
      (set.title===undefined || str(set.title,300)) &&
      (set.year===undefined || (Number.isInteger(set.year) && num(set.year,2000,2100))) &&
      (set.clue===undefined || str(set.clue,600)) &&
      (set.video===undefined || validVideo(set.video)), 'Invalid correction set');
    const expect=c.expect??{};
    check(exact(expect,['year','clue','video']) &&
      (expect.year===undefined || (Number.isInteger(expect.year) && num(expect.year,2000,2100))) &&
      (expect.clue===undefined || str(expect.clue,600)) &&
      (expect.video===undefined || validVideo(expect.video)), 'Invalid correction expect');
    const remove=c.removeAttributes??[], add=c.addAttributes??[];
    check(Array.isArray(remove) && num(remove.length,0,40) && remove.every(validAttributeRef) &&
      Array.isArray(add) && num(add.length,0,40) && add.every(validAttribute),
      'Invalid correction attributes');
    for (const list of [remove,add]) {
      const seen=new Set();
      for (const a of list) {
        const ak=a.kind+':'+norm(a.name);
        check(!seen.has(ak), 'Duplicate correction attribute'); seen.add(ak);
      }
    }
    check(Object.keys(set).length>0 || remove.length>0 || add.length>0,
      'Correction changes nothing');
    const result={producer:set.producer??c.target.producer,title:set.title??c.target.title};
    check(!results.has(key(result)), 'Duplicate corrected key'); results.add(key(result));
    check(key(result)===key(c.target) || !targets.has(key(result)),
      'Corrected key collides with another target');
  }
  return b;
}

const correctedKey = c => ({
  producer:c.set?.producer??c.target.producer,
  title:c.set?.title??c.target.title,
});

function indexRows(liveRows) {
  const byKey=new Map(), byVideo=new Map();
  for (const s of liveRows) {
    const k=key(s);
    byKey.set(k,[...(byKey.get(k)??[]),s]);
    if(s.video_id && s.video_provider) {
      const vk=s.video_provider+':'+s.video_id;
      byVideo.set(vk,[...(byVideo.get(vk)??[]),k]);
    }
  }
  return {byKey,byVideo};
}

export function plan(b,liveRows) {
  const {byKey,byVideo}=indexRows(liveRows);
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

function correctionMissed(c,rows) {
  const {byKey}=indexRows(rows);
  const result=correctedKey(c), p=(byKey.get(key(result))??[])[0];
  if(!p || p.producer!==result.producer || p.title!==result.title) return true;
  if(key(result)!==key(c.target) && byKey.has(key(c.target))) return true;
  const set=c.set??{};
  if(set.year!==undefined && p.year!==set.year) return true;
  if(set.clue!==undefined && p.clue!==set.clue) return true;
  if(set.video && (p.video_provider!==set.video.provider || p.video_id!==set.video.id)) return true;
  const attrs=p.attributes??[];
  const has=a=>attrs.some(x=>x.kind===a.kind && x.name===a.name);
  if((c.removeAttributes??[]).some(a=>has(a) &&
    !(c.addAttributes??[]).some(x=>x.kind===a.kind && x.name===a.name))) return true;
  if((c.addAttributes??[]).some(a=>!has(a))) return true;
  return false;
}

export function planCorrections(b,liveRows) {
  const {byKey,byVideo}=indexRows(liveRows);
  return b.corrections.map(c=>{
    const result=correctedKey(c);
    const targets=byKey.get(key(c.target))??[];
    const results=key(result)===key(c.target) ? targets : (byKey.get(key(result))??[]);
    const row=targets[0]??results[0];
    const expect=c.expect??{}, set=c.set??{};
    // Expected current values are only checked before the rename/field change
    // has happened, so re-running after a partial apply stays idempotent.
    const expectMismatch=targets.length>0 && (
      (expect.year!==undefined && row.year!==expect.year && row.year!==set.year) ||
      (expect.clue!==undefined && row.clue!==expect.clue && row.clue!==set.clue) ||
      (expect.video && (row.video_provider!==expect.video.provider || row.video_id!==expect.video.id) &&
        !(set.video && row.video_provider===set.video.provider && row.video_id===set.video.id)));
    const videoOthers=set.video ?
      (byVideo.get(set.video.provider+':'+set.video.id)??[])
        .some(x=>x!==key(c.target) && x!==key(result)) : false;
    const conflict=targets.length>1 || results.length>1 || !row ||
      (targets.length>0 && results.length>0 && key(result)!==key(c.target)) ||
      expectMismatch || videoOthers;
    return {producer:c.target.producer,title:c.target.title,
      operation:conflict?'conflict':correctionMissed(c,liveRows)?'correct':'unchanged'};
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

export function correctionSql(b) {
  const statements=[];
  for (const c of b.corrections) {
    const set=c.set??{}, expect=c.expect??{}, result=correctedKey(c);
    if(Object.keys(set).length>0) {
      const assignments=[], params=[];
      if(set.producer!==undefined){assignments.push('producer=?');params.push(set.producer);}
      if(set.title!==undefined){assignments.push('title=?');params.push(set.title);}
      if(set.year!==undefined){assignments.push('year=?');params.push(set.year);}
      if(set.clue!==undefined){assignments.push('clue=?');params.push(set.clue);}
      if(set.video){
        assignments.push('video_provider=?','video_id=?','source=?');
        params.push(set.video.provider,set.video.id,set.video.source);
      }
      assignments.push("updated_at=datetime('now')");
      const guards=['producer=?','title=?'];
      params.push(c.target.producer,c.target.title);
      if(expect.year!==undefined){guards.push('(year=? OR year=?)');params.push(expect.year,set.year??expect.year);}
      if(expect.clue!==undefined){guards.push('(clue=? OR clue=?)');params.push(expect.clue,set.clue??expect.clue);}
      if(expect.video){
        guards.push('((video_provider=? AND video_id=?) OR (video_provider=? AND video_id=?))');
        params.push(expect.video.provider,expect.video.id,
          set.video?.provider??expect.video.provider,set.video?.id??expect.video.id);
      }
      if(key(result)!==key(c.target)) {
        guards.push('NOT EXISTS (SELECT 1 FROM songs o WHERE o.producer=? AND o.title=?)');
        params.push(result.producer,result.title);
      }
      statements.push({sql:'UPDATE songs SET '+assignments.join(',')+
        ' WHERE '+guards.join(' AND '),params});
    }
    for (const a of c.removeAttributes??[]) {
      statements.push({
        sql:`DELETE FROM song_attributes
WHERE song_id IN (SELECT id FROM songs WHERE producer=? AND title=?)
 AND attribute_id IN (SELECT id FROM attributes WHERE kind=? AND name=?)`,
        params:[result.producer,result.title,a.kind,a.name]});
    }
    for (const a of c.addAttributes??[]) {
      statements.push({sql:'INSERT OR IGNORE INTO attributes(kind,name) VALUES(?,?)',
        params:[a.kind,a.name]});
      statements.push({
        sql:`INSERT OR IGNORE INTO song_attributes(song_id,attribute_id,weight,confidence)
SELECT s.id,t.id,?,? FROM songs s
JOIN attributes t ON t.kind=? AND t.name=?
WHERE s.producer=? AND s.title=?`,
        params:[a.weight,a.confidence,a.kind,a.name,result.producer,result.title]});
    }
  }
  return statements;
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

export function verifyCorrections(b,rows) {
  return b.corrections.filter(c=>correctionMissed(c,rows))
    .map(c=>c.target.producer+' / '+c.target.title);
}

function loadManifests(dir,validateFn) {
  if(!existsSync(dir)) return [];
  return readdirSync(dir).filter(f=>f.endsWith('.json')).sort().map(file=>{
    const raw=readFileSync(new URL(file,dir),'utf8');
    const b=validateFn(JSON.parse(raw));
    check(file===b.id+'.json','Batch ID must match filename');
    return {b,digest:createHash('sha256').update(raw).digest('hex')};
  });
}

// A rejected, unapplied batch can be superseded by an append-only subset.
// Match the original file digest and records exactly; no silent rewrite or
// deletion of applied data is permitted.
export function validateReplacement(b) {
  check(exact(b,['version','id','supersedes','songs']) && b.version===2 &&
    exact(b.supersedes,['id','digest']) && validId(b.supersedes.id) &&
    b.supersedes.id!==b.id && typeof b.supersedes.digest==='string' && /^[0-9a-f]{64}$/.test(b.supersedes.digest),
    'Invalid replacement manifest');
  validate({version:1,id:b.id,songs:b.songs});
  return b;
}

export function resolveBatches(entries) {
  const byId=new Map(entries.map(e=>[e.b.id,e]));
  check(byId.size===entries.length,'Duplicate batch ID');
  const superseded=new Set();
  for(const {b} of entries) if(b.version===2) {
    validateReplacement(b);
    const {id,digest}=b.supersedes, original=byId.get(id);
    check(original && original.b.version===1 && original.digest===digest,
      'Replacement original missing or digest mismatch: '+id);
    check(!superseded.has(id),'Multiple replacements for '+id);
    check(b.songs.length<original.b.songs.length &&
      b.songs.every(s=>original.b.songs.some(o=>JSON.stringify(o)===JSON.stringify(s))),
      'Replacement must be a strict, unchanged subset: '+id);
    superseded.add(id);
  }
  return entries.filter(e=>!superseded.has(e.b.id));
}

export function assertPreviewNoConflicts(ops,id) {
  if(id) {
    const conflicts=ops.filter(x=>x.operation==='conflict');
    check(!conflicts.length,'Catalog preview conflict: '+JSON.stringify(conflicts));
  }
}

export function checkSupersededLedger(entries,ledger) {
  for(const {b} of entries) if(b.version===2)
    check(!ledger.has(b.supersedes.id),'Cannot supersede an applied manifest: '+b.supersedes.id);
}

export function batches() {
  return resolveBatches(loadManifests(catalog,b=>b.version===2?validateReplacement(b):validate(b)));
}

export function corrections() {
  return loadManifests(correctionsDir,validateCorrection);
}

const SELECT = 'SELECT producer,title,year,clue,video_id,video_provider,source FROM songs';
const SELECT_ATTRIBUTES = `SELECT s.producer,s.title,a.kind,a.name
FROM song_attributes sa JOIN songs s ON s.id=sa.song_id
JOIN attributes a ON a.id=sa.attribute_id`;

async function publicRows() {
  const res=await fetch(live+'?catalog_check='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(30000)});
  check(res.ok,'Public songs API failed: HTTP '+res.status);
  const {songs}=await res.json();
  check(Array.isArray(songs)&&songs.length>100,'Unexpected public catalogue response');
  return songs;
}

const env=process.env;

async function query(sqlText,params=[]) {
  const url='https://api.cloudflare.com/client/v4/accounts/'+env.CLOUDFLARE_ACCOUNT_ID+
      '/d1/database/'+env.CLOUDFLARE_D1_DATABASE_ID+'/query';
  const res=await fetch(url,{method:'POST',headers:{authorization:'Bearer '+env.CLOUDFLARE_API_TOKEN,
    'content-type':'application/json'}, body:JSON.stringify({sql:sqlText,params}),redirect:'error',signal:AbortSignal.timeout(30000)});
  const body=await res.json();
  check(res.ok && body.success===true && Array.isArray(body.result) &&
    body.result.every(x=>x.success===true),'D1 query failed: HTTP '+res.status);
  return body.result.flatMap(x=>x.results??[]);
}

async function main() {
  const mode=process.argv[2]??'check';
  check(['check','preview','apply'].includes(mode),'Use check, preview, or apply');
  const entries=batches(), fixes=corrections();
  check(entries.length+fixes.length>0,'No catalog manifests');
  if(mode==='check') {
    for(const {b} of entries) console.log(b.id+': '+b.songs.length+' valid records');
    for(const {b} of fixes) console.log(b.id+': '+b.corrections.length+' valid corrections');
    return;
  }
  if(mode==='preview') {
    const id=process.argv[3];
    const rows=await publicRows();
    let found=false;
    for(const {b} of entries) if(!id || b.id===id) {
      found=true; const ops=plan(b,rows); console.log(b.id,JSON.stringify(ops));
      assertPreviewNoConflicts(ops,id);
    }
    for(const {b} of fixes) if(!id || b.id===id) {
      found=true; const ops=planCorrections(b,rows); console.log(b.id,JSON.stringify(ops));
      assertPreviewNoConflicts(ops,id);
    }
    check(found,'Unknown manifest');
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
  await query('CREATE TABLE IF NOT EXISTS catalog_corrections (id TEXT PRIMARY KEY, digest TEXT NOT NULL, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const ledger=new Map((await query('SELECT id,digest FROM catalog_imports')).map(r=>[r.id,r.digest]));
  const fixLedger=new Map((await query('SELECT id,digest FROM catalog_corrections')).map(r=>[r.id,r.digest]));
  // Reject a replacement of an already-applied batch before any data writes.
  checkSupersededLedger(entries,ledger);
  for(const {b} of entries) if(b.version===2 && !ledger.has(b.id))
    console.log(b.supersedes.id+': unapplied batch superseded by '+b.id);

  // Corrections run before additions so that later additions can reference the
  // corrected key. A correction target must already exist in production;
  // adding and correcting the same song in one merge is not supported.
  for(const {b,digest} of fixes) {
    if(fixLedger.has(b.id)) {
      check(fixLedger.get(b.id)===digest,'Already applied correction was modified: '+b.id);
      continue;
    }
    const remote=await query(SELECT);
    check(identity(remote)===identity(await publicRows()),
      'Configured D1 and public catalogue differ; refusing to import');
    const attrs=await query(SELECT_ATTRIBUTES);
    const byKey=new Map(remote.map(r=>[key(r),{...r,attributes:[]}]));
    for(const a of attrs) byKey.get(key(a))?.attributes.push({kind:a.kind,name:a.name});
    const ops=planCorrections(b,[...byKey.values()]);
    console.log(b.id,JSON.stringify(ops.reduce((acc,x)=>(acc[x.operation]=(acc[x.operation]??0)+1,acc),{})));
    const conflicts=ops.filter(x=>x.operation==='conflict');
    check(!conflicts.length,'Correction target conflict: '+JSON.stringify(conflicts));
    for(const op of correctionSql(b)) await query(op.sql,op.params);
    let missed;
    for(let i=0;i<4;i++) {
      if(i) await new Promise(resolve=>setTimeout(resolve,5000));
      missed=verifyCorrections(b,await publicRows());
      if(!missed.length) break;
    }
    check(missed.length===0,'Live correction verification failed: '+missed.join(', '));
    await query('INSERT INTO catalog_corrections(id,digest) VALUES(?,?)',[b.id,digest]);
    console.log(b.id+': verified '+b.corrections.length+' corrections via public API');
  }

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
