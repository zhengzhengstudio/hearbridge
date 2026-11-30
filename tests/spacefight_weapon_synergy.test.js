'use strict';

/** 武器协同（元素反应）纯逻辑回归测试。 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const {
  ELEMENT_DURATION,
  elementForWeapon,
  reactionFor,
  applyElementHit,
  decayElement,
  createSynergySnapshot,
} = require(path.join(compiledCoreRoot, 'WeaponSynergy.js'));

test('武器元素映射：8 主 + 6 副全覆盖，未知 id 回退动能', () => {
  assert.equal(elementForWeapon('pulse'), 'kinetic');
  assert.equal(elementForWeapon('rail'), 'kinetic');
  assert.equal(elementForWeapon('plasma'), 'thermal');
  assert.equal(elementForWeapon('beam'), 'thermal');
  assert.equal(elementForWeapon('ion'), 'ion');
  assert.equal(elementForWeapon('scatter'), 'explosive');
  assert.equal(elementForWeapon('missile-primary'), 'explosive');
  assert.equal(elementForWeapon('torpedo'), 'explosive');
  assert.equal(elementForWeapon('mine'), 'explosive');
  assert.equal(elementForWeapon('unknown-weapon'), 'kinetic');
});

test('四种反应：顺序无关，同元素不反应，无关组合不反应', () => {
  assert.equal(reactionFor('thermal', 'explosive').id, 'overload');
  assert.equal(reactionFor('explosive', 'thermal').id, 'overload');
  assert.equal(reactionFor('ion', 'kinetic').id, 'superconduct');
  assert.equal(reactionFor('ion', 'thermal').id, 'chain');
  assert.equal(reactionFor('kinetic', 'explosive').id, 'shatter');
  assert.equal(reactionFor('kinetic', 'kinetic'), null);
  assert.equal(reactionFor('ion', 'explosive'), null);
});

test('applyElementHit：首次命中只挂元素，不产生额外伤害', () => {
  const outcome = applyElementHit(null, 'thermal', 20);
  assert.equal(outcome.reaction, null);
  assert.equal(outcome.bonusDamage, 0);
  assert.equal(outcome.state.element, 'thermal');
  assert.equal(outcome.state.remaining, ELEMENT_DURATION);
});

test('applyElementHit：异元素接续触发反应并给额外伤害', () => {
  const outcome = applyElementHit({ element: 'thermal', remaining: 2 }, 'explosive', 20);
  assert.equal(outcome.reaction.id, 'overload');
  assert.equal(outcome.bonusDamage, 17); // 20 * 0.85
  assert.equal(outcome.reaction.splashRadius > 0, true);
  assert.equal(outcome.state.element, 'explosive');
});

test('同元素高频开火只续期不刷反应', () => {
  const outcome = applyElementHit({ element: 'thermal', remaining: 0.2 }, 'thermal', 100);
  assert.equal(outcome.reaction, null);
  assert.equal(outcome.bonusDamage, 0);
  assert.equal(outcome.state.remaining, ELEMENT_DURATION);
});

test('超导：减速 + 易伤，供后续输出开窗口', () => {
  const outcome = applyElementHit({ element: 'kinetic', remaining: 3 }, 'ion', 30);
  assert.equal(outcome.reaction.id, 'superconduct');
  assert.equal(outcome.reaction.slowScale < 1, true);
  assert.equal(outcome.reaction.vulnerableScale > 1, true);
  assert.equal(outcome.reaction.duration > 0, true);
});

test('连锁与碎裂：连锁多目标，碎裂单体高伤', () => {
  const chain = applyElementHit({ element: 'thermal', remaining: 3 }, 'ion', 40);
  assert.equal(chain.reaction.id, 'chain');
  assert.equal(chain.reaction.chainCount, 2);
  const shatter = applyElementHit({ element: 'kinetic', remaining: 3 }, 'explosive', 40);
  assert.equal(shatter.reaction.id, 'shatter');
  assert.equal(shatter.bonusDamage, 26);
});

test('残留衰减：到点清除，不会在过期后触发反应', () => {
  const decayed = decayElement({ element: 'thermal', remaining: 0.1 }, 0.2);
  assert.equal(decayed, null);
  const outcome = applyElementHit(decayed, 'explosive', 100);
  assert.equal(outcome.reaction, null);
  assert.equal(outcome.bonusDamage, 0);
});

test('输入防脏：负伤害不会产生负额外伤害', () => {
  const outcome = applyElementHit({ element: 'thermal', remaining: 2 }, 'explosive', -50);
  assert.equal(outcome.bonusDamage, 0);
});

test('快照初始值干净', () => {
  const snapshot = createSynergySnapshot();
  assert.equal(snapshot.element, null);
  assert.equal(snapshot.triggers, 0);
  assert.equal(snapshot.lastReaction, null);
});
