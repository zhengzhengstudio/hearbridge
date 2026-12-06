package cn.zhengzhengstudio.lifediary.ui.ledger

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import cn.zhengzhengstudio.lifediary.ui.LifePaperButton
import cn.zhengzhengstudio.lifediary.ui.LifePaperField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import android.content.Context
import java.util.UUID
import java.time.Instant
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

@Composable
fun LedgerScreen(online: Boolean, onSync: suspend (JSONArray) -> JSONArray) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("life_ledger", Context.MODE_PRIVATE) }
    var loadFailed by remember { mutableStateOf(false) }
    var items by remember {
        mutableStateOf(try {
            val array = JSONArray(prefs.getString("entries", "[]") ?: "[]")
            List(array.length()) { array.getJSONObject(it) }
        } catch (_: Exception) { loadFailed = true; emptyList<JSONObject>() })
    }
    var label by rememberSaveable { mutableStateOf("") }
    var amount by rememberSaveable { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var syncing by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    fun persist(next: List<JSONObject>) {
        val array = JSONArray().also { value -> next.forEach { value.put(it) } }
        check(prefs.edit().putString("entries", array.toString()).commit())
        items = next
    }

    Column(modifier = Modifier.fillMaxSize().padding(16.dp)) {
        Text("记账", style = MaterialTheme.typography.titleLarge)
        Spacer(modifier = Modifier.height(8.dp))
        Text(
            if (online) "账目先保存在本机，可手动同步到账户。" else "账目保存在本机，绑定通行证后可同步。",
            style = MaterialTheme.typography.bodySmall
        )
        Spacer(modifier = Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            LifePaperField(
                value = label,
                onValueChange = { label = it },
                hint = "用途",
                modifier = Modifier.weight(1f)
            )
            Spacer(modifier = Modifier.width(8.dp))
            LifePaperField(
                value = amount,
                onValueChange = { amount = it },
                hint = "金额",
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                modifier = Modifier.width(96.dp)
            )
            Spacer(modifier = Modifier.width(8.dp))
            LifePaperButton(onClick = {
                val value = ledgerAmount(amount)
                if (value != null) {
                    val timestamp = Instant.now().toString()
                    val entry = JSONObject()
                        .put("id", UUID.randomUUID().toString())
                        .put("note", label.trim())
                        .put("type", "expense")
                        .put("category", "other")
                        .put("occurredAt", timestamp)
                        .put("updatedAt", timestamp)
                        .put("amount", value)
                        .put("revision", 1)
                    try {
                        persist(items + entry)
                        label = ""
                        amount = ""
                        notice = "已保存到本机。"
                    } catch (_: Exception) { notice = "保存失败，请重试。" }
                }
            }, enabled = ledgerAmount(amount) != null && !syncing && !loadFailed) { Text("添加") }
        }
        Text(if (loadFailed) "本机账本无法读取，请保留现有数据。" else notice,
            style = MaterialTheme.typography.bodySmall)
        if (amount.isNotBlank() && ledgerAmount(amount) == null) {
            Text("请输入大于 0 的有效金额，最多保留两位小数。", color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodySmall)
        }
        Spacer(modifier = Modifier.height(12.dp))
        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
            items(items) { item ->
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(item.optString("note", item.optString("label")).ifBlank { "其他支出" }, modifier = Modifier.weight(1f))
                    Text("¥" + String.format("%.2f", item.optDouble("amount", 0.0)))
                }
            }
        }
        Spacer(modifier = Modifier.height(8.dp))
        LifePaperButton(
            onClick = {
                val array = JSONArray()
                items.forEach { array.put(it) }
                syncing = true
                notice = "正在同步…"
                scope.launch {
                    try {
                        val remote = onSync(array)
                        val merged = items.associateBy { it.getString("id") }.toMutableMap()
                        repeat(remote.length()) { index ->
                            val entry = remote.getJSONObject(index)
                            merged[entry.getString("id")] = entry
                        }
                        persist(merged.values.toList())
                        notice = "已与账户同步。"
                    } catch (_: Exception) { notice = "同步失败，本机账目仍保留，请重试。" }
                    finally { syncing = false }
                }
            },
            enabled = online && !syncing && !loadFailed,
            modifier = Modifier.fillMaxWidth()
        ) { Text(if (syncing) "正在同步…" else if (online) "同步到账户" else "绑定通行证后可同步") }
    }
}
