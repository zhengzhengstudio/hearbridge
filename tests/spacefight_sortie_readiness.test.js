'use strict';

/**
 * 出战整备（站内探索 → 出击增益）纯逻辑与战斗接入回归测试。
 * 必须通过 npm run test:simulation 提供 SPACEFIGHT_COCOS_COMPILED_CORE。
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const {
  computeSortieReadiness,
  hasSortieReadiness,
  readinessSummary,
} = require(path.join(compiledCoreRoot, 'SortieReadiness.js'));
const { CombatSimulation } = require(path.join(compiledCoreRoot, 'CombatSimulation.js'));

const BASE_MISSION = {
  id: 'sortie-readiness-test',
  objective: { type: 'eliminate', target: 99 },
  enemies: [{ id: 'dummy', kind: 'interceptor', position: { x: 0, y: 0, z: -60 } }],
};

test('空整备：无增益，倍率全为 1', () => {
  for (const input of [null, undefined, {}, { cores: 0, patrolRuns: 0, freightDelivered: false }]) {
    const ready = computeSortieReadiness(input);
    assert.equal(ready.damage, 1);
    assert.equal(ready.fireRate, 1);
    assert.equal(ready.energy, 1);
    assert.equal(hasSortieReadiness(ready), false);
  }
});

test('核心收集线性加火力：每枚 +8%，最多 5 枚 +40%', () => {
  assert.equal(computeSortieReadiness({ cores: 1 }).damage, 1.08);
  assert.equal(computeSortieReadiness({ cores: 3 }).damage, 1.24);
  assert.equal(computeSortieReadiness({ cores: 5 }).damage, 1.4);
  // 上限钳制：超过 5 枚不会继续膨胀
  assert.equal(computeSortieReadiness({ cores: 99 }).damage, 1.4);
  assert.equal(computeSortieReadiness({ cores: 5 }).fullCore, true);
  assert.equal(computeSortieReadiness({ cores: 4 }).fullCore, false);
});

test('巡检轮数加射速：武器冷却按 0.9 递减，最多 3 轮', () => {
  const one = computeSortieReadiness({ patrolRuns: 1 });
  const three = computeSortieReadiness({ patrolRuns: 3 });
  assert.ok(one.fireRate < 1);
  assert.ok(three.fireRate < one.fireRate);
  assert.equal(computeSortieReadiness({ patrolRuns: 99 }).fireRate, three.fireRate);
});

test('货运交付降能耗；非法数值安全退化', () => {
  assert.equal(computeSortieReadiness({ freightDelivered: true }).energy, 0.82);
  assert.equal(computeSortieReadiness({ freightDelivered: false }).energy, 1);
  assert.equal(computeSortieReadiness({ cores: NaN, patrolRuns: -2 }).damage, 1);
});

test('整备摘要中英双语，有增益才提示', () => {
  assert.match(readinessSummary(computeSortieReadiness({ cores: 5, patrolRuns: 3, freightDelivered: true })), /火力 \+40%/);
  assert.match(readinessSummary(computeSortieReadiness({ cores: 5, patrolRuns: 3, freightDelivered: true })), /射速 \+[0-9]+%/);
  assert.match(readinessSummary(computeSortieReadiness({ cores: 5, patrolRuns: 3, freightDelivered: true })), /能耗 -18%/);
  assert.match(readinessSummary(computeSortieReadiness({ cores: 3 }), false), /DMG \+24%/);
  assert.doesNotMatch(readinessSummary(computeSortieReadiness(null)), /火力|DMG/);
});

test('离港注入整备：快照输出增益且火力倍率生效', () => {
  const sim = new CombatSimulation({ mission: BASE_MISSION, seed: 41 });
  sim.serviceAtOutpost();
  const snapshot = sim.departOutpost(0, false, {
    cores: 5, patrolRuns: 2, freightDelivered: true,
  });
  assert.equal(snapshot.sortieReadiness.damage, 1.4);
  assert.equal(snapshot.sortieReadiness.energy, 0.82);
  assert.ok(snapshot.sortieReadiness.fireRate < 1);
});

test('返航进站清零整备：快照增益回到基准', () => {
  const sim = new CombatSimulation({ mission: BASE_MISSION, seed: 42 });
  sim.serviceAtOutpost();
  sim.departOutpost(0, false, { cores: 5, patrolRuns: 3, freightDelivered: true });
  const afterReturn = sim.serviceAtOutpost();
  assert.equal(afterReturn.sortieReadiness.damage, 1);
  assert.equal(afterReturn.sortieReadiness.fireRate, 1);
  assert.equal(afterReturn.sortieReadiness.energy, 1);
});

test('不传整备输入：离港保持基准战力（向后兼容）', () => {
  const sim = new CombatSimulation({ mission: BASE_MISSION, seed: 43 });
  sim.serviceAtOutpost();
  const snapshot = sim.departOutpost(0, false);
  assert.equal(snapshot.sortieReadiness.damage, 1);
  assert.equal(hasSortieReadiness(snapshot.sortieReadiness), false);
});
