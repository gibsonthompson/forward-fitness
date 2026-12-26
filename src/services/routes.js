// The route maker: asks the server for routes and keeps saved ones on this phone.
import { supabase } from '../supabaseClient'
import { readLocal, writeLocal } from '../lib/localData'
import { startLocation } from './location'

let ready = null
/** False until the server has a routing service, so nobody sees a button that can't work. */
export async function routesReady() {
  if (ready) return true
  try { const r = await fetch('/api/route'); ready = r.ok && (await r.json()).ready === true } catch (e) { return false }
  return ready
}

/** Where they are now: the first good fix, or the best one after 8 seconds. */
export function whereAmI() {
  return new Promise((resolve, reject) => {
    let best = null, over = false, gps = null
    const end = (fn, v) => { if (over) return; over = true; clearTimeout(soon); clearTimeout(late); if (gps) gps.stop(); fn(v) }
    const soon = setTimeout(() => { if (best && best.acc <= 200) end(resolve, best) }, 8000)
    const late = setTimeout(() => (best ? end(resolve, best) : end(reject, new Error("Your phone can't find a GPS signal here. Move somewhere with open sky."))), 20000)
    gps = startLocation({
      after: Date.now() - 5000, // not a new run, so an unfinished one keeps its points
      onError: (p) => end(reject, new Error(p.message)),
      onPoints: (list) => { for (const p of list) if (!best || p.acc < best.acc) best = p; if (best.acc <= 30) end(resolve, best) },
    })
    if (over) gps.stop()
  })
}

export async function askForRoutes(body) {
  const { data } = await supabase.auth.getSession()
  let res
  try {
    res = await fetch('/api/route', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ((data.session && data.session.access_token) || '') }, body: JSON.stringify(body) })
  } catch (e) { throw new Error('No connection. Check your internet and try again.') }
  let out = {}
  try { out = await res.json() } catch (e) { /* not JSON */ }
  if (!res.ok) throw new Error(out.error || 'Routes are unavailable right now. Try again in a moment.')
  return out
}

const KEY = 'ff-routes'
export const savedRoutes = (userId) => readLocal(KEY, userId, [])
export function saveRoute(userId, r) {
  const list = [{ ...r, id: String(Date.now()), savedAt: Date.now() }, ...savedRoutes(userId).filter((x) => x.route !== r.route)].slice(0, 20)
  writeLocal(KEY, userId, list)
  return list
}
export function forgetRoute(userId, id) {
  const list = savedRoutes(userId).filter((x) => x.id !== id)
  writeLocal(KEY, userId, list)
  return list
}
