// Apply attribute analysis results to the backend.
// Input: JSON file [{song_id, attributes:[{kind,name,weight,confidence}]}]
// Usage: node backend/scripts/apply-analysis.mjs analysis.json
import { readFileSync } from 'node:fs';
const API = process.env.MILLION_CODE_API || 'https://vocaloid-million-code-api.mamoru64-net-pfu-jp.workers.dev';
const token = readFileSync(new URL('../.admin-token', import.meta.url), 'utf8').trim();
const items = JSON.parse(readFileSync(process.argv[2], 'utf8'));
let ok = 0;
for (const item of items) {
  const res = await fetch(`${API}/api/songs/${item.song_id}/attributes`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ attributes: item.attributes }),
  });
  if (res.ok) ok++; else console.error('failed', item.song_id, res.status);
}
console.log(`applied ${ok}/${items.length}`);
const stats = await (await fetch(API + '/api/stats')).json();
console.log(stats);
