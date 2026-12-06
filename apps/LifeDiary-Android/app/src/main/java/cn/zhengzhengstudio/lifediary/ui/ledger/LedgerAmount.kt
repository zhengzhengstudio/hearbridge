package cn.zhengzhengstudio.lifediary.ui.ledger

import java.math.BigDecimal
import java.math.RoundingMode

internal fun ledgerAmount(input: String): Double? {
    val value = input.trim().toBigDecimalOrNull() ?: return null
    if (value <= BigDecimal.ZERO || value > BigDecimal("999999999")) return null
    val rounded = value.setScale(2, RoundingMode.HALF_UP)
    return if (rounded > BigDecimal.ZERO) rounded.toDouble() else null
}
