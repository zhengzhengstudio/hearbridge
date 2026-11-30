'use strict';

/** 战斗势能（蓄势 / 精准闪避）纯逻辑回归测试。 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const {
  MOMENTUM_TUNING,
  createMomentumState,
  stepMomentum,
  triggerDodge,
  enemySpeedScale,
  enemyFireRateScale,
  incomingDamageScale,
  outgoingDamageScale,
  isThreatImminent,
  momentumSnapshot,
} = require(path.join(compiledCoreRoot, 'CombatMomentum.js'));

test('蓄势：按住累积，能量耗尽中断，松手不足阈值不发奖励', () => {
  const state = createMomentumState();
  const first = stepMomentum(state, true, 100, 0.2);
  assert.ok(state.charge > 0 && state.charge < 1);
  assert.equal(first.playerSpeedScale, MOMENTUM_TUNING.chargeSpeedScale);
  assert.ok(first.energyDrain > 0);
  const released = stepMomentum(state, false, 90, 0.1);
  assert.equal(released.releasedCharge, 0, '未达阈值不应释放');
  assert.equal(state.chargeWindow, 0);
  assert.equal(stepMomentum(state, true, 0, 0.5).energyDrain, 0, '无能量不应继续蓄势');
});

test('蓄势满后松开：进入加成窗口，窗口到期自动失效', () => {
  const state = createMomentumState();
  stepMomentum(state, true, 100, 2);
  assert.equal(state.charge, 1);
  const released = stepMomentum(state, false, 100, 0.05);
  assert.ok(released.releasedCharge >= MOMENTUM_TUNING.minRelease);
  assert.ok(state.chargeWindow > 0);
  const hit = outgoingDamageScale(state);
  assert.ok(hit.scale > 1.9);
  assert.equal(hit.chargeUsed, true);
  assert.equal(outgoingDamageScale(state).scale, 1, '窗口只能吃一次');
  stepMomentum(state, true, 100, 0.2);
  stepMomentum(state, false, 100, 2);
  assert.equal(outgoingDamageScale(state).chargeUsed, false);
});

test('精准闪避：临界威胁触发完美闪避，普通闪避不触发', () => {
  const perfect = createMomentumState();
  const perfectResult = triggerDodge(perfect, true);
  assert.equal(perfectResult.perfect, true);
  assert.equal(perfect.perfectDodges, 1);
  assert.ok(perfect.slowRemaining > 0);
  assert.equal(perfect.counterReady, true);
  assert.equal(incomingDamageScale(perfect), 0, '无敌帧应完全免伤');
  assert.ok(enemySpeedScale(perfect) < 1);
  assert.ok(enemyFireRateScale(perfect) < 1);

  const normal = createMomentumState();
  const normalResult = triggerDodge(normal, false);
  assert.equal(normalResult.perfect, false);
  assert.equal(normal.counterReady, false);
  assert.equal(enemySpeedScale(normal), 1);
});

test('闪避冷却：冷却中与无敌中都不可重复触发', () => {
  const state = createMomentumState();
  assert.equal(triggerDodge(state, false).accepted, true);
  assert.equal(triggerDodge(state, false).reason, 'already-dodging');
  stepMomentum(state, false, 100, 0.5);
  assert.equal(triggerDodge(state, false).reason, 'cooldown');
  stepMomentum(state, false, 100, 2);
  assert.equal(triggerDodge(state, false).accepted, true);
});

test('完美闪避反击窗口：伤害放大且只消耗一次', () => {
  const state = createMomentumState();
  triggerDodge(state, true);
  const counter = outgoingDamageScale(state);
  assert.ok(counter.scale >= MOMENTUM_TUNING.counterDamageScale);
  assert.equal(counter.counterConsumed, true);
  assert.equal(outgoingDamageScale(state).counterConsumed, false);
});

test('蓄势 + 反击可叠加，构成高手操作上限', () => {
  const state = createMomentumState();
  stepMomentum(state, true, 100, 2);
  stepMomentum(state, false, 100, 0.05);
  triggerDodge(state, true);
  const combined = outgoingDamageScale(state);
  assert.ok(combined.chargeUsed && combined.counterConsumed);
  assert.ok(combined.scale > MOMENTUM_TUNING.maxDamageScale);
});

test('威胁判定：只看正在接近且会在窗口内命中的弹丸', () => {
  const player = { x: 0, y: 0, z: 0 };
  const incoming = [{ position: { x: 0, y: 0, z: 10 }, velocity: { x: 0, y: 0, z: -50 } }];
  const outgoing = [{ position: { x: 0, y: 0, z: 10 }, velocity: { x: 0, y: 0, z: 50 } }];
  const far = [{ position: { x: 0, y: 0, z: 500 }, velocity: { x: 0, y: 0, z: -50 } }];
  assert.equal(isThreatImminent(incoming, player, 1), true);
  assert.equal(isThreatImminent(outgoing, player, 1), false);
  assert.equal(isThreatImminent(far, player, 1), false);
  assert.equal(isThreatImminent([], player, 1), false);
});

test('减速到期：敌方速度与射速恢复，无敌帧结束后恢复承伤', () => {
  const state = createMomentumState();
  triggerDodge(state, true);
  stepMomentum(state, false, 100, 4);
  assert.equal(enemySpeedScale(state), 1);
  assert.equal(enemyFireRateScale(state), 1);
  assert.equal(incomingDamageScale(state), 1);
});

test('快照：HUD 可读取冷却/反击/完美闪避次数', () => {
  const state = createMomentumState();
  let snapshot = momentumSnapshot(state);
  assert.equal(snapshot.dodgeReady, true);
  triggerDodge(state, true);
  snapshot = momentumSnapshot(state);
  assert.equal(snapshot.dodgeReady, false);
  assert.equal(snapshot.counterReady, true);
  assert.equal(snapshot.perfectDodges, 1);
});
