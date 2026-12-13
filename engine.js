/* Capo engine: cleans pasted chord sheets, fills missing chords, transposes, exports */
(function (root) {
  const CHORD = /^\(?[A-G](?:#|b|♯|♭)?(?:maj|min|dim|aug|sus|add|m|M|°|ø|\+)?(?:\d{1,2})?(?:(?:sus|add|maj|b|#|\+|-)\d{1,2})*(?:\/(?:6|9|11|13))?\+?(?:\/[A-G](?:#|b|♯|♭)?)?\*?\)?$|^N\.?C\.?$/;
  const SEP = /^(•|·|\||\|\||-+|–|—|\/|\.+|:|x\d|X\d|\(x\d\)|\(X\d\)|×\d|\d+x|%|,|\(|\))$/;
  const LABEL = /^(\[?[^\s\]]{0,14}[:\]]|intro:?|outro:?|פתיחה:?|סיום:?|מעבר:?|פזמון:?|בית:?|ברידג'?:?|אינטרו:?|chorus:?|verse:?|bridge:?)$/i;
  const SECTION = /^\s*[\[(]?\s*(intro|verse|chorus|pre-?chorus|bridge|outro|interlude|solo|instrumental|hook|refrain|coda|ending|פתיחה|בית|פזמון|מעבר|גשר|סיום|סולו|אינטרו|ברידג'|קודה|פרי ?פזמון)\s*\d*\s*[\])]?\s*:?\s*(x\s?\d)?\s*$/i;
  const BRACKET = /^\s*\[[^\]]{1,30}\]\s*:?\s*$/;
  const JUNK_STRONG = ['גלילה אוטומטית', 'שנה טון', 'החלף טון', 'טון:', 'מועדפים', 'הוסף ל', 'צפיות', 'דירוג', 'נכתב ע', 'עודכן', 'תגובות', 'נוסף ע', 'מילים:', 'מילים ולחן', 'לחן:', 'ביצוע:', 'אלבום:', 'עיבוד:', 'קאפו', 'גרסה קלה', 'גרסה מקורית', 'גרסאות', 'וידאו', 'ווידאו', 'שירים נוספים', 'איך השיר', 'דיווח על טעות', 'אולי תאהבו', 'נגן האקורדים', 'טון נוח', 'למקור', 'הסר פרסומות', 'כל השירים', 'עוד שירים', 'הרשמה', 'פרסומת', 'כל הזכויות', 'זכויות יוצרים', 'טאב4יו', 'נגנו', 'אקורדים', 'טאבים', 'לימוד נגינה', 'מצב לילה', 'גודל גופן', 'אפליקציה',
    'tab4u', 'nagnu', 'negina', 'ultimate guitar', 'ultimate-guitar', 'capo', 'tuning', 'difficulty', 'key:', 'author', 'chords by', 'tab by', 'transpose', 'autoscroll', 'auto scroll', 'font size', 'rating', 'views', 'favorites', 'strumming', 'chords:', 'chord diagrams', 'copyright', 'all rights', 'last update', 'simplify', 'spotify', 'youtube', 'play along', 'advertisement', 'more versions', 'e a d g b e', 'bpm', 'official'];
  const JUNK_WEAK = ['גלילה', 'הגדל', 'הקטן', 'הדפס', 'הדפסה', 'שתף', 'שיתוף', 'תגובה', 'סולם', 'קליפ', 'אמנים', 'אומנים', 'כניסה', 'התחבר', 'התחברות', 'חיפוש', 'דווח', 'דיווח', 'נגינה', 'הצג', 'הסתר', 'אצבעות', 'מקצב', 'פריטה', 'הורד', 'עבור ל', 'שירים של',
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

  /* performance notes written into the song: "CHORUS: TOGETHER (Different lyrics at the same time...)", "(repeat x2)", "Play twice" */
  const SEC_WORD = '(?:intro|verse|chorus|pre-?chorus|bridge|outro|interlude|solo|instrumental|hook|refrain|coda|ending|פתיחה|בית|פזמון|מעבר|גשר|סיום|סולו|אינטרו|ברידג\'|קודה|פרי ?פזמון)';
  const NOTE_WORDS = /\b(together|same time|at once|simultaneous\w*|follow|repeat\w*|lyrics|both|other|twice|times|x\s?\d|\d\s?x|play\w*|sing\w*|strum\w*|hum\w*|whistl\w*|instrumental|tacet|let ring|ad lib|fade\w*|optional|version|key change|half step|capo|tuning|end|then|last|first|second|third|all)\b|ביחד|פעמיים|חוזר|חזרה|לנגן|לשיר|בפעם|בסוף/i;
  function isNote(t) {
    t = (t || '').trim();
    if (!t) return false;
    const lab = t.match(new RegExp('^[\\[(]?\\s*' + SEC_WORD + '\\s*\\d*\\s*[\\])]?\\s*[:\\-–—]\\s*(.+)$', 'i'));
    if (lab) {
      const rest = lab[1];
      if (/[()\[\]]/.test(rest) || NOTE_WORDS.test(rest) || (/[A-Z]{3,}/.test(rest) && rest === rest.toUpperCase())) return true;
    }
    if (new RegExp('^[\\[(]?\\s*' + SEC_WORD + '\\s*\\d*\\s*[\\])]?\\s*(x\\s?\\d+|\\d+\\s?x|\\(.*\\))(\\s*\\(.*\\))?\\s*:?$', 'i').test(t)) return true;
    if (/^[\[(].*[\])]$/.test(t) && NOTE_WORDS.test(t) && t.split(/\s+/).length >= 2) return true;
    if (/^(repeat|play|sing|strum|same|then|last time|\d+(st|nd|rd|th) time|x\d|\d+x)\b/i.test(t) && t.split(/\s+/).length <= 10 && !/[.?!,]$/.test(t) && NOTE_WORDS.test(t.replace(/^\S+/, ''))) return true;
    return false;
  }

  function isJunk(line) {
    const t = line.trim();
    if (!t) return false;
    if (isNote(t)) return true;
    const low = t.toLowerCase();
    if (/https?:|www\.|\.com\b|\.co\.il\b|@/.test(low)) return true;
    if (/^[\d\s.,:/|\-+()%×x]+$/i.test(t)) return true; // numbers only
    if (/^[^\p{L}]*$/u.test(t)) return !/[|]/.test(t);
    if (/^[eBGDAEbgda]\s*\|[-\d|hpbrsx\/\\~().*\s]*\|?\s*(x\d)?$/.test(t)) return true; // guitar tab line
    if (BRACKET.test(t)) return true;
    if (/נגן טאב|^(סולו|מעבר|בסיום|סיום|פתיחה)[^:]{0,20}:\s*$|^מעבר\s*\d\s*x$/i.test(t)) return true;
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
    const ne = lines.map(l => (l || '').trim()).filter(Boolean).slice(0, 60);
    for (let i = 0; i < ne.length; i++) {
      const m = ne[i].match(/^אקורדים\s+לשיר\s*(.*)$/);
      if (!m || (m[1] && /\s(של|-|–)\s/.test(m[1]))) continue;
      const title = (m[1] || ne[i + 1] || '').trim();
      let nxt = m[1] ? ne[i + 1] : ne[i + 2];
      if (nxt) nxt = nxt.replace(/^[\s\-–—‑]+/, '');
      if (!title || title.length > 50 || isChordLine(title)) continue;
      const artist = nxt && nxt.length <= 40 && !isJunk(nxt) && !isChordLine(nxt) && !/[:|]/.test(nxt) ? nxt : '';
      return { title, artist };
    }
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
  function clean(raw, opts) {
    opts = opts || {};
    let lines = norm(raw).split(/\r?\n/).map(norm);
    const meta = detectMeta(lines);
    const capoText = findCapo(lines);
    const origChords = opts.origChords || findOrigChords(lines);
    lines = unwordify(lines);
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
    polish(song);
    fill(song);
    let capo = opts.capo != null ? opts.capo : capoText;
    if (capo == null && origChords) capo = capoFromOriginal(song, origChords);
    if (capo) song.capo = capo;
    return song;
  }

  /* ---------- capo ---------- */
  const HEB_NUM = { 'ראשון': 1, 'שני': 2, 'שלישי': 3, 'רביעי': 4, 'חמישי': 5, 'שישי': 6, 'שביעי': 7, 'שמיני': 8, 'תשיעי': 9 };
  function findCapo(lines) {
    for (const raw of lines.slice(0, 80)) {
      const l = raw.trim(); if (!l || l.length > 60) continue;
      let m = l.match(/(?:קאפו|capo)[^\d\n]{0,16}(\d{1,2})/i) || l.match(/(\d{1,2})[^\d\n]{0,6}(?:קאפו|capo)/i);
      if (m) { const n = +m[1]; if (n >= 1 && n <= 11) return n; }
      m = l.match(/(?:קאפו|capo)[^\n]{0,16}?(ראשון|שני|שלישי|רביעי|חמישי|שישי|שביעי|שמיני|תשיעי)/i);
      if (m) return HEB_NUM[m[1]];
    }
    return null;
  }
  function findOrigChords(lines) {
    for (const raw of lines.slice(0, 120)) {
      const m = raw.match(/אקורדים בשיר\s*:?\s*(.+)$/);
      if (m) { const list = m[1].split(/[,\s]+/).filter(isChordToken); if (list.length) return list; }
    }
    return null;
  }
  function chordKey(c) {
    const m = c.replace(/[()*]/g, '').match(/^([A-G](?:#|b|♯|♭)?)(.*?)(?:\/.*)?$/); if (!m) return null;
    const i = noteIdx(m[1]); if (i < 0) return null;
    return { i, q: m[2] };
  }
  // site shows easy-key chords; "chords in song" lists the original key -> the gap is the capo
  function capoFromOriginal(song, orig) {
    const shown = []; eachChord(song, c => { const k = chordKey(c.c); if (k && !shown.some(x => x.i === k.i && x.q === k.q)) shown.push(k); });
    const want = orig.map(chordKey).filter(Boolean);
    if (!shown.length || !want.length) return null;
    const has = (arr, k) => arr.some(x => x.i === k.i && x.q === k.q);
    for (let d = 0; d < 12; d++) {
      const moved = shown.map(k => ({ i: (k.i + d) % 12, q: k.q }));
      const hit = moved.filter(k => has(want, k)).length;
      if (hit >= Math.max(2, Math.ceil(Math.min(moved.length, want.length) * 0.8))) return d >= 1 && d <= 7 ? d : null;
    }
    return null;
  }

  /* ---------- sites that put every word on its own line (נגנו) ---------- */
  function unwordify(lines) {
    const ne = lines.filter(l => l.trim());
    if (ne.length < 30) return lines;
    const single = ne.filter(l => !/\s/.test(l.trim())).length;
    if (single / ne.length < 0.8) return lines;
    // start at the first chord, stop at junk after the last chord
    const first = lines.findIndex(l => isChordToken(l.trim()));
    if (first === -1) return lines;
    let lastC = -1; lines.forEach((l, i) => { if (isChordToken(l.trim())) lastC = i; });
    const sec = lines.findIndex((l, i) => i < lastC && SECTION.test(l.trim()));
    let start = first; if (sec !== -1 && sec < first + 40) start = sec; else while (start > 0 && lines[start - 1].trim() && !isJunk(lines[start - 1]) && !SECTION.test(lines[start - 1].trim()) && first - start < 3) start--;
    let end = lastC + 1; while (end < lines.length && lines[end].trim() && !isJunk(lines[end]) && end - lastC < 4) end++;
    const toks = lines.slice(start, end).map(l => l.trim());
    const out = []; let words = [], pend = [], row = null;
    const blankBreaks = toks.filter(t => !t).length >= 5; // the copy kept the line breaks as empty lines
    const flushLine = () => {
      if (pend.length && words.length) { words[words.length - 1].tail = (words[words.length - 1].tail || []).concat(pend); pend = []; }
      if (words.length) (blankBreaks ? [words] : splitWords(words)).forEach(seg => out.push(...wordsToLines(seg)));
      else if (pend.length) out.push(pend.join('   '));
      words = []; pend = [];
    };
    const flushRow = () => { if (row && row.some(isChordToken)) out.push(row.join(' ')); row = null; };
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (!t) { if (blankBreaks) { flushRow(); flushLine(); } continue; }
      if (SECTION.test(t)) { flushRow(); flushLine(); out.push(''); continue; }
      if (/^\|+$/.test(t)) { flushLine(); row = row || []; row.push('|'); continue; }
      if (isChordToken(t)) { if (row) { row.push(t); continue; } pend.push(t); continue; }
      if (row) { flushRow(); out.push(''); }
      words.push({ w: t, ch: pend }); pend = [];
    }
    flushRow(); flushLine();
    return lines.slice(0, start).filter(l => !isChordLine(l)).concat([''], out, [''], lines.slice(end));
  }
  // best guess of line breaks: lines usually hold ~2 chords and end on a word with a chord
  function splitWords(W) {
    const n = W.length, best = new Array(n + 1).fill(Infinity), from = new Array(n + 1).fill(0); best[0] = 0;
    const has = o => o.ch.length > 0;
    for (let b = 1; b <= n; b++) for (let a = Math.max(0, b - 10); a < b; a++) {
      const seg = W.slice(a, b), len = seg.length, nc = seg.filter(has).length;
      let c = nc === 0 ? 6 : nc === 1 ? 1.2 : nc === 2 ? 0 : nc === 3 ? 1.6 : 4;
      if (!has(seg[len - 1]) && !(seg[len - 1].tail || []).length) c += (b < n && has(W[b])) ? 1.5 : 2.5;
      const lead = seg.findIndex(has); if (lead > 3) c += lead - 3;
      if (len < 2) c += 3; if (len > 7) c += (len - 7) * 1.5;
      c += 0.4;
      if (best[a] + c < best[b]) { best[b] = best[a] + c; from[b] = a; }
    }
    const segs = []; let b = n; while (b > 0) { segs.unshift(W.slice(from[b], b)); b = from[b]; }
    return segs;
  }
  function wordsToLines(words) {
    let lyric = '', chordLine = '';
    const put = (c, col) => { col = Math.max(col, chordLine.length ? chordLine.length + 1 : 0); chordLine = chordLine.padEnd(col, ' ') + c; };
    words.forEach(o => {
      const col = lyric.length ? lyric.length + 1 : 0;
      lyric += (lyric.length ? ' ' : '') + o.w;
      if (o.parts) { let off = 0; o.parts.forEach(pt => { pt.ch.forEach(c => put(c, col + off)); off += pt.t.length; }); }
      else (o.ch || []).forEach(c => put(c, col));
      (o.tail || []).forEach(c => put(c, lyric.length + 1));
    });
    return chordLine ? [chordLine, lyric] : [lyric];
  }

  /* ---------- structured HTML from the clipboard (נגנו and similar) ---------- */
  // a "word cell" holds a chord box and a word box; a lyric line is a row of word cells
  function isCell(el) {
    const k = el.children; if (k.length < 2 || k.length > 3) return false;
    const w = k[k.length - 1].textContent.trim();
    if (/\s/.test(w) || k[k.length - 1].children.length > 1) return false;
    for (let i = 0; i < k.length - 1; i++) { const t = k[i].textContent.trim(); if (t && !t.split(/\s+/).every(isChordToken)) return false; }
    return true;
  }
  function isGroup(el) {
    const k = [...el.children]; if (!k.length || !k.every(isCell)) return false;
    const c = (el.getAttribute && el.getAttribute('class')) || '';
    if (/split|piece/i.test(c)) return true;
    if (/line/i.test(c)) return false; // a whole lyric line is not one word
    return !!el.parentElement && el.parentElement.children.length >= 2;
  }
  function findLines(doc) {
    let lines = [];
    doc.querySelectorAll('body *').forEach(el => {
      const k = [...el.children]; if (!k.length) return;
      const cells = k.filter(c => isCell(c) || isGroup(c)).length;
      if (cells && cells >= k.length * 0.8) lines.push(el);
    });
    // a split word is itself a group of cells: keep only the outermost line
    lines = lines.filter(l => !lines.some(o => o !== l && o.contains(l)));
    // need real chords inside cells
    const withChord = lines.filter(l => [...l.children].some(c => isCell(c) && [...c.children].slice(0, -1).some(x => x.textContent.trim())));
    return withChord.length >= 3 ? lines.filter(l => !lines.some(o => o !== l && o.contains(l) && false)) : [];
  }
  /* נגנו: read by the site's own class names, so missing empty boxes in the copy don't matter */
  function textMeta(doc) {
    const tl = []; if (doc.body) { const tw = doc.createTreeWalker(doc.body, 4); let n; while ((n = tw.nextNode())) { const t = n.textContent.trim(); if (t) tl.push(t); } }
    return tl;
  }
  function fromNagnuClasses(doc) {
    const C = (el, re) => re.test((el.getAttribute && el.getAttribute('class')) || '');
    const all = [...doc.querySelectorAll('[class]')];
    const lines = all.filter(e => C(e, /structuredLyricLine|structuredInstrumentalRow|structuredPartLabel/));
    if (lines.filter(e => C(e, /structuredLyricLine/)).length < 2) return null;
    const chordsIn = el => [...el.querySelectorAll('[class]')].filter(x => C(x, /(^|[\s_])_?chord(_|\s|$)/i) && !C(x, /Lane/)).map(x => x.textContent.trim()).filter(isChordToken);
    const wordOf = el => { const w = [...el.querySelectorAll('[class]')].find(x => C(x, /structuredWord(_|$|\s)/) && !C(x, /WordCell/)); return w ? w.textContent.trim() : ''; };
    const out = []; let prevGap = null;
    lines.forEach(line => {
      if (C(line, /structuredPartLabel/)) { if (out.length && out[out.length - 1] !== '') out.push(''); return; }
      const gapEl = line.closest('[class*="Gap"]');
      if (gapEl && gapEl !== prevGap && out.length && out[out.length - 1] !== '') out.push('');
      prevGap = gapEl;
      if (C(line, /structuredInstrumentalRow/)) { const row = chordsIn(line); if (row.length) out.push('| ' + row.join(' | ') + ' |'); return; }
      const words = [];
      [...line.children].forEach(item => {
        const pieces = C(item, /structuredSplitWord/) ? [...item.children].filter(x => C(x, /structuredPiece/)) : [item];
        const parts = (pieces.length ? pieces : [item]).map(pc => ({ t: wordOf(pc), ch: chordsIn(pc) }));
        const w = parts.map(pt => pt.t).join('');
        if (w) words.push({ w, ch: parts[0].ch, parts });
        else { const chs = parts.flatMap(pt => pt.ch); if (chs.length) { if (words.length) words[words.length - 1].tail = (words[words.length - 1].tail || []).concat(chs); else words.push({ w: '', ch: chs, parts: [{ t: '', ch: chs }] }); } }
      });
      if (!words.length) return;
      if (!words.some(o => o.w)) { out.push('| ' + words.flatMap(o => o.ch.concat(o.tail || [])).join(' | ') + ' |'); return; }
      out.push(...wordsToLines(words));
    });
    if (!out.some(l => l.trim())) return null;
    const allText = doc.body ? doc.body.textContent : '';
    const om = allText.match(/אקורדים בשיר\s*:?\s*([A-G][^\n]*?)(?=\s*(?:הסר|\n|$))/);
    return { text: out.join('\n'), capo: findCapo(textMeta(doc)), origChords: om ? om[1].split(/[,\s]+/).filter(isChordToken) : null, meta: detectMeta(textMeta(doc)), site: 'נגנו' };
  }
  /* נגינה: a line is a row of "phrase" boxes (chord + piece of text); spaces inside the text mark where words end */
  function fromNeginaClasses(doc) {
    const C = (el, re) => re.test((el.getAttribute && el.getAttribute('class')) || '');
    const isPh = el => C(el, /(^|\s)phrase(\s|$)/);
    const isCl = el => C(el, /phrase-cluster/);
    const lines = [...doc.querySelectorAll('div,p,li')].filter(el => [...el.children].some(k => isPh(k) || isCl(k)));
    if (lines.length < 3) return null;
    const out = [];
    lines.forEach(line => {
      const segs = [];
      [...line.children].forEach(k => {
        if (isPh(k) || isCl(k)) segs.push({ c: '', t: ' ', head: false }); // a new word starts
        (isCl(k) ? [...k.children].filter(isPh) : isPh(k) ? [k] : []).forEach(ph => {
          const chEl = [...ph.children].find(x => C(x, /(^|\s)chord(\s|$)/));
          const lyEl = [...ph.children].find(x => C(x, /(^|\s)lyric(\s|$)/));
          let t = '';
          if (lyEl) { const c = lyEl.cloneNode(true); c.querySelectorAll('.gutter,h1,h2,h3,h4').forEach(x => x.remove()); t = c.textContent.replace(/\*/g, ''); }
          const head = lyEl && lyEl.querySelector('h1,h2,h3,h4');
          segs.push({ c: chEl ? chEl.textContent.trim() : '', t, head: !!head });
        });
      });
      if (segs.some(g => g.head)) { if (out.length && out[out.length - 1] !== '') out.push(''); return; }
      const chs = segs.filter(g => g.c && isChordToken(g.c));
      if (!segs.some(g => g.t.trim())) { if (chs.length) out.push(chs.map(g => g.c).join('   ')); return; }
      let lyric = '', cl = '';
      segs.forEach(g => {
        let t = g.t.replace(/\s+/g, ' ');
        if ((!lyric || lyric.endsWith(' ')) && t.startsWith(' ')) t = t.slice(1);
        if (g.c && isChordToken(g.c)) { const col = Math.max(lyric.length, cl.length ? cl.length + 1 : 0); cl = cl.padEnd(col, ' ') + g.c; }
        lyric += t;
      });
      lyric = lyric.trimEnd();
      if (!lyric.trim()) return;
      if (/^ +/.test(lyric)) { const n = lyric.match(/^ +/)[0].length; lyric = lyric.slice(n); cl = cl.slice(Math.min(n, cl.match(/^ */)[0].length)); }
      if (cl) out.push(cl); out.push(lyric);
    });
    while (out.length && out[0] === '') out.shift();
    if (!out.some(l => l.trim())) return null;
    const tl = textMeta(doc);
    return { text: out.join('\n'), capo: findCapo(tl), origChords: null, meta: detectMeta(tl), site: 'נגינה' };
  }
  /* a chord row copied from a Hebrew page is in screen order (left to right) while the lyric under it reads right to left:
     put each chord over the letter it stands above on the screen */
  function isHebLine(t) { return /^[^\p{L}]*[\u0590-\u05FF]/u.test(t || ''); }
  // the chord row is right-aligned like the lyric, so count from its right edge (its trailing spaces included)
  function rtlChordRow(chordRow, lyric, rowLen) {
    if (!isHebLine(lyric)) return chordRow;
    const R = rowLen && rowLen >= chordRow.replace(/\s+$/, '').length ? rowLen : lyric.length;
    const ch = chordTokens(chordRow).filter(t => !SEP.test(t.text)).map(t => ({ c: t.text, col: Math.max(0, R - t.col - t.text.length) }));
    if (!ch.length) return chordRow;
    ch.sort((a, b) => a.col - b.col);
    let row = '';
    ch.forEach(o => { const col = Math.max(o.col, row.length ? row.length + 1 : 0); row = row.padEnd(col, ' ') + o.c; });
    return row;
  }
  function flipRtlText(raw) {
    const rawLines = String(raw || '').replace(/\u00a0/g, ' ').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\t/g, '    ').split(/\r?\n/);
    const lines = rawLines.map(l => l.replace(/\s+$/, ''));
    // a chord row that kept its trailing spaces is measured from its right edge, like on the site
    const rowLen = i => (rawLines[i].length > lines[i].length ? rawLines[i].length : 0);
    return lines.map((l, i) => (isChordLine(l) && lines[i + 1] && !isChordLine(lines[i + 1]) && isHebLine(lines[i + 1])) ? rtlChordRow(l, lines[i + 1], rowLen(i)) : l).join('\n');
  }
  /* songs saved before this fix from a Hebrew Tab4U page: flip the chords of each Hebrew line back */
  function flipSavedRtl(song) {
    let hit = false;
    const blocks = song.blocks.map(b => b.map(e => {
      if (!e.chords.length || e.lyric == null || e.row || !isHebLine(e.lyric)) return e;
      const L = e.lyric.length; hit = true;
      const ch = e.chords.map(c => Object.assign({}, c, { col: Math.max(0, L - c.col - c.c.length) })).sort((a, b) => a.col - b.col);
      let end = -1; ch.forEach(c => { if (c.col <= end) c.col = end + 1; end = c.col + c.c.length; });
      return Object.assign({}, e, { chords: ch });
    }));
    return hit ? Object.assign({}, song, { blocks }) : null;
  }
  /* נגנו: the song is kept inside the page's own data (the chords on the screen are drawn later), read it from there */
  function fromNagnuState(html, doc) {
    const m = String(html).match(/<script[^>]*type="qwik\/state"[^>]*>([\s\S]*?)<\/script>/);
    if (!m) return null;
    let S; try { S = JSON.parse(m[1]); } catch (e) { return null; }
    const at = path => {
      const p = String(path).split(' ').map(Number); let t = S[p[0] * 2], v = S[p[0] * 2 + 1];
      for (const i of p.slice(1)) { let g = 0; while (t === 1 && g++ < 20) { const r = typeof v === 'string' ? at(v) : [S[v * 2], S[v * 2 + 1]]; t = r[0]; v = r[1]; } if (!Array.isArray(v)) return [0, null]; t = v[i * 2]; v = v[i * 2 + 1]; }
      return [t, v];
    };
    const dec = (t, v, d) => {
      if (d > 40) return null;
      if (t === 0) return v;
      if (t === 1) { const r = typeof v === 'string' ? at(v) : [S[v * 2], S[v * 2 + 1]]; return dec(r[0], r[1], d + 1); }
      if (t === 3) return [undefined, null, true, false, ''][v];
      if (t === 4 && Array.isArray(v)) { const a = []; for (let i = 0; i < v.length; i += 2) a.push(dec(v[i], v[i + 1], d + 1)); return a; }
      if (t === 5 && Array.isArray(v)) { const o = {}; for (let i = 0; i < v.length; i += 4) o[dec(v[i], v[i + 1], d + 1)] = dec(v[i + 2], v[i + 3], d + 1); return o; }
      return null;
    };
    let C = null;
    const find = a => { if (C || !Array.isArray(a)) return; const i = a.indexOf('content'); if (i > 0 && a[i - 1] === 0 && a[i + 1] === 5) { try { C = dec(5, a[i + 2], 0); } catch (e) { C = null; } if (C && !Array.isArray(C.b)) C = null; if (C) return; } a.forEach(find); };
    find(S);
    if (!C || !C.b.some(x => x && x.k === 'ly' && x.c && x.c.length)) return null;
    const out = []; let li = null, lyric = '', cl = '';
    const put = (c, col) => { col = Math.max(col, cl.length ? cl.length + 1 : 0); cl = cl.padEnd(col, ' ') + c; };
    const flush = () => { if (lyric.trim()) { if (cl) out.push(cl); out.push(lyric); } else if (cl.trim()) out.push('| ' + cl.trim().split(/\s+/).join(' | ') + ' |'); lyric = ''; cl = ''; };
    C.b.forEach(x => {
      if (!x) return;
      if (x.i !== li) { flush(); li = x.i; if (x.s && out.length && out[out.length - 1] !== '') out.push(''); }
      const c = (x.c || []).filter(t => typeof t === 'string' && isChordToken(t));
      if (x.k === 'ins') { if (c.length) out.push('| ' + c.join(' | ') + ' |'); return; }
      if (x.k !== 'ly') return;
      const w = typeof x.w === 'string' ? x.w.trim() : '';
      if (x.t || !w) { c.forEach(t => put(t, lyric.length + 1)); return; }
      const start = lyric.length ? lyric.length + 1 : 0; lyric += (lyric.length ? ' ' : '') + w;
      c.forEach((t, n) => put(t, start + Math.min(w.length - 1, Math.max(0, (x.p && +x.p[n]) || 0))));
    });
    flush();
    while (out.length && out[out.length - 1] === '') out.pop();
    if (out.filter(l => l && !/^\|/.test(l)).length < 4) return null;
    const tl = doc ? textMeta(doc) : [];
    return { text: out.join('\n'), capo: findCapo(tl), origChords: null, meta: detectMeta(tl), site: 'נגנו' };
  }
  /* Tab4U: rows of <td class="chords"> and <td class="song">, read in order (a one-word lyric line fooled the generic reader) */
  function fromTab4uRows(doc) {
    // Hebrew songs use class "chords", English songs "chords_en"
    const isCh = td => /(^|\s)chords(_[a-z]+)?(\s|$)/.test(td.getAttribute('class') || '');
    const isSo = td => /(^|\s)song(\s|$)/.test(td.getAttribute('class') || '');
    const tds = [...doc.querySelectorAll('td')].filter(td => isCh(td) || isSo(td));
    if (tds.filter(isCh).length < 2 || !tds.some(isSo)) return null;
    const out = []; let prevTable = null;
    const gap = () => { if (out.length && out[out.length - 1] !== '') out.push(''); };
    const txt = td => td.textContent.replace(/\u00a0/g, ' ').replace(/[\t\r\n]+/g, '').replace(/\s+$/, '');
    tds.forEach((td, n) => {
      const t = td.closest('table'); if (prevTable && t !== prevTable) gap(); prevTable = t;
      let s = txt(td);
      if (td.querySelector('.titLine')) { gap(); out.push(s.trim()); return; }
      if (!s.trim()) return; // an empty spacer row is not a gap between verses
      // Hebrew songs: the chord row is written left to right above a right-to-left lyric, so the order flips
      const nx = tds[n + 1];
      // the chord cell is right-aligned, so its trailing spaces set where each chord sits
      if (isCh(td) && !/chords_en/.test(td.getAttribute('class') || '') && nx && isSo(nx) && !nx.querySelector('.titLine')) s = rtlChordRow(s, txt(nx), td.textContent.replace(/ /g, ' ').replace(/[\t\r\n]+/g, '').length);
      out.push(s);
    });
    if (!out.some(l => l.trim())) return null;
    const tl = textMeta(doc);
    return { text: out.join('\n'), capo: findCapo(tl), origChords: null, meta: detectMeta(tl), site: 'Tab4U' };
  }
  function fromHtml(html) {
    if (!html || typeof DOMParser === 'undefined') return null;
    let doc; try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { return null; }
    const cls = n => (n.getAttribute && n.getAttribute('class')) || '';
    const byClass = fromNagnuState(html, doc) || fromNagnuClasses(doc) || fromNeginaClasses(doc) || fromTab4uRows(doc);
    if (byClass) return byClass;
    const lineEls = findLines(doc);
    if (!lineEls.length) return null;
    const allText = doc.body ? doc.body.textContent : '';
    const out = [];
    const capo = findCapo(allText.split(/\n/));
    const om = allText.match(/אקורדים בשיר\s*:?\s*([A-G][^\n]*?)(?=\s*(?:הסר|\n|$))/);
    const origChords = om ? om[1].split(/[,\s]+/).filter(isChordToken) : null;
    let prevBlock = null, prevGap = null;
    lineEls.forEach(line => {
      const block = line.parentElement;
      let label = null;
      if (block && block !== prevBlock) for (const sib of block.children) { if (sib === line) break; if (SECTION.test(sib.textContent.trim())) label = sib; }
      if (label && out.length) out.push('');
      prevBlock = block;
      const gapEl = line.closest && line.closest('[class*="Gap"]');
      if (gapEl && gapEl !== prevGap && out.length && out[out.length - 1] !== '') out.push('');
      prevGap = gapEl;
      const cells = [...line.children];
      const words = [];
      cells.forEach(cell => {
        if (!isCell(cell) && isGroup(cell)) {
          const parts = [...cell.children].map(pc => {
            const k = [...pc.children];
            return { t: k[k.length - 1].textContent.trim(), ch: k.slice(0, -1).map(x => x.textContent).join(' ').split(/\s+/).filter(t => t && isChordToken(t)) };
          });
          const w = parts.map(pt => pt.t).join('');
          if (w) words.push({ w, ch: parts[0].ch, parts });
          else { const chs = parts.flatMap(pt => pt.ch); if (chs.length) { if (words.length) words[words.length - 1].tail = (words[words.length - 1].tail || []).concat(chs); else words.push({ w: '', ch: chs, bare: true }); } }
          return;
        }
        const parts = [...cell.children];
        const wEl = parts.length >= 2 ? parts[parts.length - 1] : null;
        const chordText = parts.slice(0, -1).map(x => x.textContent).join(' ');
        const chords = chordText.split(/\s+/).filter(t => t && isChordToken(t));
        let w = (wEl ? wEl.textContent : cell.textContent).trim();
        if (/^\d{1,2}\s*fr$/i.test(w)) w = ''; // fret number of a chord diagram
        if (w) words.push({ w, ch: chords });
        else if (chords.length) {
          if (words.length) words[words.length - 1].tail = (words[words.length - 1].tail || []).concat(chords);
          else words.push({ w: '', ch: chords, bare: true });
        }
      });
      const text = cells.map(c => c.textContent.trim()).join(' ');
      words.forEach(o => { if (/^[|\s]+$/.test(o.w)) o.w = ''; });
      if (!words.some(o => o.w) && !/\|/.test(text) && !out.some(l => /\p{L}{2,}/u.test(l) && !isChordLine(l))) return; // chord list above the song
      if (!words.some(o => o.w) && words.some(o => o.ch.length || (o.tail || []).length)) {
        const row = words.flatMap(o => o.ch.concat(o.tail || []));
        out.push((/\|/.test(text) ? '| ' : '') + row.join(' | ') + (/\|/.test(text) ? ' |' : ''));
        return;
      }
      if (!words.length) { if (/\|/.test(text)) return; return; }
      out.push(...wordsToLines(words.filter(o => o.w || o.ch.length)));
    });
    // chord diagrams above the song: chord-only lines (no "|") before the first lyric line
    const firstLyric = out.findIndex(l => l.trim() && !isChordLine(l) && /\p{L}{2,}/u.test(l));
    if (firstLyric > 0) for (let i = firstLyric - 2; i >= 0; i--) { // firstLyric-1 is that lyric's own chord line
      if (out[i].trim() && !/^\s*\|/.test(out[i]) && isChordLine(out[i])) out.splice(i, 1);
    }
    if (!out.some(l => l.trim())) return null;
    const tl = []; if (doc.body) { const tw = doc.createTreeWalker(doc.body, 4); let n; while ((n = tw.nextNode())) { const t = n.textContent.trim(); if (t) tl.push(t); } }
    const meta = detectMeta(tl);
    return { text: out.join('\n'), capo, origChords, meta };
  }

  /* GuitarTuna and similar: each line is its chords one per line, then the lyric with "(A minor)" / "(E7)" marks where each chord falls */
  const MARK = /\(\s*([A-G](?:#|b|♯|♭)?\s+(?:major|minor)|[A-G][^\s()]{0,9})\s*\)/g;
  function isMark(inner) { inner = inner.trim(); return /^[A-G](?:#|b|♯|♭)?\s+(?:major|minor)$/.test(inner) || isChordToken(inner); }
  /* "(B flat major)" / "(F sharp minor)" spelled out: write them as "(Bb major)" / "(F# minor)" */
  function namedMarks(t) { return String(t || '').replace(/\(\s*([A-G])\s*(?:(flat|sharp)\s*)?(major|minor)\s*\)/gi, (m, n, fs, q) => '(' + n.toUpperCase() + (fs ? (/^f/i.test(fs) ? 'b' : '#') : '') + ' ' + q.toLowerCase() + ')'); }
  /* chord names written inside the lyric: removed, the chords stay above the words */
  const NAMED = /\s?\(\s*[A-G](?:#|b|♯|♭)?\s*(?:(?:flat|sharp)\s*)?(?:major|minor)\s*\)/gi;
  function dropNamed(t) { return String(t || '').replace(NAMED, ''); }
  function fromMarkers(raw) {
    raw = namedMarks(raw);
    // keep spaces at the end of a row: they tell where a word ends
    const lines = String(raw || '').replace(/\u00a0/g, ' ').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\t/g, '    ').split(/\r?\n/);
    let marks = 0; lines.forEach(l => { let m; MARK.lastIndex = 0; while ((m = MARK.exec(l))) if (isMark(m[1])) marks++; });
    const named = (String(raw).match(/\([A-G](?:#|b)? (?:major|minor)\)/g) || []).length;
    if (marks < 6 || named < 2) return null;
    const firstSec = lines.findIndex(l => SECTION.test(l.trim()));
    // the lyric of a line comes on one row with its marks (a copy from the computer), or a row per piece (some phones)
    const inline = lines.filter(l => { MARK.lastIndex = 0; return MARK.test(l) && /\p{L}{2,}/u.test(l.replace(MARK, '')); }).length >= 3;
    const ends = inline || lines.some(l => / $/.test(l) && /\p{L}/u.test(l));
    const out = []; let Q = [], lyric = '', chords = [], used = false, afterMark = false;
    const flush = () => {
      Q.forEach(c => chords.push({ c, at: lyric.length })); Q = [];
      const ly = lyric.replace(/\s+/g, ' ').trim();
      if (chords.length && !ly) out.push('| ' + chords.map(c => c.c).join(' | ') + ' |');
      else if (chords.length) {
        // positions measured on the raw text: map them onto the tidied text
        const lead = lyric.length - lyric.replace(/^\s+/, '').length;
        let cl = '';
        chords.forEach(c => {
          const before = lyric.slice(0, c.at).replace(/\s+/g, ' ').replace(/^\s+/, '');
          let col = Math.min(before.length, ly.length);
          if (lead && c.at <= lead) col = 0;
          col = Math.max(col, cl.length ? cl.length + 1 : 0);
          cl = cl.padEnd(col, ' ') + c.c;
        });
        out.push(cl, ly);
      }
      lyric = ''; chords = []; used = false; afterMark = false;
    };
    for (let i = firstSec >= 0 ? firstSec : 0; i < lines.length; i++) {
      const l = lines[i], t = l.trim();
      if (!t) continue;
      if (SECTION.test(t)) { flush(); Q = []; if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
      if (!/[()]/.test(t) && isChordLine(t)) { if (used || lyric.trim()) flush(); chordTokens(t).forEach(k => { if (!SEP.test(k.text)) Q.push(k.text); }); continue; }
      // lyric piece(s) with marks
      let pos = 0, m, anyMark = false; MARK.lastIndex = 0;
      const piece = s => { if (!s) return; if (!ends && lyric && !/\s$/.test(lyric)) lyric += ' '; lyric += s; };
      while ((m = MARK.exec(l))) {
        if (!isMark(m[1])) continue;
        piece(l.slice(pos, m.index)); pos = m.index + m[0].length; anyMark = true;
        const c = Q.shift(); if (c) chords.push({ c, at: lyric.length });
        used = true; afterMark = true;
      }
      const rest = l.slice(pos);
      // text with no chords around it (ads, buttons): not right after a mark, and no chord waiting for it
      if (!anyMark && !afterMark && !(Q.length && !used)) continue;
      piece(rest); afterMark = anyMark && !rest.trim();
      if (inline && anyMark) flush();
    }
    flush();
    while (out.length && out[out.length - 1] === '') out.pop();
    if (out.filter(x => x && !/^\|/.test(x)).length < 4) return null;
    const meta = detectMeta(lines);
    if (meta) {
      meta.artist = (meta.artist || '').replace(/\s*\((?:official|simplified|easy)[^)]*\)\s*$/i, '').trim();
      if (meta.title === meta.title.toUpperCase() && /[A-Z]{2}/.test(meta.title)) meta.title = meta.title.toLowerCase().replace(/(^|\s)\S/g, x => x.toUpperCase());
    }
    return { text: out.join('\n'), capo: findCapo(lines), origChords: null, meta, site: /guitartuna/i.test(raw) || named ? 'GuitarTuna' : '' };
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
      if (e.lyric && !hasChords(e) && e.lyric.trim().split(/\s+/).length >= 3 && lettersOnly(e.lyric).length >= 8) {
        const src = byText.get(lettersOnly(e.lyric));
        if (src) e.chords = src.chords.map(c => ({ c: c.c, col: c.col, f: true }));
      }
    }));
    // rule 2: block with no chords at all copies a block of same shape
    const full = song.blocks.filter(b => { const l = lyricEntries(b); return l.length && l.every(hasChords) && !l.some(e => e.chords.some(c => c.f)); });
    song.blocks.forEach(b => {
      const ly = lyricEntries(b);
      if (ly.length < 2 || ly.some(hasChords)) return;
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
    // rule 3: lines still without chords take them from the same line in a matching block (shared lines first), or a line they start like
    const scaled = (s, e) => {
      const sLen = Math.max(s.lyric.length, 1), tLen = e.lyric.length; let last = -2;
      return s.chords.map(c => { let col = snapToWord(e.lyric, Math.round(c.col * tLen / sLen)); if (col <= last) col = last + 1; last = col; return { c: c.c, col, f: true }; });
    };
    const fullB = song.blocks.filter(b => { const l = lyricEntries(b); return l.length && l.every(hasChords); });
    song.blocks.forEach(b => {
      const ly = lyricEntries(b);
      if (!ly.some(e => !hasChords(e))) return;
      ly.forEach(e => {
        if (hasChords(e)) return;
        const k = lettersOnly(e.lyric); if (k.length < 4) return;
        const src = all.find(x => lettersOnly(x.lyric).startsWith(k) || k.startsWith(lettersOnly(x.lyric)) && lettersOnly(x.lyric).length >= 8);
        if (src) e.chords = src.chords.filter(c => c.col < e.lyric.length + 2).map(c => ({ c: c.c, col: Math.min(c.col, Math.max(0, e.lyric.length - 1)), f: true }));
      });
      if (!ly.some(e => !hasChords(e))) return;
      const keys = ly.map(e => lettersOnly(e.lyric));
      let best = null, bs = -Infinity;
      fullB.forEach(sb => {
        if (sb === b) return;
        const sl = lyricEntries(sb);
        let sc = 0; keys.forEach((k, n) => { if (sl[n] && lettersOnly(sl[n].lyric) === k) sc++; });
        const score = sc * 100 - Math.abs(sl.length - ly.length);
        if (score > bs) { bs = score; best = sb; }
      });
      if (!best) return;
      const sl = lyricEntries(best);
      ly.forEach((e, n) => { if (!hasChords(e)) e.chords = scaled(sl[n % sl.length], e); });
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
  function toText(song, steps, visual) {
    const flat = usesFlats(song);
    return song.blocks.map(b => b.map(e => {
      const chords = e.chords.map(c => ({ c: transposeChord(c.c, steps || 0, flat), col: c.col }));
      if (e.row || e.lyric === null) return chords.map(c => c.c).join('   ');
      if (!chords.length) return e.lyric;
      // for Notes: a Hebrew line reads right to left, so its chord row is written in screen order and kept on the right
      if (visual && isHebLine(e.lyric)) {
        const L = e.lyric.length; let row = '';
        chords.map(c => ({ c: c.c, p: Math.max(0, L - c.col - c.c.length) })).sort((a, b) => a.p - b.p)
          .forEach(o => { const p = Math.max(o.p, row.length ? row.length + 1 : 0); row = row.padEnd(p, ' ') + o.c; });
        return '\u200f\u2066' + row.padEnd(L, ' ') + '\u2069\n' + e.lyric;
      }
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

  function isWordPerLine(song) {
    const ly = []; song.blocks.forEach(b => b.forEach(e => { if (e.lyric) ly.push(e); }));
    return ly.length >= 20 && ly.filter(e => !/\s/.test(e.lyric.trim())).length / ly.length > 0.7;
  }
  function repair(song) {
    const out = []; let started = false;
    song.blocks.forEach(b => { b.forEach(e => {
      if (!started && (e.row || !e.lyric)) return; started = true;
      e.chords.filter(c => !c.f).forEach(c => out.push(c.c));
      if (e.lyric) out.push(e.lyric.trim()); else if (e.row && !e.chords.length) out.push('|');
    }); });
    const s2 = clean(out.join('\n'), { capo: song.capo || null });
    return s2.blocks.length ? s2 : song;
  }


  /* polish: no single word or single chord alone on a line, no labels or chord text left as lyrics (keeps all lyrics and chords) */
  const LABEL_LINE = /נגן טאב|^(סולו|מעבר|בסיום|סיום|פתיחה)[^:]{0,20}:\s*$|^מעבר\s*\d*\s*x\s*\d*$|^repeat\s+(chorus|verse|bridge)\b.*$|^\(?(fade|fade out)\)?$/i;
  function isRowE(e) { return e.row || e.lyric === null; }
  function chordsOf(text) { return chordTokens(text).filter(t => !SEP.test(t.text) && !(LABEL.test(t.text) && !isChordToken(t.text))).map(t => ({ c: t.text, col: t.col })); }
  function tailCol(e) { let col = (e.lyric || '').replace(/\s+$/, '').length + 1; e.chords.forEach(c => { col = Math.max(col, c.col + c.c.length + 1); }); return col; }
  /* two lyrics sung together, side by side on one line (e.g. Portuguese | English): a wide gap splits them */
  const DUO = /\S( {6,})(?=\S)/;
  function isDuo(e) { return !!(e && !isRowE(e) && e.lyric && DUO.test(e.lyric.replace(/^\s+/, ''))); }
  function splitDuo(e) {
    const m = DUO.exec(e.lyric); if (!m) return null;
    const lEnd = m.index + 1, rStart = lEnd + m[1].length, mid = (lEnd + rStart) / 2;
    const L = { lyric: e.lyric.slice(0, lEnd), chords: [] }, R = { lyric: e.lyric.slice(rStart), chords: [] };
    (e.chords || []).forEach(c => { if (c.col < mid) L.chords.push(Object.assign({}, c)); else R.chords.push(Object.assign({}, c, { col: Math.max(0, c.col - rStart) })); });
    return [L, R];
  }
  /* saved songs where an older version glued the next line onto the end of a side-by-side line: put it back on its own line */
  function fixDuo(song) {
    let hit = false;
    const blocks = song.blocks.map(b => {
      const out = [];
      b.forEach((e, i) => {
        if (!isDuo(e) || i !== b.length - 1 || !isDuo(b[i - 1])) { out.push(e); return; }
        const m = DUO.exec(e.lyric), rStart = m.index + 1 + m[1].length, right = e.lyric.slice(rStart);
        const sp = right.lastIndexOf(' '); if (sp < 1) { out.push(e); return; }
        const wStart = rStart + sp + 1, inW = (e.chords || []).filter(c => c.col >= wStart);
        if (inW.length !== 1 || inW[0].col === wStart) { out.push(e); return; }
        hit = true;
        out.push({ lyric: e.lyric.slice(0, rStart + sp), chords: e.chords.filter(c => c.col < wStart) });
        out.push({ lyric: e.lyric.slice(wStart), chords: [Object.assign({}, inW[0], { col: inW[0].col - wStart })] });
      });
      return out;
    });
    return hit ? Object.assign({}, song, { blocks }) : null;
  }
  function joinLines(a, b) { // b goes after a on the same line
    const al = a.lyric.replace(/\s+$/, ''), off = al.length + 1;
    let last = -1; const ch = a.chords.slice();
    ch.forEach(c => { last = Math.max(last, c.col + c.c.length); });
    b.chords.forEach(c => { let col = c.col + off; if (col <= last) col = last + 1; ch.push(Object.assign({}, c, { col })); last = col + c.c.length; });
    return { chords: ch, lyric: al + ' ' + b.lyric.trim() };
  }
  function polish(song) {
    let blocks = song.blocks.map(b => b.map(e => Object.assign({}, e, { chords: (e.chords || []).map(c => Object.assign({}, c)) })));
    // 1. labels out, chord text written as a lyric becomes chords
    blocks = blocks.map(b => {
      const out = [];
      for (let i = 0; i < b.length; i++) {
        const e = b[i];
        if (isRowE(e) || !e.lyric) { out.push(e); continue; }
        let t = e.lyric.replace(/\s*\((fade|fade out)\)\s*$/i, '').replace(/\s+$/, '');
        if (!t.trim() || LABEL_LINE.test(t.trim()) || isNote(t) || SECTION.test(t.trim()) || BRACKET.test(t.trim()) || isTabLine(t.trim())) continue;
        if (isChordLine(t)) {
          const ch = chordsOf(t), nx = b[i + 1];
          if (!ch.length) continue;
          if (nx && !isRowE(nx) && nx.lyric && !nx.chords.length && !isChordLine(nx.lyric)) {
            const lead = Math.min(leadSpaces(t), leadSpaces(nx.lyric));
            out.push({ chords: ch.map(c => ({ c: c.c, col: Math.max(0, c.col - lead) })), lyric: nx.lyric.slice(lead).replace(/\s+$/, '') }); i++;
          } else out.push({ chords: ch.map((c, n) => ({ c: c.c, col: n })), lyric: null, row: true });
          continue;
        }
        e.lyric = e.chords.length ? t : t.trim();
        out.push(e);
      }
      return out;
    }).filter(b => b.length);
    // 2. a block that is only chord rows joins the chord-row block right before it
    const merged = [];
    blocks.forEach(b => {
      const prev = merged[merged.length - 1];
      if (prev && b.every(isRowE) && prev.every(isRowE) && (b.some(e => e.chords.length === 1) || prev.some(e => e.chords.length === 1))) prev.push(...b);
      else merged.push(b);
    });
    blocks = merged;
    // 3. single chords alone: into the row next to them, else after the line above, else before the line below
    blocks = blocks.map(b => {
      let changed = true;
      while (changed) {
        changed = false;
        for (let i = 0; i < b.length; i++) {
          const e = b[i]; if (!isRowE(e) || e.chords.length !== 1) continue;
          const p = b[i - 1], n = b[i + 1];
          if (p && isRowE(p)) { p.chords.push({ c: e.chords[0].c, col: p.chords.length, f: e.chords[0].f }); b.splice(i, 1); changed = true; break; }
          if (n && isRowE(n) && n.chords.length < 8) { n.chords.unshift({ c: e.chords[0].c, col: 0, f: e.chords[0].f }); n.chords.forEach((c, k) => c.col = k); b.splice(i, 1); changed = true; break; }
          if (p && p.lyric) { p.chords.push({ c: e.chords[0].c, col: tailCol(p), f: e.chords[0].f }); b.splice(i, 1); changed = true; break; }
          if (n && n.lyric && !n.chords.some(c => c.col < e.chords[0].c.length + 1)) { n.chords.unshift({ c: e.chords[0].c, col: 0, f: e.chords[0].f }); b.splice(i, 1); changed = true; break; }
        }
      }
      return b;
    });
    // a block that is one single chord: goes to the end of the block above
    const b2 = [];
    blocks.forEach(b => {
      const prev = b2[b2.length - 1];
      if (prev && b.length === 1 && isRowE(b[0]) && b[0].chords.length === 1) {
        const last = prev[prev.length - 1];
        if (isRowE(last)) last.chords.push({ c: b[0].chords[0].c, col: last.chords.length }); else last.chords.push({ c: b[0].chords[0].c, col: tailCol(last) });
        return;
      }
      b2.push(b);
    });
    blocks = b2;
    // 4. a single word alone: joins the line above (or the line below when it's first)
    blocks = blocks.map(b => {
      for (let i = 0; i < b.length; i++) {
        const e = b[i];
        if (isRowE(e) || !e.lyric || /\s/.test(e.lyric.trim())) continue;
        const p = b[i - 1], n = b[i + 1];
        if (isDuo(p)) continue;
        if (p && !isRowE(p) && p.lyric) { b[i - 1] = joinLines(p, e); b.splice(i, 1); i -= 2; if (i < -1) i = -1; continue; }
        if (n && !isRowE(n) && n.lyric) { b[i] = joinLines(e, n); b.splice(i + 1, 1); i--; continue; }
      }
      return b;
    });
    // a short piece (1-2 words) with no chords right after a line with chords belongs to that line
    blocks = blocks.map(b => {
      for (let i = 1; i < b.length; i++) {
        const e = b[i], p = b[i - 1];
        if (isRowE(e) || !e.lyric || e.chords.length || e.lyric.trim().split(/\s+/).length > 2 || isRowE(p) || !p.lyric || !p.chords.length || isDuo(p)) continue;
        b[i - 1] = joinLines(p, e); b.splice(i, 1); i--;
      }
      return b;
    });
    // a word whose line above is a chord row: the row's chords go after the line before it, then the word joins it
    blocks = blocks.map(b => {
      for (let i = 2; i < b.length; i++) {
        const e = b[i], r = b[i - 1], p = b[i - 2];
        if (isRowE(e) || !e.lyric || /\s/.test(e.lyric.trim()) || !isRowE(r) || isRowE(p) || !p.lyric || isDuo(p)) continue;
        r.chords.forEach(c => p.chords.push({ c: c.c, col: tailCol(p), f: c.f }));
        b[i - 2] = joinLines(p, e); b.splice(i - 1, 2); i -= 2;
      }
      return b;
    });
    // a block that is one word alone: sung over the chord row above it, or joins the last line above
    const single = b => b.length === 1 && !isRowE(b[0]) && b[0].lyric && !/\s/.test(b[0].lyric.trim());
    const b3 = [];
    blocks.forEach(b => {
      if (single(b) && b3.length) {
        const prev = b3[b3.length - 1], last = prev[prev.length - 1];
        if (isRowE(last)) {
          let col = 0; const ch = b[0].chords.slice();
          last.chords.forEach(c => { ch.push({ c: c.c, col, f: c.f }); col += c.c.length + 1; });
          prev[prev.length - 1] = { chords: ch.sort((x, y) => x.col - y.col), lyric: b[0].lyric.trim() };
        } else if (isDuo(last)) { b3.push(b); return; } else prev[prev.length - 1] = joinLines(last, b[0]);
        while (b3.length > 1 && single(b3[b3.length - 1])) {
          const pb = b3[b3.length - 2], pl = pb[pb.length - 1];
          if (isRowE(pl) || !pl.lyric) break;
          pb[pb.length - 1] = joinLines(pl, b3.pop()[0]);
        }
        return;
      }
      b3.push(b);
    });
    blocks = b3;
    blocks.forEach(b => b.forEach(e => { if (e.lyric) e.lyric = e.lyric.replace(/\.{4,}/g, '...'); }));
    song.blocks = blocks.filter(b => b.length);
    return song;
  }

  /* tidy a saved song: drop guitar-tab lines, notes and labels that older versions kept (only removes, never changes chords) */
  function isTabLine(t) { return /^[a-gA-G]\s*\|[-\d|hpbrsx\/\\~().*\s]*$/.test(t) && /-{3,}/.test(t); }
  function isNoteLine(t) { return /^(note|notes|הערה)\s*:/i.test(t) || /https?:|www\.|©/i.test(t) || BRACKET.test(t); }
  function tidy(song) {
    let changed = false;
    const blocks = [];
    song.blocks.forEach(b => {
      let dropped = false, heavy = false;
      const keep = b.filter(e => {
        const t = e.lyric ? e.lyric.trim() : '';
        if (t && (isTabLine(t) || isNoteLine(t))) { dropped = true; if (!BRACKET.test(t)) heavy = true; return false; }
        return true;
      });
      if (dropped) changed = true;
      dropped = heavy; // a removed label alone doesn't make the rest of the block suspect
      // a block that held tab or notes and has no chords left is all explanation: drop it
      if (dropped && !keep.some(e => e.chords.some(c => !c.f) && (e.lyric || e.row))) return;
      // chord-diagram names (Em* Cmaj7*) on a row of their own above the tab
      if (dropped && keep.length && keep.every(e => !e.lyric && e.chords.every(c => /\*$/.test(c.c)))) return;
      if (keep.length) blocks.push(keep);
    });
    if (!changed) return null;
    return Object.assign({}, song, { blocks });
  }

  /* saved songs: take out performance-note lines; chords that sat over them stay as a chord row */
  function dropNotes(song) {
    if (!song || !song.blocks) return null;
    let hit = false;
    const blocks = song.blocks.map(b => {
      const out = [];
      b.forEach(e => {
        if (!e.lyric || e.row || !isNote(e.lyric)) { out.push(e); return; }
        hit = true;
        const ch = (e.chords || []).filter(c => !c.f).slice().sort((x, y) => x.col - y.col);
        if (ch.length) out.push({ chords: ch.map((c, n) => ({ c: c.c, col: n })), lyric: null, row: true });
      });
      return out;
    }).filter(b => b.length);
    return hit ? Object.assign({}, song, { blocks }) : null;
  }

  /* rebuild a saved song's lines from a known layout (words per line; "+" = chords after the last word belong to this line; "b" = gap) */
  function songTokens(song) {
    const out = [];
    song.blocks.forEach(b => b.forEach(e => {
      const ch = e.chords.filter(c => !c.f).slice().sort((x, y) => x.col - y.col);
      if (e.row || e.lyric === null) { out.push({ row: ch.map(c => c.c) }); return; }
      const ws = []; const re = /\S+/g; let m; while ((m = re.exec(e.lyric))) ws.push({ w: m[0], col: m.index });
      let k = 0;
      ws.forEach((w, i) => {
        const endCol = i + 1 < ws.length ? ws[i + 1].col : w.col + w.w.length;
        while (k < ch.length && ch[k].col < endCol) out.push({ c: ch[k++].c });
        out.push({ w: w.w });
      });
      while (k < ch.length) out.push({ c: ch[k++].c });
    }));
    // "|" words and the chords around them form instrumental rows
    const res = [];
    for (let i = 0; i < out.length; i++) {
      const t = out[i];
      if (t.w && /^\|+$/.test(t.w)) {
        const row = []; let j = i;
        while (j < out.length && (out[j].c || (out[j].w && /^\|+$/.test(out[j].w)))) { if (out[j].c) row.push(out[j].c); j++; }
        while (res.length && res[res.length - 1].c) row.unshift(res.pop().c);
        res.push({ row }); i = j - 1; continue;
      }
      if (t.row && res.length && res[res.length - 1].row) { res[res.length - 1].row.push(...t.row); continue; }
      res.push(t);
    }
    // a chord stuck on the first word right after an instrumental row belongs to the row
    for (let i = 1; i + 2 < res.length; i++) {
      if (res[i - 1].row && res[i].c) { res[i - 1].row.push(res[i].c); res.splice(i, 1); i--; }
    }
    return res;
  }
  function relayout(song, start, layout) {
    const toks = songTokens(song);
    const norm2 = w => lettersOnly(w);
    let si = toks.findIndex((t, i) => t.w && norm2(t.w) === norm2(start[0]) && start.slice(1).every((s2, n) => { const nx = toks.slice(i + 1).filter(x => x.w)[n]; return nx && norm2(nx.w) === norm2(s2); }));
    if (si === -1) return null;
    while (si > 0 && toks[si - 1].c) si--;
    let i = si; const out = [];
    const take = n => {
      const line = []; let pend = [];
      while (line.length < n && i < toks.length) {
        const t = toks[i++];
        if (t.row) { if (t.row.length) out.push('| ' + t.row.join(' | ') + ' |'); continue; }
        if (t.c) { pend.push(t.c); continue; }
        line.push({ w: t.w, ch: pend }); pend = [];
      }
      return line;
    };
    for (const item of layout.split(',')) {
      if (item === 'b') { out.push(''); continue; }
      const line = take(parseInt(item, 10));
      if (!line.length) break;
      if (item.endsWith('+')) { const tail = []; while (i < toks.length && toks[i].c) tail.push(toks[i++].c); if (tail.length) line[line.length - 1].tail = tail; }
      out.push(...wordsToLines(line));
    }
    // anything left after the known layout
    const rest = []; let pend = [];
    const flushRest = () => { if (rest.length) { out.push(''); splitWords(rest.splice(0)).forEach(seg => out.push(...wordsToLines(seg))); } };
    while (i < toks.length) {
      const t = toks[i++];
      if (t.row) { flushRest(); if (t.row.length) out.push('| ' + t.row.join(' | ') + ' |'); continue; }
      if (t.c) { pend.push(t.c); continue; }
      rest.push({ w: t.w, ch: pend }); pend = [];
    }
    if (pend.length && rest.length) rest[rest.length - 1].tail = pend;
    flushRest();
    const s2 = clean(out.join('\n'), { capo: song.capo || null });
    return s2.blocks.length ? s2 : null;
  }

  /* rebuild with a full map: lines of "N" (plain words), "Chord" (chord on the next word), "Chord>" (chord after the last word), "|A B" rows, "" gaps */
  function applyMap(song, start, map) {
    const words = songTokens(song).filter(t => t.w && !/^\|+$/.test(t.w)).map(t => t.w);
    const n2 = w => lettersOnly(w);
    const si = words.findIndex((w, i) => start.every((s2, k) => words[i + k] && n2(words[i + k]) === n2(s2)));
    if (si === -1) return null;
    let i = si; const out = [];
    for (const ln of map.split(';')) {
      if (!ln) { out.push(''); continue; }
      if (ln[0] === '|') { out.push('| ' + ln.slice(1).split(' ').join(' | ') + ' |'); continue; }
      const line = [];
      for (const it of ln.split(' ')) {
        if (/^\d+$/.test(it)) { for (let k = 0; k < +it && i < words.length; k++) line.push({ w: words[i++], ch: [] }); }
        else if (it.endsWith('>')) { if (line.length) line[line.length - 1].tail = (line[line.length - 1].tail || []).concat(it.slice(0, -1).split('+')); }
        else if (i < words.length) line.push({ w: words[i++], ch: it.split('+') });
      }
      if (!line.length) break;
      out.push(...wordsToLines(line));
    }
    if (i < words.length) { out.push(''); for (let k = i; k < words.length; k += 6) out.push(words.slice(k, k + 6).join(' ')); }
    const s2 = clean(out.join('\n'), { capo: song.capo || null });
    return s2.blocks.length ? s2 : null;
  }

  /* a saved song with "(B flat major)" left in its lyrics: take them out and move the chords with the words */
  function dropNamedSong(song) {
    if (!song || !song.blocks) return null;
    let hit = false;
    const blocks = song.blocks.map(b => b.map(e => {
      if (!e.lyric || !(NAMED.lastIndex = 0, NAMED.test(e.lyric))) return e;
      hit = true; NAMED.lastIndex = 0;
      const map = []; let out = '', m, pos = 0;
      const keep = (from, to) => { for (let i = from; i < to; i++) { map[i] = out.length; out += e.lyric[i]; } };
      while ((m = NAMED.exec(e.lyric))) { keep(pos, m.index); for (let i = m.index; i < m.index + m[0].length; i++) map[i] = out.length; pos = m.index + m[0].length; }
      keep(pos, e.lyric.length);
      const lead = out.length - out.replace(/^\s+/, '').length;
      const lyric = out.replace(/\s{2,}/g, ' ').trim();
      const at = c => Math.max(0, Math.min((c >= e.lyric.length ? out.length + (c - e.lyric.length) : map[c]) - lead, Math.max(lyric.length, 0) + 6));
      let last = -2;
      const chords = (e.chords || []).map(c => { let col = at(c.col); if (col < last + 2) col = last + 2; last = col + String(c.c).length - 1; return Object.assign({}, c, { col }); });
      return Object.assign({}, e, { lyric, chords });
    }));
    return hit ? Object.assign({}, song, { blocks }) : null;
  }
  const api = { isDuo, splitDuo, fixDuo, flipRtlText, flipSavedRtl, isNote, dropNotes, dropNamed, dropNamedSong, fromMarkers, tidy, polish, fill, detectMeta: (t) => detectMeta(norm(t || '').split(/\r?\n/).map(norm)), clean, isWordPerLine, repair, relayout, applyMap, fromHtml, findCapo, toText, transposeChord, usesFlats, stats, isChordLine, isJunk, lettersOnly };
  if (typeof module !== 'undefined') module.exports = api; else root.CapoEngine = api;
})(this);
