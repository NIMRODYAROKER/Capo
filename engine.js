/* Capo engine: cleans pasted chord sheets, fills missing chords, transposes, exports */
(function (root) {
  const CHORD = /^\(?[A-G](?:#|b|♯|♭)?(?:maj|min|dim|aug|sus|add|m|M|°|ø|\+)?(?:\d{1,2})?(?:(?:sus|add|maj|b|#|\+|-)\d{1,2})*(?:\/[A-G](?:#|b|♯|♭)?)?\*?\)?$/;
  const SEP = /^(\||\|\||-+|–|—|\/|\.+|:|x\d|X\d|\(x\d\)|\(X\d\)|×\d|\d+x|%|,|\(|\))$/;
  const LABEL = /^(\[?[^\s\]]{0,14}[:\]]|intro:?|outro:?|פתיחה:?|סיום:?|מעבר:?|פזמון:?|בית:?|ברידג'?:?|אינטרו:?|chorus:?|verse:?|bridge:?)$/i;
  const SECTION = /^\s*[\[(]?\s*(intro|verse|chorus|pre-?chorus|bridge|outro|interlude|solo|instrumental|hook|refrain|coda|ending|פתיחה|בית|פזמון|מעבר|גשר|סיום|סולו|אינטרו|ברידג'|קודה|פרי ?פזמון)\s*\d*\s*[\])]?\s*:?\s*(x\s?\d)?\s*$/i;
  const JUNK_STRONG = ['גלילה אוטומטית', 'שנה טון', 'החלף טון', 'טון:', 'מועדפים', 'הוסף ל', 'צפיות', 'דירוג', 'נכתב ע', 'עודכן', 'תגובות', 'נוסף ע', 'מילים:', 'מילים ולחן', 'לחן:', 'ביצוע:', 'אלבום:', 'עיבוד:', 'קאפו', 'גרסה קלה', 'גרסה מקורית', 'גרסאות', 'וידאו', 'ווידאו', 'שירים נוספים', 'כל השירים', 'עוד שירים', 'הרשמה', 'התחבר', 'פרסומת', 'כל הזכויות', 'זכויות יוצרים', 'טאב4יו', 'נגנו', 'אקורדים', 'טאבים', 'לימוד נגינה', 'מצב לילה', 'גודל גופן', 'אפליקציה',
    'tab4u', 'nagnu', 'negina', 'ultimate guitar', 'ultimate-guitar', 'capo', 'tuning', 'difficulty', 'key:', 'author', 'chords by', 'tab by', 'transpose', 'autoscroll', 'auto scroll', 'font size', 'rating', 'views', 'favorites', 'strumming', 'chords:', 'chord diagrams', 'copyright', 'all rights', 'last update', 'simplify', 'spotify', 'youtube', 'play along', 'advertisement', 'more versions', 'e a d g b e', 'bpm', 'official'];
  const JUNK_WEAK = ['גלילה', 'הגדל', 'הקטן', 'הדפס', 'הדפסה', 'שתף', 'שיתוף', 'תגובה', 'סולם', 'קליפ', 'אמנים', 'אומנים', 'כניסה', 'חיפוש', 'דווח', 'דיווח', 'נגינה', 'הצג', 'הסתר', 'אצבעות', 'מקצב', 'פריטה', 'הורד', 'עבור ל', 'שירים של',
    'print', 'report', 'tabs', 'pro', 'download', 'sign up', 'log in', 'login', 'comments', 'edit', 'save', 'share', 'speed', 'listen', 'related', 'standard', 'chords', 'tab', 'ukulele', 'guitar', 'piano', 'video'];

  function norm(s) { return (s || '').replace(/ /g, ' ').replace(/[‎‏‪-‮⁦-⁩]/g, '').replace(/\t/g, '    ').replace(/\s+$/, ''); }
  function lettersOnly(s) { return (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''); }

  function isChordToken(t) { return CHORD.test(t.replace(/♯/g, '#').replace(/♭/g, 'b')); }

  function chordTokens(line) {
    const out = []; const re = /\S+/g; let m;
    while ((m = re.exec(line))) out.push({ text: m[0], col: m.index });
    return out;
  }

  function isChordLine(line) {
    const toks = chordTokens(line);
    if (!toks.length) return false;
    let chords = 0, other = 0;
    toks.forEach((t, i) => {
      if (SEP.test(t.text)) return;
      if (i === 0 && LABEL.test(t.text) && toks.length > 1) return;
      if (isChordToken(t.text)) chords++; else other++;
    });
    return chords > 0 && other === 0;
  }

  function isJunk(line) {
    const t = line.trim();
    if (!t) return false;
    const low = t.toLowerCase();
    if (/https?:|www\.|\.com\b|\.co\.il\b|@/.test(low)) return true;
    if (/^[\d\s.,:/|\-+()%×x]+$/i.test(t)) return true; // numbers only
    if (/^[^\p{L}]*$/u.test(t)) return !/[|]/.test(t);
    if (/©/.test(t)) return true;
    if (t.length <= 45) {
      for (const w of JUNK_STRONG) { if (low.includes(w)) return true; }
    }
    if (t.split(/\s+/).length <= 3) {
      const words = low.split(/[\s:|,.\-]+/);
      for (const w of JUNK_WEAK) { if (w.includes(' ') ? low.includes(w) : words.includes(w)) return true; }
    }
    if (/^(מילים|לחן|ביצוע|עיבוד|music|lyrics|words)\s*[:\-]/i.test(t)) return true;
    return false;
  }

  function detectMeta(lines) {
    for (const raw of lines.slice(0, 40)) {
      const l = raw.trim();
      let m = l.match(/^(.+?)\s+(?:chords|tab|tabs|ukulele)\s+by\s+(.+)$/i);
      if (m) return { title: m[1].trim(), artist: m[2].trim() };
      m = l.match(/אקורדים\s+(?:לשיר\s+|ל)(.+?)\s+(?:של|-|–)\s+(.+)$/);
      if (m) return { title: m[1].trim(), artist: m[2].replace(/\s*(אקורדים|tab4u|נגנו).*/i, '').trim() };
      m = l.match(/^(.+?)\s+[-–]\s+(.+?)\s+אקורדים/);
      if (m) return { title: m[2].trim(), artist: m[1].trim() };
    }
    return null;
  }

  /* Turn pasted text into a song structure:
     { blocks: [ [ {chords:[{c,col,f}], lyric:string|null} ] ] } */
  function clean(raw) {
    let lines = norm(raw).split(/\r?\n/).map(norm);
    const meta = detectMeta(lines);
    // classify
    let rows = lines.map(l => {
      const t = l.trim();
      if (!t) return { type: 'blank' };
      if (isChordLine(l)) return { type: 'chord', text: l };
      if (SECTION.test(t)) return { type: 'blank', section: true };
      if (isJunk(l)) return { type: 'junk' };
      return { type: 'lyric', text: l };
    });
    const firstChord = rows.findIndex(r => r.type === 'chord');
    if (firstChord === -1) return { blocks: [], meta, noChords: true };
    let lastChord = -1; rows.forEach((r, i) => { if (r.type === 'chord') lastChord = i; });
    const keep = rows.slice(firstChord, lastChord + 1).filter(r => r.type !== 'junk');
    const seen = new Set(keep.filter(r => r.type === 'lyric').map(r => lettersOnly(r.text)));
    // trailing: keep lyric blocks after the last chord line until junk shows up
    let i = lastChord + 1;
    while (i < rows.length && rows[i].type === 'lyric') { keep.push(rows[i]); i++; }
    let stop = i < rows.length && rows[i].type === 'junk';
    while (!stop && i < rows.length) {
      while (i < rows.length && rows[i].type === 'blank') i++;
      const blk = [];
      while (i < rows.length && rows[i].type !== 'blank') {
        if (rows[i].type === 'junk') { stop = true; break; }
        blk.push(rows[i]); i++;
      }
      if (!blk.length) break;
      const rep = blk.filter(r => seen.has(lettersOnly(r.text))).length;
      const listy = blk.length > 1 && blk.every(r => r.text.trim().split(/\s+/).length <= 3);
      if (rep === 0 && listy) break;
      keep.push({ type: 'blank' }); blk.forEach(r => keep.push(r));
    }
    // build blocks
    const blocks = []; let cur = [];
    const flush = () => { if (cur.length) blocks.push(cur); cur = []; };
    for (let k = 0; k < keep.length; k++) {
      const r = keep[k];
      if (r.type === 'blank') { flush(); continue; }
      if (r.type === 'chord') {
        const next = keep[k + 1];
        const chords = chordTokens(r.text).filter(t => !SEP.test(t.text)).map(t => ({ c: t.text, col: t.col }));
        if (next && next.type === 'lyric') {
          const lead = Math.min(leadSpaces(r.text), leadSpaces(next.text));
          cur.push({ chords: chords.map(ch => ({ c: ch.c, col: ch.col - lead })), lyric: next.text.slice(lead) });
          k++;
        } else {
          cur.push({ chords: chords.map((ch, n) => ({ c: ch.c, col: n })), lyric: null, row: true });
        }
        continue;
      }
      cur.push({ chords: [], lyric: r.text.trim() });
    }
    flush();
    const song = { blocks, meta };
    fill(song);
    return song;
  }

  function leadSpaces(s) { const m = s.match(/^ */); return m ? m[0].length : 0; }

  function hasChords(e) { return e.chords && e.chords.length > 0; }
  function lyricEntries(b) { return b.filter(e => e.lyric !== null && !e.row); }

  function fill(song) {
    const all = [];
    song.blocks.forEach(b => b.forEach(e => { if (e.lyric && hasChords(e)) all.push(e); }));
    const byText = new Map();
    all.forEach(e => { const k = lettersOnly(e.lyric); if (k && !byText.has(k)) byText.set(k, e); });
    // rule 1: identical lyric line elsewhere has chords
    song.blocks.forEach(b => b.forEach(e => {
      if (e.lyric && !hasChords(e)) {
        const src = byText.get(lettersOnly(e.lyric));
        if (src) e.chords = src.chords.map(c => ({ c: c.c, col: c.col, f: true }));
      }
    }));
    // rule 2: block with no chords at all copies a block of same shape
    const full = song.blocks.filter(b => { const l = lyricEntries(b); return l.length && l.every(hasChords) && !l.some(e => e.chords.some(c => c.f)); });
    song.blocks.forEach(b => {
      const ly = lyricEntries(b);
      if (!ly.length || ly.some(hasChords)) return;
      const src = full.find(s => lyricEntries(s).length === ly.length);
      if (!src) return;
      const sl = lyricEntries(src);
      ly.forEach((e, n) => {
        const s = sl[n]; const sLen = Math.max(s.lyric.length, 1); const tLen = e.lyric.length;
        let last = -2;
        e.chords = s.chords.map(c => {
          let col = Math.round(c.col * tLen / sLen);
          col = snapToWord(e.lyric, col);
          if (col <= last) col = last + 1;
          last = col;
          return { c: c.c, col, f: true };
        });
      });
    });
  }

  function snapToWord(text, col) {
    if (col <= 0 || col >= text.length) return Math.max(0, col);
    if (text[col] !== ' ' && text[col - 1] === ' ') return col;
    // move to nearest word start
    let l = col, r = col;
    while (l > 0 && !(text[l] !== ' ' && (l === 0 || text[l - 1] === ' '))) l--;
    while (r < text.length && !(text[r] !== ' ' && text[r - 1] === ' ')) r++;
    if (r >= text.length) return l;
    return (col - l <= r - col) ? l : r;
  }

  /* ---------- transpose ---------- */
  const SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  function noteIdx(n) { n = n.replace('♯', '#').replace('♭', 'b'); let i = SHARP.indexOf(n); if (i < 0) i = FLAT.indexOf(n); return i; }
  function transposeChord(ch, steps, preferFlat) {
    if (!steps) return ch;
    return ch.replace(/([A-G](?:#|b|♯|♭)?)/g, (m, root, off, str) => {
      // only roots at start, after '(' or after '/'
      const prev = str[off - 1];
      if (off !== 0 && prev !== '/' && prev !== '(') return m;
      const i = noteIdx(root); if (i < 0) return m;
      const j = (i + steps + 120) % 12;
      return (preferFlat ? FLAT : SHARP)[j];
    });
  }
  function usesFlats(song) {
    let f = 0, s = 0;
    eachChord(song, c => { if (/^[A-G]b|\/[A-G]b/.test(c.c)) f++; if (/#/.test(c.c)) s++; });
    return f > s;
  }
  function eachChord(song, fn) { song.blocks.forEach(b => b.forEach(e => e.chords.forEach(fn))); }

  /* ---------- export plain text ---------- */
  function toText(song, steps) {
    const flat = usesFlats(song);
    return song.blocks.map(b => b.map(e => {
      const chords = e.chords.map(c => ({ c: transposeChord(c.c, steps || 0, flat), col: c.col }));
      if (e.row || e.lyric === null) return chords.map(c => c.c).join('   ');
      if (!chords.length) return e.lyric;
      let line = '';
      chords.forEach(c => {
        let col = Math.max(c.col, line.length ? line.length + 1 : 0);
        line = line.padEnd(col, ' ') + c.c;
      });
      return line + '\n' + e.lyric;
    }).join('\n')).join('\n\n');
  }

  function stats(song) {
    let filled = 0, total = 0;
    song.blocks.forEach(b => b.forEach(e => { if (e.lyric) { total++; if (e.chords.some(c => c.f)) filled++; } }));
    return { filled, total };
  }

  const api = { clean, toText, transposeChord, usesFlats, stats, isChordLine, isJunk, lettersOnly };
  if (typeof module !== 'undefined') module.exports = api; else root.CapoEngine = api;
})(this);
