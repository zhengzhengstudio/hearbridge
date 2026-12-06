package cn.zhengzhengstudio.lifediary

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import java.util.Calendar

class HealthReminder : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!context.getSharedPreferences("health_settings", Context.MODE_PRIVATE).getBoolean("reminders", false)) return
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) { setEnabled(context, true); return }
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(NotificationChannel("health", "生活记录提醒", NotificationManager.IMPORTANCE_DEFAULT))
        val open = PendingIntent.getActivity(context, 73, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        manager.notify(73, NotificationCompat.Builder(context, "health")
            .setSmallIcon(android.R.drawable.ic_popup_reminder).setContentTitle("生活日记")
            .setContentText("留一点时间，记录今天的感受。")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setContentIntent(open).setAutoCancel(true).build())
    }

    companion object {
        fun setEnabled(context: Context, enabled: Boolean) {
            val alarm = context.getSystemService(AlarmManager::class.java)
            val action = PendingIntent.getBroadcast(context, 73, Intent(context, HealthReminder::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            if (enabled) {
                val first = Calendar.getInstance().apply {
                    set(Calendar.HOUR_OF_DAY, 20); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0)
                    if (timeInMillis <= System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR, 1)
                }
                alarm.setInexactRepeating(AlarmManager.RTC_WAKEUP, first.timeInMillis, AlarmManager.INTERVAL_DAY, action)
            } else alarm.cancel(action)
            context.getSharedPreferences("health_settings", Context.MODE_PRIVATE).edit().putBoolean("reminders", enabled).apply()
        }
    }
}
