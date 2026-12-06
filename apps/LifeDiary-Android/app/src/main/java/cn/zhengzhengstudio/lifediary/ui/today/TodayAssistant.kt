package cn.zhengzhengstudio.lifediary.ui.today

internal object TodayAssistant {
    private val time = Regex("^(\\d{1,2})[:：](\\d{2})(?:\\s+|$)")

    fun splitPlans(input: String): List<String> = input.split(Regex("[\\n；;]+"))
        .map(String::trim).filter(String::isNotEmpty).distinct()

    fun minutes(label: String): Int? {
        val match = time.find(label.trim()) ?: return null
        val hour = match.groupValues[1].toInt()
        val minute = match.groupValues[2].toInt()
        return if (hour in 0..23 && minute in 0..59) hour * 60 + minute else null
    }

    fun schedule(items: List<String>): List<String> = items.sortedBy { minutes(it) ?: Int.MAX_VALUE }

    fun next(items: List<String>, currentMinute: Int): String? = schedule(items)
        .firstOrNull { (minutes(it) ?: -1) >= currentMinute }
}
