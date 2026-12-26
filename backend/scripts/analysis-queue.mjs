// List songs that most need attribute analysis (sparse attributes, has clue).
// Usage: node backend/scripts/analysis-queue.mjs [count]
const API = process.env.MILLION_CODE_API || 'https://vocaloid-million-code-api.mamoru64-net-pfu-jp.workers.dev';
const count = Number(process.argv[2] || 30);
const { songs } = await (await fetch(API + '/api/songs')).json();
const scored = songs.map(s => ({
  ...s,
  score: (s.clue ? 2 : 0) + Math.max(0, 6 - s.attributes.length),
})).sort((a, b) => b.score - a.score || b.id - a.id);
for (const s of scored.slice(0, count)) {
  const attrs = s.attributes.map(a => `${a.kind}:${a.name}=${a.weight}`).join(' ');
  console.log(`#${s.id} ${s.producer} / ${s.title} (${s.year ?? '?'}) clue: ${s.clue || '-'} | ${attrs}`);
}
