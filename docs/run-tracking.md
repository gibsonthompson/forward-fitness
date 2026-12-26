# GPS Run Tracking and Apple Watch Plan

**Status:** recording with the phone locked is built (December 25, 2026) and goes out in build 3. **It has never been tried on a real phone.** Locked runs have only been simulated in a browser.

**How it works:** our own small recorder, not a plugin package. The current versions of both packages named in section 3.1 need Capacitor 9, and they send points to the web page, which iOS can freeze while the phone is locked.
- `ios/App/App/RunLocationPlugin.swift` records in the background and keeps every point on the phone, in `PointLog.swift`. `AppViewController` registers it.
- The page asks for everything newer than its last point when it wakes up (`src/services/location.js`). Nothing is lost if the page was frozen or reloaded.
- It only needs **While Using** permission. iOS shows a blue location indicator during a run. Paused runs let the phone sleep.
- If the app itself is closed mid-run, the run is paused at its last moment and offered again on reopening. Swiping the app closed stops recording, and iOS gives no way around that with this permission.
- In a browser it still records only with the screen on.

**What's next:** a real run with the checklist in section 6, then tune the accuracy limits in `runTracker.js` from what it shows.

**Built so far:** `src/screens/LiveRun.jsx` (screen), `src/lib/runTracker.js` (distance, pace, splits, standing still, bad points), `src/services/location.js` (location source). Runs save with `source = 'gps'`, the route, splits and moving time. The run is kept on the phone every 5 seconds, so a crash doesn't lose it. Routes are never put in posts.

**Added in build 6 (December 25), not yet tried on a phone:**
- **Street map** (`src/ui/RouteMap.jsx`): MapLibre with free OpenFreeMap streets, no key and no account. The plain line stays underneath, so runs with no signal still show a route. The service has no uptime promise and can see which map area a phone asks for, so name it in the privacy policy.
- **Voice:** each mile or km is read out, over music and with the phone locked. `RunTally.swift` counts natively with the same rules as `addPoint()` in `runTracker.js`, because iOS can freeze the page. Change both together. `RunVoice.swift` speaks. This is why Info.plist has the `audio` background mode.
- **Elevation, pace chart and splits** (`src/screens/RunDetail.jsx`): tap any run in Recent Runs. Climb is in `iron_runs.elevation_gain_m`, chart samples in `splits.profile`. Runs from before build 6 have no charts.

**Added in build 16 (December 26), not yet tried on a phone:** steadier GPS (`PointSmoother.swift`) and drawing the run along the exact street, with its name (`src/lib/roads.js`). Details in `docs/HANDOFF.md`.

**Not built:** spoken workout steps ("Interval 3 of 5"), streets behind the route on the share card.

**Goal:** Strava-quality run recording inside Forward Fitness. That means a live GPS route on a map, distance, time, pace, splits and a clean saved run. After that comes an Apple Watch app. Recorded runs feed the running coach (see `docs/running-coach.md`).

---

## 1. Why This Has to Be Native

- **The browser version doesn't work for real runs.**
  - The browser's geolocation (`navigator.geolocation.watchPosition`) does work in Safari and the installed web app.
  - But iOS suspends web pages when the screen locks or the user switches apps.
  - Runners lock their phone and put it in a pocket, so the route gets gaps and the distance comes out wrong.
- **The answer is the native iOS app.** It gets background location permission and keeps recording with the screen off.
- **Membership:** this needs the Apple Developer Program. One membership covers every app Gibson publishes (Forward Fitness, Screena, and others).

The browser version can still exist as a fallback for testing ("keep the screen on") but is never the main experience.

---

## 2. Phase Order

1. **Capacitor iOS shell on TestFlight.** A plain build of the current app running on a real iPhone.
2. **Phone GPS run tracker (v1).** The core of this doc.
3. **Apple Health connection:**
   - Save runs to Health.
   - Import runs recorded by Apple's own Workout app on the watch. This gives Watch users their runs in Forward Fitness before our own watch app exists.
4. **Watch companion (mirror).** Live run and lifting stats on the wrist while the phone records.
5. **Standalone Watch app.** The watch records runs on its own (GPS and heart rate, phone optional) and logs lifting sets from the wrist.

Ship and test each phase on TestFlight before starting the next.

---

## 3. Phone Run Tracker (v1)

### 3.1 Recording

- **Location source:**
  - A location-provider interface (`start()`, `stop()`, `pause()`, `resume()`, `onPoint(cb)`) so the implementation can be swapped.
  - Native: our own recorder (see the top of this file). The original idea was `@capacitor-community/background-geolocation` or `@capgo/background-geolocation`.
  - Web fallback: `watchPosition`.
- **iOS setup:**
  - Location usage descriptions in `Info.plist` (when-in-use, and always-and-when-in-use).
  - The `location` background mode enabled.
  - Clear, honest permission copy explaining why location is needed during a run.
- **Each point stores:** latitude, longitude, timestamp, horizontal accuracy, altitude, and speed if available.
- **Crash safety:** write points to local storage as they arrive, so if the app is killed mid-run the run can be recovered and resumed or saved.

### 3.2 Cleaning the data (this is what makes it accurate)

- Drop points with poor accuracy (for example horizontal accuracy worse than about 20 to 30 m), especially at the start while GPS settles.
- Reject impossible jumps (implied speed far beyond running speed).
- Light smoothing of the track before measuring distance.
- **Distance:** use the haversine formula between consecutive good points.
- **Auto-pause:** when speed drops below a walking threshold for several seconds, pause the timer, and resume automatically when moving again. Make it a setting (on or off).
- **Time:** keep **elapsed time** and **moving time** separately. Pace uses moving time.
- **Splits:** per mile or km based on the user's unit setting, with time and pace per split.
- **Elevation:** elevation gain from altitude, smoothed, since GPS altitude is noisy.
- Test against known routes (a track lap is 400 m) and compare with Strava or Apple Workout on the same run.

### 3.3 Live run screen

- **Big numbers:** time, distance, current pace and average pace. Glanceable mid-stride.
- **Live map** showing the route so far and the current position.
- **Controls:**
  - Large Start, Pause and Resume buttons.
  - A Finish button that needs a hold or confirmation so it can't be hit by accident.
  - A screen lock toggle to stop pocket taps.
- **Audio cues** each mile or km (split time and pace) via native text to speech, with an on or off setting.
- **Coach workouts:** if the run is a running-coach session, show the current step ("Interval 3 of 5, target 6:20 to 6:35/mi") and cue step changes.

### 3.4 Saved run

- A summary card with the route map, distance, time, average pace, elevation, splits table and a pace chart.
- Edit the title and notes, add effort (0 to 10) and the pain check (feeds the running coach), or delete.
- **Share card** with the route drawn on the map, matching the existing workout share system (toggles for what's shown).
- Post to the friends feed, same as lifting posts.
- Runs show in Progress: weekly distance, pace trends and personal bests (fastest mile, 5K, 10K and so on, detected from the run's best segments).

### 3.5 Maps

- **v1 rendering:** Leaflet for drawing the route.
- **Production tiles:**
  - The public OpenStreetMap tile servers are not meant for production app traffic.
  - Use a proper tile provider (for example MapTiler or Stadia Maps), or switch to Apple MapKit once fully native.
- **Saved runs:** render a static map image for the share card and the feed so the feed doesn't load interactive maps.

### 3.6 Data

Use the `iron_runs` table from `docs/running-coach.md`, plus:

- `route`: an encoded polyline of the cleaned track.
- `raw_points`: optional, compressed, for reprocessing later.
- `splits`, `elevation_gain_m`, `moving_s`, `elapsed_s`.
- `source`: `phone_gps`, `watch`, `healthkit_import` or `manual`.
- `device`.

Turn RLS on. Location history is sensitive.

**What already exists in the live table** (migration `20261128_iron_running_coach_tables.sql`): `route`, `splits`, `moving_s` and `duration_s` (use as elapsed time) are there, and RLS is on. Still needed: `raw_points`, `elevation_gain_m`, `device`, and a widened `source` check. The current check allows only `manual`, `gps` and `healthkit`; migrate existing values (`gps` to `phone_gps`, `healthkit` to `healthkit_import`) in the same migration.

### 3.7 Privacy (important for route sharing)

- **Privacy zones:** users can hide the start and end of routes near home (for example trim the first and last 200 to 400 m from anything shared).
- **Sharing defaults:** posts show the route only if the user turns it on for that post. Default to off, or to privacy-zone trimming on.
- **Access:** the raw route is never readable by other users, only the trimmed version on a post.

---

## 4. Apple Health

**Built December 26, 2026 (build 8), never tried on a phone.** How it works is in `docs/HANDOFF.md`.

- **Write:** save each Forward Fitness run (and lifting session) to Health as a workout, with the route attached.
- **Read:**
  - Import running workouts and their routes from Health, including runs recorded by Apple's built-in Workout app on Apple Watch.
  - Deduplicate against runs recorded in Forward Fitness.
- **Heart rate:** read heart rate during the run when available, as a second effort signal for the coach.
- **How:** a HealthKit Capacitor plugin, or a small custom native plugin if the available ones can't handle routes.

---

## 5. Apple Watch

A watch app must be native SwiftUI (a watchOS target in the Xcode project). Capacitor web code can't run on the watch.

### Phase A: Companion (mirror)

- The phone stays the single source of truth for the in-progress run or lifting workout.
- **Running:** the watch shows live time, distance, pace and heart rate, plus Pause and Resume.
- **Lifting:**
  - The watch shows the current exercise, set, target and rest timer.
  - Tapping "Set Done" or adjusting reps or weight logs it on the phone.
- **Sync:** WatchConnectivity, through a Capacitor bridge plugin or a small custom one.

### Phase B: Standalone

- **Recording:** the watch records runs with its own GPS, using `HKWorkoutSession` and `HKLiveWorkoutBuilder` for time, distance and heart rate, and `HKWorkoutRouteBuilder` for the route. It saves to Apple Health.
- **No phone needed:** runs work with the phone left at home, then sync to Forward Fitness (via Health import or WatchConnectivity) when back in range.
- **Lifting:** a full workout logger on the wrist, with today's plan pushed from the phone.
- **Complications** for quick start.

### Design rules for the watch

- One glance and one tap per action.
- Big type, high contrast.
- Haptics for split alerts and rest timer end.

---

## 6. Testing Checklist (every TestFlight round)

- A real run with the screen locked and the phone in a pocket for 30+ minutes. The route has no gaps.
- Distance within about 1 to 2% of a known course, or of Strava or Apple Workout on the same run.
- Auto-pause at a stoplight works and moving time is correct.
- Kill the app mid-run, reopen, and the run can be recovered.
- Battery drain over a 1-hour run is reasonable.
- Permission denied or set to "While Using": the app explains clearly how to fix it and still works with the screen on.
- No signal or airplane mode: the run records and syncs later.
- Share card privacy zone trims correctly.
