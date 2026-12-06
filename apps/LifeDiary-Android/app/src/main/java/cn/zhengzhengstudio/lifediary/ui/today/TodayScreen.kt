package cn.zhengzhengstudio.lifediary.ui.today

import android.content.Context
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cn.zhengzhengstudio.lifediary.data.DiaryEntry
import cn.zhengzhengstudio.lifediary.data.LifeToolKind
import cn.zhengzhengstudio.lifediary.data.LifeToolLog
import cn.zhengzhengstudio.lifediary.data.LifeToolRecord
import cn.zhengzhengstudio.lifediary.ui.LifePaperButton
import cn.zhengzhengstudio.lifediary.ui.LifePaperChoices
import cn.zhengzhengstudio.lifediary.ui.LifePaperField
import cn.zhengzhengstudio.lifediary.ui.ledger.LedgerMealBridge
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.launch

@Composable
fun TodayScreen(onSave: suspend (DiaryEntry) -> Unit, pendingCount: Int) {
    var page by rememberSaveable { mutableIntStateOf(0) }
    val toolState = rememberSaveableStateHolder()
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("daily_tools", Context.MODE_PRIVATE) }
    var revision by remember { mutableIntStateOf(0) }
    DisposableEffect(prefs) {
        val listener = android.content.SharedPreferences.OnSharedPreferenceChangeListener { _, _ -> revision++ }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        onDispose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    var planSummary by remember { mutableStateOf("") }
    var nextSchedule by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(page, revision) {
        while (true) {
            val records = loadRecords(prefs)
            val progress = LifeToolLog.planProgress(records, LifeToolLog.dayKey())
            planSummary = if (progress.second == 0) "给今天留一件要做的事" else "${progress.first} / ${progress.second} 项计划已完成"
            val now = java.util.Calendar.getInstance()
            nextSchedule = TodayAssistant.next(
                LifeToolLog.ofKind(records, LifeToolKind.COURSE).map { "${it.note} ${it.text}" },
                now.get(java.util.Calendar.HOUR_OF_DAY) * 60 + now.get(java.util.Calendar.MINUTE))
            kotlinx.coroutines.delay(60_000)
        }
    }
    Column(Modifier.fillMaxSize().padding(horizontal = 20.dp)) {
        Spacer(Modifier.height(18.dp))
        Text(DateFormat.getDateInstance(DateFormat.FULL, Locale.SIMPLIFIED_CHINESE).format(Date()),
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("今天", style = MaterialTheme.typography.headlineMedium)
        Text(nextSchedule?.let { "接下来 · $it" } ?: planSummary,
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(14.dp))
        Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            listOf("快记", "计划", "课程", "饮食").forEachIndexed { index, title ->
                Column(Modifier.selectable(selected = page == index, role = Role.Tab, onClick = { page = index }).padding(vertical = 12.dp)) {
                    Text(title, style = MaterialTheme.typography.titleMedium,
                        color = if (page == index) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(7.dp))
                    Spacer(Modifier.width(24.dp).height(2.dp).background(
                        if (page == index) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.background))
                }
            }
        }
        toolState.SaveableStateProvider(page) {
            when (page) {
                0 -> QuickDiary(onSave, pendingCount)
                1 -> RecordListTool("今日计划", "添加要做的事", LifeToolKind.PLAN)
                2 -> RecordListTool("课程表", "例如：08:00 数学", LifeToolKind.COURSE)
                else -> RecordListTool("饮食记录", "这一餐吃了什么", LifeToolKind.MEAL,
                    "用于观察规律；填写花费时会同步记一笔餐饮支出。")
            }
        }
    }
}

@Composable
private fun QuickDiary(onSave: suspend (DiaryEntry) -> Unit, pendingCount: Int) {
    var title by rememberSaveable { mutableStateOf("") }
    var body by rememberSaveable { mutableStateOf("") }
    var mood by rememberSaveable { mutableIntStateOf(3) }
    var saving by remember { mutableStateOf(false) }
    var notice by rememberSaveable { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("留下一件今天的小事", style = MaterialTheme.typography.titleMedium)
        LifePaperField(title, { title = it }, Modifier.fillMaxWidth(), hint = "标题（可选）")
        LifePaperField(body, { body = it }, Modifier.fillMaxWidth().heightIn(min = 110.dp),
            hint = "此刻发生了什么？", singleLine = false)
        Text("今天的状态 · $mood / 5", style = MaterialTheme.typography.labelLarge)
        LifePaperChoices((1..5).map(Int::toString), selected = mood - 1) { mood = it + 1 }
        LifePaperButton(onClick = {
            val savedTitle = title
            val savedBody = body
            saving = true
            scope.launch {
                try {
                    onSave(DiaryEntry(title = savedTitle.ifBlank { "今天" }, body = savedBody, mood = mood))
                    if (title == savedTitle && body == savedBody) { title = ""; body = "" }
                    notice = "已保存到个人日记。"
                } catch (_: Exception) {
                    notice = "保存失败，请重试。原文仍在输入框中。"
                } finally { saving = false }
            }
        }, enabled = body.isNotBlank() && !saving, modifier = Modifier.fillMaxWidth()) {
            Text(if (saving) "正在保存…" else "保存到个人日记")
        }
        if (notice.isNotEmpty()) Text(notice, style = MaterialTheme.typography.bodySmall)
        if (pendingCount > 0) Text("已保存在本机 · $pendingCount 条待同步",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun RecordListTool(title: String, placeholder: String, kind: LifeToolKind, note: String? = null) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("daily_tools", Context.MODE_PRIVATE) }
    var input by rememberSaveable { mutableStateOf("") }
    var amountInput by rememberSaveable { mutableStateOf("") }
    var revision by remember { mutableIntStateOf(0) }
    var notice by remember { mutableStateOf("") }
    val today = LifeToolLog.dayKey()

    fun persist(next: List<LifeToolRecord>) {
        prefs.edit().putString("tools_v2", LifeToolLog.serialize(next)).apply()
        revision++
    }
    val records = remember(revision) { loadRecords(prefs) }
    val items = remember(revision) { LifeToolLog.ofDay(records, today).filter { it.kind == kind } }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(vertical = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        if (note != null) Text(note, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            LifePaperField(input, { input = it }, Modifier.weight(1f), hint = placeholder,
                singleLine = kind != LifeToolKind.PLAN)
            if (kind == LifeToolKind.MEAL) {
                LifePaperField(amountInput, { amountInput = it }, Modifier.width(80.dp), hint = "花费", singleLine = true)
            }
            LifePaperButton(onClick = {
                val added = if (kind == LifeToolKind.PLAN) TodayAssistant.splitPlans(input) else listOf(input.trim())
                val valid = added.filter { it.isNotBlank() }
                if (valid.isEmpty()) return@LifePaperButton
                val cost = (amountInput.toDoubleOrNull() ?: 0.0)
                    .takeIf { it.isFinite() && it > 0.0 } ?: 0.0
                val created = valid.mapIndexed { index, value ->
                    LifeToolRecord.create(kind, value, today,
                        amount = if (kind == LifeToolKind.MEAL && index == 0) cost else 0.0,
                        note = if (kind == LifeToolKind.COURSE) TodayAssistant.schedule(listOf(value)).firstOrNull().orEmpty() else "")
                }
                persist(records + created)
                notice = if (kind == LifeToolKind.MEAL && cost > 0) {
                    val first = created.first().text
                    val label = if (created.size == 1) first else "${first}等${created.size}项"
                    if (LedgerMealBridge.addMealExpense(context, cost, label)) "已记录，花费已同步进账本。" else "饮食已记录，但账本写入失败，请重试。"
                } else "已添加 ${valid.size} 项"
                input = ""; amountInput = ""
            }, enabled = input.isNotBlank()) { Text("添加") }
        }
        if (notice.isNotEmpty()) Text(notice, style = MaterialTheme.typography.bodySmall)
        if (items.isEmpty()) Text("今天还没有记录。", color = MaterialTheme.colorScheme.onSurfaceVariant)
        else items.forEach { item ->
            Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                if (kind == LifeToolKind.PLAN) {
                    Text(if (item.done) "✓" else "○",
                        Modifier.toggleable(value = item.done, role = Role.Checkbox, onValueChange = { checked ->
                            persist(records.map { if (it.id == item.id) it.copy(done = checked) else it })
                        }).padding(14.dp), color = MaterialTheme.colorScheme.primary)
                }
                val label = if (kind == LifeToolKind.COURSE && item.note.isNotBlank()) "${item.note} ${item.text}" else item.text
                Text(label, Modifier.weight(1f), textDecoration = if (item.done) TextDecoration.LineThrough else null)
                TextButton(onClick = { persist(records.filterNot { it.id == item.id }) }) { Text("删除") }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        }

        Spacer(Modifier.height(12.dp))
        Text("最近的日子", style = MaterialTheme.typography.titleSmall)
        val recent = LifeToolLog.recentDays(records, 7).filter { it.total > 0 }.reversed()
        if (recent.isEmpty()) Text("记下第一件事，这里就会长出你的时间线。",
            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        else recent.forEach { slot ->
            Text("${slot.date} · 计划 ${slot.plan} · 课程 ${slot.course} · 饮食 ${slot.meal}${slot.state?.let { " · 状态 $it/10" } ?: ""}",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

private fun loadRecords(prefs: android.content.SharedPreferences): List<LifeToolRecord> {
    // 优先读新格式，兼容历史 daily_tools 的 plans/schedule/meals 原始字符串列表。
    val raw = prefs.getString("tools_v2", null)
    if (!raw.isNullOrBlank()) return LifeToolLog.deserialize(raw)
    val today = LifeToolLog.dayKey()
    val migrated = mutableListOf<LifeToolRecord>()
    for ((key, kind) in listOf("plans" to LifeToolKind.PLAN, "schedule" to LifeToolKind.COURSE, "meals" to LifeToolKind.MEAL)) {
        val source = prefs.getString(key, "[]") ?: "[]"
        readStrings(source).forEachIndexed { index, value ->
            migrated += LifeToolRecord.create(kind, value, today,
                id = "legacy-$key-$today-$index", createdAt = "${today}T00:00:00.000Z")
        }
    }
    if (migrated.isNotEmpty()) prefs.edit().putString("tools_v2", LifeToolLog.serialize(migrated)).apply()
    return migrated
}

private fun readStrings(source: String): List<String> = runCatching {
    val array = org.json.JSONArray(source); List(array.length()) { array.getString(it) }
}.getOrDefault(emptyList())
