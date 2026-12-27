// Content inventory: pure logic behind Admin > Inventory. Turns the banks, sets, library, Selar products and tournaments that
// exist into one tidy model, matches them against the owner's own "to do" list of banks, and writes the PDF sheet.
import { Pdf, PDF_COLORS as C } from "./pdf.js";
import { toMillis } from "./util.js";

export const STATUS = { todo: "To generate", generated: "Generated, not uploaded", empty: "Bank created, no sets yet", uploaded: "Uploaded" };
export const LEVELS = [100, 200, 300];
const norm = (v) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export const levelText = (l) => (Number(l) > 0 ? `${Number(l)} level` : "All levels");
const fmt = (ms) => (ms ? new Date(ms).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "-");
const money = (n) => (Number(n) > 0 ? "N" + Math.round(Number(n)).toLocaleString("en-GB") : "Free");

/** One planned item as stored: { id, kind: "bank"|"material", level, subject, topic, note, status: "todo"|"generated" } */
export function cleanPlanItem(x, rand = Math.random) {
  const kind = x?.kind === "material" ? "material" : "bank";
  const subject = String(x?.subject || "").replace(/\s+/g, " ").trim().slice(0, 80);
  if (subject.length < 2 || !/[a-z]/i.test(subject)) return null;
  return {
    id: String(x?.id || "p" + Date.now().toString(36) + rand().toString(36).slice(2, 6)),
    kind, level: [0, 100, 200, 300].includes(Number(x?.level)) ? Number(x.level) : 100, subject,
    topic: String(x?.topic || "").replace(/\s+/g, " ").trim().slice(0, 80), note: String(x?.note || "").trim().slice(0, 160),
    status: x?.status === "generated" ? "generated" : "todo",
  };
}

/** Pasted lines like "100 | Anatomy | Upper limb" or "Biochemistry". Level can be 100/200/300 or "200 level". Bad or blank lines are skipped. */
export function parsePlanLines(text, { level = 100, kind = "bank" } = {}) {
  const out = [], seen = new Set();
  for (const raw of String(text || "").split(/\r?\n/)) {
    const parts = raw.split(/\s*[|\t]\s*/).map((s) => s.trim()).filter((s, i, a) => s || a.length > 1);
    if (!parts.length || !parts.join("")) continue;
    let lv = level;
    const m = parts[0].match(/^(100|200|300)(?:\s*(?:l|lvl|level))?$/i);
    if (m && parts.length > 1) { lv = Number(m[1]); parts.shift(); }
    const [subject, topic, note] = parts;
    const item = cleanPlanItem({ kind, level: lv, subject, topic, note });
    if (!item) continue;
    const key = [item.kind, item.level, norm(item.subject), norm(item.topic)].join("|");
    if (seen.has(key)) continue; seen.add(key); out.push(item);
  }
  return out;
}

/** Where a planned item stands. Banks match a live bank by title (or its topic). Materials match a library document or Selar product by title. */
export function planStatus(item, { banks = [], library = [], products = [] } = {}) {
  const s = norm(item.subject), t = norm(item.topic);
  if (item.kind === "material") {
    const hit = library.some((d) => norm(d.title) === s || (t && norm(d.title) === t)) || products.some((p) => norm(p.title) === s);
    return hit ? "uploaded" : item.status === "generated" ? "generated" : "todo";
  }
  const hit = banks.find((b) => (norm(b.title) === s || norm(b.topic) === s) && (!item.level || !b.level || Number(b.level) === Number(item.level)));
  if (hit) {
    const sets = hit.sets || [];
    if (!t) return sets.length ? "uploaded" : "empty";
    // A topic was given: the bank must hold a set that names it (or the bank itself is that topic).
    if (norm(hit.title) === t || norm(hit.topic) === t || sets.some((x) => norm(x.title).includes(t))) return sets.length ? "uploaded" : "empty";
    if (!sets.length) return "empty";
  }
  return item.status === "generated" ? "generated" : "todo";
}

/** { question topic: count } for one set document. */
export const topicCounts = (set) => { const o = {}; for (const q of set?.questions || []) { const k = String(q.topic || "General").trim() || "General"; o[k] = (o[k] || 0) + 1; } return o; };
const topicLine = (o) => Object.entries(o || {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${k} (${n})`).join(", ");

/** Everything the sheet shows, in one object. setTopics = { setId: {topic: count} } is optional. */
export function buildInventory({ banks = [], setTopics = null, library = [], products = [], tournaments = [], sponsors = [], plan = [], now = Date.now() } = {}) {
  const bs = banks.map((b) => ({ ...b, sets: b.sets || [] }));
  const planned = plan.map((p) => ({ ...p, state: planStatus(p, { banks: bs, library, products }) }));
  const order = { todo: 0, generated: 1, empty: 2, uploaded: 3 };
  planned.sort((a, b) => order[a.state] - order[b.state] || a.level - b.level || a.subject.localeCompare(b.subject));
  const counts = planned.reduce((o, p) => ((o[p.state] = (o[p.state] || 0) + 1), o), {});
  const sets = bs.reduce((n, b) => n + b.sets.length, 0), questions = bs.reduce((n, b) => n + b.sets.reduce((m, s) => m + (Number(s.count) || 0), 0), 0);
  return {
    now, banks: bs, setTopics, library, products, tournaments, sponsors, planned,
    summary: { banks: bs.length, sets, questions, emptyBanks: bs.filter((b) => !b.sets.length).length, library: library.length, libraryFree: library.filter((d) => d.access === "free").length, products: products.length, tournaments: tournaments.length, planTodo: counts.todo || 0, planGenerated: counts.generated || 0, planEmpty: counts.empty || 0, planUploaded: counts.uploaded || 0 },
  };
}

const stateCell = (st) => ({ t: STATUS[st], bold: true, color: st === "uploaded" ? C.GOOD : st === "todo" ? C.BAD : C.WARN });

/** The finished PDF sheet as bytes. */
export function inventoryPdf(inv) {
  const s = inv.summary, d = new Date(inv.now);
  const doc = new Pdf({ title: "SUMAS Quiz Arena content inventory", footer: `SUMAS Quiz Arena - content inventory - ${fmt(inv.now)}` });
  doc.h1("Content inventory");
  doc.text(`SUMAS Quiz Arena. Made on ${d.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} at ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.`, { color: C.GREY, after: 8 });
  doc.table({ cols: [{ label: "What", w: 5 }, { label: "Count", w: 1, align: "r" }], rows: [
    ["Question banks", { t: String(s.banks), bold: true }], ["Sets uploaded", String(s.sets)], ["Questions in those sets", String(s.questions)],
    ["Banks with no sets yet", { t: String(s.emptyBanks), color: s.emptyBanks ? C.WARN : C.INK }],
    ["Study documents in the app", String(s.library)], ["Notes and summaries on Selar", String(s.products)], ["Tournaments", String(s.tournaments)],
    ["Planned items still to generate", { t: String(s.planTodo), bold: true, color: s.planTodo ? C.BAD : C.INK }],
    ["Planned items generated but not uploaded", { t: String(s.planGenerated), bold: true, color: s.planGenerated ? C.WARN : C.INK }],
  ] });

  /* ---- 1. to-do: what is not uploaded yet ---- */
  doc.h2("1. Still to generate or upload");
  const open = inv.planned.filter((p) => p.state !== "uploaded");
  if (!inv.planned.length) doc.text("No plan yet. Add the banks you intend to make in Admin > Inventory, and this list will show which ones are still missing.", { color: C.GREY });
  else if (!open.length) doc.text("Everything on your plan is uploaded.", { color: C.GOOD, bold: true });
  else doc.table({ cols: [{ label: "Level", w: 1.1 }, { label: "Type", w: 1 }, { label: "Subject", w: 3 }, { label: "Topic", w: 2.4 }, { label: "Where it stands", w: 2.4 }], rows: open.map((p) => [levelText(p.level), p.kind === "material" ? "Material" : "Bank", { t: p.subject, bold: true }, p.topic || "-", stateCell(p.state)]) });
  const noted = open.filter((p) => p.note); if (noted.length) { doc.h3("Notes"); doc.table({ cols: [{ label: "Item", w: 3 }, { label: "Note", w: 6 }], rows: noted.map((p) => [p.subject + (p.topic ? " - " + p.topic : ""), p.note]) }); }
  const done = inv.planned.filter((p) => p.state === "uploaded");
  if (done.length) { doc.h3(`Done (${done.length})`); doc.table({ cols: [{ label: "Level", w: 1.1 }, { label: "Type", w: 1 }, { label: "Subject", w: 3 }, { label: "Topic", w: 2.4 }, { label: "Where it stands", w: 2.4 }], rows: done.map((p) => [levelText(p.level), p.kind === "material" ? "Material" : "Bank", p.subject, p.topic || "-", stateCell("uploaded")]) }); }

  /* ---- 2. banks ---- */
  doc.h2("2. Question banks in the app");
  if (!inv.banks.length) doc.text("No banks yet.", { color: C.GREY });
  const levels = [...new Set(inv.banks.map((b) => Number(b.level) || 100))].sort((a, b) => a - b);
  for (const lv of levels) {
    doc.h3(levelText(lv));
    const rows = [];
    for (const b of inv.banks.filter((x) => (Number(x.level) || 100) === lv).sort((a, b) => String(a.title).localeCompare(String(b.title)))) {
      const q = b.sets.reduce((n, x) => n + (Number(x.count) || 0), 0);
      rows.push([{ t: b.title, bold: true, fill: C.FILL_HEAD }, { t: b.topic || "-", fill: C.FILL_HEAD }, { t: `${b.sets.length} set${b.sets.length === 1 ? "" : "s"}`, fill: C.FILL_HEAD }, { t: String(q), bold: true, fill: C.FILL_HEAD }, { t: b.sets.length ? (b.tasterCount ? `Taster ${b.tasterCount}` : "No taster") : "EMPTY", color: b.sets.length ? C.INK : C.BAD, bold: !b.sets.length, fill: C.FILL_HEAD }]);
      for (const x of b.sets) {
        rows.push([{ t: x.title, ind: 12 }, "", x.locked ? { t: "Locked", color: C.WARN, bold: true } : "", String(x.count || 0), x.addedAt ? "Added " + fmt(x.addedAt) : ""]);
        const tl = topicLine(inv.setTopics?.[x.id]); if (tl) rows.push({ note: "Topics: " + tl, indent: 14 });
      }
    }
    if (rows.length) doc.table({ cols: [{ label: "Subject / set", w: 4 }, { label: "Topic", w: 2.4 }, { label: "Sets", w: 1.2 }, { label: "Qs", w: 0.9, align: "r" }, { label: "Notes", w: 2.2 }], rows });
  }
  if (!inv.setTopics && inv.banks.length) doc.text("Topics inside each set are not listed on this sheet. Tick \"Include topics inside sets\" in Admin > Inventory before downloading to add them.", { size: 8.5, color: C.GREY });

  /* ---- 3. library ---- */
  doc.h2("3. Study documents in the app");
  if (!inv.library.length) doc.text("No documents yet.", { color: C.GREY });
  else {
    const rows = []; const bySubject = new Map();
    for (const d2 of inv.library) { const k = d2.subject || "General"; if (!bySubject.has(k)) bySubject.set(k, []); bySubject.get(k).push(d2); }
    for (const [subj, list] of [...bySubject].sort((a, b) => a[0].localeCompare(b[0]))) {
      rows.push([{ t: subj, bold: true, fill: C.FILL_HEAD }, { t: "", fill: C.FILL_HEAD }, { t: "", fill: C.FILL_HEAD }, { t: `${list.length}`, fill: C.FILL_HEAD, bold: true }, { t: "", fill: C.FILL_HEAD }]);
      for (const x of list.sort((a, b) => String(a.lecturer || "").localeCompare(String(b.lecturer || "")) || String(a.title).localeCompare(String(b.title)))) rows.push([{ t: x.title, ind: 12 }, x.lecturer || "-", levelText(x.level), x.pages ? String(x.pages) : "-", { t: x.access === "free" ? "Free" : "Subscribers", color: x.access === "free" ? C.GOOD : C.INK }]);
    }
    doc.table({ cols: [{ label: "Subject folder / document", w: 4.6 }, { label: "Lecturer", w: 2 }, { label: "Level", w: 1.3 }, { label: "Pages", w: 0.9, align: "r" }, { label: "Access", w: 1.6 }], rows });
  }

  /* ---- 4. selar ---- */
  doc.h2("4. Notes and summaries on Selar");
  if (!inv.products.length) doc.text("No products yet.", { color: C.GREY });
  else doc.table({ cols: [{ label: "Title", w: 3.2 }, { label: "Type", w: 1.1 }, { label: "Price", w: 1.1, align: "r" }, { label: "In app", w: 1 }, { label: "Link", w: 3.6 }], rows: inv.products.map((p) => [{ t: p.title, bold: true }, p.type || "other", money(p.price), p.active === false ? { t: "Hidden", color: C.WARN } : "Shown", p.selarUrl || "-"]) });

  /* ---- 5. tournaments and sponsors ---- */
  doc.h2("5. Tournaments");
  if (!inv.tournaments.length) doc.text("No tournaments yet.", { color: C.GREY });
  else doc.table({ cols: [{ label: "Title", w: 3.2 }, { label: "Status", w: 1.2 }, { label: "Opens", w: 1.5 }, { label: "Closes", w: 1.5 }, { label: "Qs", w: 0.7, align: "r" }, { label: "Took part", w: 1.1, align: "r" }, { label: "Sponsor", w: 1.8 }], rows: inv.tournaments.map((t) => [{ t: t.title, bold: true }, t.status || "-", fmt(toMillis(t.startsAt)), fmt(toMillis(t.endsAt)), String(t.count || "-"), t.entryCount != null ? String(t.entryCount) : "-", t.sponsorName || "-"]) });
  if (inv.sponsors.length) { doc.h2("6. Sponsor cards"); doc.table({ cols: [{ label: "Sponsor", w: 3 }, { label: "Showing", w: 1.2 }, { label: "Link", w: 4.5 }], rows: inv.sponsors.map((x) => [{ t: x.name, bold: true }, x.active === false ? { t: "Paused", color: C.WARN } : "Yes", x.link || "-"]) }); }
  return doc.build();
}
