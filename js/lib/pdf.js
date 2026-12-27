// A tiny PDF writer (no libraries, no network). Text only: Helvetica and Helvetica-Bold, A4, tables that break across pages.
// Pure: returns bytes. The admin Inventory tab uses it to make a downloadable sheet.
const W = 595.28, H = 841.89, M = 36;
const HV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const HB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];

/** Make any text safe for the standard fonts: Latin-1 letters stay, common symbols become plain ones, the rest becomes "?". */
export function clean(s) {
  return String(s ?? "")
    .replace(/\u20A6/g, "N").replace(/[\u2018\u2019\u201A]/g, "'").replace(/[\u201C\u201D\u201E]/g, '"').replace(/[\u2013\u2014\u2212]/g, "-")
    .replace(/\u2026/g, "...").replace(/[\u2022\u00B7\u25CF]/g, "-").replace(/[\u00A0\u2009\u202F]/g, " ").replace(/\u2192/g, "->")
    .replace(/[\u2713\u2714]/g, "v").replace(/[\r\t]/g, " ").replace(/\n/g, " ")
    .replace(/[^\x20-\x7E\xA1-\xFF]/g, (c) => (/\p{Mark}/u.test(c) ? "" : "?"));
}
const wOf = (ch, bold) => { const c = ch.charCodeAt(0); return ((c >= 32 && c <= 126 ? (bold ? HB : HV)[c - 32] : 556)) / 1000; };
export const textWidth = (s, size, bold = false) => { let t = 0; for (const ch of clean(s)) t += wOf(ch, bold); return t * size; };
const pdfStr = (s) => "(" + clean(s).replace(/[\\()]/g, "\\$&").replace(/[\x80-\xFF]/g, (c) => "\\" + c.charCodeAt(0).toString(8).padStart(3, "0")) + ")";
const num = (n) => (Math.round(n * 100) / 100).toString();

/** Split text into lines that fit `maxW` points. Long words are broken. */
export function wrap(text, maxW, size, bold = false) {
  const words = clean(text).split(" ").filter(Boolean), lines = []; let cur = "";
  const fits = (s) => textWidth(s, size, bold) <= maxW;
  for (let w of words) {
    if (!fits(w)) { // break a very long word (links, ids)
      if (cur) { lines.push(cur); cur = ""; }
      while (!fits(w)) { let k = w.length; while (k > 1 && !fits(w.slice(0, k))) k--; lines.push(w.slice(0, k)); w = w.slice(k); }
      cur = w; continue;
    }
    const t = cur ? cur + " " + w : w;
    if (fits(t)) cur = t; else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

const GREY = [0.39, 0.45, 0.55], INK = [0.06, 0.09, 0.16], BLUE = [0.18, 0.31, 0.78];
const fillC = (c) => `${c.map(num).join(" ")} rg`, strokeC = (c) => `${c.map(num).join(" ")} RG`;

export class Pdf {
  constructor({ title = "Document", footer = "" } = {}) { this.title = title; this.footer = footer; this.pages = []; this.y = 0; this.newPage(); }
  newPage() { this.ops = []; this.pages.push(this.ops); this.y = H - M - 6; }
  need(h) { if (this.y - h < M + 22) this.newPage(); }
  gap(h = 6) { this.y -= h; }
  _line(str, x, y, size, bold, color) { this.ops.push(`BT /${bold ? "F2" : "F1"} ${num(size)} Tf ${fillC(color)} ${num(x)} ${num(y)} Td ${pdfStr(str)} Tj ET`); }
  text(t, { size = 10, bold = false, color = INK, indent = 0, after = 3 } = {}) {
    const lines = wrap(t, W - 2 * M - indent, size, bold), lh = size * 1.3;
    for (const l of lines) { this.need(lh); this.y -= lh; this._line(l, M + indent, this.y + size * 0.25, size, bold, color); }
    this.y -= after;
  }
  h1(t) { this.text(t, { size: 22, bold: true, after: 4 }); }
  h2(t) { this.need(110); this.gap(8); this.text(t, { size: 14, bold: true, color: BLUE, after: 1 }); this.ops.push(`${strokeC(BLUE)} 1.2 w ${num(M)} ${num(this.y + 1)} m ${num(W - M)} ${num(this.y + 1)} l S`); this.gap(5); }
  h3(t) { this.need(90); this.gap(4); this.text(t, { size: 11, bold: true, after: 2 }); }
  /** cols: [{label, w (relative weight), align?}], rows: array of arrays of cell | cell = string | {t, bold, color, fill}; or {note: "text"} for a full-width grey line. */
  table({ cols, rows, size = 8.5 }) {
    const total = cols.reduce((a, c) => a + c.w, 0), avail = W - 2 * M, xs = []; let x = M;
    const ws = cols.map((c) => (c.w / total) * avail);
    ws.forEach((w) => { xs.push(x); x += w; });
    const pad = 3, lh = size * 1.28;
    const cellOf = (c) => (c && typeof c === "object" ? c : { t: c });
    const head = () => {
      const h = lh + 2 * pad; this.need(h + lh * 2);
      this.ops.push(`${fillC([0.06, 0.09, 0.16])} ${num(M)} ${num(this.y - h)} ${num(avail)} ${num(h)} re f`);
      cols.forEach((c, i) => this._line(c.label, c.align === "r" ? xs[i] + ws[i] - pad - textWidth(c.label, size, true) : xs[i] + pad, this.y - pad - size * 0.85, size, true, [1, 1, 1]));
      this.y -= h;
    };
    head(); let z = 0;
    for (const r of rows) {
      if (r && r.note !== undefined) {
        const lines = wrap(r.note, avail - 2 * pad - (r.indent || 0), size - 0.5).slice(0, 6), h = lines.length * lh + pad;
        if (this.y - h < M + 22) { this.newPage(); head(); }
        lines.forEach((l, k) => this._line(l, M + pad + (r.indent || 0), this.y - pad * 0.5 - (k + 1) * lh + size * 0.3, size - 0.5, false, GREY));
        this.y -= h; continue;
      }
      const cells = r.map(cellOf), wrapped = cells.map((c, i) => wrap(c.t ?? "", ws[i] - 2 * pad - (c.ind || 0), size, !!c.bold).slice(0, 8));
      const h = Math.max(...wrapped.map((l) => l.length)) * lh + 2 * pad;
      if (this.y - h < M + 22) { this.newPage(); head(); }
      const fill = cells.find((c) => c.fill)?.fill || (z++ % 2 ? [0.96, 0.97, 1] : null);
      if (fill) this.ops.push(`${fillC(fill)} ${num(M)} ${num(this.y - h)} ${num(avail)} ${num(h)} re f`);
      this.ops.push(`${strokeC([0.83, 0.87, 0.94])} 0.4 w ${num(M)} ${num(this.y - h)} m ${num(M + avail)} ${num(this.y - h)} l S`);
      cells.forEach((c, i) => wrapped[i].forEach((l, k) => {
        const tx = cols[i].align === "r" ? xs[i] + ws[i] - pad - textWidth(l, size, !!c.bold) : xs[i] + pad + (c.ind || 0);
        this._line(l, tx, this.y - pad - (k + 1) * lh + size * 0.35, size, !!c.bold, c.color || INK);
      }));
      this.y -= h;
    }
    this.gap(6);
  }
  /** The finished file as bytes. */
  build() {
    const n = this.pages.length, objs = [];
    const add = (s) => { objs.push(s); return objs.length; };
    add("<< /Type /Catalog /Pages 2 0 R >>"); add(""); // 2 = pages (filled below)
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const kids = [];
    this.pages.forEach((ops, i) => {
      const foot = [`BT /F1 7.5 Tf ${fillC(GREY)} ${num(M)} ${num(M - 4)} Td ${pdfStr(this.footer)} Tj ET`, `BT /F1 7.5 Tf ${fillC(GREY)} ${num(W - M - textWidth(`Page ${i + 1} of ${n}`, 7.5))} ${num(M - 4)} Td ${pdfStr(`Page ${i + 1} of ${n}`)} Tj ET`];
      const stream = [...ops, ...foot].join("\n");
      const c = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(W)} ${num(H)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${c} 0 R >>`));
    });
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${n} >>`;
    const info = add(`<< /Title ${pdfStr(this.title)} /Producer (SUMAS Quiz Arena) >>`);
    let out = "%PDF-1.4\n"; const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("");
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF`;
    const bytes = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }
}
export const PDF_COLORS = { GREY, INK, BLUE, GOOD: [0.09, 0.5, 0.22], BAD: [0.78, 0.15, 0.15], WARN: [0.7, 0.45, 0.02], FILL_GOOD: [0.88, 0.97, 0.9], FILL_BAD: [1, 0.92, 0.92], FILL_WARN: [1, 0.96, 0.84], FILL_HEAD: [0.9, 0.93, 1] };
