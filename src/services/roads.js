// Streets, paths and trails around a run, from the same free map the app draws (openfreemap.org).
// Read straight from the map data, so every small road is there however far out the map is zoomed.
const Z = 14 // the most detailed level the map has. It covers about 2 km a square
const SOURCE = 'https://tiles.openfreemap.org/planet'
const MAX_TILES = 60
const KEEP = 80
// Nobody runs on these.
const SKIP = new Set(['motorway', 'motorway_construction', 'rail', 'transit', 'ferry', 'aerialway', 'raceway'])

let source = null // the address of today's map data
const tiles = new Map() // "x/y" -> promise of { roads, names }

const tileOf = (p) => {
  const n = 2 ** Z, rad = (p.lat * Math.PI) / 180
  return [Math.floor(((p.lon + 180) / 360) * n), Math.floor(((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n)]
}
/** The map squares these spots touch, including the next one over when a spot is near an edge. */
export function tilesFor(points) {
  const out = new Set(), m = 0.0004
  for (const p of points) for (const [a, b] of [[-m, -m], [-m, m], [m, -m], [m, m]]) out.add(tileOf({ lat: p.lat + a, lon: p.lon + b }).join('/'))
  return Array.from(out)
}

export function readTile(vt, x, y) {
  const lines = (name, pick) => {
    const layer = vt.layers[name], out = []
    for (let i = 0; layer && i < layer.length; i++) {
      const f = layer.feature(i), extra = f.type === 2 && pick(f.properties)
      if (!extra) continue
      const g = f.toGeoJSON(x, y, Z).geometry
      for (const line of g.type === 'LineString' ? [g.coordinates] : g.coordinates) out.push(Object.assign({ line }, extra))
    }
    return out
  }
  return {
    roads: lines('transportation', (p) => !SKIP.has(p.class) && p.service !== 'driveway' && { minor: p.class === 'service' }),
    names: lines('transportation_name', (p) => p.name && !SKIP.has(p.class) && { name: p['name:latin'] || p.name }),
  }
}

async function get(url, type) {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000)
  try {
    const r = await fetch(url, { signal: ctl.signal })
    if (!r.ok) throw new Error('map data ' + r.status)
    return await r[type]()
  } finally { clearTimeout(timer) }
}

/** Resolves with one square's roads. Rejects with no signal, and tries again 15 seconds later. */
export function loadTile(key) {
  if (tiles.has(key)) return tiles.get(key)
  const job = (async () => {
    if (!source) source = get(SOURCE, 'json').then((j) => j.tiles[0]).catch((e) => { source = null; throw e })
    const [x, y] = key.split('/').map(Number)
    const [url, { VectorTile }, { PbfReader }] = await Promise.all([source, import('@mapbox/vector-tile'), import('pbf')])
    const data = await get(url.replace('{z}', Z).replace('{x}', x).replace('{y}', y), 'arrayBuffer')
    return readTile(new VectorTile(new PbfReader(new Uint8Array(data))), x, y)
  })()
  tiles.set(key, job)
  // With no signal, wait before asking again instead of trying on every new GPS point.
  job.catch(() => setTimeout(() => { if (tiles.get(key) === job) tiles.delete(key) }, 15000))
  if (tiles.size > KEEP) tiles.delete(tiles.keys().next().value)
  return job
}
export { MAX_TILES }
