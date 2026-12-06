package cn.zhengzhengstudio.lifediary.ui.ledger

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant

internal object LedgerMealBridge {
    fun addMealExpense(context: Context, amount: Double, note: String): Boolean {
        if (!amount.isFinite() || amount <= 0.0) return false
        return try {
            val prefs = context.getSharedPreferences("life_ledger", Context.MODE_PRIVATE)
            val array = JSONArray(prefs.getString("entries", "[]") ?: "[]")
            val timestamp = Instant.now().toString()
            val entry = JSONObject()
                .put("id", "meal-${System.currentTimeMillis()}-${(Math.random() * 1_000_000).toInt()}")
                .put("note", note.trim().take(120))
                .put("type", "expense")
                .put("category", "food")
                .put("occurredAt", timestamp)
                .put("updatedAt", timestamp)
                .put("amount", amount)
                .put("revision", 1)
            array.put(entry)
            prefs.edit().putString("entries", array.toString()).commit()
        } catch (_: Exception) {
            false
        }
    }
}
