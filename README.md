# Japan Quest

Personal Android app for one trip (Japan, Dec 9, 2026 – Jan 11, 2027). It has two jobs:

1. **Guard:** keep a few distracting apps locked. The morning sit unlocks one 15-minute evening
   window, and a slow emergency pass is always there.
2. **Quests:** when the day feels empty, suggest 2–3 things to do in the current city.

Quest data and the itinerary live in [`seed-quests.json`](seed-quests.json).

## Status

| Milestone | What | State |
|---|---|---|
| 0 | Skeleton, CI, GuardPlugin, permission onboarding, **diagnostic screen** | ✅ |
| 1 | Blocklist, block screen, sit verification, evening window, emergency pass, guard log | ✅ |
| 2 | Today screen, seed import, Give me a day, quest list, quick-add, done with note and photo | ✅ |
| 3 | jpdb WebView, escape protection, strict profile, souvenirs, trip log, weekly review, export | ✅ |
| Round 2 · A | Latest start for the window, evening reminder, "instead" items open apps, solo or with Risa | ✅ |
| Round 2 · B | Documenting the trip: gallery copies, moments, photo of the day, Album, collections, trip book | ✅ |
| Round 2 · C | Polish: scroll position, remembered answers, tabs, haptics, evening palette | ✅ |
| Round 3 · A | Stability: rescued camera shots, thumbnails, error screens, daily backup, smaller fixes | ✅ |
| Round 3 · B | Photo quests that fit naturally: on the way, keep an eye out, quick done, collections from anywhere | ✅ |
| Round 3 · C | Polish: in-app confirmations, Undo, Today by time of day, album landing and sticky chapters, viewer gestures, skeletons, big fonts | ✅ |
| Round 4 · A | Your own to-dos, each with its own rhythm and reminder | ✅ |
| Round 4 · B | Ending the trip: end the guard on the last day, Back home with the trip book and a checklist | ✅ |
| Round 4 · C+D | Fewer, better choices: a shortlist per stay, one suggestion at a time, Not for me; small fixes | ✅ |
| Round 5 · A | Lock the rules: nothing can be loosened for 3, 7 or 14 days, or until the trip ends | ✅ |
| Round 5 · B | Guard health: a status dot on Today, one page with a Fix button for each permission | ✅ this build (frozen for the trip: bug fixes only) |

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

## How the guard works (milestone 1)

- **Blocked apps** (Settings → Blocked apps): preselected on first start from what is installed:
  Chrome and every other browser, YouTube, Netflix, eBay, Kleinanzeigen, willhaben, Vinted, Taobao,
  Xianyu/Goofish, Reddit. A browser installed later is added on its own.
- **The day** starts at 04:00 in the phone's current timezone, so landing in Tokyo just works.
- **Today's sit** counts once any of these is true:
  - your meditation apps were active for 15 minutes in total today (Insight Timer: its foreground
    service and media session, so a locked screen is fine; AudioDharma: only while it is on screen,
    for now);
  - the in-app timer (15/20/30 min, bell at start and end) ran to the end;
  - you logged a sit without the phone, with where you sat.
- **The evening window:** after the sit and after 18:00, *Start my 15 minutes* (Today, or the block
  screen) opens every blocked app for 15 minutes. Once a day.
- **Emergency pass:** on the block screen, *I actually need it now* → say what for (12+ characters)
  → wait 1 min, then 3 min, then 10 min for each further pass that day (never under 5 min after
  20:00) → that app opens for 5 minutes. Leaving the block screen while waiting cancels it.
- **Guard log** (Settings → Guard log): every sit, window and pass, with the reasons.
- Fails open: if Accessibility is off, nothing is blocked. Escape protection (24-hour delays for
  loosening the rules, the Settings bounce) comes in milestone 3; until then changes apply at once.

## Today and quests (milestone 2)

- **Today** shows where you are (from the itinerary in `seed-quests.json`; Settings → Current city
  to override), whether it's a workday or a car day, and a day-trip option if there is one.
- **Give me a day:** weather, energy, time → 2–3 quests for where you are plus 1 wildcard. Car-only
  quests only on car days (Dec 18–25), date-bound ones only on their dates (and first when they
  fit), quests you haven't done first, skipped ones never. Two shuffles, then pick.
- **The habit strip:** Sat (from the guard), Moved 15 min, Journal page (with an optional photo),
  Laptop stayed packed (not on workdays). No streaks; unchecked is just empty.
- **Tomorrow's one thing:** after 18:00, pick it; the next morning it's at the top of Today.
- **Rhythm facts:** last onsen/sento and last 3h+ hike, from done quests; **+** logs one.
- **Quests tab:** by city and category; **+** adds one in ten seconds (name, category, city,
  optional map link). Done asks for an optional one-line memory and a photo.
- The bundled seed is merged on first launch and whenever an update changes it; Settings →
  Import a quests file merges a newer file. Both merge by id and keep your statuses and notes.

## The rest (milestone 3)

- **jpdb:** its own launcher icon (**jpdb**) and its own window: a web screen that only opens the
  allowed sites (default `jpdb.io`, subdomains included). Stays logged in; pull down to refresh.
  The block screen links to it when a browser is blocked. Settings → Allowed sites.
- **The 24-hour rule:** while the guard is on, anything that loosens it waits a day: unblocking an
  app, an earlier evening window, a longer window, a lower sit threshold, another meditation app,
  another allowed site, leaving the strict profile. Stricter changes apply at once. Waiting changes
  show with a countdown and can be cancelled (cancelling is instant).
- **Escape protection:** the accessibility service sends you home from Japan Quest's App info page,
  its Accessibility switch, its device-admin page and its uninstall dialog (matched on the page's
  texts plus the app's name; the rest of Settings is untouched). The device admin stops a plain
  uninstall. Settings → Escape protection → **Release the guard** starts 24 hours, cancellable;
  after that the bounce and the device admin let go and every change applies at once.
- **Strict device** (the Odin): chosen on first run (Guard setup) or under Guard rules. Every
  browser and every blocked app stays closed: no evening window, no emergency pass. Going back to
  the phone profile waits 24 hours.
- **Log tab** (now the **Album**, see part B): finished quests with their memory and photos, by day.
  **This week:** days with a sit, evening windows, emergency passes with their reasons, quests
  done, onsen and sento. No scores.
- **Omiyage tab:** person, idea, kind, city, cost in yen, bought or not, optionally where; the
  total spent and what's still to go.
- **Settings → Export and import:** everything as JSON (photos by name) or as a zip with the
  photos, through the share sheet; restore from either. Restoring replaces the trip data; guard
  settings go through the 24-hour rule like any other change, and the guard log is merged.

## Round 2, part A

- **Last chance to start the window** (Guard rules, default 22:30): after it the evening window
  can't be started until the next guard day. One started earlier runs to its end; emergency
  passes are unaffected. An earlier time applies at once, a later one waits 24 hours. The block
  screen and Today say "The window closes for starting at 22:30. Tomorrow evening it's back."
- **Evening reminder** (Settings, default 21:00, on): one notification listing what's still
  open, such as "1 journal page · pick tomorrow's one thing". What's done is left out; nothing is
  sent when everything is done or when notifications are off. Tapping it opens Today at the
  evening part. Changing it is instant (not a guard rule).
- **"Instead, maybe" items can open an app** (Guard rules → the app icon next to an item): on the
  block screen, tapping the item opens that app. Blocked apps can't be linked, and an app that
  gets blocked later just leads to the home screen.
- **Solo or with Risa:** quests can be *Just me*, *With Risa* or either (most). Give me a day asks
  *Who* as a fourth question; quick-add and the quest page can set it. A quiet tag shows on solo
  and Risa quests. Your own choice survives seed updates.
- **Seed v2:** 65 quests, a Photo category and four collections (used in part B). Merging keeps
  every status, note and photo.

## Round 2, part B: documenting the trip

- **Every camera photo is kept twice:** full size with its original EXIF (time, place) in the
  gallery album **Japan Quest** (Pictures/Japan Quest), and a smaller copy in the app for its
  screens. Photos picked from the gallery only get the app copy. If the gallery save ever fails,
  the app copy stays and a one-time note says so.
- **Up to six photos** per quest (when you mark it done, and later on the quest page) and per
  moment. The first is the cover; press and hold a photo to make another the cover or remove it.
  The gallery picker takes several at once.
- **Moments:** the round camera button on Today opens the camera straight away; after the shot
  there's an optional line, more photos, and Save. The gallery button next to it (also in the
  Album's header) adds photos you already took: up to six become one moment, filed under the day
  the first one was taken. A moment keeps its day, time and city, and can belong to a quest or a
  collection.
- **Photo of the day:** the star in the photo viewer. One per day; starring another moves it.
  The evening reminder mentions it when the day has photos but none is starred.
- **Album** (was Log): a chapter per stay (Tokyo twice) with a cover, its dates and a line like
  "6 days · 9 quests · 3 baths"; inside, each day with its photo of the day, then moments,
  finished quests and the journal page in time order. **Wall** is every photo, newest first, with
  a divider per city. **This week** is at the top right.
- **Viewer:** full screen from any photo; swipe through that day's photos (or a collection's),
  pinch or double-tap to zoom, star it, share it.
- **Collections** (Album → Collections, or the Collections row in Quests under Photo): manhole
  covers, station stamps, shopfronts, baths. Each grows as you add photos (camera or gallery);
  no counts, no empty slots.
- **Photo quests:** marking one done opens the camera first, then asks for the line.
- **Trip book** (Settings → Export and import): a quiet photo book with a cover, a chapter per
  stay and the collections at the end. **Save as PDF** (the print dialog) or **Share** it as a
  zip (the page plus its images).

## Round 2, part C: polish

- **Tabs:** Today · Quests · Album · Omiyage. **Settings** is the gear at the top right of Today
  (and still one tap from the block screen's "Edit this list"). Wherever this README says
  "Settings → …", start from that gear.
- **Back keeps your place:** returning from a quest, photo or collection to Quests, Album,
  Omiyage or Collections lands where you were scrolled to.
- **Give me a day remembers** today's answers (weather, energy, time, who) and shows the same
  suggestions until you change an answer. Tomorrow's pick starts with today's weather filled in.
- **Haptics:** one light tap when you tick a habit, save a moment or mark a quest done. Nowhere
  else.
- **Evening palette:** from 20:00 until the 04:00 reset, and whenever Android is in dark mode,
  the app and the block screen switch to a warm dark theme (sumi-ink background, washi text,
  muted indigo).
- **"Added to the Album"** shows for two seconds after saving a moment or finishing a quest.
- Friendlier empty screens, such as "Your first photo will start the Tokyo chapter."

## Round 3, part A: stability

- **No lost camera shots:** the camera writes into the app's own files and the app remembers
  the shot before the camera opens. If Android closes Japan Quest while the camera is open, the
  photo is saved anyway the next time the app starts (gallery copy and app copy) and becomes a
  moment on the day it was taken: "Recovered 1 photo from the camera. It's in the Album."
- **Thumbnails:** every photo also gets a 480 px copy. Cards, the Album and collections show the
  thumbnails (loaded lazily); the full-screen viewer and the trip book use the bigger copies.
  Photos from before this version get their thumbnails once, in the background. The Wall shows
  60 photos at a time and adds more as you scroll.
- **Calm error screens:** if a screen crashes it shows "This screen hit an error" with **Back to
  Today** and **Copy details** instead of a white page. Errors go to **Settings → Diagnostics →
  App errors**.
- **Daily backup:** once a day (when the app opens 20+ hours after the last one, and with the
  evening alarm) everything but the photos is written to **Documents/Japan Quest/Backups**,
  outside the app, so it survives an uninstall. The last 7 are kept. **Settings → Export and
  import** shows the last backup, has **Back up now**, and restores from the list. After a
  reinstall, pick an older one with **Choose a backup file**.
- **Guard rules** won't save a latest start that's before the evening start.
- **Work days:** on the itinerary's work days the evening reminder comes at **23:15** (after the
  16:00–23:00 shift) instead of 21:00.
- **Deleting** a quest or moment, or removing a photo, also deletes its app copy and thumbnail
  (a few seconds later). Gallery originals are never touched.
- **Trip book:** a day gets its big photo plus at most 8 small ones ("+3 more in the app"), at
  1200 px and thumbnail size. A progress line shows while the photos are prepared.

## Round 3, part B: photo quests that fit naturally

- **Give me a day** never spends one of its 2–3 suggestions on a photo quest. Under the
  suggestions: **"On the way: keep an eye out for…"** with one or two open photo quests for
  that place (they still follow weather, energy and who). Tap one to open it.
- **Today:** one quiet line under today's one thing, "Keep an eye out for: *The most elaborate
  onsen sign you see*". One open photo quest for where you are, the same all day, another one
  tomorrow. It disappears when the place has none left.
- **Quick done:** an open photo quest's card has a camera at its right edge. One tap takes the
  photo and marks the quest done. Add a line later from the Album ("Add a line").
- **Collections from anywhere:** the save sheet after a photo (a moment, or marking a quest done)
  offers the collections as small chips, for example "Where I sat" or "Start and end of every
  hike". One tap, optional.

## Round 3, part C: polish

- **Confirmations** are the app's own sheet now, not the browser's box. Cancel is the filled
  button; the action that deletes or ends something is the quiet one, in muted red.
- **Undo** for 5 seconds on the toast after marking a quest done, deleting a moment (edit it from
  the Album, then the bin) or removing a photo. Undo brings back its photos and star too.
- **Today follows the day.** Morning (04:00–11:00): the sit first, then today's one thing.
  Daytime: the one thing first. From 18:00: one **This evening** card at the top with the journal
  page, tomorrow's one thing and starring today's photo. The evening reminder lands there.
- **Album:** opens on the chapter you're in, and the chapter's name stays at the top once its card
  has scrolled away. Days with nothing saved fold into one line ("16–17 Dec · work days"), and a
  stay that passed with nothing saved is one line too.
- **Viewer:** double-tap zooms in where you tapped (again to zoom out), swipe down to close, and
  "3 / 7" sits in the corner.
- **Loading:** quiet paper-coloured blocks while the data loads, instead of a blank screen. They
  only appear if loading takes longer than a moment.
- **Big fonts:** quest titles and reasons wrap in full (no "…"), checked at about twice the normal
  text size. Every button is at least 44 px.

## Round 4, part A: your own to-dos

The habit strip is now yours: **Settings → To-dos**.

- **Add, rename, reorder (drag the handle) and delete.** Deleting asks first and has Undo; past
  days keep their ticks.
- **Rhythm, in plain words:** every day · every [2] days, starting [date] (a fixed rhythm: Dec 10,
  12, 14…) · [3] days after I last did it (floating) · on chosen weekdays. Under it, the next five
  due dates, so you can see it's right before saving.
- **Show on:** all days, work days only or days off only (from the itinerary's work days).
- **Keep it until done:** a missed one stays on the next days with a quiet "since yesterday" or
  "since Mon". No red, no warning.
- **Reminder:** a quiet notification at its time on due days, only while it isn't ticked. The
  text is just the title. Each to-do has its own, so they don't replace each other. The first
  time you set one, the app asks whether Android may use exact alarms (so a pill reminder
  doesn't drift); without that they can come a few minutes late.
- **Photo:** a camera next to the tick, like the journal page. Photos go to the Album.
- **Today** shows the sit (the guard's own, always first and not editable) and only the to-dos
  due today, in your order. "Not today: …" folds away the rest. Open it to tick one early: for
  "days after the last time" that starts the count again; a fixed rhythm stays where it is (the
  early tick counts for its next day).
- The **evening reminder** lists the open to-dos by name instead of "1 journal page".
- Your old habits became the first three to-dos ("Moved 15 min", "1 journal page" with its photo,
  "Laptop stayed packed" on days off), with every past tick kept. Older backups restore the same
  way.

## Round 4, part B: ending the trip

- **Trip end date:** the last itinerary day (Mon 11 Jan 2027), set once when this version first
  opens, and shown at the bottom of **Guard rules**. A later date applies at once; an earlier one
  waits 24 hours like any looser rule. (The first time it's set counts as earlier than "no end",
  so with the guard on it appears a day after updating, well before the trip ends.)
- **From 04:00 on that day** (the phone's time zone) a calm card on Today and on the block screen
  asks **"End the guard?"**. **End the guard now** works at once: blocking stops, the guard lets go
  of Settings and device admin, the daily guard logic stops, and every log stays. If you leave
  it, the guard keeps running. A small notification that morning says so: "Trip's over. You can
  end the guard whenever you're ready."
- **Back home:** once ended, Today becomes a quiet home screen: days, quests, photos, baths and
  days with a sit; a big **Trip book** button; the **Album**; and a checklist (tick or dismiss):
  ScreenZen back on, the trip book, the zip export, and what an uninstall takes with it (the app's
  own copies) and leaves (camera originals in Pictures/Japan Quest, backups in Documents/Japan
  Quest). Quests and to-dos stay as they are, the to-dos without the sit.
- Right after ending, the app asks once whether to keep the to-dos' own reminders.
- **Settings → Restart guard** clears the end and goes through the normal setup again.

## Round 4, part C: fewer, better choices

- **A shortlist per stay (at most 6).** On the first day of a stay, or from 18:00 the evening
  before, Today shows **"New stay: pick up to 6 for Kagoshima"**. Your own quests are always in;
  the rest starts as a proposal: up to 2 regional food, 1 nature or bath, 1 photo. **Browse all**
  has everything else for the city. **Use these** saves it; **Skip** is fine (the proposal
  applies). Each stay is its own: Tokyo at the start and Tokyo at the end get one each. More than
  six of your own: all of yours, no proposal.
- **Give me a day shows one idea**, big, with why it's worth it: **Do this** or **Something
  else**. Something else asks "Not today" or "Not for me", and works twice a day; the third
  time it's **Pick one of these three**, side by side, and that's it for the day. Ideas come
  from the shortlist first, then the rest of the city, filtered by your answers; never done,
  dismissed or out-of-date ones, and never the same category twice in a row (unless nothing
  else is left). One photo quest "on the way". Leaving and coming back keeps where you were.
- **Not for me** on every open quest card (the ×), on the quest page and in Give me a day. Undo
  for five seconds; afterwards it's under **Dismissed** at the bottom of the list, with **Back**.
- **The Quests tab** opens on where you are: **This stay** (the shortlist, with **Change**),
  **Mine**, then **More in [city]** and **Done** folded away. Other city chips show that city's
  next stay. **Search** looks in the city you're viewing; tick **Search all cities** for
  everywhere. Results keep the same sections.

## Round 4, part D: small fixes

- The app asks Android to keep its storage at every start (this was already in since round 3).
- Restore after a reinstall: when the app sees no backups it says so and offers **Find a backup
  file…** right away.
- Quests you add are marked **Mine** on their cards.
- Settings are grouped: Guard · To-dos · Reminders · Data · About (done in part A).

## Round 5, part A: lock the rules

- **Guard rules → Lock rules…**: 3 days, 7 days (the usual), 14 days, or until the trip ends. A
  lock ends at 04:00, and never after 04:00 on the trip end day, whichever you picked.
- **While locked, nothing can be loosened**, not even with the 24-hour wait: unblocking an app,
  a longer window, an earlier evening start, a later latest start, a lower sit threshold, adding
  a meditation app or an allowed site, back to the phone profile, an earlier trip end, and
  **Release the guard**. Those controls are greyed out and say *"Locked until Mon, Dec 21 ·
  04:00"*. Stricter changes still apply at once.
- **Extending** the lock works at once (**Extend the lock…**). Shortening or cancelling it is
  impossible.
- **Starting a lock cancels every change that's still waiting.** The confirmation lists them
  ("Unblock YouTube (due in 14 h)"), and **Cancel** is the main button.
- Not touched by the lock: the emergency pass, the evening window, and **End the guard now** on
  the last day.
- The guard itself keeps and enforces the lock (the screens only show it). It goes into the
  export, and comes back with an import (only if it's still running, and never past the
  trip end). Today's guard card shows a small *"Rules: locked until …"* line; the guard log
  records each lock.

## Round 5, part B: guard health

- **A small dot in Today's header**, next to the camera: faint when everything is fine, amber
  when something required is missing. Tap it for **Guard health**.
- **Guard health** lists, each with its status and a **Fix** button that opens the right page in
  Android settings:
  - Accessibility service running (required: it shows the block screen)
  - Usage access, Notification access (required for sit detection)
  - Device admin (required for escape protection)
  - Notifications allowed (needed for reminders)
  - Exact alarms (needed only while a to-do has a remind time; otherwise "Not needed")
  - Battery unrestricted (recommended, never amber). Fix asks Android directly, with its
    yes/no dialog.
- It's checked every time the app opens or comes back to the front.
- **If a required item has been missing for more than an hour**, Today's guard card shows one
  calm line about it ("Device admin is off, so the app can be uninstalled on a whim."), which
  opens Guard health.
- The big **Guard setup** card on Today now only shows while nothing is set up yet (a fresh
  install). Later gaps are Guard health's job, so a brief hiccup (say, after an update) doesn't
  turn Today into an alarm.

## Round 6, part A: one place for every photo

Until now a photo lived inside whatever it was taken with: a moment, a quest, the journal page,
a to-do. Now **every photo is one row in a `photos` table**, filed under the guard day of its
own time, and quests, to-dos and collections are tags on it. Every screen reads from there.

**The update, once, at the first start of 0.4.0:**

1. A full backup is written first, and waited for: `Documents/Japan Quest/Backups/pre-photos-<date>.json`.
   It's listed with the daily backups in Settings → Data, and the daily rotation never deletes it.
2. Then, in one transaction, every photo is copied into `photos`:
   - a moment's photos: its day, its time (one ms apart, in order), its city, its quest and
     collection; its line becomes the **first** photo's caption;
   - a quest's photos: tagged with the quest, filed on the day it was done (its note stays on the
     quest, not copied onto the photos); a quest reopened since keeps its photos, filed now;
   - the journal page and other to-do photos: tagged with the to-do, at their time;
   - a day's ★ becomes that day's **cover** and a highlight;
   - the same photo in two places stays one row with both tags.
3. Only then is it marked done. If anything fails, the transaction rolls back, nothing changes,
   **"Couldn't update the album. Nothing was lost."** shows, the error goes to diagnostics, and the
   next start tries again.

The old moments, quest photo lists and day fields are left exactly as they were (no longer read),
and the update deletes no file. Restoring an older backup goes through the same mapping;
a backup from 0.4.0 on carries the `photos` table itself.

**What looks different:**

- **A day in the Album**: its cover large, every other photo in a grid (the journal page with a
  small notebook badge), the captions in time order ("10:12 · Tsukiji in the rain"), then the
  quests done that day ("✓ Toriten: “crispy”").
- **The photo viewer** edits the caption in place ("Add a caption") and can delete a photo (with
  Undo). ★ now means "the day's cover".
- **Unlinking a photo from a quest** (in its Done sheet or on its page) keeps the photo in the
  Album; only the link goes. Deleting a quest keeps its photos too.
- A photo's file (app copy and thumbnail; never the gallery original) is deleted only after the
  undo window, once nothing has it.
- The to-do photo button no longer claims the photo is "kept in the app".

## Round 7: to-do rhythms and the day boundary (hotfix)

**One "every n days" rhythm.** "Every n days" (fixed calendar) and "n days after the last time"
(floating) are now one rhythm, the way a pill works:

- due on its **first day**, then **n days after the last tick**;
- **ticking early** starts the count again from that day (ticked on the 13th → next on the 15th);
- **missed**, it stays on Today ("since yesterday") until ticked, so it never quietly disappears;
- unticking puts everything back as it was.

**Every day** and **weekdays** stay, with "Keep it until done" as before, but an early tick now
counts for that day only: it never hides a later due day (that was the bug).

**The update, once, at the first start of 0.4.1:** a full backup first
(`Documents/Japan Quest/Backups/pre-rhythms-<date>.json`, listed in Settings → Data, never
rotated), then in one transaction: a fixed rhythm starts on its old anchor, a floating one on the
day it was made. Ticks aren't touched. If it fails, nothing changes and
"Couldn't update the to-dos. Nothing was lost." shows. Older backups go through the same mapping.

**The editor** says which day is which before you save:

- **Every [2] days · first time: [Today · Sun 13 Dec] [Tomorrow · Mon 14 Dec] [Pick a date]**.
  "Today" is the app's day: until 04:00 that's still yesterday, and one quiet line says so
  ("It's after midnight. Until 04:00 the app still counts this as Sat 12 Dec.").
- A prominent preview: **"Next: today · Tue 15 · Thu 17 · Sat 19 · Mon 21"**, or plainly
  **"First time: tomorrow, Mon 14"**.
- After saving: "Finasteride: due today" or "…: first time tomorrow".
- The list shows where each stands: "Every 2 days · due today", "· since yesterday", "· next Tue".

**One day boundary everywhere (04:00).** Today's header shows the app's day, with
"· after midnight" until 04:00 (it used to show the calendar date). The same for the end-of-trip
screen's subtitle and a quest's "Done" date. CI runs every web test twice, in Asia/Tokyo and in
Europe/Berlin, with checks at 00:30, 03:59, 04:00 and 23:59.

**Small things:**

- The sit's row is **"Sit"** (it read like "Saturday"): "Done · Audio Dharma, 22 min" when done.
- **"Not today: Finasteride (Tue)"**: each one's next day inline. After "Tick early":
  "Ticked. Next: Tue 15".
- A to-do with a remind time while Android's notifications for the app are off shows
  **"Reminder won't sound: notifications are off · Fix"** (in the list and the editor), and Guard
  health then counts Notifications as **required**. Without a remind time it's recommended.

## Hotfix 0.4.2: a blocked app stays blocked

The bug: Chrome → block screen → Home → Chrome again opened Chrome normally. Android doesn't always
report an app that is already running coming back to the front, and it may refuse to bring a
stopped block screen back. Both paths are fixed:

- **A watchdog.** While the screen is on, once a second, the accessibility service reads which app
  is in front from the windows on screen (usage events if the window list isn't available) and
  decides the same way as before. It also looks whenever the windows on screen change. It stops
  when the screen goes off, and while the block screen is up there's nothing to check.
- **A fresh block screen every time.** The block screen closes itself as soon as it leaves the
  screen, so every block is a new launch. Leaving still cancels a waiting pass; the next block
  screen says so.
- **A fallback that checks the screen.** 900 ms after a block, if the block screen isn't up and
  the app really is still on screen, the phone goes Home and the block screen is tried once more.
- **Split screen and picture-in-picture count.** A blocked app with any window on screen is
  blocked: split screen goes Home first so the block screen opens full screen; a
  picture-in-picture window is closed.
- **Diagnostics** (Settings → Diagnostics → Service lifecycle): every block with its trigger
  (`event`, `windows`, `watchdog`, `screen`, `recheck`), whether the block screen showed and how
  fast, and `watchdog_caught: <app>` whenever the watchdog found an app that no event reported.

The decision is a pure function with unit tests (`FrontRulesTest`). The checklist for the phone is
in [docs/guard-tests.md](docs/guard-tests.md).

**0.4.3: jpdb opens again.** jpdb is a Chrome Custom Tab, allowed while it shows jpdb. The guard
knew a Chrome window was that tab only from the window event of it opening, and the new checks in
0.4.2 also see the tab come back *without* one (its icon, Recents, "Open jpdb"), so they took it
for Chrome and blocked it. Now which Chrome screen is showing comes from the usage events, which
Android records either way, and the site is read from the tab's own window. A sign-in dialog from
another app over the tab (Google's account chooser) no longer blocks it either.

## Testing on the Pixel

1. Install, open **Japan Quest** → **Set up the guard** → turn on **Usage access**, **Notification
   access**, **Accessibility**, **Device admin**. If Android says **“Restricted setting”**: **App
   info** (bottom of the setup screen) → **⋮** → **Allow restricted settings**, then try again.
2. Open YouTube: the block screen appears. Try the emergency pass with the 60-second wait.
3. Do a sit (Insight Timer or the in-app timer). **Today** shows it as done.
4. After 18:00: **Start my 15 minutes**, and check the apps close again when it ends.
5. **Settings → Diagnostics** still has the raw signals; **Share report** pastes them into a chat.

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

- `GuardAccessibilityService`: watches the window in front and opens `BlockActivity` over a
  blocked app that isn't unlocked; goes home if the block screen can't be shown.
- `BlockActivity`: the block screen, built in code (works without the WebView), in its own task.
- `TimerService`: the in-app sit timer (foreground service, bell, wake lock).
- `GuardNotificationListener`: media sessions (`getActiveSessions`), meditation-app notifications
  and anonymous audio playback (for apps without a media session).
- `GuardAdminReceiver`: device admin with no policies, only to stop casual uninstalls.
- `GuardPrefs` (settings and unlock state), `GuardLog` (sits, windows, passes), `GuardState`
  (today's sit and window), `Signals` (reads usage events and the logs).
- Pure logic, unit-tested: `DayClock` (04:00 reset), `Intervals`, `SitDetector`, `GuardRules`
  (waits, window states, unlocks).
