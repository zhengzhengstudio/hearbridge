'use strict';

/** 联机协同（共享战利品 + 远端位姿插值）纯逻辑回归测试。 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const {
  SHARED_LOOT_CONFIG,
  createCoopLootLedger,
  reconcileSharedLoot,
  createRemotePose,
  applyRemoteFrame,
  stepRemotePose,
} = require(path.join(compiledCoreRoot, 'CoopSharedLoot.js'));

const frame = (seq, score, overrides = {}) => ({
  clientId: 'pilot-2',
  seq,
  elapsed: seq * 0.16,
  score,
  position: { x: 0, y: 0, z: 0 },
  forward: { x: 0, y: 0, z: -1 },
  ...overrides,
});

test('共享分账：首次建立基线不发奖，只认真实增长', () => {
  const ledger = createCoopLootLedger();
  const first = reconcileSharedLoot(ledger, frame(1, 120));
  assert.equal(first.credit, 0);
  assert.equal(first.reason, 'reset');
  const second = reconcileSharedLoot(first.ledger, frame(2, 170));
  assert.equal(second.reason, 'kill-share');
  assert.equal(second.credit, Math.round(50 * SHARED_LOOT_CONFIG.creditPerScore));
  assert.equal(second.ledger.credited, second.credit);
});

test('共享分账：重复帧/乱序旧分数不重复计入', () => {
  const ledger = reconcileSharedLoot(createCoopLootLedger(), frame(1, 100)).ledger;
  const gain = reconcileSharedLoot(ledger, frame(2, 200));
  assert.ok(gain.credit > 0);
  const duplicate = reconcileSharedLoot(gain.ledger, frame(2, 200));
  assert.equal(duplicate.credit, 0);
  assert.equal(duplicate.reason, 'duplicate');
  const rollback = reconcileSharedLoot(gain.ledger, frame(3, 150));
  assert.equal(rollback.credit, 0);
  assert.equal(rollback.reason, 'reset');
});

test('共享分账：远端重开一局重置基线，不倒扣本端', () => {
  const ledger = reconcileSharedLoot(createCoopLootLedger(), frame(1, 500)).ledger;
  const reset = reconcileSharedLoot(ledger, frame(2, 0));
  assert.equal(reset.ledger.lastScore['pilot-2'], 0);
  assert.equal(reset.ledger.credited, 0);
  assert.equal(reset.credit, 0);
});

test('共享分账：异常数据不污染账本', () => {
  const ledger = createCoopLootLedger();
  assert.equal(reconcileSharedLoot(ledger, null).reason, 'none');
  const dirty = reconcileSharedLoot(ledger, frame(1, Number.NaN));
  assert.equal(dirty.reason, 'none');
  assert.deepEqual(dirty.ledger, ledger);
});

test('共享分账：每趟上限生效，不会无限放大', () => {
  let ledger = reconcileSharedLoot(createCoopLootLedger(), frame(1, 0)).ledger;
  let result;
  for (let index = 2; index < 40; index += 1) {
    result = reconcileSharedLoot(ledger, frame(index, index * 1000));
    ledger = result.ledger;
  }
  assert.equal(ledger.credited, SHARED_LOOT_CONFIG.maxPerSortie);
  assert.equal(result.reason, 'capped');
});

test('远端位姿：首帧直接建立，后续帧指数平滑不瞬移', () => {
  const pose = createRemotePose(frame(1, 0, { position: { x: 0, y: 0, z: 0 } }));
  const next = applyRemoteFrame(pose, frame(2, 0, { position: { x: 100, y: 0, z: 0 } }), 0.5);
  assert.equal(next.position.x, 50);
  const next2 = applyRemoteFrame(next, frame(3, 0, { position: { x: 100, y: 0, z: 0 } }), 0.5);
  assert.equal(next2.position.x, 75);
});

test('远端位姿：速度/开火状态不再写死，可用航位推算填补帧间隔', () => {
  const pose = createRemotePose(frame(1, 0, {
    velocity: { x: 10, y: 0, z: 0 },
    firing: true,
    boosting: true,
  }));
  assert.equal(pose.firing, true);
  assert.equal(pose.boosting, true);
  const advanced = stepRemotePose(pose, 0.2);
  assert.equal(advanced.position.x, 2);
  assert.ok(advanced.sinceUpdate > 0);
  const synced = applyRemoteFrame(advanced, frame(2, 0, { firing: false, boosting: false }), 0.8);
  assert.equal(synced.firing, false);
  assert.equal(synced.boosting, false);
  assert.equal(synced.sinceUpdate, 0);
});

test('远端位姿：非法 forward 回退到默认朝向', () => {
  const pose = createRemotePose(frame(1, 0, { forward: { x: 0, y: 0, z: 0 } }));
  assert.deepEqual(pose.forward, { x: 0, y: 0, z: -1 });
});
