/* Markdown editing on plain text. Pure functions: (value, start, end) in, one edit out:
   { from, to, text, s, e } = replace from..to with text, then select s..e. */
const bol = (v, i) => v.lastIndexOf('\n', i - 1) + 1;
const eol = (v, i) => { const n = v.indexOf('\n', i); return n < 0 ? v.length : n; };
const LIST = /^(\s*)([-*+] \[[ xX]\] |[-*+] |\d+[.)] )/;

export const inFence = (v, i) => (v.slice(0, bol(v, i)).match(/^ {0,3}(```|~~~)/gm) || []).length % 2 === 1;

/* ---- inline marks ---- */
const SPAN = {
  bold: [/(?<!\*)(\*{2,3})(?![*\s])(.+?)(?<![*\s])\1(?!\*)/g, /(?<![_\w])(__)(?![_\s])(.+?)(?<![_\s])\1(?![_\w])/g],
  italic: [/(?<!\*)(\*{3}|\*)(?![*\s])([^*]+?)(?<![*\s])\1(?!\*)/g, /(?<![_\w])(_)(?![_\s])([^_]+?)(?<![_\s])\1(?![_\w])/g],
  strike: [/(?<!~)(~~)(?![~\s])(.+?)(?<![~\s])\1(?!~)/g],
  code: [/(?<!`)(`)(?!`)([^`]+?)`(?!`)/g],
};
const MARK = { bold: '**', italic: '*', strike: '~~', code: '`' };
export function spanAt(v, kind, s, e) {
  const a = bol(v, s), line = v.slice(a, eol(v, s)); if (e > a + line.length) return null;
  for (const re of SPAN[kind]) for (const m of line.matchAll(re)) if (a + m.index <= s && e <= a + m.index + m[0].length) return { from: a + m.index, to: a + m.index + m[0].length, mark: m[1], inner: m[2] };
  return null;
}
export function inline(v, s, e, kind) {
  const mark = MARK[kind], hit = spanAt(v, kind, s, e);
  if (hit) { // take off this mark only: ***x*** keeps the other one
    const keep = hit.mark.length === 3 ? hit.mark.slice(mark.length) : '', cut = hit.mark.length - keep.length, len = hit.inner.length, lo = hit.from + keep.length;
    const map = i => Math.max(lo, Math.min(lo + len, i - cut));
    return { from: hit.from, to: hit.to, text: keep + hit.inner + keep, s: map(s), e: map(e) };
  }
  if (s === e) { while (s > 0 && /[\p{L}\p{N}]/u.test(v[s - 1])) s--; const at = e; while (e < v.length && /[\p{L}\p{N}]/u.test(v[e])) e++;
    if (s === e) return { from: s, to: e, text: mark + mark, s: s + mark.length, e: s + mark.length };
    return { from: s, to: e, text: mark + v.slice(s, e) + mark, s: at + mark.length, e: at + mark.length }; }
  // each line on its own: emphasis cannot cross a paragraph, and list markers stay outside
  const text = v.slice(s, e).split('\n').map((l, i) => { const m = (i || s === bol(v, s) ? /^(\s*(?:>\s?)*(?:#{1,6} |[-*+] (?:\[[ xX]\] )?|\d+[.)] )?)(.*?)(\s*)$/ : /^(\s*)(.*?)(\s*)$/).exec(l); return m[2] ? m[1] + mark + m[2] + mark + m[3] : l; }).join('\n');
  return { from: s, to: e, text, s, e: s + text.length };
}

/* ---- whole lines ---- */
function lines(v, s, e, fn) {
  if (e > s && v[e - 1] === '\n') e--;
  const from = bol(v, s), to = eol(v, e), old = v.slice(from, to).split('\n'), one = old.length === 1;
  const text = fn(old, one).join('\n');
  return s === e ? (p => ({ from, to, text, s: p, e: p }))(Math.max(from, from + text.length - (to - s))) : { from, to, text, s: from, e: from + text.length };
}
export const heading = (v, s, e, n) => lines(v, s, e, ls => { const p = n ? '#'.repeat(n) + ' ' : '', on = n && ls.some(l => l.trim()) && ls.every(l => !l.trim() || l.startsWith(p));
  return ls.map((l, i) => !l.trim() && ls.length > 1 ? l : (on ? '' : p) + l.replace(/^\s{0,3}#{1,6}\s+/, '').replace(n ? LIST : /^$/, '')); });
const KIND = { ul: /^\s*[-*+] (?!\[[ xX]\] )/, ol: /^\s*\d+[.)] /, task: /^\s*[-*+] \[[ xX]\] / };
export const list = (v, s, e, kind) => lines(v, s, e, (ls, one) => {
  const full = ls.filter(l => l.trim()), on = full.length > 0 && full.every(l => KIND[kind].test(l)); let n = 0;
  return ls.map(l => { if (!l.trim() && !one) return l; const m = LIST.exec(l), pad = m ? m[1] : /^\s*/.exec(l)[0], rest = (m ? l.slice(m[0].length) : l.slice(pad.length)).replace(/^#{1,6}\s+/, '');
    return pad + (on ? '' : kind === 'ol' ? `${++n}. ` : kind === 'task' ? '- [ ] ' : '- ') + rest; });
});
export const quote = (v, s, e) => lines(v, s, e, ls => { const on = ls.every(l => /^\s{0,3}>/.test(l)); return ls.map(l => on ? l.replace(/^\s{0,3}>\s?/, '') : l ? '> ' + l : '>'); });
export const indent = (v, s, e, out) => LIST.test(v.slice(bol(v, s), eol(v, s))) ? lines(v, s, e, ls => ls.map(l => out ? l.replace(/^ {1,3}/, '') : l.trim() ? (/^\s*\d/.test(l) ? '   ' : '  ') + l : l)) : null;

/* Enter inside a list or quote carries the marker on; on an empty item it steps out one level, and then ends the
   list with a blank line, without which Markdown would add the next text to the last item */
export function enter(v, s, e) {
  if (s !== e || inFence(v, s)) return null;
  const a = bol(v, s), line = v.slice(a, eol(v, s)), m = /^(\s*(?:>\s?)*)([-*+] (?:\[[ xX]\] )?|(\d+)([.)]) )?/.exec(line);
  if (!m[0].trim() || s < a + m[0].length) return null;
  if (!line.slice(m[0].length).trim()) { if (/^\s+/.test(line)) { const o = indent(v, s, s, true); if (o) return o; } return { from: a, to: a + line.length, text: '\n', s: a + 1, e: a + 1 }; }
  const next = '\n' + m[1] + (m[3] ? `${+m[3] + 1}${m[4]} ` : (m[2] || '').replace(/\[[xX]\]/, '[ ]'));
  return { from: s, to: s, text: next, s: s + next.length, e: s + next.length };
}

/* ---- blocks: always with a blank line on both sides ---- */
function block(v, s, e, text, selFrom, selLen) {
  const a = bol(v, s), empty = !v.slice(a, eol(v, s)).trim(), from = s !== e || empty ? a : eol(v, s), to = s !== e || empty ? eol(v, e) : from;
  const pre = v.slice(0, from), post = v.slice(to), x = !pre || pre.endsWith('\n\n') ? '' : pre.endsWith('\n') ? '\n' : '\n\n', y = !post ? '\n' : post.startsWith('\n\n') ? '' : post.startsWith('\n') ? (post.length === 1 ? '' : '\n') : '\n\n';
  const at = from + x.length + selFrom; return { from, to, text: x + text + y, s: at, e: at + selLen };
}
export function codeBlock(v, s, e) { const t = s === e ? '' : v.slice(bol(v, s), eol(v, e)); return block(v, s, e, '```\n' + t + '\n```', 4, t.length); }
export const rule = (v, s) => block(v, s, s, '---', 3, 0);
export function link(v, s, e, image) {
  const t = v.slice(s, e), b = image ? '!' : '', url = /^(https?:\/\/|mailto:)\S+$/.test(t), label = url ? '' : t.replace(/\n/g, ' '), href = url ? t : 'https://', text = `${b}[${label}](${href})`;
  const l = s + b.length + 1; return url || !label ? { from: s, to: e, text, s: l, e: l } : { from: s, to: e, text, s: l + label.length + 2, e: l + label.length + 2 + href.length };
}

/* ---- tables ---- */
const cells = l => { const t = l.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, ''); return t.split(/(?<!\\)\|/).map(c => c.trim()); };
const isRule = l => /\|/.test(l) && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(l);
function draw(rows, align, at, pos) {
  const n = align.length, w = Array.from({ length: n }, (_, c) => Math.max(3, ...rows.map(r => [...(r[c] || '')].length)));
  const pad = (t, c) => { const g = w[c] - [...t].length; return align[c] === 'right' ? ' '.repeat(g) + t : align[c] === 'center' ? ' '.repeat(g >> 1) + t + ' '.repeat(g - (g >> 1)) : t + ' '.repeat(g); };
  const out = rows.map(r => '| ' + w.map((_, c) => pad(r[c] || '', c)).join(' | ') + ' |');
  out.splice(1, 0, '| ' + w.map((x, c) => (align[c] === 'left' || align[c] === 'center' ? ':' : '-') + '-'.repeat(x - 2) + (align[c] === 'right' || align[c] === 'center' ? ':' : '-')).join(' | ') + ' |');
  // where the cell pos = [row, column] starts, and how long its text is
  const li = pos[0] ? pos[0] + 1 : 0, off = out.slice(0, li).reduce((a, l) => a + l.length + 1, 0) + 2 + w.slice(0, pos[1]).reduce((a, x) => a + x + 3, 0), t = rows[pos[0]][pos[1]] || '';
  const lead = t ? pad(t, pos[1]).indexOf(t) : 0; return { text: out.join('\n'), s: at + off + lead, e: at + off + lead + t.length };
}
export function tableAt(v, i) {
  if (inFence(v, i)) return null;
  let a = bol(v, i), b = eol(v, i); if (!v.slice(a, b).includes('|')) return null;
  while (a > 0) { const p = bol(v, a - 1); if (!v.slice(p, a - 1).includes('|')) break; a = p; }
  while (b < v.length) { const n = eol(v, b + 1); if (!v.slice(b + 1, n).includes('|')) break; b = n; }
  const ls = v.slice(a, b).split('\n'); if (ls.length < 2 || !isRule(ls[1])) return null;
  const align = cells(ls[1]).map(c => c.startsWith(':') ? (c.endsWith(':') && c.length > 1 ? 'center' : 'left') : c.endsWith(':') ? 'right' : null), rows = ls.filter((_, k) => k !== 1).map(cells);
  const li = v.slice(a, i).split('\n').length - 1, before = v.slice(bol(v, i), i).trimStart().replace(/^\|/, '');
  return { from: a, to: b, rows, align, row: li < 2 ? 0 : li - 1, col: Math.min(align.length - 1, (before.match(/(?<!\\)\|/g) || []).length) };
}
export const newTable = (v, s, cols = 3, body = 2) => { const rows = [Array.from({ length: cols }, (_, i) => `Column ${i + 1}`), ...Array.from({ length: body }, () => Array(cols).fill(''))], d = draw(rows, Array(cols).fill(null), 0, [0, 0]); return block(v, s, s, d.text, d.s, d.e - d.s); };
export function table(v, s, op, arg) {
  const t = tableAt(v, s); if (!t) return null; let { rows, align, row, col } = t; rows = rows.map(r => align.map((_, c) => r[c] || '')); align = [...align];
  if (op === 'row') { rows.splice(row + 1, 0, align.map(() => '')); row++; col = 0; }
  else if (op === 'column') { col++; rows.forEach(r => r.splice(col, 0, '')); align.splice(col, 0, null); }
  else if (op === 'deleteRow') { if (!row) return null; rows.splice(row, 1); row = Math.min(row, rows.length - 1); }
  else if (op === 'deleteColumn') { if (align.length < 2) return null; rows.forEach(r => r.splice(col, 1)); align.splice(col, 1); col = Math.min(col, align.length - 1); }
  else if (op === 'align') align[col] = arg;
  else if (op === 'next' || op === 'previous') { const k = row * align.length + col + (op === 'next' ? 1 : -1); if (k < 0) return null; row = Math.floor(k / align.length); col = k % align.length; if (row >= rows.length) rows.push(align.map(() => '')); }
  return { from: t.from, to: t.to, ...draw(rows, align, t.from, [row, col]) };
}

/* ---- what the caret is in, for the pressed state of the ribbon ---- */
export function stateAt(v, s, e) {
  const a = bol(v, s), l = v.slice(a, eol(v, s)), fence = inFence(v, s), h = fence ? null : /^ {0,3}(#{1,6})\s/.exec(l), t = fence ? null : tableAt(v, s), on = k => !fence && !!spanAt(v, k, s, e);
  return { line: v.slice(0, s).split('\n').length, column: s - a + 1, heading: h ? h[1].length : 0, bold: on('bold'), italic: on('italic'), strike: on('strike'), code: on('code'), codeBlock: fence,
    quote: !fence && /^\s{0,3}>/.test(l), list: fence ? null : KIND.task.test(l) ? 'task' : KIND.ul.test(l) ? 'ul' : KIND.ol.test(l) ? 'ol' : null, table: !!t, tableAlign: t ? t.align[t.col] || 'left' : null, tableHead: !!t && !t.row };
}
export const countWords = v => (v.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) || []).length;
