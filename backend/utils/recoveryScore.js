/**
 * utils/recoveryScore.js — Recovery Readiness Score (transparent, 100 points).
 *
 * Every point must come from data actually saved on the drill (or its
 * simulation). Nothing is estimated or guessed: if the evidence for a
 * category was never recorded, that category scores 0 and the reason says
 * exactly what is missing. The five criteria and how they are earned:
 *
 *  1. Backup restoration verification — 25 pts
 *     +15  backupVerification.restored === true AND a non-empty backupRef
 *          (the reference to the backup/snapshot is the proof of restore)
 *     +10  backupVerification.integrityVerified === true
 *          (restored data was checked, not just copied back)
 *
 *  2. Recovery checklist completion — 20 pts
 *     20 × (completed steps ÷ total steps). 'failed' and 'pending' steps
 *     earn nothing. No checklist at all → 0 (nothing was proven).
 *
 *  3. Dependency recovery verification — 20 pts
 *     The simulation's stored affectedServices snapshot defines WHICH
 *     services must be verified. Each one earns 20 ÷ count × weight,
 *     where weight is: recovered 1.0 · partial 0.5 · failed 0 ·
 *     not_verified 0 · never recorded 0. If the impact analysis found no
 *     dependent services, the full 20 is awarded (documented rule: there
 *     was nothing to verify — this is stated in the reasons, not hidden).
 *
 *  4. RTO achievement — 20 pts
 *     actualRecoveryTime recorded AND ≤ the drill's RTO snapshot → 20,
 *     else 0 (recovered late or recovery time never recorded).
 *
 *  5. Recovery documentation — 15 pts
 *     +5 each for a non-empty summary, actionsLog and lessonsLearned
 *     saved in recoveryEvidence.documentation.
 *
 * RPO is NOT part of the 100-point score (it has its own verdict): both
 * RTO and RPO are reported separately as Passed / Failed / Not recorded.
 *
 * Incomplete drills: an in-progress drill can be scored provisionally
 * (provisional: true) from the evidence saved so far, but only a drill in
 * a terminal status ('completed' or 'failed') gets an official score.
 * Missing data never invents points — it deducts with a plain-English
 * reason naming the exact missing field.
 */

const SCORE_VERSION = 2; // bump when the rubric changes, stored breakdowns record it
const MAX_POINTS = {
  backupRestoration: 25,
  checklistCompletion: 20,
  dependencyRecovery: 20,
  rtoAchievement: 20,
  recoveryDocumentation: 15,
};
const TOTAL_POINTS = 100;

// how much a recorded dependency outcome is worth (0 for unverified/failed)
const DEPENDENCY_WEIGHTS = { recovered: 1, partial: 0.5, failed: 0, 'not_verified': 0 };
const DEP_VERIFICATION_STATUSES = Object.keys(DEPENDENCY_WEIGHTS);

const round1 = (n) => Math.round(n * 10) / 10;
const hasText = (v) => typeof v === 'string' && v.trim().length > 0;

function newCategory(key, label, maxPoints) {
  return { key, label, maxPoints, points: 0, awarded: [], deducted: [] };
}

/** RTO/RPO verdict: Passed | Failed | Not recorded (never a fake guess). */
function objectiveResult(target, actual) {
  const t = target === null || target === undefined ? null : target;
  const a = actual === null || actual === undefined ? null : actual;
  if (t === null || a === null) {
    return { result: 'Not recorded', targetMinutes: t, actualMinutes: a, deltaMinutes: null };
  }
  return {
    result: a <= t ? 'Passed' : 'Failed',
    targetMinutes: t,
    actualMinutes: a,
    deltaMinutes: round1(a - t), // > 0 means overshot by that many minutes
  };
}

function scoreBackup(backup) {
  const c = newCategory('backupRestoration', 'Backup restoration verification', MAX_POINTS.backupRestoration);
  const b = backup || {};
  if (b.restored === true && hasText(b.backupRef)) {
    c.points += 15;
    c.awarded.push(`+15 backup restore recorded against "${b.backupRef.trim()}"`);
  } else if (b.restored === true) {
    c.deducted.push('-15 restore was marked but no backup/snapshot reference was saved — unproven, no points');
  } else {
    c.deducted.push('-15 no backup restore recorded (recoveryEvidence.backupVerification.restored)');
  }
  if (b.integrityVerified === true) {
    c.points += 10;
    c.awarded.push('+10 restored-data integrity check recorded');
  } else {
    c.deducted.push('-10 no data-integrity verification recorded (integrityVerified)');
  }
  return c;
}

function scoreChecklist(steps) {
  const c = newCategory('checklistCompletion', 'Recovery checklist completion', MAX_POINTS.checklistCompletion);
  const list = Array.isArray(steps) ? steps : [];
  if (list.length === 0) {
    c.deducted.push('-20 no checklist steps are saved on this drill — completion cannot be verified');
    return c;
  }
  // status-aware; legacy docs that only have the boolean completed still count
  const completed = list.filter((s) => (s.status ? s.status === 'completed' : s.completed === true)).length;
  const failed = list.filter((s) => s.status === 'failed').length;
  const pending = list.length - completed - failed;
  c.points = round1(MAX_POINTS.checklistCompletion * (completed / list.length));
  const detail = `${completed}/${list.length} completed, ${failed} failed, ${pending} pending`;
  if (completed === list.length) c.awarded.push(`+${c.points} every checklist step completed (${detail})`);
  else c.awarded.push(`+${c.points} = 20 × ${completed}/${list.length} completed steps (${detail})`);
  if (failed > 0) {
    c.deducted.push(`-${round1(MAX_POINTS.checklistCompletion * (failed / list.length))} ${failed} step(s) marked failed — failed steps earn nothing`);
  }
  if (pending > 0) {
    c.deducted.push(`-${round1(MAX_POINTS.checklistCompletion * (pending / list.length))} ${pending} step(s) still pending and earn nothing`);
  }
  return c;
}

function scoreDependencies(affectedNames, verifications) {
  const c = newCategory('dependencyRecovery', 'Dependency recovery verification', MAX_POINTS.dependencyRecovery);
  if (!Array.isArray(affectedNames)) {
    // null/undefined = the simulation snapshot is gone — we cannot honestly
    // say whether there was anything to verify, so no points are given
    c.deducted.push('-20 no impact-analysis snapshot is available, so required dependency checks cannot be listed');
    return c;
  }
  const affected = affectedNames.filter(hasText);
  if (affected.length === 0) {
    c.points = MAX_POINTS.dependencyRecovery;
    c.awarded.push('+20 the simulation\'s impact analysis recorded no dependent services — there was nothing to verify');
    return c;
  }
  // best recorded outcome per service name (case-insensitive); entries for
  // services outside the impact snapshot are ignored (they are not at risk)
  const best = new Map();
  for (const v of Array.isArray(verifications) ? verifications : []) {
    if (!v || !hasText(v.serviceName)) continue;
    const w = DEPENDENCY_WEIGHTS[String(v.status)];
    if (w === undefined) continue; // unknown status → treat as never recorded
    const key = v.serviceName.trim().toLowerCase();
    if (!best.has(key) || best.get(key) < w) best.set(key, w);
  }
  const per = MAX_POINTS.dependencyRecovery / affected.length;
  let credit = 0;
  for (const name of affected) {
    const w = best.get(name.trim().toLowerCase());
    if (w === undefined) {
      c.deducted.push(`-${round1(per)} "${name}" is affected by the outage but no recovery check was recorded for it`);
    } else if (w === 0) {
      c.deducted.push(`-${round1(per)} "${name}" recovery verification recorded as failed / not verified`);
    } else {
      credit += w;
      c.awarded.push(`+${round1(per * w)} "${name}" verification recorded as ${w === 1 ? 'recovered' : 'partial'}`);
    }
  }
  c.points = round1(credit * per);
  return c;
}

function scoreRto(rto, actualRecoveryTime) {
  const c = newCategory('rtoAchievement', 'RTO achievement', MAX_POINTS.rtoAchievement);
  const verdict = objectiveResult(rto, actualRecoveryTime);
  if (verdict.result === 'Passed') {
    c.points = MAX_POINTS.rtoAchievement;
    c.awarded.push(`+20 recovered in ${verdict.actualMinutes} min, within the ${verdict.targetMinutes} min RTO`);
  } else if (verdict.result === 'Failed') {
    c.deducted.push(`-20 recovery took ${verdict.actualMinutes} min, ${verdict.deltaMinutes} min over the ${verdict.targetMinutes} min RTO`);
  } else {
    c.deducted.push('-20 actual recovery time was never recorded on this drill');
  }
  return c;
}

function scoreDocumentation(doc) {
  const c = newCategory('recoveryDocumentation', 'Recovery documentation', MAX_POINTS.recoveryDocumentation);
  const d = doc || {};
  const items = [
    ['summary', 'incident summary'],
    ['actionsLog', 'recovery actions log'],
    ['lessonsLearned', 'lessons learned'],
  ];
  for (const [field, label] of items) {
    if (hasText(d[field])) {
      c.points += 5;
      c.awarded.push(`+5 ${label} is written up (recoveryEvidence.documentation.${field})`);
    } else {
      c.deducted.push(`-5 ${label} is empty (recoveryEvidence.documentation.${field})`);
    }
  }
  return c;
}

/**
 * Compute the transparent Recovery Readiness Score from saved drill data.
 * @param {Object} input plain data (mongoose-free so it is unit-testable):
 *   { status, rto, rpo, actualRecoveryTime, estimatedDataLoss,
 *     checklistSteps: [{label,status?,completed?}],
 *     evidence: { backupVerification, dependencyVerifications, documentation },
 *     affectedServices: ['name', …] | null } // from the simulation snapshot;
 *                                          // null = snapshot unavailable
 * @returns {{version:number,total:number,drillStatus:string,drillComplete:boolean,
 *   provisional:boolean,missingEvidence:string[],categories:Array,
 *   rto:Object,rpo:Object,maxTotal:number}}
 */
function scoreRecoveryReadiness(input) {
  const i = input || {};
  const ev = i.evidence || {};
  const status = i.status || 'in_progress';
  const TERMINAL = ['completed', 'failed'];
  const drillComplete = TERMINAL.includes(status);

  const categories = [
    scoreBackup(ev.backupVerification),
    scoreChecklist(i.checklistSteps),
    scoreDependencies(i.affectedServices, ev.dependencyVerifications),
    scoreRto(i.rto, i.actualRecoveryTime),
    scoreDocumentation(ev.documentation),
  ];
  const total = round1(categories.reduce((sum, c) => sum + c.points, 0));

  // what a reviewer must still record before this score can be trusted
  const missingEvidence = [];
  if (!drillComplete) missingEvidence.push('drill is not finished (still ' + status + ')');
  if (i.actualRecoveryTime === null || i.actualRecoveryTime === undefined) missingEvidence.push('actual recovery time');
  if (i.estimatedDataLoss === null || i.estimatedDataLoss === undefined) missingEvidence.push('estimated data loss');
  const bv = ev.backupVerification;
  if (!bv || (!bv.restored && !bv.integrityVerified && !hasText(bv.backupRef))) missingEvidence.push('backup restoration verification');
  // Dependency verifications are only "missing" when something actually needs
  // verifying. An impact snapshot with no dependents earns its 20 points, so
  // asking the reviewer for verifications there would contradict the score.
  const depVerified = Array.isArray(ev.dependencyVerifications) ? ev.dependencyVerifications : [];
  if (depVerified.length === 0) {
    if (!Array.isArray(i.affectedServices)) {
      missingEvidence.push('dependency recovery verifications (no impact-analysis snapshot)');
    } else if (i.affectedServices.some(hasText)) {
      missingEvidence.push('dependency recovery verifications');
    }
  }
  const doc = ev.documentation;
  if (!doc || !(hasText(doc.summary) || hasText(doc.actionsLog) || hasText(doc.lessonsLearned))) {
    missingEvidence.push('recovery documentation');
  }

  return {
    version: SCORE_VERSION,
    maxTotal: TOTAL_POINTS,
    total,
    drillStatus: status,
    drillComplete,
    provisional: !drillComplete,
    missingEvidence,
    categories,
    rto: objectiveResult(i.rto, i.actualRecoveryTime),
    rpo: objectiveResult(i.rpo, i.estimatedDataLoss),
  };
}

module.exports = {
  SCORE_VERSION,
  MAX_POINTS,
  TOTAL_POINTS,
  DEP_VERIFICATION_STATUSES,
  objectiveResult,
  scoreRecoveryReadiness,
};
