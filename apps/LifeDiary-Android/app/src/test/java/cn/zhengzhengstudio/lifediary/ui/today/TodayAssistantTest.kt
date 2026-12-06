package cn.zhengzhengstudio.lifediary.ui.today

import org.junit.Assert.*
import org.junit.Test

class TodayAssistantTest {
    @Test fun separatesPlansWithoutSplittingOrdinarySentences() {
        assertEquals(listOf("买菜", "写作业，检查答案"), TodayAssistant.splitPlans(" 买菜；写作业，检查答案\n买菜 "))
    }

    @Test fun nextScheduleSkipsPastAndInvalidTimes() {
        assertEquals("9:05 数学", TodayAssistant.next(listOf("25:00 错误", "14:00 阅读", "9:05 数学", "08:00 早餐"), 540))
        assertNull(TodayAssistant.next(listOf("08:00 早餐", "待定"), 600))
        assertEquals(listOf("8:00 早餐", "14:00 阅读", "待定"), TodayAssistant.schedule(listOf("待定", "14:00 阅读", "8:00 早餐")))
    }
}
