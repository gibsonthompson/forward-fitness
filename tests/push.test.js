import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import http2 from 'node:http2'
import { generateKeyPairSync, verify } from 'node:crypto'

const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
const A = 'a'.repeat(64), GONE = 'b'.repeat(64)
let server, host, seen
beforeAll(async () => {
  server = http2.createServer()
  server.on('stream', (s, h) => {
    let b = ''
    s.on('data', (d) => { b += d }).on('end', () => {
      seen.push({ h, body: JSON.parse(b) })
      const gone = h[':path'].endsWith(GONE)
      s.respond({ ':status': gone ? 410 : 200 }); s.end(gone ? '{"reason":"Unregistered"}' : '')
    })
  })
  await new Promise((r) => server.listen(0, r))
  host = 'http://localhost:' + server.address().port
})
afterAll(() => server.close())
beforeEach(() => { seen = []; process.env.APNS_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n'); process.env.APNS_KEY_ID = 'KEY123' })
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.doUnmock('../server/apns.js') })

it('sends a correctly signed alert to each phone', async () => {
  const { sendAlerts } = await import('../server/apns.js')
  const out = await sendAlerts([A, GONE], { aps: { alert: 'hi' } }, host)
  expect(out.map((r) => [r.status, r.reason])).toEqual([[200, ''], [410, 'Unregistered']])
  const { h, body } = seen.find((s) => s.h[':path'] === '/3/device/' + A)
  expect(body.aps.alert).toBe('hi')
  expect(h['apns-topic']).toBe('app.forwardfitness')
  const [a, b, c] = h.authorization.replace('bearer ', '').split('.')
  expect(JSON.parse(Buffer.from(a, 'base64url'))).toEqual({ alg: 'ES256', kid: 'KEY123' })
  expect(verify('sha256', Buffer.from(a + '.' + b), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(c, 'base64url'))).toBe(true)
})
it('reports a dead connection instead of hanging', async () => {
  const { sendAlerts } = await import('../server/apns.js')
  expect((await sendAlerts([A], {}, 'http://localhost:1'))[0].status).toBe(0)
})

async function call(body, claim) {
  const rpcs = [], sent = []
  vi.stubGlobal('fetch', async (url, o) => {
    rpcs.push([url.split('/').pop(), JSON.parse(o.body)])
    return { ok: true, text: async () => (url.endsWith('claim') ? JSON.stringify(claim) : '') }
  })
  const real = await import('../server/apns.js')
  vi.doMock('../server/apns.js', () => ({ ...real, sendAlerts: async (t, p) => { sent.push([t, p]); return t.map((token) => ({ token, status: token === GONE ? 410 : 200, reason: '' })) } }))
  const { default: handler } = await import('../api/push.js')
  const res = { status(c) { this.code = c; return this }, json(b) { this.body = b } }
  await handler({ method: 'POST', body }, res)
  return { res, rpcs, sent }
}
const ID = '11111111-1111-4111-8111-111111111111'
it('sends one notification and forgets phones that are gone', async () => {
  const { res, rpcs, sent } = await call({ id: ID }, { kind: 'post', actor: 'sam', post_id: 'p1', post_kind: 'run', post_name: 'Easy Run', tokens: [A, GONE] })
  expect(res.code).toBe(200)
  expect(sent[0][1].aps.alert.body).toBe('@sam finished a run: Easy Run')
  expect(sent[0][1].post_id).toBe('p1')
  expect(rpcs).toEqual([['iron_push_claim', { p_id: ID }], ['iron_push_forget', { p_token: GONE }]])
})
it('does nothing for a notification already sent, or a bad id', async () => {
  expect((await call({ id: ID }, null)).sent).toEqual([])
  vi.resetModules()
  const bad = await call({ id: 'x' }, null)
  expect(bad.res.code).toBe(400); expect(bad.rpcs).toEqual([])
})
it('leaves notifications unclaimed while the Apple key is missing', async () => {
  delete process.env.APNS_KEY
  const { res, rpcs } = await call({ id: ID }, null)
  expect(res.code).toBe(503); expect(rpcs).toEqual([])
})
