package io.github.dom1911k.japanquest.guard

import android.content.Context
import android.content.res.Configuration
import android.graphics.Color
import java.time.LocalTime

/**
 * The app's two palettes. Daytime: washi paper, ink, muted indigo. Evening (20:00 until the
 * 04:00 reset, or whenever Android is in dark mode): sumi-ink background, washi text, a softer
 * indigo. Both keep body text well above 4.5:1.
 */
object Palette {
    data class Colors(
        val washi: Int,
        val paper: Int,
        val line: Int,
        val ink: Int,
        val inkSoft: Int,
        val inkFaint: Int,
        val indigo: Int,
        val onIndigo: Int,
        val matcha: Int,
        val field: Int,
        val dark: Boolean,
    )

    val DAY = Colors(
        washi = Color.parseColor("#F4EFE4"),
        paper = Color.parseColor("#FBF8F1"),
        line = Color.parseColor("#E2D9C7"),
        ink = Color.parseColor("#22201C"),
        inkSoft = Color.parseColor("#5B554B"),
        inkFaint = Color.parseColor("#8A8376"),
        indigo = Color.parseColor("#2F3E66"),
        onIndigo = Color.WHITE,
        matcha = Color.parseColor("#6B7A4B"),
        field = Color.WHITE,
        dark = false,
    )

    val EVENING = Colors(
        washi = Color.parseColor("#1B1916"),
        paper = Color.parseColor("#25221E"),
        line = Color.parseColor("#3A352E"),
        ink = Color.parseColor("#F1EADB"),
        inkSoft = Color.parseColor("#CDC4B2"),
        inkFaint = Color.parseColor("#9A917F"),
        indigo = Color.parseColor("#8B95C0"),
        onIndigo = Color.parseColor("#1B1916"),
        matcha = Color.parseColor("#A9B880"),
        field = Color.parseColor("#2C2925"),
        dark = true,
    )

    fun systemDark(ctx: Context): Boolean =
        (ctx.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES

    fun isEvening(hour: Int): Boolean = hour >= 20 || hour < DayClock.RESET_HOUR

    fun now(ctx: Context): Colors = if (systemDark(ctx) || isEvening(LocalTime.now().hour)) EVENING else DAY
}
