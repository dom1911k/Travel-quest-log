package io.github.dom1911k.japanquest.guard

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import io.github.dom1911k.japanquest.MainActivity
import io.github.dom1911k.japanquest.R
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZonedDateTime

/** What's still open this evening, in words. Pure, so it can be unit-tested. */
object ReminderText {
    /** Mirrored from the app: today's guard day and what's done. */
    data class State(
        val day: String,
        val journal: Boolean = false,
        val picked: Boolean = false,
        val photos: Int = 0,
        val starred: Boolean = false,
        val tripStart: String = "",
        val tripEnd: String = "",
    )

    /** "1 journal page · pick tomorrow's one thing · star today's photo", or null when nothing is open. */
    fun build(state: State?, today: String): String? {
        // A state from an earlier day means nothing has been done today yet.
        val s = if (state?.day == today) state else State(today, tripStart = state?.tripStart ?: "", tripEnd = state?.tripEnd ?: "")
        val tomorrow = runCatching { LocalDate.parse(today).plusDays(1).toString() }.getOrNull()
        val tripTomorrow = tomorrow != null && s.tripStart.isNotEmpty() && s.tripEnd.isNotEmpty() &&
            tomorrow >= s.tripStart && tomorrow <= s.tripEnd
        val open = buildList {
            if (!s.journal) add("1 journal page")
            if (tripTomorrow && !s.picked) add("pick tomorrow's one thing")
            if (s.photos > 0 && !s.starred) add("star today's photo")
        }
        return open.takeIf { it.isNotEmpty() }?.joinToString(" · ")
    }

    fun parse(json: String?): State? = try {
        json?.let { JSONObject(it) }?.let { o ->
            State(
                day = o.optString("day"),
                journal = o.optBoolean("journal"),
                picked = o.optBoolean("picked"),
                photos = o.optInt("photos"),
                starred = o.optBoolean("starred"),
                tripStart = o.optString("tripStart"),
                tripEnd = o.optString("tripEnd"),
            )
        }
    } catch (_: Exception) {
        null
    }
}

/**
 * One local notification in the evening (default 21:00) listing what's still open. Not a guard
 * rule: on/off and the time change instantly. Sends nothing if everything is done or if
 * notifications are off.
 */
object Reminder {
    const val CHANNEL = "evening"
    private const val ACTION_FIRE = "io.github.dom1911k.japanquest.REMINDER"
    private const val ID = 4201

    private fun prefs(ctx: Context) = ctx.applicationContext.getSharedPreferences("reminder", Context.MODE_PRIVATE)

    fun on(ctx: Context) = prefs(ctx).getBoolean("on", true)
    fun minute(ctx: Context) = prefs(ctx).getInt("minute", 21 * 60)

    fun set(ctx: Context, on: Boolean?, minute: Int?) {
        prefs(ctx).edit().apply {
            on?.let { putBoolean("on", it) }
            minute?.let { putInt("minute", it.coerceIn(0, 24 * 60 - 1)) }
        }.apply()
        schedule(ctx)
    }

    fun setState(ctx: Context, json: String) = prefs(ctx).edit().putString("state", json).apply()

    fun json(ctx: Context): JSONObject = JSONObject()
        .put("on", on(ctx))
        .put("minute", minute(ctx))
        .put("notificationsAllowed", NotificationManagerCompat.from(ctx).areNotificationsEnabled())

    /** The next time the reminder is due, after [now]. */
    fun nextAt(now: Long, minute: Int, zone: ZoneId): Long {
        val n = ZonedDateTime.ofInstant(java.time.Instant.ofEpochMilli(now), zone)
        var t = n.withHour(minute / 60).withMinute(minute % 60).withSecond(0).withNano(0)
        if (!t.isAfter(n)) t = t.plusDays(1)
        return t.toInstant().toEpochMilli()
    }

    private fun alarmIntent(ctx: Context): PendingIntent = PendingIntent.getBroadcast(
        ctx, ID, Intent(ctx, ReminderReceiver::class.java).setAction(ACTION_FIRE),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** (Re)sets the alarm, or cancels it when the reminder is off. Cheap, so it runs at every app start. */
    fun schedule(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val pi = alarmIntent(ctx)
        am.cancel(pi)
        if (!on(ctx)) return
        // Inexact on purpose: no exact-alarm permission needed, and a few minutes either way is fine.
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, nextAt(System.currentTimeMillis(), minute(ctx), ZoneId.systemDefault()), pi)
    }

    fun fire(ctx: Context) {
        try {
            if (!on(ctx) || !NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return
            val today = DayClock.dayKey(System.currentTimeMillis(), ZoneId.systemDefault())
            val text = ReminderText.build(ReminderText.parse(prefs(ctx).getString("state", null)), today) ?: return
            val nm = ctx.getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Evening reminder", NotificationManager.IMPORTANCE_DEFAULT).apply { setShowBadge(false) },
            )
            val open = PendingIntent.getActivity(
                ctx, ID,
                Intent(ctx, MainActivity::class.java).putExtra(BlockActivity.EXTRA_PAGE, "evening")
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
            nm.notify(
                ID,
                NotificationCompat.Builder(ctx, CHANNEL)
                    .setSmallIcon(R.drawable.ic_stat_torii)
                    .setContentTitle("This evening")
                    .setContentText(text)
                    .setStyle(NotificationCompat.BigTextStyle().bigText(text))
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .setOnlyAlertOnce(true)
                    .setNumber(0)
                    .setBadgeIconType(NotificationCompat.BADGE_ICON_NONE)
                    .build(),
            )
        } finally {
            schedule(ctx)
        }
    }

    const val FIRE = ACTION_FIRE
}

/** The reminder's alarm, and the system events after which alarms have to be set again. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        if (intent.action == Reminder.FIRE) Reminder.fire(ctx) else Reminder.schedule(ctx)
    }
}
