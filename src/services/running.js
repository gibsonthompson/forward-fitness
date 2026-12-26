// Supabase reads and writes for the running coach. All decisions come from src/lib/running;
// this file only loads state and persists what the engine decided.
import { supabase } from '../supabaseClient'
import { saveCopy, readCopy } from './phoneCopy'
import { signedIn, withTimeout } from './signedIn'
import { newId } from '../lib/newId'
import {
  buildPlan, trainingPaces, evaluateRun, impliedVdot, decideVdotUpdate, assessMissed, vdotFromRace,
  builderOptions, planningLevel, planToRows, checkMoves, weekdayIndex, planAdjustments, repaceSessions, rebuildStartVolume,
  addDays, daysBetween, RUN_TYPES,
} from '../lib/running'

export { planningLevel }

export function todayStr() {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

function check(res) {
  if (res.error) throw res.error
  return res.data
}

/** Everything the Run tab needs. Returns { goal, plan, sessions, runs, estimates, changes }. */
export async function loadRunning() {
  await signedIn()
  const goal = check(await supabase.from('iron_run_goals').select('*').eq('status', 'active').order('created_at', { ascending: false }).limit(1))[0] || null
  const runs = check(await supabase.from('iron_runs').select('*').order('date', { ascending: false }).order('created_at', { ascending: false }).limit(400))
  const estimates = check(await supabase.from('iron_fitness_estimates').select('*').order('date', { ascending: true }).order('created_at', { ascending: true }).limit(200))
  if (!goal) return { goal: null, plan: null, sessions: [], runs, estimates, changes: [] }
  const plan = check(await supabase.from('iron_run_plans').select('*').eq('goal_id', goal.id).eq('active', true).limit(1))[0] || null
  if (!plan) return { goal, plan: null, sessions: [], runs, estimates, changes: [] }
  const [sessions, changes] = await Promise.all([
    supabase.from('iron_run_plan_sessions').select('*').eq('plan_id', plan.id).order('date', { ascending: true }),
    supabase.from('iron_plan_changes').select('*').eq('plan_id', plan.id).order('created_at', { ascending: false }).limit(40),
  ])
  return { goal, plan, sessions: check(sessions), runs, estimates, changes: check(changes) }
}

/**
 * The same, or the copy kept on this phone when the connection is slow or gone. That one has offline: true.
 * onLate(state): runs if the real one turns up after the copy was given.
 */
export async function loadRunningOrCopy(userId, onLate) {
  const real = loadRunning().then((state) => { saveCopy('running', userId, state); return state })
  try { return await withTimeout(real, 2500) } catch (e) { /* slow or gone */ }
  const copy = await readCopy('running', userId)
  if (!copy) return real
  real.then((state) => onLate && onLate(state), () => {})
  return Object.assign({}, copy, { offline: true })
}

function buildFor(goal, { vdot, startWeeklyM, today }) {
  const { cal, opts } = builderOptions(goal, { vdot, startWeeklyM, today })
  return { cal, plan: buildPlan(opts) }
}

function phasesJson(plan, cal) {
  return { start: cal.start, weeks: plan.weeks.map((w, i) => ({ week: i + 1, phase: w.phase, recovery: !!w.recovery, volumeM: w.volumeM })) }
}

/** Save everything one action changes, together or not at all (iron_run_save in the database). */
async function commit(change) {
  return check(await supabase.rpc('iron_run_save', { p: change }))
}
const STALE = 'Your plan changed on another device. Try again.'
const versionOf = (plan) => ({ plan_id: plan.id, version: plan.version || 1 })

/**
 * Create a goal and its first plan. If it can't be saved, the goal before it stays as it was.
 * input = { distanceM, targetTimeS, goalDate, vdot, vdotSource, assessment, setup }
 */
export async function createGoalAndPlan(input) {
  const today = todayStr()
  const goal = { id: newId(), distance_m: input.distanceM, target_time_s: input.targetTimeS, goal_date: input.goalDate, setup: input.setup }
  const planId = newId()
  const { cal, plan } = buildFor(goal, { vdot: input.vdot, startWeeklyM: input.setup.weeklyM || 0, today })
  await commit({
    end_goals: 'replaced',
    goal,
    plan: { id: planId, goal_id: goal.id, phases: phasesJson(plan, cal), current_vdot: input.vdot, paces: plan.paces },
    sessions: planToRows(plan, { start: cal.start, fromDate: today, vdot: input.vdot, goalDistanceM: Number(goal.distance_m) }).map((r) => Object.assign({ plan_id: planId }, r)),
    estimate: { vdot: input.vdot, source: input.vdotSource, date: today },
    changes: [{ plan_id: planId, kind: 'created', reason: 'Your plan was built from your goal, your current fitness and the days you can run.' }],
  })
  return goal
}

/** What changes when every planned session from today on is rebuilt with new fitness or volume. */
function rebuilt({ goal, plan, sessions }, { vdot, startWeeklyM, kind, reason, ranToday }) {
  const today = todayStr()
  const doneToday = ranToday || sessions.some((s) => s.date === today && s.status === 'done')
  const from = doneToday ? addDays(today, 1) : today
  const built = buildFor(goal, { vdot, startWeeklyM, today })
  return {
    clear: { plan_id: plan.id, from },
    sessions: planToRows(built.plan, { start: built.cal.start, fromDate: from, vdot, goalDistanceM: Number(goal.distance_m) }).map((r) => Object.assign({ plan_id: plan.id }, r)),
    plan_update: { id: plan.id, current_vdot: vdot, paces: built.plan.paces, phases: phasesJson(built.plan, built.cal) },
    changes: [{ plan_id: plan.id, kind, reason }],
  }
}

/** Rebuild after time away, using the engine's missed-training rules. */
export async function adjustAfterGap(state, daysAway) {
  const m = assessMissed(daysAway)
  const plannedWeek = state.sessions.filter((s) => s.date >= addDays(todayStr(), -7) && s.date < todayStr() && RUN_TYPES.has(s.type)).reduce((t, s) => t + Number(s.distance_m || 0), 0)
  const start = rebuildStartVolume(state.runs, todayStr(), m.volumeFactor, plannedWeek * m.volumeFactor)
  const saved = await commit(Object.assign({ expect: versionOf(state.plan) }, rebuilt(state, { vdot: Number(state.plan.current_vdot), startWeeklyM: start, kind: 'missed-' + m.action, reason: m.reason })))
  if (saved === 'stale') throw new Error(STALE)
  return m
}

function runRow(run) {
  return {
    date: run.date, distance_m: run.distanceM, duration_s: run.durationS, source: run.source || 'manual',
    route: run.route || null, splits: run.splits || null, moving_s: run.source && run.source !== 'manual' ? run.durationS : null, elevation_gain_m: run.climbM == null ? null : run.climbM,
    started_at: run.startedAt ? new Date(run.startedAt).toISOString() : null, health_id: run.healthId || null, avg_hr: run.avgHr || null, device: run.device || null,
  }
}

/** Add a run from Apple Health to the log without asking the coach to react. False when it's already there. */
export async function addHealthRun(run) {
  const res = await supabase.from('iron_runs').insert(runRow(run))
  if (res.error && res.error.code === '23505') return false
  check(res)
  return true
}

/**
 * Log a run and apply everything the engine decides.
 * run = { id?, date, distanceM, durationS, rpe, pain, notes, workPaceSPerKm?, isRace? }
 * Trying again with the same id never saves a run twice.
 * Returns { actions, adjustments } so the UI can show what changed and why.
 */
export async function logRun(state, run, sessionId) {
  const id = run.id || newId()
  // A copy from the phone may be days old, so read the real one before deciding anything.
  let now = state.offline ? await loadRunning() : state
  let r = runChanges(now, run, sessionId, id)
  let saved = await commit(r.change)
  if (saved === 'stale') { // the plan changed since it was read, on another device or by the coach
    now = await loadRunning()
    r = runChanges(now, run, sessionId, id)
    saved = await commit(r.change)
    if (saved === 'stale') throw new Error(STALE)
  }
  return r.result
}

/** Everything one run changes, worked out before anything is saved. Returns { change, result }. */
export function runChanges(state, run, sessionId, id) {
  const { plan, goal } = state
  const session = sessionId ? state.sessions.find((s) => s.id === sessionId) || state.sessions.find((s) => s.date === run.date && s.status === 'planned' && RUN_TYPES.has(s.type)) || null : null
  const row = Object.assign({ id }, runRow(run), {
    rpe: run.rpe, pain: run.pain, notes: run.notes || null, work_pace_s_per_km: run.workPaceSPerKm || null, plan_session_id: session ? session.id : null,
  })
  const change = { run: row }
  const updates = session ? [{ id: session.id, status: 'done' }] : []
  if (!plan) return { change, result: { actions: [], adjustments: [], run: row } }
  change.expect = versionOf(plan)
  change.plan_update = { id: plan.id } // counts as a new version, so nothing older can overwrite it

  const vdot = Number(plan.current_vdot)
  const paces = plan.paces && plan.paces.easy ? plan.paces : trainingPaces(vdot)
  const since = addDays(run.date, -14)
  const recentHardFlags = state.changes.filter((c) => c.kind === 'much-harder' && c.created_at.slice(0, 10) >= since).length
  const sessionForEngine = session ? { type: session.type, work: session.structure?.work } : null
  const { actions, signal } = evaluateRun({
    session: sessionForEngine,
    run: { distanceM: run.distanceM, durationS: run.durationS, rpe: run.rpe, pain: run.pain, workPaceSPerKm: run.workPaceSPerKm, isRace: run.isRace },
    vdot, paces, recentHardFlags,
  })
  const asChange = (a) => ({ plan_id: plan.id, kind: a.type, reason: a.reason })
  let told = actions.filter((a) => a.type !== 'none') // what the runner is told

  // A race or time trial resets fitness directly and re-plans the remaining weeks.
  const recompute = actions.find((a) => a.type === 'recompute-vdot')
  if (recompute) {
    change.estimate = { vdot: recompute.newVdot, source: run.isRace || session?.type === 'race' ? 'race' : 'time-trial', date: run.date }
    const plannedWeek = state.sessions.filter((s) => s.date > addDays(run.date, -7) && s.date <= run.date && RUN_TYPES.has(s.type) && s.type !== 'race').reduce((t, s) => t + Number(s.distance_m || 0), 0)
    const start = rebuildStartVolume(state.runs, run.date, 1, plannedWeek)
    change.changes = told.map(asChange)
    if (goal && daysBetween(todayStr(), goal.goal_date) >= 0) {
      const next = rebuilt(state, { vdot: recompute.newVdot, startWeeklyM: start, kind: 'replan', reason: 'Your remaining weeks were rebuilt around your new fitness.', ranToday: !!session && session.date === todayStr() })
      Object.assign(change, next, { changes: change.changes.concat(next.changes) })
    }
    change.session_updates = updates
    return { change, result: { actions: told, adjustments: [], run: row, newVdot: recompute.newVdot } }
  }

  // A strong quality session is a fitness signal. Two consistent signals raise paces.
  let newVdot = null, nowPaces = paces
  if (signal) {
    row.implied_vdot = signal.impliedVdot
    const signals = state.runs.filter((r) => r.implied_vdot != null).map((r) => ({ date: r.date, impliedVdot: Number(r.implied_vdot) }))
    signals.push({ date: run.date, impliedVdot: signal.impliedVdot })
    const up = decideVdotUpdate(vdot, signals, todayStr())
    if (up) {
      newVdot = up.newVdot
      nowPaces = trainingPaces(newVdot)
      change.plan_update = { id: plan.id, current_vdot: newVdot, paces: nowPaces }
      change.estimate = { vdot: newVdot, source: 'inferred', date: run.date }
      const future = state.sessions.filter((s) => s.date > run.date && !(session && s.id === session.id))
      for (const u of repaceSessions(future, nowPaces, newVdot, Number(goal.distance_m))) updates.push(Object.assign({ id: u.id }, u.patch))
      // The new paces replace the "one more session" message.
      told = told.filter((a) => a.type !== 'vdot-signal').concat([{ type: 'paces-up', reason: up.reason }])
    }
  }
  change.changes = told.map(asChange)

  // Session changes: rest days, swaps and holds.
  const upcoming = state.sessions.filter((s) => s.date > run.date && s.status === 'planned' && !(session && s.id === session.id))
  const weekVolumeM = [row].concat(state.runs).filter((r) => r.date > addDays(run.date, -7) && r.date <= run.date).reduce((t, r) => t + Number(r.distance_m || 0), 0)
  const adjustments = planAdjustments(actions, upcoming, { runDate: run.date, weekVolumeM })
  // A hard run swapped for an easy one gets the easy pace too.
  for (const a of adjustments) updates.push(Object.assign({ id: a.id }, a.patch.type === 'easy' ? { target_pace: nowPaces.easy } : null, a.patch))
  change.session_updates = updates
  return { change, result: { actions: told, adjustments, run: row, newVdot } }
}

/** Remove a run. The session it counted for is planned again. */
export async function deleteRun(id) {
  await commit({ delete_run: id })
}

/** status: 'completed' or 'abandoned'. */
export async function endGoal(status) {
  await commit({ end_goals: status })
}

/** VDOT from what the user knows about their running today. */
export function vdotFromAssessment(a) {
  if (a.kind === 'race') return { vdot: vdotFromRace(a.distanceM, a.timeS), source: 'race' }
  if (a.kind === 'easy') {
    // A comfortable run sits inside E pace. Assume the fast end so the estimate errs low.
    return { vdot: Math.max(20, impliedVdot(a.timeS / (a.distanceM / 1000), 0.74)), source: 'inferred' }
  }
  // Brand new: a deliberately cautious guess (about a 39:30 5K). Run-walk comes first, and the
  // week 4 time trial replaces this with a real reading.
  return { vdot: 22, source: 'setup' }
}

/** A compact summary of the running plan for the AI coach. Engine numbers only. */
export function runningCoachContext(state) {
  if (!state || !state.goal || !state.plan) {
    return state && state.runs && state.runs.length ? 'No active running goal. ' + state.runs.length + ' runs logged.' : ''
  }
  const { goal, plan, sessions, runs, changes } = state
  const u = (goal.setup && goal.setup.units) || 'km'
  const f = u === 'mi' ? 1 / 1.609344 : 1
  const km = (m) => (Number(m) / 1000 * f).toFixed(1) + ' ' + u
  const pace = (r) => (r ? clock(r.fast / f) + ' to ' + clock(r.slow / f) + ' /' + u : '')
  const today = todayStr()
  const lines = []
  lines.push('Goal: ' + km(goal.distance_m) + ' race in ' + clock(Number(goal.target_time_s)) + ' on ' + goal.goal_date + ' (' + daysBetween(today, goal.goal_date) + ' days away).')
  lines.push('Current fitness (VDOT): ' + Number(plan.current_vdot).toFixed(1) + '. Run days per week: ' + (goal.setup.days || '?') + '. Experience: ' + (goal.setup.level || '?') + (goal.setup.injury === 'recent' ? ', coming back from injury' : '') + '.')
  const p = plan.paces || {}
  lines.push('Training paces: easy ' + pace(p.easy) + '; marathon ' + pace(p.marathon) + '; threshold ' + pace(p.threshold) + '; interval ' + pace(p.interval) + '; repetition ' + pace(p.repetition) + '.')
  const planStart = (goal.setup && goal.setup.planStart) || (plan.phases && plan.phases.start) || today
  const upcoming = sessions.filter((s) => s.date >= addDays(today, -1) && s.date <= addDays(today, 14))
  if (upcoming.length) {
    lines.push('Plan weeks start on ' + ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][weekdayIndex(planStart)] + 's. Sessions for the next two weeks (id in brackets):')
    lines.push(upcoming.map((s) => '[' + s.id.slice(0, 8) + '] ' + s.date + ' ' + s.type + (s.distance_m ? ' ' + km(s.distance_m) : '') + (s.status !== 'planned' ? ' (' + s.status + ')' : '')).join('; '))
  }
  const recent = runs.slice(0, 10)
  if (recent.length) lines.push('Recent runs, newest first: ' + recent.map((r) => r.date + ' ' + km(r.distance_m) + ' in ' + clock(Number(r.duration_s)) + (r.rpe != null ? ' effort ' + Number(r.rpe) : '') + (r.pain && r.pain !== 'none' ? ' pain ' + r.pain : '') + (r.notes ? ' "' + String(r.notes).slice(0, 80) + '"' : '')).join('; '))
  const ch = changes.slice(0, 5)
  if (ch.length) lines.push('Recent plan changes: ' + ch.map((c) => c.created_at.slice(0, 10) + ' ' + c.reason).join(' | '))
  return lines.join('\n').slice(0, 4000)
}

function clock(totalS) {
  const s = Math.round(totalS)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + sec : m + ':' + sec
}

/**
 * Ask the AI coach to personalize a freshly built plan (api/run-plan.js). Runs in the background
 * after setup. Only applies while the plan is untouched (version 1), so it never overwrites
 * adjustments made after logged runs. Returns { note } when it did, { limit } with a message when the
 * runner is out of AI use for now, or null when the code-built plan stays (not configured, timed
 * out, or no valid proposal).
 */
export async function personalizePlan() {
  const state = await loadRunning()
  const { goal, plan } = state
  if (!goal || !plan || (plan.version || 1) !== 1 || (plan.phases && plan.phases.source === 'ai')) return null
  const sess = await supabase.auth.getSession()
  const token = sess && sess.data && sess.data.session ? sess.data.session.access_token : ''
  const today = todayStr()
  let out
  try {
    const res = await fetch('/api/run-plan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({
        goal: { distance_m: goal.distance_m, target_time_s: goal.target_time_s, goal_date: goal.goal_date, setup: goal.setup },
        vdot: Number(plan.current_vdot),
        startWeeklyM: (goal.setup && goal.setup.weeklyM) || 0,
        today,
      }),
    })
    if (!res.ok) return null
    out = await res.json()
  } catch (e) {
    return null
  }
  if (out && out.reason === 'limit') return { limit: out.message }
  if (!out || out.source !== 'ai' || !Array.isArray(out.weeks)) return null

  const { cal } = builderOptions(goal, { vdot: Number(plan.current_vdot), startWeeklyM: 0, today })
  const doneToday = state.sessions.some((s) => s.date === today && s.status === 'done')
  const fromDate = doneToday ? addDays(today, 1) : today
  const aiPlan = { weeks: out.weeks, paces: out.paces }
  const rows = planToRows(aiPlan, { start: cal.start, fromDate, vdot: Number(plan.current_vdot), goalDistanceM: Number(goal.distance_m) })
  const note = out.note || 'Your coach personalized your plan.'
  const saved = await commit({
    expect: versionOf(plan), // the runner may have changed the plan while the coach was working
    clear: { plan_id: plan.id, from: fromDate },
    sessions: rows.map((r) => Object.assign({ plan_id: plan.id }, r)),
    plan_update: { id: plan.id, phases: Object.assign(phasesJson(aiPlan, cal), { source: 'ai' }) },
    changes: [{ plan_id: plan.id, kind: 'personalized', reason: note }],
  })
  if (saved === 'stale') return null
  return { note }
}

/** Exercises for the running plan's strength days: heavy lower body plus some plyometrics. */
export const RUNNER_STRENGTH = ['squat', 'rdl', 'bulgarian-split-squat', 'calf-raise', 'box-jump']

/** Today's planned strength session from the active running plan, or null. */
export async function todayRunnerStrength(date) {
  const plans = check(await supabase.from('iron_run_plans').select('id').eq('active', true).limit(1))
  if (!plans.length) return null
  const rows = check(await supabase.from('iron_run_plan_sessions').select('id,date,status').eq('plan_id', plans[0].id).eq('type', 'strength').eq('date', date).limit(1))
  return rows[0] || null
}

/** Mark the running plan's strength session on a date as done (after a lifting workout is saved). */
export async function markRunnerStrengthDone(date) {
  const s = await todayRunnerStrength(date)
  if (s && s.status !== 'done') check(await supabase.from('iron_run_plan_sessions').update({ status: 'done' }).eq('id', s.id))
}

/**
 * Check a coach proposal to move sessions. moves use the short ids the coach sees in its context.
 * Returns { ok, errors, preview, moves } with full session ids.
 */
export function checkProposal(state, proposal) {
  if (!state || !state.goal || !state.plan) return { ok: false, errors: ['You have no active running plan.'], preview: [], moves: [] }
  const today = todayStr()
  const planStart = (state.goal.setup && state.goal.setup.planStart) || (state.plan.phases && state.plan.phases.start) || today
  const moves = (proposal.moves || []).map((m) => {
    const s = state.sessions.find((x) => x.id.startsWith(String(m.session_id || '').slice(0, 8)) && String(m.session_id || '').length >= 6)
    return { id: s ? s.id : String(m.session_id || ''), toDate: String(m.new_date || '') }
  })
  const r = checkMoves(state.sessions, moves, { today, goalDate: state.goal.goal_date, planStart })
  return Object.assign({ moves }, r)
}

/** Apply a checked coach proposal and record why in the plan history. */
export async function applyProposal(proposal) {
  const state = await loadRunning()
  const r = checkProposal(state, proposal)
  if (!r.ok) return r
  await commit({
    plan_update: { id: state.plan.id },
    session_updates: r.moves.map((m) => ({ id: m.id, date: m.toDate })),
    changes: [{ plan_id: state.plan.id, kind: 'moved', reason: 'Moved at your request: ' + String(proposal.summary || 'your coach rearranged this week.').slice(0, 300) }],
  })
  return r
}
