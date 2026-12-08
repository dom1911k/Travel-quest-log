package io.github.dom1911k.japanquest.guard

import android.app.Notification
import android.content.ComponentName
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.media.session.MediaController
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject

/**
 * Notification access gives us MediaSessionManager.getActiveSessions, which tells whether a
 * meditation app is playing even with the screen locked. Milestone 0 logs every playback-state
 * change of every media session, plus the meditation apps' own notifications (metadata only,
 * never their text), so we can see on the Pixel which signals a real sit produces.
 */
class GuardNotificationListener : NotificationListenerService() {

    private val handler = Handler(Looper.getMainLooper())
    private var msm: MediaSessionManager? = null
    private val tracked = HashMap<MediaSession.Token, Tracked>()

    private var audioCallback: AudioManager.AudioPlaybackCallback? = null
    private var lastAudio = ""

    private class Tracked(val controller: MediaController, val callback: MediaController.Callback, var lastState: Int)

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
        sync(list ?: emptyList())
    }

    override fun onListenerConnected() {
        super.onListenerConnected()
        connected = true
        DiagLog.service(this, "notification_listener_connected")
        // Anything still open in the logs belongs to a previous run: close it, then log what is true now.
        DiagLog.append(this, DiagLog.MEDIA, JSONObject().put("reset", true))
        DiagLog.append(this, DiagLog.NOTIF, JSONObject().put("reset", true))
        try {
            val m = getSystemService(MediaSessionManager::class.java)
            msm = m
            val cn = ComponentName(this, GuardNotificationListener::class.java)
            m.addOnActiveSessionsChangedListener(sessionsListener, cn, handler)
            sync(m.getActiveSessions(cn))
        } catch (e: Exception) {
            DiagLog.service(this, "media_sessions_error: ${e.message}")
        }
        // Which kinds of audio are playing (Android doesn't say which app). Measures apps like
        // AudioDharma that play without a media session or foreground service.
        try {
            val am = getSystemService(AudioManager::class.java)
            val cb = object : AudioManager.AudioPlaybackCallback() {
                override fun onPlaybackConfigChanged(configs: MutableList<AudioPlaybackConfiguration>?) = logAudio(configs)
            }
            am.registerAudioPlaybackCallback(cb, handler)
            audioCallback = cb
            lastAudio = ""
            logAudio(am.activePlaybackConfigurations)
        } catch (e: Exception) {
            DiagLog.service(this, "audio_callback_error: ${e.message}")
        }
        try {
            val med = GuardPrefs(this).meditationPackages
            activeNotifications?.filter { it.packageName in med }?.forEach { logNotif(it, "active") }
        } catch (_: Exception) {
        }
    }

    override fun onListenerDisconnected() {
        connected = false
        DiagLog.service(this, "notification_listener_disconnected")
        teardown()
        super.onListenerDisconnected()
    }

    override fun onDestroy() {
        connected = false
        teardown()
        super.onDestroy()
    }

    private fun logAudio(configs: List<AudioPlaybackConfiguration>?) {
        try {
            val usages = configs.orEmpty().map { it.audioAttributes.usage }.sorted()
            val music = getSystemService(AudioManager::class.java).isMusicActive
            val key = "$usages|$music"
            if (key == lastAudio) return
            lastAudio = key
            DiagLog.append(this, DiagLog.AUDIO, JSONObject().put("usages", JSONArray(usages)).put("music", music))
        } catch (_: Exception) {
        }
    }

    private fun teardown() {
        try {
            audioCallback?.let { getSystemService(AudioManager::class.java).unregisterAudioPlaybackCallback(it) }
        } catch (_: Exception) {
        }
        audioCallback = null
        try {
            msm?.removeOnActiveSessionsChangedListener(sessionsListener)
        } catch (_: Exception) {
        }
        for ((_, t) in tracked) {
            try {
                t.controller.unregisterCallback(t.callback)
            } catch (_: Exception) {
            }
        }
        if (tracked.isNotEmpty()) DiagLog.append(this, DiagLog.MEDIA, JSONObject().put("reset", true))
        tracked.clear()
    }

    private fun sync(list: List<MediaController>) {
        val now = list.associateBy { it.sessionToken }
        val gone = tracked.keys.filter { it !in now }
        for (token in gone) {
            val t = tracked.remove(token) ?: continue
            try {
                t.controller.unregisterCallback(t.callback)
            } catch (_: Exception) {
            }
            logMedia(t.controller, STATE_GONE)
        }
        for ((token, c) in now) {
            if (token in tracked) continue
            val cb = object : MediaController.Callback() {
                override fun onPlaybackStateChanged(state: PlaybackState?) {
                    val s = state?.state ?: PlaybackState.STATE_NONE
                    val t = tracked[token] ?: return
                    if (s != t.lastState) {
                        t.lastState = s
                        logMedia(c, s)
                    }
                }

                override fun onSessionDestroyed() {
                    if (tracked.remove(token) != null) logMedia(c, STATE_GONE)
                }
            }
            val s = c.playbackState?.state ?: PlaybackState.STATE_NONE
            tracked[token] = Tracked(c, cb, s)
            try {
                c.registerCallback(cb, handler)
            } catch (_: Exception) {
            }
            logMedia(c, s)
        }
    }

    private fun logMedia(c: MediaController, state: Int) {
        DiagLog.append(
            this, DiagLog.MEDIA,
            JSONObject()
                .put("pkg", c.packageName)
                .put("key", c.packageName + "#" + Integer.toHexString(c.sessionToken.hashCode()))
                .put("state", state)
                .put("stateName", stateName(state))
                .put("title", c.metadata?.description?.title?.toString()?.take(60) ?: JSONObject.NULL),
        )
    }

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null || GuardPrefs(this).ended) return
        if (sbn.packageName !in GuardPrefs(this).meditationPackages) return
        logNotif(sbn, "posted")
    }

    override fun onNotificationRemoved(sbn: StatusBarNotification?) {
        if (sbn == null) return
        if (sbn.packageName !in GuardPrefs(this).meditationPackages) return
        logNotif(sbn, "removed")
    }

    private fun logNotif(sbn: StatusBarNotification, what: String) {
        val n = sbn.notification
        DiagLog.append(
            this, DiagLog.NOTIF,
            JSONObject()
                .put("what", what)
                .put("pkg", sbn.packageName)
                .put("key", sbn.key)
                .put("ongoing", (n.flags and Notification.FLAG_ONGOING_EVENT) != 0)
                .put("fgs", (n.flags and Notification.FLAG_FOREGROUND_SERVICE) != 0)
                .put("category", n.category ?: JSONObject.NULL)
                .put("channel", n.channelId ?: JSONObject.NULL)
                .put("template", n.extras?.getString(Notification.EXTRA_TEMPLATE) ?: JSONObject.NULL)
                .put("media", n.extras?.containsKey(Notification.EXTRA_MEDIA_SESSION) == true),
        )
    }

    companion object {
        @Volatile var connected = false
        const val STATE_GONE = -1

        fun stateName(s: Int): String = when (s) {
            STATE_GONE -> "GONE"
            PlaybackState.STATE_NONE -> "NONE"
            PlaybackState.STATE_STOPPED -> "STOPPED"
            PlaybackState.STATE_PAUSED -> "PAUSED"
            PlaybackState.STATE_PLAYING -> "PLAYING"
            PlaybackState.STATE_FAST_FORWARDING -> "FAST_FORWARDING"
            PlaybackState.STATE_REWINDING -> "REWINDING"
            PlaybackState.STATE_BUFFERING -> "BUFFERING"
            PlaybackState.STATE_ERROR -> "ERROR"
            PlaybackState.STATE_CONNECTING -> "CONNECTING"
            PlaybackState.STATE_SKIPPING_TO_PREVIOUS -> "SKIPPING_PREV"
            PlaybackState.STATE_SKIPPING_TO_NEXT -> "SKIPPING_NEXT"
            PlaybackState.STATE_SKIPPING_TO_QUEUE_ITEM -> "SKIPPING_QUEUE"
            else -> "STATE_$s"
        }
    }
}
