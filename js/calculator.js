// Calculator pop-up for maths, chemistry and physics questions. Open it with openCalculator(); it sits on top of whatever page is showing.
//   * The close button is a white circle at the bottom centre (red on hover or tap). Tapping outside the keypad, Esc, and going back also close it.
//   * It fades and slides in and out with a short ease. With "reduce motion" switched on it just appears and disappears.
//   * What was typed is kept while the app stays open, so closing and reopening carries on where the student left off.
//   * The keypad is a plain list (KEYS), so a scientific keypad for paid students can be added later as a second list.
// The maths lives in lib/calc.js (pure and tested); this file only draws and listens.
import { esc } from "./lib/util.js";
import { icon } from "./ui.js";
import { press, initial, view } from "./lib/calc.js";

// [key id, label, kind, spoken name]. "fn" = helper keys, "op" = operators, "eq" = equals (wide).
const KEYS = [
  ["ac", "AC", "fn ac", "Clear all"], ["(", "(", "fn", "Open bracket"], [")", ")", "fn", "Close bracket"], ["del", "Del", "fn", "Delete last"],
  ["7", "7", "", "7"], ["8", "8", "", "8"], ["9", "9", "", "9"], ["/", "÷", "op", "Divide"],
  ["4", "4", "", "4"], ["5", "5", "", "5"], ["6", "6", "", "6"], ["*", "×", "op", "Multiply"],
  ["1", "1", "", "1"], ["2", "2", "", "2"], ["3", "3", "", "3"], ["-", "−", "op", "Minus"],
  ["neg", "+/−", "fn", "Plus or minus"], ["0", "0", "", "0"], [".", ".", "", "Decimal point"], ["+", "+", "op", "Plus"],
  ["%", "%", "fn", "Percent"], ["=", "=", "eq", "Equals"],
];
// Keys on a keyboard -> key ids
const KEYBOARD = { ",": ".", ".": ".", "+": "+", "-": "-", "*": "*", "x": "*", "X": "*", "/": "/", "%": "%", "(": "(", ")": ")", "=": "=", "Enter": "=", "Backspace": "del", "Delete": "ac" };

let st = initial();          // kept between openings
let root = null, closing = false, opener = null;

const reduced = () => { try { return !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

function paint() {
  if (!root) return;
  const v = view(st);
  const main = root.querySelector(".calc-main"), sub = root.querySelector(".calc-sub"), screen = root.querySelector(".calc-screen");
  main.textContent = v.main; sub.textContent = v.sub || " ";
  main.dataset.size = v.main.length <= 9 ? "l" : v.main.length <= 14 ? "m" : v.main.length <= 22 ? "s" : "xs";
  screen.classList.toggle("bad", v.error);
  main.scrollLeft = main.scrollWidth; sub.scrollLeft = sub.scrollWidth;   // a long sum shows its newest end
}

function hit(id) { st = press(st, id); paint(); }

function onKey(e) {
  if (!root || closing) return;
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeCalculator(); return; }
  if (e.key === "Tab") {                                     // keep Tab inside the calculator
    const list = [...root.querySelectorAll("button")], at = list.indexOf(document.activeElement);
    if (!list.length) return;
    e.preventDefault(); e.stopPropagation();
    list[e.shiftKey ? (at <= 0 ? list.length - 1 : at - 1) : (at === list.length - 1 ? 0 : at + 1)].focus();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const id = /^[0-9]$/.test(e.key) ? e.key : KEYBOARD[e.key];
  e.stopPropagation();                                       // the page underneath (a quiz, say) must not react to these keys
  if (!id) return;
  if (e.key === "Enter" && e.target?.closest?.(".calc-x")) return closeCalculator();   // Enter on the close button closes
  e.preventDefault(); hit(id);
}

export function openCalculator() {
  if (root || closing) return;
  opener = document.activeElement;
  const el = document.createElement("div");
  el.className = "calc-back";
  el.innerHTML = `<div class="calc-scrim"></div>
    <div class="calc-wrap">
      <section class="calc" role="dialog" aria-modal="true" aria-label="Calculator" tabindex="-1">
        <div class="calc-screen"><div class="calc-sub"></div><output class="calc-main" aria-live="polite"></output></div>
        <div class="calc-keys">${KEYS.map(([id, label, kind, name]) =>
          `<button type="button" class="calc-key ${kind}" data-k="${esc(id)}" aria-label="${esc(name)}">${esc(label)}</button>`).join("")}</div>
      </section>
      <button type="button" class="calc-x" aria-label="Close calculator">${icon("x")}</button>
    </div>`;
  let downInside = false;                                    // did the press start on the keypad or the X? (a drag that ends outside must not close it)
  el.addEventListener("pointerdown", (e) => { downInside = !!e.target.closest(".calc, .calc-x"); });
  el.addEventListener("click", (e) => {
    const k = e.target.closest(".calc-key");
    if (k) return hit(k.dataset.k);
    if (e.target.closest(".calc-x")) return closeCalculator();
    if (!e.target.closest(".calc") && !downInside) closeCalculator();   // a tap outside the keypad
  });
  root = el;
  document.body.append(el);
  document.documentElement.classList.add("calc-lock");
  document.addEventListener("keydown", onKey, true);
  window.addEventListener("hashchange", closeCalculator);
  paint();
  void el.offsetWidth;                                       // let the browser see the starting look, then animate to the open look
  el.classList.add("open");
  el.querySelector(".calc").focus({ preventScroll: true });
}

export function closeCalculator() {
  if (!root || closing) return;
  closing = true;
  const node = root, panel = node.querySelector(".calc");
  document.removeEventListener("keydown", onKey, true);
  window.removeEventListener("hashchange", closeCalculator);
  let finished = false;
  const finish = () => {
    if (finished) return; finished = true;
    node.remove();
    document.documentElement.classList.remove("calc-lock");
    root = null; closing = false;
    try { if (opener && opener.isConnected) opener.focus({ preventScroll: true }); } catch { /* ignore */ }
    opener = null;
  };
  node.classList.remove("open");
  if (reduced()) return finish();
  panel.addEventListener("transitionend", (e) => { if (e.target === panel && e.propertyName === "transform") finish(); });
  setTimeout(finish, 400);                                   // safety net if the browser never reports the end of the animation
}

/** For tests and for pages that need to know. */
export const calculatorOpen = () => !!root;
