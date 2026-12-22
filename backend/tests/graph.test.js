/**
 * tests/graph.test.js — unit tests for the BFS blast-radius algorithm.
 * Edge convention everywhere: { sourceServiceId: X, dependsOnServiceId: Y }
 * means "X depends on Y", so Y failing can break X.
 * Run with:  npm test   (Node built-in test runner, no DB needed)
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  buildGraphs, wouldCreateCycle, collectAffected, analyzeImpact, computeSeverity,
} = require('../utils/graph');

/** edges → dependents map. edges = [dependent, dependency] pairs. */
function dependentsOf(...edges) {
  return buildGraphs(
    edges.map(([dependent, dependency]) => ({ sourceServiceId: dependent, dependsOnServiceId: dependency }))
  ).dependents;
}

// The spec example: Frontend → Backend API → MongoDB
const CHAIN = dependentsOf(['Frontend', 'Backend API'], ['Backend API', 'MongoDB']);

test('spec example: MongoDB fails → Backend API, then Frontend', () => {
  const r = analyzeImpact(CHAIN, 'MongoDB');
  assert.equal(r.total, 2);
  assert.deepEqual(r.direct.map((a) => a.id), ['Backend API']);
  assert.deepEqual(r.indirect.map((a) => a.id), ['Frontend']);
  assert.deepEqual(r.direct[0], { id: 'Backend API', depth: 1, path: ['MongoDB', 'Backend API'] });
  assert.equal(r.maxDepth, 2);
  assert.equal(r.severity, 'medium');
});

test('direction matters: Frontend fails → nothing upstream is hurt', () => {
  const r = analyzeImpact(CHAIN, 'Frontend');
  assert.equal(r.total, 0);
  assert.deepEqual(r.direct, []);
  assert.deepEqual(r.indirect, []);
  assert.equal(r.severity, 'none');
});

test('failed service itself is never in the affected list', () => {
  // MongoDB is also a dependent-of entry source elsewhere; still excluded.
  const r = analyzeImpact(CHAIN, 'MongoDB');
  const ids = [...r.direct, ...r.indirect].map((a) => a.id);
  assert.ok(!ids.includes('MongoDB'));
});

test('BFS visits nearer tiers before farther ones', () => {
  const ids = collectAffected(CHAIN, 'MongoDB').map((a) => a.id);
  assert.deepEqual(ids, ['Backend API', 'Frontend']);
});

test('diamond dependency: shared victim counted exactly once', () => {
  // D depends on B and C; both B and C depend on A.
  const g = dependentsOf(['B', 'A'], ['C', 'A'], ['D', 'B'], ['D', 'C']);
  const r = analyzeImpact(g, 'A');
  assert.equal(r.total, 3);
  assert.deepEqual(r.direct.map((a) => a.id).sort(), ['B', 'C']);
  assert.deepEqual(r.indirect.map((a) => a.id), ['D']);
  const d = r.indirect[0];
  assert.equal(d.depth, 2);
  assert.equal(d.path.length, 3); // A → (B|C) → D, one shortest path only
});

test('circular dependencies terminate and still exclude the failed node', () => {
  // cycle in the data (controller would block it, but traversal must be safe):
  // A depends on B, B depends on C, C depends on A.
  const g = dependentsOf(['A', 'B'], ['B', 'C'], ['C', 'A']);
  const r = analyzeImpact(g, 'B');
  assert.equal(r.total, 2);
  assert.deepEqual(r.direct.map((a) => a.id), ['A']);
  assert.deepEqual(r.indirect.map((a) => a.id), ['C']);
  const ids = [...r.direct, ...r.indirect].map((a) => a.id);
  assert.ok(!ids.includes('B'));
});

test('self-loop edge is safe (service depends on itself in bad data)', () => {
  const g = dependentsOf(['A', 'A']);
  const r = analyzeImpact(g, 'A');
  assert.equal(r.total, 0);
  assert.equal(r.severity, 'none');
});

test('missing / unknown service id returns an empty, safe result', () => {
  const r = analyzeImpact(CHAIN, 'Ghost Service');
  assert.equal(r.total, 0);
  assert.equal(r.maxDepth, 0);
  assert.equal(r.severity, 'none');
});

test('empty graph is safe', () => {
  const r = analyzeImpact(new Map(), 'Anything');
  assert.equal(r.total, 0);
  assert.equal(r.severity, 'none');
});

test('severity: 1 victim → low, 2–4 → medium, 5–9 → high, ≥10 → critical', () => {
  assert.equal(computeSeverity(0, 0), 'none');
  assert.equal(computeSeverity(1, 1), 'low');
  assert.equal(computeSeverity(2, 1), 'medium');
  assert.equal(computeSeverity(4, 2), 'medium');
  assert.equal(computeSeverity(5, 1), 'high');
  assert.equal(computeSeverity(9, 2), 'high');
  assert.equal(computeSeverity(10, 1), 'critical');
});

test('severity escalates one level for deep cascades (depth ≥ 3)', () => {
  // X1 → X2 → X3 → W: W fails, 3 victims, deepest hop is 3.
  const g = dependentsOf(['X1', 'W'], ['X2', 'X1'], ['X3', 'X2']);
  const r = analyzeImpact(g, 'W');
  assert.equal(r.total, 3);
  assert.equal(r.maxDepth, 3);
  assert.equal(r.severity, 'high'); // would be "medium" without the cascade bump
});

test('severity bump never exceeds critical', () => {
  assert.equal(computeSeverity(20, 5), 'critical');
});

test('wide fan-out: 12 direct dependents → critical', () => {
  const edges = Array.from({ length: 12 }, (_, i) => [`svc-${i}`, 'shared-cache']);
  const r = analyzeImpact(dependentsOf(...edges), 'shared-cache');
  assert.equal(r.total, 12);
  assert.equal(r.direct.length, 12);
  assert.equal(r.severity, 'critical');
});

test('buildGraphs produces both directions of every edge', () => {
  const { dependsOn, dependents } = buildGraphs([
    { sourceServiceId: 'Frontend', dependsOnServiceId: 'Backend API' },
  ]);
  assert.deepEqual(dependsOn.get('Frontend'), ['Backend API']);
  assert.deepEqual(dependents.get('Backend API'), ['Frontend']);
  assert.equal(dependents.get('Frontend'), undefined);
});

test('wouldCreateCycle catches self, direct and indirect cycles', () => {
  const { dependsOn } = buildGraphs([
    { sourceServiceId: 'A', dependsOnServiceId: 'B' },
    { sourceServiceId: 'B', dependsOnServiceId: 'C' },
  ]);
  assert.equal(wouldCreateCycle(dependsOn, 'A', 'A'), true); // self-loop
  assert.equal(wouldCreateCycle(dependsOn, 'C', 'A'), true); // C→A closes A→B→C
  assert.equal(wouldCreateCycle(dependsOn, 'A', 'C'), false); // safe addition
});
