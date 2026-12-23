import { MIN_RATINGS, WEIGHTS } from "./config.js";

const monthsSince = (iso) => (iso ? (Date.now() - new Date(iso).getTime()) / (30.44 * 864e5) : 0);

// Plain code, no model: "many users" × "unhappy", boosted if neglected or paid.
export function scoreApp(app) {
  if (app.ratingCount < MIN_RATINGS || !app.rating) return { ...app, score: 0, reasons: ["too few ratings"] };
  const demand = Math.log10(app.ratingCount);
  const unhappy = Math.max(0, 5 - app.rating);
  const months = monthsSince(app.lastUpdate);
  const stale = months > WEIGHTS.staleMonths ? WEIGHTS.stale : 1;
  const paid = app.price > 0 ? WEIGHTS.paid : 1;
  const reasons = [
    `${app.ratingCount.toLocaleString()} ratings`,
    `${app.rating.toFixed(1)} stars`,
    ...(stale > 1 ? [`no update in ${Math.round(months)} months`] : []),
    ...(paid > 1 ? [`paid ($${app.price})`] : []),
  ];
  return { ...app, monthsSinceUpdate: Math.round(months), score: +(demand * unhappy * stale * paid).toFixed(2), reasons };
}

export function rank(apps) {
  return apps.map(scoreApp).sort((a, b) => b.score - a.score);
}
