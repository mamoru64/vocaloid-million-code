// ボカロ探偵 MILLION CODE backend — Cloudflare Workers + D1
// API:
//   GET  /api/songs                 all songs with attribute weights
//   GET  /api/attributes            attribute definitions
//   GET  /api/stats
//   POST /api/songs                 (admin) add song + attributes
//   PUT  /api/songs/:id/attributes  (admin) upsert attribute weights
//   POST /api/plays                 record play, learn weights (Akinator-style)
// Admin auth: Authorization: Bearer <ADMIN_TOKEN>

const LEARN_RATE = 0.05; // small step per play to resist spam

function cors(resp) {
  resp.headers.set('Access-Control-Allow-Origin', '*');
  resp.headers.set('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  resp.headers.set('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  return resp;
}
const json = (obj, status = 200) =>
  cors(new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function isAdmin(req, env) {
  return env.ADMIN_TOKEN && req.headers.get('Authorization') === `Bearer ${env.ADMIN_TOKEN}`;
}

async function upsertAttribute(db, kind, name) {
  await db.prepare('INSERT OR IGNORE INTO attributes(kind,name) VALUES(?,?)').bind(kind, name).run();
  const row = await db.prepare('SELECT id FROM attributes WHERE kind=? AND name=?').bind(kind, name).first();
  return row.id;
}

async function setSongAttributes(db, songId, attrs) {
  // attrs: [{kind, name, weight?, confidence?}]
  for (const a of attrs || []) {
    if (!a.kind || !a.name) continue;
    const attrId = await upsertAttribute(db, a.kind, a.name);
    await db.prepare(
      `INSERT INTO song_attributes(song_id,attribute_id,weight,confidence) VALUES(?,?,?,?)
       ON CONFLICT(song_id,attribute_id) DO UPDATE SET weight=excluded.weight,
         confidence=excluded.confidence, updated_at=datetime('now')`
    ).bind(songId, attrId, clamp(a.weight ?? 1, -1, 1), clamp(a.confidence ?? 1, 0, 1)).run();
  }
}

async function learn(db, songId, answers, direction) {
  // direction +1: this song was correct -> move weights toward answers
  // direction -1: this song was wrongly guessed -> move weights away
  if (!songId) return;
  for (const ans of answers || []) {
    const value = clamp(Number(ans.answer) || 0, -1, 1);
    if (value === 0) continue;
    let attrId = ans.attribute_id;
    if (!attrId && ans.kind && ans.name) attrId = await upsertAttribute(db, ans.kind, ans.name);
    if (!attrId) continue;
    const cur = await db.prepare(
      'SELECT weight FROM song_attributes WHERE song_id=? AND attribute_id=?'
    ).bind(songId, attrId).first();
    const target = direction * value;
    const next = cur ? clamp(cur.weight + (target - cur.weight) * LEARN_RATE, -1, 1)
                     : clamp(target * LEARN_RATE * 4, -1, 1); // first evidence, still small
    await db.prepare(
      `INSERT INTO song_attributes(song_id,attribute_id,weight,confidence,votes) VALUES(?,?,?,0.5,1)
       ON CONFLICT(song_id,attribute_id) DO UPDATE SET weight=excluded.weight,
         votes=votes+1, updated_at=datetime('now')`
    ).bind(songId, attrId, next).run();
  }
}


// Mechanically fetch metadata from the MV URL (best effort, no API key).
async function fetchVideoMeta(provider, id, env) {
  try {
    if (provider === 'nico') {
      const res = await fetch(`https://ext.nicovideo.jp/api/getthumbinfo/${id}`);
      const xml = await res.text();
      const pick = tag => xml.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1] ?? null;
      return {
        published_at: pick('first_retrieve'),
        view_count: Number(pick('view_counter')) || null,
        comment_count: Number(pick('comment_num')) || null,
        mylist_count: Number(pick('mylist_counter')) || null,
      };
    }
    if (provider === 'youtube' && env?.YOUTUBE_API_KEY) {
      const res = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&id=${id}&key=${env.YOUTUBE_API_KEY}`);
      const data = await res.json();
      const item = data.items?.[0];
      if (item) return {
        published_at: item.snippet?.publishedAt ?? null,
        view_count: Number(item.statistics?.viewCount) || null,
      };
    }
    if (provider === 'youtube') {
      const res = await fetch(`https://www.youtube.com/watch?v=${id}`, {
        headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'ja' },
      });
      const html = await res.text();
      const publish = html.match(/"publishDate":"([^"]+)"/)?.[1]
        ?? html.match(/"uploadDate":"([^"]+)"/)?.[1] ?? null;
      const views = html.match(/"viewCount":"(\d+)"/)?.[1] ?? null;
      return { published_at: publish, view_count: views ? Number(views) : null };
    }
  } catch { /* best effort */ }
  return {};
}

async function enrichSong(db, songId, provider, videoId, env) {
  if (!provider || !videoId) return;
  const meta = await fetchVideoMeta(provider, videoId, env);
  if (!meta.published_at && !meta.view_count) return;
  const year = meta.published_at ? Number(meta.published_at.slice(0, 4)) : null;
  await db.prepare(
    `UPDATE songs SET published_at=COALESCE(?,published_at), view_count=COALESCE(?,view_count),
     year=COALESCE(year,?), updated_at=datetime('now') WHERE id=?`
  ).bind(meta.published_at ?? null, meta.view_count ?? null, year, songId).run();
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname;
    if (req.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
    const db = env.DB;
    try {
      if (req.method === 'GET' && path === '/api/songs') {
        const songs = (await db.prepare('SELECT * FROM songs ORDER BY id').all()).results;
        const links = (await db.prepare(
          `SELECT sa.song_id, a.kind, a.name, sa.weight, sa.confidence
           FROM song_attributes sa JOIN attributes a ON a.id=sa.attribute_id`
        ).all()).results;
        const byId = new Map(songs.map(s => [s.id, { ...s, attributes: [] }]));
        for (const l of links) byId.get(l.song_id)?.attributes.push(
          { kind: l.kind, name: l.name, weight: l.weight, confidence: l.confidence });
        return json({ songs: [...byId.values()] });
      }
      if (req.method === 'GET' && path === '/api/attributes') {
        const rows = (await db.prepare(
          `SELECT a.*, COUNT(sa.song_id) AS song_count FROM attributes a
           LEFT JOIN song_attributes sa ON sa.attribute_id=a.id GROUP BY a.id ORDER BY a.kind,a.name`
        ).all()).results;
        return json({ attributes: rows });
      }
      if (req.method === 'GET' && path === '/api/stats') {
        const one = async q => (await db.prepare(q).first()).c;
        return json({
          songs: await one('SELECT COUNT(*) c FROM songs'),
          attributes: await one('SELECT COUNT(*) c FROM attributes'),
          links: await one('SELECT COUNT(*) c FROM song_attributes'),
          plays: await one('SELECT COUNT(*) c FROM plays'),
          wins: await one("SELECT COUNT(*) c FROM plays WHERE result='win'"),
        });
      }
      if (req.method === 'POST' && path === '/api/songs') {
        if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
        const b = await req.json();
        if (!b.producer || !b.title) return json({ error: 'producer and title required' }, 400);
        const r = await db.prepare(
          `INSERT INTO songs(producer,title,year,clue,video_provider,video_id,source)
           VALUES(?,?,?,?,?,?,?) ON CONFLICT(producer,title) DO UPDATE SET
           year=excluded.year, clue=excluded.clue, updated_at=datetime('now') RETURNING id`
        ).bind(b.producer, b.title, b.year ?? null, b.clue ?? '',
               b.video_provider ?? null, b.video_id ?? null, b.source ?? null).first();
        await setSongAttributes(db, r.id, b.attributes);
        await Promise.race([enrichSong(db, r.id, b.video_provider, b.video_id, env), new Promise(r2 => setTimeout(r2, 4000))]);
        return json({ id: r.id }, 201);
      }
      const m = path.match(/^\/api\/songs\/(\d+)\/attributes$/);
      if (req.method === 'PUT' && m) {
        if (!isAdmin(req, env)) return json({ error: 'unauthorized' }, 401);
        const b = await req.json();
        await setSongAttributes(db, Number(m[1]), b.attributes);
        return json({ ok: true });
      }
      if (req.method === 'POST' && path === '/api/plays') {
        const b = await req.json();
        if (!['win', 'lose'].includes(b.result)) return json({ error: 'result must be win|lose' }, 400);
        let correctId = b.correct_song_id ?? null;
        let registeredNew = false;
        // Akinator-style: unknown correct song can be registered on a loss.
        if (!correctId && b.new_song?.producer && b.new_song?.title) {
          const existing = await db.prepare(
            'SELECT id FROM songs WHERE producer=? AND title=?'
          ).bind(b.new_song.producer, b.new_song.title).first();
          registeredNew = !existing;
          const r = await db.prepare(
            `INSERT INTO songs(producer,title,year,clue,video_provider,video_id,source) VALUES(?,?,?,?,?,?,?)
             ON CONFLICT(producer,title) DO UPDATE SET clue=excluded.clue,
             video_provider=excluded.video_provider, video_id=excluded.video_id,
             source=excluded.source, updated_at=datetime('now') RETURNING id`
          ).bind(b.new_song.producer, b.new_song.title, b.new_song.year ?? null, b.new_song.clue ?? '',
                 b.new_song.video_provider ?? null, b.new_song.video_id ?? null, b.new_song.source ?? null).first();
          correctId = r.id;
          await Promise.race([enrichSong(db, correctId, b.new_song.video_provider, b.new_song.video_id, env), new Promise(r2 => setTimeout(r2, 4000))]);
          await setSongAttributes(db, correctId,
            (b.answers || []).filter(a => a.kind && a.name && Number(a.answer) > 0)
              .map(a => ({ kind: a.kind, name: a.name, weight: clamp(Number(a.answer), -1, 1), confidence: 0.5 })));
        }
        await db.prepare(
          'INSERT INTO plays(result,guessed_song_id,correct_song_id,answers) VALUES(?,?,?,?)'
        ).bind(b.result, b.guessed_song_id ?? null, correctId, JSON.stringify(b.answers || [])).run();
        if (correctId) await learn(db, correctId, b.answers, +1);
        if (b.result === 'lose' && b.guessed_song_id && b.guessed_song_id !== correctId)
          await learn(db, b.guessed_song_id, b.answers, -1);
        return json({ ok: true, correct_song_id: correctId, registered_new: registeredNew });
      }
      return json({ error: 'not found' }, 404);
    } catch (e) {
      return json({ error: String(e?.message || e) }, 500);
    }
  },
};
