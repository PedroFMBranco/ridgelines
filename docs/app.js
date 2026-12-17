import * as maplibre from './vendor/maplibre-gl.mjs'
import { readArea, turned, metresPerMerc, TILES } from './terrain.js'
import { drawPoster, posterSvg, creditFor, within, AREA } from './poster.js'
import { clean, fontsReady } from './style.js'
import { lookControls, tabs } from './controls.js'
import { pack, unpack } from './link.js'
const $ = (id) => document.getElementById(id), maplibregl = maplibre.default?.Map ? maplibre.default : maplibre
const RATIO = (AREA.y1 - AREA.y0) / (AREA.x1 - AREA.x0), MIN = 6, MAX = 160 // km across the frame's window
const json = (f) => fetch('data/' + f).then((r) => r.json())
const [cellList, nodata, peaks] = await Promise.all([json('cells.json'), json('nodata.json'), json('peaks.json')])
const cells = new Set(cellList.map((c) => c.join())), has = (a, b) => cells.has(a + ',' + b)
const plain = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
peaks.forEach((p) => (p.key = plain(p[0] + ' ' + p[5])))

// Links are packed by link.js. The longer readable form still works: #lat,lon,km,bearing,tilt,lines,height,smoothing,fade,{title, subtitle, style}
const SLIDERS = ['tilt', 'lines', 'height', 'smooth', 'fade'], start = { lat: 35.3606, lon: 138.7274, km: 34, bearing: 0, title: null }
let style = clean()
{
  const put = (s) => {
    if (![s.lat, s.lon, s.km, s.bearing].every(Number.isFinite) || Math.abs(s.lat) > 85) return
    Object.assign(start, { lat: s.lat, lon: s.lon, km: Math.max(MIN, Math.min(MAX, s.km)), bearing: s.bearing })
    for (const id of SLIDERS) if (Number.isFinite(s[id])) $(id).value = s[id] // the slider keeps it in range
    if (typeof s.title === 'string') start.title = s.title.slice(0, 28)
    if (typeof s.subtitle === 'string') $('subtitle').value = s.subtitle.slice(0, 48)
    style = clean(s.style)
  }
  const text = location.hash.slice(1), short = unpack(text), h = text.split(',')
  if (short) put(short)
  else if (h.length >= 9) { const n = h.slice(0, 9).map(Number); let e = {}; try { e = JSON.parse(decodeURIComponent(h.slice(9).join(','))) ?? {} } catch {} put({ lat: n[0], lon: n[1], km: n[2], bearing: n[3], ...Object.fromEntries(SLIDERS.map((id, i) => [id, n[4 + i]])), title: e.t, subtitle: e.u, style: e.s }) }
}
let area = null, terrain = null, own = start.title !== null, ownAt = [start.lon, start.lat], job = null, timer, anim
if (own) $('title').value = start.title

const win = () => $('window').getBoundingClientRect().width
const zoomFor = (km, lat) => Math.log2(win() / (((km * 1000) / metresPerMerc(lat)) * 512))
const map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/dark', center: [start.lon, start.lat], zoom: zoomFor(start.km, start.lat), bearing: start.bearing, pitchWithRotate: false, maxPitch: 0, pixelRatio: Math.min(devicePixelRatio, 2), renderWorldCopies: true, attributionControl: { compact: true } })
map.touchZoomRotate.enableRotation(); map.touchPitch?.disable()
const place = () => { const c = map.getCenter().wrap(), width = win() / (512 * 2 ** map.getZoom()); return { lon: c.lng, lat: c.lat, width, km: (width * metresPerMerc(c.lat)) / 1000, bearing: (map.getBearing() + 360) % 360 } }

map.on('style.load', () => {
  const label = map.getStyle().layers.find((l) => l.type === 'symbol')?.id
  map.addSource('dem', { type: 'raster-dem', tiles: [TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 12, attribution: '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Terrain Tiles</a>' })
  map.addLayer({ id: 'relief', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.75, 'hillshade-highlight-color': '#8f949c', 'hillshade-shadow-color': '#000', 'hillshade-accent-color': '#222' } }, label)
  map.addSource('nodata', { type: 'geojson', data: nodata })
  const water = map.getStyle().layers.find((l) => l.type === 'fill' && l['source-layer'] === 'water')?.id // under the sea, so only land is tinted
  map.addLayer({ id: 'nodata', type: 'fill', source: 'nodata', paint: { 'fill-color': '#c46a2d', 'fill-opacity': 0.28, 'fill-antialias': false } }, water || label)
})

map.on('styleimagemissing', (e) => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }) })

const compass = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
const deg = (v, a, b) => Math.abs(v).toFixed(2) + '° ' + (v < 0 ? b : a)
function topPeak(p) { // best-known mountain inside the window
  const m = metresPerMerc(p.lat) / 360, b = (p.bearing * Math.PI) / 180; let best = null
  for (const k of peaks) { let dx = k[1] - p.lon; if (dx > 180) dx -= 360; if (dx < -180) dx += 360
    const e = dx * m, n = (k[2] - p.lat) * 111200; if (Math.abs(e) + Math.abs(n) > 4e5) continue
    const r = e * Math.cos(b) - n * Math.sin(b), f = e * Math.sin(b) + n * Math.cos(b)
    if (Math.abs(r) < p.km * 480 && Math.abs(f) < p.km * 480 * RATIO && (!best || k[4] < best[4] || (k[4] === best[4] && k[3] > best[3]))) best = k }
  return best
}
function facts(p, blank) {
  const s = style.show, f = []
  if (s.coords) f.push(`${deg(p.lat, 'N', 'S')}  ${deg(p.lon, 'E', 'W')}`)
  if (s.top && terrain && !blank) f.push(`up to ${Math.round(terrain.max).toLocaleString('en')} m`)
  if (s.width) f.push(`${Math.round(p.km)} km wide`)
  if (s.looking) f.push('looking ' + compass[Math.round(p.bearing / 45) % 8])
  if (s.tilt) f.push(`tilted ${$('tilt').value}°`)
  return f.join('   ')
}
const opts = (p = terrain.place) => ({ ...Object.fromEntries(SLIDERS.map((id) => [id, +$(id).value])), style, km: p.km, title: $('title').value, subtitle: $('subtitle').value, facts: facts(p), tiles: terrain?.usesTiles })
// Drawn at twice its size on screen: shrinking a larger picture makes false patterns in fine lines.
function sharpen() { const c = $('poster'), w = Math.min(2000, Math.round(c.clientWidth * devicePixelRatio) * 2); if (w && c.width !== w) { c.width = w; c.height = w * 1.25 } }
const paint = (p = 1) => { sharpen(); if (terrain && seen()) drawPoster($('poster'), terrain, opts(), p, true) }
// On a phone the poster is hidden behind the map until asked for, so nothing is drawn until then.
const seen = () => wide.matches || $('panel').classList.contains('open')
let queued = false
const repaint = () => { cancelAnimationFrame(anim); if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; const p = place(); area && !same(p) ? sheet(p) : paint() }) } }
// The same spot at the same zoom: a turn needs no new terrain.
const same = (p) => Math.abs(p.width / area.width - 1) < 1e-4 && Math.hypot(p.lon - area.lon, p.lat - area.lat) < (area.width * 360) / 2000
function busy(text, share) { const s = $('sheet').classList; s.add('busy'); s.remove('fail'); s.toggle('wait', share === undefined); $('doing').textContent = text; $('again').hidden = true; $('bar').firstElementChild.style.width = share === undefined ? '' : Math.round(share * 100) + '%'; $('see').textContent = 'Reading the terrain' }
function rest(text) { const s = $('sheet').classList; s.remove('wait'); s.toggle('busy', !!text); s.toggle('fail', !!text); if (text) $('doing').textContent = text; $('see').textContent = 'See the poster' }
function show() { cancelAnimationFrame(anim); if (matchMedia('(prefers-reduced-motion:reduce)').matches) return paint(1); const t0 = performance.now(), f = (t) => { const p = Math.min(1, Math.max(0, (t - t0) / 1100)); paint(p); if (p < 1) anim = requestAnimationFrame(f) }; anim = requestAnimationFrame(f) }
function say(text, bad) { $('state').textContent = text; $('info').classList.toggle('bad', !!bad) }
function ready(on) { for (const id of ['png', 'svg', 'link', 'see', 'enlarge', 'tab']) $(id).disabled = !on }
const fillBar = (e) => e.style.setProperty('--p', ((e.value - e.min) / (e.max - e.min)) * 100 + '%')
function values() { for (const id of ['rotate', ...SLIDERS]) { fillBar($(id)); if (document.activeElement !== $('n-' + id)) $('n-' + id).value = $(id).value } }

// Typed words stay while you adjust the frame, not when you leave for somewhere else.
const near = (p) => Math.hypot((p.lon - ownAt[0]) * Math.cos((p.lat * Math.PI) / 180), p.lat - ownAt[1]) * 111 <= p.km * 1.5
const nameAt = (p) => (p.km > MAX * 1.02 ? '' : own && near(p) ? $('title').value : topPeak(p)?.[0] ?? '')
// On the way to a new place, the preview is an empty sheet with that place's name and coordinates.
let blank = false
function sheet(p) { if (blank) return; blank = true; requestAnimationFrame(() => { blank = false; if (!area || same(p = place())) return; if (!own) $('title').value = nameAt(p); if (!seen()) return; cancelAnimationFrame(anim); sharpen(); drawPoster($('poster'), null, { ...opts(p), title: nameAt(p), subtitle: near(p) ? $('subtitle').value : '', facts: p.km > MAX * 1.02 ? '' : facts(p, true) }) }) }

function moved() {
  const p = place(); $('span').textContent = p.km < 10 ? p.km.toFixed(1) + ' km wide' : Math.round(p.km).toLocaleString('en') + ' km wide'
  $('north').textContent = 'Looking ' + compass[Math.round(p.bearing / 45) % 8].replace('north', 'N').replace('south', 'S').replace('east', 'E').replace('west', 'W').replace('-', '')
  $('rotate').value = Math.round(p.bearing) % 360; values(); $('ghost').textContent = area && !same(p) ? nameAt(p) : $('title').value
  if (!area) return
  if (same(p)) { if (p.bearing !== terrain.place.bearing) { cut(p); repaint() } }
  else { sheet(p); if (!job) { ready(false); busy('Waiting for the map to stop') } }
}
function cut(p) { terrain = Object.assign(turned(area, p.bearing, RATIO, style.edge === 'square' ? undefined : (u, v) => within(style.edge, u, v) > 0), { place: { ...p, lon: area.lon, lat: area.lat } }) }
function tell() { const f = Math.round(terrain.filled * 100), flat = terrain.max - terrain.min < 1; say(flat ? 'Nothing but water or flat ground here' : f > 98 ? 'Coarser terrain here' : f > 2 ? `${f}% filled with coarser terrain` : '15 m terrain', flat) }
async function load() {
  const p = place()
  if (area && same(p)) { if (job) { job.abort(); job = null } if (p.bearing !== terrain.place.bearing) cut(p); name(p); rest(); ready(true); tell(); hash(); return repaint() }
  job?.abort(); job = null; ready(false)
  if (p.km > MAX * 1.02) { const m = `Zoom in to ${MAX} km or less`; rest(m); return say(m, true) }
  if (p.km < MIN * 0.98) { const m = `Zoom out to ${MIN} km or more`; rest(m); return say(m, true) }
  const me = (job = new AbortController()); say('Reading the terrain'); busy('Finding the terrain files')
  try {
    const a = await readArea({ ...p, has, signal: me.signal, progress: (n, of, fill) => { if (me === job) busy(fill ? `Filling the gaps: ${Math.min(n + 1, of)} of ${of}` : `Reading the terrain: file ${Math.min(n + 1, of)} of ${of}`, fill ? 0.6 + (0.4 * n) / of : 0.06 + (0.54 * n) / of) } })
    if (me !== job) return
    job = null; area = Object.assign(a, { lon: p.lon, lat: p.lat, width: p.width }); cut({ ...p, bearing: place().bearing }); name(p)
    rest(); ready(true); tell(); moved(); look.thumbs(terrain, opts); if (same(place())) { hash(); show() }
    if (document.body.classList.contains('full') && !$('big').open) { document.title = ($('title').value || 'Poster') + ' | Ridgelines'; zoomed = false; $('big').showModal(); document.activeElement?.blur(); enlarge() }
  } catch (e) { if (me !== job || e.name === 'AbortError') return; job = null; document.body.classList.remove('full'); console.warn(e); rest('The terrain did not load.'); $('again').hidden = false; say('The terrain did not load', true) }
}
function name(p) {
  if (!near(p)) { own = false; ownAt = [p.lon, p.lat]; $('subtitle').value = '' }
  if (!own) $('title').value = topPeak(p)?.[0] ?? ''
  $('ghost').textContent = $('title').value
}
function hash() {
  const p = terrain.place, s = { lat: p.lat, lon: p.lon, km: p.km, bearing: Math.round(p.bearing) % 360, title: own ? $('title').value : null, subtitle: $('subtitle').value, style }
  for (const id of SLIDERS) s[id] = +$(id).value
  history.replaceState(null, '', '#' + pack(s))
}
// MapLibre misses a mouse release outside the map, for example over the panel, and keeps dragging. Hand it over.
let held = false
map.getCanvasContainer().addEventListener('mousedown', () => { held = true }, true)
document.addEventListener('mouseup', (e) => { if (held && !map.getCanvasContainer().contains(e.target)) map.getCanvas().dispatchEvent(new MouseEvent('mouseup', e)); held = false }, true)
map.on('move', moved); map.on('moveend', () => { clearTimeout(timer); timer = setTimeout(load, 350) })
// A new window size changes the frame's size on screen, so zoom to keep the same ground inside it.
new ResizeObserver(() => { if (area && same({ ...place(), width: area.width })) map.jumpTo({ zoom: Math.log2(win() / (512 * area.width)) }); clearTimeout(timer); timer = setTimeout(load, 350) }).observe($('stage'))
$('again').onclick = load; $('rotate').oninput = () => map.jumpTo({ bearing: +$('rotate').value })

const fly = (k) => { own = false; const alt = k[3]; map.flyTo({ center: [k[1], k[2]], zoom: zoomFor(alt > 3000 ? 32 : 24, k[2]), duration: matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 1800 }) }
let hits = [], sel = -1
function list() { const q = plain($('q').value.trim()); hits = q ? peaks.filter((p) => p.key.includes(q)).sort((a, b) => b.key.startsWith(q) - a.key.startsWith(q) || a[4] - b[4] || b[3] - a[3]).slice(0, 6) : []; sel = hits.length ? 0 : -1; render() }
function render() { $('hits').replaceChildren(...hits.map((p, i) => { const li = document.createElement('li'); li.role = 'option'; li.ariaSelected = i === sel; li.append(p[0]); const s = document.createElement('span'); s.textContent = p[3] ? p[3].toLocaleString('en') + ' m' : ''; li.append(s); li.onpointerdown = (e) => { e.preventDefault(); pick(i) }; return li })); if ($('q').value.trim() && !hits.length) { const li = document.createElement('li'); li.textContent = 'Not in the list. Find it on the map.'; $('hits').append(li) } $('hits').hidden = !$('q').value.trim(); $('q').ariaExpanded = !$('hits').hidden }
function pick(i) { if (!hits[i]) return; fly(hits[i]); $('q').value = ''; $('q').blur(); hits = []; render() }
$('q').oninput = list; $('q').onblur = () => ($('hits').hidden = true); $('q').onfocus = list
$('q').onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % (hits.length || 1); render() } else if (e.key === 'Enter') pick(sel); else if (e.key === 'Escape') { $('q').value = ''; render() } }

const turn = (d) => map.easeTo({ bearing: Math.round((map.getBearing() + d) / 45) * 45, duration: 400 })
$('left').onclick = () => turn(-45); $('right').onclick = () => turn(45); $('north').onclick = () => map.easeTo({ bearing: 0, duration: 400 })
let later
const changed = () => { values(); repaint(); clearTimeout(later); later = setTimeout(() => terrain && hash(), 250); fontsReady(style, $('title').value + $('subtitle').value).then(repaint) }
for (const id of SLIDERS) $(id).oninput = changed
for (const id of ['rotate', ...SLIDERS]) { // typing a number, and double-click for the usual value
  const s = $(id), n = $('n-' + id), go = () => s.dispatchEvent(new Event('input'))
  n.oninput = () => { if (n.value !== '' && +n.value >= +s.min && +n.value <= +s.max) { s.value = n.value; go() } }
  n.onblur = () => (n.value = s.value); n.onfocus = () => n.select(); s.ondblclick = () => { s.value = s.defaultValue; go() }
}
$('reset-shape').onclick = () => { for (const id of SLIDERS.slice(1)) $(id).value = $(id).defaultValue; changed() }
const here = () => { if (terrain) ownAt = [terrain.place.lon, terrain.place.lat] }
$('title').oninput = () => { own = true; here(); $('ghost').textContent = $('title').value; changed() }
$('subtitle').oninput = () => { here(); changed() }
// The shape decides which ground counts, so the highest point and the colours by altitude follow it.
const edged = () => { $('window').dataset.edge = style.edge; map.triggerRepaint(); if (terrain) { cut(terrain.place); tell() } }
$('window').dataset.edge = style.edge
const look = lookControls({ edged, credit: () => creditFor(terrain?.usesTiles), get: () => style, set: (s) => (style = s), changed, fillBar }); tabs((id) => id === 'colour' && look.thumbs(terrain, opts))

const file = (ext) => `ridgeline-${plain($('title').value.trim() || 'poster').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.${ext}`
const keep = (blob, ext) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file(ext); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
const picture = async (w) => { await fontsReady(style, $('title').value + $('subtitle').value); const c = document.createElement('canvas'); c.width = w; c.height = w * 1.25; drawPoster(c, terrain, opts()); return new Promise((ok) => c.toBlob(ok, 'image/png')) }
$('png').onclick = async () => keep(await picture(3200), 'png')
$('svg').onclick = async () => { await fontsReady(style, $('title').value + $('subtitle').value); keep(new Blob([await posterSvg(terrain, opts())], { type: 'image/svg+xml' }), 'svg') }
// A real address, so the poster can be reloaded and shared from its own tab.
$('tab').onclick = $('tab2').onclick = () => { hash(); window.open(viewUrl('full'), '_blank', 'noopener') }

// Main view: the map, or the poster with the map small in the panel. The map itself never moves or resizes, so the frame stays exact.
const mini = $('mini').firstElementChild, wide = matchMedia('(min-width:1001px)')
let posterFirst = false
// ?view=poster opens on the poster: in the main area on a wide window, as its own screen on a phone. ?view=full shows nothing but the poster.
function viewUrl(view) { const u = new URL(location.href); view ? u.searchParams.set('view', view) : u.searchParams.delete('view'); return u }
const keepView = (poster) => history.replaceState(null, '', viewUrl(poster ? 'poster' : ''))
function tiny() { // copies the part of the map around the frame; only works while the map is drawing
  if (!posterFirst) return
  const c = map.getCanvas(), q = c.width / c.clientWidth, m = c.getBoundingClientRect(), f = $('frame').getBoundingClientRect(), w = $('window').getBoundingClientRect(), d = devicePixelRatio
  $('mini').style.aspectRatio = m.width / m.height
  const W = Math.round(mini.clientWidth * d), H = Math.round(mini.clientHeight * d); if (!W) return
  if (mini.width !== W || mini.height !== H) { mini.width = W; mini.height = H }
  const k = (f.height * 1.16) / H, sw = W * k, sh = H * k, sx = f.left - m.left + f.width / 2 - sw / 2, sy = f.top - m.top + f.height / 2 - sh / 2, g = mini.getContext('2d'), X = (x) => (x - m.left - sx) / k, Y = (y) => (y - m.top - sy) / k
  g.fillStyle = '#0e0f11'; g.fillRect(0, 0, W, H); g.drawImage(c, sx * q, sy * q, sw * q, sh * q, 0, 0, W, H)
  g.strokeStyle = '#fff'; g.lineWidth = 1.5 * d; g.setLineDash([]); g.strokeRect(X(f.left), Y(f.top), f.width / k, f.height / k)
  const x = X(w.left), y = Y(w.top), a = w.width / k, b = w.height / k, h = (a * Math.sqrt(3)) / 4, cy = y + b / 2; g.lineWidth = d; g.setLineDash([4 * d, 3 * d]); g.beginPath()
  if (style.edge === 'circle') g.arc(x + a / 2, cy, b / 2, 0, 7)
  else if (style.edge === 'hexagon') { g.moveTo(x, cy); g.lineTo(x + a / 4, cy - h); g.lineTo(x + (3 * a) / 4, cy - h); g.lineTo(x + a, cy); g.lineTo(x + (3 * a) / 4, cy + h); g.lineTo(x + a / 4, cy + h); g.closePath() }
  else g.rect(x, y, a, b)
  g.stroke()
}
function mainView(poster) {
  posterFirst = poster && wide.matches; document.body.classList.toggle('poster-first', posterFirst); $('mini').hidden = !posterFirst
  if (posterFirst) $('easel').append($('sheet')); else $('top').append($('sheet'))
  document.querySelector(`[name=main][value=${posterFirst ? 'poster' : 'map'}]`).checked = true
  if (area && !same(place())) sheet(place()); else repaint()
  map.triggerRepaint()
}
for (const r of document.getElementsByName('main')) r.onchange = () => { mainView(r.value === 'poster'); keepView(posterFirst) }
$('mini').onclick = () => { mainView(false); keepView(false); document.querySelector('[name=main][value=map]').focus() }
map.on('render', tiny); wide.addEventListener('change', () => mainView(false)); addEventListener('resize', () => { if (posterFirst) { repaint(); map.triggerRepaint() } })

const view = $('view'), full = $('full'); let zoomed = false
function enlarge() { // fits the screen, or twice that when zoomed in
  const d = Math.min(devicePixelRatio, 2), fit = Math.min(innerHeight - (innerWidth < 1001 ? 90 : 24), (innerWidth - 16) * 1.25), h = zoomed ? fit * 2.2 : fit
  full.height = Math.round(h * d); full.width = Math.round(h * 0.8 * d); full.style.height = h + 'px'; full.style.width = h * 0.8 + 'px'; view.classList.toggle('in', zoomed); $('actual').textContent = zoomed ? 'Zoom out' : 'Zoom in'; drawPoster(full, terrain, opts())
}
function zoom(x = 0.5, y = 0.5) { zoomed = !zoomed; enlarge(); if (zoomed) view.scrollTo(view.scrollWidth * x - innerWidth / 2, view.scrollHeight * y - innerHeight / 2) }
$('enlarge').onclick = $('poster').onclick = () => { if (!terrain || $('enlarge').disabled) return; zoomed = false; $('big').showModal(); document.activeElement?.blur(); enlarge() }
full.onclick = (e) => { const r = full.getBoundingClientRect(); zoom((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) }
// Leaving the poster's own tab, with Edit or Escape, opens the editor on it.
$('big').addEventListener('close', () => { if (!document.body.classList.contains('full')) return; document.body.classList.remove('full'); document.title = 'Ridgelines: turn any place into a poster'; if (wide.matches) mainView(true); else { $('panel').classList.add('open'); repaint() } keepView(true) })
$('edit').onclick = () => $('big').close()
$('actual').onclick = () => zoom(); $('shut').onclick = () => $('big').close(); addEventListener('resize', () => $('big').open && enlarge())
view.onclick = (e) => { if (e.target === view && !document.body.classList.contains('full')) $('big').close() }
$('link').onclick = async () => { hash(); try { await navigator.clipboard.writeText(location.href); $('link').textContent = 'Copied' } catch { $('link').textContent = 'Copy it from the address bar' } setTimeout(() => ($('link').textContent = 'Copy link'), 2000) }
$('see').onclick = () => { $('panel').classList.add('open'); keepView(true); show(); $('close').focus() }; $('close').onclick = () => { $('panel').classList.remove('open'); keepView(false); $('see').focus() }
const view0 = new URLSearchParams(location.search).get('view')
if (view0 === 'full') document.body.classList.add('full')
if (view0 === 'poster') wide.matches ? mainView(true) : $('panel').classList.add('open')
moved(); ready(false); busy('Loading the map'); drawPoster($('poster'), null, { ...opts(place()), title: '', subtitle: '', facts: '' }); fontsReady(style).then(repaint); window.app = { map, get terrain() { return terrain } }
