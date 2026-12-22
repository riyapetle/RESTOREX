/**
 * tests/failureScenarios.test.js — scenario catalog + drill scoring.
 * Run with: npm test
 */
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  FAILURE_TYPES, defaultFailureTypeFor, isFailureType, getScenario,
  checklistFor, listScenarios,
} = require('../utils/failureScenarios');
const { compareObjective, checklistFactor } = require('../utils/readiness');
// the 100-point rubric itself is covered in tests/recoveryScore.test.js

test('catalog has exactly the five required scenarios', () => {
  assert.deepEqual(FAILURE_TYPES, [
    'database_failure', 'backend_api_failure', 'storage_failure',
    'network_disruption', 'application_service_failure',
  ]);
});

test('every scenario has a label, description and 6-step checklist', () => {
  for (const type of FAILURE_TYPES) {
    const s = getScenario(type);
    assert.ok(s, `${type} missing from catalog`);
    assert.ok(s.label.length > 0);
    assert.ok(s.description.length > 0);
    assert.equal(s.checklist.length, 6, `${type} checklist length`);
  }
});

test('checklistFor returns a fresh copy, null for unknown type', () => {
  const a = checklistFor('database_failure');
  const b = checklistFor('database_failure');
  assert.deepEqual(a, b);
  a.push('mutated');
  assert.equal(checklistFor('database_failure').length, 6, 'must not expose internal array');
  assert.equal(checklistFor('meteor_strike'), null);
  assert.equal(checklistFor(null), null);
});

test('defaultFailureTypeFor maps service types, null when unknown', () => {
  assert.equal(defaultFailureTypeFor('database'), 'database_failure');
  assert.equal(defaultFailureTypeFor('backend'), 'backend_api_failure');
  assert.equal(defaultFailureTypeFor('storage'), 'storage_failure');
  assert.equal(defaultFailureTypeFor('frontend'), 'application_service_failure');
  assert.equal(defaultFailureTypeFor('cache'), null);
});

test('isFailureType accepts only the five ids', () => {
  assert.equal(isFailureType('network_disruption'), true);
  assert.equal(isFailureType('NETWORK_DISRUPTION'), false);
  assert.equal(isFailureType(''), false);
});

test('listScenarios returns the catalog in order for UIs', () => {
  const list = listScenarios();
  assert.equal(list.length, 5);
  assert.deepEqual(list.map((x) => x.failureType), FAILURE_TYPES);
  for (const item of list) {
    assert.ok(item.label && item.description);
    assert.equal(item.checklistSteps.length, 6);
  }
});

test('compareObjective: within, exceeded and missing values', () => {
  assert.deepEqual(compareObjective(60, 45), { target: 60, actual: 45, within: true, delta: -15 });
  assert.deepEqual(compareObjective(60, 60), { target: 60, actual: 60, within: true, delta: 0 });
  assert.deepEqual(compareObjective(60, 90), { target: 60, actual: 90, within: false, delta: 30 });
  assert.deepEqual(compareObjective(60, null), { target: 60, actual: null, within: false, delta: null });
  assert.deepEqual(compareObjective(null, 30), { target: null, actual: 30, within: false, delta: null });
});

test('checklistFactor counts status, not just legacy boolean', () => {
  const steps = [
    { label: 'a', status: 'completed', completed: true },
    { label: 'b', status: 'failed', completed: false },
    { label: 'c', status: 'pending', completed: false },
    { label: 'legacy-true', completed: true }, // old doc, no status field
  ];
  assert.equal(checklistFactor(steps), 0.5); // a + legacy-true of 4
  assert.equal(checklistFactor([]), 0);
  assert.equal(checklistFactor(null), 0);
});

test('readiness helpers stay exported for the report renderer', () => {
  assert.equal(typeof compareObjective, 'function');
  assert.equal(typeof checklistFactor, 'function');
});
