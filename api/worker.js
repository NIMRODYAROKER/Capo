// Capo – שרת שמירת שירים (Cloudflare Worker + D1)
// משתמש אחד בלבד: ההרשמה נסגרת אחרי שנוצר המשתמש הראשון.

const ORIGINS = ['https://nimrodyaroker.github.io'];
const MAX_SONG = 200 * 1024;      // גודל מקסימלי לשיר אחד
const MAX_SONGS = 3000;           // מספר שירים מקסימלי
const MAX_BATCH = 400;            // שירים בבקשה אחת
const PBKDF2_ITER = 100000;
const SESSION_DAYS = 90;           // כניסה פגה אחרי 90 יום בלי שימוש

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created INTEGER NOT NULL, last INTEGER NOT NULL, agent TEXT)`,
  `CREATE TABLE IF NOT EXISTS songs (user_id INTEGER NOT NULL, id TEXT NOT NULL, data TEXT, u INTEGER NOT NULL, del INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, id))`,
  `CREATE TABLE IF NOT EXISTS attempts (k TEXT NOT NULL, t INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS attempts_k ON attempts (k, t)`,
  `CREATE TABLE IF NOT EXISTS events (t INTEGER NOT NULL, kind TEXT NOT NULL, info TEXT)`
];
let ready = false;
async function init(env) {
  if (ready) return;
  await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s)));
  ready = true;
}

function cors(req) {
  const o = req.headers.get('Origin');
  const h = { 'Vary': 'Origin' };
  if (o && ORIGINS.includes(o)) {
    h['Access-Control-Allow-Origin'] = o;
    h['Access-Control-Allow-Headers'] = 'authorization, content-type';
    h['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    h['Access-Control-Max-Age'] = '86400';
  }
  return h;
}
function json(req, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: Object.assign({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'strict-transport-security': 'max-age=31536000; includeSubDomains',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'"
    }, cors(req))
  });
}
const err = (req, msg, status = 400) => json(req, { error: msg }, status);

const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
function randB64(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64(a).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function sha256(s) { return b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
async function pbkdf2(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: PBKDF2_ITER }, key, 256);
  return b64(bits);
}
function same(a, b) { // השוואה בזמן קבוע
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function readBody(req, limit) {
  const len = +(req.headers.get('content-length') || 0);
  if (len > limit) return null;
  const text = await req.text();
  if (text.length > limit) return null;
  try { return JSON.parse(text); } catch (e) { return null; }
}

// הגבלת ניסיונות: עד max ניסיונות בחלון של win דקות
async function limited(env, k, max, win) {
  const now = Date.now();
  await env.DB.prepare('DELETE FROM attempts WHERE t < ?').bind(now - 24 * 3600e3).run();
  const r = await env.DB.prepare('SELECT COUNT(*) n FROM attempts WHERE k = ? AND t > ?').bind(k, now - win * 60e3).first();
  return r.n >= max;
}
const note = (env, k) => env.DB.prepare('INSERT INTO attempts (k, t) VALUES (?, ?)').bind(k, Date.now()).run();
const log = (env, kind, info) => env.DB.prepare('INSERT INTO events (t, kind, info) VALUES (?, ?, ?)').bind(Date.now(), kind, info || '').run();

function cleanName(n) { return typeof n === 'string' ? n.trim().toLowerCase() : ''; }
function validName(n) { return /^[a-z0-9א-ת_.-]{3,30}$/.test(n); }
function validPass(p) { return typeof p === 'string' && p.length >= 8 && p.length <= 128; }

async function newSession(env, userId, req) {
  const token = randB64(32);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token, user_id, created, last, agent) VALUES (?, ?, ?, ?, ?)')
    .bind(await sha256(token), userId, now, now, (req.headers.get('user-agent') || '').slice(0, 160)).run();
  return token;
}
async function auth(env, req) {
  const h = req.headers.get('authorization') || '';
  const m = h.match(/^Bearer ([A-Za-z0-9_-]{20,100})$/);
  if (!m) return null;
  const th = await sha256(m[1]);
  const s = await env.DB.prepare('SELECT s.user_id, s.last, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').bind(th).first();
  if (!s) return null;
  if (Date.now() - s.last > SESSION_DAYS * 86400e3) { await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(th).run(); return null; }
  if (Date.now() - s.last > 3600e3) await env.DB.prepare('UPDATE sessions SET last = ? WHERE token = ?').bind(Date.now(), th).run();
  return { id: s.user_id, name: s.name, th };
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });

    // בקשות שמשנות משהו מותרות רק מהאפליקציה עצמה
    const origin = req.headers.get('Origin');
    if (req.method === 'POST' && (!origin || !ORIGINS.includes(origin))) return err(req, 'forbidden', 403);

    await init(env);
    const ip = req.headers.get('cf-connecting-ip') || '?';
    const p = url.pathname;

    try {
      if (p === '/' && req.method === 'GET') return json(req, { app: 'capo', ok: true });

      // הצעות לשמות שירים מתוך החיפוש של אתרי האקורדים (Tab4U, נגנו, נגינה)
      if (p === '/suggest' && req.method === 'GET') {
        if (!origin || !ORIGINS.includes(origin)) return err(req, 'forbidden', 403);
        const q = String(url.searchParams.get('q') || '').trim().slice(0, 80);
        if (q.length < 2) return json(req, { results: [] });
        const H = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'accept-language': 'he-IL,he;q=0.9' };
        const get = (u, type) => fetch(u, { headers: H, cf: { cacheTtl: 3600 } })
          .then(r => r.ok ? (type === 'json' ? r.json() : r.text()) : null).catch(() => null);
        const ent = t => t.replace(/<[^>]*>/g, '').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
        const enc = encodeURIComponent(q);
        const [t4, ng, nn, dz] = await Promise.all([
          get('https://www.tab4u.com/resultsSimple?tab=songs&q=' + enc, 'text'),
          get('https://www.nagnu.co.il/next-api/anon/search/autocomplete?q=' + enc, 'json'),
          get('https://negina.co.il/search-artists-and-songs?query=' + enc, 'json'),
          // מאגר שירים ענק (עברית ולועזית) – משלים שירים שאתרי האקורדים לא מצאו
          get('https://api.deezer.com/search?limit=25&q=' + enc, 'json')
        ]);
        const lists = [[], [], [], []];
        if (t4) {
          const re = /href="(tabs\/songs\/[^"]+)"[\s\S]*?class="sNameI19">([\s\S]*?)<\/div>\s*<div class="aNameI19">([\s\S]*?)<\/div>/g;
          let m; while ((m = re.exec(t4)) && lists[0].length < 15) lists[0].push({ title: ent(m[2]).replace(/\s*\/\s*$/, ''), artist: ent(m[3]), site: 'Tab4U' });
        }
        ((ng && ng.data && ng.data.results) || []).forEach(x => {
          if (x.type !== 'song' || !x.name) return;
          const i = x.name.lastIndexOf(' - ');
          lists[1].push(i > 0 ? { title: x.name.slice(0, i).trim(), artist: x.name.slice(i + 3).trim(), site: 'נגנו' } : { title: x.name.trim(), artist: '', site: 'נגנו' });
        });
        (Array.isArray(nn) ? nn : []).forEach(x => { if (x.type === 'song' && x.name) lists[2].push({ title: String(x.name).trim(), artist: String(x.artistName || '').trim(), site: 'נגינה' }); });
        ((dz && dz.data) || []).forEach(x => {
          const title = String(x.title_short || x.title || '').replace(/\s*[(\[][^)\]]*(feat|ft\.|remaster|version|live|edit|mix)[^)\]]*[)\]]/gi, '').trim();
          if (title && x.artist && x.artist.name) lists[3].push({ title, artist: String(x.artist.name).trim(), site: 'deezer' });
        });
        // קודם שירים שבאמת מתאימים למה שהוקלד, ואז השאר; משלבים בין האתרים ומורידים כפילויות
        const norm = t => String(t).replace(/["'׳״`\-–,.()]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
        const words = norm(q).split(' ').filter(Boolean);
        // ניקוד: כמה מהמילים שהוקלדו מופיעות, ובונוס לשם שיר שמתחיל כמו מה שהוקלד
        // שירים מאתרי האקורדים מקבלים עדיפות קטנה כשההתאמה שווה
        const score = x => { const t = norm(x.title + ' ' + x.artist); let s = words.filter(w => t.includes(w)).length * 10; if (norm(x.title).startsWith(words[0] || '')) s += 5; if (t.includes(norm(q))) s += 20; if (x.site !== 'deezer') s += 3; return s; };
        const seen = new Set(), all = [];
        for (let i = 0; i < 25; i++) lists.forEach(l => {
          const x = l[i]; if (!x || !x.title) return;
          const k = norm(x.title) + '|' + norm(x.artist); if (seen.has(k)) return; seen.add(k);
          all.push({ title: x.title, artist: x.artist, s: score(x), o: all.length });
        });
        all.sort((a, b) => b.s - a.s || a.o - b.o);
        // רק תוצאות שיש בהן לפחות מילה אחת ממה שהוקלד
        const good = all.filter(x => x.s >= 10);
        return json(req, { results: (good.length ? good : all).slice(0, 15).map(x => ({ title: x.title, artist: x.artist })) });
      }

      // דף השיר מאתר האקורדים, כדי שהאפליקציה תסדר את השיר בעצמה (רק Tab4U, נגנו ונגינה)
      if (p === '/page' && req.method === 'GET') {
        if (!origin || !ORIGINS.includes(origin)) return err(req, 'forbidden', 403);
        let u; try { u = new URL(String(url.searchParams.get('url') || '')); } catch (e) { return err(req, 'bad'); }
        const HOSTS = ['www.tab4u.com', 'tab4u.com', 'en.tab4u.com', 'www.nagnu.co.il', 'nagnu.co.il', 'negina.co.il', 'www.negina.co.il'];
        if (u.protocol !== 'https:' || !HOSTS.includes(u.hostname)) return err(req, 'bad_site');
        if (await limited(env, 'page:' + ip, 200, 60)) return err(req, 'too_many', 429);
        await note(env, 'page:' + ip);
        const r = await fetch(u.toString(), { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', 'accept-language': 'he-IL,he;q=0.9' }, redirect: 'follow', cf: { cacheTtl: 3600 } }).catch(() => null);
        if (!r || !r.ok) return err(req, 'fetch_failed', 502);
        const html = (await r.text()).slice(0, 3 * 1024 * 1024);
        return json(req, { html });
      }

      if (p === '/status' && req.method === 'GET') {
        const r = await env.DB.prepare('SELECT COUNT(*) n FROM users').first();
        return json(req, { canRegister: r.n === 0 });
      }

      if (p === '/register' && req.method === 'POST') {
        if (await limited(env, 'reg:' + ip, 5, 60)) return err(req, 'too_many', 429);
        await note(env, 'reg:' + ip);
        const b = await readBody(req, 2000); if (!b) return err(req, 'bad');
        const name = cleanName(b.name);
        if (!validName(name)) return err(req, 'bad_name');
        if (!validPass(b.password)) return err(req, 'bad_password');
        const c = await env.DB.prepare('SELECT COUNT(*) n FROM users').first();
        if (c.n > 0) return err(req, 'closed', 403);
        const salt = randB64(16);
        const hash = await pbkdf2(b.password, salt);
        const r = await env.DB.prepare('INSERT INTO users (name, salt, hash, created) VALUES (?, ?, ?, ?)').bind(name, salt, hash, Date.now()).run();
        const uid = r.meta.last_row_id;
        await log(env, 'register', name);
        return json(req, { token: await newSession(env, uid, req), name });
      }

      if (p === '/login' && req.method === 'POST') {
        const b = await readBody(req, 2000); if (!b) return err(req, 'bad');
        const name = cleanName(b.name);
        if (await limited(env, 'ip:' + ip, 20, 15) || await limited(env, 'name:' + name, 8, 15)) {
          await log(env, 'login_blocked', name + ' ' + ip);
          return err(req, 'too_many', 429);
        }
        const u = validName(name) ? await env.DB.prepare('SELECT id, salt, hash FROM users WHERE name = ?').bind(name).first() : null;
        const hash = await pbkdf2(typeof b.password === 'string' ? b.password.slice(0, 128) : '', u ? u.salt : 'no-user-salt');
        if (!u || !same(hash, u.hash)) {
          await note(env, 'ip:' + ip); await note(env, 'name:' + name);
          await log(env, 'login_failed', name + ' ' + ip);
          return err(req, 'wrong', 401);
        }
        await env.DB.prepare('DELETE FROM attempts WHERE k = ?').bind('name:' + name).run();
        await log(env, 'login', name + ' ' + ip);
        return json(req, { token: await newSession(env, u.id, req), name });
      }

      // מכאן והלאה – רק עם כניסה
      const me = await auth(env, req);
      if (!me) return err(req, 'unauthorized', 401);

      if (p === '/me' && req.method === 'GET') return json(req, { name: me.name });

      if (p === '/logout' && req.method === 'POST') {
        await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(me.th).run();
        return json(req, { ok: true });
      }

      // שינוי סיסמה – רק מתוך מכשיר שכבר מחובר; שאר המכשירים מתנתקים
      if (p === '/password' && req.method === 'POST') {
        if (await limited(env, 'pw:' + me.id, 5, 60)) return err(req, 'too_many', 429);
        await note(env, 'pw:' + me.id);
        const b = await readBody(req, 2000); if (!b) return err(req, 'bad');
        if (!validPass(b.password)) return err(req, 'bad_password');
        const salt = randB64(16);
        const hash = await pbkdf2(b.password, salt);
        await env.DB.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, hash, me.id).run();
        await env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').bind(me.id, me.th).run();
        await log(env, 'password_changed', me.name + ' ' + ip);
        return json(req, { ok: true });
      }

      if (p === '/songs' && req.method === 'GET') {
        const r = await env.DB.prepare('SELECT id, data, u, del FROM songs WHERE user_id = ?').bind(me.id).all();
        return json(req, { songs: r.results.map(x => ({ id: x.id, u: x.u, del: !!x.del, data: x.del ? null : JSON.parse(x.data) })) });
      }

      if (p === '/songs' && req.method === 'POST') {
        const b = await readBody(req, 8 * 1024 * 1024);
        if (!b || !Array.isArray(b.changes) || b.changes.length > MAX_BATCH) return err(req, 'bad');
        const cnt = await env.DB.prepare('SELECT COUNT(*) n FROM songs WHERE user_id = ? AND del = 0').bind(me.id).first();
        if (cnt.n + b.changes.length > MAX_SONGS + MAX_BATCH) return err(req, 'too_many_songs');
        const stmts = [];
        for (const c of b.changes) {
          if (!c || typeof c.id !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(c.id)) return err(req, 'bad_id');
          const u = Math.min(+c.u || Date.now(), Date.now() + 60e3);
          if (c.del) {
            stmts.push(env.DB.prepare(`INSERT INTO songs (user_id, id, data, u, del) VALUES (?, ?, NULL, ?, 1)
              ON CONFLICT (user_id, id) DO UPDATE SET data = NULL, u = excluded.u, del = 1 WHERE excluded.u >= songs.u`).bind(me.id, c.id, u));
          } else {
            if (!c.data || typeof c.data !== 'object' || Array.isArray(c.data)) return err(req, 'bad_song');
            const d = JSON.stringify(c.data);
            if (d.length > MAX_SONG) return err(req, 'song_too_big');
            stmts.push(env.DB.prepare(`INSERT INTO songs (user_id, id, data, u, del) VALUES (?, ?, ?, ?, 0)
              ON CONFLICT (user_id, id) DO UPDATE SET data = excluded.data, u = excluded.u, del = 0 WHERE excluded.u >= songs.u`).bind(me.id, c.id, d, u));
          }
        }
        if (stmts.length) await env.DB.batch(stmts);
        return json(req, { ok: true, n: stmts.length });
      }

      return err(req, 'not_found', 404);
    } catch (e) {
      console.log('error', e && e.message);
      return err(req, 'server', 500);
    }
  }
};
