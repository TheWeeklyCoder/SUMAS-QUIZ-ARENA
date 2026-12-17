// Pure logic for the shareable tournament badge: which look it gets, the words on it and the message that goes with it. No DOM.

export const ordinal = (n) => { const v = n % 100, s = ["th", "st", "nd", "rd"]; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
export const percentOf = (score, total) => (total > 0 ? Math.round((score / total) * 100) : 0);
const fileSlug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "tournament";
const dateText = (ms) => (ms ? new Date(ms).toLocaleDateString("en-NG", { day: "numeric", month: "short", year: "numeric" }) : "");

/**
 * t: the tournament (title, sponsorName, endsAtMs). result: the student's graded result { score, total, rank, of, mode, winner }.
 * paid: rank among all players is a subscriber feature, so it is only printed for paid students (winners always get their place).
 * Returns null when there is nothing to show. tier: "winner" (a prize place), "star" (80% or more) or "taker" (took part).
 */
export function badgeInfo({ t, result, nick, paid = false }) {
  if (!t || !result || !(result.total > 0) || typeof result.score !== "number") return null;
  const pct = percentOf(result.score, result.total);
  const winner = !!result.winner && result.rank >= 1;
  const tier = winner ? "winner" : pct >= 80 ? "star" : "taker";
  const prize = result.mode === "prize";
  const kicker = winner ? `WINNER · ${ordinal(result.rank).toUpperCase()} PLACE` : tier === "star" ? "HIGH SCORER" : "PARTICIPANT";
  const modeLabel = prize ? "Prize mode" : "Fun mode";
  const rankLine = paid && result.of > 0 && result.rank >= 1 ? `${modeLabel} · ranked #${result.rank} of ${result.of}` : modeLabel;
  const title = String(t.title || "Tournament");
  const text = winner
    ? `🏆 I came ${ordinal(result.rank)} in "${title}" on SUMAS Quiz Arena with ${result.score}/${result.total}! Think you can beat me?`
    : `🎯 I scored ${result.score}/${result.total} (${pct}%) in "${title}" on SUMAS Quiz Arena. Think you can beat me?`;
  return {
    tier, kicker, nick: String(nick || "student"), title, sponsor: t.sponsorName ? `Sponsored by ${t.sponsorName}` : "",
    score: result.score, total: result.total, pct, modeLabel, rankLine, date: dateText(t.endsAtMs), text,
    fileName: `sumas-badge-${fileSlug(title)}.png`,
  };
}
