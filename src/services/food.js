// Food log reads and writes, and the AI meal estimate.
import { supabase } from '../supabaseClient'
import { dayStr, shiftDate } from '../lib/dates'
import { dailyTotals } from '../lib/nutrition'

const COLS = 'id,date,meal,name,items,calories,protein_g,carbs_g,fat_g,source,created_at'
function check(res) {
  if (res.error) throw res.error
  return res.data
}

/** Everything from `from` to today, newest first. */
export async function loadFood(from) {
  return check(await supabase.from('iron_food_entries').select(COLS).gte('date', from).order('date', { ascending: false }).order('created_at', { ascending: false }).limit(500))
}
export async function addFood(entry) {
  return check(await supabase.from('iron_food_entries').insert(entry).select(COLS).single())
}
export async function updateFood(id, patch) {
  return check(await supabase.from('iron_food_entries').update(patch).eq('id', id).select(COLS).single())
}
export async function deleteFood(id) {
  check(await supabase.from('iron_food_entries').delete().eq('id', id))
}

/** Shrinks a photo to about 200 KB. Redrawing it also strips the location saved inside. */
export async function photoToJpeg(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error("That photo couldn't be opened."))
      im.src = url
    })
    const scale = Math.min(1, 1024 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(img.width * scale)); c.height = Math.max(1, Math.round(img.height * scale))
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.8)
  } finally { URL.revokeObjectURL(url) }
}

/** Ask the AI. image is a data URL. Returns an estimate, or null when it saw no food. Throws a readable message. */
export async function estimateMeal({ image, text }, signal) {
  const sess = await supabase.auth.getSession()
  const token = sess.data && sess.data.session ? sess.data.session.access_token : ''
  let res
  try {
    res = await fetch('/api/food', {
      method: 'POST', signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ image: image ? image.split(',')[1] : undefined, text: text || undefined }),
    })
  } catch (e) {
    if (e && e.name === 'AbortError') throw e
    throw new Error('No connection. Try again, or enter it yourself.')
  }
  let out = {}
  try { out = await res.json() } catch (e) { /* not JSON */ }
  if (!res.ok) throw new Error(out.error || "Couldn't estimate that one. Try again, or enter it yourself.")
  return out.estimate || null
}

/** Short food summary for the Coach. */
export async function foodCoachContext(profile) {
  const today = dayStr()
  const days = dailyTotals(await loadFood(shiftDate(today, -7)))
  const lines = []
  if (profile.calorieTarget || profile.proteinTarget) lines.push('Food targets: ' + [profile.calorieTarget && profile.calorieTarget + ' calories', profile.proteinTarget && profile.proteinTarget + ' g protein'].filter(Boolean).join(', ') + ' a day.')
  if (days.length) lines.push('Food logged (AI estimates, days may be incomplete): ' + days.map((d) => d.date + (d.date === today ? ' so far' : '') + ' ' + d.calories + ' cal, ' + d.protein + ' g protein').join('; ') + '.')
  return lines.join('\n')
}
