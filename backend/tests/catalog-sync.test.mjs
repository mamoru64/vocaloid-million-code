import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { batches, corrections, validate, validateCorrection, plan, planCorrections,
  sql, correctionSql, verify, verifyCorrections } from '../scripts/catalog-sync.mjs';

const b=batches().find(x=>x.b.id==='2026-12-26-pr-17').b;
const missing={producer:'山本',title:'デロスサントス',year:null,clue:'',video_provider:null,video_id:null,source:null};

test('PR #17 is 40 records; plan fills 1 and inserts 39',()=>{
  assert.equal(b.songs.length,40);
  const p=plan(b,[missing]);
  assert.equal(p.filter(x=>x.operation==='insert').length,39);
  assert.equal(p.filter(x=>x.operation==='fill').length,1);
});

test('schema rejects unknown fields, unsafe video links, duplicate keys and ranges',()=>{
  for(const change of [
    c=>c.songs[0].sql='DROP',
    c=>c.songs[0].video.source='https://example.test/play',
    c=>c.songs.push(c.songs[0]),
    c=>c.songs[0].attributes[0].weight=2,
  ]) {const c=structuredClone(b);change(c);assert.throws(()=>validate(c));}
});

test('nonempty production fields and duplicate video conflicts are flagged',()=>{
  for(const p of [
    {...missing,year:2025},
    {...missing,video_provider:'youtube',video_id:'AbCdEfGhIJK'},
    {...missing,producer:'別の作者',video_provider:'nico',video_id:'sm45973015'},
  ]) assert.ok(plan(b,[p]).some(x=>x.operation==='conflict'));
});

test('apply is repeatable; preserves live-only songs, play references and learned values',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
  db.exec(`INSERT INTO songs(id,producer,title,clue) VALUES
    (1,'山本','デロスサントス','本番で付けた手がかり'),(2,'本番のみ','曲','既存');
    INSERT INTO attributes(id,kind,name) VALUES(1,'voice','テト'),(2,'tag','本番のみ');
    INSERT INTO song_attributes(song_id,attribute_id,weight,confidence,votes) VALUES
      (1,1,.6,.8,23),(1,2,.5,.4,6);
    INSERT INTO plays(result,correct_song_id) VALUES('win',1);`);
  const run=()=>{ for(const q of sql(b)) db.prepare(q.sql).run(...q.params); };
  const rows=()=>db.prepare('SELECT * FROM songs ORDER BY id').all().map(s=>({...s,
    attributes:db.prepare('SELECT a.kind,a.name,sa.weight,sa.confidence,sa.votes FROM song_attributes sa JOIN attributes a ON a.id=sa.attribute_id WHERE song_id=?').all(s.id)}));
  run();
  const first=rows(), fixed=first[0];
  assert.equal(first.length,41);
  assert.equal(fixed.clue,'本番で付けた手がかり');
  assert.equal(fixed.year,2026);
  assert.equal(fixed.video_id,'sm45973015');
  assert.equal(fixed.attributes.find(a=>a.name==='テト').weight,.6);
  assert.equal(fixed.attributes.find(a=>a.name==='テト').votes,23);
  assert.ok(fixed.attributes.some(a=>a.name==='本番のみ'));
  assert.equal(db.prepare('SELECT correct_song_id FROM plays').get().correct_song_id,1);
  assert.deepEqual(verify(b,first),[]);
  run();
  assert.deepEqual(rows(),first);
  db.close();
});

const fix=corrections().find(x=>x.b.id==='2026-12-26-fix-batch2-credits')?.b;

test('correction schema requires reason, sources and an actual change',()=>{
  assert.ok(fix);
  assert.equal(fix.corrections.length,3);
  for(const change of [
    c=>delete c.corrections[0].reason,
    c=>c.corrections[0].sources=[],
    c=>c.corrections[0].sources=['http://example.test/'],
    c=>{delete c.corrections[0].set;delete c.corrections[0].removeAttributes;},
    c=>c.corrections.push(c.corrections[0]),
    c=>c.corrections[0].removeAttributes[0].weight=1,
  ]) {const c=structuredClone(fix);change(c);assert.throws(()=>validateCorrection(c));}
});

const liveWrong=[
  {producer:'rice',title:'スタティック',year:2025,clue:'x',video_provider:'youtube',video_id:'KlTNKOnfXFk',
    attributes:[{kind:'voice',name:'ミク'},{kind:'voice',name:'Enid'}]},
  {producer:'ジェイミー・ペイジュ',title:'トリアタマ',year:2025,clue:'x',video_provider:'youtube',video_id:'0iVlSNpq8i8',
    attributes:[{kind:'voice',name:'テト'},{kind:'voice',name:'フリモメン'}]},
  {producer:'雄之助',title:'Intergalactic Bound',year:2024,clue:'x',video_provider:'youtube',video_id:'jsQXgDZIIrY',
    attributes:[{kind:'voice',name:'ミク'},{kind:'voice',name:'KAITO'}]},
];

test('correction plan flags missing targets and unexpected current values',()=>{
  assert.deepEqual(planCorrections(fix,liveWrong).map(x=>x.operation),
    ['correct','correct','correct']);
  assert.ok(planCorrections(fix,[]).every(x=>x.operation==='conflict'));
  const wrongYear=structuredClone(liveWrong); wrongYear[0].year=2024;
  assert.equal(planCorrections(fix,wrongYear)[0].operation,'conflict');
  const collision=[...liveWrong,
    {producer:'FLAVOR FOLEY',title:'Static',year:2025,clue:'',video_provider:'youtube',video_id:'AAAAAAAAAAA',attributes:[]}];
  assert.equal(planCorrections(fix,collision)[0].operation,'conflict');
});

test('correction apply renames, removes only named attributes, and is repeatable',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));
  db.exec(`INSERT INTO songs(id,producer,title,year,clue,video_provider,video_id,source) VALUES
    (1,'rice','スタティック',2025,'手がかり','youtube','KlTNKOnfXFk','https://www.youtube.com/watch?v=KlTNKOnfXFk'),
    (2,'ジェイミー・ペイジュ','トリアタマ',2025,'手がかり','youtube','0iVlSNpq8i8','https://www.youtube.com/watch?v=0iVlSNpq8i8'),
    (3,'雄之助','Intergalactic Bound',2024,'手がかり','youtube','jsQXgDZIIrY','https://www.youtube.com/watch?v=jsQXgDZIIrY'),
    (4,'本番のみ','曲',2020,'既存',NULL,NULL,NULL);
    INSERT INTO attributes(id,kind,name) VALUES
      (1,'voice','ミク'),(2,'voice','Enid'),(3,'voice','テト'),(4,'voice','フリモメン'),
      (5,'voice','KAITO'),(6,'tag','本番のみ');
    INSERT INTO song_attributes(song_id,attribute_id,weight,confidence,votes) VALUES
      (1,1,.6,.8,23),(1,2,1,1,0),(1,6,.5,.4,6),(2,3,1,1,0),(2,4,1,1,0),(3,1,1,1,0),(3,5,1,1,0);
    INSERT INTO plays(result,correct_song_id) VALUES('win',1);`);
  const run=()=>{ for(const q of correctionSql(fix)) db.prepare(q.sql).run(...q.params); };
  const rows=()=>db.prepare('SELECT * FROM songs ORDER BY id').all().map(s=>({...s,
    attributes:db.prepare('SELECT a.kind,a.name,sa.weight,sa.confidence,sa.votes FROM song_attributes sa JOIN attributes a ON a.id=sa.attribute_id WHERE song_id=? ORDER BY a.id').all(s.id)}));
  run();
  const first=rows();
  assert.deepEqual(first.map(s=>s.producer+'|'+s.title),[
    'FLAVOR FOLEY|Static','ジェイミー・ペイジュ×OK Glass|BIRDBRAIN',
    '雄之助×CircusP|Intergalactic Bound','本番のみ|曲']);
  assert.deepEqual(first[0].attributes.map(a=>a.name),['ミク','本番のみ']);
  assert.equal(first[0].attributes[0].weight,.6);
  assert.equal(first[0].attributes[0].votes,23);
  assert.deepEqual(first[1].attributes.map(a=>a.name),['テト']);
  assert.deepEqual(first[2].attributes.map(a=>a.name),['ミク']);
  assert.equal(db.prepare('SELECT correct_song_id FROM plays').get().correct_song_id,1);
  assert.deepEqual(verifyCorrections(fix,first),[]);
  assert.deepEqual(planCorrections(fix,first).map(x=>x.operation),
    ['unchanged','unchanged','unchanged']);
  run();
  assert.deepEqual(rows(),first);
  db.close();
});
