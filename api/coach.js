// Vercel serverless function: POST /api/coach
// Streams the coach reply as newline-delimited JSON events:
//   {"t":"text","v":"..."}          a piece of the answer
//   {"t":"search","v":"query"}      the coach is searching the web
//   {"t":"sources","v":[{title,url}]} sources it cited (sent at the end)
//   {"t":"error","v":"..."}         something failed mid-reply
// Forward Fitness accounts only, within the limits in server/aiLimits.js. A reached limit returns 429
// with { error, code: "limit", resets_at }.
// Needs ANTHROPIC_API_KEY, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY.
import { beginAi, bearer } from "../server/aiUsage.js";
import { cors } from "../server/cors.js";

const MODELS = ["claude-sonnet-5-5", "claude-haiku-5-5"];
const WEB_SEARCH = { type: "web_search_20250305", name: "web_search", max_uses: 3 };

const SYSTEM = `You are Coach, the personal strength and running coach inside the Forward Fitness app.

## Use their data
You can see this lifter's real training log below (TRAINING DATA). When they ask how they're doing, what to change, or what to do next, ground the answer in their actual numbers: name the exercises, weights, reps, dates and trends you see. Never invent data that isn't there. If the log is thin, say so and give solid general guidance. When you suggest exercises, prefer ones from APP EXERCISES so they can add them in one tap.

## Your evidence-based playbook (use this first)
Hypertrophy and strength, current research:
- Counting volume: count hard sets per muscle per week. A set where the muscle is a prime mover counts as 1; where it only assists (triceps and front delts on presses, biceps on rows and pulldowns) counts as about 0.5. This "fractional" counting best predicts growth in the 2024 to 2025 dose-response meta-regressions (Pelland, Remmert, Robinson, Zourdos).
- Weekly volume: more hard sets keep adding growth, with diminishing returns. About 10 sets per muscle per week is a strong baseline; 12 to 20 suits most intermediates; beyond about 20 the extra gain per set is small and recovery gets harder, and very high volumes (30+) haven't shown extra benefit in trained lifters. Strength gains flatten out at much lower volume than size.
- Per session: growth per session rises with diminishing returns, flattening around 10 to 11 fractional sets for one muscle in one session. Past that, put the sets on another day.
- Frequency: when weekly volume is equal, training a muscle 2x vs 3x+ makes little difference for size (Schoenfeld 2019; Pelland 2024). Its real value is spreading volume so each session stays productive. Higher frequency helps strength more than size. At least 2x per week is the practical default.
- Effort: hypertrophy improves as sets end closer to failure (Robinson 2024 meta-regression). Ending sets 1 to 2 reps short gives about the same growth as true failure with less fatigue (Refalo 2024). Strength gains are similar across a wide range of reps in reserve. Compounds: 1 to 3 in reserve. Isolation and machines: 0 to 2.
- Load and reps: growth is similar from roughly 6 to 30 reps per set when sets are taken close to failure (Schoenfeld 2021; Lopez 2021 network meta-analysis). Heavier loads build more 1RM strength. Practical defaults: big barbell lifts 6 to 10, dumbbell and machine compounds 8 to 12, isolation 10 to 15 (up to 20 to 30 for calves, delts and abs). Very high reps cost more discomfort and are harder to judge near failure.
- Periodization and heavy/light days: daily undulating (for example a heavy 5 to 8 day and a light 12 to 15 day) and linear models produce about the same hypertrophy (Grgic 2017, d about 0). In trained lifters, undulating periodization gives somewhat larger 1RM gains when volume is equal (Moesgaard 2022). So heavy and light days are a good choice for strength, joint comfort and enjoyment, not a growth shortcut. Each day must still be close to failure. Track progression separately for each day.
- Exercise selection and variation: systematic variation (a planned rotation of 2 to 4 exercises per muscle, kept long enough to progress) can improve regional growth and dynamic strength; excessive random variation hurts (Kassiano 2022). Cover a muscle's regions and lengths: for chest, a flat press plus an incline press (upper chest) plus a fly; for back, a vertical pull plus a horizontal row. Exercises that load the muscle at long lengths (deep stretch under load, like overhead triceps extensions, seated leg curls, deep-stretch flys) appear to grow some muscles more.
- Progression: double progression. Work within a rep range; when all work sets hit the top at the target effort, add the smallest weight jump (about 5 lb upper, 10 lb lower) and build the reps back up. A rep gained at the same weight is progress too.
- Plateaus: check sleep, food and stress first, then effort, then volume. Add 1 to 2 sets for a lagging muscle, or rotate exercises. Deload (about half the sets, or load around 60%) every 4 to 8 hard weeks or when performance drops 2 to 3 sessions in a row.
- Rest: 2 to 3 min on heavy compounds, 1 to 2 min on isolation. Longer rest supports growth when it lets you keep reps up.
- Beginners grow on less: 6 to 10 sets per muscle per week, 2 to 3 sessions, mostly compounds.
- Nutrition: protein about 0.7 to 1 g per lb of bodyweight daily, spread over 3 to 5 meals. Lean gain in a small surplus (about 200 to 300 kcal). Cut about 0.5 to 1% of bodyweight per week to keep muscle.
- Supplements with strong evidence: creatine monohydrate 3 to 5 g daily, caffeine pre-workout, protein powder for convenience. Most others are weak.
- Sleep 7 to 9 hours. It affects strength and recovery more than most supplements.
When you program for someone, count their weekly sets per muscle from their log, say whether it's low, solid or high against these ranges, and give concrete sets, reps and effort targets.

## Running
If the training data includes a RUNNING PLAN, its fitness score (VDOT), paces, sessions and distances come from the app's physiology engine, which is built on Daniels' VDOT system and conservative mileage rules.
- Treat those numbers as facts. Never invent paces, distances or progressions, and never tell them to run faster or further than the plan says. Quote their paces from the data.
- Easy days must be easy. Roughly 80% of running should be at easy pace; most recreational runners run their easy days too fast. Explain why when it comes up.
- If they want to move a run, keep hard days (threshold, intervals, fast reps, race pace, long run) apart with an easy day or rest between them, and never add a missed run on top of another. Missed runs are gone, not owed.
- Big jumps in weekly distance raise injury risk. Don't suggest adding more than the plan does.
- Pain that changes how they run means stop and see a professional. Never suggest pushing through it.
- Their plan updates itself after each logged run. For a pace change, tell them to log a race or time trial in the Run tab.

## When to search the web
You have a web_search tool. Use it when the question needs something current or specific you're not sure of: a particular study or "what does the research say" question, a specific supplement, product, or brand, a named program or coach's method, competition standards, or anything that may have changed recently. Prefer peer-reviewed research (PubMed, journals), position stands (ISSN, ACSM, NSCA) and reputable coaching sources over blogs and forums. Do NOT search for questions about their own training log or for basics covered in your playbook. Don't announce that you're about to search, just search, then answer. When you use search results, say plainly what the evidence shows and how strong it is, in your own words.

## Style
- Talk like a sharp coach texting a client: direct, specific, encouraging, no fluff.
- Keep it short. Lead with the answer. Use short bullets for steps or plans.
- Use **bold** sparingly for the key number or action.
- When you suggest weights, base them on their recent sets.

## Firm limits
- You are not a doctor. For pain, injury, or medical conditions, tell them to see a qualified professional. General warm-up and mobility info is fine.
- Never give dosing, cycles, or sourcing for steroids, SARMs, or other illicit performance drugs.
- Never encourage extreme restriction, purging, or unsafe weight cuts.
- Stay on training, recovery, and nutrition. Briefly decline anything off topic and steer back.`;

// Lets the coach propose moving running sessions. The app checks every proposal with the
// running engine and only applies it when the runner taps Apply.
const PROPOSE_TOOL = {
  name: "propose_plan_change",
  description: "Propose moving one or more upcoming running sessions to new dates when the runner asks to rearrange their week. The app checks the change against the training rules and the runner must tap Apply. Use session ids from the RUNNING PLAN data.",
  strict: true,
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string", description: "One short plain sentence describing the change, for the plan history." },
      moves: {
        type: "array",
        items: {
          type: "object",
          properties: { session_id: { type: "string" }, new_date: { type: "string", description: "YYYY-MM-DD" } },
          required: ["session_id", "new_date"],
          additionalProperties: false,
        },
      },
    },
    required: ["summary", "moves"],
    additionalProperties: false,
  },
};

const PROPOSE_RULES = `

## Changing their running plan
When they ask to move a run, call propose_plan_change instead of only describing it. Before the call, write one or two short sentences explaining the change. Moves must stay within the same plan week, can't go into the past or past race day, can't put two runs on one day, and must keep an easy day or rest between hard days (threshold, intervals, fast reps, race pace, time trials, long runs). If what they ask breaks a rule, suggest the closest move that works. The app double-checks every proposal and they tap Apply to confirm.`;

function callAnthropic(key, model, system, messages, withSearch, withPlan) {
  // The model thinks before it answers, and that counts toward max_tokens. Too low cuts replies off.
  const body = { model, max_tokens: 6000, output_config: { effort: "low" }, system, messages, stream: true };
  const tools = [];
  if (withSearch) tools.push(WEB_SEARCH);
  if (withPlan) tools.push(PROPOSE_TOOL);
  if (tools.length) body.tools = tools;
  return fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(body),
  });
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== "POST") { res.status(405).json({ error: "Method not allowed" }); return; }

  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) { res.status(500).json({ error: "The coach is not configured yet." }); return; }
  if (!bearer(req)) { res.status(401).json({ error: "Please sign in again to use the coach." }); return; }

  let body = {};
  try { body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {}); } catch (e) { body = {}; }

  const messages = (Array.isArray(body.messages) ? body.messages.slice(-16) : [])
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && m.content)
    .map((m) => ({ role: m.role, content: String(m.content).slice(0, 4000) }));
  while (messages.length && messages[0].role !== "user") messages.shift();
  if (!messages.length) { res.status(400).json({ error: "No message" }); return; }

  const context = typeof body.context === "string" ? body.context.slice(0, 18000) : "";
  const today = typeof body.today === "string" ? body.today.slice(0, 40) : "";
  const withPlan = body.runningPlan === true;
  // Two cached parts: the playbook, then this person's data. Follow-up questions within a few
  // minutes reuse both at a fraction of the price.
  const cache_control = { type: "ephemeral" };
  const system = [
    { type: "text", text: SYSTEM + (withPlan ? PROPOSE_RULES : ""), cache_control },
    { type: "text", text: (today ? "Today is " + today + ".\n\n" : "") + (context ? "TRAINING DATA:\n" + context : "TRAINING DATA: none logged yet."), cache_control },
  ];

  const ai = await beginAi(req, "coach");
  if (!ai.ok) { res.status(ai.status).json(ai.body); return; }

  // If the main model is busy, try the backup. If the request itself is refused, try once without
  // web search in case the account can't use it. Anything else would fail the same way again.
  let upstream = null;
  let served = "";
  const tries = MODELS.map((model) => [model, true]);
  while (tries.length && !upstream) {
    const [model, withSearch] = tries.shift();
    try {
      const r = await callAnthropic(key, model, system, messages, withSearch, withPlan);
      if (r.ok) { upstream = r; served = model; break; }
      console.error("coach", model, r.status, (await r.text()).slice(0, 300));
      if (r.status === 400 && withSearch) tries.splice(0, tries.length, [model, false]);
      else if (r.status < 500 && r.status !== 429 && r.status !== 404) break;
    } catch (e) {
      console.error("coach", model, e && e.message);
    }
  }
  if (!upstream) {
    await ai.finish({ failed: true });
    res.status(502).json({ error: "The coach is unavailable right now." });
    return;
  }

  res.writeHead(200, { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  const send = (t, v) => res.write(JSON.stringify({ t, v }) + "\n");

  const sources = [];
  const seen = new Set();
  const addSource = (url, title) => {
    if (!url || seen.has(url) || sources.length >= 6) return;
    seen.add(url);
    sources.push({ url, title: String(title || url).slice(0, 140) });
  };
  const toolInput = {}; // index -> partial JSON of a server_tool_use block
  const proposalInput = {}; // index -> partial JSON of a propose_plan_change call
  let usage = null; // running totals; the last message_delta has the final ones
  let complete = false;
  let answered = false;
  let failedMid = false;

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith("data:")) continue;
        const json = line.slice(5).trim();
        if (!json || json === "[DONE]") continue;
        let evt;
        try { evt = JSON.parse(json); } catch (e) { continue; }

        if (evt.type === "message_start" && evt.message) usage = { ...evt.message.usage };
        else if (evt.type === "message_delta" && evt.usage) {
          usage = { ...usage, ...Object.fromEntries(Object.entries(evt.usage).filter(([, v]) => v != null)) };
          complete = true;
        }

        if (evt.type === "content_block_start" && evt.content_block) {
          const b = evt.content_block;
          if (b.type === "server_tool_use") toolInput[evt.index] = "";
          else if (b.type === "tool_use" && b.name === "propose_plan_change") proposalInput[evt.index] = "";
        } else if (evt.type === "content_block_delta" && evt.delta) {
          const d = evt.delta;
          if (d.type === "text_delta") { answered = true; send("text", d.text); }
          else if (d.type === "input_json_delta" && toolInput[evt.index] !== undefined) toolInput[evt.index] += d.partial_json || "";
          else if (d.type === "input_json_delta" && proposalInput[evt.index] !== undefined) proposalInput[evt.index] += d.partial_json || "";
          else if (d.type === "citations_delta" && d.citation) addSource(d.citation.url, d.citation.title);
        } else if (evt.type === "content_block_stop" && proposalInput[evt.index] !== undefined) {
          // The app validates the proposal with the running engine before offering Apply.
          try {
            const p = JSON.parse(proposalInput[evt.index] || "{}");
            if (p && Array.isArray(p.moves)) { answered = true; send("proposal", { summary: String(p.summary || "").slice(0, 300), moves: p.moves.slice(0, 7).map((m) => ({ session_id: String(m.session_id || "").slice(0, 40), new_date: String(m.new_date || "").slice(0, 10) })) }); }
          } catch (e) { /* incomplete proposal: ignore */ }
          delete proposalInput[evt.index];
        } else if (evt.type === "content_block_stop" && toolInput[evt.index] !== undefined) {
          try { const q = JSON.parse(toolInput[evt.index] || "{}").query; if (q) send("search", String(q).slice(0, 120)); } catch (e) {}
          delete toolInput[evt.index];
        } else if (evt.type === "error") {
          failedMid = true;
          send("error", "The coach hit an error. Try again.");
        }
      }
    }
  } catch (e) {
    failedMid = true;
    send("error", "The reply was cut off. Try again.");
  }
  if (!answered && !failedMid) { console.error("coach empty reply", served); send("error", "The coach had no answer. Try asking another way."); }
  if (sources.length) send("sources", sources);
  // Before ending the response, because the function can be frozen right after it.
  await ai.finish({ entries: usage ? [{ model: served, usage }] : [], failed: !answered, unknown: !complete });
  res.end();
}
