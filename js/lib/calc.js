// Calculator logic (pure: no DOM, no Firebase), so it can be tested in Node.
//
// Numbers are kept as exact decimals (BigInt), so 0.1 + 0.2 is exactly 0.3 and nothing drifts the way it does with ordinary
// floating point. Results are shown to 15 significant digits. Division keeps 40 digits inside, so 1 ÷ 3 × 3 comes back as 1.
//
// Rules a student can rely on:
//   * × and ÷ go before + and −, brackets go first, and "%" means "divide by 100" (50% = 0.5, 200 × 10% = 20).
//   * A number can sit straight against a bracket: 2(3+4) = 14. The keypad types the × for you.
//   * Dividing by zero gives a clear message, never "Infinity" or "NaN".
//
// Later (paid users): the scientific keys (permutations, combinations, conversions...) can be added as another list of keys
// and evaluated by extending `parse` below. The simple calculator does not need to change.

export const MINUS = "−", TIMES = "×", DIVIDE = "÷";
export const MAX_DIGITS = 15;      // digits in one typed number
export const MAX_LEN = 80;         // characters in one typed expression
const SHOW_DIGITS = 15;            // significant digits in a shown result
const DIV_DIGITS = 40;             // digits kept inside a division
const THIN = " ";             // thin space, used only for looks

export class CalcError extends Error {}

/* ---------- exact decimals: value = n / 10^e ---------- */
const TEN = 10n, ZERO = { n: 0n, e: 0 };
const p10 = (k) => TEN ** BigInt(k);
const babs = (n) => (n < 0n ? -n : n);
const ndigits = (n) => babs(n).toString().length;
function norm(n, e) {
  if (n === 0n) return ZERO;
  while (e > 0 && n % TEN === 0n) { n /= TEN; e--; }
  return { n, e };
}
function parseDec(raw) {
  const [i = "", f = ""] = raw.split(".");
  return norm(BigInt(i + f || "0"), f.length);
}
const neg = (a) => ({ n: -a.n, e: a.e });
const add = (a, b) => { const e = Math.max(a.e, b.e); return norm(a.n * p10(e - a.e) + b.n * p10(e - b.e), e); };
const sub = (a, b) => add(a, neg(b));
const mul = (a, b) => norm(a.n * b.n, a.e + b.e);
const HUNDREDTH = { n: 1n, e: 2 };
function divRound(x, y) {          // integer division, rounded half away from zero
  const q = (2n * babs(x) + babs(y)) / (2n * babs(y));
  return (x < 0n) !== (y < 0n) ? -q : q;
}
function div(a, b) {
  if (b.n === 0n) throw new CalcError("Can't divide by zero");
  if (a.n === 0n) return ZERO;
  const k = Math.max(0, DIV_DIGITS - (ndigits(a.n) - ndigits(b.n)));   // extra decimal places so the answer keeps about 40 digits
  const q = divRound(a.n * p10(k), b.n);                                // = a/b * 10^(k + a.e - b.e) in units of 10^-(k + a.e - b.e)
  const e = k + a.e - b.e;
  return e >= 0 ? norm(q, e) : norm(q * p10(-e), 0);
}

/* ---------- reading an expression ---------- */
function tokenize(src) {
  const out = [];
  for (let i = 0; i < src.length;) {
    const c = src[i];
    if (c === " " || c === THIN) { i++; continue; }
    if ((c >= "0" && c <= "9") || c === ".") {
      let j = i; while (j < src.length && ((src[j] >= "0" && src[j] <= "9") || src[j] === ".")) j++;
      const raw = src.slice(i, j);
      if (!/^(\d+\.?\d*|\.\d+)$/.test(raw)) throw new CalcError("Invalid expression");
      out.push({ t: "num", raw }); i = j; continue;
    }
    const t = { "+": "+", "-": "-", [MINUS]: "-", "*": "*", [TIMES]: "*", "/": "/", [DIVIDE]: "/", "%": "%", "(": "(", ")": ")" }[c];
    if (!t) throw new CalcError("Invalid expression");
    out.push({ t }); i++;
  }
  return out;
}

/** Evaluates an expression. `carry` ({text, val}) lets the first number stand for an earlier answer in full precision. */
function parse(toks, carry) {
  let p = 0, first = true;
  const peek = () => (p < toks.length ? toks[p].t : null);
  const sum = () => {
    let v = term();
    while (peek() === "+" || peek() === "-") { const op = toks[p++].t, r = term(); v = op === "+" ? add(v, r) : sub(v, r); }
    return v;
  };
  const term = () => {
    let v = unary();
    for (;;) {
      const t = peek();
      if (t === "*" || t === "/") { p++; const r = unary(); v = t === "*" ? mul(v, r) : div(v, r); }
      else if (t === "(" || (t === "num" && (toks[p - 1].t === ")" || toks[p - 1].t === "%"))) v = mul(v, unary());   // 2(3), (2)(3), (2)3, 5%2
      else return v;
    }
  };
  const unary = () => {
    if (peek() === "-") { p++; return neg(unary()); }
    if (peek() === "+") { p++; return unary(); }
    let v = primary();
    while (peek() === "%") { p++; v = mul(v, HUNDREDTH); }
    return v;
  };
  const primary = () => {
    const t = toks[p];
    if (!t) throw new CalcError("Invalid expression");
    if (t.t === "num") {
      p++;
      if (first) { first = false; if (carry && t.raw === carry.text) return carry.val; }
      return parseDec(t.raw);
    }
    if (t.t === "(") {
      p++; const v = sum();
      if (peek() !== ")") throw new CalcError("Invalid expression");
      p++; return v;
    }
    throw new CalcError("Invalid expression");
  };
  const v = sum();
  if (p !== toks.length) throw new CalcError("Invalid expression");
  return v;
}

/** Drops operators left hanging at the end ("5+" -> "5") and closes open brackets ("2×(3+4" -> "2×(3+4)"). "" when nothing is left. */
export function prepare(expr) {
  const s = String(expr).replace(/[+−×÷\-*/(\s]+$/, "");
  if (!s) return "";
  const open = (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length;
  return open > 0 ? s + ")".repeat(open) : s;
}

/** Evaluates a complete expression to an exact decimal. Throws CalcError. */
export const evaluate = (expr, carry = null) => parse(tokenize(String(expr)), carry);

/* ---------- showing a result ---------- */
function roundShown(d) {
  if (d.n === 0n) return { neg: false, sig: "0", x: 0 };
  const isNeg = d.n < 0n;
  let s = babs(d.n).toString(), x = s.length - 1 - d.e;
  if (s.length > SHOW_DIGITS) {
    const up = s.charCodeAt(SHOW_DIGITS) >= 53;               // next digit is 5 or more
    s = (BigInt(s.slice(0, SHOW_DIGITS)) + (up ? 1n : 0n)).toString();
    if (s.length > SHOW_DIGITS) { s = s.slice(0, SHOW_DIGITS); x++; }   // 999... rounded up to 1000...
  }
  return { neg: isNeg, sig: s.replace(/0+$/, "") || "0", x };
}
const plainText = ({ sig, x }) =>
  x >= 0 ? (sig.length <= x + 1 ? sig + "0".repeat(x + 1 - sig.length) : sig.slice(0, x + 1) + "." + sig.slice(x + 1)) : "0." + "0".repeat(-x - 1) + sig;
const sciText = ({ sig, x }) => `${sig[0]}${sig.length > 1 ? "." + sig.slice(1) : ""}e${x < 0 ? "-" : "+"}${Math.abs(x)}`;
const group = (s) => s.replace(/^(\d+)/, (m) => m.replace(/\B(?=(\d{3})+$)/g, ","));

/**
 * What to show and what to keep for an exact result:
 *   disp  - for the screen: "1,234.5" (or "1.5e+20" when very big or very small)
 *   text  - the same number as plain typed digits with a real minus sign, used when the student carries on from the answer
 *   abs   - { text, val }: the answer without its sign, in full precision (see `carry` in evaluate)
 */
export function makeResult(dec) {
  const r = roundShown(dec), body = plainText(r), sign = r.neg ? MINUS : "";
  const sci = r.x >= SHOW_DIGITS || r.x < -9;
  return { disp: sign + (sci ? sciText(r) : group(body)), text: sign + body, abs: { text: body, val: dec.n < 0n ? neg(dec) : dec } };
}

/** Works out an expression for the screen. Returns null (nothing to work out), { ok:true, expr, result } or { ok:false, error }. */
export function compute(expr, carry = null) {
  const prep = prepare(expr);
  if (!prep) return null;
  try { return { ok: true, expr: prep, result: makeResult(evaluate(prep, carry)) }; }
  catch (e) { if (e instanceof CalcError) return { ok: false, error: e.message }; throw e; }
}

/* ---------- the keypad: one pure step per key press ---------- */
// state = { expr, carry, result, error }. expr is what the student typed. While `result` is set the answer is on screen.
export const initial = () => ({ expr: "", carry: null, result: null, error: null });

const OPCHAR = { "+": "+", "-": MINUS, "*": TIMES, "/": DIVIDE };
const isOpChar = (c) => c === "+" || c === MINUS || c === TIMES || c === DIVIDE;
const isDigit = (c) => c !== undefined && c >= "0" && c <= "9";
const endsValue = (s) => { const c = s[s.length - 1]; return isDigit(c) || c === "." || c === ")" || c === "%"; };
const tailNumber = (s) => s.match(/\d*\.?\d*$/)[0];
const count = (s, ch) => s.split(ch).length - 1;
const NUMBER = String.raw`(\d+\.?\d*|\.\d+)`;

/** Flips the sign of the number the student just typed: 5 -> −5, −5 -> 5, 5+3 -> 5+(−3). Anything else is left alone. */
export function toggleSign(expr) {
  const wrapped = expr.match(new RegExp(String.raw`\(−${NUMBER}\)$`));
  if (wrapped) return expr.slice(0, wrapped.index) + wrapped[1];
  const tail = tailNumber(expr);
  if (!tail || !/\d/.test(tail)) return expr;
  const head = expr.slice(0, expr.length - tail.length), before = head[head.length - 1];
  const unaryStart = (h) => h === "" || h.endsWith("(") || h.endsWith(TIMES) || h.endsWith(DIVIDE);
  if (before === MINUS && unaryStart(head.slice(0, -1))) return head.slice(0, -1) + tail;   // −5 -> 5
  if (unaryStart(head)) return head + MINUS + tail;                                          // 5 -> −5
  if (before === "+" || before === MINUS) return head + "(" + MINUS + tail + ")";            // 5+3 -> 5+(−3)
  return expr;
}

export function press(state, key) {
  if (key === "ac") return initial();
  let s = state.error ? { ...state, error: null } : state;

  if (s.result) {                                              // an answer is on screen
    const r = s.result;
    if (key === "=") return s;
    if (key === "del") return { ...s, result: null };          // go back to editing the same sum
    if (key === ")") return s;
    if (key === "neg") return { expr: toggleSign(r.text), carry: r.abs, result: null, error: null };
    if (OPCHAR[key] || key === "%") return press({ expr: r.text, carry: r.abs, result: null, error: null }, key);   // carry on from the answer
    return press(initial(), key);                              // a digit, "." or "(" starts a new sum
  }

  const e = s.expr, last = e[e.length - 1], full = e.length >= MAX_LEN;
  const set = (expr) => ({ ...s, expr });

  if (isDigit(key)) {
    if (full) return s;
    if (last === ")" || last === "%") return set(e + TIMES + key);
    const tail = tailNumber(e);
    if (tail === "0") return set(e.slice(0, -1) + key);                    // 0 then 5 is 5, not 05
    if (tail.replace(/^0(?=\.)/, "").replace(".", "").length >= MAX_DIGITS) return s;   // the 0 in 0.5 doesn't count
    return set(e + key);
  }
  switch (key) {
    case ".": {
      if (full) return s;
      if (last === ")" || last === "%") return set(e + TIMES + "0.");
      const tail = tailNumber(e);
      if (tail.includes(".")) return s;
      return set(e + (tail === "" ? "0." : "."));
    }
    case "+": case "-": case "*": case "/": {
      const ch = OPCHAR[key];
      const run = (e.match(/[+−×÷]+$/) || [""])[0], base = e.slice(0, e.length - run.length);
      if (base === "" || base.endsWith("(")) return ch === MINUS && run === "" && !full ? set(e + MINUS) : s;   // only a minus sign can start a number
      if (run === "") return full ? s : set(e + ch);
      if (ch === MINUS && run.length === 1 && (run === TIMES || run === DIVIDE)) return full ? s : set(e + MINUS);   // 5×−3
      if (ch === MINUS && run.length > 1) return s;
      return set(base + ch);                                                  // a new operator replaces the one before it
    }
    case "%": return endsValue(e) && !full ? set(e + "%") : s;
    case "(": return full ? s : set(e + (endsValue(e) ? TIMES : "") + "(");
    case ")": return endsValue(e) && count(e, "(") > count(e, ")") && !full ? set(e + ")") : s;
    case "neg": return set(toggleSign(e));
    case "del": { const next = e.slice(0, -1); return { ...s, expr: next, carry: next === "" ? null : s.carry }; }
    case "=": {
      const c = compute(e, s.carry);
      if (!c) return s;
      return c.ok ? { expr: c.expr, carry: s.carry, result: c.result, error: null } : { ...s, error: c.error };
    }
    default: return s;
  }
}

/* ---------- what the screen shows ---------- */
/** Spaces round the operators so a long sum is easy to read: 12+3×4 -> 12 + 3 × 4. */
export const pretty = (expr) => expr.replace(/([\d.)%])([+−×÷])/g, `$1${THIN}$2${THIN}`);

const needsPreview = (e) => /[+×÷%()]/.test(e) || e.indexOf(MINUS, 1) > 0;

/** { main, sub, error } for a state: the big line and the small line above or below it. */
export function view(state) {
  const { expr, result, error } = state;
  if (result) return { main: result.disp, sub: pretty(expr) + " =", error: false };
  if (error) return { main: pretty(expr) || "0", sub: error, error: true };
  let sub = "";
  if (needsPreview(expr)) { const c = compute(expr, state.carry); if (c && c.ok) sub = "= " + c.result.disp; }
  return { main: pretty(expr) || "0", sub, error: false };
}
