# Guard tests on the Pixel (by hand)

A blocked app must stay blocked **every time it comes to the front**, until the evening window or
an emergency pass unlocks it. These cases can't be tested in CI. Run them on the phone after every
release that touches the guard.

## Before you start

- **Guard health** is all green (Usage access, Notification access, Accessibility, Device admin).
- Chrome is on the blocklist (browsers are by default). For case 7, YouTube or Chrome must be able
  to play a video in picture-in-picture.
- No evening window running and no pass (the block screen says so).
- Have **Settings → Diagnostics → Service lifecycle** at hand. Every block writes lines there:

| Line | Meaning |
|---|---|
| `block: com.android.chrome (event)` | A block, and what triggered it: `event` (Android said an app opened), `windows` (the windows on screen changed), `watchdog` (the 1-second check), `screen` (the screen came on or the phone was unlocked), `recheck` (an unlock ended, or the blocklist changed). Split screen and picture-in-picture are named after the trigger. |
| `watchdog_caught: com.android.chrome` | The watchdog found Chrome in front without any window event for it: the bug this fix is about. |
| `block_visible: com.android.chrome after 240 ms` | The block screen came. |
| `block_screen_missing: …, went home, trying again` | Android didn't show the block screen. We went Home and tried once more. |
| `block_not_shown: …, no longer on screen` | The app had already gone before the block screen came. |
| `pip_closed: …` / `pip_close_failed: …` | Closing a picture-in-picture window. |
| `front_source: windows` | How the service reads the front app. `usage` or `none` would mean the window list isn't available. |

Write down the result of each case (✅ / ❌) and, for a ❌, the Service lifecycle lines from that minute.

## Blocked: Chrome must be blocked in every case

1. **Home, then the icon.** Open Chrome → block screen. Press Home (or swipe up). Open Chrome from
   its icon → block screen again.
2. **Recents.** Open Chrome → block screen → Home. Open Recents, tap Chrome → block screen.
3. **Quick switch.** Open Chrome → block screen → Home. Open another app (Maps). Swipe along the
   bottom edge to switch back to Chrome → block screen.
4. **A link from another app.** In LINE or WhatsApp, tap a web link that opens in Chrome →
   block screen.
5. **Lock and unlock.** Open Chrome → block screen. Lock the phone. Unlock it → block screen
   (Chrome may show for a moment first).
6. **Split screen.** Recents → Maps' icon → **Split screen**, pick Chrome for the other half →
   the phone goes Home and the block screen opens full screen.
7. **Picture-in-picture.** Play a video in YouTube (or full screen in Chrome) and press Home so it
   shrinks into a small window → the small window closes and the block screen opens full screen.
8. **Again and again.** Repeat cases 1, 2 and 3 five times in a row each, without waiting.
   Every single time → block screen.

## jpdb: must always open (it's a Chrome Custom Tab)

9. Open **jpdb** from its icon → jpdb, no block screen. Use it for a minute (the guard checks
   every second, so it must stay).
10. Press Home, then open jpdb from its icon again → jpdb.
11. The same, coming back through Recents.
12. Open Chrome → block screen → **Open jpdb** → jpdb.
13. Sign in with Google in jpdb (log out first if you're already signed in): the account chooser
    and Google's pages stay open.
14. In jpdb, follow a link to another site → block screen.

## Unlocked: everything is allowed

During the evening window (or with an emergency pass), go through cases 1–7 again. Chrome opens
normally every time, including in split screen and picture-in-picture.

**When the unlock ends** with Chrome open, the block screen comes within about 1 second. (Use a
pass: it's shorter than waiting for the window to end.)

## Also check

- Our own app, the keyboard, the notification shade and the volume panel never bring up the
  block screen.
- Starting an emergency pass and then leaving the block screen cancels it. The next block screen
  says "You left the screen, so the pass was cancelled."
