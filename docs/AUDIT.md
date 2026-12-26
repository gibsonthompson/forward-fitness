# Forward Fitness Audit

**Date:** December 24, 2026. **Code:** `origin/main` at `c511ccf`. **Updated the same day:** finding 4 (AI limits) is built, and section 7 covers what Pro needs. Line numbers are from `c511ccf`, so they can be off by a few lines in files changed since.

## How To Read This

Findings are ranked by impact on users, data and money. Each one says how sure we are:

- **Reproduced:** seen happening, either in the built app running locally against a fake database, or on the live site.
- **Confirmed in code:** the code or database rule can only behave this way, but it was not run.
- **Needs a device:** likely, but only a real iPhone can prove it.

**Job size:** Small is one focused change in one or two files. Medium touches several files or needs a database change. Large is a feature or a restructure.

**What was checked:** all app, API, service and running-engine code, both signup paths, live database structure and access rules (read only, counts only), live API responses, the production and mobile builds, 161 passing tests, package security, Apple's published rules, and competitor App Store listings.

**What was not checked:** a real iPhone, a live AI call, real two-account testing of friends, and load testing.

---

## 1. Summary

The foundation is good. The running engine is careful and well tested, every `iron_` table has row level security on, and the active workout screen is fast. The problems are at the edges: what happens when a number is edited, a set is skipped, the phone goes offline, or someone acts in bad faith.

| # | Finding | Status | Size |
|---|---|---|---|
| 1 | Rest timer stopped starting once you edited any weight or rep | **Fixed** | Small |
| 2 | Sets you never did were saved and counted | **Fixed** | Medium |
| 3 | Any user can force a friendship and read someone's posts | Confirmed in code | Small |
| 4 | AI endpoints had no limits and could be run up on purpose | **Built** | Medium |
| 5 | People can be locked out of their account for good | Confirmed in code | Medium |
| 6 | Opening the app offline shows an empty app and never recovers | **Fixed** (build 17) | Medium |
| 7 | One person's data stays on the phone for the next person | Reproduced | Small |
| 8 | Only the last 200 workouts load | **Fixed** (build 17) | Medium |
| 9 | The iPhone build will ship with broken pieces | Partly reproduced | Medium |
| 10 | App Store requirements are missing | Confirmed in code | Large |
| 11 | A dropped connection can wipe or duplicate running data | **Fixed** (build 17) | Medium |
| 12 | Coach replies can be cut off or blank, and Stop doesn't stop the bill | Confirmed in code | Medium |
| 13 | The progression engine had no tests | **Mostly fixed** | Medium |
| 14 | No crash or error reporting | Confirmed | Small |
| 15 | Settings from two devices overwrite each other | **Fixed** (build 17) | Medium |
| 16 | Streaks and perfect weeks are judged unfairly | Confirmed in code | Medium |
| 17 | The website promises things the app doesn't do | Confirmed | Small |
| 18 | Bodyweight lifts get no goal, record or history | Confirmed in code | Medium |
| 19 | Speed | Confirmed in code | Medium |
| 20 | Accessibility | Confirmed in code | Medium |
| 21 | Smaller bugs and cleanup | Mixed | Small each |

---

## 2. Findings

### 1. The rest timer breaks, five different ways (fixed December 24)

**Fixed:** it starts after every edit, runs from the clock, survives a reload, and Off stays off. It also shows "Rest is over" when it ends. **Left for the native build:** an alert while the phone is locked. The original finding is below.

**Where:** `src/App.jsx:1190-1206` (`toggleDone`), `630-655` (countdown), `683` and `2514` (setting).

1. **It stops starting after an edit. Reproduced.** Change any weight or rep, then check off a set, and the set is marked done but no timer appears. It failed 24 out of 24 times after an edit and worked 6 out of 6 with no edits. After one edit it also failed on the next, untouched set. The cause: `toggleDone` sets `becameDone` inside a React state updater and reads it on the next line, but React only runs the updater right away when nothing else has changed.
2. **It stalls when the phone locks. Confirmed in code.** It subtracts one per tick, and iPhones pause ticks in the background.
3. **It disappears on reload. Reproduced.** The end time isn't stored.
4. **There's no alert at the end on iPhone. Confirmed in code.** It relies on `navigator.vibrate`, which iPhones don't support.
5. **"Off" doesn't stick. Reproduced.** The setting loads as `Number(s.restSeconds) || 120`, so a saved 0 turns back into 2:00.

**Why it matters:** this is used on every set of every workout.

**Fix:** work out whether the set is being completed from the current state before updating it. Store `restEndsAt` as a clock time in the draft and calculate what's left, the way the Timer tab already does. Treat 0 as a real value. Use a local notification for the end alert in the iPhone build. Add a test for "edit, then check".

**Size:** Small. The lock screen alert is part of the native phase.

### 2. Sets you never did are saved and counted (fixed December 24)

**Fixed:**
- Only sets with reps, a tick or a note are saved, and the app says how many it left out. Skipping an exercise doesn't remove it from your plan.
- Every stat, record and goal ignores sets with 0 reps, so old workouts count correctly without being edited.
- Ticking a blank set still logs the goal in one tap, then shows "Logged 9 reps. Not right?" with -1 and +1 beside it.
- Two related bugs: "+ Add Set" copied the last reps as if they were done, and unticking a set kept the filled-in reps.

The original finding is below.

**Where:** `src/App.jsx:1236-1249` (`cleanExercises`), `479` (`workSets`), `484` (`getLast`), `212-217` (`buildShareSummary`), `1198-1201` (`toggleDone`).

**Reproduced:** load three planned sets, check off one, tap Save Workout. All three are saved, two of them with 0 reps. The result says **3 sets**, and the share card reads **"Incline Bench 135 × 0"**.

- **It's in real data already:** 25 of 1,356 working sets in the database have 0 reps, across 12 of 70 workouts.
- **It inflates** set totals, weekly sets, muscle balance, achievements, and the 30-day set counts the Coach uses for volume advice.
- **"Last time" can come from a skipped exercise,** because `getLast` accepts a session where nothing was done.
- **Checking a blank set fills in the goal,** not what you did. With 8 reps last time and a goal of 9, tapping the check records 9. That feeds the next goal, so a missed rep can turn into a false step up. **Reproduced.**
- **The share card picks the last set at the top weight,** not the best one (`>=` at line 215).

**Why it matters:** the whole promise is that the numbers can be trusted.

**Fix:**
- On save, leave out sets with no reps that weren't checked off, and drop exercises with none left. The data shape stays the same.
- Make one shared "real working set" helper (reps above 0, not a warmup) and use it for every stat, so old rows are ignored without editing anyone's history.
- When a blank set is checked, show the goal as an obvious filled-in value that's easy to correct. **Gibson should decide** if one tap should mean "I hit the goal". It's fast, but it's a guess.
- Pick the best set by weight, then reps.

**Size:** Medium, because the helper touches many stats. Write the tests in finding 13 first.

### 3. Any user can force a friendship and read someone's posts

**Fixed December 25.** `20261224_iron_friends_rules.sql` is live. All 23 checks in `supabase/tests/friends-rules.sql` passed first.

**Where:** the live database rule `fr_accept` on `iron_friendships`. It allows an update when `auth.uid() = addressee`, and afterwards checks only that the addressee is still you and the status is `accepted`. The migration is not in the repo.

**The problem:** nothing stops the person accepting a request from also changing **who sent it**. With two accounts, someone can send themselves a request, change the sender to any other user, and accept. They are now that person's "friend" and can read all their posts, including the gym name and street address if shared. User ids are readable by every signed-in user through `iron_public_profiles`.

This was proven by reading the rule and checking that no trigger blocks it. It was not tried on the live database.

**Exposure today:** none. There are 0 friendships and 0 posts in the database. Fix it before the friends feed gets used.

**Fix:** remove direct update access and accept through a small database function, or allow updates only to the `status` and `accepted_at` columns. Then test with accounts that aren't friends.

**Related, lower risk:**
- `iron_public_profiles` can be read by every signed-in account in the shared Supabase project, including users of the other apps.
- `iron_is_friend(a, b)` can be called directly, so anyone signed in can check if two people are friends.
- Captions are limited to 500 characters by the database, but the `summary` data and photos have no size limit.

**Size:** Small.

### 4. AI endpoints had no limits (built December 24)

**What was wrong:** any signed-in user could call the AI without limit, logins from the other apps on the shared Supabase project worked too, and a running goal dated 2060 built an 825,000 character request.

**What's in place now:**

| Part | Where |
|---|---|
| Every limit and price, in one file | `server/aiLimits.js` |
| The check before spending, and the record after | `server/aiUsage.js` |
| Table and rules: `iron_ai_usage`, `iron_ai_begin`, `iron_ai_finish` | `supabase/migrations/20261224_iron_ai_usage.sql` (applied to the live database) |
| Limits enforced on the server | `api/coach.js`, `api/run-plan.js` |
| Message with the reset time | Coach tab, and a card on the Run tab |

**Limits today, for everyone:** 25 Coach messages a day, 5 personalized plans a day, and **$2 of AI cost per person per month** across both.

- Only Forward Fitness logins are accepted.
- Users can't read or change the usage table. Each request gets a one-time key that only the server holds, so nobody can lower their own usage. No new secret is needed in Vercel.
- A request that gets no answer doesn't use up a message.
- If the limit check itself is down, the AI is refused. Logging keeps working.
- Oversized plan requests are rejected, and one plan can make at most 6 model calls.
- Follow-up Coach messages reuse the cached playbook and training data, which makes them cheaper.
- Failed calls are retried only when a retry can help.

**Tested:** 16 new tests with a fake AI, the database rules run as real roles and rolled back, and both limit messages in the built app. **Not tested:** a real AI call, so real cost per message is still unknown.

**Still to do:**
1. Set a monthly spend limit in the Anthropic Console. It's the last line of defense, and only Gibson can do it.
2. After a week of real use, read the true cost per message from `iron_ai_usage` and adjust the limits.
3. Send simple questions to Haiku 5.5, and search the web less. Compare answer quality first.

### 5. People can be locked out for good

**Partly fixed December 24.** Profile shows the real sign-in name, and the sign-in error hints at it. Password recovery is still missing.

**Where:** `src/App.jsx:987-995` (`setHandle`), `546` (login address), `548-615` (`AuthScreen`), `site/onboarding.js`.

- **No password recovery.** A forgotten password means a lost account.
- **Changing your username is a trap.** Profile has a Username field, but it changes only the public name. Sign in still needs the **original** username, and nothing says so. Someone who changes it, signs out and forgets has no way back.
- **Old and new names can collide.** Someone else can register a login that matches your new public name.
- **Passwords can be 6 characters,** and Supabase's leaked password check is off for the whole project.
- **Signup can block a whole gym.** The limit is 8 attempts an hour per network address, and failed attempts count (`supabase/functions/ff-signup/index.ts`).

**Exposure today:** no current user's public name differs from their login.

**Fix:** right away, show "You sign in with @original" beside the username field. Then add an optional recovery email in Profile and signup, stored separately, with reset handled by a server function, so existing logins keep working. Ask for at least 8 characters on new accounts.

**Size:** Small for the message, Medium for recovery.

### 6. Opening offline shows an empty app

**Where:** `src/App.jsx:656-702` (load), `705-718` (`saveWorkout`).

**Reproduced:**
- Open with no connection and history is empty, your own workouts are replaced by the defaults, and goals disappear.
- When the connection returns, the app still says Offline until it's closed and reopened.
- If a finished workout fails to save, the draft is kept (good), but nothing retries it.

**Also:** a save that reaches the server but loses its reply will be saved twice on retry, because workouts have no id made on the phone. The database already has one identical pair of workouts on the same day, though the cause is unknown.

**Why it matters:** gyms have bad signal, and the site says "Works offline". Hevy also promises offline workouts.

**Fix:** keep a copy of workouts and settings on the phone per user and show it first. Queue finished workouts with an id made on the phone, send them when online, and ignore duplicates. Show "Saved On This Phone, Will Sync". Reload on reconnect.

**Size:** Medium.

### 7. Data left behind after signing out

**Fixed December 24.** Everything saved on the phone belongs to one account (`src/lib/localData.js`). Signing out deletes the Coach chat and sends unsent Timer sessions first. An unfinished workout stays for its owner only.

**Where:** `src/App.jsx:538` (sign out), `1096-1116` (`ff-draft`), `2656-2671` (`ff-chat`), `src/services/stopwatch.js` (`ff-stopwatch-pending`, `ff-lap-timer`).

**Reproduced:** after signing out, the Coach chat, the workout in progress and unsent Timer sessions stay on the phone. The next person to sign in sees the previous person's chat, and unsent Timer sessions upload into the **wrong account**.

**Fix:** put the user id in each storage key. On sign out, clear the chat, and warn if something hasn't synced.

**Size:** Small. Move existing keys over once, so nobody loses a draft during the update.

### 8. Only the last 200 workouts load

**Where:** `src/App.jsx:660`.

After 200 workouts, records, level, streaks, "last time" and the Coach's totals quietly become wrong. Level is based on total workouts, so it stops rising.

Two workouts on the same day also have no fixed order, so "last time" can pick either one.

**Exposure today:** the most anyone has is 44. At 4 or 5 workouts a week, this hits in under a year.

**Fix:** load all history in pages of 500, sorted by `date` then `created_at`. Together with the copy on the phone from finding 6, only new rows need fetching. Move totals into the database later.

**Size:** Medium.

### 9. The iPhone build will ship with broken pieces

**Built December 24, not yet run on an iPhone.** Every row below has a fix in the code. The native share sheet, permissions and notch spacing still need a real device.

| Problem | Where | Status |
|---|---|---|
| **Coach and AI plans fail.** The live site answers the phone app's permission check with 405 and sends no CORS headers | `api/coach.js`, `api/run-plan.js` | Reproduced live |
| **Logo missing on the share card** | `src/App.jsx:3231, 3333` | Reproduced in the mobile build |
| **Other `/train/` paths** in the page header and manifest | `index.html:12-14`, `public/manifest.json` | Reproduced in the mobile build |
| **Missing icon file.** `/train/favicon.png` returns 404 on the live site too | `index.html:13` | Reproduced live |
| **Save image may do nothing.** It uses a web download link, which the iPhone app shell doesn't handle, but still says "Image saved" | `src/App.jsx:3277-3301` | Needs a device |
| **Location message needed,** or the nearby places picker won't work | `src/App.jsx:3182-3224` | Confirmed in code |
| **Notch and home bar spacing** may be wrong or doubled. The header has no top safe area, and Capacitor also adds its own | `src/App.jsx:1014`, `capacitor.config.ts` | Needs a device |
| **Font loads from Google** each time, so text changes offline | `src/App.jsx:585, 1009` | Confirmed in code |
| **App icon** needs a 1024 px source. The repo has 192 and 512 | `public/icons/` | Confirmed |

**Fix:** answer OPTIONS and allow only `capacitor://localhost` and the app's own domains. Build image paths from `import.meta.env.BASE_URL`. Use Capacitor's Share and Filesystem plugins for saving. Bundle the font, or use the system font, which is also closer to the Apple look.

**Size:** Medium in total, and each item is Small.

**Your Mac:** it's an M1 on macOS 15.7.7 with 26 GB free, and Xcode isn't installed. **Xcode 26.3 runs on macOS 15.6 or newer and meets Apple's current upload rule, so a macOS update isn't needed for the first build.** Xcode 26.4 and up need macOS 26.2, and Xcode 27 needs macOS 26.6. Free up disk space first. Secondary sources say Apple will require the iOS 27 SDK from April 2027, which would force a macOS update by then.

### 10. App Store requirements that are missing

None of these block TestFlight on your own phone.

| Requirement | Apple's rule | Today |
|---|---|---|
| Delete Account inside the app | 5.1.1(v) | Missing |
| Permission before sending personal data to a third-party AI, naming who gets it | 5.1.2(i) | Missing. Workouts, body weight, running notes and pain reports go to Anthropic |
| Clear notice of who receives data | 5.1.2(i) | Missing. Exact location goes to 3 outside services: OpenStreetMap Nominatim, Overpass and BigDataCloud |
| Privacy policy | 5.1.1(i) | Missing. https://forwardfitness.app/privacy returns 404 |
| Report, block, filter and contact information | 1.2 | Missing. Friends can post captions and photos |
| Must feel like an app, not a repackaged website | 4.2 | Risk. Native features such as Health, haptics, notifications and GPS help |
| Reminder to check with a doctor | 1.4.1 | Partly there in the running setup. Add it to the Coach |
| Age rating questions, privacy answers, demo account | App Store Connect | Not started |

**Delete Account warning:** the login system is shared. Remove `iron_` data for the user, and delete the login only when it's tagged as Forward Fitness and has no data in the other apps.

**Size:** Large in total. Delete Account and report/block are Medium each. The rest are Small.

### 11. A dropped connection can wipe or duplicate running data

**Where:** `src/services/running.js`.

- **Starting a new goal** retires the old goal first, then builds the new plan (`59-83`). If that fails, the new goal is removed but the old one isn't restored. You end up with **no active goal**.
- **Rebuilding a plan** deletes upcoming sessions before adding new ones (`86-98`, and again in `personalizePlan`). A failure between the two leaves an **empty plan**.
- **Logging a run** saves the run, then does several more steps (`116-195`). If a later step fails, you see an error, try again, and the run is **logged twice**, which can also push your paces up.
- **With no active goal** you can't log a run at all, distances always show in km, and deleting a run asks for no confirmation (`src/screens/RunTab.jsx:166-172`).

**Fix:** do each of these in one database function, so it all happens or none of it does. Give each run an id made on the phone. Allow logging a run without a goal, which GPS tracking needs anyway.

**Size:** Medium. Do this before GPS.

### 12. Coach replies can be cut off or blank

**Where:** `api/coach.js:104, 141-215`.

- **The reply limit is 1,500 tokens, shared with the model's hidden thinking.** A hard question can use most of it, so the answer stops mid-sentence or never appears. The code doesn't check why a reply ended, so nothing tells the user.
- **Stop only hides the reply.** The server keeps generating and paying.
- **It uses an older web search tool** and talks to the API by hand instead of through the SDK that `run-plan.js` already uses.

**Fix:** raise the limit, set a low or medium effort, and handle each ending: out of room, paused, or refused. Cancel the request when the person leaves. Move to the SDK. The current model works. Sonnet 5.6 is newer at the same price and worth testing.

**Size:** Medium.

### 13. The progression engine has no tests (mostly fixed December 24)

**Added:** 33 tests for goals, targets, starting weights, what counts as a set, saving, and the rest timer. **Still open:** streaks, records and the share summary, which are inside `App.jsx`, and ESLint.

**Where:** `src/lib/progression.js`, `src/lib/lifting.js`.

All 161 tests cover running and the AI endpoints. The lifting goals, share summary, streaks, records and set counts have none. Findings 1 and 2 are the kind of bug tests catch.

**Fix:** test each result (`first`, `add-weight`, `add-reps`, `stalled`, `lighten`), skipped and warmup sets, bodyweight, two sessions in one day, and changed targets. Move the stats functions out of `App.jsx` as you go. Add ESLint.

**Size:** Medium.

### 14. No crash or error reporting

If the app breaks for someone, nobody finds out. Errors go to the browser console, and there's no error screen, so a crash is a blank page.

**Fix:** add an error screen with a Reload button, and send errors to a service or a small `iron_errors` table, with no workout or chat content in them.

**Size:** Small.

### 15. Settings from two devices overwrite each other

**Where:** `src/App.jsx:743-768` (`persistProfile`).

Workouts, schedule, custom exercises and preferences are saved as one block. Change a workout on your phone while the web app is open, then save anything on the web, and the phone's change is gone. This gets worse once the iPhone app sits beside the web app.

If settings fail to load, the app silently shows defaults (`693`). Saves then fail, because the database allows one row per person. That protects the data, but the error message is confusing.

**Fix:** save only the field that changed through a database function that merges it, and show a retry message when settings don't load.

**Size:** Medium.

### 16. Streaks and perfect weeks are judged unfairly

**Where:** `src/App.jsx:240-275` (`computeGameStats`), `813-816`, `835`.

- Past weeks are judged against **today's** schedule, so changing your schedule rewrites your history.
- Training Tuesday instead of Monday breaks a perfect week, even if you did every workout.
- Deleting a workout, or loading a preset plan, leaves old ids in the schedule. The board shows Rest, but the streak still expects a workout, so **perfect weeks become impossible**.
- "Split removed" appears even when the save failed.
- An old draft counts its full age. A two-day-old draft showed **"48h 00m"** on the share card. **Reproduced.**

**Fix:** count workouts done against workouts planned for the week. Save the plan with each week. Clean up the schedule when workouts change. Ask about drafts older than about 6 hours, and cap the duration.

**Size:** Medium.

### 17. The website promises things the app doesn't do

**Where:** `site/index.html`.

| Claim | Reality |
|---|---|
| "Log your workout with no signal and it syncs when you're back online" (line 249) | It keeps a draft. Nothing syncs by itself (finding 6) |
| "You get a starting schedule" (line 228) | Goal, experience and days are saved as `ff-onboarding`, and the app **never reads them**. **Fixed December 25:** the in-app setup starts from them |
| "or just bodyweight" (line 245) | You can log it, but it gets no goals or records (finding 18) |
| "No subscription", and the coach is "free" (line 244) | True today. Must change before Pro launches (section 7) |

New users answer three questions and then see "No Workout Scheduled". That's the first impression.

**Fix:** use the answers to load a matching plan and schedule. That's the best first-run improvement for its size. Correct the offline line until finding 6 is done.

**Size:** Small.

### 18. Bodyweight lifts get no goal, record or history

**Where:** `src/lib/progression.js:18-20`, plus the exercise history, record and strength trend functions in `src/App.jsx`.

Sets with a weight of 0 are skipped everywhere, so pull-ups, dips and push-ups never get a goal. Nobody has logged a bodyweight set yet (0 in the database).

**Fix:** treat them as rep-based: beat your reps, then suggest added weight. Keep them out of one-rep-max math.

**Size:** Medium.

### 19. Speed

- **The whole app is one 652 KB file** (188 KB compressed), loaded before anything appears. Splitting Run, Coach and sharing into separate files would help.
- **Every keystroke recalculates history.** The Train screen compares every workout with earlier ones on each change (`src/App.jsx:1443`), and works out a goal per exercise. It's fine at 44 workouts and will feel slow at several hundred.
- **Profile photos are stored as text in the database** and downloaded again with every feed load. Nobody has one yet, so moving to file storage now is easy.

**Size:** Medium.

### 20. Accessibility

- Pinch to zoom is turned off (`index.html:5`).
- Light gray text (`#9ca3af`, `#c7ccd4`) on white is hard to read, especially in a bright gym.
- Buttons have no visible focus state, and some labels are vague ("up", "remove").
- Text doesn't follow the phone's text size.

Fold this into the premium redesign, but fix the grays sooner.

**Size:** Medium.

### 21. Smaller bugs and cleanup

| Item | Where | Size |
|---|---|---|
| Open tips and notes stay with the position, not the exercise, after reordering | `src/App.jsx:1411, 1570` | Small |
| Timer sessions could upload twice if two syncs overlap | `src/services/stopwatch.js:33-46` | Small |
| Workout length isn't saved with the workout | `src/App.jsx:1277` | Small |
| Missing migrations. The Timer and friends tables exist only in Supabase | `supabase/migrations/` | Small |
| Security warnings in development tools (4 critical, 1 high). The packages that ship to users have none | `package.json` | Small |
| A bad request to `run-plan` crashes instead of returning a clear error | `api/run-plan.js:138` | Small |
| `iron_meals` and `iron_measurements` are unused | Database | Small |
| `App.jsx` is 3,429 lines | `src/App.jsx` | Large |
| Dev server defaults to port 3000, which another app uses | `vite.config.js` | Small |

---

## 3. Section 5 Of The Master Context, Checked

| # | Claim | Result |
|---|---|---|
| 1 | Rest timer can stall when locked | **True, and worse.** It also stops starting after an edit (finding 1) |
| 2 | No AI usage limits | **Was true, now built** (finding 4) |
| 3 | No password recovery | **True.** The username change makes it worse (finding 5) |
| 4 | Only 200 workouts load | **True** (finding 8) |
| 5 | No progression tests | **True** (finding 13) |
| 6 | Coach fails in the native app | **True.** Checked live, OPTIONS returns 405 (finding 9) |
| 7 | Hardcoded `/train/` paths | **True.** Two in the share card, plus `index.html` and the manifest (finding 9) |
| 8 | Share screen asks for location | **True** (finding 9) |
| 9 | AI personalization never confirmed live | **True, with a catch.** All 4 plans were created before the feature was committed, so they prove nothing either way. A live test is still needed |
| 10 | Personalization lost on rebuild | **True.** `rebuildRemaining` always uses the standard builder |
| | Bodyweight has no goal, pounds only, duration not saved, no offline history, no retry, no effort rating, no demos, no error reporting, `App.jsx` unsplit, no ESLint | **All true** |

---

## 4. Compared With Other Apps

From their App Store listings and help pages in December 2026. "Not listed" means the listing didn't mention it.

### Lifting

| Feature | Forward Fitness | Hevy | Strong |
|---|---|---|---|
| Shows last session | Yes | Yes | Yes |
| Tells you the next weight or reps | **Yes, free** | Paid (Hevy Trainer) | Not listed |
| Supersets, drop sets, failure sets | No | Yes | Yes |
| Effort rating | No | Yes | Not listed |
| Kilograms | No | Not listed | Yes |
| Exercise videos | No | Yes | Yes |
| Offline | Draft only | Yes | Not listed |
| Apple Watch without the phone | No | Yes | Yes |
| Apple Health | No | Yes | Yes |
| Export your data | No | Not listed | Yes |
| AI coach that reads your log | **Yes** | Not listed | Not listed |
| Free limits | None | Routines, custom exercises, history | 3 routines |
| Paid price | None yet | $2.99 a month, $23.99 a year | $4.99 a month, $29.99 a year |

### Running

| Feature | Forward Fitness | Runna | Strava |
|---|---|---|---|
| Goal-based plan | Yes | Yes | Not checked |
| Explains every plan change | **Yes** | Not listed | Not listed |
| Lifting and running in one plan | **Yes, basic** | Strength routines | Not checked |
| GPS recording | No | Yes | Yes |
| Watch support | No | Apple Watch, Garmin, COROS | Yes |
| Hides start and end of route | Not applicable yet | Not listed | Yes |
| Block another user | No | Not listed | Yes |
| Paid price | None yet | $19.99 a month, $119.99 a year | About $11.99 a month, $79.99 a year |

### What this means

- **Your edge** is a clear next goal on every lift for free, lifting and running that know about each other, and a coach that reads the real log. Protect it by making the numbers trustworthy (findings 1, 2 and 13).
- **Biggest lifting gaps:** Apple Watch, supersets, kilograms, offline, and exercise demos.
- **Biggest running gap:** GPS. Without it, the running side can't compete.
- **Importing from Hevy or Strong** would make switching easy. It isn't planned yet, but it's worth considering.

---

## 5. What's In Good Shape

- **Running engine:** the math is separate from the AI, cited, and tested. Every AI plan has to pass the same safety checks.
- **Database access:** row level security is on for all 16 `iron_` tables, and personal tables only allow the owner. The friendship rule is the one real hole.
- **Failed saves keep the draft.**
- **Signup** avoids touching the other apps' data.
- **Updates** reach installed web apps reliably.
- **The Timer tab** calculates from the clock, which is the model for fixing the rest timer.

---

## 6. Suggested Fix Order

Each round is one or more separate commits.

1. **Trust the workout: done December 24.** Findings 1 and 2, with the matching tests from 13.
2. **Close the holes:** findings 3 and 7, plus the username message from 5. Finding 4 is built.
3. **Ready for iPhone:** finding 9, then the first TestFlight build.
4. **Never lose anything: done December 26.** Findings 6, 8, 11 and 15.
5. **First impression:** finding 17, then 16 and 18.
6. **Before public launch:** recovery email from 5, all of 10, then 12 and 14.
7. **Pro:** section 7, after GPS, AI routes and the weekly coach report work.

Rounds 1 to 3 should come before new features.

---

## 7. What Pro Needs

The plan is `docs/PRO-PLAN.md`. Payments are **not built**. This is what has to change in the code, and where each free limit goes.

### Where the free limits go

| Limit | Free | Where it's enforced | Today |
|---|---|---|---|
| Coach messages | 5 a month | `beginAi(req, "coach")` in `api/coach.js` | **Ready.** The number is in `server/aiLimits.js`, switched off |
| AI personalized plan | 1 a month (my placeholder) | `beginAi(req, "run_plan")` in `api/run-plan.js` | **Ready,** switched off |
| Running plan | First week | A database rule on `iron_run_plan_sessions`, then a lock in `WeekCard`, `PlanSheet` and the Train tab strength day | **Not built. The hardest one,** see below |
| Plan adjusts after each run | Pro only | `logRun`, `adjustAfterGap` and `rebuildRemaining` in `src/services/running.js` | Not built. All of it runs in the app |
| AI routes | 1 to try | The new routes endpoint, with the same `beginAi` check | Feature not built. The usage table already accepts `route` |
| Weekly coach report | Pro only | The scheduled job that writes it | Feature not built. The usage table already accepts `report` |
| Advanced trends | Pro only | `YouProgress` in `src/App.jsx` | Feature not built. Today's trends stay free |

**No limit goes on** logging, history, custom exercises, weight and rep goals, the Timer, friends, sharing, or GPS recording.

### What has to change

| # | Change | Size |
|---|---|---|
| 1 | **`iron_entitlements` table.** Users can read their own row, only the server can write. Holds plan, source (Apple, Stripe or gift), status, renewal date and grace period | Small |
| 2 | **`planFor()` in `server/aiLimits.js`** looks up that row. It returns the testing limits for everyone today | Small |
| 3 | **Payment webhook** as a Supabase edge function, like `ff-signup`, because edge functions already have the server key. Verify each event and ignore repeats | Medium |
| 4 | **Move the running plan lock to the server.** The plan is built in the app and saved with the user's own access, so a lock on screen alone can be bypassed | Medium to Large |
| 5 | **Pro status in the app,** saved on the phone so a payment outage never locks out someone who paid | Medium |
| 6 | **Upgrade screen** with price, renewal terms, Restore Purchases, Terms and Privacy Policy. Neither page exists yet | Medium |
| 7 | **RevenueCat** in the iPhone app and Stripe Checkout on the web, tied to the Supabase user id | Medium |
| 8 | **Manage Subscription** in Profile. Delete Account must explain that it doesn't cancel an Apple subscription | Small |
| 9 | **Website:** "Free" appears in the page description, the buttons and the questions (`site/index.html:7, 9, 29, 45, 51, 241, 244, 262`). Line 244 promises a free coach and no subscription. "No ads" (line 52) can stay | Small |
| 10 | **Early accounts** get a free Pro period, based on when the account was created | Small |
| 11 | **Admin view:** subscribers, trials, cancellations, income and AI cost per person | Medium |

### Things to settle before building it

- **$2 a month doesn't buy much chat.** At an estimated 2 to 5 cents a message, $2 covers about 40 to 100 messages a month, or 1 to 3 a day. That's thin for "full access". Real numbers from `iron_ai_usage` will show if cheaper messages fix it or the limit has to rise.
- **What happens to a running plan when Pro ends?** Suggested: keep the current week and all logged runs, and stop adjusting. Never delete the plan.
- **Findings to fix first:** 5 (someone locked out of an account they pay for), 10 (Delete Account, Privacy Policy), 11 (running data can be lost) and 15 (settings overwritten between devices).

---

## 8. Sources

- Apple review guidelines: https://developer.apple.com/app-store/review/guidelines/
- Apple upload requirements: https://developer.apple.com/news/upcoming-requirements/
- Xcode versions and macOS: https://developer.apple.com/support/xcode/
- April 2027 SDK change (secondary source): https://newly.app/guides/ios-sdk-version-deadline
- Hevy: https://apps.apple.com/us/app/hevy-workout-tracker-gym-log/id1458862350
- Strong: https://apps.apple.com/us/app/strong-workout-tracker-gym-log/id464254577
- Runna: https://apps.apple.com/app/id1594204443
- Runna pricing: https://the5krunner.com/2026/10/14/is-runna-free/
- Strava map privacy: https://support.strava.com/hc/en-us/articles/115000173384-Edit-Map-Visibility
- Strava privacy controls: https://support.strava.com/en-us/articles/15401951-privacy-controls
- Strava pricing (secondary source): https://thedroidguy.com/strava-free-vs-subscription-1303540
