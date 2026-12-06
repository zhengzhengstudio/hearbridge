package cn.zhengzhengstudio.lifediary.data

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.UUID

/**
 * 生活日记统一记录内核（Android）
 * 与 Web / iOS / Harmony 语义一致：记录沉淀、可回看、可导出、可合并。
 */
enum class LifeToolKind(val value: String) {
    PLAN("plan"), COURSE("course"), MEAL("meal"), STATE("state");

    companion object {
        fun from(value: String?): LifeToolKind = values().firstOrNull { it.value == value } ?: PLAN
    }
}

data class LifeToolRecord(
    val id: String,
    val kind: LifeToolKind,
    val text: String,
    val date: String,
    val createdAt: String,
    val done: Boolean = false,
    val amount: Double = 0.0,
    val note: String = "",
    val mood: Int? = null
) {
    /** 轻量序列化：字段以分隔符存储，避免依赖 org.json（单测环境未 mock）。 */
    fun encode(): String = listOf(
        kind.value, date, createdAt, done.toString(), amount.toString(),
        (mood?.toString() ?: "-"), escape(text), escape(note), escape(id)
    ).joinToString(FIELD)

    companion object {
        private const val FIELD = "\u001f"
        private fun escape(value: String): String = value.replace("\\", "\\\\").replace(FIELD, "\\f").replace("\n", "\\n")
        private fun unescape(value: String): String {
            val out = StringBuilder(); var i = 0
            while (i < value.length) {
                if (value[i] == '\\' && i + 1 < value.length) {
                    when (value[i + 1]) { 'f' -> out.append(FIELD); 'n' -> out.append('\n'); '\\' -> out.append('\\'); else -> out.append(value[i + 1]) }
                    i += 2
                } else { out.append(value[i]); i += 1 }
            }
            return out.toString()
        }

        fun decode(raw: String): LifeToolRecord? {
            val parts = raw.split(FIELD, limit = 9)
            if (parts.size < 9) return null
            return LifeToolRecord(
                id = unescape(parts[8]).ifBlank { UUID.randomUUID().toString() },
                kind = LifeToolKind.from(parts[0]),
                text = unescape(parts[6]).take(2000),
                date = parts[1],
                createdAt = parts[2].ifBlank { LifeToolLog.stamp(Date()) },
                done = parts[3].toBoolean(),
                amount = maxOf(0.0, parts[4].toDoubleOrNull() ?: 0.0),
                note = unescape(parts[7]).take(160),
                mood = parts[5].toIntOrNull()?.let { LifeToolLog.boundMood(it) }
            )
        }

        fun create(
            kind: LifeToolKind,
            text: String,
            date: String,
            done: Boolean = false,
            amount: Double = 0.0,
            note: String = "",
            mood: Int? = null,
            id: String = UUID.randomUUID().toString(),
            createdAt: String = LifeToolLog.stamp(Date())
        ): LifeToolRecord = LifeToolRecord(
            id = id,
            kind = kind,
            text = text.take(2000),
            date = date,
            createdAt = createdAt,
            done = if (kind == LifeToolKind.PLAN) done else false,
            amount = if (kind == LifeToolKind.MEAL) maxOf(0.0, amount) else 0.0,
            note = note.take(160),
            mood = if (kind == LifeToolKind.STATE) LifeToolLog.boundMood(mood ?: 3) else null
        )
    }
}

object LifeToolLog {
    private val dayFormat = SimpleDateFormat("yyyy-MM-dd", Locale.US)

    fun stamp(date: Date): String = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).format(date)
    fun boundMood(value: Int): Int = minOf(10, maxOf(0, value))
    fun dayKey(date: Date = Date()): String = dayFormat.format(date)

    fun shiftDay(key: String, offset: Int): String {
        val parts = key.split("-").mapNotNull { it.toIntOrNull() }
        if (parts.size != 3) return ""
        val calendar = Calendar.getInstance()
        calendar.set(parts[0], parts[1] - 1, parts[2])
        calendar.add(Calendar.DAY_OF_MONTH, offset)
        return dayFormat.format(calendar.time)
    }

    fun ofDay(records: List<LifeToolRecord>, date: String): List<LifeToolRecord> =
        records.filter { it.date == date }.sortedBy { it.createdAt }

    fun ofKind(records: List<LifeToolRecord>, kind: LifeToolKind): List<LifeToolRecord> =
        records.filter { it.kind == kind }.sortedByDescending { it.createdAt }

    data class DaySlot(
        val date: String,
        var plan: Int = 0,
        var course: Int = 0,
        var meal: Int = 0,
        var state: Int? = null,
        var total: Int = 0
    )

    /** 最近 N 天回看，空槽也保留。 */
    fun recentDays(records: List<LifeToolRecord>, days: Int, now: Date = Date()): List<DaySlot> {
        val count = minOf(90, maxOf(1, days))
        val today = dayKey(now)
        val slots = mutableListOf<DaySlot>()
        for (offset in count - 1 downTo 0) slots.add(DaySlot(shiftDay(today, -offset)))
        val index = slots.mapIndexed { i, slot -> slot.date to i }.toMap()
        for (record in records) {
            val i = index[record.date] ?: continue
            when (record.kind) {
                LifeToolKind.PLAN -> slots[i].plan += 1
                LifeToolKind.COURSE -> slots[i].course += 1
                LifeToolKind.MEAL -> slots[i].meal += 1
                LifeToolKind.STATE -> slots[i].state = record.mood
            }
            slots[i].total += 1
        }
        return slots
    }

    fun planProgress(records: List<LifeToolRecord>, date: String): Pair<Int, Int> {
        val plans = ofDay(records, date).filter { it.kind == LifeToolKind.PLAN }
        return plans.count { it.done } to plans.size
    }

    fun mealSpend(records: List<LifeToolRecord>, date: String): Double =
        ofDay(records, date).filter { it.kind == LifeToolKind.MEAL }.sumOf { it.amount }

    /** 合并：按 id 去重，冲突保留 createdAt 更新的一条，绝不覆盖本地独有记录。 */
    fun merge(local: List<LifeToolRecord>, incoming: List<LifeToolRecord>): List<LifeToolRecord> {
        val map = linkedMapOf<String, LifeToolRecord>()
        for (record in local + incoming) {
            val existing = map[record.id]
            if (existing == null || record.createdAt > existing.createdAt) map[record.id] = record
        }
        return map.values.sortedBy { it.createdAt }
    }

    fun serialize(records: List<LifeToolRecord>): String =
        records.joinToString(RECORD) { it.encode() }

    fun deserialize(source: String): List<LifeToolRecord> =
        source.split(RECORD).mapNotNull { LifeToolRecord.decode(it) }

    private const val RECORD = "\u001e"
}
