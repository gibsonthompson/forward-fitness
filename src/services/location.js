// Where GPS points come from. The run screen only uses start() and the stop function it returns,
// so the native recorder that works with the phone locked can replace this without touching it.
// This version uses the phone's normal location, which pauses when the screen locks.
import { Capacitor } from '@capacitor/core'

export const RECORDS_WHEN_LOCKED = false

const MESSAGES = {
  denied: Capacitor.isNativePlatform()
    ? 'Location is off for Forward Fitness. Open Settings, then Apps, Forward Fitness, Location, and choose While Using the App.'
    : 'Location is blocked for this site. Allow it in your browser settings, then try again.',
  unavailable: "Your phone can't find a GPS signal here. Move somewhere with open sky.",
}

/** onPoint({ lat, lon, t, acc }), onError({ kind, message }). Returns a function that stops it. */
export function startLocation(onPoint, onError) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) { onError({ kind: 'unavailable', message: MESSAGES.unavailable }); return () => {} }
  const id = navigator.geolocation.watchPosition(
    (p) => onPoint({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp }),
    (e) => { if (e.code === 3) return; const kind = e.code === 1 ? 'denied' : 'unavailable'; onError({ kind, message: MESSAGES[kind] }) },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
  )
  return () => navigator.geolocation.clearWatch(id)
}

/** Keeps the screen on during a run. Returns a function that lets it sleep again. */
export function keepAwake() {
  let lock = null, done = false
  const get = async () => {
    if (done || document.visibilityState !== 'visible' || !navigator.wakeLock) return
    try { lock = await navigator.wakeLock.request('screen'); if (done) lock.release() } catch (e) { /* low battery or not allowed */ }
  }
  get()
  document.addEventListener('visibilitychange', get) // the phone drops the lock whenever the app is hidden
  return () => { done = true; document.removeEventListener('visibilitychange', get); if (lock) lock.release().catch(() => {}) }
}
