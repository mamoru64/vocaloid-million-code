// dist/song-data.tsv (+ dist/videos.json) -> D1 import SQL
// Usage: node backend/scripts/import-tsv.mjs > backend/import.sql
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const tsv = readFileSync(join(root, 'dist', 'song-data.tsv'), 'utf8');
let videos = {};
try { videos = JSON.parse(readFileSync(join(root, 'dist', 'videos.json'), 'utf8')); } catch {}

const esc = s => `'${String(s).replace(/'/g, "''")}'`;
const lines = tsv.split(/\r?\n/).filter(l => l && !l.startsWith('#'));
const kinds = [['voices', 'voice'], ['genres', 'genre'], ['moods', 'mood'], ['tags', 'tag']];
const out = ['BEGIN TRANSACTION;'];
const seenAttr = new Set();
let songCount = 0, linkCount = 0;

for (const line of lines) {
  const [producer, title, year, voices, genres, moods, tags, clue] = line.split('|');
  if (!producer || !title) continue;
  const v = videos[`${producer}|${title}`] || {};
  out.push(
    `INSERT OR IGNORE INTO songs(producer,title,year,clue,video_provider,video_id,source) VALUES(` +
    `${esc(producer)},${esc(title)},${year ? Number(year) : 'NULL'},${esc(clue || '')},` +
    `${v.provider ? esc(v.provider) : 'NULL'},${v.id ? esc(v.id) : 'NULL'},${v.source ? esc(v.source) : 'NULL'});`);
  songCount++;
  const cols = { voices, genres, moods, tags };
  for (const [col, kind] of kinds) {
    for (const name of (cols[col] || '').split(',').map(s => s.trim()).filter(Boolean)) {
      const key = `${kind}|${name}`;
      if (!seenAttr.has(key)) {
        seenAttr.add(key);
        out.push(`INSERT OR IGNORE INTO attributes(kind,name) VALUES(${esc(kind)},${esc(name)});`);
      }
      // Empty column = unrated (no row). Present attribute = weight 1.0.
      out.push(
        `INSERT OR IGNORE INTO song_attributes(song_id,attribute_id,weight,confidence) ` +
        `SELECT s.id,a.id,1.0,1.0 FROM songs s,attributes a ` +
        `WHERE s.producer=${esc(producer)} AND s.title=${esc(title)} AND a.kind=${esc(kind)} AND a.name=${esc(name)};`);
      linkCount++;
    }
  }
}
out.push('COMMIT;');
console.error(`songs=${songCount} attributes=${seenAttr.size} links=${linkCount}`);
process.stdout.write(out.join('\n') + '\n');
