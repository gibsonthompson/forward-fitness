// Turns the setup answers into workouts, a week and an order for the Home screen.
import { PLANS, newSplitId } from '../data/plans'
import { findEx } from '../data/exercises'
import { defaultTarget } from './lifting'

export const GOALS = [
  { id: 'muscle', label: 'Build Muscle', sub: 'More size and shape', area: 'lift' },
  { id: 'strength', label: 'Get Stronger', sub: 'Lift heavier over time', area: 'lift' },
  { id: 'fatloss', label: 'Lose Fat', sub: 'Get leaner, keep muscle', area: 'food' },
  { id: 'run', label: 'Run Better', sub: 'Go farther or faster', area: 'run' },
  { id: 'eat', label: 'Eat Better', sub: 'More protein, fewer guesses', area: 'food' },
  { id: 'consistent', label: 'Stay Consistent', sub: 'Show up every week', area: 'lift' },
]
export const goalLabel = (id) => (GOALS.find((g) => g.id === id) || {}).label || ''

const HEAVY = ['bench', 'incline-bench', 'squat', 'deadlift', 'barbell-row', 'ohp', 'rdl', 'hip-thrust']

// What to do instead when the gear isn't there. null means leave it out.
const SWAPS = {
  barbell: {
    'db-bench': 'bench', 'cable-fly': null, 'db-shoulder-press': 'ohp', 'lateral-raise': null, 'lateral-cable-raise': null, 'rear-delt-fly': null, 'face-pull': null,
    'lat-pulldown': 'pullup', 'cable-row': 'barbell-row', 'db-row': 'barbell-row', 'leg-press': 'squat', 'leg-ext': 'bulgarian-split-squat', 'leg-curl': 'rdl',
    'rope-curl': 'barbell-curl', 'hammer-curl': 'barbell-curl', 'tricep-bar-pushdown': 'skull-crusher', 'rope-pushdown': 'skull-crusher',
  },
  dumbbells: {
    'incline-bench': 'db-bench', bench: 'db-bench', 'cable-fly': 'db-fly', ohp: 'db-shoulder-press', 'lateral-cable-raise': 'lateral-raise', 'face-pull': 'rear-delt-fly',
    'barbell-row': 'db-row', pullup: 'db-row', 'lat-pulldown': 'db-row', 'cable-row': 'db-row', deadlift: 'db-rdl', rdl: 'db-rdl', 'hip-thrust': 'db-rdl',
    squat: 'goblet-squat', 'leg-press': 'bulgarian-split-squat', 'leg-ext': 'goblet-squat', 'leg-curl': 'db-rdl',
    'barbell-curl': 'db-curl', 'rope-curl': 'hammer-curl', 'tricep-bar-pushdown': 'overhead-ext', 'rope-pushdown': 'overhead-ext', 'skull-crusher': 'overhead-ext',
  },
}

export function swapExercises(ids, equipment) {
  const map = SWAPS[equipment]
  const out = []
  for (const id of ids) {
    const to = map && id in map ? map[id] : id
    if (to && !out.includes(to)) out.push(to)
  }
  return out
}

const plan = (id) => PLANS.find((p) => p.id === id)

/** The program for this many lifting days. Each muscle gets trained about twice a week. */
export function pickPlan(days) {
  if (days <= 3) return { name: 'Full Body', days: plan('plan-fb').days.slice(0, Math.max(1, days)) }
  if (days === 4) return { name: 'Upper / Lower', days: plan('plan-ul').days }
  if (days === 5) return { name: 'Push / Pull / Legs + Upper / Lower', days: plan('plan-ppl').days.concat(plan('plan-ul').days.slice(0, 2)) }
  return { name: 'Push / Pull / Legs', days: plan('plan-ppl').days }
}

/**
 * liftDays: weekday numbers, Monday is 0.
 * Returns { name, splits, schedule }, or null when they don't want to lift.
 */
export function buildProgram({ liftDays, equipment, goals = [], level }) {
  const days = Array.from(new Set(liftDays || [])).filter((d) => d >= 0 && d <= 6).sort((a, b) => a - b)
  if (!days.length) return null
  const p = pickPlan(days.length)
  const heavy = goals.find((g) => g === 'strength' || g === 'muscle') === 'strength' && level !== 'new'
  const splits = p.days.map((d) => {
    const exercises = swapExercises(d.exercises, equipment)
    const targets = {}
    // Strength comes from heavier sets of fewer reps on the big lifts. New lifters build the skill first.
    if (heavy) exercises.filter((id) => HEAVY.includes(id)).forEach((id) => { targets[id] = { sets: 4, repLow: 4, repHigh: 6 } })
    // Two hard sets are plenty in the first months, and the workout stays short.
    if (level === 'new') exercises.forEach((id) => { targets[id] = Object.assign({}, defaultTarget(findEx(id)), { sets: 2 }) })
    return { id: newSplitId(), name: d.name, exercises, targets }
  })
  const schedule = Array(7).fill('rest')
  days.forEach((d, i) => { schedule[d] = splits[i % splits.length].id })
  return { name: p.name, splits, schedule }
}

/** Order of the Home cards: what they said matters most comes first. */
export function homeOrder(goals) {
  const order = []
  for (const g of goals || []) {
    const area = (GOALS.find((x) => x.id === g) || {}).area
    if (area && !order.includes(area)) order.push(area)
  }
  for (const a of ['lift', 'run', 'food']) if (!order.includes(a)) order.push(a)
  return order
}

/** Answers someone already gave on the website signup, in this app's terms. */
export function fromWebsite(raw) {
  const o = raw || {}
  const goal = { muscle: 'muscle', strength: 'strength', consistency: 'consistent' }[o.goal]
  const days = { 3: [0, 2, 4], 4: [0, 1, 3, 4], 5: [0, 1, 2, 3, 4], 6: [0, 1, 2, 3, 4, 5] }[o.days]
  return { goals: goal ? [goal] : [], level: ['new', 'some', 'experienced'].includes(o.level) ? o.level : null, liftDays: days || null }
}

/** New people see setup once. Anyone with their own workouts or history already has a setup. */
export function needsOnboarding({ profile, workouts }) {
  return !profile.onboardedAt && !(workouts || []).length && !(profile.activeSplits || []).length
}
