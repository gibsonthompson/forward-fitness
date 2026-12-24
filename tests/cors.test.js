import { describe, it, expect } from 'vitest'
import coach from '../api/coach.js'
import runPlan from '../api/run-plan.js'

function call(handler, method, origin) {
  const out = { headers: {}, status: 0 }
  const res = { setHeader: (k, v) => { out.headers[k.toLowerCase()] = v }, status(c) { out.status = c; return res }, json() { return res }, end() {} }
  return Promise.resolve(handler({ method, headers: origin ? { origin } : {} }, res)).then(() => out)
}

describe.each([['coach', coach], ['run-plan', runPlan]])('%s from the iPhone app', (_n, handler) => {
  it('answers the permission check', async () => {
    const r = await call(handler, 'OPTIONS', 'capacitor://localhost')
    expect(r.status).toBe(204)
    expect(r.headers['access-control-allow-origin']).toBe('capacitor://localhost')
    expect(r.headers['access-control-allow-headers']).toMatch(/authorization/)
  })
  it('refuses other sites', async () => {
    const r = await call(handler, 'OPTIONS', 'https://evil.example')
    expect(r.status).toBe(403)
    expect(r.headers['access-control-allow-origin']).toBeUndefined()
  })
  it('sends the header on real replies too, so errors can be read', async () => {
    const r = await call(handler, 'POST', 'capacitor://localhost')
    expect(r.headers['access-control-allow-origin']).toBe('capacitor://localhost')
    expect((await call(handler, 'GET', undefined)).status).toBe(405)
  })
})
