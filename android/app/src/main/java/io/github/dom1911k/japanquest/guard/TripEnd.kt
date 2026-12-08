package io.github.dom1911k.japanquest.guard

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import io.github.dom1911k.japanquest.MainActivity
import io.github.dom1911k.japanquest.R
import io.github.dom1911k.japanquest.guard.ChangeRules.Pending
import java.time.LocalDate
import java.time.ZoneId

/**
 * The end of the trip. From 04:00 on the last day (in the phone's zone) the guard can be ended
 * at once, without the 24 hours. Nothing turns off by itself: a quiet notification on the day
 * says it's possible.
 */
object TripEnd {
    const val FIRE = "io.github.dom1911k.japanquest.TRIP_END"
    private const val ID = 4301
    private const val NOTICE_HOUR = 9

    /** From 04:00 on [tripEnd] (the guard day has begun) in [zone]. */
    fun eligible(tripEnd: String, nowMs: Long, zone: ZoneId): Boolean =
        tripEnd.isNotEmpty() && DayClock.dayKey(nowMs, zone) >= tripEnd

    /** What ending does: the guard is released (blocking, Settings bounce, device admin) and nothing waits any more. */
    data class Result(val ended: Boolean, val release: Boolean, val pending: List<Pending>)

    /** Null when it's too early. Ending twice changes nothing. Logs are not touched. */
    fun end(tripEnd: String, alreadyEnded: Boolean, nowMs: Long, zone: ZoneId): Result? {
        if (alreadyEnded) return Result(ended = true, release = false, pending = emptyList())
        if (!eligible(tripEnd, nowMs, zone)) return null
        return Result(ended = true, release = true, pending = emptyList())
    }

    /** When the notification is due: [NOTICE_HOUR] on the last day, or soon if that has passed. */
    fun noticeAt(tripEnd: String, nowMs: Long, zone: ZoneId): Long? {
        val day = runCatching { LocalDate.parse(tripEnd) }.getOrNull() ?: return null
        val at = day.atTime(NOTICE_HOUR, 0).atZone(zone).toInstant().toEpochMilli()
        return maxOf(at, nowMs + 60_000)
    }

    private fun intent(ctx: Context) = PendingIntent.getBroadcast(
        ctx, ID, Intent(ctx, ReminderReceiver::class.java).setAction(FIRE),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    /** Sets the alarm for the notification, unless it's been posted or the guard has ended. */
    fun schedule(ctx: Context) {
        val am = ctx.getSystemService(AlarmManager::class.java) ?: return
        val p = GuardPrefs(ctx)
        val end = p.rules.tripEnd
        am.cancel(intent(ctx))
        if (end.isEmpty() || p.ended || p.endNoticeFor == end) return
        val at = noticeAt(end, System.currentTimeMillis(), ZoneId.systemDefault()) ?: return
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, intent(ctx))
    }

    /** Posts "Trip's over…" once, on or after the last day, while the guard still runs. */
    fun notifyIfDue(ctx: Context) {
        val p = GuardPrefs(ctx)
        val end = p.rules.tripEnd
        if (p.ended || end.isEmpty() || p.endNoticeFor == end) return
        if (!eligible(end, System.currentTimeMillis(), ZoneId.systemDefault())) return schedule(ctx)
        p.endNoticeFor = end
        if (!NotificationManagerCompat.from(ctx).areNotificationsEnabled()) return
        val nm = ctx.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(
            NotificationChannel(Reminder.CHANNEL, "Evening reminder", NotificationManager.IMPORTANCE_DEFAULT).apply { setShowBadge(false) },
        )
        val open = PendingIntent.getActivity(
            ctx, ID,
            Intent(ctx, MainActivity::class.java).putExtra(BlockActivity.EXTRA_PAGE, "today")
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        nm.notify(
            ID,
            NotificationCompat.Builder(ctx, Reminder.CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_torii)
                .setContentTitle("Trip's over")
                .setContentText("You can end the guard whenever you're ready.")
                .setContentIntent(open)
                .setAutoCancel(true)
                .setBadgeIconType(NotificationCompat.BADGE_ICON_NONE)
                .build(),
        )
    }

    fun clearNotice(ctx: Context) {
        runCatching { ctx.getSystemService(NotificationManager::class.java)?.cancel(ID) }
        runCatching { ctx.getSystemService(AlarmManager::class.java)?.cancel(intent(ctx)) }
    }
}
