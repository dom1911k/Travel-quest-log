package io.github.dom1911k.japanquest.guard

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import io.github.dom1911k.japanquest.MainActivity
import io.github.dom1911k.japanquest.R
import java.time.LocalDate
import java.time.ZoneId

/**
 * A to-do's own reminder: a quiet notification at its time on due days, only while it isn't
 * ticked. The text is just the title. Each to-do has its own alarm and notification id, so
 * they don't replace each other. Exact alarms when allowed (a pill shouldn't drift), else
 * inexact.
 */
object TodoReminders {
    const val CHANNEL = "todos"
    const val FIRE = "io.github.dom1911k.japanquest.TODO_REMINDER"
    const val EXTRA_ID = "todo"
    private const val BASE = 5000

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("todoReminders", Context.MODE_PRIVATE)

    /** Alarm request code and notification id for a to-do: stable, and clear of the other ids. */
    fun code(id: String): Int = BASE + Math.floorMod(id.hashCode(), 1000)

    /**
     * When it next goes off after [now]: the first due day (a guard day) at [minute] that isn't
     * the day it's ticked on. A time before 04:00 belongs to the guard day, so it falls on the
     * next calendar day. Null when nothing is due in the mirrored days.
     */
    fun nextAt(now: Long, zone: ZoneId, minute: Int, due: Collection<String>, tickedOn: String?): Long? {
        for (day in due.sorted()) {
            if (day == tickedOn) continue
            val date = runCatching { LocalDate.parse(day) }.getOrNull() ?: continue
            val calendar = if (minute < DayClock.RESET_HOUR * 60) date.plusDays(1) else date
            val at = calendar.atTime(minute / 60, minute % 60).atZone(zone).toInstant().toEpochMilli()
            if (at > now) return at
        }
        return null
    }

    fun exactAllowed(ctx: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        return ctx.getSystemService(AlarmManager::class.java)?.canScheduleExactAlarms() == true
    }

    private fun intent(ctx: Context, id: String, code: Int): PendingIntent = PendingIntent.getBroadcast(
        ctx, code,
        Intent(ctx, ReminderReceiver::class.java).setAction(FIRE).putExtra(EXTRA_ID, id),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** (Re)sets every to-do alarm from the mirrored state. Cheap; runs on every change. */
    fun schedule(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val p = prefs(ctx)
        // Cancel what was set before (a to-do may have lost its time or been deleted).
        for (c in p.getStringSet("set", emptySet()).orEmpty()) {
            val parts = c.split(":", limit = 2)
            val code = parts.getOrNull(0)?.toIntOrNull() ?: continue
            am.cancel(intent(ctx, parts.getOrElse(1) { "" }, code))
        }
        val state = Reminder.state(ctx)
        val now = System.currentTimeMillis()
        val zone = ZoneId.systemDefault()
        val exact = exactAllowed(ctx)
        val set = mutableSetOf<String>()
        val nm = ctx.getSystemService(NotificationManager::class.java)
        val today = DayClock.dayKey(now, zone)
        for (t in state?.todos.orEmpty()) {
            // Ticked: a reminder still showing for it can go.
            if (t.done && state?.day == today) nm?.cancel(code(t.id))
            val minute = t.remindMin ?: continue
            val at = nextAt(now, zone, minute, t.due, if (t.done) state?.day else null) ?: continue
            val code = code(t.id)
            val pi = intent(ctx, t.id, code)
            try {
                if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
                else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            } catch (_: SecurityException) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
            }
            set += "$code:${t.id}"
        }
        p.edit().putStringSet("set", set).apply()
    }

    fun fire(ctx: Context, id: String) {
        try {
            val state = Reminder.state(ctx) ?: return
            val item = state.todos?.find { it.id == id } ?: return
            if (item.remindMin == null) return
            val today = DayClock.dayKey(System.currentTimeMillis(), ZoneId.systemDefault())
            if (!ReminderText.open(state, item, today)) return
            if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "To-do reminders", NotificationManager.IMPORTANCE_DEFAULT).apply { setShowBadge(false) },
            )
            val code = code(id)
            val open = PendingIntent.getActivity(
                ctx, code,
                Intent(ctx, MainActivity::class.java).putExtra(BlockActivity.EXTRA_PAGE, "today")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            nm.notify(
                code,
                NotificationCompat.Builder(ctx, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat_torii)
                    .setContentTitle(item.title)
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setBadgeIconType(NotificationCompat.BADGE_ICON_NONE)
                    .build(),
            )
        } finally {
            schedule(ctx)
        }
    }
}
