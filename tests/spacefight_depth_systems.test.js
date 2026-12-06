'use strict';

/**
 * 玩法深度四系统纯逻辑回归测试：
 * - P0 失败代价 / 贪战与保命取舍（ExtractionRules）
 * - P1 敌人可读 + 编队配合（SquadTactics）
 * - P2 站内派单闭环（StationDispatch）
 * - P3 随机合同循环（ContractLoop）
 */

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const compiledCoreRoot = process.env.SPACEFIGHT_COCOS_COMPILED_CORE;
assert.ok(compiledCoreRoot, 'Run this suite through npm run test:simulation');

const ExtractionRules = require(path.join(compiledCoreRoot, 'ExtractionRules.js'));
const SquadTactics = require(path.join(compiledCoreRoot, 'SquadTactics.js'));
const StationDispatch = require(path.join(compiledCoreRoot, 'StationDispatch.js'));
const ContractLoop = require(path.join(compiledCoreRoot, 'ContractLoop.js'));

// ---------- P0 ----------

test('P0: 满血返航逐值向后兼容，keepRatio=1', () => {
  const t = ExtractionRules.extractionTerms(1, 400, 5, false);
  assert.equal(t.tier, 'healthy');
  assert.equal(t.keepRatio, 1);
  assert.equal(t.lostValue, 0);
  assert.equal(t.ticketPenalty, 0);
  assert.equal(t.canEmergencyExtract, false);
});

test('P0: 残血返航按档保货，越残保得越少', () => {
  const damaged = ExtractionRules.extractionTerms(0.4, 100);
  const critical = ExtractionRules.extractionTerms(0.1, 100);
  assert.equal(damaged.tier, 'damaged');
  assert.equal(critical.tier, 'critical');
  assert.ok(damaged.keepRatio > critical.keepRatio);
  assert.ok(damaged.lostValue < critical.lostValue);
  assert.equal(damaged.canEmergencyExtract, true);
});

test('P0: 死亡丢失全部货值并按波次扣券，且有上限', () => {
  const dead = ExtractionRules.extractionTerms(0.2, 500, 6, true);
  assert.equal(dead.keepRatio, 0);
  assert.equal(dead.lostValue, 500);
  assert.equal(dead.ticketPenalty, 48);
  const capped = ExtractionRules.extractionTerms(0, 500, 100, true);
  assert.equal(capped.ticketPenalty, ExtractionRules.EXTRACTION_TUNING.deathTicketCap);
});

test('P0: 受保护货物永不丢失，普通货物按 keepRatio 确定性切分', () => {
  const items = [
    { id: 'a', insured: true },
    { id: 'b', equipped: true },
    { id: 'c', keyItem: true },
    { id: 'd', firstDiscovery: true },
    { id: 'e' },
    { id: 'f' },
  ];
  const full = ExtractionRules.partitionCargo(items, 1);
  assert.equal(full.lost.length, 0);
  assert.equal(full.kept.length, items.length);
  const none = ExtractionRules.partitionCargo(items, 0);
  assert.equal(none.kept.length, 4); // 四件受保护
  assert.equal(none.lost.length, 2);
  const again = ExtractionRules.partitionCargo(items, 0);
  assert.deepEqual(again.lost.map((i) => i.id), none.lost.map((i) => i.id));
});

test('P0: 非法输入不产生 NaN', () => {
  const t = ExtractionRules.extractionTerms(undefined, NaN, undefined, false);
  assert.ok(Number.isFinite(t.lostValue));
  assert.equal(t.tier, 'critical');
});

// ---------- P1 ----------

test('P1: 每种 role 都有唯一优先级与可读标记', () => {
  const roles = ['interceptor', 'suppressor', 'bomber', 'support', 'elite'];
  const priorities = roles.map((r) => SquadTactics.ROLE_READOUT[r].priority);
  assert.equal(new Set(priorities).size, roles.length);
  for (const r of roles) {
    const readout = SquadTactics.readoutFor(r);
    assert.ok(readout.color.startsWith('#'));
    assert.ok(readout.labelKey.length > 0);
  }
});

test('P1: 威胁排序把支援与轰炸机排在最前', () => {
  const ordered = SquadTactics.threatOrder(['interceptor', 'bomber', 'support', 'suppressor']);
  assert.equal(ordered[0], 'support');
  assert.equal(ordered[1], 'bomber');
  assert.equal(SquadTactics.highestThreatRole(['interceptor', 'elite']), 'elite');
  assert.equal(SquadTactics.highestThreatRole([]), null);
});

test('P1: 编队分配含压制/包抄/补刀，支援机固定 support', () => {
  const enemies = [
    { id: 'a', role: 'interceptor' },
    { id: 'b', role: 'interceptor' },
    { id: 'c', role: 'suppressor' },
    { id: 'd', role: 'support' },
  ];
  const a = SquadTactics.assignSquadFunctions(enemies, 1);
  const funcs = new Set(a.map((x) => x.squadFunction));
  assert.ok(funcs.has('pressure'));
  assert.ok(funcs.has('flank'));
  assert.ok(funcs.has('finish'));
  assert.equal(a.find((x) => x.id === 'd').squadFunction, 'support');
  // 同 seed 可复现
  assert.deepEqual(a, SquadTactics.assignSquadFunctions(enemies, 1));
});

test('P1: 拆掉支援机后编队火力加成归零', () => {
  const withSupport = SquadTactics.assignSquadFunctions([
    { id: 'a', role: 'interceptor' },
    { id: 'b', role: 'support' },
  ]);
  assert.ok(SquadTactics.squadFireRateMultiplier(withSupport) > 1);
  assert.ok(SquadTactics.supportDisruptionBonus(withSupport) > 0);
  const noSupport = SquadTactics.assignSquadFunctions([{ id: 'a', role: 'interceptor' }]);
  assert.equal(SquadTactics.squadFireRateMultiplier(noSupport), 1);
});

// ---------- P2 ----------

test('P2: 三类合同映射到不同航线', () => {
  const presets = ['escort', 'purge', 'delivery'].map(
    (kind) => StationDispatch.CONTRACT_ROUTE[kind],
  );
  assert.equal(new Set(presets).size, 3);
  assert.equal(presets[0], 'escort');
});

test('P2: 合同简报带齐本地化 key', () => {
  const brief = StationDispatch.briefForContract({
    id: 'c-purge-1', kind: 'purge', goal: 10, reward: 130,
    titleKey: 't', descKey: 'd',
  });
  assert.equal(brief.preset, 'hunt');
  assert.ok(brief.briefingKey.startsWith('station.route.'));
  assert.equal(brief.contractId, 'c-purge-1');
});

test('P2: 挂单一趟只消费一次', () => {
  let state = StationDispatch.setActiveContract(StationDispatch.EMPTY_DISPATCH_STATE, 'c-escort-1');
  assert.equal(state.activeContractId, 'c-escort-1');
  const first = StationDispatch.consumeDispatch(state);
  assert.equal(first.state.dispatches, 1);
  assert.equal(first.state.activeContractId, null);
  const second = StationDispatch.consumeDispatch(first.state);
  assert.equal(second.state.dispatches, 1);
  assert.equal(second.brief, null);
});

test('P2: 挂单存档解析损坏时安全回退', () => {
  assert.deepEqual(StationDispatch.parseDispatchState('{bad'), StationDispatch.EMPTY_DISPATCH_STATE);
  const restored = StationDispatch.parseDispatchState(JSON.stringify({ activeContractId: 'x', lastPreset: 'hunt', dispatches: 2 }));
  assert.equal(restored.activeContractId, 'x');
  assert.equal(restored.lastPreset, 'hunt');
  assert.equal(restored.dispatches, 2);
});

// ---------- P3 ----------

test('P3: 滚动合同确定性且每批数量正确', () => {
  const a = ContractLoop.rollContracts(7, 0);
  const b = ContractLoop.rollContracts(7, 0);
  assert.deepEqual(a, b);
  assert.equal(a.length, ContractLoop.CONTRACT_LOOP_TUNING.batchSize);
  assert.notDeepEqual(a, ContractLoop.rollContracts(8, 0));
});

test('P3: 批次越靠后目标越高、id 唯一', () => {
  const early = ContractLoop.rollContracts(7, 0);
  const late = ContractLoop.rollContracts(7, 4);
  assert.ok(late[0].goal > early[0].goal);
  const ids = [...early, ...late].map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('P3: 固定合同未领完不刷新，领完后按趟推进', () => {
  assert.equal(ContractLoop.currentBatch(20, false), 0);
  assert.equal(ContractLoop.currentBatch(0, true), 0);
  assert.equal(ContractLoop.currentBatch(3, true), 1);
  assert.equal(ContractLoop.currentBatch(7, true), 2);
  assert.equal(ContractLoop.shouldRefresh(0, 3, true), true);
  assert.equal(ContractLoop.shouldRefresh(1, 3, true), false);
});
