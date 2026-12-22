/**
 * utils/readiness.js — small objective/checklist helpers shared by the
 * drill report. The actual 100-point Recovery Readiness Score lives in
 * utils/recoveryScore.js (transparent per-category rubric); this file only
 * keeps the low-level comparison helpers used when rendering reports.
 */

/**
 * Compare an actual (simulated) result against its objective.
 * delta > 0 means the objective was exceeded by that many minutes.
 * @returns {{target:number|null, actual:number|null, within:boolean, delta:number|null}}
 */
function compareObjective(target, actual) {
  const t = target === null || target === undefined ? null : target;
  const a = actual === null || actual === undefined ? null : actual;
  if (t === null || a === null) {
    return { target: t, actual: a, within: false, delta: null };
  }
  return { target: t, actual: a, within: a <= t, delta: Math.round((a - t) * 100) / 100 };
}

/** Fraction (0..1) of checklist steps completed; 'failed'/'pending' do not count. */
function checklistFactor(steps) {
  if (!Array.isArray(steps) || steps.length === 0) return 0;
  // status-aware ('completed' counts, 'failed'/'pending' do not); older
  // docs only have the boolean, so fall back to it
  const done = steps.filter((s) => (s.status ? s.status === 'completed' : s.completed)).length;
  return done / steps.length;
}

module.exports = { compareObjective, checklistFactor };
