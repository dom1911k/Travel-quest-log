package io.github.dom1911k.japanquest.guard

import android.Manifest
import android.app.AppOpsManager
import android.app.admin.DevicePolicyManager
import android.app.Activity
import android.content.ClipData
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.annotation.SuppressLint
import android.os.Build
import android.os.PowerManager
import android.os.Process
import android.provider.MediaStore
import android.provider.Settings
import io.github.dom1911k.japanquest.album.Backups
import io.github.dom1911k.japanquest.album.PhotoStore
import io.github.dom1911k.japanquest.album.TripBook
import io.github.dom1911k.japanquest.album.TripBookActivity
import java.io.File
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PermissionState
import com.getcapacitor.PluginMethod
import androidx.activity.result.ActivityResult
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray

/**
 * The web UI's door to the native guard. All guard state lives natively; the web layer only
 * reads and writes it through these methods.
 */
@CapacitorPlugin(
    name = "Guard",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class GuardPlugin : Plugin() {

    private val ctx: Context get() = context

    // ---- Permissions & onboarding ----

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val r = JSObject()
        r.put("usageAccess", hasUsageAccess(ctx))
        r.put("notificationAccess", NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName))
        r.put("notificationListenerConnected", GuardNotificationListener.connected)
        r.put("accessibility", accessibilityEnabled(ctx))
        r.put("accessibilityRunning", GuardAccessibilityService.running)
        r.put("deviceAdmin", ctx.getSystemService(DevicePolicyManager::class.java).isAdminActive(adminComponent(ctx)))
        r.put("overlay", Settings.canDrawOverlays(ctx))
        // Guard health: reminders, exact reminder times, and the battery exemption.
        r.put("notificationsAllowed", NotificationManagerCompat.from(ctx).areNotificationsEnabled())
        r.put("exactAlarms", TodoReminders.exactAllowed(ctx))
        r.put("batteryUnrestricted", ctx.getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(ctx.packageName) == true)
        r.put("sdk", Build.VERSION.SDK_INT)
        r.put("device", "${Build.MANUFACTURER} ${Build.MODEL}")
        r.put("version", try {
            ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName
        } catch (_: Exception) {
            "?"
        })
        call.resolve(r)
    }

    @PluginMethod
    @SuppressLint("BatteryLife")
    fun openSetting(call: PluginCall) {
        val kind = call.getString("kind") ?: return call.reject("kind missing")
        val pkgUri = Uri.parse("package:${ctx.packageName}")
        val attempts: List<Intent> = when (kind) {
            "usage" -> listOf(
                Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, pkgUri),
                Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS),
            )
            "notifications" -> listOfNotNull(
                if (Build.VERSION.SDK_INT >= 30) Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS)
                    .putExtra(
                        Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                        ComponentName(ctx, GuardNotificationListener::class.java).flattenToString(),
                    ) else null,
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS),
            )
            "accessibility" -> listOf(
                Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                    .putExtra(Intent.EXTRA_COMPONENT_NAME, ComponentName(ctx, GuardAccessibilityService::class.java).flattenToString()),
                Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS),
            )
            "admin" -> listOf(
                Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
                    .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent(ctx))
                    .putExtra(
                        DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                        "Stops an impulsive uninstall. You can release it in the app with a 24-hour wait.",
                    ),
            )
            "overlay" -> listOf(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkgUri))
            "appInfo" -> listOf(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri))
            "appNotifications" -> listOf(
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName),
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri),
            )
            "exactAlarms" -> listOfNotNull(
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, pkgUri) else null,
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkgUri),
            )
            // A sideloaded app for one phone: asking directly is fine (Android shows a yes/no dialog).
            "battery" -> listOf(
                Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkgUri),
                Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS),
            )
            else -> return call.reject("unknown kind $kind")
        }
        for (i in attempts) {
            try {
                // The device-admin dialog must stay in our task so it returns here.
                if (kind != "admin") i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (kind == "admin") activity.startActivity(i) else ctx.startActivity(i)
                return call.resolve()
            } catch (_: Exception) {
                // Try the next, more general screen.
            }
        }
        call.reject("No settings screen found for $kind")
    }

    // ---- Apps ----

    @PluginMethod
    fun listApps(call: PluginCall) {
        val withIcons = call.getBoolean("icons", true) == true
        Thread {
            try {
                val arr = JSArray()
                val browsers = Apps.browsers(ctx)
                for (a in Apps.launchable(ctx)) {
                    val o = JSObject().put("pkg", a.pkg).put("label", a.label).put("browser", a.pkg in browsers)
                    if (withIcons) Apps.iconBase64(ctx, a.pkg)?.let { o.put("icon", it) }
                    arr.put(o)
                }
                call.resolve(JSObject().put("apps", arr))
            } catch (e: Exception) {
                call.reject("Could not list apps: ${e.message}")
            }
        }.start()
    }

    // ---- Rules (with the 24-hour rule) ----

    @PluginMethod
    fun getRules(call: PluginCall) = background(call) { rulesJson(Changes.view(ctx)) }

    /** Any of blocked, meditation, domains, eveningStartMin, windowMinutes, windowLatestStartMin, sitThresholdMin, profile, tripEnd. */
    @PluginMethod
    fun setRules(call: PluginCall) = background(call) {
        val d = call.data
        fun set(key: String): Set<String>? = d.optJSONArray(key)?.let { a -> (0 until a.length()).map { a.getString(it) }.toSet() }
        fun int(key: String): Int? = if (d.has(key)) d.getInt(key) else null
        val before = Changes.view(ctx)
        val v = Changes.request(ctx) { t ->
            t.copy(
                blocked = set("blocked") ?: t.blocked,
                meditation = set("meditation") ?: t.meditation,
                domains = set("domains")?.map { it.trim().lowercase() }?.filter { it.isNotEmpty() }?.toSet() ?: t.domains,
                eveningStartMin = int("eveningStartMin") ?: t.eveningStartMin,
                windowMinutes = int("windowMinutes")?.coerceIn(1, 120) ?: t.windowMinutes,
                latestStartMin = int("windowLatestStartMin")?.coerceIn(0, 24 * 60 - 1) ?: t.latestStartMin,
                sitThresholdMin = int("sitThresholdMin")?.coerceIn(1, 120) ?: t.sitThresholdMin,
                profile = d.optString("profile").takeIf { it == ChangeRules.PHONE || it == ChangeRules.STRICT } ?: t.profile,
                tripEnd = if (d.has("tripEnd")) d.optString("tripEnd").trim().also {
                    require(it.isEmpty() || Regex("\\d{4}-\\d{2}-\\d{2}").matches(it)) { "The trip end has to be a date." }
                } else t.tripEnd,
            ).also {
                val touchesWindow = d.has("eveningStartMin") || d.has("windowLatestStartMin")
                if (touchesWindow && !ChangeRules.windowValid(it.eveningStartMin, it.latestStartMin)) {
                    throw IllegalArgumentException("The latest start has to be after the evening start.")
                }
            }
        }
        if (d.has("profile")) GuardPrefs(ctx).profileChosen = true
        if (d.has("tripEnd")) TripEnd.schedule(ctx)
        val newIds = v.pending.map { it.id }.toSet() - before.pending.map { it.id }.toSet()
        rulesJson(v).put("delayed", JSONArray(v.pending.filter { it.id in newIds }.map { Changes.toJson(it) }))
    }

    /** "End the guard now": from 04:00 on the trip's last day, at once. */
    @PluginMethod
    fun endGuard(call: PluginCall) = background(call) {
        if (!Changes.endTrip(ctx)) throw IllegalStateException("The trip isn't over yet.")
        rulesJson(Changes.view(ctx))
    }

    /** Guard again after the trip (at home): no trip end, and setup runs again. */
    @PluginMethod
    fun restartGuard(call: PluginCall) = background(call) {
        val v = Changes.restart(ctx)
        TripEnd.schedule(ctx)
        rulesJson(v)
    }

    @PluginMethod
    fun cancelPending(call: PluginCall) = background(call) { rulesJson(Changes.cancel(ctx, call.getString("id") ?: "")) }

    @PluginMethod
    fun releaseGuard(call: PluginCall) = background(call) { rulesJson(Changes.release(ctx)) }

    @PluginMethod
    fun armGuard(call: PluginCall) = background(call) { rulesJson(Changes.arm(ctx)) }

    /** {days: 3 | 7 | 14 | null}: lock the rules (null: until the trip ends). Extending only. */
    @PluginMethod
    fun lockRules(call: PluginCall) = background(call) {
        val d = call.data
        val days = if (d.has("days") && !d.isNull("days")) d.getInt("days") else null
        require(days == null || days in 1..60) { "A lock is 1 to 60 days." }
        rulesJson(Changes.lockRules(ctx, days))
    }

    // ---- Evening reminder (not a guard rule: changes are instant) ----

    @PluginMethod
    fun getReminder(call: PluginCall) = background(call) { JSObject.fromJSONObject(Reminder.json(ctx)) }

    @PluginMethod
    fun setReminder(call: PluginCall) = background(call) {
        val d = call.data
        Reminder.set(ctx, if (d.has("on")) d.getBoolean("on") else null, if (d.has("minute")) d.getInt("minute") else null)
        JSObject.fromJSONObject(Reminder.json(ctx))
    }

    /** Exact alarms for to-do reminders: allowed? (Android 12+ asks the user.) */
    @PluginMethod
    fun exactAlarms(call: PluginCall) = background(call) { JSObject().put("allowed", TodoReminders.exactAllowed(ctx)) }

    /** Opens the system page where exact alarms are allowed for this app. */
    @PluginMethod
    fun openExactAlarms(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            runCatching {
                activity.startActivity(
                    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, android.net.Uri.parse("package:${ctx.packageName}")),
                )
            }
        }
        call.resolve()
    }

    /** {day, picked, photos, starred, tripStart, tripEnd, workdays, todos}: what the reminders need to know. */
    @PluginMethod
    fun setReminderState(call: PluginCall) = background(call) {
        Reminder.setState(ctx, call.data.toString())
        JSObject()
    }

    @PluginMethod
    fun setInstead(call: PluginCall) = background(call) {
        call.getArray("instead")?.let { a -> GuardPrefs.parseInstead(a.toString())?.let { GuardPrefs(ctx).instead = it } }
        rulesJson(Changes.view(ctx))
    }

    private fun rulesJson(v: Changes.View): JSObject {
        val p = GuardPrefs(ctx)
        return JSObject()
            .put("rules", Changes.rulesJson(v.target))
            .put("current", Changes.rulesJson(v.current))
            .put("pending", JSONArray(v.pending.map { Changes.toJson(it) }))
            .put("protected", v.protected)
            .put("released", p.released)
            .put("ended", p.ended)
            .put("endedAt", p.endedAt)
            .put("endEligible", TripEnd.eligible(v.current.tripEnd, System.currentTimeMillis(), java.time.ZoneId.systemDefault()))
            .put("profileChosen", p.profileChosen)
            .put("instead", GuardPrefs.insteadJson(p.instead))
            .put("meditationIsDefault", p.meditationIsDefault)
            .put("deviceAdmin", ctx.getSystemService(DevicePolicyManager::class.java).isAdminActive(adminComponent(ctx)))
            .put("lockUntil", Changes.lockUntil(ctx))
    }

    // ---- Allowed web apps (jpdb) ----

    @PluginMethod
    fun openWebApp(call: PluginCall) {
        val i = Intent(ctx, WebAppActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        call.getString("url")?.let { i.putExtra(WebAppActivity.EXTRA_URL, it) }
        if (call.getBoolean("builtin", false) == true) {
            // A separate document, so it doesn't land on top of an open jpdb tab.
            i.putExtra(WebAppActivity.EXTRA_BUILTIN, true).addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK or Intent.FLAG_ACTIVITY_NEW_DOCUMENT)
        }
        ctx.startActivity(i)
        call.resolve()
    }

    // ---- Guard state ----

    @PluginMethod
    fun getState(call: PluginCall) = background(call) { stateJson() }

    @PluginMethod
    fun startWindow(call: PluginCall) = background(call) {
        GuardState.startWindow(ctx)
        stateJson()
    }

    @PluginMethod
    fun confirmSit(call: PluginCall) = background(call) {
        val ok = GuardState.confirmManualSit(ctx, call.getString("where") ?: "")
        stateJson().put("ok", ok)
    }

    private fun stateJson(): JSObject {
        val s = GuardState.snapshot(ctx)
        val p = GuardPrefs(ctx)
        return JSObject()
            .put("now", s.now)
            .put("day", s.day)
            .put(
                "sit",
                JSObject()
                    .put("sat", s.sit.sat)
                    .put("method", s.sit.method)
                    .put("detail", s.sit.detail)
                    .put("autoMs", s.sit.autoMs)
                    .put("thresholdMs", s.sit.thresholdMs),
            )
            .put(
                "window",
                JSObject()
                    .put("state", s.window.state.name)
                    .put("endsAt", s.window.endsAt)
                    .put("opensAt", s.window.opensAt)
                    .put("latestAt", s.window.latestAt)
                    .put("minutes", p.windowMinutes),
            )
            .put("passesToday", s.passesToday)
            .put("nextWaitMs", s.nextWaitMs)
            .put("timer", timerJson())
            .put("guardOn", accessibilityEnabled(ctx))
            .put("profile", p.profile)
            .put("ended", p.ended)
            .put("tripEnd", p.tripEnd)
            .put("endEligible", TripEnd.eligible(p.tripEnd, System.currentTimeMillis(), java.time.ZoneId.systemDefault()))
            .put("lockUntil", Changes.lockUntil(ctx))
    }

    // ---- Sit timer ----

    @PluginMethod
    fun startTimer(call: PluginCall) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "timerPermissionResult")
            return
        }
        startTimerNow(call)
    }

    // The timer runs either way; without the permission its notification just stays hidden.
    @PermissionCallback
    private fun timerPermissionResult(call: PluginCall) = startTimerNow(call)

    private fun startTimerNow(call: PluginCall) {
        try {
            TimerService.start(ctx, call.getInt("minutes", 15) ?: 15)
            call.resolve(timerJson())
        } catch (e: Exception) {
            call.reject("Could not start the timer: ${e.message}")
        }
    }

    @PluginMethod
    fun stopTimer(call: PluginCall) {
        TimerService.stop(ctx)
        call.resolve()
    }

    private fun timerJson(): JSObject {
        val p = GuardPrefs(ctx)
        val running = p.timerStartedAt != 0L
        return JSObject()
            .put("running", running)
            .put("endsAt", if (running) p.timerStartedAt + p.timerDurationMs else 0L)
            .put("minutes", p.timerDurationMs / 60_000)
    }

    // ---- Export / import ----

    @PluginMethod
    fun exportNative(call: PluginCall) = background(call) { JSObject.fromJSONObject(DataTransfer.nativeJson(ctx)) }

    @PluginMethod
    fun importNative(call: PluginCall) = background(call) {
        val data = call.getObject("data") ?: JSObject()
        JSObject.fromJSONObject(DataTransfer.importNative(ctx, data))
    }

    /** Shares an export through the share sheet: {name, text, zip} (zip adds the photos). */
    @PluginMethod
    fun shareExport(call: PluginCall) = background(call) {
        val name = call.getString("name") ?: "japan-quest.json"
        val text = call.getString("text") ?: "{}"
        val zip = call.getBoolean("zip", false) == true
        val file = if (zip) DataTransfer.writeZip(ctx, name, text) else DataTransfer.writeJson(ctx, name, text)
        DataTransfer.share(ctx, file, if (zip) "application/zip" else "application/json")
        JSObject().put("bytes", file.length())
    }

    /** Opens the file picker for a .json or .zip export; resolves with its JSON text. */
    @PluginMethod
    fun pickImport(call: PluginCall) {
        val i = Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*")
            .putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("application/json", "application/zip", "application/octet-stream", "text/plain"))
        // Starts in Documents/Japan Quest/Backups (the picker treats it as a hint).
        if (call.getBoolean("backups") == true) {
            i.putExtra(
                android.provider.DocumentsContract.EXTRA_INITIAL_URI,
                android.provider.DocumentsContract.buildDocumentUri("com.android.externalstorage.documents", "primary:" + Backups.FOLDER.trimEnd('/')),
            )
        }
        startActivityForResult(call, i, "importPicked")
    }

    @ActivityCallback
    private fun importPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val uri = result.data?.data ?: return call.resolve(JSObject().put("cancelled", true))
        background(call) {
            val (text, photos) = DataTransfer.read(ctx, uri)
            JSObject().put("text", text).put("photos", photos)
        }
    }

    // ---- Photos (camera and gallery) ----

    /** The shot the camera has open in this process (null after Android killed the app). */
    private var cameraFile: File? = null

    private fun savedJson(s: PhotoStore.Saved) = JSObject.fromJSONObject(s.json())

    /** Opens the camera; the shot goes full size to Pictures/Japan Quest and small into the app. */
    @PluginMethod
    fun takePhoto(call: PluginCall) {
        val f = PhotoStore.newCameraFile(ctx)
        cameraFile = f
        val uri = PhotoStore.uriFor(ctx, f)
        val intent = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(MediaStore.EXTRA_OUTPUT, uri)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        intent.clipData = ClipData.newRawUri("photo", uri)
        try {
            startActivityForResult(call, intent, "photoTaken")
        } catch (e: Exception) {
            cameraFile = null
            f.delete()
            PhotoStore.clearPending(ctx)
            call.reject("No camera app found")
        }
    }

    @ActivityCallback
    private fun photoTaken(call: PluginCall?, result: ActivityResult) {
        val inMemory = cameraFile
        cameraFile = null
        // After Android killed the app, only the remembered path knows where the shot went.
        val f = inMemory ?: PhotoStore.pendingCameraFile(ctx)
        PhotoStore.clearPending(ctx)
        val ok = result.resultCode == Activity.RESULT_OK && f != null && f.exists() && f.length() > 0
        if (!ok) {
            f?.delete()
            call?.resolve(JSObject().put("cancelled", true))
            return
        }
        if (inMemory != null && call != null) {
            background(call) {
                val saved = savedJson(PhotoStore.saveCapture(ctx, f!!))
                sweepOrphans()
                saved
            }
            return
        }
        // The page that asked is gone: save it as a recovered shot; the new page makes a moment of it.
        Thread {
            runCatching { PhotoStore.saveCapture(ctx, f!!) }.getOrNull()?.let { PhotoStore.addRecovered(ctx, it) }
            sweepOrphans()
            notifyListeners("photosRecovered", JSObject(), true)
            call?.resolve(JSObject().put("recovered", true))
        }.start()
    }

    /** Leftover shots from earlier camera trips, if any. */
    private fun sweepOrphans() {
        if (runCatching { PhotoStore.rescue(ctx, cameraFile?.name) }.getOrDefault(emptyList()).isNotEmpty()) {
            notifyListeners("photosRecovered", JSObject(), true)
        }
    }

    /** At every app start: saves leftover camera shots and returns those still without a moment. */
    @PluginMethod
    fun rescuePhotos(call: PluginCall) = background(call) {
        runCatching { PhotoStore.rescue(ctx, cameraFile?.name) }
        JSObject().put("photos", PhotoStore.recovered(ctx))
    }

    /** The web side made moments for these recovered shots. */
    @PluginMethod
    fun ackRecovered(call: PluginCall) = background(call) {
        PhotoStore.ackRecovered(ctx, call.getArray("paths")?.toList<String>()?.toSet() ?: emptySet())
        JSObject()
    }

    /** Thumbnails for photos saved before they existed (and after an import). */
    @PluginMethod
    fun makeThumbs(call: PluginCall) = background(call) { JSObject().put("made", PhotoStore.makeThumbs(ctx)) }

    /** The system photo picker, up to `max` photos. App copies only (they're already in the gallery). */
    @PluginMethod
    fun pickPhotos(call: PluginCall) {
        val max = (call.getInt("max") ?: 6).coerceAtLeast(1)
        val intent = if (Build.VERSION.SDK_INT >= 33) {
            Intent(MediaStore.ACTION_PICK_IMAGES).apply {
                if (max > 1) putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX, minOf(max, MediaStore.getPickImagesMaxLimit()))
            }
        } else {
            Intent(Intent.ACTION_GET_CONTENT).setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, max > 1)
        }
        startActivityForResult(call, intent, "photosPicked")
    }

    @ActivityCallback
    private fun photosPicked(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val data = result.data
        if (result.resultCode != Activity.RESULT_OK || data == null) return call.resolve(JSObject().put("photos", JSONArray()))
        val uris = data.clipData?.let { c -> (0 until c.itemCount).map { c.getItemAt(it).uri } } ?: listOfNotNull(data.data)
        val max = (call.getInt("max") ?: 6).coerceAtLeast(1)
        background(call) {
            val out = JSONArray()
            var failed = 0
            for (u in uris.take(max)) {
                try {
                    out.put(savedJson(PhotoStore.savePicked(ctx, u)))
                } catch (_: Exception) {
                    failed++
                }
            }
            JSObject().put("photos", out).put("failed", failed)
        }
    }

    /** Writes the trip book (HTML + the app copies of its photos) and shows it. */
    @PluginMethod
    fun openTripBook(call: PluginCall) {
        val html = call.getString("html") ?: return call.reject("No book")
        val large = call.getArray("large")?.toList<String>() ?: emptyList()
        val small = call.getArray("small")?.toList<String>() ?: emptyList()
        val title = call.getString("title") ?: "Trip book"
        Thread {
            try {
                var last = 0L
                TripBook.write(ctx, html, large, small) { done, total ->
                    val now = System.currentTimeMillis()
                    if (now - last > 120 || done == total) {
                        last = now
                        notifyListeners("tripBookProgress", JSObject().put("done", done).put("total", total))
                    }
                }
                ctx.startActivity(
                    Intent(ctx, TripBookActivity::class.java).putExtra(TripBookActivity.EXTRA_TITLE, title)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                )
                call.resolve()
            } catch (e: Exception) {
                call.reject(e.message ?: e.javaClass.simpleName)
            }
        }.start()
    }

    // ---- Automatic backup ----

    /**
     * mode "snapshot": only keeps the web tables for the evening alarm's backup.
     * mode "open": also backs up if 20+ hours have passed. mode "now": backs up now.
     */
    @PluginMethod
    fun backup(call: PluginCall) = background(call) {
        val web = call.getString("web") ?: throw IllegalArgumentException("No data")
        val mode = call.getString("mode") ?: "snapshot"
        Backups.saveSnapshot(ctx, web)
        val written = when (mode) {
            "now" -> Backups.write(ctx, web)
            // Round 6: the full backup before the album update, waited for.
            "prePhotos" -> Backups.write(ctx, web, prefix = io.github.dom1911k.japanquest.album.BackupPlan.PRE_PHOTOS)
            // Round 7: the same before the to-do rhythms change.
            "preRhythms" -> Backups.write(ctx, web, prefix = io.github.dom1911k.japanquest.album.BackupPlan.PRE_RHYTHMS)
            "open" -> if (io.github.dom1911k.japanquest.album.BackupPlan.dueOnOpen(Backups.lastAt(ctx), System.currentTimeMillis())) Backups.write(ctx, web) else null
            else -> null
        }
        JSObject.fromJSONObject(Backups.json(ctx)).put("written", written)
    }

    @PluginMethod
    fun getBackups(call: PluginCall) = background(call) { JSObject.fromJSONObject(Backups.json(ctx)) }

    /** One of the backups listed by getBackups, as text. */
    @PluginMethod
    fun readBackup(call: PluginCall) = background(call) {
        val uri = call.getString("uri") ?: throw IllegalArgumentException("No file")
        val (text, photos) = DataTransfer.read(ctx, Uri.parse(uri))
        JSObject().put("text", text).put("photos", photos)
    }

    // ---- App errors (for the diagnostics screen) ----

    @PluginMethod
    fun logError(call: PluginCall) {
        DiagLog.append(
            ctx, DiagLog.APP,
            org.json.JSONObject()
                .put("kind", call.getString("kind") ?: "error")
                .put("message", (call.getString("message") ?: "").take(500))
                .put("stack", (call.getString("stack") ?: "").take(1500))
                .put("screen", call.getString("screen") ?: ""),
        )
        call.resolve()
    }

    // ---- Evening palette ----

    /** Status and navigation bar icons to match the web palette; reports Android's dark mode. */
    @PluginMethod
    fun setEvening(call: PluginCall) {
        val on = call.getBoolean("on") ?: false
        val act = activity ?: return call.resolve(JSObject().put("systemDark", Palette.systemDark(ctx)))
        act.runOnUiThread {
            val w = act.window
            w.decorView.setBackgroundColor(if (on) Palette.EVENING.washi else Palette.DAY.washi)
            androidx.core.view.WindowInsetsControllerCompat(w, w.decorView).apply {
                isAppearanceLightStatusBars = !on
                isAppearanceLightNavigationBars = !on
            }
            call.resolve(JSObject().put("systemDark", Palette.systemDark(ctx)))
        }
    }

    @PluginMethod
    fun systemDark(call: PluginCall) = call.resolve(JSObject().put("dark", Palette.systemDark(ctx)))

    // ---- Guard log ----

    @PluginMethod
    fun getLog(call: PluginCall) = background(call) {
        JSObject().put("entries", JSONArray(GuardLog.all(ctx).reversed()))
    }

    // ---- Navigation from the block screen and notifications ----

    /** The page the app was opened for (block screen, timer notification), once. */
    @PluginMethod
    fun takeLaunchPage(call: PluginCall) {
        val i = activity?.intent
        val page = i?.getStringExtra(BlockActivity.EXTRA_PAGE)
        i?.removeExtra(BlockActivity.EXTRA_PAGE)
        call.resolve(JSObject().put("page", page))
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        val page = intent.getStringExtra(BlockActivity.EXTRA_PAGE) ?: return
        intent.removeExtra(BlockActivity.EXTRA_PAGE)
        notifyListeners("navigate", JSObject().put("page", page))
    }

    private fun background(call: PluginCall, work: () -> JSObject) {
        Thread {
            try {
                call.resolve(work())
            } catch (e: Exception) {
                call.reject(e.message ?: e.javaClass.simpleName)
            }
        }.start()
    }

    // ---- Diagnostics (milestone 0) ----

    @PluginMethod
    fun getDiagnostics(call: PluginCall) {
        val from = call.getLong("from")
        Thread {
            try {
                call.resolve(Diagnostics.build(ctx, from))
            } catch (e: Exception) {
                call.reject("Diagnostics failed: ${e.message}")
            }
        }.start()
    }

    @PluginMethod
    fun clearDiagnostics(call: PluginCall) {
        DiagLog.clear(ctx)
        call.resolve()
    }

    companion object {
        fun adminComponent(ctx: Context) = ComponentName(ctx, GuardAdminReceiver::class.java)

        fun hasUsageAccess(ctx: Context): Boolean {
            val ops = ctx.getSystemService(AppOpsManager::class.java)
            val mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), ctx.packageName)
            return mode == AppOpsManager.MODE_ALLOWED
        }

        fun accessibilityEnabled(ctx: Context): Boolean {
            val enabled = Settings.Secure.getString(ctx.contentResolver, Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES) ?: return false
            val me = ComponentName(ctx, GuardAccessibilityService::class.java)
            return enabled.split(':').any { ComponentName.unflattenFromString(it) == me }
        }
    }
}
