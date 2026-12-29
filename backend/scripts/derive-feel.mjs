// Derive qualitative "feel" attributes (internal numeric weights -1..1)
// from existing genre/mood/tag attributes. Questions stay qualitative:
// e.g. 明るさ -> 「聴くと元気が出る、明るい曲？」
// Usage: node backend/scripts/derive-feel.mjs [--upload]
//   --upload: PUT to production API using backend/.admin-token
import { readFileSync } from 'node:fs';

export const FEEL_AXES = {
  '明るさ': { pos: ['爽快', 'かわいい', 'ポップ', '夏', '跳ね'], neg: ['切ない', '不穏', 'バラード', '冬', '雨'] },
  '重さ': { pos: ['ロック', '低音', '不穏', '切実', 'ギター'], neg: ['かわいい', 'チップチューン', '跳ね', '爽快'] },
  '速さ感': { pos: ['疾走', '高速', 'EDM', '弾幕'], neg: ['バラード', '静寂', 'ピアノ'] },
  '物語性': { pos: ['物語', 'シリーズ', '感動', '壮大', '切実'], neg: ['ネットミーム', 'ダンス', 'コール'] },
  'ライブ熱': { pos: ['拳', 'コール', '合唱', '大サビ', 'バンド'], neg: ['静寂', 'バラード', 'ピアノ'] },
  '電子感': { pos: ['EDM', '電子', 'チップチューン'], neg: ['バンド', 'ギター', 'ピアノ', 'クラシック'] },
  '泣き': { pos: ['切ない', '感動', 'バラード', '切実'], neg: ['爽快', 'かわいい', 'ネットミーム'] },
  '不思議さ': { pos: ['奇妙', '実験音楽', '不穏', '宇宙'], neg: ['ポップ', '恋愛', '爽快'] },
};

export function deriveFeel(song) {
  const names = new Set((song.attributes || []).filter(a => a.weight > 0).map(a => a.name));
  const out = [];
  for (const [axis, { pos, neg }] of Object.entries(FEEL_AXES)) {
    let score = 0, hits = 0;
    for (const n of pos) if (names.has(n)) { score += 1; hits++; }
    for (const n of neg) if (names.has(n)) { score -= 1; hits++; }
    if (!hits) continue; // unrated stays unrated
    out.push({ kind: 'feel', name: axis, weight: Math.tanh(score / 2), confidence: Math.min(1, 0.4 + hits * 0.2) });
  }
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const base = 'https://vocaloid-million-code-api.mamoru64-net-pfu-jp.workers.dev';
  const data = await (await fetch(base + '/api/songs')).json();
  let rated = 0;
  const jobs = [];
  for (const song of data.songs) {
    const feel = deriveFeel(song);
    if (feel.length) { rated++; jobs.push([song.id, feel]); }
  }
  console.log(`songs=${data.songs.length} feel-rated=${rated}`);
  if (process.argv.includes('--upload')) {
    const token = readFileSync(new URL('../.admin-token', import.meta.url), 'utf8').trim();
    let done = 0, fail = 0;
    async function one([id, attributes]) {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const res = await fetch(`${base}/api/songs/${id}/attributes`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
            body: JSON.stringify({ attributes }),
          });
          if (res.ok) { done++; return; }
        } catch {}
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
      }
      fail++;
    }
    for (let i = 0; i < jobs.length; i += 5) {
      await Promise.all(jobs.slice(i, i + 5).map(one));
      if (i % 500 === 0) console.log(i, 'done', done, 'fail', fail);
    }
    console.log('DONE', done, 'FAIL', fail);
    console.log(await (await fetch(base + '/api/stats')).text());
  }
}
