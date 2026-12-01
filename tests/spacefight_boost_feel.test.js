'use strict';

/**
 * 冲刺手感（BoostFeel）纯逻辑回归测试。
 *
 * 覆盖视频「冲刺为什么爽，游戏偷偷做了 5 件事」的 5 条原理：
 * 先停一下 / 方向晚锁 / 三重反馈起手信号 / 冲完不急停 / 墙角让路。
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const {
  BOOST_FEEL_TUNING,
  createBoostFeelState,
  stepBoostFeel,
  cornerAssistPosition,
  boostFeelSnapshot,
} = require(path.join(compiledCoreRoot, 'BoostFeel.js'));

const FRAME = 1 / 60;

test('先停一下：按下 boost 起手 0.05s 位移冻结，随后进入爆发', () => {
  const state = createBoostFeelState();
  const start = stepBoostFeel(state, true, FRAME);
  assert.equal(start.started, true, '起手那一帧要发三重反馈信号');
  assert.equal(start.frozen, true, '起手帧冻结位移');
  assert.equal(state.phase, 'windup');
  assert.equal(state.launches, 1);

  // 0.05s ≈ 3 帧，期间都冻结
  let frozenFrames = 1;
  while (state.phase === 'windup') {
    const step = stepBoostFeel(state, true, FRAME);
    if (step.frozen) frozenFrames += 1;
  }
  assert.ok(frozenFrames >= 3, `起手冻结应覆盖约 3 帧，实际 ${frozenFrames}`);
  assert.equal(state.phase, 'cruise', '起手结束进入持续冲刺');
  assert.equal(stepBoostFeel(state, true, FRAME).frozen, false, '爆发后不再冻结');
});

test('方向晚锁：起手 5 帧内方向仍算数，之后关闭', () => {
  const state = createBoostFeelState();
  stepBoostFeel(state, true, FRAME); // windup
  assert.equal(BOOST_FEEL_TUNING.directionLockFrames, 5);
  let openFrames = 0;
  for (let i = 0; i < 8; i += 1) {
    const step = stepBoostFeel(state, true, FRAME);
    if (step.directionStillOpen) openFrames += 1;
  }
  assert.ok(openFrames > 0 && openFrames <= 5, `晚锁窗口应在 5 帧内，实际 ${openFrames}`);
});

test('冲完不急停：松开 boost 仍维持 boost 速度 0.15s，再回落', () => {
  const state = createBoostFeelState();
  stepBoostFeel(state, true, FRAME);
  for (let i = 0; i < 4; i += 1) stepBoostFeel(state, true, FRAME);
  assert.equal(state.phase, 'cruise');

  const released = stepBoostFeel(state, false, FRAME);
  assert.equal(released.frozen, false);
  assert.equal(released.boostActive, true, '松开那一下仍吃 boost 速度');
  assert.equal(released.speedRatio, 1);

  let tailSteps = 1;
  while (state.phase === 'tail') {
    const step = stepBoostFeel(state, false, FRAME);
    if (step.boostActive) tailSteps += 1;
  }
  assert.ok(tailSteps >= 8, `尾段应维持约 9 帧，实际 ${tailSteps}`);
  assert.equal(state.phase, 'idle');
  assert.equal(stepBoostFeel(state, false, FRAME).boostActive, false, '尾段结束回巡航');
});

test('尾段内重新按下 boost：直接回爆发，不重复起手停顿', () => {
  const state = createBoostFeelState();
  stepBoostFeel(state, true, FRAME);
  for (let i = 0; i < 4; i += 1) stepBoostFeel(state, true, FRAME);
  stepBoostFeel(state, false, FRAME);
  assert.equal(state.phase, 'tail');
  const again = stepBoostFeel(state, true, FRAME);
  assert.equal(again.started, false, '重按不应再次顿帧');
  assert.equal(again.frozen, false);
  assert.equal(again.boostActive, true);
  assert.equal(state.launches, 1, '整段只算一次冲刺起手');
});

test('墙角让路：冲刺贴墙留容差沿切向滑过，普通飞行严格夹回', () => {
  const center = { x: 0, y: 0, z: 0 };
  const position = { x: 10, y: 2, z: 0 };
  const distance = Math.hypot(position.x, position.y, position.z);
  assert.ok(distance < 15, '构造贴墙场景');

  const normal = cornerAssistPosition(position, center, 15, 0.45, false);
  assert.equal(normal.assisted, false);
  assert.ok(Math.abs(Math.hypot(normal.position.x, normal.position.y, normal.position.z) - 15) < 1e-9);

  const slide = cornerAssistPosition(position, center, 15, 0.45, true);
  assert.equal(slide.assisted, true);
  const slideDistance = Math.hypot(slide.position.x, slide.position.y, slide.position.z);
  assert.ok(slideDistance < 15 && slideDistance >= 15 - 0.45 - 1e-6, '滑行半径在容差内');
  const ratio = slide.position.y / slide.position.x;
  assert.ok(Math.abs(ratio - position.y / position.x) < 1e-9, '切向比例不变，即沿墙滑过');

  const far = cornerAssistPosition({ x: 30, y: 0, z: 0 }, center, 15, 0.45, true);
  assert.equal(far.assisted, false, '远离墙不触发');
});

test('快照：暴露冲刺阶段与计数，默认干净', () => {
  const state = createBoostFeelState();
  const initial = boostFeelSnapshot(state);
  assert.equal(initial.phase, 'idle');
  assert.equal(initial.launches, 0);
  assert.equal(initial.cornerAssists, 0);
  assert.equal(initial.frozen, false);
  assert.equal(initial.boostActive, false);

  stepBoostFeel(state, true, FRAME);
  const after = boostFeelSnapshot(state);
  assert.equal(after.launches, 1);
  assert.equal(after.frozen, true);
});

test('数值防脏：负 dt 不推进阶段，冲刺次数不会被连点刷高', () => {
  const state = createBoostFeelState();
  stepBoostFeel(state, true, FRAME);
  stepBoostFeel(state, false, FRAME);
  stepBoostFeel(state, true, -1);
  assert.equal(state.launches, 2);
  stepBoostFeel(state, true, FRAME);
  stepBoostFeel(state, true, FRAME);
  assert.equal(state.launches, 2, '长按不反复起手');
});
