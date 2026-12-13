(function () {
  'use strict';
  const E = window.CapoEngine;
  const $ = s => document.querySelector(s);
  const KEY = 'capo.v1', PKEY = 'capo.pending';

  /* ---------- icons ---------- */
  const IC = {
    note: '<svg class="i" viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
    link: '<svg class="i" viewBox="0 0 24 24"><path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1"/><path d="M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1"/></svg>',
    ext: '<svg class="i" viewBox="0 0 24 24"><path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/></svg>',
    search: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    paste: '<svg class="i" viewBox="0 0 24 24"><rect x="6" y="4" width="12" height="17" rx="3"/><path d="M9 4.5V3h6v1.5M9 11h6M9 15h4"/></svg>',
    copy: '<svg class="i" viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/></svg>',
    edit: '<svg class="i" viewBox="0 0 24 24"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13 7l4 4"/></svg>',
    trash: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/></svg>',
    reload: '<svg class="i" viewBox="0 0 24 24"><path d="M20 11a8 8 0 10-2.3 5.7"/><path d="M20 4v7h-7"/></svg>',
    share: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 13v6a2 2 0 002 2h10a2 2 0 002-2v-6"/></svg>',
    play: '<path d="M8 5l11 7-11 7z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>'
  };
  const SITES = [
    { id: 'Tab4U', name: 'Tab4U', color: '#f4a641', url: q => 'https://www.tab4u.com/resultsSimple?tab=songs&q=' + enc(q) },
    { id: 'נגנו', name: 'נגנו', color: '#7fd6c4', url: q => 'https://www.google.com/search?q=' + enc('site:nagnu.co.il ' + q + ' אקורדים') },
    { id: 'נגינה', name: 'נגינה', color: '#e07a9a', url: q => 'https://www.google.com/search?q=' + enc('site:negina.co.il ' + q) },
    { id: 'Ultimate Guitar', name: 'Ultimate', color: '#ffd36b', url: q => 'https://www.ultimate-guitar.com/search.php?search_type=title&value=' + enc(q) },
    { id: 'GuitarTuna', name: 'GuitarTuna', color: '#7ee08a', url: q => 'https://www.google.com/search?q=' + enc('site:guitartuna.com ' + q + ' chords') }
  ];
  function enc(s) { return encodeURIComponent(s.trim()); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  /* ---------- storage (only on this phone) ---------- */
  let db;
  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db) db = { songs: [], removed: [], seeded: false, font: 19, speed: 3, spd3: true };
    // auto-scroll got 3x slower per step: keep the same real speed he already had (old 1 = new 3)
    if (!db.spd3) { db.speed = Math.max(1, Math.min(9, (db.speed || 1) * 3)); db.spd3 = true; save(); }
    if (!db.seeded) {
      (window.CAPO_SEED || []).forEach(s => {
        if (!db.songs.some(x => x.url === s.url)) db.songs.push({ id: uid(), title: s.title, artist: s.artist, site: s.site, url: s.url, song: null, t: 0 });
      });
      db.seeded = true; save();
    }
    // songs that got another song's name by mistake (paste bug): bring back the real name from the list
    const SEED = window.CAPO_SEED || []; let renamed = false;
    const words = x => x && x.song ? E.lettersOnly(x.song.blocks.flat().map(r => r.lyric || '').join(' ')) : '';
    db.songs.forEach(x => {
      const own = x.url && SEED.find(z => z.url === x.url);
      if (!own || x.title === own.title) return;
      const lw = words(x); if (lw && lw.includes(E.lettersOnly(x.title)) && !lw.includes(E.lettersOnly(own.title))) return;
      if (SEED.some(z => z.url !== x.url && z.title === x.title)) { x.title = own.title; x.artist = own.artist; renamed = true; }
    });
    // two songs with the same name: the one whose lyrics don't have its name gets the name found in its lyrics
    db.songs.forEach(x => {
      if (!x.song || !x.title || !db.songs.some(y => y !== x && y.title === x.title)) return;
      const lw = words(x); if (!lw || lw.includes(E.lettersOnly(x.title))) return;
      const pool = SEED.concat(db.songs.filter(y => y.song && !y.url));
      const hit = pool.filter(z => z.title && E.lettersOnly(z.title).length >= 5 && lw.includes(E.lettersOnly(z.title)))
        .sort((a, b) => b.title.length - a.title.length)[0];
      if (hit && hit.title !== x.title) {
        const same = SEED.find(z => z.title === hit.title);
        x.title = hit.title; x.artist = hit.artist || '';
        if (same) { x.url = same.url; x.site = same.site; db.songs = db.songs.filter(y => y === x || y.url !== same.url || y.song); }
        renamed = true;
      }
    });
    if (renamed) save();
    // known line layouts for songs already saved on the phone (words per line only, no lyrics stored here)
    const LAYOUTS = [{ id: 'agrof-2', title: 'אגרוף', start: ['אז', 'הנה'], capo: 1,
      map: '2 Em;1 Bm 2 C;D 4 Em;Bm 3 C D>;2 Em Bm 4 C;2 D 4 Em;1 Bm 2 C D>;;1 Am 2;Bm 2;Em 2 D;2 Am 1 Bm;1 Em 1 D;2 Am 2 Bm7;2 Em 2 D;2 Am 3 Bm;2 Cmaj7 2 D D>;;1 Em;2 Bm 3 C;4 Am 1 Em;2 Bm 3 Cmaj7;2 D 1;;1 Am 2;Bm 2;Em 2 D;2 Am 1 Bm;1 Em 1 D;2 Am 2 Bm;2 Em 2 D;3 Am 2 Bm7;2 Cmaj7 2 D;;|Em Em;;1 Am 2;Bm 2;Em 2 D;2 Am 1 Bm;1 Em 1 D;2 Am 2 Bm;2 Em 2 D;1 Am 4 Bm;2 Cmaj7 2 D;;|C D Em Bm Cmaj7 D Em Bm;;2 Em;1 Bm 2 C+C'  },
      // GuitarTuna paste where the chords slid one line down: chord places as on Ultimate Guitar (fix: words that the paste glued together or split)
      { id: 'mbir-2', title: 'My body isnt ready', start: ['Oh', 'oh'], fix: [['youAnd', 'you And'], ['kids a gain', 'kids again'], [' 2026Pop', '']],
      map: 'Dm Bb F C;;F 3 C;5 Bb;3 F 3 C;Dm 4 C;6 Bb;5 F C 2;;Gm 4 Bb 2;F 4 C 3;Gm 4 Bb 2;F 3 C 2;;F 4 C;4 Bb;7 F 1 C;;Dm 4 C;7 Bb;5 F 1 C;;Gm 4 Bb 2;F 4 C 3;Gm 4 Bb 2;F 3 C 2;;Bb 3 C 3 Am 4 Dm;Bb 3 C 2 Am 3 Dm G>;;Gm 4 Bb 2;F 4 C 3;Gm 4 Bb 2;F 3 C 2;Gm 4 Bb 2;F 4 C 3;Gm 4 Bb 2;F 3 C 2 F>' }];
    let laid = false;
    db.songs.forEach(x => {
      const L = LAYOUTS.find(l => l.title === x.title);
      if (!L || !x.song || (x.fixes || []).includes(L.id)) return;
      if (!x.song.capo && L.capo) x.song.capo = L.capo;
      let src = x.song;
      if (L.fix) { src = JSON.parse(JSON.stringify(x.song)); src.blocks.forEach(b => b.forEach(e => { if (e.lyric) L.fix.forEach(([a, z]) => { e.lyric = e.lyric.split(a).join(z); }); })); }
      const s2 = E.applyMap(src, L.start, L.map);
      if (s2) { x.song = s2; x.fixes = (x.fixes || []).concat(L.id); laid = true; }
    });
    if (laid) save();
    // songs saved by older versions with guitar-tab lines, notes or labels left in: remove them (chords stay as they are)
    let tidied = false;
    db.songs.forEach(x => {
      if (!x.song || (x.fixes || []).includes('tidy-1')) return;
      const s2 = E.tidy(x.song);
      if (s2) { x.song = s2; tidied = true; }
      x.fixes = (x.fixes || []).concat('tidy-1');
    });
    if (tidied) save();
    // chord names written inside the lyric, like "(B flat major)": take them out of saved songs
    let named = false;
    db.songs.forEach(x => {
      if (!x.song || (x.fixes || []).includes('named-1')) return;
      const s2 = E.dropNamedSong(x.song);
      if (s2) { x.song = s2; named = true; }
      x.fixes = (x.fixes || []).concat('named-1'); named = true;
    });
    if (named) save();
    // notes written into saved songs, like "CHORUS: TOGETHER (Different lyrics...)": take them out
    let noted = false;
    db.songs.forEach(x => {
      if (!x.song || (x.fixes || []).includes('notes-1')) return;
      const s2 = E.dropNotes(x.song);
      if (s2) x.song = s2;
      x.fixes = (x.fixes || []).concat('notes-1'); noted = true;
    });
    if (noted) save();
    // side-by-side lines (two languages sung together) that an older version glued to the next line: split them back
    let duoFix = false;
    db.songs.forEach(x => {
      if (!x.song || (x.fixes || []).includes('duo-1')) return;
      const s2 = E.fixDuo(x.song);
      if (s2) x.song = s2;
      x.fixes = (x.fixes || []).concat('duo-1'); duoFix = true;
    });
    if (duoFix) save();
    dedupe();
    // songs saved before the line fix (one word per line): rebuild them
    let fixed = false;
    db.songs.forEach(x => { if (x.song && E.isWordPerLine(x.song)) { x.song = E.repair(x.song); fixed = true; } });
    if (fixed) save();
  }
  function save(noSync) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { toast('לא הצלחתי לשמור בטלפון'); } if (!noSync) schedulePush(); }

  /* ---------- user + cloud sync (songs also saved on the server) ---------- */
  const API = 'https://capo.nimrodyaroker.workers.dev', AKEY = 'capo.auth', SKEY = 'capo.sync';
  function getAuth() { try { const a = JSON.parse(localStorage.getItem(AKEY)); return a && a.token ? a : null; } catch (e) { return null; } }
  function setAuth(a) { if (a) localStorage.setItem(AKEY, JSON.stringify(a)); else localStorage.removeItem(AKEY); }
  function syncMap() { try { return JSON.parse(localStorage.getItem(SKEY)) || {}; } catch (e) { return {}; } }
  function setSyncMap(m) { try { localStorage.setItem(SKEY, JSON.stringify(m)); } catch (e) { } }
  function strip(s) { const o = Object.assign({}, s); delete o.u; delete o.id; return o; }
  function hashOf(o) { const t = JSON.stringify(o); let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + '.' + t.length; }
  const songHash = s => hashOf(strip(s));
  async function api(method, path, body) {
    const a = getAuth(); const h = { 'content-type': 'application/json' };
    if (a) h.authorization = 'Bearer ' + a.token;
    const r = await fetch(API + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' });
    let d = null; try { d = await r.json(); } catch (e) { }
    if (r.status === 401 && a && path !== '/login') { setAuth(null); showLogin(); }
    if (!r.ok) { const e = new Error((d && d.error) || 'net'); e.status = r.status; throw e; }
    return d;
  }
  let syncing = false, again = false, pushT = 0;
  function schedulePush() { if (!getAuth()) return; clearTimeout(pushT); pushT = setTimeout(() => sync(false), 1500); }
  function replaceSong(mine, data, id, u) { Object.keys(mine).forEach(k => delete mine[k]); Object.assign(mine, data, { id, u }); }
  async function pull() {
    const r = await api('GET', '/songs');
    const S = syncMap(), srv = new Set(r.songs.map(x => x.id));
    let changed = false;
    r.songs.forEach(x => {
      let mine = db.songs.find(s => s.id === x.id);
      if (x.del) {
        if (mine && (!S[x.id] || S[x.id] === songHash(mine))) { db.songs = db.songs.filter(s => s !== mine); if (cur === mine) goHome(); changed = true; }
        delete S[x.id]; return;
      }
      if (!x.data) return;
      const sh = hashOf(x.data);
      if (!mine) {
        // the same song saved on this phone before signing in (other id)
        mine = db.songs.find(s => !S[s.id] && !srv.has(s.id) && sameSong(s, x.data));
        if (mine) {
          const keepLocal = mine.song && (!x.data.song || (mine.t || 0) > (x.data.t || 0));
          if (keepLocal) { mine.id = x.id; mine.u = 0; }
          else { replaceSong(mine, x.data, x.id, x.u); S[x.id] = sh; }
        } else { db.songs.push(Object.assign({}, x.data, { id: x.id, u: x.u })); S[x.id] = sh; }
        changed = true; return;
      }
      const lh = songHash(mine);
      if (lh === sh) { S[x.id] = sh; mine.u = Math.max(mine.u || 0, x.u); return; }
      if (S[x.id] === lh || x.u > (mine.u || 0)) { replaceSong(mine, x.data, x.id, x.u); S[x.id] = sh; changed = true; }
    });
    setSyncMap(S);
    if (changed) { dedupe(); save(true); if (cur) { const c = db.songs.find(s => s.id === cur.id); if (c) { cur = c; renderSong(); } } else renderHome(); }
  }
  async function push() {
    const S = syncMap(), ids = new Set(), changes = [], hs = {};
    db.songs.forEach(s => {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(String(s.id))) s.id = uid();
      ids.add(s.id); const h = songHash(s);
      if (S[s.id] !== h) { s.u = Date.now(); hs[s.id] = h; changes.push({ id: s.id, u: s.u, data: strip(s) }); }
    });
    Object.keys(S).forEach(id => { if (!ids.has(id)) changes.push({ id, u: Date.now(), del: true }); });
    if (!changes.length) return;
    save(true);
    for (let i = 0; i < changes.length; i += 200) {
      const part = changes.slice(i, i + 200);
      await api('POST', '/songs', { changes: part });
      part.forEach(c => { if (c.del) delete S[c.id]; else S[c.id] = hs[c.id]; });
      setSyncMap(S);
    }
  }
  async function sync(doPull) {
    if (!getAuth()) return;
    if (syncing) { again = true; return; }
    syncing = true;
    try { if (doPull) { await pull(); setTimeout(siteFixes, 800); } await push(); }
    catch (e) { if (e.status === 401) return; }
    finally { syncing = false; if (again) { again = false; setTimeout(() => sync(false), 500); } }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(true); });

  /* songs on Tab4U / נגנו / נגינה: read the song page straight from the site, so nothing gets mixed up on the way */
  const PAGE_HOSTS = /^https:\/\/(www\.|en\.)?(tab4u\.com|nagnu\.co\.il|negina\.co\.il)\//;
  function canReload(x) { return !!(x && x.url && PAGE_HOSTS.test(x.url)); }
  async function songFromSite(x) {
    const r = await fetch(API + '/page?url=' + encodeURIComponent(x.url), { cache: 'no-store' });
    if (!r.ok) return null;
    const d = await r.json(); if (!d || !d.html) return null;
    const st = E.fromHtml(d.html); if (!st) return null;
    const song = E.clean(st.text, { capo: st.capo, origChords: st.origChords });
    delete song.meta;
    return song.blocks.length ? song : null;
  }
  function lyricCount(sg) { return sg ? sg.blocks.reduce((n, b) => n + b.filter(e => e.lyric).length, 0) : 0; }
  function putSong(x, song) {
    if (x.song) x.prev = x.song; // the old version stays, just in case
    x.song = song; x.t = Date.now(); x.steps = 0; delete x.mode;
  }
  async function reloadFromSite(x) {
    toast('טוען את השיר מהאתר…', 2500);
    let song = null; try { song = await songFromSite(x); } catch (e) { song = null; }
    if (!song) { toast('לא הצלחתי לטעון מהאתר. אפשר להדביק את השיר ידנית', 3600); return; }
    putSong(x, song); save();
    if (cur && cur.id === x.id) { steps = startSteps(x); renderSong(); }
    toast('השיר נטען מחדש מהאתר', 2600);
  }
  // once: fix the songs that were saved before (reversed chords in Hebrew lines, mixed-up lines)
  let fixing = false;
  async function siteFixes() {
    if (fixing || !db) return; fixing = true;
    try {
      // pasted from a Hebrew Tab4U page with no link to load again: flip the chords back in place
      let flipped = false;
      db.songs.forEach(x => {
        if (!x.song || canReload(x) || (x.fixes || []).includes('rtl-1')) return;
        if (x.site === 'Tab4U') { const s2 = E.flipSavedRtl(x.song); if (s2) { x.song = s2; flipped = true; } }
        x.fixes = (x.fixes || []).concat('rtl-1'); flipped = true;
      });
      if (flipped) { save(); if (cur && cur.song) renderSong(); }
      // songs with a link to the site: load each one again from the site
      const list = db.songs.filter(x => canReload(x) && !(x.fixes || []).includes('site-1'));
      let done = 0;
      for (const x of list) {
        if (document.visibilityState !== 'visible') break;
        let song = null, ok = true;
        try { song = await songFromSite(x); } catch (e) { ok = false; }
        if (!ok) break; // no internet: try next time
        // keep the saved version if the site gave something clearly worse
        if (song && (!x.song || lyricCount(song) >= lyricCount(x.song) * 0.6)) { putSong(x, song); if (cur && cur.id === x.id) { steps = startSteps(x); renderSong(); } }
        x.fixes = (x.fixes || []).concat('site-1'); done++;
        if (done % 5 === 0) save();
        await new Promise(r => setTimeout(r, 400));
      }
      if (done) { save(); if (!cur) renderHome(); }
      // once: Hebrew Tab4U songs had their chords one word off (the chord row is right-aligned) - load them again
      const KNOWN = { 'אישה שלי': 'https://www.tab4u.com/tabs/songs/66167_%D7%90%D7%9C%D7%95%D7%9F_%D7%A2%D7%93%D7%A8_%D7%95%D7%9C%D7%94%D7%A7%D7%94_-_%D7%90%D7%99%D7%A9%D7%94_%D7%A9%D7%9C%D7%99.html', 'את מצילה אותי':'https://www.tab4u.com/tabs/songs/67627_%D7%90%D7%91%D7%99%D7%94%D7%95_%D7%A4%D7%A0%D7%97%D7%A1%D7%95%D7%91_-_%D7%90%D7%AA_%D7%9E%D7%A6%D7%99%D7%9C%D7%94_%D7%90%D7%95%D7%AA%D7%99.html' };
      db.songs.forEach(x => { if (!x.url && KNOWN[x.title] && x.site === 'Tab4U') x.url = KNOWN[x.title]; });
      const heb = x => !!x.song && x.song.blocks.some(b => b.some(e => e.lyric && /[֐-׿]/.test(e.lyric)));
      const list2 = db.songs.filter(x => canReload(x) && /\/\/www\.tab4u\.com\//.test(x.url) && !(x.fixes || []).includes('rtl-2'));
      let done2 = 0;
      for (const x of list2) {
        if (document.visibilityState !== 'visible') break;
        if (heb(x)) {
          let song = null, ok = true;
          try { song = await songFromSite(x); } catch (e) { ok = false; }
          if (!ok) break; // no internet: try next time
          // only the chords move; the tone he picked stays as it is
          if (song && lyricCount(song) >= lyricCount(x.song) * 0.6) { x.prev = x.song; x.song = song; x.t = Date.now(); if (cur && cur.id === x.id) { steps = startSteps(x); renderSong(); } }
          await new Promise(r => setTimeout(r, 400));
        }
        x.fixes = (x.fixes || []).concat('rtl-2'); done2++;
        if (done2 % 5 === 0) save();
      }
      if (done2) { save(); if (!cur) renderHome(); }
    } finally { fixing = false; }
  }

  /* login screen */
  function showLogin() {
    if ($('#login')) return;
    const el = document.createElement('div'); el.id = 'login'; el.className = 'login';
    el.innerHTML = `<div class="lg-card">
      <div class="mark"><svg viewBox="0 0 32 32" fill="none" stroke="#2a160a" stroke-width="2.4" stroke-linecap="round"><path d="M9 4v24M14 4v24M19 4v24M24 4v24" stroke-opacity=".45" stroke-width="1.6"/><rect x="5" y="11.5" width="22" height="7" rx="3.5" fill="#2a160a" stroke="none"/><circle cx="23" cy="15" r="1.6" fill="#ffcf7a" stroke="none"/></svg></div>
      <h2 id="lgT">כניסה ל־Capo</h2>
      <p class="lg-sub" id="lgS">השירים שלך נשמרים גם בענן, ומופיעים בכל מכשיר שתיכנס ממנו.</p>
      <form id="lgF" autocomplete="on">
        <label class="field"><input id="lgN" name="username" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="שם משתמש" required></label>
        <label class="field"><input id="lgP" name="password" type="password" autocomplete="current-password" placeholder="סיסמה" required></label>
        <p class="lg-err" id="lgE"></p>
        <button class="btn pri" id="lgB" type="submit">כניסה</button>
      </form></div>`;
    document.body.appendChild(el);
    let mode = 'login';
    api('GET', '/status').then(s => {
      if (s.canRegister) {
        mode = 'register';
        $('#lgT').textContent = 'יצירת משתמש';
        $('#lgS').textContent = 'בוחרים שם משתמש וסיסמה (לפחות 8 תווים). השירים שכבר בטלפון יעלו לבד.';
        $('#lgB').textContent = 'יצירת משתמש';
        $('#lgP').autocomplete = 'new-password';
      }
    }).catch(() => { });
    $('#lgF').onsubmit = async e => {
      e.preventDefault();
      const name = $('#lgN').value.trim(), password = $('#lgP').value, E1 = $('#lgE'), B = $('#lgB');
      E1.textContent = '';
      if (mode === 'register' && password.length < 8) { E1.textContent = 'הסיסמה צריכה להיות לפחות 8 תווים'; return; }
      B.disabled = true; B.style.opacity = '.6';
      try {
        const r = await api('POST', mode === 'register' ? '/register' : '/login', { name, password });
        setAuth({ token: r.token, name: r.name });
        el.classList.add('out'); setTimeout(() => el.remove(), 450);
        toast(mode === 'register' ? 'המשתמש נוצר. השירים עולים לענן' : 'נכנסת. השירים מסתנכרנים', 3000);
        sync(true);
      } catch (x) {
        const m = { wrong: 'שם המשתמש או הסיסמה לא נכונים', too_many: 'יותר מדי ניסיונות. נסה שוב בעוד רבע שעה', bad_name: 'שם משתמש: 3 עד 30 אותיות או מספרים, בלי רווחים', bad_password: 'הסיסמה צריכה להיות 8 עד 128 תווים', closed: 'כבר יש משתמש. היכנס איתו' };
        E1.textContent = m[x.message] || 'אין חיבור לשרת. בדוק אינטרנט ונסה שוב';
        if (x.message === 'closed') location.reload();
      } finally { B.disabled = false; B.style.opacity = ''; }
    };
  }
  function getPending() { try { const p = JSON.parse(localStorage.getItem(PKEY)); return p && Date.now() - p.t < 3 * 3600e3 ? p : null; } catch (e) { return null; } }
  function setPending(p) { if (p) localStorage.setItem(PKEY, JSON.stringify(Object.assign({ t: Date.now() }, p))); else localStorage.removeItem(PKEY); }

  /* ---------- background ---------- */
  (function bg() {
    const g = $('#strings'); let h = '';
    const xs = [70, 118, 166, 214, 262, 310];
    xs.forEach((x, i) => {
      const w = 0.8 + i * 0.35, a = 2.2 + i * 0.6, d = (3.4 + i * 0.7).toFixed(1);
      const p0 = `M${x} -120 Q${x} 400 ${x} 920`, p1 = `M${x} -120 Q${x + a} 400 ${x} 920`, p2 = `M${x} -120 Q${x - a} 400 ${x} 920`;
      h += `<path d="${p0}" stroke-width="${w}"><animate attributeName="d" values="${p0};${p1};${p0};${p2};${p0}" dur="${d}s" repeatCount="indefinite"/></path>`;
    });
    g.innerHTML = h;
    const dust = $('#dust');
    for (let i = 0; i < 16; i++) {
      const s = document.createElement('i'); s.className = 'dust';
      s.style.left = Math.random() * 100 + '%'; s.style.top = (55 + Math.random() * 50) + '%';
      s.style.animationDuration = (9 + Math.random() * 12) + 's'; s.style.animationDelay = (-Math.random() * 18) + 's';
      const z = 1 + Math.random() * 2; s.style.width = s.style.height = z + 'px';
      dust.appendChild(s);
    }
  })();

  /* ---------- toast ---------- */
  let tt;
  function toast(msg, ms) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), ms || 2600); }

  /* ---------- home ---------- */
  function renderHome() {
    // newest first: songs from the WhatsApp list by the order they were sent there, songs added in the app above them by when they were added
    const SEED = window.CAPO_SEED || [];
    const siteOf = x => {
      if (x.site) return x.site;
      if (x.url) { const u = x.url.toLowerCase(); if (u.includes('tab4u')) return 'Tab4U'; if (u.includes('nagnu')) return 'נגנו'; if (u.includes('negina')) return 'נגינה'; if (u.includes('ultimate-guitar')) return 'Ultimate Guitar'; }
      return '';
    };
    const rank = x => {
      const i = x.url ? SEED.findIndex(z => z.url === x.url) : -1;
      if (i >= 0) return i;
      const t = parseInt(String(x.id || '').slice(0, 8), 36);
      return 1e3 + (isFinite(t) ? t : 0);
    };
    const saved = db.songs.filter(s => s.song);
    $('#count').textContent = db.songs.length + ' שירים · ' + saved.length + ' עם אקורדים שמורים';
    let h = '', n = 0;
    const row = s => {
      const d = Math.min(n++, 14) * 35;
      return `<button class="row${s.song ? ' has' : ''}" data-id="${s.id}" style="animation-delay:${d}ms">
        <span class="ic">${s.song ? IC.note : IC.link}</span>
        <span class="rt"><b>${esc(s.title || 'שיר בלי שם')}</b><span>${esc(s.artist || '')}</span></span>
        <span class="tag">${s.song ? 'שמור' : esc(siteOf(s))}</span></button>`;
    };
    let list = db.songs.slice().sort((a, b) => rank(b) - rank(a));
    const fq = norm(findQ);
    if (fq) list = list.filter(s => norm((s.title || '') + ' ' + (s.artist || '')).includes(fq))
      .map((s, i) => [s, closeness(s, fq), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
    if (list.length) h = `<div class="list">${list.map(row).join('')}</div>`;
    else if (fq && db.songs.length) h = `<div class="nores">לא מצאתי שיר כזה בשירים שלך</div>`;
    if (!db.songs.length) h = `<div class="empty"><h3>עוד אין שירים</h3><p>לחץ על הפלוס למטה כדי להוסיף את השיר הראשון.</p></div>`;
    $('#lists').innerHTML = h;
  }
  $('#lists').addEventListener('click', e => { const b = e.target.closest('.row'); if (b) openSong(b.dataset.id); });

  /* ---------- search my songs ---------- */
  let findQ = '';
  // how close a song is to what was typed: smaller = closer (exact name, name starts with it, a word starts with it...)
  function closeness(s, q) {
    const t = norm(s.title || ''), a = norm(s.artist || ''), ws = q.split(' ').filter(Boolean);
    const word = (txt, w) => (' ' + txt).includes(' ' + w);
    if (t === q) return 0;
    if (t.startsWith(q)) return 1;
    if (word(t, q)) return 2;
    if (t.includes(q)) return 3;
    if (ws.every(w => word(t, w))) return 4;
    if (a === q || a.startsWith(q)) return 5;
    if (ws.every(w => word(t + ' ' + a, w))) return 6;
    return 7;
  }
  function norm(t) { return String(t).toLowerCase().replace(/[\u0591-\u05C7'"׳״\-.,]/g, '').replace(/\s+/g, ' ').trim(); }
  function closeFind() { findQ = ''; $('#findQ').value = ''; $('#findQ').blur(); $('#find').classList.remove('on'); $('#findBtn').classList.remove('on'); renderHome(); }
  $('#findBtn').onclick = () => {
    if ($('#find').classList.contains('on')) { closeFind(); return; }
    $('#find').classList.add('on'); $('#findBtn').classList.add('on'); $('#findQ').focus();
  };
  $('#findQ').addEventListener('input', () => { findQ = $('#findQ').value; renderHome(); });
  $('#findQ').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#findQ').blur(); } });
  $('#findX').onclick = closeFind;

  /* ---------- navigation ---------- */
  let cur = null, steps = 0;
  function openSong(id) {
    cur = db.songs.find(s => s.id === id); if (!cur) return;
    steps = startSteps(cur); stopScroll();
    renderSong();
    $('#home').classList.add('off-fwd'); $('#song').classList.remove('off-fwd', 'off-back');
    $('#song').setAttribute('aria-hidden', 'false'); $('#song').scrollTop = 0;
    $('#fab').classList.add('hide');
    history.pushState({ song: id }, '');
    if (cur.song) wake(true);
  }
  function goHome(fromPop) {
    stopScroll(); wake(false);
    $('#song').classList.add('off-fwd'); $('#home').classList.remove('off-fwd');
    $('#song').setAttribute('aria-hidden', 'true');
    $('#dock').classList.add('hide'); $('#fab').classList.remove('hide');
    cur = null; renderHome();
    if (!fromPop && history.state && history.state.song) history.back();
  }
  $('#back').onclick = () => goHome();
  window.addEventListener('popstate', () => { if (cur) goHome(true); });

  $('#song').addEventListener('scroll', () => { $('#mini').style.opacity = $('#song').scrollTop > 90 ? 1 : 0; });

  /* ---------- song view ---------- */
  function renderSong() {
    $('#sTitle').textContent = cur.title || 'שיר בלי שם';
    $('#sArtist').textContent = cur.artist || '';
    $('#mini b').textContent = cur.title || ''; $('#mini span').textContent = cur.artist || '';
    if (!cur.song) {
      const site = SITES.find(s => s.id === cur.site);
      $('#sBody').innerHTML = `<div class="empty">
        <h3>האקורדים עוד לא כאן</h3>
        <p>פתח את השיר באתר, סמן והעתק את כל השיר, וחזור להדביק אותו בתיבה למטה. אני אנקה ואסדר אותו.</p>
        ${cur.url ? `<button class="btn sec2" id="openSrc">${IC.ext} פתח ב${site ? '־' + esc(site.name) : 'אתר'}</button>` : ''}
        <div id="manual" style="margin-top:14px;text-align:right"></div>
      </div>`;
      showManual({ songId: cur.id }, true);
      const o = $('#openSrc'); if (o) o.onclick = () => { setPending({ songId: cur.id, query: cur.title }); window.open(cur.url, '_blank', 'noopener'); };
      $('#dock').classList.add('hide');
      return;
    }
    $('#dock').classList.remove('hide');
    const tone = toneOf();
    $('#tVal').textContent = tone > 0 ? '+' + tone : tone;
    const flat = E.usesFlats(cur.song);
    const tc = c => esc(E.transposeChord(c, steps, flat));
    let anyFill = false;
    const line = e => {
      if (e.row || e.lyric === null) return `<div class="crow">${e.chords.map(c => `<span class="c">${tc(c.c)}</span>`).join('')}</div>`;
      const dir = /^[^\p{L}]*[\u0590-\u05FF\u0600-\u06FF]/u.test(e.lyric) ? 'rtl' : 'ltr';
      if (!e.chords.length) return `<div class="ln" dir="${dir}">${esc(e.lyric)}</div>`;
      const ch = e.chords.slice().sort((a, b) => a.col - b.col);
      let text = e.lyric; const maxCol = ch[ch.length - 1].col;
      if (maxCol >= text.length) text = text + ' '.repeat(maxCol - text.length + 1);
      let out = esc(text.slice(0, Math.max(0, ch[0].col)));
      ch.forEach((c, i) => {
        if (c.f) anyFill = true;
        const start = Math.max(c.col, i ? ch[i - 1].col : 0);
        const end = i + 1 < ch.length ? Math.max(ch[i + 1].col, start) : text.length;
        const seg = text.slice(start, end);
        let cut = seg.indexOf(' '); if (cut === -1) cut = seg.length; if (cut === 0) cut = 1;
        const anchor = seg.slice(0, cut) || ' ';
        out += `<span class="a"><span class="c${c.f ? ' f' : ''}" dir="ltr">${tc(c.c)}</span><span>${esc(anchor)}</span></span>${esc(seg.slice(cut))}`;
      });
      return `<div class="ln hc" dir="${dir}">${out}</div>`;
    };
    // two lyrics sung together side by side (e.g. Portuguese | English): two columns, like on the site
    const blockHtml = b => {
      let out = '', i = 0;
      while (i < b.length) {
        if (!E.isDuo(b[i])) { out += line(b[i]); i++; continue; }
        let rows = '';
        const first = E.splitDuo(b[i]), dir = /^[^\p{L}]*[\u0590-\u05FF\u0600-\u06FF]/u.test(first[0].lyric) ? 'rtl' : 'ltr';
        while (i < b.length && (E.isDuo(b[i]) || (b[i].lyric && !b[i].row && E.isDuo(b[i - 1])))) {
          const p = E.isDuo(b[i]) ? E.splitDuo(b[i]) : [b[i], null];
          rows += `<div class="dc">${line(p[0])}</div><div class="dc">${p[1] ? line(p[1]) : ''}</div>`; i++;
        }
        out += `<div class="duo" dir="${dir}">${rows}</div>`;
      }
      return out;
    };
    const html = cur.song.blocks.map(b => '<div class="blk">' + blockHtml(b) + '</div>').join('');
    const cn = capoNow(), easyOn = steps === easySteps(cur.song);
    const capoTxt = cn ? `<b>קאפו</b> שריג ${cn}` : tone > 0 ? `<b>בלי קאפו</b> גבוה מהמקור` : `<b>בלי קאפו</b>`;
    const capoHtml = `<div class="capobar"><div class="capo">${capoTxt}</div><button class="easy${easyOn ? ' on' : ''}" id="easyBtn">${easyOn ? 'גרסה קלה' : 'רגיל'}</button></div>`;
    $('#sBody').innerHTML = capoHtml + (anyFill ? '<div class="legend"><i></i>אקורדים בצבע הזה הושלמו אוטומטית</div>' : '') + `<div class="chordsheet" style="--fs:${db.font}px">${html}</div>`;
  }

  /* transpose + capo: tone = distance of the shown chords from the real key; capo = what keeps the real sound */
  const capo0 = () => (cur && cur.song && cur.song.capo) || 0;
  const toneOf = () => steps - capo0();
  const capoNow = () => { const t = toneOf(); return t < 0 ? -t : 0; };
  function chordCost(c, d) {
    const m = c.replace(/[()*]/g, '').match(/^([A-G](?:#|b|♯|♭)?)(.*?)(?:\/.*)?$/); if (!m) return null;
    const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
    const i0 = NAMES.indexOf(E.transposeChord(m[1], 0).replace('♯', '#').replace('♭', 'b')), base = i0 < 0 ? ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'].indexOf(m[1].replace('♭', 'b')) : i0;
    if (base < 0) return null;
    const r = NAMES[(base + d + 120) % 12], q = m[2];
    const minor = /^m(?!aj)/.test(q), ext = q.replace(/^m(?!aj)/, '');
    const MAJ = { C: 0, D: 0, E: 0, G: 0, A: 0, F: 2, B: 2.5, 'A#': 2.5 }, MIN = { A: 0, E: 0, D: 0, B: 1.5, 'F#': 2, C: 2.5, G: 2.5 };
    let cost = minor ? (r in MIN ? MIN[r] : 3) : (r in MAJ ? MAJ[r] : 3);
    if (ext) cost += /^(7|maj7|sus2|sus4|sus|2|4|add9|6|9)$/.test(ext) ? 0.2 : 0.6;
    return cost;
  }
  function easySteps(song) {
    const c0 = song.capo || 0; let best = c0, bestScore = Infinity;
    for (let t = 0; t >= -7; t--) {
      const d = t + c0; let sum = 0, n = 0;
      song.blocks.forEach(b => b.forEach(e => e.chords.forEach(ch => { const k = chordCost(ch.c, d); if (k != null) { sum += k; n++; } })));
      if (!n) return c0;
      const score = sum / n + 0.08 * (-t);
      if (score < bestScore - 0.001) { bestScore = score; best = d; }
    }
    return best;
  }
  function startSteps(s) { return !s.song ? 0 : s.mode === 'manual' ? (s.steps || 0) : easySteps(s.song); }
  function setSteps(n) { let t = n - capo0(); while (t > 4) t -= 12; while (t < -7) t += 12; steps = t + capo0(); cur.steps = steps; if (steps === easySteps(cur.song)) delete cur.mode; else cur.mode = 'manual'; save(); renderSong(); }
  $('#sBody').addEventListener('click', e => {
    if (!e.target.closest('#easyBtn')) return;
    if (steps !== easySteps(cur.song)) { delete cur.mode; steps = easySteps(cur.song); }
    else { cur.mode = 'manual'; steps = capo0(); }
    cur.steps = steps; save(); renderSong();
  });
  /* tone picker wheel */
  function toneChords(d) {
    const flat = E.usesFlats(cur.song), seen = [];
    cur.song.blocks.forEach(b => b.forEach(e => e.chords.forEach(ch => { const c = E.transposeChord(ch.c, d, flat); if (!seen.includes(c)) seen.push(c); })));
    return seen;
  }
  function openTone() {
    if (!cur || !cur.song) return;
    const c0 = capo0(), easy = easySteps(cur.song), rows = [];
    for (let t = 4; t >= -7; t--) {
      const d = t + c0, lab = t === 0 ? 'מקור' : t > 0 ? '+' + t : String(t);
      const sub = t < 0 ? 'קאפו שריג ' + (-t) : t > 0 ? 'בלי קאפו, גבוה מהמקור' : 'בלי קאפו';
      const ch = toneChords(d);
      rows.push(`<button class="wr${d === steps ? ' cur' : ''}" data-d="${d}"><span class="wl" dir="ltr">${lab}</span><span class="wm"><span class="ws">${sub}${d === easy ? '<em>קלה</em>' : ''}</span><span class="wc" dir="ltr">${ch.slice(0, 8).map(esc).join('  ')}${ch.length > 8 ? '  …' : ''}</span></span></button>`);
    }
    openSheet(`<h2>בחר טון</h2><div class="wheel"><div class="wband"></div><div class="wlist" id="wlist"><div class="wpad"></div>${rows.join('')}<div class="wpad"></div></div></div><button class="btn pri" id="wOk">בחר</button>`, () => {
      const L = $('#wlist'), all = [...L.querySelectorAll('.wr')];
      const center = () => { const m = L.scrollTop + L.clientHeight / 2; let best = all[0], bd = 1e9; all.forEach(r => { const k = Math.abs(r.offsetTop + r.offsetHeight / 2 - m); if (k < bd) { bd = k; best = r; } }); return best; };
      const mark = () => { const c = center(); all.forEach(r => r.classList.toggle('mid', r === c)); };
      const to = (r, sm) => L.scrollTo({ top: r.offsetTop + r.offsetHeight / 2 - L.clientHeight / 2, behavior: sm ? 'smooth' : 'auto' });
      requestAnimationFrame(() => { to(L.querySelector('.wr.cur') || all[0], false); mark(); });
      L.addEventListener('scroll', mark, { passive: true });
      all.forEach(r => r.onclick = () => { if (r.classList.contains('mid')) { closeSheet(); setSteps(+r.dataset.d); } else to(r, true); });
      $('#wOk').onclick = () => { const c = center(); closeSheet(); setSteps(+c.dataset.d); };
    });
  }
  $('#tBtn').onclick = openTone;

  /* font */
  const FONTS = [16, 19, 23, 28];
  $('#fontBtn').onclick = () => { const i = FONTS.indexOf(db.font); db.font = FONTS[(i + 1) % FONTS.length]; save(); const cs = $('.chordsheet'); if (cs) cs.style.setProperty('--fs', db.font + 'px'); };

  /* auto scroll */
  let raf = 0, acc = 0, last = 0;
  function tick(t) {
    const el = $('#song');
    if (last) { acc += (t - last) / 1000 * (db.speed * 3); const px = Math.floor(acc); if (px) { el.scrollTop += px; acc -= px; } }
    last = t;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 2) { stopScroll(); return; }
    raf = requestAnimationFrame(tick);
  }
  function startScroll() { last = 0; acc = 0; raf = requestAnimationFrame(tick); $('#playBtn').classList.add('on'); $('#playIc').innerHTML = IC.pause; $('#spd').classList.add('open'); }
  function stopScroll() { cancelAnimationFrame(raf); raf = 0; $('#playBtn').classList.remove('on'); $('#playIc').innerHTML = IC.play; $('#spd').classList.remove('open'); }
  $('#playBtn').onclick = () => raf ? stopScroll() : startScroll();
  $('#sVal').textContent = 3;
  function setSpeed(v) { db.speed = Math.max(1, Math.min(9, v)); $('#sVal').textContent = db.speed; save(); }
  $('#sUp').onclick = () => setSpeed(db.speed + 1);
  $('#sDown').onclick = () => setSpeed(db.speed - 1);

  /* keep screen on while playing */
  let lock = null;
  async function wake(on) {
    try {
      if (on && 'wakeLock' in navigator && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); }
      if (!on && lock) { await lock.release(); lock = null; }
    } catch (e) { }
  }

  /* share / copy */
  function songText(withTitle) {
    const body = E.toText(cur.song, steps, true);
    const capo = capoNow() ? 'קאפו: שריג ' + capoNow() + '\n\n' : '';
    return withTitle ? [cur.title, cur.artist].filter(Boolean).join(' – ') + '\n' + (capo ? capo : '\n') + body : capo + body;
  }
  async function copyText(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {
      const ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = 0; document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch (e2) { } ta.remove(); return ok;
    }
  }
  $('#shareBtn').onclick = async () => {
    const t = songText(true);
    if (navigator.share) { try { await navigator.share({ title: cur.title, text: t }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    if (await copyText(t)) toast('השיר הועתק. אפשר להדביק בפתקים');
  };

  /* ---------- bottom sheet ---------- */
  function openSheet(html, onOpen) {
    $('#sheetBody').innerHTML = html;
    $('#scrim').classList.add('on'); $('#sheet').classList.add('on');
    if (onOpen) onOpen();
  }
  function closeSheet() {
    // leaving the new-song sheet: the search line starts empty next time
    if ($('#q') && $('#sheet').classList.contains('on')) {
      try { localStorage.removeItem('capo_addq'); } catch (e) { }
      const p = getPending(); if (p && !p.songId) setPending(null);
    }
    $('#scrim').classList.remove('on'); $('#sheet').classList.remove('on');
  }
  $('#scrim').onclick = closeSheet;
  // swipe down to close
  (function () {
    let y0 = null; const sh = $('#sheet');
    sh.addEventListener('touchstart', e => { if (sh.scrollTop <= 0 && !e.target.closest('.wheel')) y0 = e.touches[0].clientY; }, { passive: true });
    sh.addEventListener('touchmove', e => { if (y0 === null) return; const dy = e.touches[0].clientY - y0; if (dy > 0) { sh.style.transition = 'none'; sh.style.transform = `translateY(${dy}px)`; } }, { passive: true });
    sh.addEventListener('touchend', e => { if (y0 === null) return; const dy = e.changedTouches[0].clientY - y0; sh.style.transition = ''; sh.style.transform = ''; y0 = null; if (dy > 110) closeSheet(); });
    // the touch was cut off (leaving the app, control center, a call): put the sheet back in place
    const reset = () => { y0 = null; sh.style.transition = ''; sh.style.transform = ''; };
    sh.addEventListener('touchcancel', reset);
    const fixView = () => {
      reset();
      // the keyboard was open when leaving: iPhone can leave the page shifted up and taps land in the wrong place
      if (window.scrollY || document.documentElement.scrollTop) window.scrollTo(0, 0);
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { reset(); const a = document.activeElement; if (a && a.blur && /INPUT|TEXTAREA/.test(a.tagName)) a.blur(); }
      else { fixView(); setTimeout(fixView, 350); }
    });
    window.addEventListener('pageshow', fixView);
    window.addEventListener('focus', () => setTimeout(fixView, 50));
  })();

  /* one search on every chord site */
  const DOMAINS = { 'Tab4U': 'tab4u.com', 'נגנו': 'nagnu.co.il', 'נגינה': 'negina.co.il', 'Ultimate Guitar': 'ultimate-guitar.com', 'GuitarTuna': 'guitartuna.com' };
  function searchAll(q) { return 'https://www.google.com/search?q=' + enc(q + ' אקורדים (' + Object.values(DOMAINS).map(d => 'site:' + d).join(' OR ') + ')'); }
  function siteSearch(s) { const d = DOMAINS[s.site]; const q = (s.title || '') + ' ' + (s.artist || ''); return d ? 'https://www.google.com/search?q=' + enc('site:' + d + ' ' + q) : searchAll(q.trim()); }

  /* a song that's already saved: same name, and the same singer if both are known */
  function findDup(title, artist, notId) {
    const t = E.lettersOnly(title), a = E.lettersOnly(artist);
    if (!t || title === 'שיר חדש') return null;
    const same = x => x.id !== notId && E.lettersOnly(x.title) === t && (!a || !x.artist || E.lettersOnly(x.artist) === a);
    return db.songs.find(x => x.song && same(x)) || db.songs.find(same) || null;
  }
  /* the same song saved twice: keep one (the one with chords, newest), the others are removed here and on the server */
  function dedupe() {
    const groups = {};
    db.songs.forEach(x => { const k = E.lettersOnly(x.title); if (k && x.title !== 'שיר חדש') (groups[k] = groups[k] || []).push(x); });
    const drop = new Set();
    Object.values(groups).forEach(g => {
      if (g.length < 2) return;
      // different singers with the same song name are different songs
      const byA = {};
      g.forEach(x => { const a = E.lettersOnly(x.artist); (byA[a] = byA[a] || []).push(x); });
      const named = Object.keys(byA).filter(a => a);
      if (named.length === 1 && byA['']) { byA[named[0]] = byA[named[0]].concat(byA['']); delete byA['']; }
      Object.values(byA).forEach(list => {
        if (list.length < 2) return;
        list.sort((a, b) => (b.song ? 1 : 0) - (a.song ? 1 : 0) || (b.t || 0) - (a.t || 0));
        const keep = list[0];
        list.slice(1).forEach(x => {
          if (!keep.artist && x.artist) keep.artist = x.artist;
          if (!keep.url && x.url) { keep.url = x.url; if (x.site) keep.site = x.site; }
          drop.add(x);
        });
      });
    });
    if (!drop.size) return false;
    db.songs = db.songs.filter(x => !drop.has(x));
    if (cur && drop.has(cur)) { const k = db.songs.find(x => E.lettersOnly(x.title) === E.lettersOnly(cur.title)); if (k) cur = k; }
    save();
    return true;
  }
  /* look up the singer of a song by its name */
  function fillArtist(s) {
    if (!s || s.artist || !s.title || s.title === 'שיר חדש') return Promise.resolve();
    const k = E.lettersOnly(s.title);
    const local = (window.CAPO_SEED || []).concat(db.songs).find(x => x !== s && x.artist && E.lettersOnly(x.title) === k);
    const set = name => {
      s.artist = String(name).trim(); save();
      if (cur && cur.id === s.id) { $('#sArtist').textContent = cur.artist; $('#mini span').textContent = cur.artist; renderSong(); }
      renderHome();
    };
    if (local) { set(local.artist); return Promise.resolve(); }
    return fetch(API + '/suggest?q=' + encodeURIComponent(s.title), { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(d => {
      if (!d || s.artist) return;
      const rs = (d.results || []).filter(r => r.artist); const hit = rs.find(r => E.lettersOnly(r.title) === k) || (k.length >= 4 && rs.find(r => { const t = E.lettersOnly(r.title); return t.startsWith(k) || k.startsWith(t) && t.length >= 4; }));
      if (hit) set(hit.artist);
    }).catch(() => { }).then(() => {
      if (s.artist) return;
      // not on the chord sites (often songs in English): look it up in the iTunes song list
      const clean = t => E.lettersOnly(String(t || '').replace(/\s*[(\[].*?[)\]]/g, '').replace(/\s+-\s+.*$/, ''));
      return fetch('https://itunes.apple.com/search?country=IL&media=music&entity=song&limit=15&term=' + encodeURIComponent(s.title), { cache: 'no-store' })
        .then(r => r.ok ? r.json() : null).then(d => {
          if (!d || s.artist) return;
          const hit = (d.results || []).find(r => r.artistName && clean(r.trackName) === k);
          if (!hit) return;
          // the real way the name is written ("My Body Isn't Ready")
          const real = String(hit.trackName).replace(/\s*[(\[].*?[)\]]/g, '').trim();
          if (real && E.lettersOnly(real) === k) s.title = real;
          set(hit.artistName);
        }).catch(() => { });
    });
  }

  /* songs saved before the singer was filled automatically: look it up once for each */
  async function backfillArtists() {
    const list = db.songs.filter(x => !x.artist && x.title && x.title !== 'שיר חדש' && !(x.fixes || []).includes('artist-2'));
    for (const x of list) {
      try { await fillArtist(x); } catch (e) { }
      x.fixes = (x.fixes || []).concat('artist-2');
      await new Promise(r => setTimeout(r, 400));
    }
    if (list.length) { save(); renderHome(); }
  }

  /* add song */
  function openAdd() {
    const p = getPending();
    let draft = null; try { draft = localStorage.getItem('capo_addq'); } catch (e) { }
    const q = (p && !p.songId ? p.query : '') || draft || '';
    openSheet(`
      <h2>שיר חדש</h2>
      ${p && !p.songId ? `<div class="pending">${IC.paste}<span>חזרת מהאתר? אם העתקת את השיר, הדבק אותו בתיבה למטה.</span></div>` : ''}
      <div class="qwrap">
        <label class="field">${IC.search}<input id="q" type="search" enterkeyhint="search" placeholder="איזה שיר? שם השיר או הזמר" value="${esc(q)}" autocomplete="off" autocorrect="off" spellcheck="false"><button type="button" class="qgo" id="searchAll" aria-label="חפש אקורדים">${IC.search}</button></label>
        <div class="sugg" id="sugg" role="listbox"></div>
      </div>
      <div class="or">ואז</div>
      <div id="manual"></div>
      <p class="hint">באתר: סמן את כל השיר והעתק. לא משנה אם נכנס גם טקסט מיותר, אני אנקה אותו.</p>
    `, () => {
      const inp = $('#q');
      // remember what was typed while leaving the app to a chords site; closing the sheet clears it
      const keepQ = () => { try { localStorage.setItem('capo_addq', inp.value); } catch (e) { } const pp = getPending(); if (pp && !pp.songId && inp.value.trim()) setPending(Object.assign({}, pp, { query: inp.value.trim() })); };
      inp.addEventListener('input', keepQ);
      const sb = $('#searchAll');
      const box = $('#sugg');
      // the search button shows only after a song was picked from the suggestions
      const showGo = on => sb.classList.toggle('on', !!on);
      showGo(!!q);
      if (!q) setTimeout(() => inp.focus(), 380);
      sb.onclick = e => {
        e.preventDefault();
        const v = inp.value.trim(); if (!v) return;
        setPending({ query: v, site: '' });
        window.open(searchAll(v), '_blank', 'noopener');
      };
      const closeSugg = () => { box.innerHTML = ''; box.classList.remove('on'); };
      const pick = it => {
        const dup = findDup(it.title, it.artist);
        if (dup) { closeSugg(); inp.value = ''; keepQ(); closeSheet(); openSong(dup.id); toast('השיר הזה כבר נמצא אצלך', 3000); return; }
        inp.value = it.artist ? it.title + ' - ' + it.artist : it.title;
        keepQ(); closeSugg(); inp.blur(); showGo(true);
      };
      const render = list => {
        if (!list.length) { closeSugg(); return; }
        box.innerHTML = list.map((it, i) => `<button type="button" class="sg${it.mine ? ' mine' : ''}" data-i="${i}"><b>${esc(it.title)}</b>${it.artist || it.mine ? `<span>${esc(it.artist || '')}${it.mine ? `<em>שמור אצלך</em>` : ''}</span>` : ''}</button>`).join('');
        box.classList.add('on');
        box.querySelectorAll('.sg').forEach(b => { b.onpointerdown = ev => ev.preventDefault(); b.onclick = () => pick(list[+b.dataset.i]); });
      };
      // songs already saved in the app that match what was typed – shown first, right away
      const mineFor = v => {
        const ws = norm(v).split(' ').filter(Boolean);
        const nq = ws.join(' ');
        return db.songs.filter(x => x.title && x.title !== 'שיר חדש' && ws.every(w => norm(x.title + ' ' + (x.artist || '')).includes(w)))
          .map((x, i) => [x, closeness(x, nq), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0])
          .slice(0, 5).map(x => ({ title: x.title, artist: x.artist || '', mine: true }));
      };
      let timer = 0, reqN = 0;
      inp.addEventListener('input', () => {
        showGo(!!inp.value.trim());
        const v = inp.value.trim();
        clearTimeout(timer);
        if (v.length < 2) { closeSugg(); return; }
        const n = ++reqN;
        const mine = mineFor(v);
        render(mine);
        timer = setTimeout(() => {
          fetch(API + '/suggest?q=' + encodeURIComponent(v), { cache: 'no-store' })
            .then(r => { if (!r.ok) throw 0; return r.json(); }).then(d => {
              if (n !== reqN) return;
              const seen = new Set(mine.map(x => E.lettersOnly(x.title)));
              const web = [];
              (d.results || []).forEach(r => {
                const title = String(r.title || '').trim();
                const artist = String(r.artist || '').trim();
                const id = E.lettersOnly(title) + '|' + E.lettersOnly(artist);
                if (!title || seen.has(id) || seen.has(E.lettersOnly(title))) return; seen.add(id); web.push({ title, artist });
              });
              render(mine.concat(web).slice(0, 12));
            }).catch(() => { });
        }, 250);
      });
      inp.addEventListener('blur', () => setTimeout(closeSugg, 150));
      inp.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const first = box.querySelector('.sg');
        if (first) first.click(); else inp.blur();
      });
      showManual({ query: inp.value.trim() }, true); // the paste box is always open
    });
  }
  $('#fab').onclick = openAdd;

  /* ---------- backup file: move songs between computer and phone ---------- */
  function exportFile() {
    const data = { app: 'capo', v: 1, date: new Date().toISOString(), songs: db.songs };
    const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
    const d = new Date(), name = 'capo-' + d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate() + '.json';
    const file = (typeof File === 'function') ? new File([blob], name, { type: 'application/json' }) : null;
    if (file && navigator.canShare && navigator.canShare({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      navigator.share({ files: [file], title: 'גיבוי Capo' }).catch(() => { });
      return;
    }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast('הקובץ נשמר בהורדות');
  }
  function sameSong(a, b) {
    if (a.url && b.url && a.url === b.url) return true;
    return !!a.title && a.title === b.title && (a.artist || '') === (b.artist || '');
  }
  function importSongs(list) {
    let added = 0, updated = 0;
    list.forEach(s => {
      if (!s || (!s.title && !s.song)) return;
      const mine = db.songs.find(x => sameSong(x, s));
      if (!mine) { db.songs.push(Object.assign({}, s, { id: uid() })); added++; return; }
      // keep what is on this phone; only fill songs that have no chords here, or that are newer in the file
      if (s.song && (!mine.song || (s.t || 0) > (mine.t || 0))) {
        mine.song = s.song; mine.t = s.t || Date.now();
        if (s.title) mine.title = s.title; if (s.artist) mine.artist = s.artist;
        if (s.steps != null) mine.steps = s.steps; if (s.mode) mine.mode = s.mode; else delete mine.mode; if (s.fixes) mine.fixes = s.fixes;
        updated++;
      }
    });
    save(); renderHome();
    return { added, updated };
  }
  $('#backupFile').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      let data; try { data = JSON.parse(r.result); } catch (x) { data = null; }
      const list = data && (Array.isArray(data) ? data : data.songs);
      if (!Array.isArray(list)) { toast('זה לא קובץ גיבוי של Capo'); return; }
      // a fixed file from Claude: replaces the song list on this phone (removed songs stay removed)
      if (data && data.replace === true) { db.songs = list.map(x => Object.assign({}, x, { id: x.id || uid() })); save(); renderHome(); closeSheet(); toast('השירים עודכנו מהקובץ המתוקן', 3200); return; }
      const res = importSongs(list);
      closeSheet();
      toast(res.added || res.updated ? 'נטענו ' + (res.added + res.updated) + ' שירים' : 'כל השירים כבר היו כאן', 3200);
    };
    r.readAsText(f);
  });
  $('#backupBtn').onclick = () => {
    const n = db.songs.filter(s => s.song).length;
    openSheet(`<div class="sh-t" style="font-size:22px;font-weight:800;margin:4px 6px 6px">גיבוי שירים</div>
      <p style="color:var(--muted);margin:0 6px 18px;line-height:1.5">שומרים את השירים לקובץ, ופותחים את הקובץ במכשיר השני. שירים שכבר יש בו לא נמחקים.</p>
      <button class="btn pri" id="bkSave">שמור ${n} שירים לקובץ</button>
      <button class="btn sec2" id="bkLoad">טען שירים מקובץ</button>
      ${getAuth() ? `<button class="btn sec2" id="bkPw">שנה סיסמה (משתמש: ${esc(getAuth().name || '')})</button>` : ''}`, () => {
      $('#bkSave').onclick = () => { exportFile(); };
      if ($('#bkPw')) $('#bkPw').onclick = changePassword;
      $('#bkLoad').onclick = () => $('#backupFile').click();
    });
  };

  function changePassword() {
    openSheet(`<h2>סיסמה חדשה</h2>
      <p style="color:var(--muted);margin:-6px 6px 16px;line-height:1.5">לפחות 8 תווים. אחרי השינוי תיכנס עם הסיסמה החדשה בכל מכשיר אחר.</p>
      <label class="field"><input id="pw1" type="password" autocomplete="new-password" placeholder="סיסמה חדשה"></label>
      <label class="field" style="margin-top:10px"><input id="pw2" type="password" autocomplete="new-password" placeholder="שוב את הסיסמה החדשה"></label>
      <div id="pwE" style="color:#ff8a7a;margin:10px 6px 0;min-height:20px"></div>
      <button class="btn pri" id="pwS" style="margin-top:8px">שמור סיסמה</button>`, () => {
      $('#pwS').onclick = async () => {
        const a = $('#pw1').value, b = $('#pw2').value, E1 = $('#pwE');
        if (a.length < 8) { E1.textContent = 'הסיסמה קצרה מדי, צריך לפחות 8 תווים'; return; }
        if (a !== b) { E1.textContent = 'שתי הסיסמאות לא זהות'; return; }
        $('#pwS').disabled = true;
        try { await api('POST', '/password', { password: a }); closeSheet(); toast('הסיסמה שונתה', 3000); }
        catch (e) { E1.textContent = e.status === 429 ? 'יותר מדי ניסיונות, נסה שוב בעוד שעה' : 'לא הצלחתי לשנות. בדוק אינטרנט ונסה שוב'; $('#pwS').disabled = false; }
      };
    });
  }

  function showManual(ctx, inline) {
    const m = $('#manual');
    if (!m) { openSheet('<h2>הדבקה ידנית</h2><div id="manual"></div>'); }
    const box = $('#manual');
    box.innerHTML = `<textarea class="paste" id="pasteArea" placeholder="הדבק כאן את השיר"></textarea><button class="btn pri" id="doClean" style="margin-top:12px">סדר את השיר</button>`;
    let pastedHtml = '';
    $('#pasteArea').addEventListener('paste', e => { try { pastedHtml = (e.clipboardData && e.clipboardData.getData('text/html')) || ''; } catch (x) { pastedHtml = ''; } });
    const mb = $('#manualBtn'); if (mb) mb.style.display = 'none';
    if (!inline) setTimeout(() => $('#pasteArea').focus(), 300);
    $('#doClean').onclick = () => { const q = $('#q'); if (q && q.value.trim() && !ctx.songId && $('#sheet').classList.contains('on')) ctx.query = q.value.trim(); handleText($('#pasteArea').value, ctx, pastedHtml); };
  }

  async function doPaste(ctx) {
    showManual(ctx); return; // always the paste box: reading the clipboard by itself doesn't work well on the phone
    let text = '', html = '';
    try {
      const items = await navigator.clipboard.read();
      for (const it of items) {
        if (!html && it.types.includes('text/html')) html = await (await it.getType('text/html')).text();
        if (!text && it.types.includes('text/plain')) text = await (await it.getType('text/plain')).text();
      }
    } catch (e) { }
    if (!text && !html) { try { text = await navigator.clipboard.readText(); } catch (e) { text = ''; } }
    if (!text && html) text = ' ';
    if (!text || !text.trim()) {
      toast('לא הצלחתי לקרוא מההעתקה. הדבק כאן ידנית');
      showManual(ctx); return;
    }
    handleText(text, ctx, html);
  }

  function handleText(text, ctx, html) {
    let song = null;
    // GuitarTuna and similar sites: chords marked inside the lyric as "(A minor)"
    const st0 = E.fromMarkers(text) || (html ? E.fromHtml(html) : null);
    if (st0) { song = E.clean(st0.text, { capo: st0.capo, origChords: st0.origChords }); if (!song.blocks.length) song = null; else if (st0.meta) song.meta = st0.meta; }
    if (!song) {
      if (!text || !text.trim()) { toast('אין טקסט להדביק'); return; }
      // a copy from a Hebrew Tab4U page keeps the chord rows in screen order: put them back over the right words
      const t4 = /tab4u/i.test(text || '') || ((getPending() || {}).site === 'Tab4U');
      song = E.clean(E.dropNamed(t4 ? E.flipRtlText(text) : text));
      if (/\n\S+\n\S+\n\S+\n/.test(text) && !html) setTimeout(() => toast('ההעתקה הגיעה בלי מבנה השורות, אז ניחשתי איפה כל שורה נגמרת', 4200), 3400);
    }
    if (!song.blocks.length) { toast('לא מצאתי אקורדים בטקסט. נסה להעתיק שוב את כל השיר', 3600); return; }
    const low = (text || '').toLowerCase();
    const from = (st0 && st0.site) || (/tab4u/.test(low) ? 'Tab4U' : /nagnu|נגנו/.test(low) ? 'נגנו' : /negina/.test(low) ? 'נגינה' : /ultimate.?guitar/.test(low) ? 'Ultimate Guitar' : /guitartuna/.test(low) ? 'GuitarTuna' : '');
    let s = ctx.songId ? db.songs.find(x => x.id === ctx.songId) : null;
    // the real song name: from the copied page, else a known song that matches the search
    let meta = (song.meta && song.meta.title) ? song.meta : (E.detectMeta(text) || {});
    if (!meta.title && ctx.query) {
      const q = E.lettersOnly(ctx.query.split(/\s+[-–]\s+/)[0]);
      const known = q.length >= 3 && (window.CAPO_SEED || []).concat(db.songs).find(x => x.title && E.lettersOnly(x.title).startsWith(q) && x.title !== 'שיר חדש');
      if (known) meta = { title: known.title, artist: known.artist || '' };
    }
    if (meta.title && !meta.artist && ctx.query) { const qp = ctx.query.split(/\s+[-–]\s+/); if (qp[1] && E.lettersOnly(qp[0]) === E.lettersOnly(meta.title)) meta = { title: meta.title, artist: qp[1].trim() }; }
    if (meta.title && !meta.artist) { const k = E.lettersOnly(meta.title); const kn = (window.CAPO_SEED || []).find(x => E.lettersOnly(x.title) === k); if (kn) meta = { title: meta.title, artist: kn.artist }; }
    // an existing song keeps its name: only a song without a real name gets one, and only from the copied page itself
    const pageMeta = (song.meta && song.meta.title) || E.detectMeta(text);
    if (s && pageMeta && (s.title === 'שיר חדש' || !s.title) && !(s.url && (window.CAPO_SEED || []).some(z => z.url === s.url))) { s.title = meta.title; if (meta.artist) s.artist = meta.artist; }
    // a new song that's already on the list without chords: fill that one instead of making a second copy
    if (!s && meta.title) s = db.songs.find(x => !x.song && x.title === meta.title) || null;
    if (!s) {
      const q0 = ctx.query ? ctx.query.split(/\s+[-–]\s+/) : [];
      const dup = findDup(meta.title || q0[0] || '', meta.artist || q0[1] || '') || (meta.title && q0[0] ? findDup(q0[0], q0[1] || '') : null);
      if (dup) { setPending(null); try { localStorage.removeItem('capo_addq'); } catch (e) { } closeSheet(); openSong(dup.id); toast('השיר הזה כבר נמצא אצלך, לא הוספתי עוד עותק', 3400); return; }
      let title = meta.title || '', artist = meta.artist || '';
      if (!title && ctx.query) {
        const parts = ctx.query.split(/\s+[-–]\s+/);
        title = parts[0]; artist = parts[1] || '';
      }
      s = { id: uid(), title: title || 'שיר חדש', artist, site: (getPending() || {}).site || '', url: '', song: null, t: 0 };
      db.songs.push(s);
    }
    delete song.meta;
    if (from && !s.url) s.site = from;
    s.song = song; s.t = Date.now(); s.steps = 0; delete s.mode;
    save(); setPending(null); try { localStorage.removeItem('capo_addq'); } catch (e) { } closeSheet();
    const st = E.stats(song);
    if (cur && cur.id === s.id) { steps = startSteps(s); renderSong(); wake(true); } else { renderHome(); openSong(s.id); }
    toast(st.filled ? `השיר מסודר. השלמתי אקורדים ב־${st.filled} שורות` : 'השיר מסודר ושמור', 3200);
    if (s.title === 'שיר חדש') setTimeout(() => editSong(true), 900);
    else fillArtist(s);
  }

  /* menu */
  $('#more').onclick = () => {
    if (!cur) return;
    const site = SITES.find(s => s.id === cur.site);
    openSheet(`<div class="menu">
      ${cur.song ? `<button class="mi" data-a="copy">${IC.copy} העתק את השיר</button>` : ''}
      ${cur.song ? `<button class="mi" data-a="share">${IC.share} שתף לפתקים</button>` : ''}
      ${cur.song ? `<button class="mi" data-a="repaste">${IC.paste} הדבק גרסה חדשה</button>` : ''}
      ${canReload(cur) ? `<button class="mi" data-a="reload">${IC.reload} טען מחדש מהאתר</button>` : ''}
      <button class="mi" data-a="open">${IC.ext} ${cur.url || site ? 'פתח את השיר ב' + (site ? '־' + esc(site.name) : 'אתר') : 'חפש את השיר באתרי האקורדים'}</button>
      <button class="mi" data-a="edit">${IC.edit} ערוך</button>
      <button class="mi red" data-a="del">${IC.trash} מחק שיר</button>
    </div>`, () => {
      document.querySelectorAll('.mi').forEach(b => b.onclick = async () => {
        const a = b.dataset.a;
        if (a === 'copy') { closeSheet(); if (await copyText(songText(true))) toast('השיר הועתק'); }
        if (a === 'share') { closeSheet(); $('#shareBtn').click(); }
        if (a === 'reload') { closeSheet(); reloadFromSite(cur); }
        if (a === 'repaste') { closeSheet(); setTimeout(() => doPaste({ songId: cur.id }), 250); }
        if (a === 'open') { closeSheet(); setPending({ songId: cur.id }); window.open(cur.url || siteSearch(cur), '_blank', 'noopener'); }
        if (a === 'edit') editSong();
        if (a === 'del') confirmDel();
      });
    });
  };

  function editSong(namesOnly) {
    openSheet(`<h2>עריכה</h2>
      <div class="lbl">שם השיר</div><label class="field"><input id="eT" value="${esc(cur.title)}"></label>
      <div class="lbl">זמר / להקה</div><label class="field"><input id="eA" value="${esc(cur.artist)}"></label>
      ${cur.song && !namesOnly ? `<div class="lbl">קאפו (מספר שריג, 0 = בלי קאפו)</div><label class="field"><input id="eC" type="number" inputmode="numeric" min="0" max="11" value="${cur.song.capo || 0}"></label>` : ''}
      ${cur.song && !namesOnly ? `<div class="lbl">אקורדים ומילים</div><textarea class="paste" id="eB" style="min-height:260px;font-family:ui-monospace,Menlo,monospace;font-size:14px;white-space:pre;overflow-x:auto">${esc(E.toText(cur.song, 0))}</textarea>` : ''}
      <button class="btn pri" id="eSave" style="margin-top:16px">שמור</button>`, () => {
      if (namesOnly) setTimeout(() => $('#eT').select(), 350);
      $('#eSave').onclick = () => {
        cur.title = $('#eT').value.trim() || cur.title; cur.artist = $('#eA').value.trim();
        const b = $('#eB');
        const capo = $('#eC') ? Math.max(0, Math.min(11, parseInt($('#eC').value, 10) || 0)) : (cur.song && cur.song.capo) || 0;
        if (b) { const s = E.clean(b.value, { capo: capo || null }); if (s.blocks.length) { delete s.meta; cur.song = s; } }
        if (cur.song) { if (capo) cur.song.capo = capo; else delete cur.song.capo; }
        save(); closeSheet(); renderSong(); toast('נשמר');
      };
    });
  }

  function confirmDel() {
    openSheet(`<h2>למחוק את השיר?</h2><p style="color:var(--muted);margin:-6px 4px 20px">"${esc(cur.title)}" יימחק מהטלפון. אי אפשר לבטל את זה.</p>
      <button class="btn danger" id="yDel">מחק</button><button class="btn sec2" id="nDel">ביטול</button>`, () => {
      $('#nDel').onclick = closeSheet;
      $('#yDel').onclick = () => { db.songs = db.songs.filter(s => s.id !== cur.id); save(); closeSheet(); goHome(); toast('השיר נמחק'); };
    });
  }

  /* back from a chords site: remind to paste */
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const p = getPending(); if (!p || Date.now() - p.t < 1500) return;
    if (p.songId) { if (cur && cur.id === p.songId && !$('#sheet').classList.contains('on')) toast('העתקת? לחץ על "הדבק את השיר"'); }
    else if (!$('#sheet').classList.contains('on')) openAdd();
  });

  load(); renderHome();
  if (getAuth()) sync(true).then(() => setTimeout(backfillArtists, 1500)); else showLogin();
  if ('serviceWorker' in navigator) {
    const hadSW = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadSW && !reloaded) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js').then(r => { r.update(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => { }); }); }).catch(() => { });
  }

  /* no zoom: pinch or double tap */
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, e => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });
})();
