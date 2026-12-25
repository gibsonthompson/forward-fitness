// Food targets and totals. Estimates for healthy adults, not medical advice.
//
// Resting energy: Mifflin-St Jeor (Mifflin et al. 1990, Am J Clin Nutr 51:241).
// Protein: gains level off around 1.6 g/kg a day (Morton et al. 2018, Br J Sports Med 52:376).
// We use 1.8, and 2.0 while losing fat to help keep muscle.

const LB_PER_KG = 2.2046226
const CM_PER_IN = 2.54
const roundTo = (v, n) => Math.round(v / n) * n
const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']

export function mealForHour(h) {
  if (h >= 4 && h < 11) return 'breakfast'
  if (h >= 11 && h < 15) return 'lunch'
  if (h >= 17 && h < 22) return 'dinner'
  return 'snack'
}

/** Protein in grams from bodyweight alone, for people who skip the other questions. */
export function proteinFor(weightLb, goals = []) {
  return roundTo((Number(weightLb) / LB_PER_KG) * (goals.includes('fatloss') ? 2 : 1.8), 5)
}

/**
 * Daily targets, or null when something needed is missing or not believable.
 * sex: 'male', 'female' or 'unsaid'. sessions: lifting days plus running days a week.
 */
export function foodTargets({ sex, age, heightIn, weightLb, sessions = 3, goals = [] }) {
  const a = Number(age), h = Number(heightIn), w = Number(weightLb)
  if (!(a >= 13 && a <= 100) || !(h >= 48 && h <= 90) || !(w >= 70 && w <= 700)) return null
  const kg = w / LB_PER_KG, cm = h * CM_PER_IN
  const bmi = kg / (cm / 100) ** 2
  const base = 10 * kg + 6.25 * cm - 5 * a + (sex === 'male' ? 5 : sex === 'female' ? -161 : -78)
  const activity = sessions <= 0 ? 1.3 : sessions <= 2 ? 1.4 : sessions <= 4 ? 1.5 : sessions <= 7 ? 1.6 : 1.7
  const maintenance = base * activity

  // Whichever of the two comes first in their goals decides the direction.
  const dir = goals.find((g) => g === 'fatloss' || g === 'muscle')
  let mode = 'maintain'
  let note = 'Enough to fuel your training and hold your weight.'
  let calories = maintenance
  // No calorie cut for anyone under 18 or already at a low weight.
  if (dir === 'fatloss' && a >= 18 && bmi >= 20) {
    mode = 'lose'
    const floor = sex === 'female' ? 1200 : 1500
    calories = Math.max(maintenance * 0.82, floor, base) // never below resting needs
    note = 'A modest cut, about 18% under what you burn, with extra protein to help keep muscle.'
  } else if (dir === 'fatloss') {
    note = a < 18 ? "We don't set a calorie cut for anyone under 18. This is enough to grow and train." : "Your weight is already on the low side, so this holds it steady instead of cutting."
  } else if (dir === 'muscle') {
    mode = 'gain'
    calories = maintenance * 1.08
    note = 'A small surplus, about 8% over what you burn, to support building muscle.'
  }
  calories = roundTo(calories, 50)
  const proteinG = Math.min(proteinFor(w, mode === 'lose' ? ['fatloss'] : []), roundTo((calories * 0.35) / 4, 5))
  const fatG = roundTo((calories * 0.28) / 9, 5)
  const carbsG = Math.max(0, roundTo((calories - proteinG * 4 - fatG * 9) / 4, 5))
  return { calories, proteinG, carbsG, fatG, maintenance: roundTo(maintenance, 50), mode, note }
}

export function totals(list) {
  const t = { calories: 0, protein: 0, carbs: 0, fat: 0 }
  for (const e of list || []) {
    t.calories += Number(e.calories) || 0
    t.protein += Number(e.protein_g) || 0
    t.carbs += Number(e.carbs_g) || 0
    t.fat += Number(e.fat_g) || 0
  }
  return { calories: Math.round(t.calories), protein: Math.round(t.protein), carbs: Math.round(t.carbs), fat: Math.round(t.fat) }
}

/** Change the portion of one item. factor 0.5 is half of the original estimate. */
export function scaleItem(it, factor) {
  return Object.assign({}, it, { calories: Math.round(it.calories * factor), protein_g: r1(it.protein_g * factor), carbs_g: r1(it.carbs_g * factor), fat_g: r1(it.fat_g * factor) })
}

const num = (v, max) => Math.min(max, Math.max(0, Number(v) || 0))
const words = (v, max) => String(v || '').replace(/\u2014/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max)

/** Turn whatever the AI returned into a safe estimate. Returns null when there's no food in it. */
export function cleanEstimate(raw) {
  const items = (raw && Array.isArray(raw.items) ? raw.items : []).slice(0, 15).map((it) => ({
    name: words(it && it.name, 60),
    portion: words(it && it.portion, 60),
    calories: Math.round(num(it && it.calories, 5000)),
    protein_g: r1(num(it && it.protein_g, 500)),
    carbs_g: r1(num(it && it.carbs_g, 800)),
    fat_g: r1(num(it && it.fat_g, 500)),
  })).filter((it) => it.name)
  if (!items.length) return null
  return {
    name: words(raw.name, 80) || items.map((i) => i.name).slice(0, 3).join(', '),
    confidence: ['high', 'medium', 'low'].includes(raw.confidence) ? raw.confidence : 'low',
    note: words(raw.note, 200),
    items,
  }
}

/** Average of the days that have food logged, for the Coach and the weekly chart. */
export function dailyTotals(entries) {
  const by = {}
  for (const e of entries || []) (by[e.date] = by[e.date] || []).push(e)
  return Object.keys(by).sort().map((date) => Object.assign({ date }, totals(by[date])))
}
