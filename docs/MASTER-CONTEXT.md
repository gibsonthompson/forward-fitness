# Forward Fitness: Master Context

**Date:** December 24, 2026. **Checked against:** `origin/main` at commit `c511ccf`. **Audited the same day:** every item in section 5 was checked. Details, evidence and new findings are in `docs/AUDIT.md`.

This is the current source of truth for Forward Fitness. `CLAUDE.md` and `docs/HANDOFF.md` were brought in line with it on December 24. If they disagree with this file, this file wins. If this file disagrees with the code, the code wins, and this file should be fixed.

Detailed specs that are still valid: `docs/running-coach.md` (the science and rules) and `docs/run-tracking.md` (GPS, Apple Health, Apple Watch).

**Pricing, subscriptions and ads:** [docs/PRO-PLAN.md](PRO-PLAN.md) is the only source. It replaces everything written before it.

---

## 1. The Product

Forward Fitness is a training app built around progressive overload: you always know what to beat, and you can see that it's working.

It has two pillars:
1. **Lifting:** log sets fast, get a clear goal for each exercise, see progress.
2. **Running:** an AI coach that turns a goal ("20 minute 5K") into a plan and adjusts it after each run. GPS tracking and AI routes come next.

Sharing and friends support those two. The destination is a premium iPhone app with an Apple Watch app. The design bar is "it should feel like Apple made it."

**Owner:** Gibson Thompson, solo founder, Rocket Solutions LLC.

**Live URLs:**
- Marketing site: https://forwardfitness.app
- App: https://forwardfitness.app/train/
- Signup: https://forwardfitness.app/onboarding.html

---

## 2. What Changed Since The Old Docs

- **The Apple Developer Program is approved.** The native phase can start.
- **The lifting progression engine is built** (`src/lib/progression.js`, `src/lib/lifting.js`). The old docs say it isn't started.
- **New Timer tab** (`src/screens/StopwatchTab.jsx`, `src/services/stopwatch.js`, table `iron_stopwatch_sessions`).
- **Active workout rework:** quick weight buttons (-5, +5, +10), rep buttons (-1, +1), and a goal box that starts collapsed.
- **Per-exercise targets** (sets and rep range) in Edit Workout, plus starting weight estimates for new exercises.
- **A workout day can be saved with only a name.** Exercises can be created from the text already typed in the picker.
- **Coach knowledge** was updated with current hypertrophy research.
- **`iron_measurements` has row level security on.** The old `CLAUDE.md` says it's off.
- **Xcode 26 or newer is required for uploads.** The old checklist says Xcode 16.
- **New feature requests:** AI-created running routes, a photo share editor, and a much better friends feed.

---

## 3. Status At A Glance

| Area | Status |
|---|---|
| Lifting log, splits, schedule, plate calculator | Live. Only sets that were done are saved and counted |
| First-time setup, Home tab, Food tab | **Built December 25.** Photo estimates have never run against the real AI |
| Rest timer | Live. Runs from the clock, survives lock and reload. No alert on a locked iPhone until the native build |
| Progression engine (weight and rep goals) | Live, tested |
| Timer tab with laps and history | Live |
| Progress, records, streaks, achievements | Live, breaks past 200 workouts (section 5) |
| Running coach engine and plans | Live, tested |
| AI personalization of running plans | Built, **unproven in production** |
| AI coach chat | Live on the web. The API now allows the native app, untested on a device |
| Friends, feed, Props, comments, notifications | Built. Friend profiles, weekly leaderboards, report and block **built December 26** (build 9), never used by two real people. Nobody is alerted about a report yet |
| Share card, photo editor, photos on posts | Built December 25. Instagram and Facebook Story buttons go live in build 14 |
| Lock-screen alerts | Built, and the Apple push key is in Vercel (December 26). Never delivered to a real phone |
| iOS project (`ios/` folder) | **Build 1 uploaded to TestFlight** December 25. Not yet tried on a device |
| GPS run tracking | **Built, including with the phone locked** (build 3), with a street map, voice and elevation (build 6), and lined up with the exact street (build 16). Never tried on a real run |
| AI running routes | **Built December 26, hidden** until `GEOAPIFY_API_KEY` is in Vercel. Never run against the real service |
| Live Activity (lock screen cards) | **Built December 25** (build 7), seen on Gibson's iPhone. Build 10 is light and runs the whole workout from the lock screen |
| Apple Health | **Built December 26** (build 8). Never tried on a phone |
| Apple Watch | **Not built** |
| AI usage limits | **Built.** All limits are in `server/aiLimits.js` |
| Forward Fitness Pro | **Not built.** Plan in [docs/PRO-PLAN.md](PRO-PLAN.md), code changes in `docs/AUDIT.md` section 7 |

Runs can be recorded with GPS or logged by hand.

---

## 4. How It's Built

- **Frontend:** React 18 and Vite 5. Most of the app is `src/App.jsx` (about 3,430 lines).
- **Backend:** Supabase (Postgres, Auth, row level security) and Vercel functions in `api/`.
- **AI:** Anthropic API. `api/coach.js` (chat) and `api/run-plan.js` (plan personalization).
- **Native shell:** Capacitor 8.5. `capacitor.config.ts` has appId `app.forwardfitness` and webDir `mobile`.
- **Tests:** `npm test` runs Vitest.

| Path | What it is |
|---|---|
| `src/App.jsx` | Most screens and logic |
| `src/screens/RunTab.jsx`, `ProposalCard.jsx`, `StopwatchTab.jsx` | Screens already split out |
| `src/lib/progression.js`, `src/lib/lifting.js` | Lifting goals, targets, starting estimates |
| `src/lib/running/` | Running engine. Pure functions with tests |
| `src/services/` | Supabase calls for running, stopwatch, signup |
| `src/ui/` | Theme, shared components, confirm dialog |
| `src/apiBase.js` | Points `/api/*` calls at the live domain in the native app |
| `api/` | `coach.js`, `run-plan.js`, `config.js` |
| `server/` | Code shared by the API functions: AI limits, prices and usage records |
| `site/` | Marketing site and signup |
| `supabase/` | Migrations and the `ff-signup` edge function |

**Bottom tabs:** Home, Lift, Run, Food, Progress. Coach, notifications and Profile are in the header. Timer is inside Lift and Profile.

### Two builds, never mix them
- **Web:** `npm run build`. Base `/train/`, output `dist/train`.
- **Mobile:** `npm run build:mobile`. Base `/`, output `mobile/`.
- Any path hardcoded to `/train/...` breaks in the native app.

### Database
The Supabase project is **shared with other apps**. Only touch tables that start with `iron_`. `user_id` is **text**, compared as `auth.uid()::text`. Every `iron_` table has row level security on.

| Tables | Purpose |
|---|---|
| `iron_workouts` | `date`, `exercises` jsonb: `[{exerciseId, sets:[{weight, reps, done, warmup}]}]` |
| `iron_profiles` | Profile plus `settings` jsonb |
| `iron_public_profiles`, `iron_friendships`, `iron_posts`, `iron_post_likes` | Social |
| `iron_run_goals`, `iron_run_plans`, `iron_run_plan_sessions`, `iron_runs`, `iron_fitness_estimates`, `iron_plan_changes` | Running |
| `iron_stopwatch_sessions` | Timer history. `laps` jsonb is `{type:"laps", laps:[ms]}` |
| `iron_food_entries` | Food log. Photos are never stored |
| `iron_post_comments`, `iron_notifications`, `iron_notification_prefs` | Comments and in-app notifications |
| `iron_blocks`, `iron_reports` | Blocking and reports, through functions only |
| `iron_measurements`, `iron_meals` | Not used anywhere in the app code. Left over from removed features |
| `iron_signup_attempts` | Signup rate limiting. Server only |
| `iron_ai_usage` | One row per AI request: tokens and cost. Server only, through `iron_ai_begin` and `iron_ai_finish` |

**Inside `iron_profiles.settings`:**
- `activeSplits`: `[{id, name, exercises:[ids], targets:{exerciseId:{sets, repLow, repHigh}}}]`
- `weekSchedule`: seven split ids or `"rest"`, Monday first
- `customExercises`, `restSeconds`, `shareConfig`

The `iron_stopwatch_sessions` table was created directly in Supabase. Its migration file is **not in the repo**, so add one.

### How the lifting goals work
`recommend()` in `progression.js` uses double progression: add reps until every working set reaches the top of the range, then add weight. Results are `first`, `add-weight`, `add-reps`, `stalled` or `lighten`. Weight steps are 10 lb for lower body at 100 lb and up, 5 lb normally, and 2.5 lb under 25 lb.

### How the Timer works
Gibson was specific about this, so don't redesign it:
- The big clock shows the current lap. Tapping **Lap** saves it, and the clock restarts at zero and keeps counting.
- The session clock at the top never stops while running, and Last Lap sits beside it.
- He uses it for hangs: hang for a time, then rest the same time.
- Plain Start, Lap and Stop wording. No instructions, beeps, vibration, heats, or fastest and slowest labels.

---

## 5. Known Problems

All ten numbered items and all the smaller gaps were confirmed on December 24. `docs/AUDIT.md` ranks them with the new findings, and its order wins.

### Fix first
1. **Rest timer: fixed December 24.** It stores when rest ends (`src/lib/rest.js`). The alert on a locked phone comes with the native build.
2. **AI usage limits: built December 24.** 25 Coach messages and 5 personalized plans a day, and $2 of AI cost a month per person. Forward Fitness accounts only.
3. **No password recovery.** Usernames map to synthetic emails, so a forgotten password means a lost account. Add an optional real recovery email, without breaking existing logins.
4. **Only the last 200 workouts load.** After that, records, level, streaks and "last time" can be wrong. Load all history in pages, or calculate stats in the database.
5. **Lifting tests: added December 24.** Streaks, records and the share summary are still inside `App.jsx` with no tests.

### Blocks the native app
6. **AI calls from the native app: fixed December 24** (`server/cors.js`). Only the app's own origins are allowed.
7. **Hardcoded `/train/` paths: fixed December 24.** Use `import.meta.env.BASE_URL`.
8. **Permission messages: added December 24** for location, camera and saving photos.

### Unproven
9. **AI plan personalization has never been confirmed live.** The database has 4 running plans and none has `phases.source = "ai"`. All 4 were created before the feature was committed, so they prove nothing either way. Both this and the coach's "move a run" card have only been tested with a fake model.
10. **AI personalization is lost** when a plan is rebuilt after a missed week or a fitness change.

### Smaller gaps
- **Bodyweight lifts get no goal.** `progression.js` skips any set with a weight of 0, so pull-ups and dips done without added weight never get a rep target. Check the same thing in the stats and records.
- Lifting is pounds only. No kilograms.
- Workout length is worked out for the share card, but not saved with the workout.
- Past workouts don't show when the app opens offline.
- If a finished workout fails to save, the draft stays but there's no automatic retry.
- No way to log how hard a set felt. Reps in reserve would improve the goals.
- No exercise demos.
- No crash or error reporting.
- `App.jsx` still needs splitting into screens, services and lib.
- No ESLint.

---

## 6. Apple: What's Needed

### Setup rules
- **Uploads require Xcode 26 or newer.**
- **Use Xcode 27.3** (App Store, needs macOS 26.6 or newer). Xcode 26 isn't supported on macOS 27.
- **Gibson's Mac (checked December 25):** M1, macOS 27.3.1, Node 22.20, 54 GB free.
- Secondary sources say uploads will need the iOS 27 SDK from April 2027. That would force a macOS update by then.
- **Stay on Capacitor 8.5** for the first build. It includes the iOS change Xcode 27 needs. Capacitor 9 is out, but it requires Xcode 27, Node 24 and iOS 16. Don't upgrade in the middle of the first TestFlight push.

### First TestFlight build
1. `npm install`, then `npm run build:mobile`.
2. Done: the `ios/` folder is committed. After any app change run `npm run cap:sync`, then `npx cap open ios`.
3. Signing: Gibson's team, automatic signing, bundle ID `app.forwardfitness`. If Apple says the ID is taken, stop and ask him.
4. Done: the 1024 px icon is drawn from `assets/icon.svg`.
5. `Info.plist`: display name, `ITSAppUsesNonExemptEncryption` set to NO, and messages only for permissions the app uses.
6. App Store Connect: accept any agreements, then create the app record.
7. Version 1.0.0, build 1. Raise the build number on every upload.
8. Archive, upload, and add Gibson as an internal tester. Internal testers don't wait for review.
9. Test on his phone: sign in, log a full workout, rest timer with the phone locked, Coach, friends, sharing, keyboard, notch and home bar.

TestFlight builds expire after 90 days. The first build for outside testers may need Apple's review.

### Before the public App Store release
- **Delete Account** inside the app. It must remove all `iron_` data, photos and the login. **Careful:** the login system is shared with other apps, so confirm the account belongs only to Forward Fitness before deleting the auth user.
- **Privacy policy** at https://forwardfitness.app/privacy, linked in the app.
- **AI permission screen:** say what data goes to the coach, name Anthropic as the provider, and ask before the first use.
- **Safety for the friends feed:** report, block, content filtering, and contact information.
- **Privacy answers, screenshots, description, support URL,** and a demo account for the reviewer.
- **Pro subscriptions and the website wording** that goes with them: see [docs/PRO-PLAN.md](PRO-PLAN.md).

---

## 7. Build Order

One native feature per TestFlight round.

### Phase 1: Audit and clean up
Audit the whole app, then fix section 5 items 1 to 8.

### Phase 2: First TestFlight build
A plain build of the current app on Gibson's iPhone.

### Phase 3: Photo sharing and friends feed
The web parts can be built while TestFlight gets set up. Full spec in section 8.

### Phase 4: GPS run tracking, and alerts on the lock screen
**Recording is built,** including with the phone locked. It needs a real run to prove it. **Next native round:** push alerts for friends' workouts (an Apple push key, the push entitlement and a sender on the server).

Follow `docs/run-tracking.md`. Key points:
- Records with the screen off. Live map, distance, time, pace, mile splits, auto-pause.
- Saves points as they arrive so a crash doesn't lose the run.
- Finished runs feed the running coach automatically.
- **Location recorder: decided.** We use our own, because the plugin packages need Capacitor 9 and depend on the web page staying awake. See the top of `docs/run-tracking.md`.

### Phase 5: AI running routes
Full spec in section 9.

### Phase 6: Live Activity
Lock screen card with the current exercise, set and rest timer, or the current run. Buttons on the lock screen need native code and can come second.

### Phase 7: Apple Health, then Apple Watch
- Health first: save workouts and runs, and import runs recorded on the watch.
- Watch companion next: log sets and see run stats from the wrist.
- Standalone watch app last: records runs with the phone at home.
- The watch app is separate native SwiftUI code. The web app can't run on it.

**Native rule:** the phone holds the one true copy of the workout in progress. The watch and Live Activity show it and send quick inputs. Before Phase 6, turn the in-progress workout into a clean object with the current exercise, current set and rest end time.

### Phase 8: Public launch
Everything under "Before the public App Store release".

### Phase 9: Forward Fitness Pro
Follow [docs/PRO-PLAN.md](PRO-PLAN.md). It waits until the AI coach is confirmed live and GPS, AI routes and the weekly coach report work. The AI usage limits were built early, in Phase 1.

### Alongside
- Premium redesign of the app.
- New marketing site. **Paused:** waiting on Gibson's photo picks and copy direction.

---

## 8. Spec: Photo Sharing And Friends

### Today
- The share card is a blue gradient image, 1080 by 1350, with no photo and no Story size.
- It appears only once, right after finishing a workout.
- The feed has text and stats, captions and Props. No photos, comments, friend profiles or notifications.
- Runs can't be shared.

### Photo share editor
- After finishing: take a photo, pick one, or use a branded background.
- The workout summary is a **widget on top of the photo**. Drag to move, pinch to resize, swipe between 4 to 6 styles: minimal, bold number, full stats, record highlight, transparent sticker.
- It must stay readable on any photo.
- Export 9:16 for Stories, 4:5 for posts, and the widget alone as a transparent PNG.
- Keep the show and hide toggles. Remember the last style.
- Share any past workout from history.
- Runs use the same editor later, with a route map widget. Hide the start and end of the route by default.

### Friends feed
- Large photo posts, with the stats layout when there's no photo.
- Comments, Props, edit caption, delete, pull to refresh, and loading past 50 posts.
- Friend profiles: photo, streak, recent workouts, records, shared lifts.
- Save a friend's workout as your own.
- Weekly leaderboard by workouts completed, not weight lifted.
- Invite link, so nobody has to know a username.
- In-app notifications for requests, Props and comments, ready for push later.
- Report, block and content filtering. Blocking must be enforced by database rules, not only hidden on screen.

### Photos and privacy
- Private storage. Only the owner and accepted friends can see a photo.
- Compress before upload and strip location data.
- Deleting a post or account deletes its photos.
- Test the rules with two accounts that aren't friends.

### Native part
- Save to Photos and the iOS share sheet.
- **Share to Instagram Story:** the photo is the background and the widget is a movable sticker. This needs a free Meta app ID from Gibson.
- Snapchat after that.

---

## 9. Spec: AI Running Routes

**What the user does:** asks for something like "a flat 4 mile loop from here", or taps "Make Me A Route" on today's planned run. They get up to 3 options on a map, with distance and climb, and pick one.

**The rule:** the AI understands the request and describes the options. **A real routing service draws the roads.** The AI never invents streets or coordinates.

1. The AI turns the request into settings: distance, loop or out and back, flat or hilly, things to avoid.
2. The server asks the routing service for several loops.
3. Code checks each one: distance within about 10% of the request, not mostly backtracking, no unsafe roads where the data shows it. Failed routes are thrown out and retried a limited number of times.
4. The AI writes one short line about each option.
5. During the run, the route shows on the live map with an off-route warning.

**Service: Geoapify (decided December 26),** because OpenRouteService's free plan appears to exclude commercial apps. The original idea was OpenRouteService. Its `round_trip` option takes a start point and a distance. The free plan lists 2,000 route requests a day, so confirm the current limit and commercial terms. Users have reported loops far longer than requested at longer distances, which is why step 3 matters. GraphHopper is the backup. **Don't use Google Maps**, because a past code issue caused a large Google bill.

**Also needed:** a daily limit per user, saved routes, a clear message when no good route exists, and a reminder that the app can't confirm sidewalks, lighting or safety. The API key stays on the server.

Route suggestions can be tested on the web before GPS recording is finished.

---

## 10. Rules That Must Not Break

- **Never turn off "Confirm email"** in Supabase. Another app depends on it. Signup goes through `ff-signup`.
- **Never touch another app's tables** or the shared signup trigger.
- **Keep the synthetic email domain** the same in `App.jsx`, `site/onboarding.js` and `ff-signup`, or people get locked out.
- **Never change the shape of `iron_workouts.exercises`** without a migration path. Never lose workout data.
- **The AI never writes running paces.** The engine does the math and checks every plan.
- Keep the build ID in `vite.config.js` and the cache headers in `vercel.json`. Installed web apps need them to update.
- Tests go in `tests/` or `__tests__`, never in `api/`.
- Never print, commit or log secrets.
- Gibson's Mac uses port 3000 for another app. Run this one on **3107**.

---

## 11. Working With Gibson

- **Pull `origin/main` before starting.** GitHub is the source of truth.
- **You push, not him.** Claude commits and pushes to `main` once the work is tested. Gibson asked for this on December 24, 2026. Don't hand him git commands. A push deploys to the live site, so run the tests and a build first, then check the live site after. One concern per commit.
- **Run database changes yourself** through Supabase. Check what exists first, save the migration in the repo, and report what ran.
- **He tests on his phone himself.** Build everything that can be built first, so he tests in one pass. Don't change his account or data.
- **Be blunt about status.** Say what's untested or half built.
- **Only ask questions that change the build.** Decide the obvious things yourself.
- **Keep explanations short and plain.** Describe the result, not the internals.
- **For anything he has to click,** give numbered steps from the screen he's on.
- **Finish features completely:** saving, display, edge cases, and loading, empty, error and offline states.

### Design rules
- **Title Case** for headlines, no all caps. One exception he asked for: the "ACTIVE WORKOUT" heading stays all caps.
- **No em-dashes** anywhere.
- **Fewest taps possible.** A button goes straight to the thing it names.
- **No single word alone** on the last line of a heading.
- **No single item alone** on a row of a grid.
- **Custom dropdowns only,** never the browser's own.
- **Number settings are typed,** not picked from a long list.
- **Side by side** instead of long stacks when it fits.
- **Use color and small pills,** not walls of gray text.
- **Show message text in full.**
- **Never use the words "tackle" or "guru".**
- **Never invent reviews, ratings or user counts.**

---

## 12. Waiting On Gibson

1. Test the first TestFlight build on his iPhone.
2. App Store Connect opened and agreements accepted.
3. A live test of the AI coach: create a running goal, look for "personalized" under Why Your Plan Changed, then ask the coach to move a run.
4. A free Meta app ID, when the Instagram Story button is built.
5. Website photos and copy direction.
6. A monthly spend limit set in the Anthropic Console.
7. From the November notes: whether to confirm one stuck June account, and whether to delete the `fftestrun710176` test account.

---

## 13. Start Here

**Done December 24, 2026.** The result is `docs/AUDIT.md`. Round 1 of its fix order is done. Next is round 2. The original steps are kept below for reference.

1. Pull `origin/main` and read this file, the specs in `docs/`, and the code.
2. Confirm or disprove every item in section 5 against the code.
3. Audit code quality, bugs, data loss, security, AI cost, speed, user experience and App Store readiness. Compare the features with Strava, Hevy, Strong and Runna.
4. Write `docs/AUDIT.md`, ranked by impact, with file and line, why it matters, the fix, and the size of the job.
5. Update `CLAUDE.md` and `docs/HANDOFF.md` to match reality, and have `CLAUDE.md` load this file.
6. Give Gibson the top 10 in plain English and what to fix first. **Don't change app code until he has seen it.**
