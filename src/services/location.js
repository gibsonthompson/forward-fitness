// Where GPS points come from. The iPhone app uses its own recorder, which keeps going with the phone
// locked (ios/App/App/RunLocationPlugin.swift). Browsers use the web one, which stops when it locks.
import { Capacitor, registerPlugin } from '@capacitor/core'
import { elapsedS } from '../lib/runTracker'

const RunLocation = registerPlugin('RunLocation')
/** Build 2 and older of the iPhone app don't have the recorder, so check for it. */
export const RECORDS_WHEN_LOCKED = Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('RunLocation')

const MESSAGES = {
  denied: Capacitor.isNativePlatform()
    ? 'Location is off for ForwardFit. Open Settings, then Apps, ForwardFit, Location, and choose While Using the App.'
    : 'Location is blocked for this site. Allow it in your browser settings, then try again.',
  imprecise: 'ForwardFit only has your rough location. Open Settings, then Apps, ForwardFit, Location, and turn on Precise Location.',
  unavailable: "Your phone can't find a GPS signal here. Move somewhere with open sky.",
}
const problem = (kind) => ({ kind, message: MESSAGES[kind] })

/**
 * after: time of the last point already counted, or null for a new run.
 * onPoints([{ lat, lon, t, acc }]) in time order, onError({ kind, message }).
 * Returns:
 *   ready            promise of { continued }. True when the phone was still recording this run.
 *   setRecording(on, voice, track, units) on while the run clock is going. voice: say each mile or km.
 *   flush()          resolves once every point so far has been handed over
 *   stop()
 */
export function startLocation({ after = null, onPoints, onError }) {
  return RECORDS_WHEN_LOCKED ? startNative(after, onPoints, onError) : startWeb(onPoints, onError)
}

/** What the phone needs to carry on counting from here, so it can speak while the page is asleep. */
const tally = (t) => {
  const p = t.points[t.points.length - 1]
  return { unitM: t.unitM, from: t.resumedAt || t.startedAt, distanceM: t.distanceM, movingS: t.movingS, splits: t.splits, splitStartS: t.splitStartS, breakNext: !!t.breakNext, last: p ? [p.t, p.lat, p.lon] : [] }
}
/** Spoken by the page, in browsers only. The iPhone app speaks from Swift, so it works with the phone locked. */
export function say(text) {
  if (typeof window === 'undefined' || RECORDS_WHEN_LOCKED || !window.speechSynthesis) return
  try { const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; window.speechSynthesis.speak(u) } catch (e) { /* no voice on this device */ }
}

function startWeb(onPoints, onError) {
  const none = { ready: Promise.resolve({ continued: false }), setRecording() {}, flush: () => Promise.resolve(), stop() {} }
  if (typeof navigator === 'undefined' || !navigator.geolocation) { onError(problem('unavailable')); return none }
  const id = navigator.geolocation.watchPosition(
    (p) => onPoints([{ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, alt: p.coords.altitude, altAcc: p.coords.altitudeAccuracy, t: p.timestamp }]),
    (e) => { if (e.code !== 3) onError(problem(e.code === 1 ? 'denied' : 'unavailable')) },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  )
  return Object.assign(none, { stop: () => navigator.geolocation.clearWatch(id) })
}

function startNative(after, onPoints, onError) {
  let last = after || 0, stopped = false, pulling = null, again = false

  // One request at a time, always for everything newer than the last point seen, so nothing is skipped or out of order.
  function pull() {
    if (pulling) { again = true; return pulling }
    pulling = (async () => {
      do {
        again = false
        const { points } = await RunLocation.pull({ after: last })
        if (stopped || !points.length) continue
        last = points[points.length - 1][0]
        onPoints(points.map(([t, lat, lon, acc, alt]) => (alt == null ? { t, lat, lon, acc } : { t, lat, lon, acc, alt, altAcc: 0 })))
      } while (again && !stopped)
    })().catch((e) => console.warn('location', e)).finally(() => { pulling = null })
    return pulling
  }

  const onVisible = () => { if (document.visibilityState === 'visible') pull() }
  document.addEventListener('visibilitychange', onVisible)
  const listeners = [
    RunLocation.addListener('points', pull),
    RunLocation.addListener('problem', (e) => { if (!stopped) onError(problem(MESSAGES[e.kind] ? e.kind : 'unavailable')) }),
  ]
  const ready = RunLocation.start(after ? { after } : {})
    .then(async (r) => { await pull(); return { continued: !!r.continued } })
    .catch((e) => { console.warn('location', e); if (!stopped) onError(problem('unavailable')); return { continued: false } })

  return {
    ready,
    setRecording: (on, voice, track, units) => {
      const card = track ? { unit: units, clockStart: track.startedAt + track.pausedMs, elapsedS: elapsedS(track, Date.now()), distanceM: track.distanceM, movingS: track.movingS } : null
      RunLocation.setRecording({ on, voice: !!voice, track: on && track ? tally(track) : null, card }).catch((e) => console.warn('location', e))
    },
    // Never hold up the Finish button for long.
    flush: () => Promise.race([ready.then(pull), new Promise((r) => setTimeout(r, 4000))]),
    stop() {
      stopped = true
      document.removeEventListener('visibilitychange', onVisible)
      listeners.forEach((l) => l.then((h) => h.remove()).catch(() => {}))
      RunLocation.stop().catch(() => {})
    },
  }
}

/** Deletes the phone's own copy of the route, once the run is saved or thrown away. */
export function forgetPoints() {
  if (RECORDS_WHEN_LOCKED) RunLocation.clear().catch(() => {})
}

/** Keeps the screen on during a run. Returns a function that lets it sleep again. */
export function keepAwake() {
  if (RECORDS_WHEN_LOCKED) return () => {} // locking is fine there, and saves battery
  let lock = null, done = false
  const get = async () => {
    if (done || document.visibilityState !== 'visible' || !navigator.wakeLock) return
    try { lock = await navigator.wakeLock.request('screen'); if (done) lock.release() } catch (e) { /* low battery or not allowed */ }
  }
  get()
  document.addEventListener('visibilitychange', get) // the phone drops the lock whenever the app is hidden
  return () => { done = true; document.removeEventListener('visibilitychange', get); if (lock) lock.release().catch(() => {}) }
}
