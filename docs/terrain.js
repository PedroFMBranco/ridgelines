// Reads GEM-15 bare-earth heights for any rectangle on the map, straight from Google's public files.
// Each 1-degree cell is one cloud-optimized GeoTIFF in its own UTM zone; only the blocks under the rectangle are fetched.
const BUCKET = 'https://storage.googleapis.com/climate-and-sustainability/gem-15_v1.1.0/'
const RAD = Math.PI / 180, EARTH = 40075016.686

export const toMerc = (lon, lat) => [lon / 360 + 0.5, 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI)]
export const fromMerc = (x, y) => [(x - 0.5) * 360, (2 * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - Math.PI / 2) / RAD]
export const metresPerMerc = (lat) => EARTH * Math.cos(lat * RAD)

const num = (n) => (n < 0 ? 'm' + -n : '' + n), grp = (n) => (n < 0 ? 'm' + -n : 'p' + n)
export const cellId = (lon, lat) => `w${num(lon)}s${num(lat)}`
export const cellUrl = (lon, lat) => `${BUCKET}${grp(Math.floor(lat / 10) * 10)}_${grp(Math.floor(lon / 10) * 10)}/${cellId(lon, lat)}/dtm/zall/mosaic.tif`

// WGS 84 longitude/latitude to UTM metres (Snyder's series)
function utm(epsg) {
  const zone = epsg % 100, south = epsg > 32700, lon0 = (zone * 6 - 183) * RAD
  const a = 6378137, e2 = 0.00669437999014, ep = e2 / (1 - e2), k0 = 0.9996
  const A0 = 1 - e2 / 4 - (3 * e2 ** 2) / 64 - (5 * e2 ** 3) / 256, A2 = (3 / 8) * (e2 + e2 ** 2 / 4 + (15 * e2 ** 3) / 128), A4 = (15 / 256) * (e2 ** 2 + (3 * e2 ** 3) / 4), A6 = (35 * e2 ** 3) / 3072
  return (lon, lat) => {
    const p = lat * RAD, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p), N = a / Math.sqrt(1 - e2 * s * s), T = t * t, C = ep * c * c, A = c * (lon * RAD - lon0)
    const M = a * (A0 * p - A2 * Math.sin(2 * p) + A4 * Math.sin(4 * p) - A6 * Math.sin(6 * p))
    return [k0 * N * (A + ((1 - T + C) * A ** 3) / 6 + ((5 - 18 * T + T * T + 72 * C - 58 * ep) * A ** 5) / 120) + 500000,
      k0 * (M + N * t * (A * A / 2 + ((5 - T + 9 * C + 4 * C * C) * A ** 4) / 24 + ((61 - 58 * T + T * T + 600 * C - 330 * ep) * A ** 6) / 720)) + (south ? 1e7 : 0)]
  }
}

const files = new Map() // open files, most recent last; their block cache stays with them
function open(lon, lat) {
  const id = cellId(lon, lat)
  let f = files.get(id)
  if (f) files.delete(id)
  else {
    f = (async () => {
      const tiff = await GeoTIFF.fromUrl(cellUrl(lon, lat), { blockSize: 65536, cacheSize: 60, allowFullFile: false })
      const n = await tiff.getImageCount(), levels = []
      for (let i = 0; i < n; i++) levels.push(await tiff.getImage(i))
      const top = levels[0], [x0, y0] = top.getOrigin(), [dx] = top.getResolution()
      return { project: utm(top.getGeoKeys().ProjectedCSTypeGeoKey), x0, y0, levels: levels.map((im) => ({ im, w: im.getWidth(), h: im.getHeight(), res: (dx * top.getWidth()) / im.getWidth() })) }
    })()
    f.catch(() => files.delete(id))
  }
  files.set(id, f)
  if (files.size > 12) files.delete(files.keys().next().value)
  return f
}

/** Heights on an nx by ny grid over a map rectangle: centre, width in mercator units, height/width ratio, bearing.
 *  Row 0 is the far edge. Returns metres, NaN where the file has no value, and which cells were missing. */
export async function readTerrain({ lon, lat, width, ratio, bearing, nx, ny, has, signal, progress }) {
  const [cx, cy] = toMerc(lon, lat), b = bearing * RAD, z = new Float32Array(nx * ny).fill(NaN), absent = new Uint8Array(nx * ny)
  const step = (width * metresPerMerc(lat)) / (nx - 1), lons = new Float64Array(nx * ny), lats = new Float64Array(nx * ny), cells = new Map()
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u = (i / (nx - 1) - 0.5) * width, v = (j / (ny - 1) - 0.5) * width * ratio, k = j * nx + i
    const [lo, la] = fromMerc(cx + u * Math.cos(b) - v * Math.sin(b), cy + u * Math.sin(b) + v * Math.cos(b)), wrapped = ((lo + 540) % 360) - 180
    lons[k] = wrapped; lats[k] = la
    const key = Math.floor(wrapped) + ',' + Math.floor(la)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(k)
  }
  const part = async ([key, ks]) => {
    const [clon, clat] = key.split(',').map(Number)
    if (!has(clon, clat)) { for (const k of ks) absent[k] = 1; return }
    const f = await open(clon, clat)
    let L = f.levels[0]
    for (const l of f.levels) if (l.res <= step * 1.1 && l.res > L.res) L = l
    const px = new Float64Array(ks.length), py = new Float64Array(ks.length)
    let a = Infinity, c = Infinity, d = -Infinity, e = -Infinity
    ks.forEach((k, i) => { const [X, Y] = f.project(lons[k], lats[k]); px[i] = (X - f.x0) / L.res - 0.5; py[i] = (f.y0 - Y) / L.res - 0.5; a = Math.min(a, px[i]); d = Math.max(d, px[i]); c = Math.min(c, py[i]); e = Math.max(e, py[i]) })
    const win = [Math.max(0, Math.floor(a)), Math.max(0, Math.floor(c)), Math.min(L.w, Math.ceil(d) + 2), Math.min(L.h, Math.ceil(e) + 2)]
    if (win[2] <= win[0] || win[3] <= win[1]) return
    const [r] = await L.im.readRasters({ window: win, samples: [0] }), w = win[2] - win[0], h = win[3] - win[1]
    const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? NaN : r[y * w + x])
    ks.forEach((k, i) => {
      const x = px[i] - win[0], y = py[i] - win[1], x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0
      let sum = 0, wt = 0 // bilinear over the values that exist
      for (const [X, Y, q] of [[x0, y0, (1 - fx) * (1 - fy)], [x0 + 1, y0, fx * (1 - fy)], [x0, y0 + 1, (1 - fx) * fy], [x0 + 1, y0 + 1, fx * fy]]) { const v = at(X, Y); if (v === v && q > 0) { sum += v * q; wt += q } }
      if (wt > 0.25) z[k] = sum / wt
    })
  }
  // A file that fails to load counts as a hole, so one bad request doesn't lose the poster.
  let got = 0; progress?.(0, cells.size)
  await Promise.all([...cells].map((c) => part(c).catch((err) => { if (signal?.aborted) throw err; console.warn('GEM-15', c[0], err) }).then(() => progress?.(++got, cells.size))))
  if (signal?.aborted) throw new DOMException('', 'AbortError')
  return { z, absent, nx, ny, files: cells.size }
}

// Worldwide but coarser heights, used where GEM-15 has no value: Terrain Tiles on AWS (terrarium PNG)
export const TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
const tiles = new Map()
function tile(z, x, y) {
  const key = `${z}/${x}/${y}`
  if (!tiles.has(key)) {
    const t = (async () => {
      const r = await fetch(TILES.replace('{z}/{x}/{y}', key))
      if (!r.ok) throw new Error('tile ' + r.status)
      const im = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), c = document.createElement('canvas')
      c.width = c.height = 256
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0)
      const d = g.getImageData(0, 0, 256, 256).data, h = new Float32Array(65536)
      for (let i = 0; i < h.length; i++) h[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768
      return h
    })()
    t.catch(() => tiles.delete(key)); tiles.set(key, t)
    if (tiles.size > 80) tiles.delete(tiles.keys().next().value)
  }
  return tiles.get(key)
}

// Fill NaN by averaging outward: shrink the grid until it is full, then grow it back.
function spread(d, w, h) {
  if (w < 2 || h < 2) { let s = 0, n = 0; for (const v of d) if (v === v) { s += v; n++ } return d.map((v) => (v === v ? v : n ? s / n : 0)) }
  const W = Math.ceil(w / 2), H = Math.ceil(h / 2), s = new Float32Array(W * H), n = new Float32Array(W * H)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = d[y * w + x]; if (v === v) { const k = (y >> 1) * W + (x >> 1); s[k] += v; n[k]++ } }
  const up = spread(s.map((v, i) => (n[i] ? v / n[i] : NaN)), W, H), out = new Float32Array(d)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = y * w + x; if (out[k] === out[k]) continue
    const X = Math.max(0, Math.min(W - 1, (x - 0.5) / 2)), Y = Math.max(0, Math.min(H - 1, (y - 0.5) / 2)), x0 = X | 0, y0 = Y | 0, x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1), fx = X - x0, fy = Y - y0
    out[k] = (up[y0 * W + x0] * (1 - fx) + up[y0 * W + x1] * fx) * (1 - fy) + (up[y1 * W + x0] * (1 - fx) + up[y1 * W + x1] * fx) * fy }
  return out
}

/** readTerrain plus the worldwide tiles in every hole, shifted to meet the GEM-15 heights around it. */
export async function readPlace(o) {
  const t = await readTerrain(o), { nx, ny } = o, z = t.z, holes = []
  for (let k = 0; k < z.length; k++) if (z[k] !== z[k]) holes.push(k)
  t.from = new Uint8Array(z.length) // 0 GEM-15, 1 worldwide tiles, 2 water
  if (!holes.length) return t
  const [cx, cy] = toMerc(o.lon, o.lat), b = o.bearing * RAD, zoom = Math.max(3, Math.min(12, Math.ceil(Math.log2(nx / o.width / 256)))), n = 2 ** zoom
  const X = new Float64Array(z.length), Y = new Float64Array(z.length), need = new Set(), got = new Map()
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u = (i / (nx - 1) - 0.5) * o.width, v = (j / (ny - 1) - 0.5) * o.width * o.ratio, k = j * nx + i
    X[k] = ((((cx + u * Math.cos(b) - v * Math.sin(b)) % 1) + 1) % 1) * n; Y[k] = Math.max(0, Math.min(n - 1e-6, (cy + u * Math.sin(b) + v * Math.cos(b)) * n)); need.add((X[k] | 0) + '/' + (Y[k] | 0))
  }
  let n2 = 0; o.progress?.(0, need.size, true)
  await Promise.all([...need].map(async (k) => { const [x, y] = k.split('/'); got.set(k, await tile(zoom, +x, +y)); o.progress?.(++n2, need.size, true) }))
  if (o.signal?.aborted) throw new DOMException('', 'AbortError')
  const world = new Float32Array(z.length), diff = new Float32Array(z.length).fill(NaN)
  let low = Infinity
  for (let k = 0; k < z.length; k++) {
    const h = got.get((X[k] | 0) + '/' + (Y[k] | 0)), x = Math.max(0, Math.min(255, (X[k] % 1) * 256 - 0.5)), y = Math.max(0, Math.min(255, (Y[k] % 1) * 256 - 0.5)), x0 = x | 0, y0 = y | 0, x1 = Math.min(255, x0 + 1), y1 = Math.min(255, y0 + 1), fx = x - x0, fy = y - y0
    world[k] = (h[y0 * 256 + x0] * (1 - fx) + h[y0 * 256 + x1] * fx) * (1 - fy) + (h[y1 * 256 + x0] * (1 - fx) + h[y1 * 256 + x1] * fx) * fy
    if (z[k] === z[k]) { diff[k] = world[k] > 0 ? z[k] - world[k] : NaN; low = Math.min(low, z[k]) }
  }
  const floor = Math.min(0, low), shift = spread(diff, nx, ny)
  // The tiles carry sea-floor depths. Water stays at the lowest land height nearby, or 0.
  for (const k of holes) { if (world[k] <= 0) { z[k] = Math.max(world[k], floor); t.from[k] = 2 } else { z[k] = Math.max(floor, world[k] + shift[k]); t.from[k] = 1 } }
  return t
}

const N = 660, REACH = Math.SQRT2 // the square read around the window, wide enough to turn it any way
/** Read the square once; turned() then cuts the window out of it at any bearing without loading more. */
export async function readArea(o) { const a = await readPlace({ ...o, width: o.width * REACH, ratio: 1, bearing: 0, nx: N, ny: N }); return { z: a.z, from: a.from } }
export function turned(a, bearing, ratio, inside = () => true, nx = 480, ny = 260) {
  const b = bearing * RAD, c = Math.cos(b), s = Math.sin(b), z = new Float32Array(nx * ny); let min = Infinity, max = -Infinity, filled = 0, count = 0
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const u = i / (nx - 1) - 0.5, v = (j / (ny - 1) - 0.5) * ratio
    const X = Math.min(N - 1.001, Math.max(0, ((u * c - v * s) / REACH + 0.5) * (N - 1))), Y = Math.min(N - 1.001, Math.max(0, ((u * s + v * c) / REACH + 0.5) * (N - 1)))
    const x = X | 0, y = Y | 0, fx = X - x, fy = Y - y, k = y * N + x
    const h = (a.z[k] * (1 - fx) + a.z[k + 1] * fx) * (1 - fy) + (a.z[k + N] * (1 - fx) + a.z[k + N + 1] * fx) * fy
    z[j * nx + i] = h; if (!inside(i / (nx - 1), j / (ny - 1))) continue
    count++; if (h < min) min = h; if (h > max) max = h; if (a.from[k] === 1) filled++
  }
  return { z, nx, ny, min, max, filled: filled / count, usesTiles: filled > 0 }
}
