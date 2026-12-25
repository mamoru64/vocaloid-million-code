// Local verification without Cloudflare: shim D1 on top of node:sqlite.
import { DatabaseSync } from 'node:sqlite';
import { execSync } from 'node:child_process';
import { readFileSync as read } from 'node:fs';
import worker from '../src/index.js';

const sqlite = new DatabaseSync(':memory:');
sqlite.exec(read(new URL('../schema.sql', import.meta.url), 'utf8'));
// Import real 3,000 songs
const importSql = execSync('node scripts/import-tsv.mjs', { cwd: new URL('..', import.meta.url), maxBuffer: 64 * 1024 * 1024 }).toString();
sqlite.exec(importSql);

function stmt(sql, params = []) {
  return {
    bind: (...p) => stmt(sql, p),
    async first() { return sqlite.prepare(sql).get(...params) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() { sqlite.prepare(sql).run(...params); return {}; },
  };
}
const env = { DB: { prepare: sql => stmt(sql) }, ADMIN_TOKEN: 'test-token' };
const call = async (method, path, body, token) => {
  const res = await worker.fetch(new Request('http://x' + path, {
    method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  }), env);
  return { status: res.status, body: await res.json() };
};
let ok = 0; const check = (name, cond) => { console.log(cond ? 'PASS' : 'FAIL', name); if (cond) ok++; else process.exitCode = 1; };

let r = await call('GET', '/api/stats');
console.log('stats', r.body);
check('3000 songs imported', r.body.songs === 3000);
check('attributes exist', r.body.attributes > 50);

r = await call('GET', '/api/songs');
check('GET /api/songs returns 3000 with attributes', r.body.songs.length === 3000 && r.body.songs[0].attributes.length > 0);

r = await call('POST', '/api/songs', { producer: 'testP', title: 'テスト曲' });
check('unauthorized write rejected', r.status === 401);

r = await call('POST', '/api/songs',
  { producer: 'testP', title: 'テスト曲', year: 2026, attributes: [{ kind: 'voice', name: 'ミク' }, { kind: 'mood', name: '爽快', weight: 0.8 }] },
  'test-token');
check('admin add song', r.status === 201 && r.body.id > 3000);
const newId = r.body.id;

r = await call('PUT', `/api/songs/${newId}/attributes`,
  { attributes: [{ kind: 'genre', name: 'ロック', weight: 0.9 }] }, 'test-token');
check('admin upsert attributes', r.status === 200);

// Play: lose, correct = new song, guessed = song 1; weights should learn
const before = sqlite.prepare('SELECT weight FROM song_attributes WHERE song_id=1 AND attribute_id=(SELECT id FROM attributes WHERE kind=? AND name=?)').get('mood', '爽快');
r = await call('POST', '/api/plays', {
  result: 'lose', guessed_song_id: 1, correct_song_id: newId,
  answers: [{ kind: 'mood', name: '爽快', answer: 1 }, { kind: 'voice', name: 'ミク', answer: 1 }],
});
check('record play', r.status === 200);
const learned = sqlite.prepare('SELECT weight,votes FROM song_attributes WHERE song_id=? AND attribute_id=(SELECT id FROM attributes WHERE kind=? AND name=?)').get(newId, 'mood', '爽快');
check('correct song weight learned upward', learned.weight > 0.8 && learned.votes === 1);
if (before) {
  const after = sqlite.prepare('SELECT weight FROM song_attributes WHERE song_id=1 AND attribute_id=(SELECT id FROM attributes WHERE kind=? AND name=?)').get('mood', '爽快');
  check('wrong guess weight learned downward', after.weight < before.weight);
}

// Lose with unknown song -> auto-register (Akinator style)
r = await call('POST', '/api/plays', {
  result: 'lose', guessed_song_id: 1,
  new_song: { producer: '未知P', title: '未知の曲', year: 2026 },
  answers: [{ kind: 'voice', name: 'リン', answer: 1 }],
});
check('unknown song auto-registered', r.status === 200 && r.body.correct_song_id > newId);
r = await call('GET', '/api/stats');
check('stats reflect plays', r.body.plays === 2 && r.body.songs === 3002);
console.log(`${ok} checks passed`);
