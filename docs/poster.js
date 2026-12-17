import { FONTS, places } from './style.js'
import { fastLines } from './fast.js'
// Drawn on a 2160 x 2700 sheet. The lines fill x 250-1910; the ground is 1560 deep when seen from straight above.
export const AREA = { x0: 250, x1: 1910, y0: 620, y1: 2180 }
const W = 2160, H = 2700, TOP = 170

// The text under the lines, stacked around the middle of its space. Big text pushes the lines up.
export const creditFor = (tiles) => 'Terrain: GEM-15. This dataset is produced by Google.' + (tiles ? ' Gaps: Terrain Tiles (Mapzen).' : '')
function layout(g, o) {
  const s = o.style, rows = [], add = (k, words, spread) => { if (words) rows.push({ k, words, spread }) }
  if (s.show.title) add('title', o.title.trim(), 1)
  if (s.show.subtitle) add('subtitle', o.subtitle.trim(), 0.5)
  add('facts', o.facts, 0.4)
  let y = 0
  for (const r of rows) { const { size } = s.text[r.k]; y += size * 0.95; r.y = y; y += size * 0.25 + 14 }
  const start = Math.min(2410 - y / 2, 2570 - y); for (const r of rows) r.y += start
  if (s.show.credit) rows.push({ k: 'credit', words: creditFor(o.tiles), spread: 0, y: 2630 })
  for (const r of rows) {
    const t = s.text[r.k], f = FONTS[t.font], set = (q) => { r.size = t.size * q; r.space = r.size * f.space * r.spread; g.letterSpacing = r.space + 'px'; g.font = `${f.weight} ${r.size}px ${f.stack}` }
    if (f.caps && r.k === 'title') r.words = r.words.toUpperCase()
    set(1); const w = g.measureText(r.words).width; if (w > 1860) set(1860 / w)
    r.x = W / 2 + r.space / 2; r.font = f; r.colour = t.colour
  }
  return { rows, bottom: y ? Math.min(2180, start - 70) : 2430 }
}

// The outline on the ground. Distance from the edge at u across and v back to front, as a share of the width; negative is outside.
const DEEP = (AREA.y1 - AREA.y0) / (AREA.x1 - AREA.x0)
const OUTLINE = {
  circle: (x, y) => DEEP / 2 - Math.hypot(x, y),
  hexagon: (x, y) => Math.sqrt(3) / 4 - Math.max(Math.abs(y), (Math.abs(x) * Math.sqrt(3)) / 2 + Math.abs(y) / 2),
}
export const within = (edge, u, v) => (OUTLINE[edge] ? OUTLINE[edge](u - 0.5, (v - 0.5) * DEEP) : Math.min(u, 1 - u))
// Edge fade: how see-through a line is at u, from 0 on the edge to 1. The outermost strip is fully clear, which hides where the lines drop to the ground.
const smooth01 = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c) }
const fadeOf = (fade) => { const f = fade / 100, clear = 0.025 * Math.min(1, f / 0.2), width = 0.4 * f; return { clear, width, of: (d) => (f ? smooth01((d - clear) / width) : 1), at: (u) => (f ? smooth01((Math.min(u, 1 - u) - clear) / width) : 1) } }
const fadeStops = (F) => { const s = []; for (let i = 0; i <= 8; i++) s.push(Math.min(0.5, F.clear + (F.width * i) / 8)); return [...new Set([0, ...s, ...s.map((v) => 1 - v).reverse(), 1])].map((u) => [u, F.at(u)]) }

// The lines, back to front: baseline y and the height of each point above it.
function shape(t, o, bottom) {
  const { z, nx, ny, min, max } = t, L = o.lines, tilt = (o.tilt * Math.PI) / 180, room = bottom - TOP, deep = Math.min((AREA.y1 - AREA.y0) * Math.sin(tilt), room * 0.92), rise = Math.cos(tilt) / Math.cos(Math.PI / 3)
  const drop = 0.1 - 0.075 * Math.min(1, o.fade / 20), F = fadeOf(o.fade), sigma = (o.smooth / 100) ** 1.5 * 16, r = Math.ceil(sigma * 2.5), w = []; for (let i = -r; i <= r; i++) w.push(sigma ? Math.exp(-0.5 * (i / sigma) ** 2) : 1)
  const rows = []
  for (let i = 0; i < L; i++) {
    const f = (i / (L - 1)) * (ny - 1), j = Math.min(ny - 2, f | 0), q = f - j, raw = new Float32Array(nx), h = new Float32Array(nx)
    const v0 = i / (L - 1), cut = o.style.edge !== 'square', far = cut ? Float32Array.from(h, (_, x) => within(o.style.edge, x / (nx - 1), v0)) : null
    let a = 0, b = nx - 1; if (cut) { while (a < nx && far[a] <= 0) a++; while (b > a && far[b] <= 0) b--; if (b - a < 8) continue }
    for (let x = 0; x < nx; x++) raw[x] = Math.max(0, z[j * nx + x] * (1 - q) + z[(j + 1) * nx + x] * q - min)
    for (let x = 0; x < nx; x++) {
      let v = raw[x]
      if (r) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const X = x + k; if (X < 0 || X >= nx) continue; s += raw[X] * w[k + r]; n += w[k + r] } v = s / n }
      const u = x / (nx - 1); h[x] = x < a || x > b ? 0 : v * smooth01((cut ? far[x] : Math.min(u, 1 - u)) / drop)
    }
    // For a cut shape each line fades on its own: alpha at 17 places along it.
    const veil = cut && o.fade ? Array.from({ length: 17 }, (_, k) => [k / 16, F.of(far[Math.round(a + ((b - a) * k) / 16)])]) : null
    rows.push({ a, b, v: v0, veil, seen: cut ? 1 : F.at(v0), d: (deep * i) / (L - 1), h, top: h.reduce((a, b) => Math.max(a, b), 0) })
  }
  // Flat places stay flat: full height needs relief of at least 2% of the width. Nothing may leave the sheet.
  let amp = ((o.height / 100) * 430 * rise) / Math.max(max - min, o.km * 20)
  for (const R of rows) if (R.top > 0) amp = Math.min(amp, (room - deep + R.d) / R.top)
  const up = Math.max(0, ...rows.map((R) => R.top * amp - R.d)), front = Math.min(bottom, (TOP + bottom) / 2 + 100 + (deep + up) / 2)
  for (const R of rows) { R.y = front - deep + R.d; for (let x = 0; x < nx; x++) R.h[x] *= amp }
  return { rows, nx, amp, stroke: Math.max(2.6, 300 / L), reach: Math.max(1, (max - min) * amp), y0: front - deep - up, y1: front }
}
// Straight segments at smoothing 0, otherwise curves through the midpoints.
function trace(R, nx, smooth, move, line, curve, grow = 1) {
  const X = (i) => AREA.x0 + ((AREA.x1 - AREA.x0) * i) / (nx - 1), Y = (i) => R.y - R.h[i] * grow
  const { a, b } = R
  move(X(a), Y(a))
  if (!smooth) { for (let i = a + 1; i <= b; i++) line(X(i), Y(i)); return }
  for (let i = a + 1; i < b; i++) curve(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2)
  line(X(b), Y(b))
}

// Gradients are placed on the sheet, not on each shape, so the fill that hides the lines behind matches the background exactly.
const BACK = { down: [0, 0, 0, H], diagonal: [0, 0, W, H], centre: [W / 2, 1250, 0, 1720] }
const across = [AREA.x0, 0, AREA.x1, 0], spanOf = (R, nx) => [R.a, R.b].map((i) => AREA.x0 + ((AREA.x1 - AREA.x0) * i) / (nx - 1))
// Height above the baseline is altitude, so a vertical gradient that starts at each line's own baseline colours by altitude.
const climb = (R, s, grow = 1) => [0, R.y, 0, R.y - Math.max(0.5, s.reach * grow)]

// The paper and lines of drawPoster by WebGL. Null when the browser has none.
function quick(canvas, t, o, p, bottom) {
  const s = shape(t, o, bottom), F = fadeOf(o.fade), { back, lines, edge } = o.style, cut = edge !== 'square', last = s.nx - 1, rows = [], stops = (f) => (f.fill === 'solid' || f.stops.length < 2 ? [[0, f.stops[0]]] : f.stops.map((c, i) => [places(f)[i], c]))
  const sides = Float32Array.from({ length: s.nx }, (_, i) => F.at(i / last))
  for (let i = 0; i < s.rows.length; i++) {
    const k = Math.max(0, Math.min(1, (p * (o.lines + 26) - i) / 26)); if (!k) break
    const R = s.rows[i], grow = 1 - (1 - k) ** 3, all = Math.min(1, k * 4) * R.seen
    rows.push({ a: R.a, b: R.b, y: R.y, h: R.h, grow, reach: Math.max(0.5, s.reach * grow), alpha: cut ? (x) => all * F.of(within(edge, x / last, R.v)) : (x) => all * sides[x] })
  }
  return fastLines({ w: canvas.width, h: canvas.height, W, H, x0: AREA.x0, dx: (AREA.x1 - AREA.x0) / last, nx: s.nx, rows, stroke: s.stroke, curved: o.smooth > 0, back: BACK[back.fill] ?? BACK.down, round: back.fill === 'centre', paper: stops(back), ink: stops(lines), inkLine: lines.fill === 'depth' ? [0, s.y0, 0, s.y1] : across, climbs: lines.fill === 'altitude' })
}

/** live: for a picture that is about to change again. Quicker, and the same to the eye. */
export function drawPoster(canvas, t, o, p = 1, live = false) {
  const g = canvas.getContext('2d'), { back, lines } = o.style, L = layout(g, o)
  const blend = (f, [a, b, c, d], round) => { const q = round ? g.createRadialGradient(a, b, c, a, b, d) : g.createLinearGradient(a, b, c, d); const at = places(f); f.stops.forEach((s, i) => q.addColorStop(at[i], s)); return q }
  const plain = (f) => f.fill === 'solid' || f.stops.length < 2
  g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); g.globalAlpha = 1; g.lineJoin = g.lineCap = 'round'
  const sheet = plain(back) ? back.stops[0] : blend(back, BACK[back.fill], back.fill === 'centre'); g.fillStyle = sheet; g.fillRect(0, 0, W, H)
  const done = t && live && quick(canvas, t, o, p, L.bottom)
  if (done) g.drawImage(done, 0, 0, W, H)
  else if (t) {
    // The lines get their own layer: each one clears what is behind it, then the whole layer fades at the sides.
    const layer = document.createElement('canvas'), page = g, strip = document.createElement('canvas'); strip.width = layer.width = canvas.width; strip.height = layer.height = canvas.height
    const s = shape(t, o, L.bottom); { const g = layer.getContext('2d'); g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); g.lineJoin = g.lineCap = 'round'; g.lineWidth = s.stroke
    g.strokeStyle = plain(lines) ? lines.stops[0] : lines.fill === 'across' ? blend(lines, across) : lines.fill === 'depth' ? blend(lines, [0, s.y0, 0, s.y1]) : '#000'
    for (let i = 0; i < s.rows.length; i++) {
      const k = Math.max(0, Math.min(1, (p * (o.lines + 26) - i) / 26)); if (!k) break
      const path = new Path2D(), grow = 1 - (1 - k) ** 3; trace(s.rows[i], s.nx, o.smooth, (x, y) => path.moveTo(x, y), (x, y) => path.lineTo(x, y), (a, b, x, y) => path.quadraticCurveTo(a, b, x, y), grow)
      if (!plain(lines) && lines.fill === 'altitude') g.strokeStyle = blend(lines, climb(s.rows[i], s, grow))
      g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.fill(path); g.globalCompositeOperation = 'source-over'
      g.globalAlpha = Math.min(1, k * 4) * s.rows[i].seen
      const R = s.rows[i]
      if (!R.veil) { g.stroke(path); continue }
      // Stroke this line on a spare strip, fade it there, then lay it down.
      const q = canvas.width / W, top = Math.max(0, Math.floor((R.y - R.top * grow * s.amp - s.stroke * 2) * q)), tall = Math.min(canvas.height, Math.ceil((R.y + s.stroke * 2) * q)) - top
      if (tall < 1) continue
      const f = strip.getContext('2d'), [x0, x1] = spanOf(R, s.nx), m = f.createLinearGradient(x0, 0, x1, 0); for (const [u, a] of R.veil) m.addColorStop(u, `rgba(0,0,0,${a})`)
      f.setTransform(1, 0, 0, 1, 0, 0); f.globalCompositeOperation = 'source-over'; f.clearRect(0, 0, strip.width, tall + 1); f.setTransform(q, 0, 0, q, 0, -top); f.lineJoin = f.lineCap = 'round'; f.lineWidth = s.stroke; f.strokeStyle = g.strokeStyle; f.stroke(path)
      f.globalCompositeOperation = 'destination-in'; f.fillStyle = m; f.fillRect(0, top / q - 2, W, tall / q + 4)
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(strip, 0, 0, strip.width, tall, 0, top, strip.width, tall); g.restore()
    }
    if (o.fade && o.style.edge === 'square') { const m = g.createLinearGradient(AREA.x0, 0, AREA.x1, 0); for (const [u, a] of fadeStops(fadeOf(o.fade))) m.addColorStop(u, `rgba(0,0,0,${a})`); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.fillStyle = m; g.fillRect(0, 0, W, H) } }
    page.drawImage(layer, 0, 0, W, H)
  }
  g.globalAlpha = 1; g.textAlign = 'center'
  for (const r of L.rows) { g.letterSpacing = r.space + 'px'; g.font = `${r.font.weight} ${r.size}px ${r.font.stack}`; g.fillStyle = r.colour; g.fillText(r.words, r.x, r.y) }
}

const data = async (url) => { const b = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return 'data:font/woff2;base64,' + btoa(s) }
export async function posterSvg(t, o) {
  const { back, lines } = o.style, L = layout(document.createElement('canvas').getContext('2d'), o), s = shape(t, o, L.bottom), n = (v) => +v.toFixed(1), x = (v) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  const stops = (f) => f.stops.map((v, i) => `<stop offset="${+places(f)[i].toFixed(3)}" stop-color="${v}"/>`).join(''), linear = (id, [a, b, c, d], inner) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(a)}" y1="${n(b)}" x2="${n(c)}" y2="${n(d)}"${inner}`
  const plain = (f) => f.fill === 'solid' || f.stops.length < 2, defs = [], flatB = plain(back), flatL = plain(lines), alt = !flatL && lines.fill === 'altitude'
  if (!flatB) { const b = BACK[back.fill]; defs.push(back.fill === 'centre' ? `<radialGradient id="back" gradientUnits="userSpaceOnUse" cx="${b[0]}" cy="${b[1]}" r="${b[3]}">${stops(back)}</radialGradient>` : linear('back', b, `>${stops(back)}</linearGradient>`)) }
  if (alt) { defs.push(`<linearGradient id="altitude">${stops(lines)}</linearGradient>`); s.rows.forEach((R, i) => defs.push(linear('a' + i, climb(R, s), ' href="#altitude" xlink:href="#altitude"/>'))) }
  else if (!flatL) defs.push(linear('ink', lines.fill === 'across' ? across : [0, s.y0, 0, s.y1], `>${stops(lines)}</linearGradient>`))
  const square = o.style.edge === 'square'
  if (o.fade && square) defs.push(linear('sides', across, `>${fadeStops(fadeOf(o.fade)).map(([u, a]) => `<stop offset="${+u.toFixed(4)}" stop-color="#fff" stop-opacity="${+a.toFixed(3)}"/>`).join('')}</linearGradient>`), `<mask id="edges" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#sides)"/></mask>`)
  const faces = []
  for (const f of new Set(L.rows.map((r) => r.font))) if (f.file) { const words = L.rows.filter((r) => r.font === f).map((r) => r.words).join(''); for (const set of /[Ā-ʺḀ-ỿ]/.test(words) ? ['latin', 'latin-ext'] : ['latin']) faces.push(`@font-face{font-family:"${f.name}";font-weight:${f.weight};src:url(${await data(`fonts/${f.file}-${set}.woff2`)})${set === 'latin-ext' ? ';unicode-range:U+100-2BA,U+1E00-1EFF' : ''}}`) }
  const paths = s.rows.map((R, i) => { let d = ''; trace(R, s.nx, o.smooth, (a, b) => (d += `M${n(a)} ${n(b)}`), (a, b) => (d += `L${n(a)} ${n(b)}`), (a, b, c, e) => (d += `Q${n(a)} ${n(b)} ${n(c)} ${n(e)}`)); if (R.veil) { const [x0, x1] = spanOf(R, s.nx), t = n(R.y - R.top * s.amp - 30); defs.push(linear('v' + i, [x0, 0, x1, 0], `>${R.veil.map(([u, a]) => `<stop offset="${+u.toFixed(4)}" stop-color="#fff" stop-opacity="${+a.toFixed(3)}"/>`).join('')}</linearGradient>`), `<mask id="m${i}" maskUnits="userSpaceOnUse" x="0" y="${t}" width="${W}" height="${n(R.y + 30 - t)}"><rect y="${t}" width="${W}" height="${n(R.y + 30 - t)}" fill="url(#v${i})"/></mask>`, `<path id="l${i}" d="${d}"/>`); return `<use href="#l${i}" xlink:href="#l${i}" stroke="none"/><g mask="url(#m${i})"><use href="#l${i}" xlink:href="#l${i}" fill="none"${alt ? ` stroke="url(#a${i})"` : ''}/></g>` } return `<path d="${d}"${alt ? ` stroke="url(#a${i})"` : ''}${R.seen < 1 ? ` stroke-opacity="${+R.seen.toFixed(3)}"` : ''}/>` })
  const text = L.rows.map((r) => `<text x="${n(r.x)}" y="${n(r.y)}" font-family="${x(r.font.stack)}" font-size="${n(r.size)}" font-weight="${r.font.weight}" letter-spacing="${n(r.space)}" fill="${r.colour}">${x(r.words).replace(/ {2,}/g, (m) => ' '.repeat(m.length))}</text>`)
  const paper = flatB ? back.stops[0] : 'url(#back)'
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n<title>${x(o.title || 'Ridgelines')}</title>\n<desc>${creditFor(o.tiles)}</desc>\n${faces.length ? `<style>${faces.join('')}</style>\n` : ''}${defs.length ? `<defs>${defs.join('\n')}</defs>\n` : ''}<rect width="${W}" height="${H}" fill="${paper}"/>\n<g id="lines" fill="${paper}" stroke="${flatL ? lines.stops[0] : alt ? lines.stops[0] : 'url(#ink)'}" stroke-width="${n(s.stroke)}" stroke-linejoin="round" stroke-linecap="round"${o.fade && square ? ' mask="url(#edges)"' : ''}>\n${paths.join('\n')}\n</g>\n<g id="text" text-anchor="middle">\n${text.join('\n')}\n</g>\n</svg>\n`
}
