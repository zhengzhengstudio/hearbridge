package cn.zhengzhengstudio.lifediary.ui.ledger

import org.junit.Assert.*
import org.junit.Test

class LedgerAmountTest {
    @Test fun rejectsInvalidOrUnrepresentableAmounts() {
        listOf("", "NaN", "Infinity", "-1", "0", "0.001", "1000000000").forEach {
            assertNull(it, ledgerAmount(it))
        }
    }
    @Test fun roundsMoneyToTwoDecimalPlaces() {
        assertEquals(12.35, ledgerAmount(" 12.345 ")!!, 0.00001)
        assertEquals(0.01, ledgerAmount("0.005")!!, 0.00001)
    }
}
