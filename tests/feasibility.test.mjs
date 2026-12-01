import test from 'node:test';
import assert from 'node:assert/strict';
import { lib } from './load.mjs';

test('knowledge base: ten addressable clauses with unique ids and titles', () => {
  assert.equal(lib.CLAUSES.length, 10);
  assert.deepEqual(lib.CLAUSES.map((c) => c.id), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(new Set(lib.CLAUSES.map((c) => c.title)).size, 10);
});

test('the excerpt is labelled simplified and possibly out of date', () => {
  assert.match(lib.BYLAW_HEADER, /simplified excerpt/);
  assert.match(lib.BYLAW_FOOTER, /may not reflect the current official bylaw/);
});

test('laneway house height is deliberately absent (the designed "not covered" case)', () => {
  const laneway = lib.clauseById(10).text;
  assert.match(laneway, /not detailed in this excerpt/);
  assert.doesNotMatch(laneway, /storey|metre|\bm\b/);
});

test('worked example: 10 x 37 m lot gives a 162.6 m2 footprint', () => {
  const r = lib.computeFeasibility(10, 37, false);
  assert.equal(r.lotArea, 370);
  assert.equal(r.buildableFootprint, 162.6); // (10 - 2 x 1.2) x (37 - 4.9 - 10.7)
  assert.equal(r.qualifiesFor, '3 to 4 units');
});

test('rental bonus changes FSR 0.70 -> 1.00 and floors 1 -> 2', () => {
  const base = lib.computeFeasibility(10, 37, false);
  const bonus = lib.computeFeasibility(10, 37, true);
  assert.equal(base.farUsed, 0.7);
  assert.equal(bonus.farUsed, 1.0);
  assert.equal(base.estimatedFloors, 1);
  assert.equal(bonus.estimatedFloors, 2);
  assert.equal(bonus.estimatedGFA, 325.3);
});

test('unit-count tiers use inclusive thresholds on both frontage and area', () => {
  assert.equal(lib.computeFeasibility(10.0, 30.6, false).qualifiesFor, '3 to 4 units'); // exactly 306 m2
  assert.match(lib.computeFeasibility(9.9, 40, false).qualifiesFor, /below the multiplex minimum/); // frontage short
  assert.match(lib.computeFeasibility(10.5, 29, false).qualifiesFor, /below the multiplex minimum/); // area short
  assert.equal(lib.computeFeasibility(13.4, 34.7, false).qualifiesFor, '4 to 5 units');
  assert.equal(lib.computeFeasibility(15.1, 37, false).qualifiesFor, '6 units (strata), or up to 8 with secured rental');
});

test('storeys are capped at 3 even when FSR would allow more', () => {
  // Narrow lot: footprint (4 - 2.4) x 21.4 = 34.24 m2 on a 148 m2 lot; FSR 1.0 alone would allow floor(148 / 34.24) = 4.
  const r = lib.computeFeasibility(4, 37, true);
  assert.equal(Math.floor((r.farUsed * r.lotArea) / r.buildableFootprint), 4);
  assert.equal(r.estimatedFloors, 3);
});

test('a lot shallower than the front plus rear setbacks has no buildable footprint', () => {
  const r = lib.computeFeasibility(12, 15, false); // 15 < 4.9 + 10.7
  assert.equal(r.buildableFootprint, 0);
  assert.equal(r.estimatedFloors, 0);
});
