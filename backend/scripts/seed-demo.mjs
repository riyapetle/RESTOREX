/**
 * scripts/seed-demo.mjs — load the clearly labelled demo dataset.
 *
 *   npm run seed:demo            add/update the demo records (idempotent)
 *   npm run seed:demo -- --reset delete every demo record first, then re-add
 *
 * Only records this script owns are ever removed: services named "demo-*",
 * simulations whose scenarioName starts with "Demo", their drills, and the
 * three "@restorex.demo" accounts. Real records are never touched.
 *
 * The blast radius and the readiness scores are NOT typed in here — the
 * script reuses utils/graph.js and utils/recoveryScore.js, so the seeded
 * numbers are exactly what the API computes for the same evidence.
 */
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import connectDB from '../config/db.js';
import User from '../models/User.js';
import Service from '../models/Service.js';
import Dependency from '../models/Dependency.js';
import Simulation from '../models/Simulation.js';
import RecoveryDrill from '../models/RecoveryDrill.js';
import { buildGraphs, analyzeImpact } from '../utils/graph.js';
import { checklistFor, getScenario } from '../utils/failureScenarios.js';
import { scoreRecoveryReadiness } from '../utils/recoveryScore.js';
import { DEMO_USERS, DEMO_PASSWORD, DEMO_SERVICES, DEMO_EDGES, DEMO_SIMULATIONS, DEMO_DRILLS } from './demo-data.mjs';

const RESET = process.argv.includes('--reset');
const MIN = 60000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** Force a document's history backwards (Mongoose would otherwise stamp now).
 *  strict:false is required because createdAt/updatedAt are timestamp-managed,
 *  not schema paths, and would otherwise be dropped from the update. */
async function backdate(Model, id, createdAt) {
  await Model.updateOne(
    { _id: id },
    { $set: { createdAt, updatedAt: createdAt } },
    { timestamps: false, strict: false },
  );
}

async function resetDemo() {
  const services = await Service.find({ name: /^demo-/ }).select('_id').lean();
  const ids = services.map((s) => s._id);
  const sims = await Simulation.find({ scenarioName: /^Demo/ }).select('_id').lean();
  const simIds = sims.map((s) => s._id);
  const drills = await RecoveryDrill.deleteMany({ simulationId: { $in: simIds } });
  const users = await User.deleteMany({ email: /@restorex\.demo$/ });
  const simsDeleted = await Simulation.deleteMany({ _id: { $in: simIds } });
  const deps = await Dependency.deleteMany({ $or: [{ sourceServiceId: { $in: ids } }, { dependsOnServiceId: { $in: ids } }] });
  const servicesDeleted = await Service.deleteMany({ _id: { $in: ids } });
  console.log(`[seed] reset: ${users.deletedCount} users, ${servicesDeleted.deletedCount} services, `
    + `${deps.deletedCount} dependencies, ${simsDeleted.deletedCount} simulations, ${drills.deletedCount} drills`);
}

async function seedUsers() {
  let made = 0;
  for (const u of DEMO_USERS) {
    const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const existing = await User.findOne({ email: u.email });
    if (existing) { await User.updateOne({ _id: existing._id }, { $set: { name: u.name, role: u.role } }); continue; }
    await User.create({ ...u, passwordHash: hash });
    made += 1;
  }
  return made;
}

async function seedServices() {
  const byKey = {};
  for (const s of DEMO_SERVICES) {
    const { key, ...fields } = s;
    byKey[key] = await Service.findOneAndUpdate({ name: fields.name }, { $set: fields }, { new: true, upsert: true });
  }
  for (const [source, target] of DEMO_EDGES) {
    await Dependency.findOneAndUpdate(
      { sourceServiceId: byKey[source]._id, dependsOnServiceId: byKey[target]._id },
      { $set: {} },
      { upsert: true, setDefaultsOnInsert: true },
    );
  }
  return byKey;
}

/** Run the app's own graph analysis, exactly as POST /api/simulations does. */
async function runSimulation(spec, byKey, scenarioName, at) {
  const failed = byKey[spec.service];
  const [allServices, allDeps] = await Promise.all([Service.find().lean(), Dependency.find().lean()]);
  const liveDeps = allDeps.filter((d) => allServices.some((s) => String(s._id) === String(d.sourceServiceId))
    && allServices.some((s) => String(s._id) === String(d.dependsOnServiceId)));
  const { dependents } = buildGraphs(liveDeps);
  const { direct, indirect, total, maxDepth, severity } = analyzeImpact(dependents, String(failed._id));
  const byId = new Map(allServices.map((s) => [String(s._id), s]));
  const snap = (e) => {
    const s = byId.get(e.id);
    return s && { serviceId: s._id, name: s.name, type: s.type, rto: s.rto, rpo: s.rpo, depth: e.depth, path: e.path };
  };
  const directly = direct.map(snap).filter(Boolean);
  const indirectly = indirect.map(snap).filter(Boolean);

  const created = await Simulation.create({
    failedServiceId: failed._id,
    scenarioName,
    failureType: spec.failureType,
    environment: 'simulated',
    status: 'completed',
    affectedServices: [...directly, ...indirectly],
    summary: { totalAffected: total, directCount: directly.length, indirectCount: indirectly.length, maxDepth, severity },
  });
  await backdate(Simulation, created._id, at);
  return { simulation: created, affected: [...directly, ...indirectly] };
}

/** Dependency outcomes the team would plausibly have recorded for a drill. */
function verificationsFor(spec, affected) {
  if (spec.status === 'in_progress') return []; // nothing signed off yet
  const strict = spec.status === 'completed' && spec.evidence?.integrityVerified;
  return affected.map((a, i) => ({
    serviceName: a.name,
    status: strict ? 'recovered' : (i === 0 ? 'failed' : i % 2 ? 'partial' : 'recovered'),
    note: strict ? 'Demo evidence: health check green after restore.' : 'Demo evidence: partial verification only.',
  }));
}

async function seedDrill(spec, sim, affected, at) {
  const failed = await Service.findById(sim.failedServiceId).lean();
  const labels = checklistFor(sim.failureType);
  const steps = labels.map((label, i) => {
    const status = spec.steps?.[i] || 'pending';
    return { label, status, completed: status === 'completed' };
  });
  const finished = spec.status === 'completed' || spec.status === 'failed';
  const ev = spec.evidence || {};
  const drill = await RecoveryDrill.create({
    simulationId: sim._id,
    failureType: sim.failureType,
    checklistSource: 'template',
    checklistSteps: steps,
    actualRecoveryTime: finished ? spec.recoveryMinutes : null,
    elapsedMinutes: finished ? (spec.hoursSpent || 0) * 60 : null, // whole drill window, longer than the recovery itself
    estimatedDataLoss: finished ? spec.dataLossMinutes : null,
    rto: failed.rto,
    rpo: failed.rpo,
    recoveryEvidence: finished
      ? {
        backupVerification: {
          restored: Boolean(ev.restored), backupRef: ev.backupRef || '',
          integrityVerified: Boolean(ev.integrityVerified), verifiedAt: at,
        },
        dependencyVerifications: verificationsFor(spec, affected),
        documentation: ev.docs || {},
      }
      : {},
    status: spec.status,
    startedAt: at,
    completedAt: finished ? new Date(at.getTime() + (spec.hoursSpent || 0) * HOUR) : null,
  });

  // score from the same code the API uses — never a typed-in number
  const breakdown = scoreRecoveryReadiness({
    status: drill.status, rto: drill.rto, rpo: drill.rpo,
    actualRecoveryTime: drill.actualRecoveryTime, estimatedDataLoss: drill.estimatedDataLoss,
    checklistSteps: drill.checklistSteps,
    evidence: {
      backupVerification: drill.recoveryEvidence.backupVerification,
      dependencyVerifications: drill.recoveryEvidence.dependencyVerifications || [],
      documentation: drill.recoveryEvidence.documentation,
    },
    affectedServices: affected.map((a) => a.name),
  });
  drill.scoreBreakdown = { ...breakdown, computedAt: at };
  drill.readinessScore = breakdown.drillComplete ? breakdown.total : null;
  await drill.save();
  await backdate(RecoveryDrill, drill._id, at);
  return drill;
}

await connectDB();
if (RESET) await resetDemo();
const usersMade = await seedUsers();
const byKey = await seedServices();
let sims = 0;
let drills = 0;
for (const spec of DEMO_SIMULATIONS) {
  const at = new Date(Date.now() - spec.daysAgo * DAY);
  const scenario = getScenario(spec.failureType);
  const name = `Demo: ${scenario.label} on ${byKey[spec.service].name}`.slice(0, 120);
  const drillSpec = DEMO_DRILLS.find((d) => d.key === spec.key);
  const existing = await Simulation.findOne({ scenarioName: name }).lean();
  if (existing) { console.log(`[seed] kept existing simulation "${name}"`); continue; }
  const { simulation, affected } = await runSimulation(spec, byKey, name, at);
  sims += 1;
  if (drillSpec) { await seedDrill(drillSpec, simulation, affected, new Date(at.getTime() + 20 * MIN)); drills += 1; }
}
console.log(`[seed] demo data ready: ${usersMade} new user(s), ${DEMO_SERVICES.length} services, `
  + `${DEMO_EDGES.length} dependencies, ${sims} simulations, ${drills} drills.`);
console.log(`[seed] sign in with admin@restorex.demo / engineer@restorex.demo / viewer@restorex.demo `
  + `and the password "${DEMO_PASSWORD}".`);
await mongoose.disconnect();
process.exit(0);
