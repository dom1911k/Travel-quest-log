package io.github.dom1911k.japanquest

import android.app.Application
import io.github.dom1911k.japanquest.guard.DiagLog
import io.github.dom1911k.japanquest.guard.Reminder
import io.github.dom1911k.japanquest.guard.TodoReminders
import io.github.dom1911k.japanquest.guard.TripEnd

/** Writes any crash into the diagnostic log before Android ends the process. */
class JapanQuestApp : Application() {
    override fun onCreate() {
        super.onCreate()
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, e ->
            try {
                val root = generateSequence(e) { it.cause }.last()
                val where = root.stackTrace.take(6).joinToString(" < ") {
                    "${it.className.substringAfterLast('.')}.${it.methodName}:${it.lineNumber}"
                }
                DiagLog.service(this, "crash in ${thread.name}: ${root.javaClass.simpleName}: ${root.message?.take(160)} at $where")
            } catch (_: Throwable) {
            }
            previous?.uncaughtException(thread, e)
        }
        // Every start (app, accessibility service, boot): make sure the evening reminder is set.
        try {
            Reminder.schedule(this)
            TodoReminders.schedule(this)
            TripEnd.schedule(this)
        } catch (_: Exception) {
        }
    }
}
