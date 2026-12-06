package cn.zhengzhengstudio.lifediary.data

import org.junit.Assert.*
import org.junit.Test

class LifeToolLogTest {
    @Test fun dayKeyAndShift() {
        assertEquals("2026-12-06", LifeToolLog.dayKey(java.util.GregorianCalendar(2026, 11, 6, 10, 0).time))
        assertEquals("2026-11-30", LifeToolLog.shiftDay("2026-12-01", -1))
    }

    @Test fun recordsNormalizeAndPersist() {
        val meal = LifeToolRecord.create(LifeToolKind.MEAL, "米饭", "2026-12-06", amount = 12.5)
        assertEquals(12.5, meal.amount, 0.0)
        assertFalse(meal.done)
        val blob = LifeToolLog.serialize(listOf(meal))
        val restored = LifeToolLog.deserialize(blob)
        assertEquals(1, restored.size)
        assertEquals("米饭", restored[0].text)
        assertEquals(12.5, restored[0].amount, 0.0)
    }

    @Test fun progressAndSpend() {
        var records = listOf<LifeToolRecord>()
        records += LifeToolRecord.create(LifeToolKind.PLAN, "A", "2026-12-06", done = true)
        records += LifeToolRecord.create(LifeToolKind.PLAN, "B", "2026-12-06")
        records += LifeToolRecord.create(LifeToolKind.MEAL, "午饭", "2026-12-06", amount = 18.0)
        records += LifeToolRecord.create(LifeToolKind.MEAL, "晚饭", "2026-12-06", amount = 25.5)
        assertEquals(1 to 2, LifeToolLog.planProgress(records, "2026-12-06"))
        assertEquals(43.5, LifeToolLog.mealSpend(records, "2026-12-06"), 0.0)
    }

    @Test fun recentDaysKeepsEmptySlots() {
        val slots = LifeToolLog.recentDays(emptyList(), 7, java.util.GregorianCalendar(2026, 11, 6, 10, 0).time)
        assertEquals(7, slots.size)
        assertEquals("2026-12-06", slots.last().date)
        assertTrue(slots.all { it.total == 0 })
    }

    @Test fun mergeKeepsLocalAndTakesNewest() {
        val a = LifeToolRecord.create(LifeToolKind.PLAN, "本地", "2026-12-01", id = "a", createdAt = "2026-12-01T00:00:00.000Z")
        val bOld = LifeToolRecord.create(LifeToolKind.PLAN, "旧", "2026-12-02", id = "b", createdAt = "2026-12-02T00:00:00.000Z")
        val bNew = LifeToolRecord.create(LifeToolKind.PLAN, "新", "2026-12-03", id = "b", createdAt = "2026-12-03T00:00:00.000Z")
        val c = LifeToolRecord.create(LifeToolKind.PLAN, "导入", "2026-12-04", id = "c", createdAt = "2026-12-04T00:00:00.000Z")
        val merged = LifeToolLog.merge(listOf(a, bOld), listOf(bNew, c))
        assertEquals(3, merged.size)
        assertEquals("新", merged.first { it.id == "b" }.text)
        assertTrue(merged.any { it.id == "a" })
    }
}
