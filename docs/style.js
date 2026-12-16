// Everything about how a poster looks, apart from the terrain and the view. Kept in the link, so it is checked when read.
export const FONTS = [
  { name: 'Helvetica', stack: '"Helvetica Neue",Helvetica,Arial,sans-serif', weight: 500, caps: true, space: 0.3 },
  { name: 'Oswald', file: 'oswald', weight: 500, caps: true, space: 0.22 },
  { name: 'Bebas Neue', file: 'bebas-neue', weight: 400, caps: true, space: 0.14 },
  { name: 'Playfair Display', file: 'playfair-display', weight: 500, caps: false, space: 0.03 },
  { name: 'Cormorant Garamond', file: 'cormorant-garamond', weight: 500, caps: true, space: 0.2 },
  { name: 'Space Mono', file: 'space-mono', weight: 400, caps: true, space: 0.12 },
  { name: 'Caveat', file: 'caveat', weight: 500, caps: false, space: 0.01 },
]
for (const f of FONTS) if (f.file) { f.stack = `"${f.name}",sans-serif`
  for (const [set, range] of [['latin', 'U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-206F,U+20AC,U+2122,U+2212'], ['latin-ext', 'U+100-130,U+132-151,U+154-2BA,U+1E00-1EFF']]) document.fonts.add(new FontFace(f.name, `url(fonts/${f.file}-${set}.woff2)`, { weight: '' + f.weight, unicodeRange: range })) }

export const LINE_FILLS = { solid: 'Solid', depth: 'Depth', across: 'Across', altitude: 'Altitude' }
export const BACK_FILLS = { solid: 'Solid', down: 'Down', diagonal: 'Diagonal', centre: 'Glow' }
export const EDGES = { square: 'Square', circle: 'Circle', hexagon: 'Hexagon' }
export const FACTS = { coords: 'Coordinates', top: 'Highest point', width: 'Width', looking: 'Direction', tilt: 'Tilt' }
export const TEXTS = { title: ['Title', 30, 220, 74], subtitle: ['Subtitle', 18, 120, 42], facts: ['Details', 16, 90, 33], credit: ['Credit', 18, 48, 23] }

/** Where each colour of a fill sits, 0 to 1. Evenly spread unless `at` says otherwise. */
export const places = (f) => f.at ?? f.stops.map((_, i) => (f.stops.length > 1 ? i / (f.stops.length - 1) : 0))

const make = (back, lines, ink, soft) => ({ back, lines, ink, soft })
export const PRESETS = {
  Black: make(['solid', '#000000'], ['solid', '#ffffff'], '#ffffff', '#9a9a9a'), Paper: make(['solid', '#f3efe4'], ['solid', '#191a1d'], '#191a1d', '#6f6b62'),
  Navy: make(['solid', '#10233f'], ['solid', '#f4e9d0'], '#f4e9d0', '#9fabbb'), Rust: make(['solid', '#8f3318'], ['solid', '#fbeedb'], '#fbeedb', '#e5b49f'),
  Dusk: make(['down', '#131a3a', '#5a2a5e', '#c4574d'], ['altitude', '#f0a07a', '#ffe9c9', '#ffffff'], '#fff3e0', '#f3c9b4'), Glacier: make(['down', '#e9f2f5', '#b9d3de'], ['altitude', '#1c4a63', '#2f86a6', '#0b1c2c'], '#12303f', '#456878'),
  Atlas: make(['solid', '#0d1b17'], ['altitude', '#2f8f5b', '#d9c26a', '#c9793f', '#ffffff'], '#eef3e6', '#9bb3a4'), Ember: make(['centre', '#4a1410', '#0c0505'], ['depth', '#7c2a1a', '#ff8a3c', '#ffe0a3'], '#ffdca8', '#c98a68'),
}
export function preset(name, old) {
  const p = PRESETS[name], t = {}
  for (const k in TEXTS) t[k] = { font: old?.text[k].font ?? 0, size: old?.text[k].size ?? TEXTS[k][3], colour: k === 'title' ? p.ink : p.soft }
  return { edge: old?.edge ?? 'square', back: { fill: p.back[0], stops: p.back.slice(1) }, lines: { fill: p.lines[0], stops: p.lines.slice(1) }, show: old?.show ?? { title: true, subtitle: true, coords: true, top: false, width: true, looking: true, tilt: false, credit: true }, text: t }
}
/** A style from outside, with anything unexpected replaced by the default. */
export function clean(s) {
  const d = preset('Black'), hex = (c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c), num = (v, a, b, e) => (Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : e)
  if (!s || typeof s !== 'object') return d
  for (const [k, fills] of [['back', BACK_FILLS], ['lines', LINE_FILLS]]) { const stops = Array.isArray(s[k]?.stops) ? s[k].stops.filter(hex).slice(0, 5) : []; if (stops.length) d[k] = { fill: Object.hasOwn(fills, s[k].fill) ? s[k].fill : 'solid', stops }
    const at = s[k]?.at; if (stops.length && Array.isArray(at) && at.length === stops.length && at.every((v, i) => Number.isFinite(v) && v >= 0 && v <= 1 && (!i || v >= at[i - 1]))) d[k].at = at }
  if (Object.hasOwn(EDGES, s.edge)) d.edge = s.edge
  for (const k in d.show) if (typeof s.show?.[k] === 'boolean') d.show[k] = s.show[k]
  for (const k in TEXTS) { const t = s.text?.[k]; if (t) d.text[k] = { font: FONTS[t.font] ? t.font : 0, size: num(t.size, TEXTS[k][1], TEXTS[k][2], TEXTS[k][3]), colour: hex(t.colour) ? t.colour : d.text[k].colour } }
  return d
}
export const fontsReady = (s, words) => Promise.all(Object.values(s.text).map((t) => FONTS[t.font]).filter((f) => f.file).map((f) => document.fonts.load(`${f.weight} 40px "${f.name}"`, words || 'A'))).catch(() => {})
