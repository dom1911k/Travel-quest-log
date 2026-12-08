package io.github.dom1911k.japanquest.guard

import android.app.admin.DevicePolicyManager
import android.content.Context
import io.github.dom1911k.japanquest.guard.ChangeRules.Change
import io.github.dom1911k.japanquest.guard.ChangeRules.Kind
import io.github.dom1911k.japanquest.guard.ChangeRules.Pending
import io.github.dom1911k.japanquest.guard.ChangeRules.Rules
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/**
 * Applies rule changes with the 24-hour rule (see [ChangeRules]) and keeps the waiting ones.
 * While the guard isn't protecting itself (released, or the accessibility service is off) every
 * change applies at once.
 */
object Changes {
    private val lock = Any()

    fun isProtected(ctx: Context): Boolean = !GuardPrefs(ctx).released && GuardPlugin.accessibilityEnabled(ctx)

    /** The rules are locked: nothing can be loosened, not even with a wait. */
    fun isLocked(ctx: Context, now: Long = System.currentTimeMillis()): Boolean {
        val p = GuardPrefs(ctx)
        return !p.released && !p.ended && RuleLock.locked(p.lockUntil, now)
    }

    /** The running lock's end, or 0. */
    fun lockUntil(ctx: Context, now: Long = System.currentTimeMillis()): Long = if (isLocked(ctx, now)) GuardPrefs(ctx).lockUntil else 0L

    private fun zone() = java.time.ZoneId.systemDefault()

    data class View(val current: Rules, val target: Rules, val pending: List<Pending>, val protected: Boolean)

    fun view(ctx: Context, now: Long = System.currentTimeMillis()): View = synchronized(lock) {
        applyDue(ctx, now)
        val p = GuardPrefs(ctx)
        val pending = read(p)
        val current = p.rules
        View(current, ChangeRules.target(current, pending), pending, isProtected(ctx))
    }

    /**
     * Ask for new rules: [edit] gets the target (what the screens show) and returns your wish.
     * While the rules are locked, a wish that loosens anything is refused; with [lenient] (an
     * import) only its stricter part applies.
     */
    fun request(ctx: Context, lenient: Boolean = false, edit: (Rules) -> Rules): View = synchronized(lock) {
        val now = System.currentTimeMillis()
        applyDue(ctx, now)
        val p = GuardPrefs(ctx)
        val pending = read(p)
        val current = p.rules
        val next = edit(ChangeRules.target(current, pending))
        if (isLocked(ctx, now)) {
            val (applied, refused) = ChangeRules.split(current, next)
            if (refused.isNotEmpty() && !lenient) throw IllegalStateException(RuleLock.lockedText(p.lockUntil, zone()))
            p.rules = applied
            write(p, ChangeRules.reconcile(pending, applied, emptyList(), now) { UUID.randomUUID().toString() })
        } else if (!isProtected(ctx)) {
            p.rules = next
            write(p, pending.filter { it.change.kind == Kind.RELEASE })
        } else {
            val (applied, delayed) = ChangeRules.split(current, next)
            p.rules = applied
            write(p, ChangeRules.reconcile(pending, next, delayed, now) { UUID.randomUUID().toString() })
        }
        GuardAccessibilityService.recheck()
        view(ctx, now)
    }

    fun cancel(ctx: Context, id: String): View = synchronized(lock) {
        val p = GuardPrefs(ctx)
        write(p, read(p).filter { it.id != id })
        view(ctx)
    }

    /** "Release the guard": starts the 24 hours (or releases at once if nothing is protected). Not while locked. */
    fun release(ctx: Context): View = synchronized(lock) {
        val p = GuardPrefs(ctx)
        if (isLocked(ctx)) throw IllegalStateException(RuleLock.lockedText(p.lockUntil, zone()))
        val pending = read(p)
        if (!isProtected(ctx)) {
            releaseNow(ctx)
        } else if (pending.none { it.change.kind == Kind.RELEASE }) {
            val now = System.currentTimeMillis()
            write(p, pending + Pending(UUID.randomUUID().toString(), Change(Kind.RELEASE), now, now + ChangeRules.DELAY_MS))
            GuardLog.append(ctx, "protection") { put("what", "release_started") }
        }
        view(ctx)
    }

    /**
     * Lock the rules for [days] guard days, or until the trip ends (null). Extending is instant;
     * shortening is refused. Every waiting loosening is cancelled.
     */
    fun lockRules(ctx: Context, days: Int?, now: Long = System.currentTimeMillis()): View = synchronized(lock) {
        applyDue(ctx, now)
        val p = GuardPrefs(ctx)
        if (p.released || p.ended) throw IllegalStateException("The guard isn't on, so there's nothing to lock.")
        val end = RuleLock.end(now, days, p.rules.tripEnd, zone())
            ?: throw IllegalArgumentException(if (days == null) "There's no trip end date to lock until." else "That lock would end right away.")
        startLock(ctx, p, end, now)
        view(ctx, now)
    }

    /** A lock from an import: only if it's still running and longer than this one, capped at the trip end. */
    fun importLock(ctx: Context, until: Long, now: Long = System.currentTimeMillis()) = synchronized(lock) {
        val p = GuardPrefs(ctx)
        if (p.released || p.ended) return@synchronized
        val cap = RuleLock.end(now, null, p.rules.tripEnd, zone())
        val end = if (cap != null) minOf(until, cap) else until
        if (end > now && end > p.lockUntil) startLock(ctx, p, end, now)
    }

    private fun startLock(ctx: Context, p: GuardPrefs, end: Long, now: Long) {
        val pending = read(p)
        val started = RuleLock.start(p.lockUntil, end, pending, now)
            ?: throw IllegalArgumentException("${RuleLock.lockedText(p.lockUntil, zone())} A lock can only be extended.")
        val extending = RuleLock.locked(p.lockUntil, now)
        p.lockUntil = started.until
        write(p, pending - started.cancelled.toSet())
        GuardLog.append(ctx, "protection") {
            put("what", if (extending) "lock_extended" else "locked")
            put("until", started.until)
            put("cancelled", started.cancelled.size)
        }
    }

    /** Guard again after a release. Stricter, so at once. */
    fun arm(ctx: Context): View = synchronized(lock) {
        val p = GuardPrefs(ctx)
        if (p.released) {
            p.released = false
            GuardLog.append(ctx, "protection") { put("what", "armed") }
        }
        view(ctx)
    }

    /** Applies whatever has waited long enough. Cheap when nothing is waiting. */
    fun applyDue(ctx: Context, now: Long = System.currentTimeMillis()) = synchronized(lock) {
        val p = GuardPrefs(ctx)
        val pending = read(p)
        if (pending.isEmpty()) return@synchronized
        val (due, waiting) = if (isProtected(ctx)) ChangeRules.due(pending, now) else pending to emptyList()
        if (due.isEmpty()) return@synchronized
        var rules = p.rules
        for (d in due) {
            if (d.change.kind == Kind.RELEASE) releaseNow(ctx) else rules = ChangeRules.apply(rules, d.change)
        }
        p.rules = rules
        // A release makes everything else go through too.
        if (p.released && waiting.isNotEmpty()) {
            p.rules = waiting.fold(p.rules) { r, w -> ChangeRules.apply(r, w.change) }
            write(p, emptyList())
        } else {
            write(p, waiting)
        }
        GuardAccessibilityService.recheck()
    }

    private fun releaseNow(ctx: Context) {
        val p = GuardPrefs(ctx)
        p.released = true
        GuardLog.append(ctx, "protection") { put("what", "released") }
        try {
            val dpm = ctx.getSystemService(DevicePolicyManager::class.java)
            val admin = GuardPlugin.adminComponent(ctx)
            if (dpm.isAdminActive(admin)) dpm.removeActiveAdmin(admin)
        } catch (e: Exception) {
            DiagLog.service(ctx, "remove_admin_failed: ${e.message}")
        }
    }

    // ---- JSON ----

    private fun read(p: GuardPrefs): List<Pending> = try {
        val a = JSONArray(p.pendingJson)
        (0 until a.length()).mapNotNull { i -> fromJson(a.getJSONObject(i)) }
    } catch (_: Exception) {
        emptyList()
    }

    private fun write(p: GuardPrefs, list: List<Pending>) {
        p.pendingJson = JSONArray(list.map { toJson(it) }).toString()
    }

    fun toJson(x: Pending): JSONObject = JSONObject()
        .put("id", x.id)
        .put("kind", x.change.kind.name)
        .put("values", JSONArray(x.change.values))
        .put("number", x.change.number)
        .put("createdAt", x.createdAt)
        .put("dueAt", x.dueAt)

    private fun fromJson(o: JSONObject): Pending? = try {
        val v = o.optJSONArray("values") ?: JSONArray()
        Pending(
            o.getString("id"),
            Change(Kind.valueOf(o.getString("kind")), (0 until v.length()).map { v.getString(it) }, o.optInt("number")),
            o.getLong("createdAt"),
            o.getLong("dueAt"),
        )
    } catch (_: Exception) {
        null
    }

    fun rulesJson(r: Rules): JSONObject = JSONObject()
        .put("blocked", JSONArray(r.blocked.sorted()))
        .put("meditation", JSONArray(r.meditation.sorted()))
        .put("domains", JSONArray(r.domains.sorted()))
        .put("eveningStartMin", r.eveningStartMin)
        .put("windowMinutes", r.windowMinutes)
        .put("windowLatestStartMin", r.latestStartMin)
        .put("sitThresholdMin", r.sitThresholdMin)
        .put("profile", r.profile)
        .put("tripEnd", r.tripEnd)

    /**
     * "End the guard now", from 04:00 on the trip's last day: no 24 hours. Blocking, the Settings
     * bounce and device admin go; the per-day guard stops; every log stays. False if it's too early.
     */
    fun endTrip(ctx: Context, now: Long = System.currentTimeMillis()): Boolean = synchronized(lock) {
        val p = GuardPrefs(ctx)
        val result = TripEnd.end(p.rules.tripEnd, p.ended, now, java.time.ZoneId.systemDefault()) ?: return@synchronized false
        if (p.ended) return@synchronized true
        p.ended = result.ended
        p.endedAt = now
        if (result.release) releaseNow(ctx)
        write(p, result.pending)
        GuardLog.append(ctx, "protection") { put("what", "trip_ended") }
        GuardAccessibilityService.recheck()
        TripEnd.clearNotice(ctx)
        true
    }

    /** "Restart guard" (at home, later): guarded again, with no trip end. Setup runs again for the switches. */
    fun restart(ctx: Context): View = synchronized(lock) {
        val p = GuardPrefs(ctx)
        p.ended = false
        p.endedAt = 0L
        p.released = false
        p.lockUntil = 0L
        // No end date is stricter than any date: at once.
        p.rules = p.rules.copy(tripEnd = "")
        write(p, read(p).filter { it.change.kind != Kind.TRIP_END })
        GuardLog.append(ctx, "protection") { put("what", "restarted") }
        GuardAccessibilityService.recheck()
        view(ctx)
    }
}
