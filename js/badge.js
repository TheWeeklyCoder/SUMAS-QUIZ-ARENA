// The shareable tournament badge: a 1080×1350 picture drawn on the phone (nothing is uploaded), shown with Share and Save buttons.
// The words and the look (winner / high scorer / participant) come from lib/badge.js, which is tested on its own.
import { sheet, toast } from "./ui.js";
import { shareImage, saveBlob } from "./share.js";
import { badgeInfo } from "./lib/badge.js";
import { esc } from "./lib/util.js";

const W = 1080, H = 1350, FONT = '"StudyForge Sans", Poppins, system-ui, sans-serif';
const font = (w, px) => `${w} ${px}px ${FONT}`;
const TIERS = {
  winner: { bg: "#fff3cd", acc: "#ffc62b", ink: "#0b3d2a", on: "#0b3d2a", tail: "#e8a800", muted: "#6b5a1c" },
  star: { bg: "#e3f6ea", acc: "#16a34a", ink: "#0b3d2a", on: "#ffffff", tail: "#0f7a37", muted: "#4b6b5b" },
  taker: { bg: "#e4edff", acc: "#8aaaf8", ink: "#0f172a", on: "#0f172a", tail: "#5f86f0", muted: "#475569" },
};

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
/** Shrinks the font until the text fits `maxW` (down to `min`). Leaves c.font set. */
function fit(c, text, weight, maxW, start, min) {
  let px = start; c.font = font(weight, px);
  while (px > min && c.measureText(text).width > maxW) { px -= 2; c.font = font(weight, px); }
  return px;
}
function clip(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  let s = text; while (s.length > 1 && c.measureText(s + "…").width > maxW) s = s.slice(0, -1);
  return s.trimEnd() + "…";
}
/** Breaks text into at most `maxLines` lines no wider than `maxW` (current font). */
function wrap(c, text, maxW, maxLines) {
  const out = []; let cur = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) {
    const next = cur ? cur + " " + w : w;
    if (c.measureText(next).width <= maxW || !cur) cur = next; else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > maxLines) { const last = out.slice(maxLines - 1).join(" "); out.length = maxLines - 1; out.push(last); }
  return out.map((l) => clip(c, l, maxW));
}
const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
const siteText = () => (/^https?:$/.test(location.protocol) ? (location.host + location.pathname).replace(/index\.html$/, "").replace(/\/$/, "") : "SUMAS Quiz Arena");

function draw(info, logo) {
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d"), P = TIERS[info.tier] || TIERS.taker;
  c.textAlign = "center"; c.textBaseline = "alphabetic"; c.lineJoin = "round";
  c.fillStyle = P.bg; c.fillRect(0, 0, W, H);

  // header: app icon and name, with a label on the right
  c.save(); roundRect(c, 68, 56, 84, 84, 24); c.clip();
  if (logo) c.drawImage(logo, 68, 56, 84, 84); else { c.fillStyle = P.ink; c.fillRect(68, 56, 84, 84); c.fillStyle = "#ffc62b"; c.font = font(700, 56); c.fillText("S", 110, 116); }
  c.restore(); roundRect(c, 68, 56, 84, 84, 24); c.lineWidth = 5; c.strokeStyle = P.ink; c.stroke();
  c.textAlign = "left"; c.fillStyle = P.ink; c.font = font(700, 34); c.fillText("SUMAS", 176, 94); c.fillText("Quiz Arena", 176, 134);
  c.font = font(700, 24); const lw = c.measureText("TOURNAMENT BADGE").width + 56;
  roundRect(c, W - 68 - lw, 69, lw, 58, 29); c.fillStyle = P.ink; c.fill(); c.fillStyle = "#fff"; c.textAlign = "center"; c.fillText("TOURNAMENT BADGE", W - 68 - lw / 2, 107);

  // card with a solid bottom edge, like the app's own cards
  roundRect(c, 68, 188, 944, 936, 46); c.fillStyle = P.ink; c.fill();
  roundRect(c, 68, 176, 944, 936, 46); c.fillStyle = "#fff"; c.fill(); c.lineWidth = 5; c.strokeStyle = P.ink; c.stroke();

  // label pill
  c.font = font(700, 28); const pw = c.measureText(info.kicker).width + 64;
  roundRect(c, 540 - pw / 2, 214, pw, 60, 30); c.fillStyle = P.acc; c.fill(); c.lineWidth = 4; c.strokeStyle = P.ink; c.stroke();
  c.fillStyle = info.tier === "star" ? "#fff" : P.ink; c.fillText(info.kicker, 540, 254);

  // medal: ribbon tails behind, then the disc with the score
  const cx = 540, cy = 480, R = 165;
  const tail = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = P.tail; c.fill(); c.lineWidth = 6; c.strokeStyle = P.ink; c.stroke(); };
  const L = [[440, 590], [532, 610], [508, 790], [470, 754], [430, 790]];
  tail(L); tail(L.map(([x, y]) => [W - x, y]));
  c.beginPath(); c.arc(cx, cy + 10, R, 0, Math.PI * 2); c.fillStyle = P.ink; c.fill();
  c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.fillStyle = P.acc; c.fill(); c.lineWidth = 8; c.strokeStyle = P.ink; c.stroke();
  c.beginPath(); c.arc(cx, cy, R - 26, 0, Math.PI * 2); c.lineWidth = 6; c.strokeStyle = "rgba(255,255,255,.75)"; c.stroke();
  c.fillStyle = P.on; fit(c, `${info.score}/${info.total}`, 700, 230, 118, 52); c.fillText(`${info.score}/${info.total}`, cx, cy + 28);
  c.font = font(700, 44); c.fillText(`${info.pct}%`, cx, cy + 94);

  // who and what
  c.fillStyle = P.ink; fit(c, "@" + info.nick, 700, 840, 68, 34); c.fillText("@" + info.nick, 540, 856);
  c.font = font(700, 46); const tl = wrap(c, info.title, 840, 2);
  tl.forEach((l, i) => c.fillText(l, 540, 920 + i * 56));
  let y = 920 + (tl.length - 1) * 56 + 56;
  c.fillStyle = P.muted; c.font = font(500, 30); c.fillText(clip(c, info.rankLine, 840), 540, y);
  const extra = [info.sponsor, info.date].filter(Boolean).join(" · ");
  if (extra) { fit(c, extra, 500, 840, 26, 18); c.fillText(extra, 540, y + 44); }

  // footer bar
  roundRect(c, 68, 1160, 944, 122, 40); c.fillStyle = P.ink; c.fill();
  c.textAlign = "left"; c.fillStyle = "#fff"; c.font = font(700, 34); c.fillText("Think you can beat me?", 108, 1218);
  c.fillStyle = "#bfe9cf"; fit(c, siteText(), 500, 560, 24, 16); c.fillText(siteText(), 108, 1256);
  c.font = font(700, 30); const bw = c.measureText("Join in").width + 64;
  roundRect(c, 1012 - 40 - bw, 1191, bw, 62, 31); c.fillStyle = "#ffc62b"; c.fill();
  c.fillStyle = "#0b3d2a"; c.textAlign = "center"; c.fillText("Join in", 1012 - 40 - bw / 2, 1232);
  return cv;
}

/** Draws the badge and returns it as a PNG Blob. */
export async function makeBadge(info) {
  try { await Promise.all([document.fonts.load(font(700, 40)), document.fonts.load(font(500, 30))]); } catch { /* the page font is only a nicety */ }
  const logo = await loadImg(new URL("icons/icon-192.png", document.baseURI).href);
  const cv = draw(info, logo);
  const blob = await new Promise((res) => cv.toBlob(res, "image/png"));
  if (!blob) throw new Error("no image");
  return blob;
}

/** Opens the badge for a graded result: picture, Share and Save. args: { t, result, nick, paid } */
export async function showBadge(args) {
  const info = badgeInfo(args);
  if (!info) return toast("Your result isn't ready yet.", "bad");
  let url = "", closed = false;
  const s = sheet(`<div class="stack"><div id="bpic" class="center muted" style="min-height:220px;display:grid;place-items:center">Making your badge...</div>
    <div class="stack-s" id="bbtn" hidden><button class="btn primary block" id="bshare" type="button">Share</button><button class="btn block" id="bsave" type="button">Save image</button>
    <p class="small muted center" style="margin:0">Or press and hold the picture to save it.</p></div></div>`, { title: "Your badge", onClose: () => { closed = true; if (url) URL.revokeObjectURL(url); } });
  const pic = s.el.querySelector("#bpic");
  try {
    const blob = await makeBadge(info);
    if (closed) return;
    url = URL.createObjectURL(blob);
    pic.style.minHeight = "0"; pic.style.display = "block";
    pic.innerHTML = `<img src="${url}" alt="${esc(`Badge: ${info.nick} scored ${info.score} out of ${info.total} in ${info.title}`)}" width="1080" height="1350" style="width:100%;height:auto;border-radius:18px;border:2px solid var(--edge);display:block">`;
    s.el.querySelector("#bbtn").hidden = false;
    s.el.querySelector("#bsave").onclick = () => { saveBlob(blob, info.fileName); toast("Image saved", "good"); };
    s.el.querySelector("#bshare").onclick = async () => {
      const r = await shareImage({ blob, name: info.fileName, text: info.text, title: "My SUMAS Quiz Arena badge" });
      if (r !== "unsupported") return;
      saveBlob(blob, info.fileName);
      try { await navigator.clipboard.writeText(info.text); toast("Image saved and message copied. Add the image in your chat.", "good"); } catch { toast("Image saved. Add it to your chat.", "good"); }
    };
  } catch { if (!closed) pic.textContent = "Couldn't make the badge. Please try again."; }
}
