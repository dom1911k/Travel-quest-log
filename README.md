# Japan Quest

Personal Android app for one trip (Japan, Dec 9, 2026 – Jan 11, 2027). It has two jobs:

1. **Guard:** keep a few distracting apps locked. The morning sit unlocks one 15-minute evening
   window, and a slow emergency pass is always there.
2. **Quests:** when the day feels empty, suggest 2–3 things to do in the current city.

Quest data and the itinerary live in [`seed-quests.json`](seed-quests.json).

## Status

| Milestone | What | State |
|---|---|---|
| 0 | Skeleton, CI, GuardPlugin, permission onboarding, **diagnostic screen** | ✅ this build |
| 1 | Blocklist, block screen, sit verification, evening window, emergency pass | next, after measuring |
| 2 | Today screen, seed import, Give me a day, quest list | |
| 3 | jpdb WebView, escape protection, strict profile, souvenirs, log, review, export | |

---

## One-time setup: the signing key (≈10 minutes)

Android only installs updates signed with the **same key** as the installed app, so the key is
created once and stored as GitHub secrets.

**Fastest: reuse your Chess Coach key.** If you still have `keystore-base64.txt` and its password
from the Chess Coach setup, add these secrets to this repository
(**Settings → Secrets and variables → Actions → New repository secret**):

| Secret name | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | the text from `keystore-base64.txt` |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `chesscoach` |

Using one key for two of your own apps is fine; they stay separate apps.

**Or make a new key** (needs Java's `keytool`):

```bash
keytool -genkeypair -keystore japan-quest-release.keystore -storetype PKCS12 -alias japanquest -keyalg RSA -keysize 4096 -validity 36500 -dname "CN=Japan Quest"
```

```bash
base64 -w 0 japan-quest-release.keystore > keystore-base64.txt
```

(macOS: `base64 -i japan-quest-release.keystore -o keystore-base64.txt`.) Then add
`ANDROID_KEYSTORE_BASE64` and `ANDROID_KEYSTORE_PASSWORD` as above; no alias secret is needed.
Keep the keystore and password in your password manager. Never commit the keystore.

## Making a release

1. Repository → **Actions** → **Android release** → **Run workflow**.
2. Type a version, e.g. `0.0.1`. Each release needs a higher number.
3. After ~5 minutes the APK is on the **Releases** page. Open it on the phone, tap
   `JapanQuest-v….apk`, then **Install**.

(Or push a tag: `git tag v0.0.2 && git push origin v0.0.2`.)

## Updating on the phone

You only download the APK by hand once. After that, updates come from inside the app, with no
browser needed (browsers will be blocked):

- Whenever the app is opened or brought back (at most once a minute while it's in development;
  once a day for the final version), **Today** shows a quiet card if a newer release exists → **Update**.
- Any time: **Settings → App updates → Check**.

The first time, Android asks you to allow Japan Quest to install apps (“Allow from this source”).
Android shows its own install screen; tap **Update** there. Data and guard settings are kept.
Never uninstall to update: that deletes the data.

---

## Testing milestone 0 on the Pixel

1. Install the APK and open **Japan Quest** → **Set up the guard**.
2. Turn on, one by one: **Usage access**, **Notification access**, **Accessibility**, **Device admin**
   (overlay is optional). If Android says **“Restricted setting”**: open **App info** (button at the
   bottom of the setup screen) → **⋮** → **Allow restricted settings**, then try again.
3. **Settings → Meditation apps:** check that Insight Timer and AudioDharma are ticked.
4. Do a real Insight Timer sit the way you normally do (screen locked). Later, play an AudioDharma talk.
5. Open **Diagnostics**. Each meditation app shows minutes per signal: foreground, foreground
   service, media playing, ongoing notification. The raw events are below.
6. Tap **Share report** and paste it back to Claude so the sit detection can be tuned to what your
   phone actually reports.

Also worth checking: **reboot the phone**, then look at *Diagnostics → Service lifecycle* for a new
`accessibility_connected` and `notification_listener_connected` line (they should restart by themselves).
Opening the guard's own Settings pages (App info, accessibility toggle, device admin) logs their
window text under *Windows in front*, which milestone 3's Settings bounce will match on.

---

## For developers

Same stack as Chess Coach: React 19 + Vite + TypeScript + Tailwind 4, Capacitor 8, Dexie.

```bash
npm install
```

```bash
npm run dev        # web UI in a browser (native calls are stubbed)
```

```bash
npm test && npm run build && npx cap sync android
```

```bash
cd android && ./gradlew testDebugUnitTest assembleDebug
```

**Architecture rule:** all guard rules and unlock state live natively (SharedPreferences), because
the accessibility service must work while the WebView isn't running. The web UI talks to it only
through `GuardPlugin` (`android/app/src/main/java/io/github/dom1911k/japanquest/guard/`,
`src/lib/guard.ts`). Quests, logs and souvenirs will live in Dexie.

Native pieces:

- `GuardAccessibilityService`: watches the window in front (M0: logs it; M1: blocks).
- `GuardNotificationListener`: media sessions (`getActiveSessions`) and meditation-app notifications.
- `GuardAdminReceiver`: device admin with no policies, only to stop casual uninstalls.
- `DayClock`, `Intervals`: pure logic (04:00 reset in the current timezone, signal intervals), unit-tested.
