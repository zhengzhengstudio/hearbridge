import { describe, it, expect } from '@ohos/hypium'
import {
  ToolKind, ToolRecord, createRecord, dayKey, shiftDay, ofDay, ofKind,
  planProgress, mealSpend, recentDays, mergeRecords, serialize, deserialize
} from '../main/ets/models/LifeToolLog'

export default function lifeToolLogTest(): void {
  describe('LifeToolLog', () => {
    it('dayKeyAndShift', 0, () => {
      expect(dayKey(new Date(2026, 11, 6, 10, 0, 0))).assertEqual('2026-12-06')
      expect(shiftDay('2026-12-01', -1)).assertEqual('2026-11-30')
    })

    it('progressAndSpend', 0, () => {
      let records: ToolRecord[] = []
      records.push(createRecord(ToolKind.PLAN, 'A', '2026-12-06', { done: true }))
      records.push(createRecord(ToolKind.PLAN, 'B', '2026-12-06'))
      records.push(createRecord(ToolKind.MEAL, '午饭', '2026-12-06', { amount: 18 }))
      records.push(createRecord(ToolKind.MEAL, '晚饭', '2026-12-06', { amount: 25.5 }))
      const progress = planProgress(records, '2026-12-06')
      expect(progress[0]).assertEqual(1)
      expect(progress[1]).assertEqual(2)
      expect(mealSpend(records, '2026-12-06')).assertEqual(43.5)
    })

    it('recentDaysKeepsEmptySlots', 0, () => {
      const slots = recentDays([], 7, new Date(2026, 11, 6, 10, 0, 0))
      expect(slots.length).assertEqual(7)
      expect(slots[slots.length - 1].date).assertEqual('2026-12-06')
      expect(slots.every((s) => s.total === 0)).assertTrue()
    })

    it('mergeKeepsLocalAndTakesNewest', 0, () => {
      const a = createRecord(ToolKind.PLAN, '本地', '2026-12-01', { id: 'a', createdAt: '2026-12-01T00:00:00.000Z' })
      const bOld = createRecord(ToolKind.PLAN, '旧', '2026-12-02', { id: 'b', createdAt: '2026-12-02T00:00:00.000Z' })
      const bNew = createRecord(ToolKind.PLAN, '新', '2026-12-03', { id: 'b', createdAt: '2026-12-03T00:00:00.000Z' })
      const c = createRecord(ToolKind.PLAN, '导入', '2026-12-04', { id: 'c', createdAt: '2026-12-04T00:00:00.000Z' })
      const merged = mergeRecords([a, bOld], [bNew, c])
      expect(merged.length).assertEqual(3)
      expect(merged.find((r) => r.id === 'b')?.text).assertEqual('新')
      expect(merged.some((r) => r.id === 'a')).assertTrue()
    })

    it('serializeRoundTrip', 0, () => {
      const record = createRecord(ToolKind.MEAL, '面条', '2026-12-06', { amount: 15 })
      const restored = deserialize(serialize([record]))
      expect(restored.length).assertEqual(1)
      expect(restored[0].amount).assertEqual(15)
    })
  })
}
