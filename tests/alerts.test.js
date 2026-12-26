import { beforeEach, expect, it, vi } from 'vitest'
let display, log
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => true } }))
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: {
  checkPermissions: async () => ({ display }), requestPermissions: async () => { display = 'granted'; return { display } },
  cancel: async () => { await new Promise((r) => setTimeout(r, 5)); log.push('cancel') }, schedule: async (o) => { log.push(o.notifications[0].schedule.at.getTime()) } } }))
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: { register: async () => { log.push('register') } } }))
vi.mock('../src/supabaseClient', () => ({ supabase: {} }))
const { setRestAlert, askForAlerts, alertStatus } = await import('../src/services/alerts.js')
beforeEach(() => { display = 'granted'; log = [] })

it('only the newest rest keeps an alert', async () => {
  const a = Date.now() + 60e3, b = a + 15e3
  setRestAlert({ endsAt: a }); setRestAlert({ endsAt: b }); await setRestAlert(null)
  expect(log).toEqual(['cancel', a, 'cancel', b, 'cancel'])
})
it('sets nothing without permission or for a rest that is over', async () => {
  await setRestAlert({ endsAt: Date.now() - 1 }); display = 'denied'; await setRestAlert({ endsAt: Date.now() + 60e3 })
  expect(log).toEqual(['cancel', 'cancel'])
})
it('asks once, then connects the phone', async () => {
  display = 'prompt-with-rationale'; expect(await alertStatus()).toBe('prompt')
  expect(await askForAlerts()).toBe('granted'); await askForAlerts()
  expect(log).toEqual(['register'])
})
