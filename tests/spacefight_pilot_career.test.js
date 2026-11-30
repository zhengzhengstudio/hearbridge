'use strict';

/**
 * 飞行员生涯（段位/评级/战绩/成就/高危悬赏）纯逻辑回归测试。
 * 必须通过 npm run test:simulation 提供 SPACEFIGHT_COCOS_COMPILED_CORE。
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const {
  RANK_TIERS,
  rankForPoints,
  gradeSortie,
  applySortie,
  betterGrade,
  EMPTY_CAREER,
  achievementProgress,
  newlyUnlocked,
  withAchievements,
  bountyPayout,
  bountyLoss,
  BOUNTY_PAYOUT_MULTIPLIER,
  BOUNTY_SAFEBOX_RATIO,
} = require(path.join(compiledCoreRoot, 'PilotCareer.js'));

test('段位天梯：从见习到王牌，门槛单调递增', () => {
  assert.equal(RANK_TIERS.length, 7);
  assert.equal(RANK_TIERS[0].id, 'cadet');
  assert.equal(RANK_TIERS[RANK_TIERS.length - 1].id, 'ace');
  for (let i = 1; i < RANK_TIERS.length; i += 1) {
    assert.ok(RANK_TIERS[i].minPoints > RANK_TIERS[i - 1].minPoints);
  }
});

test('rankForPoints：定位段位与段位内进度', () => {
  assert.equal(rankForPoints(0).tier.id, 'cadet');
  assert.equal(rankForPoints(119).tier.id, 'cadet');
  assert.equal(rankForPoints(120).tier.id, 'bronze');
  assert.equal(rankForPoints(320).tier.id, 'silver');
  assert.equal(rankForPoints(640).tier.id, 'gold');
  assert.equal(rankForPoints(2800).tier.id, 'ace');
  assert.equal(rankForPoints(99999).tier.id, 'ace');
  const mid = rankForPoints(220);
  assert.equal(mid.tier.id, 'bronze');
  assert.equal(mid.current, 100);
  assert.equal(mid.span, 200);
  assert.ok(mid.ratio > 0.49 && mid.ratio < 0.51);
  const ace = rankForPoints(99999);
  assert.equal(ace.next, null);
  assert.equal(ace.ratio, 1);
});

test('rankForPoints：负数/NaN 退化为见习', () => {
  assert.equal(rankForPoints(-50).tier.id, 'cadet');
  assert.equal(rankForPoints(NaN).tier.id, 'cadet');
});

test('评级：高分 S、低分 C，成功撤离才吃生存分', () => {
  const s = gradeSortie({ kills: 15, cargoValue: 200, wave: 4, hullRatio: 0.9, shieldRatio: 0.8, bounty: false, extracted: true });
  assert.equal(s.grade, 'S');
  assert.equal(s.points, 60);
  const c = gradeSortie({ kills: 1, cargoValue: 10, wave: 1, hullRatio: 0.5, shieldRatio: 0.5, bounty: false, extracted: true });
  assert.equal(c.grade, 'C');
  const failed = gradeSortie({ kills: 15, cargoValue: 200, wave: 4, hullRatio: 0.9, shieldRatio: 0.8, bounty: false, extracted: false });
  assert.ok(failed.score < s.score);
});

test('评级：高危悬赏加分加积分，失败不给 S/A', () => {
  const base = { kills: 12, cargoValue: 180, wave: 3, hullRatio: 0.8, shieldRatio: 0.7, extracted: true };
  const normal = gradeSortie({ ...base, bounty: false });
  const bounty = gradeSortie({ ...base, bounty: true });
  assert.ok(bounty.score > normal.score);
  assert.equal(bounty.points, normal.points + 15);
  const failBounty = gradeSortie({ ...base, bounty: true, extracted: false });
  assert.ok(failBounty.grade === 'B' || failBounty.grade === 'C');
});

test('评级：非法输入全退化为 C，不崩溃', () => {
  for (const input of [null, undefined, {}, { kills: NaN, cargoValue: -5, wave: -1, hullRatio: 9 }]) {
    const result = gradeSortie(input);
    assert.equal(result.grade, 'C');
    assert.ok(Number.isFinite(result.score));
    assert.ok(result.points > 0);
  }
});

test('生涯累计：统计累加、最佳记录、失败断连胜', () => {
  const score = gradeSortie({ kills: 10, cargoValue: 100, wave: 5, hullRatio: 1, shieldRatio: 1, extracted: true });
  const first = applySortie(EMPTY_CAREER, score, { kills: 10, cargoValue: 100, wave: 5, extracted: true });
  assert.equal(first.totalSorties, 1);
  assert.equal(first.totalKills, 10);
  assert.equal(first.totalCargoValue, 100);
  assert.equal(first.bestWave, 5);
  assert.equal(first.bestGrade, 'S');
  assert.equal(first.streak, 1);
  const second = applySortie(first, score, { kills: 3, cargoValue: 20, wave: 2, extracted: false });
  assert.equal(second.streak, 0);
  assert.equal(second.bestWave, 5);
  assert.equal(second.totalSorties, 2);
  assert.equal(second.rankPoints, first.rankPoints + score.points);
});

test('betterGrade：只在更高评级时更新', () => {
  assert.equal(betterGrade('', 'A'), 'A');
  assert.equal(betterGrade('S', 'B'), 'S');
  assert.equal(betterGrade('B', 'S'), 'S');
  assert.equal(betterGrade('A', 'A'), 'A');
});

test('成就：进度可达、新解锁只在首次达成', () => {
  const progress = achievementProgress(EMPTY_CAREER);
  assert.ok(progress.length >= 8);
  assert.equal(progress.find((x) => x.def.id === 'first-flight').done, false);
  const after = applySortie(EMPTY_CAREER, { grade: 'S', score: 300, points: 60 }, { kills: 1, cargoValue: 0, wave: 1, extracted: true });
  const synced = withAchievements(after);
  const unlocked = newlyUnlocked(EMPTY_CAREER, synced);
  assert.ok(unlocked.some((x) => x.id === 'first-flight'));
  assert.deepEqual(newlyUnlocked(synced, synced), []);
  assert.equal(withAchievements(synced).achievements.includes('first-flight'), true);
});

test('高危悬赏：收益放大、失败只损失七成押金', () => {
  assert.equal(BOUNTY_PAYOUT_MULTIPLIER, 1.8);
  assert.equal(BOUNTY_SAFEBOX_RATIO, 0.3);
  assert.equal(bountyPayout(100, false), 100);
  assert.equal(bountyPayout(100, true), 180);
  assert.equal(bountyLoss(100), 70);
  assert.equal(bountyLoss(0), 0);
  assert.equal(bountyPayout(NaN, true), 0);
});
