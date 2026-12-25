# Forward Fitness Pro: The Paid Plan

**Status:** planned, not built. **Price:** $9.99 a month, or $59.99 a year.

Gibson's first idea was $10 a month for the timer, the AI route runner and the AI coach. This keeps the price, the coach and the routes, and makes one change: **the timer stays free.**

## What people are really paying for

At $9.99 this can't be sold as a workout logger. US prices as of late 2026:

| App | Monthly | Yearly |
|---|---|---|
| Hevy Pro (lifting) | $2.99 | $23.99 |
| Strong PRO (lifting) | $4.99 | $29.99 |
| **Forward Fitness Pro** | **$9.99** | **$59.99** |
| Strava (running and cycling) | $11.99 | $79.99 |

Hevy also has a free plan with unlimited workout logging. So the pitch is: **"One Coach For Your Lifting And Your Running."** Lifting apps don't plan your runs, and running apps don't know what you squatted yesterday. A coach that sees both is worth more than a logger.

## Free vs Pro

| | Free | Pro |
|---|---|---|
| Meal estimates from a photo or description | 10 a month | 20 a day |
| Workout logging, full history, custom exercises | Yes | Yes |
| Weight and rep goals to beat | Yes | Yes |
| Timer with laps and history | Yes | Yes |
| Friends, feed, photo sharing | Yes | Yes |
| Records, streaks, basic progress | Yes | Yes |
| GPS run recording | Yes | Yes |
| AI coach | 5 messages a month | Full access, with a fair use limit |
| Running plan for a goal | First week shown | Full plan that adjusts after every run |
| AI running routes | 1 to try | Full access, with a fair use limit |
| Weekly coach report on your growth | No | Yes |
| Advanced trends (lifting and running together) | No | Yes |

**Why the timer is free:** every iPhone already has a stopwatch with laps, so nobody pays for one, and a locked timer makes the app feel cheap. It costs nothing to run. A Pro version could come later, with saved interval programs and trends over time.

**Why logging, history and sharing are free:** logging is the habit that brings people back. Every shared photo is free marketing. Never hold someone's own workout history hostage.

**Why the coach leads:** it's the hardest part to copy, and it gets better the longer someone logs. The **weekly coach report** matters most: what improved, what stalled, and what to do next week. A chat box only has value when someone thinks of a question. The report shows up on its own and gives people a reason to stay subscribed.

## Don't charge $9.99 on day one

Pro isn't worth $9.99 until these work:
1. AI coach confirmed live, including personalized running plans.
2. GPS run tracking.
3. AI routes.
4. Weekly coach report.

Until then, let testers use everything free. Watch which features people come back to before setting the final split.

## What each subscriber is worth

Estimates before tax, refunds and fixed costs:

| | Monthly $9.99 | Yearly $59.99 |
|---|---|---|
| Through Apple at 15% | About $8.49 | About $50.99 ($4.25 a month) |
| Through Stripe on the web | About $9.33 | About $57.53 ($4.79 a month) |

The Stripe row assumes 2.9% plus 30 cents, and 0.7% for subscription billing. Confirm the rates on Gibson's account.

**The AI is the cost that can hurt.** Estimated from the current code and Sonnet 5.5 prices ($2 in and $10 out per million tokens):
- Normal coach message: about 2 cents.
- Message that searches the web: about 6 cents.
- Someone sending 20 messages a day could cost $12 or more a month, which is **more than they pay**.

**So "unlimited" is not allowed.** Rules:
- Target **$2 or less of AI cost per subscriber per month.** That still leaves money on the yearly plan.
- Track real cost per user, not only message counts.
- Send simple questions to the cheaper model (Haiku 5.5) and reuse the cached playbook. Check answer quality before switching.
- Only search the web when the question needs it.
- Set a monthly spending limit on the Anthropic account as a last line of defense.
- When someone hits the limit, say so plainly and give the reset date. Logging never stops working.

## Apple and Stripe: how they fit together

**One Pro membership, two places to buy it.**

1. **iPhone app: Apple in-app purchase.** Apple requires it for digital features sold in the app. Apple handles the card, sales tax and refunds.
2. **Website and web app: Stripe Checkout.** Same price and same features.
3. **RevenueCat connects both.** It supports Capacitor, Apple and Stripe, and tells the app "this person has Pro" no matter where they paid. It's free up to $2,500 a month in tracked revenue, then 1% of all of it.

Someone who pays on the web gets Pro in the iPhone app by signing in to the same account. Apple allows that as long as Pro is also sold in the app.

**Apply for Apple's Small Business Program before the first sale.** It lowers Apple's cut from 30% to 15% for developers earning up to $1 million a year. It isn't automatic. The Account Holder has to enroll.

**Don't build an in-app "pay on our website" button at launch.** US apps can link out to a website, and Apple collects nothing on those sales right now. But that is being fought at the Supreme Court, with arguments set for January 11, 2027, and Apple wants a fee. At 15%, the most it saves is about 84 cents a month per subscriber, while adding steps to checkout. Launch with Apple's button and look again after the ruling. Rules outside the US are different.

**Stripe setup:** keep Forward Fitness apart from Gibson's other businesses, with its own Stripe account under Rocket Solutions LLC. Customers should see "FORWARD FITNESS" on their card statement. With Stripe, sales tax is Gibson's responsibility, so ask an accountant and look at Stripe Tax.

## Ads

The earlier plan was ads for free users and Pro to remove them. **Recommendation: no ads at launch.** A small audience earns very little from ads. Ads also cheapen an app meant to feel like Apple made it, add tracking and privacy work, and break the site's "No ads" promise. Free users are worth more as people who share and invite friends. Look at ads again only with a large free audience.

## The website has to change first

https://forwardfitness.app currently says the coach is free, with "No subscription, no ads and no card to start." Before Pro launches:
- Update that wording and add a simple pricing section.
- Tell existing users before anything they use now moves to Pro.
- Give accounts created before launch a free Pro period. They signed up under the old promise.

## The upgrade screen

- **7 day free trial** on the yearly plan. Yearly is selected first and shown as "$5.00 a month, billed $59.99 yearly", with the full price easy to see.
- Shown at the moment it's useful: on the sixth coach question, after the first week of a running plan, or on the second route. Never on first open, and never in the middle of a workout.
- The button opens the purchase directly. No extra pages.
- Must include: price, renewal terms, Restore Purchases, Terms and Privacy Policy links.
- "Manage Subscription" opens the right place, Apple or Stripe.

## Build notes for Claude Code

- **The server decides who has Pro.** Add an `iron_entitlements` table that users can read but only the server can write. Never trust the app or `iron_profiles.settings`, because users can edit their own settings.
- Check Pro and the usage limits inside `api/coach.js`, `api/run-plan.js` and the routes endpoint, not only on screen.
- Add an `iron_ai_usage` table with user, feature, model, tokens and cost. Users can't write to it.
- Use the Supabase user id as the RevenueCat customer id. Never let a purchase attach to a signed-out user.
- Verify every payment webhook, and handle the same event arriving twice.
- Handle: trial, active, payment problem with a grace period, canceled but still paid up, expired, refunded, and paid in both places.
- Before checkout, check for an active plan so nobody pays twice.
- **Deleting an account does not cancel an Apple subscription.** Say so, and link to where it's canceled. Cancel Stripe subscriptions automatically.
- If the payment service is down, keep the last known status for a short time. Never lock a paying user out of their workout.
- Put free limits in one config file so they can change without an app update.
- Purchases in TestFlight are test purchases, so no real money moves.
- Give Gibson a simple admin view: subscribers, trials, cancellations, income, and AI cost per user.

## Setup steps for Gibson, when this phase starts

1. App Store Connect: accept the Paid Apps agreement, then add bank and tax details.
2. Enroll in the Small Business Program.
3. Create the monthly and yearly subscriptions.
4. Create a RevenueCat account.
5. Create the Forward Fitness Stripe account.

Give him click-by-click steps for each one.

## Numbers to watch

- Free users who start a trial, and trials that become paid.
- Subscribers still paying after months 1, 3 and 12.
- AI cost per subscriber. Act if the average goes above $2 a month.
- Which feature people used right before upgrading.

## Decisions for Gibson

1. Timer stays free (recommended), or part of Pro?
2. No ads at launch (recommended), or ads for free users?
3. $59.99 a year (recommended), or something higher like $69.99?

Until he answers, build with the recommended choices and keep all three easy to change.
