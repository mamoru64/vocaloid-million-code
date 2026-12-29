import { readFileSync } from 'node:fs';
import { validate } from './catalog-sync.mjs';
const [id, oldPath, newPath, videoPath] = process.argv.slice(2);
if (!videoPath) throw new Error('Usage: node backend/scripts/catalog-from-tsv.mjs BATCH_ID OLD.tsv NEW.tsv videos.json');
const rows = file => readFileSync(file,'utf8').split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('#')).map(l=>l.split('|'));
const key = r => r.slice(0,2).join('|');
const before = new Set(rows(oldPath).map(key));
const videos = JSON.parse(readFileSync(videoPath,'utf8'));
const songs = rows(newPath).filter(r=>!before.has(key(r))).map(r=>{
  const [producer,title,year,voice,genre,mood,tag,clue] = r;
  const v=videos[key(r)];
  const urls={nico:'https://www.nicovideo.jp/watch/',youtube:'https://www.youtube.com/watch?v='};
  return {producer,title,year:Number(year),...(clue?.trim()?{clue:clue.trim()}:{}),
    video:{provider:v?.provider,id:v?.id,source:urls[v?.provider]+v?.id},
    attributes:Object.entries({voice,genre,mood,tag}).flatMap(([kind,values])=>(values??'')
      .split(',').map(s=>s.trim()).filter(Boolean).map(name=>({kind,name,weight:1,confidence:1})))};
});
console.log(JSON.stringify(validate({version:1,id,songs}),null,2));
