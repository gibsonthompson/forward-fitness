# Handoff: Where Work Stands

Last updated: 2026-12-26.

Read this after `CLAUDE.md`, `docs/MASTER-CONTEXT.md` and `docs/AUDIT.md`. The master context wins if they disagree. It records what has been built, how it fits together, the rules that must not break, what is waiting on Gibson, and what to do next. Update it at the end of every working session.

---

## 1. Quick Status

**December 25, second session:** Gibson installed build 1 and Choose Workout did nothing for a new account (it opened a list below the screen). Built since: the Choose Workout sheet, first-time setup, Home, Food, comments, in-app notifications and the live run screen. The `iron_food_and_social` migration is live, and its rules check passed 23 of 23. Checked in a browser with a fake database. **Never run for real:** a meal estimate from the AI, GPS on a phone, two people using the feed.

**December 25, third session:** runs record with the phone locked, in build 3. Simulated only: a 40 minute locked stretch, a reload and a closed app all kept the run. **Never tried on a real phone.** How it works is at the top of `docs/run-tracking.md`. The iPhone privacy manifest now declares precise location and fitness data, so the App Store privacy answers must match.

**December 25, fourth session:**
- AI was down until December 26 (key problem, now fixed). The `vercel` CLI is signed in on this Mac: `npx vercel logs -p forward-fitness --scope gibsons-projects-5e8518d1 --since 6h`.
- **Invite links:** `https://forwardfitness.app/invite/<username>` (`site/invite.html`, `src/lib/invite.js`). After sign-in the app offers to send that person a friend request. The link opens the website, not the iPhone app. Opening the app directly needs Universal Links.
- **Renamed:** App Store name is "ForwardFit: Train and Track", and the app says ForwardFit. The website still says Forward Fitness.

**December 25, fifth session (build 5):**
- **Lock-screen alerts.** Rest timer: set on the phone (`src/services/alerts.js`). Friends: a new `iron_notifications` row calls `api/push.js` through `pg_net`, which claims it once and sends it through `server/apns.js`. The key was added to Vercel December 26. Never tried on a phone.
- **Signing:** `ios/release/upload.sh` stamps `App.entitlements` onto the unsigned archive. Without that step the export silently drops the push permission.
- **Photo sharing:** `src/screens/ShareStudio.jsx` and `src/lib/shareWidget.js`. Works for finished workouts, past ones (Edit Workout, Share) and runs. The Route look leaves out everything within 200 m of the start and finish.
- **Photos on posts:** private bucket `iron-post-photos`, rules checked 5 of 5. Deleting an account must also delete that person's folder.

**December 25, sixth session (build 6):** street map, spoken mile updates, climb, splits and charts on runs. Details at the top of `docs/run-tracking.md`. The `iron_run_elevation` migration is live. Swift and JavaScript counted the same simulated 8 km run identically. Never tried on a phone.

**December 25, seventh session (build 7): lock screen cards.** iOS 17 and newer.
- The workout card shows the exercise, set, weight, reps and rest, with **Set Done** and **Skip Rest**. The page sends every remaining set (`src/lib/liveCard.js`), so Swift can move on by itself while the page is asleep (`WorkoutCard.swift`). Taps wait on the phone until the page takes them (`src/services/liveCard.js`), and until then the phone refuses new cards from the page, so a tap can't be overwritten. The page is still the one true record.
- The run card is updated by `RunLocationPlugin.swift` from `RunTally`, every 5 seconds.
- The extension is a second target, `Live`, bundle ID `app.forwardfitness.live`. **Raise `CURRENT_PROJECT_VERSION` in both targets** (four places).
- Checked: tap logic natively on the Mac, the real card views drawn on the Mac, the whole flow in a browser with a fake phone. **Never seen on an iPhone.**

**December 26 (build 8): Apple Health.**
- `ios/App/App/HealthPlugin.swift` saves lifting workouts and recorded runs, and reads runs from the watch or other apps. `src/lib/health.js` decides what counts, `src/services/health.js` talks to the phone. On or off per phone (`ff-health`), from Profile or the card on the Run tab.
- Runs are checked when the app opens and each time it comes back, 30 days back. **With a running plan, a run from the last 7 days waits** on the Run tab for effort and pain, then goes through `logRun`. Anything else goes straight into the log.
- Copies of one run (phone and watch, or two apps) are matched by time, or by day and distance when a run has no start time. Skipped and deleted runs stay out.
- Migration `iron_run_health` is live: `started_at`, `health_id`, `avg_hr`, `device` on `iron_runs`.
- Calories are sent only when we have a real body weight. Workouts logged for another day, or left open over 5 hours, aren't sent.
- `upload.sh` now stops if the signed app is missing the push or Health permission.
- **Checked only with a fake phone. Never run against real Apple Health.** Before launch, the AI permission screen must cover Health runs, because the Coach sees recent runs (not heart rate). The privacy policy must name Health data.
- Not built: heart rate during runs recorded by the phone, importing lifting workouts from Health.

**December 26 (build 9): friend profiles and leaderboards.**
- `src/screens/FriendProfile.jsx`, `src/screens/Leaderboard.jsx`, `src/lib/leaderboard.js` (rules, tested), `src/services/friends.js` (calls).
- Migration `20261229_iron_friend_profiles` is live. Friends' numbers come only from functions (`iron_leaderboard`, `iron_friend_stats`, `iron_post_plan`), which check friendship, blocks and the person's own switches. Nobody can read a friend's workout rows. Rules check passed 31 of 31 (`supabase/tests/friend-profiles-rules.sql`, rolls itself back).
- Boards: Workouts, Distance and Weeks, from Monday. One lift and one run count per day. Ties share a place. Never ranked by weight lifted.
- Stats and leaderboards are shared with friends by default. The switches are in Notifications and Sharing.
- Save This Workout copies exercises, sets and reps, never weights, and adds any custom exercise that's missing.
- Blocking is enforced by the database. **Reports are only stored in `iron_reports`. Nothing alerts anyone.** Fix before launch, along with content filtering.
- Sheets opened from a profile rely on the order in `Main`: FriendProfile, then ReportSheet, last.
- **Checked only with a fake database in a browser. Never used by two real people.**

**December 26 (build 10): the whole workout from the lock screen.** From Gibson's test on his iPhone.
- Light card: weight and reps with minus and plus, Set Done, Skip Rest, Do Later (puts an exercise at the end), then Finish Workout. Kept under Apple's 160 points.
- It says when the weight changes: "Add 10 lb" during the rest, or "Next Set 155 lb" one set early. Rules in `WorkoutCard.swift`.
- Changes wait on the phone as `taps`, `edits` and `finishedAt` until the page takes them. A workout finished there is **saved when the app is next opened**, never by the sleeping page, so it can't save twice.
- The "Rest Is Over" alert names the next set and has its own Set Done button (`RestAlert` in `LiveCardPlugin.swift`).
- **Unproven: buttons without Face ID.** Gibson was asked to unlock when he tapped Skip Rest. The intents now say `.alwaysAllowed`, but Apple's docs contradict themselves and other developers report both results. The alert's button is the backup that Apple documents as working while locked.
- **Rest timer switch:** beside Active Workout in the app only. Build 11 also had it on the card, and Gibson asked for it off the card. Kept per phone in `ff-rest-on`. Saving a new length in Settings clears it.
- **Build 12, faster minus and plus:** iOS keeps a `LiveActivityIntent` busy for up to 3 seconds after it runs (reported by another developer, not in Apple's docs). From iOS 26 those buttons use plain intents with `supportedModes`. If they ever do nothing, the intent is running in the extension instead of the app. Every redraw still takes iOS up to about a second. If it's still too slow, replace the reps stepper with one-tap rep numbers.
- **Build 13, ending and sharing:**
  - End on the card asks first, then Keep Going or End Workout. In the app, End is beside Active Workout and End Workout is at the bottom. Sets not done are left out. Ending with nothing done saves nothing.
  - Swiping the app away takes the cards and the rest alert down (`LiveCards.appClosed`). iOS only tells an app that's still running, so `AppDelegate` stays awake about 30 seconds after leaving. **Swiped away later than that, the card stays**, and only End removes it. The sets are kept and can be resumed.
  - Ending on the lock screen sends a "Workout Complete" alert. Tapping it opens the app, which saves and shows the share screen.
  - Direct sharing (`SocialPlugin.swift`, `src/services/social.js`, `src/ui/SocialRow.jsx`): Instagram (saved to Photos first, then an unofficial link that could stop working) and Messages. Instagram and Facebook Stories are built and use `MetaAppID` in `Info.plist` (added in build 14). Snapchat and TikTok need approved developer accounts and aren't built.
  - Never tried on a phone.
- **Build 14 (December 26):** `MetaAppID` is set, so the IG Story and FB Story buttons show. Never tried on a phone.
- Apps can't change how long the lock screen stays lit.

**December 26 (build 15): map fix, Run tab redesign, route maker.**
- **The street map never loaded on an iPhone before build 15,** in the app or in Safari. Vite rebuilt the map's worker file and Apple's engine couldn't run the result. It's now copied untouched (`?url` in `src/ui/RouteMap.jsx`). Chrome never showed the problem, so **check map changes in Apple's engine**: a small Mac program with a `WKWebView` that serves `mobile/` from `capacitor://localhost` reproduces it.
- Run tab: `src/screens/RunHome.jsx` (orange hero, week, goal row), and Today, Plan and Progress when there's a plan. The live run screen is light, with a full map on top.
- GPS label: "GPS Ready" up to 30 m, which is what recording accepts. "GPS Fair" is gone.
- **Route maker** (`src/screens/RouteMaker.jsx`, `api/route.js`, `server/routes.js`, `src/lib/routeGuide.js`): hidden until `GEOAPIFY_API_KEY` is in Vercel. Geoapify instead of OpenRouteService, whose free plan appears to exclude commercial apps. Free Geoapify is 3,000 credits a day, about 40 or more requests, and needs the credit line shown. Their terms and FAQ differ slightly on production use, so confirm with them before launch. 10 requests a day per person.
- Loop shapes were tried on real streets (city and suburb) through a public test server. **Never run against Geoapify itself.** Off-route warnings show on screen only, not by voice. Saved routes stay on the phone.

**December 26 (build 16): precise GPS and streets.**
- `ios/App/App/PointSmoother.swift` steadies each fix before it's stored, using the speed and direction iOS measures. The page, voice and card all count the same points. In simulation, distance error under trees went from 10% too long to about 1%, and downtown from 72% to about 2%. Browsers don't have this.
- `src/lib/roads.js` works out which street the runner is on (Viterbi map matching), `src/services/roads.js` reads the streets from OpenFreeMap, `src/ui/useStreets.js` joins them for `RouteMap` (`snap`). **It only changes what's drawn.** Distance and the saved route stay as measured. Off the road, in a park or on a track with no path on the map, the measured line is drawn.
- Simulated on real streets with normal GPS error, about 99% of the line landed on the right street. Among tall buildings it was 73 to 96%.
- The live map is closer (zoom 16.8), and a soft circle shows how far off the phone says it could be, from 10 m.
- `kCLLocationAccuracyBestForNavigation` uses more battery. Measure it on a real run.
- Never tried on a phone.

**December 26 (build 17): never lose anything** (audit findings 6, 8, 11 and 15).
- **Workouts** go into a queue on the phone first (`src/services/workouts.js`, rules in `src/lib/workoutQueue.js`), with an ID made there (`newId`), then to the database. Sending twice replaces instead of adding. It syncs when the connection returns, the app comes back, or every 20 seconds while open.
- **All workouts load**, in pages of 500. Two on one day keep their order.
- **A copy of the log, settings and running plan** is on the phone in IndexedDB (`src/services/phoneCopy.js`), used after 2 seconds without an answer. Signing out deletes it. Workouts still waiting stay for their owner.
- An expired sign-in with no signal still opens the app (`keptSession`). Before loading or saving, `signedIn()` makes sure requests don't go out signed out, because those come back empty instead of failing.
- **Settings** send only what changed, through `iron_save_settings`. Older builds still overwrite everything.
- **Running** changes go through `iron_run_save`: one action, one all-or-nothing call. `runChanges()` works everything out first. 'stale' means the plan changed since it was read, 'duplicate' means it's already saved. Rules check passed 13 of 13 (`supabase/tests/safe-saves-rules.sql`).
- Two coaching bugs fixed: a time trial logged today put a second session on today, and a hard run swapped for an easy one kept the hard pace.
- Not queued offline: editing or deleting a workout that already synced, settings, meals, and runs typed in by hand. They say so and can be tried again. GPS runs stay on the phone until saved.
- Checked in a browser with the connection cut. **Not yet tried on a phone in airplane mode.**

**December 26 (build 18): sharing redesigned.** From Gibson's test on his iPhone.
- **Widgets** (`src/lib/shareWidget.js`): eight looks, orange for runs and blue for lifting, with Apple's rounded numbers. Dark Card, Light Card, Every Lift, Route, New Record, Big Number, Stacked, Small Strip. The last pick is kept separately for runs and lifting.
- **Editor** (`ShareStudio.jsx`): styles are picked from small pictures of themselves. One main button, then a row of round ones. `SocialRow.jsx` is gone, and the Workout Complete screen uses the same widget and editor.
- **Instagram Story without a photo:** Instagram's official link can't leave the photo for later, it fills the space with a flat color. So the stats are saved to Photos as a see-through PNG (and copied), then Instagram's camera opens. The person adds them with the sticker button, then Photo, which is what Strava documents. Steps are shown the first two times (`ff-story-how`). **With a photo picked in our app,** the official link still sends the photo and a movable sticker.
- `instagram://story-camera` is undocumented. If Instagram ignores it, it only opens the app.
- **Never change the viewport tag in JavaScript.** `useNoZoom` did, which dropped `viewport-fit=cover` and put this screen and Edit Workout under the iPhone's clock.
- **Never tried on a phone.**

**December 26 (build 19): Delete Account and the privacy policy.**
- Profile, Delete Account (`src/screens/DeleteAccount.jsx`, `src/services/account.js`). The edge function `ff-delete-account` removes photos, then every row (`iron_delete_account`), then the login. The login goes last, so a failure can always be tried again.
- **The login is only removed when no other app uses it** (`iron_login_is_ours` looks through every other app's tables). Otherwise it's kept and only our data goes.
- Any new `iron_` table with a `user_id` column is covered by itself. **A table that points at people with another column name must be added to `iron_wipe`.** A new photo bucket must be added to the edge function.
- `iron-nightly` (pg_cron, 08:17 UTC) clears anything another phone sent after the deletion, and signup attempts older than a day.
- AI cost rows are kept with the user set to `deleted`.
- Rules check passed 9 of 9 (`supabase/tests/delete-account-rules.sql`). **Run for real on the live server** with `fftest-aicheck`, which is now gone. Not yet tapped through on a phone.
- Policy: `site/privacy.html`, at https://forwardfitness.app/privacy, linked from Profile, sign-in, signup and the website. **Update it in the same commit as anything that collects or sends something new.**
- **support@forwardfitness.app is in the policy, and may not exist yet.** The domain uses Namecheap email forwarding. Gibson has to add it.
- Still needed for App Review: the Coach AI permission screen, report alerts and content filtering.

**December 26: the route maker is on.** `GEOAPIFY_API_KEY` works. Six live requests in five cities and mid-ocean took 2 to 8 seconds, came within 12% of the distance asked, and loops ended where they began. Never run by a person.

**December 26, keys:**
- `APNS_KEY` and `APNS_KEY_ID` are Vercel secrets (Production). Apple accepts the key. No iPhone has registered yet (`iron_push_devices` is empty), so no alert has ever been delivered.
- **AI works in production (confirmed December 26).** Tested live: Coach answers, web search with sources, meals from text and photo, running plan personalization (two plans, both passed the guardrails, about 18 s) and the Coach's move-a-run proposal. The key must be created inside an Anthropic workspace. **Vercel only picks up a changed key after a redeploy.**
- The Coach's reply cap was 1,500 tokens including the model's thinking, which could cut answers off. Now 6,000 at low effort. A full 4 day plan came back complete.

**Next:** the Coach AI permission screen, report alerts and content filtering, Apple Watch (on hold, no watch), plus the launch list in `docs/MASTER-CONTEXT.md` section 6.

**Last session (December 24):** full audit, the Pro plan added (`docs/PRO-PLAN.md`), and AI usage limits built. The `iron_ai_usage` migration is live in Supabase. The code was pushed the same day.

| Area | State |
|---|---|
| Audit | **Rounds 1 to 3 done** (findings 1, 2, 3, 7, 9, most of 13 and the message part of 5). Round 3 has never run on a device |
| AI usage limits | **Built** (finding 4). Running against the real AI |
| Forward Fitness Pro | **Planned.** Don't build payments yet |
| Running coach engine, tables, Run tab | **Done** |
| AI plan personalization and coach run moves | **Confirmed live** December 26 through the API. Not yet tapped through on a phone |
| Lifting progression engine | **Live, tested** |
| Timer | **Live**, opened from Lift and Profile. Don't redesign |
| Rest timer | **Fixed.** Not yet tried on a real iPhone |
| Saved sets | **Fixed.** Old rows with 0 reps stay in the database and are ignored by every stat |
| Friends | Live. Accept rule fixed December 25. No posts or friendships exist yet |
| Signup without email confirmation | **Done.** Edge function `ff-signup` |
| iOS project | **1.0.0 build 1 uploaded to TestFlight December 25.** Signed by Rocket Solutions LLC, team `26PM95Y7F2`. Next upload: raise the build number, run `ios/release/upload.sh`. An app named exactly "Forward Fitness" (Sutra Fitness, Inc.) is already on the App Store, so the listing needs another name and Gibson should get trademark advice before launch |
| Website redesign | **Paused.** Waiting on photo picks and copy direction |
| Split the rest of `App.jsx` | Partly done. Still 3,429 lines |

Tests: `npm test` runs Vitest, 349 tests, all passing. Streaks, records and the share summary are still untested because they live in `App.jsx`.

---

## 2. Waiting On Gibson

These need him. Don't act on the account items without his answer.

1. **Anthropic spend limit.** Set a monthly limit in the Console.
2. **TestFlight:** add himself as an internal tester, install, and test.
3. **Stuck June account.** One user created 2026-06-10 was never email-confirmed, so they can't sign in. Confirm it?
4. **Test account `fftestrun710176`.** Delete it, or keep it for product screenshots?
5. **Website photo picks and copy direction.** See section 7.

**Decided by default (Gibson can change any of these):** fix the audit in its suggested order. Tapping the check on a blank set still fills in the goal, but the number must be obvious and easy to change. The timer stays free, no ads at launch, $59.99 a year.

---

## 3. Architecture of the Running Coach

Principle from the spec: **the math is code, the model is the coach.** The model never writes paces.

### Engine: `src/lib/running/` (all re-exported from `index.js`)

| File | What it does |
|---|---|
| `vdot.js` | Daniels VDOT: `vdotFromRace`, `raceTimeFromVdot`, `trainingPaces(vdot)` (E 59 to 74%, M, T 88%, I 97 to 100%, R mile pace) as `{fast, slow}` sec/km. Reference: 20:00 5K = 49.8, 25:00 5K = 38.3 |
| `predict.js` | `riegel` (valid 3.5 to 230 min), `predictRace(vdot, distanceM, {weeklyKm})` returns `{low, mid, high}`, marathon volume penalty |
| `guardrails.js` | `LIMITS` and `validatePlan(plan, ctx)` returning `{ok, errors, warnings}`. Weekly increase 10% beginner / 15% others, hard cap 25%, recovery week cut 20%, long run at most 30%, quality sessions 1 beginner / 2 others, at least 75% easy, R at most 5% (cap 8 km), I at most 8% (cap 10 km), high-BMI first week under 3 km (only if starting under 3 km) |
| `taper.js` | Taper length and volume factors per race distance |
| `phases.js` | `periodize(totalWeeks, distanceM)`: base, build, sharpen, taper |
| `feasibility.js` | `assessGoal`: achieved, realistic, stretch or unrealistic, plus predicted range and a stepping-stone goal |
| `adapt.js` | `evaluateRun` (pain, race/time-trial recompute, much harder, easy too fast, VDOT signals), `decideVdotUpdate` (2+ signals in 42 days, step capped at 1.5), `assessMissed` |
| `load.js` | Session RPE load and weekly loads (trends only, never ACWR) |
| `builder.js` | Deterministic `buildPlan(opts)`: day patterns, run-walk for beginners under 8 km/week, time trials from week 4 then every 6+ weeks, 2 strength days a week (2+ days apart, never on a test day) |
| `replan.js` | Calendar (race is day 6 of the last plan week), `planToRows`, re-pacing, `planAdjustments`, `builderOptions` (shared by app and API), `checkMoves` (move validation) |
| `compact.js` | Compact plan format the AI edits (`toCompact`, `expandCompact`, `checkPlanShape`) |
| `format.js` | Clock, pace and distance formatting, km/mi |

Tests: `src/lib/running/__tests__/` (vdot, guardrails, coaching, personas, a 3,000-plan sweep, replan, compact) plus `tests/run-plan.test.js`, `tests/coach.test.js` and `tests/ai-limits.test.js`.

### Services: `src/services/running.js`

`loadRunning`, `createGoalAndPlan`, `rebuildRemaining`, `adjustAfterGap`, `logRun` (applies engine actions and writes `iron_plan_changes` reasons), `deleteRun`, `endGoal`, `vdotFromAssessment` (brand-new runner starts at VDOT 22 and is told "we'll measure, not guess"), `runningCoachContext`, `personalizePlan`, `RUNNER_STRENGTH`, `todayRunnerStrength`, `markRunnerStrengthDone`, `checkProposal`, `applyProposal`.

### UI

- `src/screens/RunTab.jsx`: Run tab (between Train and Timer). Loading, error and empty states; setup steps goal, fitness, schedule, safety (PAR-Q with cardiac clearance gate), review; goal hero, today, week, paces, trends, recent runs, "Why Your Plan Changed"; sheets for session detail, log run, result, full plan.
- `src/screens/ProposalCard.jsx`: Plan Change card in Coach chat. Engine checks the move before Apply appears and again when applied.
- `src/ui/theme.js`, `src/ui/confirm.jsx`, `src/ui/components.jsx`: shared styles, confirm dialog, `Segmented`, `Dropdown`, `LineChart`, `BarChart` (moved out of `App.jsx`).

### AI endpoints

- `api/run-plan.js`: called in the background after setup. Uses `@anthropic-ai/sdk`, `claude-sonnet-5-5`, beta streaming with `server-side-fallback-2026-07-01`. Strict tools `get_training_paces`, `predict_race_time`, `submit_plan`. Every submission goes through `expandCompact`, `validatePlan` and `checkPlanShape`; errors are fed back, up to 3 submissions, 50 s deadline (Vercel `maxDuration` 60). Applies only to an untouched version 1 plan, then sets version 2 and `phases.source = "ai"`.
- `api/coach.js`: existing lifting coach, now also running-aware. When the client sends `runningPlan: true`, it adds the strict `propose_plan_change` tool and streams a `{t:"proposal", v:{summary, moves}}` NDJSON event. Still uses raw `fetch` (kept the existing style). `tool_choice` stays auto because forced tool choice isn't allowed on Sonnet 5.5.

### AI limits

- `server/aiLimits.js` has every limit and model price. `PLANS.early` applies to everyone now. `free` and `pro` are ready but unused.
- `beginAi(req, feature)` in `server/aiUsage.js` checks the limit and reserves an estimated cost. `finish()` records the real one. New AI features must use both.
- Days and months are UTC. If the check fails, the AI is refused.
- To see real cost, run in Supabase: `select feature, count(*), avg(cost_usd), sum(cost_usd) from iron_ai_usage where status = 'done' group by feature;`
- When changing models, add the price to `aiLimits.js`. Unlisted models are counted at a high price on purpose.

### Database (Supabase project `szdrpdjyordvqtkuuazh`, shared with other apps)

Migrations in `supabase/migrations/`:
- `20261128_iron_running_coach_tables.sql`: `iron_run_goals` (one active per user), `iron_run_plans` (one active per goal), `iron_run_plan_sessions`, `iron_runs`, `iron_fitness_estimates`, `iron_plan_changes`. RLS `own_rows` on all, `user_id` text = `auth.uid()::text`.
- `20261128_iron_signup_attempts.sql`: rate-limit table, RLS on with no policies (service role only).
- `20261224_iron_ai_usage.sql`: AI usage table, plus `iron_ai_begin` and `iron_ai_finish`. RLS on with no policies.

### Signup

- `supabase/functions/ff-signup/index.ts` (deployed, version 2, verify_jwt on). Creates the user with `email_confirm: true`, so no confirmation email. 8 signups per hour per salted IP hash. Tags `app: "forward-fitness"` in **both** `user_metadata` and `app_metadata` so the shared `on_auth_user_created` trigger does not create rows in the other app's `profiles` table.
- Callers: `src/services/signup.js` (app `AuthScreen`) and `site/onboarding.js`. Both then call `signInWithPassword`. A 409 means "That username is taken".

---

## 4. Rules That Must Not Break

- **Never turn off "Confirm email"** in Supabase Auth. Another app in the shared project depends on it. Signup goes through `ff-signup` instead.
- **Never touch the other app's tables or the shared trigger.** Only `iron_*` tables are ours.
- Keep `USERNAME_DOMAIN = callbirdai.com` identical in `src/App.jsx`, `site/onboarding.js` and `ff-signup`.
- Never change the `iron_workouts.exercises` shape without a migration path.
- Keep the build-ID stamp in `vite.config.js` and the no-cache headers in `vercel.json`.
- Secrets live only in Vercel env vars. `.env.local` (gitignored) holds only the public URL and anon key.
- Port 3000 on Gibson's Mac belongs to another app. Run the dev server on **3107** (`npx vite --port 3107`) and leave 3000 alone.
- Never put a test file inside `api/`; Vercel would deploy it as a function. Tests go in `tests/`.
- All the standing UI and copy rules in `CLAUDE.md` section 5 (Title Case, no em dashes, no native `<select>`, typed number inputs, balanced grids, loading/empty/error states, no "tackle" or "guru", no fabricated testimonials or counts).

---

## 5. Known Gaps and Follow-Ups

All known problems are in `docs/AUDIT.md`. Notes that don't fit there:

1. The 4 running plans in the database were created before AI personalization was committed, so they don't show whether it works.
2. Leaked-password protection is a project-wide Supabase setting shared with the other apps. Check with Gibson before changing it.
3. Claude Code also loads `~/Downloads/CLAUDE.md`, which is about a different project (the VoiceAI Connect homepage). Ignore it here. Moving that file into its own project would stop the mix-up.

---

## 6. What To Do Next

1. Done: audit round 1.
2. Done: audit round 2. For database work use the `supabase-forward` MCP server, which has no confirmation box.
3. Phone test of build 3: a 10+ minute run with the phone locked, compared with a known distance, then setup, a meal photo, a friend's post and comment, plus sign in, a full workout, rest timer with the phone locked, Coach, Share and Save Image, profile photo from the camera, nearby places, keyboard, notch and home bar.

**To reproduce the bugs safely:** build the app, serve it on port 3107, and use Playwright with every Supabase request faked. Never test against live data.

---

## 7. Website Redesign (Paused)

Done so far: desktop and mobile audit screenshots of `site/index.html` and `site/onboarding.html`, and a contact sheet of candidate photos. All of these were in the session scratchpad, which is temporary, so regenerate them if they are gone.

Candidate Pexels photo IDs (re-download from pexels.com, then convert to WebP plus a JPG fallback, with `srcset` and lazy loading; never hotlink):
11513151, 116077, 14591521, 14623670, 14623740, 1552106, 16980804, 17979547, 19203052, 2284163, 29881498, 3039888, 3764533, 3764537, 3837743, 3837757, 3837781, 3837788, 4491808, 4853273, 4853297, 4944313, 5310782, 5327467, 5327530, 6389516, 7674489 to 7674494.

Open questions for Gibson:
- Which photos.
- Copy direction: option A, rewrite the site around current features (lifting progression **and** the new running coach), or option B, keep the current structure and tighten it.
- The pricing wording has to change before Pro launches (`docs/PRO-PLAN.md`).

The site also needs real app screenshots in device frames (the Run tab is a strong candidate now) and a check at 390, 768 and 1440 px with no console errors. Keep `onboarding.html` account creation working.

---

## 8. How To Verify Work

- `npm test` for the engine, API loops and coach proposal stream.
- `npx vite --port 3107`, then open http://localhost:3107/train/ at phone size. Playwright isn't a repo dependency; install it in a scratch folder if needed.
- Production checks: `https://forwardfitness.app/api/run-plan` and `https://forwardfitness.app/api/coach` should return 401 without auth.
- Database: use the Supabase MCP tools on project `szdrpdjyordvqtkuuazh`. Check what exists before migrating, and report what ran.

---

## 9. Commit History for This Work

| Commit | What |
|---|---|
| `e632a19` | Project context and running coach spec |
| `3753dbf` | Running coach engine with tests |
| `72cfadc` | Running coach tables with RLS |
| `6c0f878` | Engine: time trials, calendar mapping, plan updates |
| `896e9cb` | Run tab: goals, plans, logging, coaching |
| `e77c663` | Signup without email confirmation, via an edge function |
| `e56e96c` | AI coach personalizes running plans, checked by the guardrails |
| `4f26cf3` | Running plan strength days on the Train tab |
| `e0deabf` | Coach can propose moving runs, checked by the engine |
| `99e62c1` | Handoff doc |
| `1a82495` | Scrolling fixes, workouts saved with just a name |
| `35ee69e` | Coach: current hypertrophy research |
| `360f3c3` | Active workout rework and progression engine |
| `d6bafb9` to `c511ccf` | Timer tab |
