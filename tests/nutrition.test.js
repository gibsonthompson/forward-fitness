import { describe, it, expect, vi } from 'vitest'
import { foodTargets, proteinFor, totals, scaleItem, cleanEstimate, dailyTotals, mealForHour } from '../src/lib/nutrition.js'
import { estimateFood } from '../api/food.js'

const man = { sex: 'male', age: 30, heightIn: 70, weightLb: 180, sessions: 4 }

describe('food targets', () => {
  it('matches Mifflin-St Jeor by hand', () => {
    // 81.65 kg, 177.8 cm: 816.5 + 1111.25 - 150 + 5 = 1782.7, times 1.5
    expect(foodTargets(man).maintenance).toBe(2650)
    expect(foodTargets(man).mode).toBe('maintain')
  })
  it('follows whichever goal comes first', () => {
    const cut = foodTargets({ ...man, goals: ['fatloss', 'muscle'] }), bulk = foodTargets({ ...man, goals: ['run', 'muscle', 'fatloss'] })
    expect(cut.calories).toBeLessThan(cut.maintenance)
    expect(bulk.calories).toBeGreaterThan(bulk.maintenance)
    expect(cut.proteinG).toBe(165)
  })
  it('never cuts for minors or low weights, and never goes below resting needs', () => {
    const goals = ['fatloss']
    expect(foodTargets({ ...man, age: 16, goals }).mode).toBe('maintain')
    expect(foodTargets({ ...man, weightLb: 125, goals }).mode).toBe('maintain')
    for (const sex of ['male', 'female', 'unsaid']) for (const weightLb of [120, 160, 220, 320]) for (const heightIn of [58, 64, 70]) for (const age of [18, 45, 75]) {
      const t = foodTargets({ sex, age, heightIn, weightLb, sessions: 0, goals })
      expect(t.calories).toBeGreaterThanOrEqual(sex === 'female' ? 1200 : 1450)
      expect(Math.abs(t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9 - t.calories)).toBeLessThan(45)
      expect(t.carbsG).toBeGreaterThan(0)
    }
  })
  it('returns null for missing or impossible answers', () => {
    expect(foodTargets({ ...man, age: '' })).toBe(null)
    expect(foodTargets({ ...man, heightIn: 7 })).toBe(null)
    expect(proteinFor(180)).toBe(145)
  })
})

describe('food entries', () => {
  it('adds up, scales and groups by day', () => {
    const a = { date: '2026-12-24', calories: 200, protein_g: '10.5', carbs_g: 20, fat_g: 5 }, b = { ...a, date: '2026-12-25' }
    expect(totals([a, b])).toEqual({ calories: 400, protein: 21, carbs: 40, fat: 10 })
    expect(scaleItem({ name: 'x', calories: 101, protein_g: 10, carbs_g: 1, fat_g: 3 }, 0.5)).toEqual({ name: 'x', calories: 51, protein_g: 5, carbs_g: 0.5, fat_g: 1.5 })
    expect(dailyTotals([b, a, a]).map((d) => [d.date, d.calories])).toEqual([['2026-12-24', 400], ['2026-12-25', 200]])
    expect([8, 12, 16, 19, 23].map(mealForHour)).toEqual(['breakfast', 'lunch', 'snack', 'dinner', 'snack'])
  })
  it('makes AI output safe', () => {
    expect(cleanEstimate({ items: [] })).toBe(null)
    const e = cleanEstimate({ name: 'Eggs \u2014 Toast', confidence: 'sure', items: [{ name: 'Eggs', portion: '2', calories: -4, protein_g: 'NaN', carbs_g: 9999, fat_g: 10.26 }, { calories: 5 }] })
    expect(e.items).toEqual([{ name: 'Eggs', portion: '2', calories: 0, protein_g: 0, carbs_g: 800, fat_g: 10.3 }])
    expect(e.name).toBe('Eggs , Toast'); expect(e.confidence).toBe('low')
  })
})

describe('AI meal estimate', () => {
  const reply = (o, stop = 'end_turn') => ({ model: 'claude-sonnet-5-6', stop_reason: stop, usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: JSON.stringify(o) }] })
  const client = (m) => ({ beta: { messages: { create: vi.fn(async () => m) } } })
  const meal = { is_food: true, name: 'Eggs', confidence: 'high', note: '', items: [{ name: 'Eggs', portion: '2 large', calories: 143, protein_g: 12.6, carbs_g: 0.7, fat_g: 9.5 }] }

  it('sends the photo and description, and reports usage', async () => {
    const c = client(reply(meal)); const used = []
    const out = await estimateFood({ image: '/9j/abc', text: '2 eggs' }, c, (e) => used.push(...e))
    expect(out.items[0].calories).toBe(143)
    const req = c.beta.messages.create.mock.calls[0][0]
    expect(req.messages[0].content.map((x) => x.type)).toEqual(['image', 'text'])
    expect(req.output_config.format.schema.additionalProperties).toBe(false)
    expect(used[0].model).toBe('claude-sonnet-5-6')
  })
  it('says so when there is no food', async () => {
    expect(await estimateFood({ image: '/9j/abc' }, client(reply({ ...meal, is_food: false, items: [] })))).toBe(null)
  })
  it('does not trust a refused, cut off or malformed answer', async () => {
    for (const stop of ['refusal', 'max_tokens', 'schema_enforcement_failed']) await expect(estimateFood({ text: 'x' }, client(reply(meal, stop)))).rejects.toThrow(stop)
  })
})
