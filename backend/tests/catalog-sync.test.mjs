import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { batches, validate, plan, sql, verify } from '../scripts/catalog-sync.mjs';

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
