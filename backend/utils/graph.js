/**
 * utils/graph.js — pure functions over the dependency graph
 * (edges point from a service to what it depends on: source → dependsOn).
 * Used for cycle prevention and blast-radius analysis. IDs are strings.
 */

/**
 * Build both edge maps from Dependency docs (or plain {source, dependsOn}).
 * @returns {{ dependsOn: Map<string,string[]>, dependents: Map<string,string[]> }}
 */
function buildGraphs(dependencies) {
  const dependsOn = new Map(); // service → what it needs
  const dependents = new Map(); // service → who needs it
  for (const dep of dependencies) {
    const from = String(dep.sourceServiceId);
    const to = String(dep.dependsOnServiceId);
    if (!dependsOn.has(from)) dependsOn.set(from, []);
    dependsOn.get(from).push(to);
    if (!dependents.has(to)) dependents.set(to, []);
    dependents.get(to).push(from);
  }
  return { dependsOn, dependents };
}

/**
 * Would adding edge source → dependsOn create a cycle?
 * A cycle exists iff dependsOn can already reach source by following
 * existing dependency edges (or the edge is a self-loop).
 */
function wouldCreateCycle(dependsOnMap, sourceId, dependsOnId) {
  const source = String(sourceId);
  const target = String(dependsOnId);
  if (source === target) return true;

  const queue = [target];
  const seen = new Set([target]);
  while (queue.length) {
    const node = queue.shift();
    if (node === source) return true;
    for (const next of dependsOnMap.get(node) || []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

/**
 * Blast radius: every service that (transitively) depends on failedId.
 * BFS over the "dependents" map, tracking depth and the path taken.
 * @returns {Array<{id:string, depth:number, path:string[]}>}
 */
function collectAffected(dependentsMap, failedId) {
  const start = String(failedId);
  const results = [];
  const seen = new Set([start]);
  let frontier = [{ id: start, path: [start] }];

  while (frontier.length) {
    const nextFrontier = [];
    for (const { id, path } of frontier) {
      for (const dependent of dependentsMap.get(id) || []) {
        if (seen.has(dependent)) continue;
        seen.add(dependent);
        const entry = { id: dependent, depth: path.length, path: [...path, dependent] };
        results.push(entry);
        nextFrontier.push(entry);
      }
    }
    frontier = nextFrontier;
  }
  return results;
}

const SEVERITY_LEVELS = ['none', 'low', 'medium', 'high', 'critical'];

/**
 * Impact severity, from blast radius size + cascade depth.
 * Base level by number of affected services:
 *   0 → none | 1 → low | 2–4 → medium | 5–9 → high | ≥10 → critical
 * Then escalate one level (max critical) when the cascade reaches
 * depth ≥ 3 — a failure that penetrates several tiers is worse than
 * the same count of one-hop victims.
 * @param {number} totalAffected
 * @param {number} maxDepth deepest affected hop (0 when nothing affected)
 * @returns {'none'|'low'|'medium'|'high'|'critical'}
 */
function computeSeverity(totalAffected, maxDepth = 0) {
  let level;
  if (totalAffected <= 0) level = 0;
  else if (totalAffected === 1) level = 1;
  else if (totalAffected <= 4) level = 2;
  else if (totalAffected <= 9) level = 3;
  else level = 4;
  if (totalAffected > 0 && maxDepth >= 3) level = Math.min(level + 1, SEVERITY_LEVELS.length - 1);
  return SEVERITY_LEVELS[level];
}

/**
 * Full failure-impact analysis for one failed service (pure — no DB).
 * BFS over the "dependents" edges: A → B means "A depends on B", so a
 * failure of B spreads to A. The failed service itself is never listed.
 * depth 1 = directly affected (depended on the failed service directly),
 * depth ≥ 2 = indirectly affected (reached through another victim).
 * Circular edges are safe: every node is enqueued at most once.
 * @returns {{direct: Array, indirect: Array, total: number,
 *            maxDepth: number, severity: string}}
 */
function analyzeImpact(dependentsMap, failedId) {
  const affected = collectAffected(dependentsMap, failedId);
  const direct = affected.filter((a) => a.depth === 1);
  const indirect = affected.filter((a) => a.depth > 1);
  const maxDepth = affected.reduce((max, a) => Math.max(max, a.depth), 0);
  return {
    direct,
    indirect,
    total: affected.length,
    maxDepth,
    severity: computeSeverity(affected.length, maxDepth),
  };
}

module.exports = { buildGraphs, wouldCreateCycle, collectAffected, computeSeverity, analyzeImpact, SEVERITY_LEVELS };
