import { state, isPaid, hasPaidSub, freeForAll, channelLink } from "../state.js";
import { banksForLevel, myLevel } from "../lib/levels.js";
import { loadBanks, loadSponsors, trackSponsorClick } from "../data.js";
import { liveSponsors, httpsUrl } from "../lib/sponsors.js";
import { esc, short, daysLeft, fmtDate, randomFrom, ls, weekKey, pct } from "../lib/util.js";
import { isComp, PLANS } from "../lib/plans.js";
import { avatar, hint, icon, skeleton } from "../ui.js";
import { handleError } from "../net.js";
import { canInstall, runInstall, showIosSteps } from "../install.js";
import { openCalculator } from "../calculator.js";

const greet = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening"; };

export default async function home(ctx) {
  const p = state.profile, uid = state.user.uid;
  const paid = isPaid(), own = hasPaidSub(), comp = isComp(state.sub);
  const quote = randomFrom(state.quotes?.home || ["Keep going."]);
  const resume = ls("resume_" + uid);
  const prog = state.progress;
  const last = prog?.recent?.[0];
  const wp = prog?.weekProgress?.week === weekKey() ? prog.weekProgress.n : 0;
  const goal = prog?.weeklyGoal || 5;

  let subCard;
  if (comp) {
    subCard = `<div class="card accent row" style="gap:14px;align-items:flex-start"><span class="tile">${icon("sparkle")}</span><div class="grow stack-s"><div class="row wrap" style="gap:8px"><strong>Complimentary access</strong><span class="badge green">Full access</span></div>
      <p class="small muted" style="margin:0">You have full access. No payment needed.</p></div></div>`;
  } else if (!own && freeForAll()) {
    subCard = `<div class="card accent row" style="gap:14px;align-items:flex-start"><span class="tile">${icon("sparkle")}</span><div class="grow stack-s"><div class="row wrap" style="gap:8px"><strong>Free for everyone right now</strong><span class="badge green">Full access</span></div>
      <p class="small muted" style="margin:0">Every set, ranks, the leaderboard and group matches are open to all students for a limited time. Enjoy!</p></div></div>`;
  } else if (own) {
    const d = daysLeft(state.sub.expiresAt);
    const total = PLANS[state.sub.plan]?.days || 30;
    subCard = `<div class="card accent stack-s"><div class="row between"><div class="row" style="gap:12px"><span class="tile">${icon("shield")}</span><strong>Subscription active</strong></div>
      <span class="badge green">${d} day${d === 1 ? "" : "s"} left</span></div>
      <div class="bar" aria-hidden="true"><i style="width:${Math.min(100, Math.round((d / Math.max(total, d)) * 100))}%"></i></div>
      <p class="small muted" style="margin:0">Full access until ${fmtDate(state.sub.expiresAt)}.${d <= 3 ? " Renew now and the new time is added on top of what's left." : ""}</p>
      ${d <= 3 ? '<a class="btn gold small" href="#/plans" style="align-self:flex-start">Renew</a>' : ""}</div>`;
  } else {
    subCard = `<div class="card gold stack-s"><div class="row" style="gap:12px"><span class="tile gold">${icon("lock")}</span><strong>You're on the free plan</strong></div>
      <p class="small muted" style="margin:0">Try the first ${state.settings?.freeCount || 20} questions of every bank. Subscribe for full banks, ranks and group matches.</p>
      <a class="btn gold small" href="#/plans" style="align-self:flex-start">See plans</a>
      ${state.sub ? `<p class="small muted" style="margin:0">Your last subscription ended on ${fmtDate(state.sub.expiresAt)}.</p>` : ""}</div>`;
  }

  ctx.view.innerHTML = `<div class="stack-l">
    <section class="hero stack">
      <div class="hero-head">${avatar(p.nickname, p.avatarColor, 56)}
        <div class="hero-id"><div class="hero-top"><span class="small">${greet()},</span>${prog?.streak ? `<span class="badge gold" title="Day streak">${icon("fire", "sm")} ${prog.streak}</span>` : ""}</div>
          <h1>@${esc(short(p.nickname))}</h1></div></div>
      <p class="hero-quote">“${esc(quote && typeof quote === "object" ? quote.t : quote)}”${quote && quote.by ? `<span class="small" style="display:block;opacity:.8;font-weight:600;margin-top:4px">${esc(quote.by)}</span>` : ""}</p>
      <div><div class="row between small"><span>This week</span><span>${wp} of ${goal} sessions</span></div>
        <div class="bar" style="margin-top:8px"><i style="width:${Math.min(100, pct(wp, goal))}%"></i></div></div>
    </section>
    ${resume ? `<a class="item" href="#/quiz/${esc(resume.bankId)}/${esc(resume.setId)}?resume=1"><span class="tile">${icon("arrow")}</span><div class="grow"><strong>Continue where you left off</strong>
      <div class="meta">${esc(resume.title)} · question ${resume.i + 1} of ${resume.total}</div></div>${icon("chevron")}</a>` : ""}
    ${subCard}
    <div class="card row" id="inst" hidden style="align-items:center;gap:12px"><span class="tile">${icon("arrow")}</span><div class="grow"><strong>Install the app</strong><div class="small muted">Opens faster, works on weak networks</div></div><button class="btn primary" id="instgo" type="button">Install</button></div>
    <section id="spons" class="stack-s" hidden></section>
    <section class="stack-s"><div class="row between"><h2 style="margin:0">Practise</h2><a href="#/practice" class="small">See all</a></div>
      <div id="banks">${skeleton(2)}</div>
      ${last ? `<p class="small muted" style="margin:0">Last session: ${esc(last.title)}, ${last.score}/${last.total}</p>` : ""}</section>
    <button class="item" id="calcbtn" type="button"><span class="tile">${icon("calc")}</span><div class="grow"><strong>Calculator</strong><div class="meta">For maths, chemistry and physics</div></div>${icon("chevron")}</button>
    <a class="item" href="#/library"><span class="tile">${icon("book")}</span><div class="grow"><strong>Study library</strong><div class="meta">Notes and PDFs to read in the app</div></div>${icon("chevron")}</a>
    <a class="item" href="${esc(channelLink())}" target="_blank" rel="noopener"><span class="tile">${icon("bell")}</span><div class="grow"><strong>Follow our WhatsApp channel</strong><div class="meta">New banks, matches and tournaments first</div></div>${icon("chevron")}</a>
    ${hint("Your progress is saved automatically, even if your connection drops.", "check")}
  </div>`;

  // "Install the app" card: only while the app isn't installed and the phone can install it. Appears if the phone offers installing a moment later.
  const inst = ctx.view.querySelector("#inst");
  const paintInst = () => { if (inst) inst.hidden = !canInstall(); };
  const hideInst = () => { if (inst) inst.hidden = true; };
  paintInst();
  window.addEventListener("beforeinstallprompt", paintInst); window.addEventListener("appinstalled", hideInst);
  ctx.onLeave?.(() => { window.removeEventListener("beforeinstallprompt", paintInst); window.removeEventListener("appinstalled", hideInst); });
  ctx.view.querySelector("#instgo")?.addEventListener("click", async () => { if (window.__installPrompt) { if (await runInstall()) hideInst(); else paintInst(); } else showIosSteps(); });

  ctx.view.querySelector("#calcbtn")?.addEventListener("click", openCalculator);

  loadSponsors().then((items) => {
    const live = liveSponsors(items), host = ctx.view.querySelector("#spons");
    if (!ctx.alive() || !host || !live.length) return;
    host.hidden = false;
    host.innerHTML = `<div class="row between"><span class="small muted" style="font-weight:600">Sponsored</span></div>
      <div class="sponsor-row" style="display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:4px">${live.map((x) => {
        const link = httpsUrl(x.link), logo = httpsUrl(x.logoUrl), inner = `<span class="tile" style="flex:none;overflow:hidden">${logo ? `<img src="${esc(logo)}" alt="" style="width:100%;height:100%;object-fit:contain" loading="lazy" referrerpolicy="no-referrer">` : esc((x.name || "S").slice(0, 1).toUpperCase())}</span>
          <div class="grow" style="min-width:0"><strong>${esc(x.name)}</strong>${x.tagline ? `<div class="meta">${esc(x.tagline)}</div>` : ""}</div>${link ? icon("chevron") : ""}`;
        return link ? `<a class="item" data-sp="${esc(x.id)}" href="${esc(link)}" target="_blank" rel="noopener sponsored" style="flex:0 0 ${live.length > 1 ? "85%" : "100%"};scroll-snap-align:start">${inner}</a>`
          : `<div class="item" style="flex:0 0 ${live.length > 1 ? "85%" : "100%"};scroll-snap-align:start">${inner}</div>`; }).join("")}</div>`;
    host.querySelectorAll("[data-sp]").forEach((a) => a.addEventListener("click", () => trackSponsorClick(a.dataset.sp)));
  }).catch(() => {});

  const box = ctx.view.querySelector("#banks");
  try {
    const banks = banksForLevel(await loadBanks(), myLevel() || 100);
    if (!ctx.alive()) return;
    box.innerHTML = banks.length
      ? `<div class="list">${banks.slice(0, 4).map((b) => `<a class="item" href="#/practice/${esc(b.id)}"><span class="tile">${icon("book")}</span><div class="grow"><strong>${esc(b.title)}</strong>
          <div class="meta">${esc(b.topic || "")}${b.setCount ? ` · ${b.setCount} set${b.setCount === 1 ? "" : "s"}` : ""}</div></div>${icon("chevron")}</a>`).join("")}</div>`
      : '<div class="card center"><p class="muted" style="margin:0">Question banks are on their way. Check back soon.</p></div>';
  } catch (e) {
    if (!ctx.alive()) return;
    box.innerHTML = '<div class="card center"><p class="muted" style="margin:0">Couldn\'t load question banks.</p></div>';
    handleError(e, { retry: () => home(ctx) });
  }
}
