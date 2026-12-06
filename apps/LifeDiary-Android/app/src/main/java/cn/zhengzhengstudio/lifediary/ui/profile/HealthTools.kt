package cn.zhengzhengstudio.lifediary.ui.profile

import android.Manifest
import android.content.Intent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.provider.CalendarContract
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cn.zhengzhengstudio.lifediary.HealthReminder
import cn.zhengzhengstudio.lifediary.data.HealthMode
import cn.zhengzhengstudio.lifediary.data.HealthSettings
import cn.zhengzhengstudio.lifediary.ui.LifePaperButton
import cn.zhengzhengstudio.lifediary.ui.LifePaperField
import java.time.LocalDate
import java.time.Instant
import java.time.ZoneId

@Composable
internal fun HealthTools(health: HealthSettings, onChange: (HealthSettings) -> Unit) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("health_settings", Context.MODE_PRIVATE) }
    var reminder by remember { mutableStateOf(prefs.getBoolean("reminders", false)) }
    var notice by remember { mutableStateOf("") }
    var start by rememberSaveable { mutableStateOf(health.lastPeriodStart?.let { Instant.ofEpochMilli(it).atZone(ZoneId.systemDefault()).toLocalDate().toString() } ?: "") }
    var cycle by rememberSaveable { mutableStateOf(health.averageCycleDays.toString()) }
    val requestPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            HealthReminder.setEnabled(context, true); reminder = true
            notice = "已开启每日晚间记录提醒，系统可能延后送达。"
        } else notice = "通知未开启，你仍可手动记录。"
    }
    val date = runCatching { LocalDate.parse(start) }.getOrNull()?.takeIf { !it.isAfter(LocalDate.now()) }
    val days = cycle.toIntOrNull()?.takeIf { it in 15..90 }
    val prediction = if (date != null && days != null) date.plusDays(days.toLong()) else null
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        if (health.mode == HealthMode.Period) {
            Text("记录这次开始日期", style = MaterialTheme.typography.titleMedium)
            LifePaperField(start, { start = it }, Modifier.fillMaxWidth(), hint = "开始日期，例如 2026-11-30")
            LifePaperField(cycle, { cycle = it }, Modifier.fillMaxWidth(), hint = "平时的周期天数")
            LifePaperButton(onClick = {
                onChange(health.copy(lastPeriodStart = date!!.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli(), averageCycleDays = days!!))
                notice = "周期资料已保存。"
            }, enabled = date != null && days != null) { Text("保存周期资料") }
            if (prediction != null) {
                Text("预计下次开始 · $prediction", style = MaterialTheme.typography.titleMedium)
                Text("按你填写的周期推算，实际日期可能提前或延后；不能用于避孕或诊断。", style = MaterialTheme.typography.bodySmall)
            }
        }
        if (health.mode == HealthMode.SmokeFree && health.smokeFreeSince != null) {
            val since = Instant.ofEpochMilli(health.smokeFreeSince).atZone(ZoneId.systemDefault()).toLocalDate()
            Text("从 $since 开始，已记录 ${java.time.temporal.ChronoUnit.DAYS.between(since, LocalDate.now()).coerceAtLeast(0)} 天。")
        }
        if (health.mode != HealthMode.None) {
            LifePaperButton(onClick = {
                if (reminder) { HealthReminder.setEnabled(context, false); reminder = false; notice = "提醒已关闭。" }
                else if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                    requestPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else { HealthReminder.setEnabled(context, true); reminder = true; notice = "已开启晚间记录提醒，系统可能延后送达。" }
            }) { Text(if (reminder) "关闭每日记录提醒" else "开启每日 20:00 记录提醒") }
            LifePaperButton(onClick = {
                val day = if (health.mode == HealthMode.Period) prediction else LocalDate.now().plusDays(1)
                if (day == null || !day.isAfter(LocalDate.now())) { notice = "请先填写有效的未来日期。" }
                else {
                    val begin = day.atTime(20, 0).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                    val intent = Intent(Intent.ACTION_INSERT, CalendarContract.Events.CONTENT_URI)
                        .putExtra(CalendarContract.Events.TITLE, "生活记录")
                        .putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, begin)
                        .putExtra(CalendarContract.EXTRA_EVENT_END_TIME, begin + 15 * 60_000)
                    try { context.startActivity(intent); notice = "请在日历编辑页确认保存。" }
                    catch (_: Exception) { notice = "未找到支持添加日程的日历应用。" }
                }
            }) { Text("添加到日历") }
            Text("日历中仅填写“生活记录”，请在日历应用中确认提醒。", style = MaterialTheme.typography.bodySmall)
            LifePaperButton(onClick = {
                val day = if (health.mode == HealthMode.Period) prediction else LocalDate.now().plusDays(1)
                if (day == null || !day.isAfter(LocalDate.now())) notice = "请先填写有效的未来日期。"
                else try {
                    context.startActivity(Intent(Intent.ACTION_VIEW, android.net.Uri.parse(
                        "https://zhengzhengstudio.cn/calendar/#source=lifediary&date=$day")))
                } catch (_: Exception) { notice = "暂时无法打开完美日历。" }
            }) { Text("链接完美日历") }
        }
        if (notice.isNotEmpty()) Text(notice, style = MaterialTheme.typography.bodySmall)
    }
}
