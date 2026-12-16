import { FONTS } from './style.js'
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

// Edge fade: how see-through a line is at u, from 0 on the edge to 1. The outermost strip is fully clear, which hides where the lines drop to the ground.
const smooth01 = (v) => { const c = Math.max(0, Math.min(1, v)); return c * c * (3 - 2 * c) }
const fadeOf = (fade) => { const f = fade / 100, clear = 0.025 * Math.min(1, f / 0.2), width = 0.4 * f; return { clear, width, at: (u) => (f ? smooth01((Math.min(u, 1 - u) - clear) / width) : 1) } }
const fadeStops = (F) => { const s = []; for (let i = 0; i <= 8; i++) s.push(Math.min(0.5, F.clear + (F.width * i) / 8)); return [...new Set([0, ...s, ...s.map((v) => 1 - v).reverse(), 1])].map((u) => [u, F.at(u)]) }

// The lines, back to front: baseline y and the height of each point above it.
function shape(t, o, bottom) {
  const { z, nx, ny, min, max } = t, L = o.lines, tilt = (o.tilt * Math.PI) / 180, room = bottom - TOP, deep = Math.min((AREA.y1 - AREA.y0) * Math.sin(tilt), room * 0.92), rise = Math.cos(tilt) / Math.cos(Math.PI / 3)
  const drop = 0.1 - 0.075 * Math.min(1, o.fade / 20), F = fadeOf(o.fade), sigma = (o.smooth / 100) ** 1.5 * 16, r = Math.ceil(sigma * 2.5), w = []; for (let i = -r; i <= r; i++) w.push(sigma ? Math.exp(-0.5 * (i / sigma) ** 2) : 1)
  const rows = []
  for (let i = 0; i < L; i++) {
    const f = (i / (L - 1)) * (ny - 1), j = Math.min(ny - 2, f | 0), q = f - j, raw = new Float32Array(nx), h = new Float32Array(nx)
    for (let x = 0; x < nx; x++) raw[x] = z[j * nx + x] * (1 - q) + z[(j + 1) * nx + x] * q - min
    for (let x = 0; x < nx; x++) {
      let v = raw[x]
      if (r) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const X = x + k; if (X < 0 || X >= nx) continue; s += raw[X] * w[k + r]; n += w[k + r] } v = s / n }
      const u = x / (nx - 1), e = Math.min(1, Math.min(u, 1 - u) / drop); h[x] = v * e * e * (3 - 2 * e)
    }
    rows.push({ seen: F.at(i / (L - 1)), d: (deep * i) / (L - 1), h, top: h.reduce((a, b) => Math.max(a, b), 0) })
  }
  // Flat places stay flat: full height needs relief of at least 2% of the width. Nothing may leave the sheet.
  let amp = ((o.height / 100) * 430 * rise) / Math.max(max - min, o.km * 20)
  for (const R of rows) if (R.top > 0) amp = Math.min(amp, (room - deep + R.d) / R.top)
  const up = Math.max(0, ...rows.map((R) => R.top * amp - R.d)), front = Math.min(bottom, (TOP + bottom) / 2 + 100 + (deep + up) / 2)
  for (const R of rows) { R.y = front - deep + R.d; for (let x = 0; x < nx; x++) R.h[x] *= amp }
  return { rows, nx, stroke: Math.max(2.6, 300 / L), reach: Math.max(1, (max - min) * amp), y0: front - deep - up, y1: front }
}
// Straight segments at smoothing 0, otherwise curves through the midpoints.
function trace(R, nx, smooth, move, line, curve, grow = 1) {
  const X = (i) => AREA.x0 + ((AREA.x1 - AREA.x0) * i) / (nx - 1), Y = (i) => R.y - R.h[i] * grow
  move(X(0), Y(0))
  if (!smooth) { for (let i = 1; i < nx; i++) line(X(i), Y(i)); return }
  for (let i = 1; i < nx - 1; i++) curve(X(i), Y(i), (X(i) + X(i + 1)) / 2, (Y(i) + Y(i + 1)) / 2)
  line(X(nx - 1), Y(nx - 1))
}

// Gradients are placed on the sheet, not on each shape, so the fill that hides the lines behind matches the background exactly.
const BACK = { down: [0, 0, 0, H], diagonal: [0, 0, W, H], centre: [W / 2, 1250, 0, 1720] }
const across = [AREA.x0, 0, AREA.x1, 0]
// Height above the baseline is altitude, so a vertical gradient that starts at each line's own baseline colours by altitude.
const climb = (R, s, grow = 1) => [0, R.y, 0, R.y - Math.max(0.5, s.reach * grow)]

export function drawPoster(canvas, t, o, p = 1) {
  const g = canvas.getContext('2d'), { back, lines } = o.style, L = layout(g, o)
  const blend = (stops, [a, b, c, d], round) => { const q = round ? g.createRadialGradient(a, b, c, a, b, d) : g.createLinearGradient(a, b, c, d); stops.forEach((s, i) => q.addColorStop(i / (stops.length - 1), s)); return q }
  const plain = (f) => f.fill === 'solid' || f.stops.length < 2
  g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); g.globalAlpha = 1; g.lineJoin = g.lineCap = 'round'
  const sheet = plain(back) ? back.stops[0] : blend(back.stops, BACK[back.fill], back.fill === 'centre'); g.fillStyle = sheet; g.fillRect(0, 0, W, H)
  if (t) {
    // The lines get their own layer: each one clears what is behind it, then the whole layer fades at the sides.
    const layer = document.createElement('canvas'), page = g; layer.width = canvas.width; layer.height = canvas.height
    const s = shape(t, o, L.bottom); { const g = layer.getContext('2d'); g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); g.lineJoin = g.lineCap = 'round'; g.lineWidth = s.stroke
    g.strokeStyle = plain(lines) ? lines.stops[0] : lines.fill === 'across' ? blend(lines.stops, across) : lines.fill === 'depth' ? blend(lines.stops, [0, s.y0, 0, s.y1]) : '#000'
    for (let i = 0; i < s.rows.length; i++) {
      const k = Math.max(0, Math.min(1, (p * (o.lines + 26) - i) / 26)); if (!k) break
      const path = new Path2D(), grow = 1 - (1 - k) ** 3; trace(s.rows[i], s.nx, o.smooth, (x, y) => path.moveTo(x, y), (x, y) => path.lineTo(x, y), (a, b, x, y) => path.quadraticCurveTo(a, b, x, y), grow)
      if (!plain(lines) && lines.fill === 'altitude') g.strokeStyle = blend(lines.stops, climb(s.rows[i], s, grow))
      g.globalAlpha = 1; g.globalCompositeOperation = 'destination-out'; g.fill(path); g.globalCompositeOperation = 'source-over'
      g.globalAlpha = Math.min(1, k * 4) * s.rows[i].seen; g.stroke(path)
    }
    if (o.fade) { const m = g.createLinearGradient(AREA.x0, 0, AREA.x1, 0); for (const [u, a] of fadeStops(fadeOf(o.fade))) m.addColorStop(u, `rgba(0,0,0,${a})`); g.globalAlpha = 1; g.globalCompositeOperation = 'destination-in'; g.fillStyle = m; g.fillRect(0, 0, W, H) } }
    page.drawImage(layer, 0, 0, W, H)
  }
  g.globalAlpha = 1; g.textAlign = 'center'
  for (const r of L.rows) { g.letterSpacing = r.space + 'px'; g.font = `${r.font.weight} ${r.size}px ${r.font.stack}`; g.fillStyle = r.colour; g.fillText(r.words, r.x, r.y) }
}

const data = async (url) => { const b = new Uint8Array(await (await fetch(url)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return 'data:font/woff2;base64,' + btoa(s) }
export async function posterSvg(t, o) {
  const { back, lines } = o.style, L = layout(document.createElement('canvas').getContext('2d'), o), s = shape(t, o, L.bottom), n = (v) => +v.toFixed(1), x = (v) => v.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
  const stops = (c) => c.map((v, i) => `<stop offset="${+(i / (c.length - 1)).toFixed(3)}" stop-color="${v}"/>`).join(''), linear = (id, [a, b, c, d], inner) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${n(a)}" y1="${n(b)}" x2="${n(c)}" y2="${n(d)}"${inner}`
  const plain = (f) => f.fill === 'solid' || f.stops.length < 2, defs = [], flatB = plain(back), flatL = plain(lines), alt = !flatL && lines.fill === 'altitude'
  if (!flatB) { const b = BACK[back.fill]; defs.push(back.fill === 'centre' ? `<radialGradient id="back" gradientUnits="userSpaceOnUse" cx="${b[0]}" cy="${b[1]}" r="${b[3]}">${stops(back.stops)}</radialGradient>` : linear('back', b, `>${stops(back.stops)}</linearGradient>`)) }
  if (alt) { defs.push(`<linearGradient id="altitude">${stops(lines.stops)}</linearGradient>`); s.rows.forEach((R, i) => defs.push(linear('a' + i, climb(R, s), ' href="#altitude" xlink:href="#altitude"/>'))) }
  else if (!flatL) defs.push(linear('ink', lines.fill === 'across' ? across : [0, s.y0, 0, s.y1], `>${stops(lines.stops)}</linearGradient>`))
  if (o.fade) defs.push(linear('sides', across, `>${fadeStops(fadeOf(o.fade)).map(([u, a]) => `<stop offset="${+u.toFixed(4)}" stop-color="#fff" stop-opacity="${+a.toFixed(3)}"/>`).join('')}</linearGradient>`), `<mask id="edges" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#sides)"/></mask>`)
  const faces = []
  for (const f of new Set(L.rows.map((r) => r.font))) if (f.file) { const words = L.rows.filter((r) => r.font === f).map((r) => r.words).join(''); for (const set of /[Ā-ʺḀ-ỿ]/.test(words) ? ['latin', 'latin-ext'] : ['latin']) faces.push(`@font-face{font-family:"${f.name}";font-weight:${f.weight};src:url(${await data(`fonts/${f.file}-${set}.woff2`)})${set === 'latin-ext' ? ';unicode-range:U+100-2BA,U+1E00-1EFF' : ''}}`) }
  const paths = s.rows.map((R, i) => { let d = ''; trace(R, s.nx, o.smooth, (a, b) => (d += `M${n(a)} ${n(b)}`), (a, b) => (d += `L${n(a)} ${n(b)}`), (a, b, c, e) => (d += `Q${n(a)} ${n(b)} ${n(c)} ${n(e)}`)); return `<path d="${d}"${alt ? ` stroke="url(#a${i})"` : ''}${R.seen < 1 ? ` stroke-opacity="${+R.seen.toFixed(3)}"` : ''}/>` })
  const text = L.rows.map((r) => `<text x="${n(r.x)}" y="${n(r.y)}" font-family="${x(r.font.stack)}" font-size="${n(r.size)}" font-weight="${r.font.weight}" letter-spacing="${n(r.space)}" fill="${r.colour}">${x(r.words).replace(/ {2,}/g, (m) => ' '.repeat(m.length))}</text>`)
  const paper = flatB ? back.stops[0] : 'url(#back)'
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n<title>${x(o.title || 'Ridgelines')}</title>\n<desc>${creditFor(o.tiles)}</desc>\n${faces.length ? `<style>${faces.join('')}</style>\n` : ''}${defs.length ? `<defs>${defs.join('\n')}</defs>\n` : ''}<rect width="${W}" height="${H}" fill="${paper}"/>\n<g id="lines" fill="${paper}" stroke="${flatL ? lines.stops[0] : alt ? lines.stops[0] : 'url(#ink)'}" stroke-width="${n(s.stroke)}" stroke-linejoin="round" stroke-linecap="round"${o.fade ? ' mask="url(#edges)"' : ''}>\n${paths.join('\n')}\n</g>\n<g id="text" text-anchor="middle">\n${text.join('\n')}\n</g>\n</svg>\n`
}
