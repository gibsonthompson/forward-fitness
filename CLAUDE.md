# Forward Fitness

This is the master context file for working on this repo. Claude Code reads it automatically at the start of every session. Read it fully before making changes.

**Source of truth:** @docs/MASTER-CONTEXT.md. If this file disagrees with it, that file wins. If either disagrees with the code, the code wins and the doc should be fixed.

Ranked list of known problems and fixes: [docs/AUDIT.md](docs/AUDIT.md). Read it before fixing bugs or starting a feature.

Detailed specs, loaded with this file:
- Running coach: @docs/running-coach.md
- GPS run tracking and Apple Watch: @docs/run-tracking.md

Pricing, subscriptions and ads: [docs/PRO-PLAN.md](docs/PRO-PLAN.md)

Current status, open decisions and next steps: @docs/HANDOFF.md (update it at the end of every session)

---

## 0. Current Status And Next Goal (updated Dec 24, 2026)

- **The Apple Developer Program is active** (paid December 25) under Rocket Solutions LLC, team `26PM95Y7F2`. Never sign with a "Personal Team".
- **The full audit is done** (`docs/AUDIT.md`), and Gibson has seen it. **AI usage limits are built** and pushed.
- **Audit round 1 is done:** rest timer, sets that were never done, lifting tests.
- **Audit round 2 is done:** friend rule (applied December 25), sign-out data, sign-in name.
- **Round 3 (iPhone blockers) is built** and in the first TestFlight build. Not yet tried on a device.
- **1.0.0 build 1 was uploaded to TestFlight on December 25.** App Store Connect listing exists. Raise `CURRENT_PROJECT_VERSION`, then run `ios/release/upload.sh` for the next one.
- **Build 2 (December 25)** adds first-time setup, a Home tab with the friends feed, food tracking, comments, in-app notifications and a live run screen.
- **Build 3 (December 25)** records runs with the phone locked, using our own Swift recorder (`ios/App/App/RunLocationPlugin.swift`). Never tried on a real run.
- **The App Store name is "ForwardFit: Train and Track"** (Gibson, December 25). The app itself says ForwardFit. The website, domain and repo still say Forward Fitness.
- **Build 4 (December 25)** adds invite links, hides scroll bars and fixes the profile photo button.
- **Build 5 (December 25)** adds lock-screen alerts (rest timer on the phone, friends through Apple), the photo share editor and photos on posts.
- **Build 6 (December 25)** adds a street map, spoken mile updates, elevation, splits and charts to runs.
- **Build 7 (December 25)** adds lock screen cards (Live Activity) for workouts and runs, with Set Done and Skip Rest buttons.
- **Build 8 (December 26)** adds Apple Health: saves workouts and runs, brings in watch runs. Never tried on a phone.
- **Build 9 (December 26)** adds friend profiles, weekly leaderboards, saving a friend's workout, report and block. Never tried with two real people.
- **Build 10 (December 26)** makes the lock screen cards light and lets a whole workout be done from there. Gibson has seen the build 7 card on his iPhone.
- **Builds 11 and 12 (December 26)** add a rest timer switch to the workout screen and make the card's minus and plus faster.
- **Build 13 (December 26)** adds End Workout, clears the card when the app is swiped away, and shares straight to Instagram and Messages. Stories wait on a Meta app ID.
- **Build 14 (December 26)** turns on Instagram and Facebook Story sharing (Meta app ID added). Friends' alerts now have their Apple key on the server.
- **Build 15 (December 26)** fixes the street map, which never loaded on any iPhone before this build, and redesigns the Run tab and live run screen. The route maker is on (key added December 26).
- **Build 16 (December 26)** steadies the GPS and lines runs up with the exact street, with the street's name on the live map. Never tried on a real run.
- **Build 17 (December 26)** keeps workouts safe with no signal, opens offline with the full history, and saves settings and running changes safely. The route maker is on. Never tried on a phone.
- **Build 18 (December 26)** redesigns sharing: new stats widgets, a cleaner editor, and stats you add to a photo taken in Instagram. Never tried on a phone.
- **Build 19 (December 26)** adds Delete Account and the privacy policy (https://forwardfitness.app/privacy). Deletion was run for real on the live server.
- **Next native round:** Apple Watch. On hold, Gibson has no watch to test with.
- **The `ios/` folder exists** (Swift packages, iPhone only, portrait, 1.0.0 build 1). Run `npm run cap:sync` after every change to the app, before building in Xcode.
- **The Mac is on macOS 27.3.1 with Xcode 27.3** in Applications. Don't run the iPhone simulator, it overloads this Mac.

The TestFlight steps and the public App Store requirements are in `docs/MASTER-CONTEXT.md` section 6.

---

## 1. What Forward Fitness Is

Forward Fitness is a training app built around one idea: **progressive overload**. You get stronger and fitter by doing a little more than last time, over and over. The app's job is to make that automatic, so you always know what to beat and you can see that it's working.

**The core loop (lifting, live today):**

1. Open today's workout.
2. Every exercise already shows what you lifted last session.
3. Log each set fast (weight, reps, check it off). The rest timer starts on its own.
4. See the proof: strength trends, weekly volume, personal records, streaks.

**The second pillar (running, live with runs logged by hand):** a running coach that takes a goal like "run a 20-minute 5K", builds a personal training plan backed by real exercise science, and adjusts the plan after every run you log. GPS recording is built but unproven on a real run. AI routes are not built. See `docs/running-coach.md`.

Every feature should help someone train consistently, beat last time, or see their progress. Social, sharing and chat support that loop. They are not the point.

**Who it's for:** anyone who trains, from their first month to their tenth year. That covers a commercial gym, a garage gym, dumbbells at home, or the road.

**Owner:** Gibson Thompson, solo founder.

**Live URLs:**
- https://forwardfitness.app is the marketing site.
- https://forwardfitness.app/train/ is the app.
- https://forwardfitness.app/onboarding.html is signup.

---

## 2. Where It's Going

### The destination is a native Apple product

- **iPhone app** on the App Store, built from this codebase with Capacitor. The iOS project is in `ios/` and compiles.
- **Apple Watch app** for logging sets and reps from the wrist, and later for tracking runs. This is the headline long-term feature.
- **Lock-screen Live Activity:** a "workout in progress" card with the current exercise, the set, and a self-ticking rest timer.
- **Apple Health:** save workouts and runs, and read runs recorded elsewhere.
- **Design bar: it should feel like Apple made it.** Calm, premium and confident, with nothing that looks templated or generated.

### Order of work

The full build order is in `docs/MASTER-CONTEXT.md` section 7. In short: fix the audit findings, first TestFlight build, photo sharing and friends feed, GPS run tracking, AI running routes, Live Activity, Apple Health and Apple Watch, public launch. One native feature per TestFlight round.

**Native architecture rule:** the phone holds the single source of truth for the in-progress workout or run. The Watch and the Live Activity are synced views with quick inputs, not separate engines.

### Mobile build gotchas

- Mobile builds run `npm run build:mobile`, which is `CAP=1 vite build`. That sets base `/` and outputs to `mobile/`. Never use `/train/` as the base there, or the assets 404.
- Inside Capacitor the app loads from `capacitor://localhost`, so relative `/api/*` calls fail. `src/apiBase.js` rewrites them to `https://forwardfitness.app/api/...` on native only. Always call APIs as plain `fetch('/api/...')` so that rewrite applies.

---

## 3. How It Works Today

### Stack

- **Frontend:** React 18 and Vite 5. Most of the app lives in one file, `src/App.jsx` (about 3,430 lines).
- **Backend:**
  - Supabase: Postgres, Auth and row-level security.
  - Vercel serverless functions in `api/`.
- **Hosting:** Vercel, with build command `vite build && cp -r site/. dist/`.
  - The static marketing site in `site/` is served at `/`.
  - The React app is served at `/train/` (Vite base `/train/`, outDir `dist/train`).
- **Native shell:** Capacitor 8.
  - Config is in `capacitor.config.ts`: appId `app.forwardfitness`, webDir `mobile`.
  - Scripts: `cap:sync`, `cap:open`.
- **AI:** the Anthropic API.
  - `api/coach.js` runs `claude-sonnet-5-5` with `claude-haiku-5-5` as a fallback, plus the server-side web search tool.
  - `api/run-plan.js` personalizes running plans with `claude-sonnet-5-5`.

### Repo map

| Path | What it is |
|---|---|
| `src/App.jsx` | Most screens, data and logic |
| `src/screens/` | FriendProfile, Leaderboard, RunDetail, Home, Food, Onboarding, LiveRun, Social, Run, Timer, ProposalCard |
| `src/data/` | Exercise library and preset plans |
| `src/lib/onboarding.js`, `nutrition.js`, `runTracker.js` | Setup rules, food targets and totals, GPS maths. Pure functions with tests |
| `src/lib/progression.js`, `src/lib/lifting.js` | Lifting goals, targets and starting estimates |
| `src/services/workouts.js`, `src/lib/workoutQueue.js`, `src/services/phoneCopy.js` | Workouts waiting to sync, and the offline copy |
| `src/lib/sets.js`, `src/lib/rest.js` | What counts as a set and what gets saved, and the rest timer. Use `workSets()` for every stat |
| `src/lib/running/` | Running engine. Pure functions with tests |
| `ios/App/Live/`, `ios/App/Shared/` | Lock screen cards. `Shared` is compiled into both the app and the `Live` extension |
| `src/services/` | Supabase calls for running, the Timer and signup |
| `src/ui/` | Theme, shared components, confirm dialog |
| `supabase/` | Migrations and the `ff-signup` edge function |
| `src/main.jsx` | React entry |
| `src/supabaseClient.js` | Supabase client (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) |
| `src/apiBase.js` | Rewrites `/api/*` to the live domain inside Capacitor |
| `src/pwaBoot.js`, `src/pwaUpdate.js` | Service worker registration plus auto-update. Loaded as a separate entry so updates still arrive if the app crashes |
| `public/sw.js`, `public/manifest.json` | PWA service worker and manifest |
| `api/coach.js` | AI lifting coach. Verifies the Supabase token, streams NDJSON (`{t:"text"\|"search"\|"sources"\|"error", v}`), and can run web searches with cited sources |
| `api/run-plan.js` | AI personalization of running plans, checked by the engine |
| `api/route.js`, `server/routes.js` | Route maker. Geoapify draws the streets, code checks every route, the AI only reads the request |
| `api/food.js` | Meal estimate from a photo or description. Never logs or stores the photo |
| `api/config.js` | Gives the onboarding page the public Supabase URL and anon key |
| `server/aiLimits.js`, `server/aiUsage.js` | Every AI limit and price, plus the check and record used by the API functions |
| `site/` | Marketing site (`index.html`, `styles.css`, `script.js`) and signup (`onboarding.html`, `onboarding.js`) |
| `vite.config.js` | Web vs mobile build switch, and a per-build ID stamped into `version.json` and `sw.js` |
| `vercel.json` | Build command, plus cache headers: no-cache on `sw.js`, `version.json` and the app shell; immutable on hashed assets |

### Screens (bottom tabs: Home, Lift, Run, Food, Progress)

Coach, notifications and Profile are in the header. Timer opens from Lift and from Profile. `Main` in `App.jsx` holds the tab, and `go(tab, intent)` opens a tab with something to do, such as starting today's workout.

- **Setup (`Onboarding`):** new accounts only, skippable. Goals in priority order, experience, equipment, training days, body details. Builds the workouts, the week and food targets. My Goals in Profile runs it again.
- **Home (`HomeTab`):** today's workout, run and food, ordered by goals, then the friends feed.
- **Food (`FoodTab`, `MealCapture`):** meals by photo, description or hand. Photos are never stored.
- **Live run (`LiveRun`):** records with the screen on. See `docs/run-tracking.md`.

- **Sign-in (`AuthScreen`):**
  - Username plus password.
  - Usernames map to synthetic emails `username@callbirdai.com` (`USERNAME_DOMAIN`). Keep that mapping intact or existing users get locked out.
  - Navy hero with an animated barbell.
- **Signup (`site/onboarding.html`):**
  - Asks for goal, experience and days per week.
  - Creates the account and drops the user into the app signed in.
  - Answers are stored in `localStorage` as `ff-onboarding`. The in-app setup starts from them, then removes them.
- **Lift (`WorkoutTab`):**
  - Weekly schedule (`WeekBoard`) with hold-and-drag reordering.
  - Today's workout, where each `ExerciseCard` shows last session's sets, a goal to beat, and quick weight and rep buttons.
  - Set logging:
    - Swipe-to-delete set rows.
    - Warmup sets, which are excluded from all stats.
    - Plate calculator (`PlateModal`).
    - Rest timer (`RestBar`).
  - Building workouts:
    - Exercise picker.
    - Split builder.
    - Preset plans (`PLANS`).
  - The in-progress workout is saved to `localStorage` (`ff-draft`) so it survives reloads.
- **Run (`RunTab`):** goal setup, plan, manual run logging, plan changes with reasons. See `docs/running-coach.md`.
- **Timer (`StopwatchTab`):** lap timer with saved history. Gibson was specific about it, so don't redesign it (`docs/MASTER-CONTEXT.md` section 4).
- **Finish and share (`WorkoutShareModal`):**
  - A share card with toggles: duration, location, address, volume, top sets, weights.
  - Nearby place picker.
  - Post to friends with a caption.
- **Progress (`ProgressTab`):**
  - **Stats:**
    - Level, plus last-30-days stats compared with the prior 30.
    - Strength trend: estimated 1-rep max per lift, using Epley `w × (1 + r/30)`.
    - Weekly volume.
    - Personal records with NEW badges.
    - Muscle balance, consistency and achievements.
- **Friends (`src/screens/Social.jsx`, `src/services/useSocial.js`):** feed, Props, comments, requests, search by username, notifications and their settings.
- **Coach (`CoachTab`):**
  - Chat with an AI coach that receives a compact summary of the user's training log (`coachContext()`).
  - It answers from an evidence-based playbook and can search the web with cited sources.
  - History is kept in `localStorage` (`ff-chat`).
- **Profile (`ProfileTab`):** stats, friends, username change, settings, sign out.

### Data model

All Forward Fitness tables live in a Supabase project shared with other apps and are prefixed `iron_`. `user_id` is **text**, compared as `auth.uid()::text`.

| Table | Purpose |
|---|---|
| `iron_workouts` | One row per workout. `date`, `exercises` (jsonb array of `{exerciseId, sets:[{weight, reps, done, warmup}]}`), `notes` |
| `iron_profiles` | Bodyweight, age, plus `settings` jsonb (schedule, splits, custom exercises, preferences) |
| `iron_public_profiles` | `username` (unique, case-insensitive) and `avatar`. Readable by any signed-in user |
| `iron_friendships` | `requester`, `addressee`, `status` (pending or accepted). Only the addressee can accept |
| `iron_posts` | Post-workout posts: `summary` jsonb, `caption`, `workout_id`. Visible to the owner and accepted friends (via the `iron_is_friend()` security-definer function) |
| `iron_post_likes`, `iron_post_comments` | Props and comments on posts |
| `iron_notifications`, `iron_notification_prefs` | In-app notifications, written only by database triggers, and what each person wants |
| `iron_blocks`, `iron_reports` | Who blocked whom, and reports of posts, comments and people. Reached only through functions |
| `iron_food_entries` | Food log. Numbers only, no photos |
| `iron_run_goals`, `iron_run_plans`, `iron_run_plan_sessions`, `iron_runs`, `iron_fitness_estimates`, `iron_plan_changes` | Running |
| `iron_stopwatch_sessions` | Timer history |
| `iron_signup_attempts` | Signup rate limiting. Server only |
| `iron_ai_usage` | AI requests with tokens and cost. Server only |
| `iron_deleted_accounts` | IDs of accounts deleted in the last two days, for the nightly sweep. Server only |
| `iron_measurements`, `iron_meals` | Unused leftovers |

Row level security is on for every `iron_` table. On `iron_friendships`, only `status` and `accepted_at` can be updated, and only by the person the request was sent to.

The exercise library is a hardcoded `EXERCISES` array (id, name, muscle group). Custom exercises are stored in `iron_profiles.settings`.

---

## 4. Where It Can Be Improved

`docs/AUDIT.md` is the ranked list, with file and line, the fix, and the size of each job. Its fix order replaces the older list that was here.

Two standing goals that aren't bugs:
- **Split `App.jsx`** into `data/`, `lib/`, `services/`, `components/` and `screens/`, preserving behavior exactly. Do it as you touch each area.
- **Make the in-progress workout a clean, syncable object** before Live Activity and Watch work, for example `{ workoutId, exercises, currentExerciseIndex, currentSetIndex, restEndsAt }`.

---

## 5. Design Direction: "Feel Like Apple"

### App

- **Layout:** roomy and calm. Use fewer borders and boxes, and let spacing and type hierarchy do the work.
- **Numbers:** big, confident numbers for the stats that matter.
- **Color:** one accent color, used sparingly.
- **Depth:** restrained shadows. Spring-based transitions and native-feeling sheets. Haptics in the native build.
- **Type:** the system stack (`-apple-system`, SF Pro). SF Rounded may work for numbers.
- **Charts:** minimal and clean, in the spirit of Apple Health and Fitness.
- **Speed:** logging stays fast. Premium never means more taps.

### Marketing site

- Copy should be plain, specific and confident, with no hype and no buzzwords.
- **Never fabricate testimonials, reviews, user counts or ratings.**

### Standing rules (Gibson's, apply everywhere)

- **Title Case** for headlines and titles. Never ALL CAPS, except the "ACTIVE WORKOUT" heading, which Gibson asked for.
- **Never use the em-dash character** in copy or UI. Use commas, periods or parentheses.
- **No typographic orphans, ever.** The app sets `text-wrap: balance` for everything in `index.html`. Prefer copy short enough to fit one line, and button labels that never wrap.
- **Balanced grids:** never leave one item alone on a row. Use even counts, or span the leftover item full width on purpose.
- **Custom dropdowns only.** Never a native `<select>`. Reuse the app's `Dropdown` component.
- **Numeric settings** (days, percentages, amounts, paces) are typed number inputs, not dropdowns that list every value. Dropdowns are only for small fixed choices.
- **Choice buttons** must make sense on their own, in Title Case, with enough context.
- **Condense side by side** instead of long vertical stacks when content doesn't need full width.
- Never use the words "tackle" or "guru".
- Every screen gets loading, empty and error states, not just the happy path.

---

## 6. Forward Fitness Pro (planned, not built)

[docs/PRO-PLAN.md](docs/PRO-PLAN.md) is the only source for pricing, subscriptions and ads. Read it before touching any of them. What has to change in the code is in `docs/AUDIT.md` section 7.

- **Don't build payments** until Gibson says so.
- **AI limits are built.** Every number is in `server/aiLimits.js`. Any new AI feature must call `beginAi()` from `server/aiUsage.js` before spending anything, and `finish()` after.

---

## 7. Other Ideas on File (not committed)

- **3D exercise demos:** an anatomical figure with the worked muscles highlighted.
  - The candidate source is the open-source `blwsk/exercise-animations` repo, but it has no license yet. Ask the author for MIT or CC0 before any commercial use.
  - The plan is to pre-render GIF or WebP clips per exercise and ship them as media.
- Integration with Gibson's separate life-planning app (Align) for nutrition.
- A smart-glasses rep-counting heads-up display.

---

## 8. How to Work With Gibson

- **Repo:** github.com/gibsonthompson/forward-fitness. GitHub is the source of truth. Pull before you start and never build on a stale copy.
- **Commits and pushes:** Claude commits and pushes to `main` once the work is tested. Gibson asked for this on December 24, 2026. Don't hand him git commands. A push deploys to the live site, so run the tests and a build first, then check the live site after. One concern per commit.
- **Questions:** don't ask about small product choices. Pick the sensible option and say what you picked.
- **Database:** run database changes directly through Supabase migrations. Check what already exists first, then report what ran. Don't hand him SQL to run himself, and don't ask permission for routine repo or database work.
- **Explanations:** keep them plain and short. Describe the outcome, not an implementation walkthrough.
- **URLs:** write the full domain, for example https://forwardfitness.app/train/, never just `/train/`.
- **Completeness:** be thorough. Trace every feature end to end (storage, display, actual use by whatever consumes it, edge cases, loading, empty and error states). No half-wired features.
- **Testing order:** front-load everything buildable before any live test, then test in one clean pass.
- **Secrets:** never print, hardcode, commit or log them. Supabase keys and the Anthropic key live only in Vercel environment variables.
- **Existing data:** never break existing users' data. Any change to the `iron_workouts.exercises` shape needs a migration path.
- **Keep both deploys working:** the site at `/` and the app at `/train/`. Don't remove the build-ID stamp in `vite.config.js` or the no-cache headers in `vercel.json`; installed PWAs depend on them to update.
