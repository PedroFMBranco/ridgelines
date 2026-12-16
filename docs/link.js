// Packs a poster into a short link: every setting takes only the bits it needs, then base64url.
// The order of PRESETS, FONTS and the names below is part of the format: add to the end, never reorder.
import { PRESETS, TEXTS, preset, places } from './style.js'
const VERSION = 1, STYLES = Object.keys(PRESETS), EDGE = ['square', 'circle', 'hexagon'], FILLS = { back: ['solid', 'down', 'diagonal', 'centre'], lines: ['solid', 'depth', 'across', 'altitude'] }
const SHOW = ['title', 'subtitle', 'coords', 'top', 'width', 'looking', 'tilt', 'credit'], BLOCKS = Object.keys(TEXTS)
// [name, bits, lowest, steps per unit]
const NUMBERS = [['lat', 21, -90, 1e4], ['lon', 22, -180, 1e4], ['km', 11, 0, 10], ['bearing', 9, 0, 1], ['tilt', 7, 0, 1], ['lines', 8, 0, 1], ['height', 8, 0, 1], ['smooth', 7, 0, 1], ['fade', 7, 0, 1]]

const hex = (c) => parseInt(c.slice(1), 16), sameFill = (a, b) => a.fill === b.fill && a.stops.join() === b.stops.join() && places(a).every((v, i) => Math.abs(v - places(b)[i]) < 5e-4)

export function pack(s) {
  let bits = ''
  const put = (v, n) => { v = Math.round(v); if (!(v >= 0 && v < 2 ** n)) throw new RangeError('does not fit'); bits += v.toString(2).padStart(n, '0') }
  put(VERSION, 3)
  for (const [k, n, low, per] of NUMBERS) put((s[k] - low) * per, n)
  // The ready-made style it is closest to, then only what differs from it.
  const t = s.style, score = (n) => { const p = preset(n); return 4 * sameFill(t.back, p.back) + 4 * sameFill(t.lines, p.lines) + BLOCKS.filter((k) => t.text[k].colour === p.text[k].colour).length }
  const base = STYLES.reduce((a, n) => (score(n) > score(a) ? n : a)), p = preset(base)
  put(STYLES.indexOf(base), 4); put(EDGE.indexOf(t.edge), 2); for (const k of SHOW) put(+t.show[k], 1)
  for (const k in FILLS) {
    const f = t[k], same = sameFill(f, p[k]); put(+!same, 1); if (same) continue
    put(FILLS[k].indexOf(f.fill), 2); put(f.stops.length - 1, 3); f.stops.forEach((c) => put(hex(c), 24)); put(+!!f.at, 1); if (f.at) f.at.forEach((v) => put(v * 1000, 10))
  }
  for (const k of BLOCKS) {
    const a = t.text[k], b = p.text[k], plain = a.font === b.font && a.size === b.size, ink = a.colour === b.colour
    put(+!plain, 1); if (!plain) { put(a.font, 3); put(a.size, 8) } put(+!ink, 1); if (!ink) put(hex(a.colour), 24)
  }
  for (const w of [s.title, s.subtitle || null]) { put(+(w !== null), 1); if (w !== null) { const u = new TextEncoder().encode(w); put(u.length, 8); u.forEach((v) => put(v, 8)) } }
  const bytes = bits.match(/.{1,8}/g).map((b) => parseInt(b.padEnd(8, '0'), 2))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/** The settings in a short link, or null if it isn't one. Ranges are checked by the caller. */
export function unpack(text) {
  try {
    if (!/^[\w-]{12,}$/.test(text)) return null
    const bits = [...atob(text.replace(/-/g, '+').replace(/_/g, '/'))].map((c) => c.charCodeAt(0).toString(2).padStart(8, '0')).join('')
    let at = 0
    const get = (n) => { if (at + n > bits.length) throw new RangeError('too short'); return parseInt(bits.slice(at, (at += n)), 2) }, colour = () => '#' + get(24).toString(16).padStart(6, '0')
    if (get(3) !== VERSION) return null
    const s = {}; for (const [k, n, low, per] of NUMBERS) s[k] = Math.round((get(n) / per + low) * per) / per
    const t = (s.style = preset(STYLES[get(4)])); t.edge = EDGE[get(2)]; for (const k of SHOW) t.show[k] = !!get(1)
    for (const k in FILLS) if (get(1)) { const f = (t[k] = { fill: FILLS[k][get(2)], stops: [] }); for (let n = get(3) + 1; n; n--) f.stops.push(colour()); if (get(1)) f.at = f.stops.map(() => get(10) / 1000) }
    for (const k of BLOCKS) { const a = t.text[k]; if (get(1)) { a.font = get(3); a.size = get(8) } if (get(1)) a.colour = colour() }
    const words = () => (get(1) ? new TextDecoder().decode(Uint8Array.from({ length: get(8) }, () => get(8))) : null)
    s.title = words(); s.subtitle = words() ?? ''
    return s
  } catch { return null }
}
