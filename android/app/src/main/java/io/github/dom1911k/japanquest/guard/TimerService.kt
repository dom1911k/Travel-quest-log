package io.github.dom1911k.japanquest.guard

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import io.github.dom1911k.japanquest.MainActivity
import io.github.dom1911k.japanquest.R

/**
 * The in-app sit timer: a foreground service with a bell at the start and the end. A finished
 * timer logs today's sit. Ending early logs nothing.
 */
class TimerService : Service() {

    private val handler = Handler(Looper.getMainLooper())
    private var wakeLock: PowerManager.WakeLock? = null
    private var player: MediaPlayer? = null

    private val done = Runnable { complete() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            val p = GuardPrefs(this)
            if (p.timerStartedAt != 0L) GuardLog.append(this, "timer_stopped") {
                put("minutes", p.timerDurationMs / 60_000)
                put("sat_ms", System.currentTimeMillis() - p.timerStartedAt)
            }
            p.timerStartedAt = 0L
            p.timerDurationMs = 0L
            finish(0)
            return START_NOT_STICKY
        }
        val p = GuardPrefs(this)
        val now = System.currentTimeMillis()
        val endAt = p.timerStartedAt + p.timerDurationMs
        try {
            ServiceCompat.startForeground(
                this, NOTIF_ID, ongoing(endAt, p.timerDurationMs),
                if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0,
            )
        } catch (e: Exception) {
            DiagLog.service(this, "timer_foreground_failed: ${e.message}")
        }
        if (p.timerStartedAt == 0L) {
            finish(0)
            return START_NOT_STICKY
        }
        running = true
        if (wakeLock?.isHeld != true) {
            wakeLock = getSystemService(PowerManager::class.java)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JapanQuest:sit")
                .apply { acquire(p.timerDurationMs + 60_000) }
        }
        if (intent?.action == ACTION_START) bell()
        handler.removeCallbacks(done)
        handler.postDelayed(done, maxOf(0L, endAt - now) + 500) // a little after, so the time is surely up
        return START_NOT_STICKY
    }

    private fun complete() {
        val minutes = GuardPrefs(this).timerDurationMs / 60_000
        GuardState.completeTimerIfDue(this) // may already be logged if the guard looked first
        bell()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        running = false
        try {
            getSystemService(NotificationManager::class.java).notify(
                DONE_ID,
                NotificationCompat.Builder(this, CHANNEL_DONE)
                    .setSmallIcon(R.drawable.ic_stat_torii)
                    .setContentTitle("Sit done · $minutes min")
                    .setContentText("Logged for today.")
                    .setContentIntent(openApp("today"))
                    .setAutoCancel(true)
                    .setSilent(true)
                    .build(),
            )
        } catch (_: Exception) {
        }
        finish(9_000) // let the bell ring out
    }

    private fun finish(afterMs: Long) {
        handler.removeCallbacks(done)
        running = false
        handler.postDelayed({
            ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
            player?.release()
            player = null
            wakeLock?.let { if (it.isHeld) it.release() }
            wakeLock = null
            stopSelf()
        }, afterMs)
    }

    private fun bell() {
        try {
            player?.release()
            val attrs = AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_ALARM) // rings through Do Not Disturb, like an alarm
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
            val am = getSystemService(AudioManager::class.java)
            player = MediaPlayer.create(this, R.raw.bell, attrs, am.generateAudioSessionId())?.apply {
                setVolume(0.7f, 0.7f)
                start()
            }
        } catch (e: Exception) {
            DiagLog.service(this, "bell_failed: ${e.message}")
        }
    }

    private fun ongoing(endAt: Long, durationMs: Long) = NotificationCompat.Builder(this, ensureChannels())
        .setSmallIcon(R.drawable.ic_stat_torii)
        .setContentTitle("Sitting · ${durationMs / 60_000} min")
        .setContentText("A bell rings at the end.")
        .setWhen(endAt)
        .setShowWhen(true)
        .setUsesChronometer(true)
        .setChronometerCountDown(true)
        .setOngoing(true)
        .setSilent(true)
        .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
        .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        .setContentIntent(openApp("sit"))
        .addAction(
            0, "End early",
            PendingIntent.getService(
                this, 1, Intent(this, TimerService::class.java).setAction(ACTION_STOP),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            ),
        )
        .build()

    private fun openApp(page: String): PendingIntent = PendingIntent.getActivity(
        this, page.hashCode(),
        Intent(this, MainActivity::class.java).putExtra(BlockActivity.EXTRA_PAGE, page)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
    )

    private fun ensureChannels(): String {
        val nm = getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel(CHANNEL_TIMER, "Sit timer", NotificationManager.IMPORTANCE_LOW))
        nm.createNotificationChannel(NotificationChannel(CHANNEL_DONE, "Sit finished", NotificationManager.IMPORTANCE_DEFAULT))
        return CHANNEL_TIMER
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        player?.release()
        wakeLock?.let { if (it.isHeld) it.release() }
        running = false
        super.onDestroy()
    }

    companion object {
        @Volatile var running = false
        private const val ACTION_START = "start"
        private const val ACTION_STOP = "stop"
        private const val CHANNEL_TIMER = "sit_timer"
        private const val CHANNEL_DONE = "sit_done"
        private const val NOTIF_ID = 41
        private const val DONE_ID = 42

        fun start(ctx: Context, minutes: Int) {
            val p = GuardPrefs(ctx)
            p.timerStartedAt = System.currentTimeMillis()
            p.timerDurationMs = minutes.coerceIn(1, 120) * 60_000L
            ContextCompat.startForegroundService(ctx, Intent(ctx, TimerService::class.java).setAction(ACTION_START))
        }

        fun stop(ctx: Context) {
            ctx.startService(Intent(ctx, TimerService::class.java).setAction(ACTION_STOP))
        }
    }
}
