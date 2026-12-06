const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const L = require(path.join(__dirname, '..', 'website', 'life.zhengzhengstudio.cn', 'assets', 'js', 'life-log.js'));

const NOW = new Date(2026, 11, 6, 10, 0, 0); // 2026-12-06 本地

test('dayKey 用本地日期，不用 UTC 错日', () => {
  assert.equal(L.dayKey(NOW), '2026-12-06');
  assert.equal(L.shiftDay('2026-12-06', -1), '2026-12-05');
  assert.equal(L.shiftDay('2026-12-01', -1), '2026-11-30');
});

test('记录持久化：分类与字段规整', () => {
  const { records, record } = L.add([], { kind: 'meal', text: '米饭青菜', amount: 12.5, date: '2026-12-06' }, { now: () => NOW });
  assert.equal(records.length, 1);
  assert.equal(record.kind, 'meal');
  assert.equal(record.amount, 12.5);
  assert.equal(record.date, '2026-12-06');
  assert.equal(record.done, false);
  const bad = L.normalize({ kind: 'unknown', mood: 99 }, { now: () => NOW });
  assert.equal(bad.kind, 'plan');
  assert.equal(bad.mood, null);
});

test('计划完成率与饮食花费汇总', () => {
  let records = [];
  records = L.add(records, { kind: 'plan', text: '背单词', done: true, date: '2026-12-06' }, { now: () => NOW }).records;
  records = L.add(records, { kind: 'plan', text: '写作业', done: false, date: '2026-12-06' }, { now: () => NOW }).records;
  records = L.add(records, { kind: 'meal', text: '午饭', amount: 18, date: '2026-12-06' }, { now: () => NOW }).records;
  records = L.add(records, { kind: 'meal', text: '晚饭', amount: 25.5, date: '2026-12-06' }, { now: () => NOW }).records;
  assert.deepEqual(L.planProgress(records, '2026-12-06'), { done: 1, total: 2, rate: 0.5 });
  assert.equal(L.mealSpend(records, '2026-12-06'), 43.5);
});

test('回看：空槽也保留，连续 7 天', () => {
  const slots = L.recentDays([], 7, NOW);
  assert.equal(slots.length, 7);
  assert.equal(slots[6].date, '2026-12-06');
  assert.equal(slots[0].date, '2026-11-30');
  assert.equal(slots[3].total, 0);
});

test('导入合并：不覆盖本地独有记录，按 id 去重', () => {
  const local = [
    L.normalize({ id: 'a', kind: 'plan', text: '本地计划', createdAt: '2026-12-01T00:00:00.000Z' }),
    L.normalize({ id: 'b', kind: 'plan', text: '共同计划', createdAt: '2026-12-02T00:00:00.000Z' })
  ];
  const incoming = [
    L.normalize({ id: 'b', kind: 'plan', text: '共同计划新版', createdAt: '2026-12-03T00:00:00.000Z' }),
    L.normalize({ id: 'c', kind: 'plan', text: '导入计划', createdAt: '2026-12-04T00:00:00.000Z' })
  ];
  const merged = L.merge(local, incoming);
  assert.equal(merged.length, 3);
  assert.equal(merged.find(r => r.id === 'b').text, '共同计划新版');
  assert.ok(merged.find(r => r.id === 'a'), '本地记录不能被冲掉');
});

test('旧数据迁移：幂等，重复迁移不新增', () => {
  const legacy = {
    plans: { '2026-12-05': ['背古诗', { title: '练字', done: true }] },
    meals: { '2026-12-05': [{ meal: '面条', cost: 15, fullness: '刚好' }] },
    discomfort: { '2026-12-05': 4 }
  };
  const first = L.migrateLegacy(legacy, []);
  assert.equal(first.migrated, 4);
  const second = L.migrateLegacy(legacy, first.records);
  assert.equal(second.records.length, first.records.length, '二次迁移不重复');
  const meal = second.records.find(r => r.kind === 'meal');
  assert.equal(meal.amount, 15);
  const state = second.records.find(r => r.kind === 'state');
  assert.equal(state.mood, 4);
});

test('导出快照：含所有域，无需登录', () => {
  const snap = L.exportSnapshot({
    records: [L.normalize({ id: 'x', kind: 'plan', text: 'A' })],
    diary: [{ id: 'd1' }],
    ledger: [{ id: 'l1' }],
    health: { period: [] },
    settings: { minor: 'enable' }
  });
  assert.equal(snap.schemaVersion, 2);
  assert.equal(snap.product, 'LifeDiary');
  assert.equal(snap.records.length, 1);
  assert.equal(snap.diary.length, 1);
  assert.equal(snap.ledger.length, 1);
  assert.deepEqual(snap.settings, { minor: 'enable' });
});

test('remove 与 update 不原地修改', () => {
  const a = L.normalize({ id: 'a', kind: 'plan', text: 'A' });
  const list = [a];
  const removed = L.remove(list, 'a');
  assert.equal(list.length, 1);
  assert.equal(removed.length, 0);
  const updated = L.update(list, 'a', { done: true });
  assert.equal(updated[0].done, true);
  assert.equal(list[0].done, false);
});
