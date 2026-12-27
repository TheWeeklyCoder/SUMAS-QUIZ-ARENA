// Admin > Inventory: everything added to the app in one place (banks, sets, topics, library, Selar, tournaments),
// the owner's own to-do list of banks still to make, and a downloadable PDF sheet. Loaded on demand from admin.js.
import { db, doc, getDoc, getDocs, setDoc, collection, query, orderBy, limit, serverTimestamp } from "../firebase.js";
import { esc, ls } from "../lib/util.js";
import { confirmBox, sheet, toast, skeleton, hint } from "../ui.js";
import { handleError } from "../net.js";
import { loadBanks } from "../data.js";
import { buildInventory, inventoryPdf, cleanPlanItem, parsePlanLines, topicCounts, levelText, STATUS } from "../lib/inventory.js";

const fail = (e) => { if (!handleError(e)) toast("That didn't work. Please try again.", "bad"); };
const PLAN_KEY = "inv_plan";
const kindBadge = { uploaded: "green", todo: "red", generated: "gold", empty: "gold" };

async function loadAll() {
  const grab = async (fn, fb) => { try { return await fn(); } catch (e) { console.error(e); return fb; } };
  const [banks, library, products, tournaments, sp, plan] = await Promise.all([
    grab(() => loadBanks({ force: true }), []),
    grab(async () => (await getDocs(query(collection(db, "library"), limit(200)))).docs.map((d) => ({ id: d.id, ...d.data() })), []),
    grab(async () => (await getDocs(collection(db, "products"))).docs.map((d) => ({ id: d.id, ...d.data() })), []),
    grab(async () => (await getDocs(query(collection(db, "tournaments"), orderBy("startsAt", "desc"), limit(50)))).docs.map((d) => ({ id: d.id, ...d.data() })), []),
    grab(async () => (await getDoc(doc(db, "settings", "sponsors"))).data()?.items || [], []),
    grab(async () => { const s = await getDoc(doc(db, "adminConfig", "inventory")); return s.exists() ? { items: s.data().items || [], online: true } : null; }, "error"),
  ]);
  let items, online = true;
  if (plan && plan !== "error") items = plan.items;
  else { items = ls(PLAN_KEY) || []; online = plan !== "error"; }   // not saved online yet, or the rules do not allow it: use this phone's copy
  return { banks, library, products, tournaments, sponsors: sp, plan: items.map((x) => cleanPlanItem(x)).filter(Boolean), online };
}

export default async function inventoryTab(body, ctx) {
  body.innerHTML = skeleton(4);
  let data = await loadAll();
  if (!ctx.alive()) return;
  let plan = data.plan, setTopics = null, online = data.online;

  async function savePlan(next) {
    plan = next; ls(PLAN_KEY, plan);
    try { await setDoc(doc(db, "adminConfig", "inventory"), { items: plan, updatedAt: serverTimestamp() }); online = true; }
    catch { online = false; toast("Saved on this phone only. See the note under the list."); }
  }
  const inv = () => buildInventory({ ...data, plan, setTopics });

  function draw() {
    const v = inv(), s = v.summary;
    const tile = (n, l, c = "") => `<div class="card tight center" style="flex:1;min-width:92px"><div style="font-size:1.5rem;font-weight:700;${c}">${n}</div><div class="small muted">${l}</div></div>`;
    body.innerHTML = `<div class="stack-l">
      <div class="card stack">
        <div><strong>Content inventory</strong><p class="small muted" style="margin:4px 0 0">One sheet with every bank, set, topic, study document, Selar product and tournament, plus the banks you still need to make.</p></div>
        <div class="row wrap" style="gap:8px">${tile(s.banks, "banks")}${tile(s.sets, "sets")}${tile(s.questions, "questions")}${tile(s.library, "documents")}${tile(s.products, "on Selar")}</div>
        <label class="check"><input type="checkbox" id="tp" ${setTopics ? "checked" : ""}><span class="small">Include topics inside each set <span class="muted">(reads ${v.banks.reduce((n, b) => n + b.sets.length, 0)} set documents once)</span></span></label>
        <button class="btn primary block" id="dl">Download PDF sheet</button>
        <div id="prog" class="small muted" aria-live="polite"></div>
      </div>

      <div class="card stack">
        <div class="row between wrap"><div><strong>Still to make</strong><p class="small muted" style="margin:4px 0 0">${plan.length ? `${s.planTodo} to generate · ${s.planGenerated} generated, not uploaded · ${s.planUploaded} uploaded${s.planEmpty ? ` · ${s.planEmpty} empty` : ""}` : "Write down the banks and materials you plan to add. Items turn Uploaded by themselves when a matching bank or document exists."}</p></div>
        <span class="row" style="gap:8px"><button class="btn small ghost" id="bulk">Paste list</button><button class="btn small primary" id="add">Add</button></span></div>
        ${plan.length ? `<div class="stack">${v.planned.map((p) => `<div class="card tight stack" data-id="${esc(p.id)}" style="gap:8px"><div><strong>${esc(p.subject)}</strong><div class="meta">${levelText(p.level)} · ${p.kind === "material" ? "Material" : "Bank"}${p.topic ? " · " + esc(p.topic) : ""}${p.note ? " · " + esc(p.note) : ""}</div></div>
          <div class="row wrap" style="gap:8px;align-items:center"><span class="badge ${kindBadge[p.state]}" style="white-space:normal">${STATUS[p.state]}</span><span class="grow"></span>
          ${p.state === "uploaded" || p.state === "empty" ? "" : `<button class="btn small ghost" data-mark="${esc(p.id)}">${p.status === "generated" ? "Undo" : "Mark generated"}</button>`}
          <button class="btn small ghost" data-del="${esc(p.id)}" aria-label="Remove ${esc(p.subject)}">Remove</button></div></div>`).join("")}</div>` : ""}
        ${online ? "" : hint("This list is saved on this phone only. To keep it online, publish a Firestore rule that lets admins read and write adminConfig/inventory (the same way adminConfig/email is allowed).", "info")}
      </div>

      <div class="card stack"><strong>Already in the app</strong>
        ${v.banks.length ? `<div class="list">${v.banks.map((b) => `<div class="item"><div class="grow"><strong>${esc(b.title)}</strong><div class="meta">${levelText(b.level)} · ${esc(b.topic || "no topic")} · ${b.sets.length} set${b.sets.length === 1 ? "" : "s"} · ${b.sets.reduce((n, x) => n + (Number(x.count) || 0), 0)} questions</div></div>${b.sets.length ? "" : '<span class="badge red">Empty</span>'}</div>`).join("")}</div>` : '<p class="muted small" style="margin:0">No banks yet.</p>'}
        <p class="small muted" style="margin:0">${s.library} study document${s.library === 1 ? "" : "s"} (${s.libraryFree} free) · ${s.products} Selar product${s.products === 1 ? "" : "s"} · ${s.tournaments} tournament${s.tournaments === 1 ? "" : "s"}</p>
      </div></div>`;
    wire();
  }

  function wire() {
    const $ = (x) => body.querySelector(x);
    $("#tp").onchange = (e) => { if (!e.target.checked) setTopics = null; };
    $("#dl").onclick = async () => {
      const btn = $("#dl"), prog = $("#prog"); btn.disabled = true;
      try {
        if ($("#tp").checked && !setTopics) {
          const ids = data.banks.flatMap((b) => (b.sets || []).map((x) => x.id)); setTopics = {};
          for (let i = 0; i < ids.length; i += 10) {
            if (!ctx.alive()) return;
            prog.textContent = `Reading sets ${Math.min(i + 10, ids.length)} of ${ids.length}...`;
            await Promise.all(ids.slice(i, i + 10).map(async (id) => { try { const s = await getDoc(doc(db, "sets", id)); if (s.exists()) setTopics[id] = topicCounts(s.data()); } catch { /* skip one set */ } }));
          }
        }
        prog.textContent = "Making the PDF...";
        const bytes = inventoryPdf(inv());
        const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
        const day = new Date().toISOString().slice(0, 10);
        const a = Object.assign(document.createElement("a"), { href: url, download: `sumas-inventory-${day}.pdf` });
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
        prog.textContent = `Done. Saved as sumas-inventory-${day}.pdf`; toast("PDF downloaded", "good");
      } catch (e) { prog.textContent = ""; fail(e); }
      btn.disabled = false;
    };
    $("#add").onclick = () => addForm();
    $("#bulk").onclick = () => bulkForm();
    body.querySelectorAll("[data-mark]").forEach((b) => (b.onclick = async () => { await savePlan(plan.map((p) => (p.id === b.dataset.mark ? { ...p, status: p.status === "generated" ? "todo" : "generated" } : p))); draw(); }));
    body.querySelectorAll("[data-del]").forEach((b) => (b.onclick = async () => {
      const p = plan.find((x) => x.id === b.dataset.del); if (!p) return;
      if (!(await confirmBox({ title: "Remove from the list?", text: `"${p.subject}" is only removed from this checklist. Nothing in the app changes.`, okLabel: "Remove", danger: true }))) return;
      await savePlan(plan.filter((x) => x.id !== p.id)); draw();
    }));
  }

  const levelOpts = (sel = 100) => [100, 200, 300].map((l) => `<option value="${l}" ${l === sel ? "selected" : ""}>${l} level</option>`).join("");
  function addForm() {
    const s = sheet(`<div class="stack"><label>Type<select id="k"><option value="bank">Question bank</option><option value="material">Course material</option></select></label>
      <label>Level<select id="l">${levelOpts()}</select></label>
      <label>Subject (course name)<input id="s" maxlength="80" placeholder="e.g. Human Anatomy" autocomplete="off"></label>
      <label>Topic (optional)<input id="t" maxlength="80" placeholder="e.g. Upper limb" autocomplete="off"></label>
      <label>Note (optional)<input id="n" maxlength="160" placeholder="e.g. waiting for lecturer's slides" autocomplete="off"></label>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-c>Cancel</button><button class="btn primary" id="ok">Add</button></div></div>`, { title: "Add to the list" });
    const $ = (x) => s.el.querySelector(x); $("[data-c]").onclick = s.close;
    $("#ok").onclick = async () => {
      const item = cleanPlanItem({ kind: $("#k").value, level: $("#l").value, subject: $("#s").value, topic: $("#t").value, note: $("#n").value });
      if (!item) return toast("Type the subject first", "bad");
      s.close(); await savePlan([...plan, item]); draw(); toast("Added", "good");
    };
  }
  function bulkForm() {
    const s = sheet(`<div class="stack"><p class="small muted" style="margin:0">One item per line. You can write <b>Subject</b>, or <b>Level | Subject | Topic | Note</b>.<br>Example: <code>200 | Pharmacology | Autonomic drugs</code></p>
      <label>Type<select id="k"><option value="bank">Question banks</option><option value="material">Course materials</option></select></label>
      <label>Level for lines without one<select id="l">${levelOpts()}</select></label>
      <textarea id="x" style="min-height:170px;font-family:var(--font);font-size:1rem" placeholder="100 | Human Anatomy | Upper limb&#10;100 | Physiology&#10;200 | Pharmacology | Basics"></textarea>
      <div id="pv" class="small muted"></div>
      <div class="row" style="justify-content:flex-end"><button class="btn ghost" data-c>Cancel</button><button class="btn primary" id="ok">Add them</button></div></div>`, { title: "Paste a list" });
    const $ = (x) => s.el.querySelector(x); $("[data-c]").onclick = s.close;
    const parse = () => parsePlanLines($("#x").value, { level: Number($("#l").value), kind: $("#k").value });
    $("#x").oninput = () => { const n = parse().length; $("#pv").textContent = n ? `${n} item${n === 1 ? "" : "s"} found` : ""; };
    $("#ok").onclick = async () => {
      const found = parse(), key = (p) => [p.kind, p.level, p.subject.toLowerCase(), p.topic.toLowerCase()].join("|"), have = new Set(plan.map(key));
      const fresh = found.filter((p) => !have.has(key(p)));
      if (!fresh.length) return toast(found.length ? "Those are already on your list" : "Nothing to add yet", "bad");
      s.close(); await savePlan([...plan, ...fresh]); draw(); toast(`${fresh.length} added${found.length > fresh.length ? `, ${found.length - fresh.length} already there` : ""}`, "good");
    };
  }
  draw();
}
