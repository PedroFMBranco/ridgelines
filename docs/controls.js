import { places, FONTS, EDGES, LINE_FILLS, BACK_FILLS, FACTS, TEXTS, PRESETS, preset } from './style.js'
import { drawPoster } from './poster.js'
const $ = (id) => document.getElementById(id)
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const k in props) k in e ? (e[k] = props[k]) : e.setAttribute(k, props[k]); e.append(...kids); return e }
const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 20 20'); p.setAttribute('d', d); s.append(p); return s }
const radio = (name, value, text, pick) => el('label', {}, el('input', { type: 'radio', name, value, onchange: () => pick(value) }), el('span', { className: 'cap' }, text))

export function tabs(opened) {
  const all = [...document.querySelectorAll('[role=tab]')], body = $('body')
  const go = (t, focus) => { for (const x of all) { const on = x === t; x.ariaSelected = on; x.tabIndex = on ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !on } body.scrollTop = 0; if (focus) t.focus(); opened(t.getAttribute('aria-controls')) }
  all.forEach((t, i) => { t.onclick = () => go(t); t.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(all[(i + d + all.length) % all.length], true) } } })
}

/** The colour and text controls. `get` returns the style, `set` replaces it, `changed` redraws the poster. */
export function lookControls({ edged, credit, get, set, changed, fillBar }) {
  const redraw = [], refresh = () => redraw.forEach((f) => f()), pressed = []

  const cards = Object.keys(PRESETS).map((name) => {
    const c = el('canvas', { width: 160, height: 200 }), b = el('button', { type: 'button', onclick: () => { set(preset(name, get())); refresh(); changed() } }, c, name)
    pressed.push(() => (b.ariaPressed = ['back', 'lines'].every((k) => [get()[k].fill, ...get()[k].stops].join() === PRESETS[name][k].join() && (get()[k].fill === 'solid' || places(get()[k]).every((v, i, p) => Math.abs(v - i / (p.length - 1)) < 0.006))))); $('presets').append(b)
    return [name, c]
  })
  redraw.push(() => pressed.forEach((f) => f()))
  // The thumbnails show the place in the frame, with fewer lines so they read at this size.
  let shown = null
  const thumbs = (t, opts) => { if (!t || $('colour').hidden || t.z === shown) return; shown = t.z; const o = opts(); for (const [name, c] of cards) { const style = preset(name); style.edge = get().edge; for (const k in style.show) style.show[k] = false; drawPoster(c, t, { ...o, style, lines: 20, smooth: 40, fade: 0, facts: '' }) } }

  for (const v in EDGES) $('edge').append(radio('edge', v, EDGES[v], () => { get().edge = v; edged(); shown = null; changed() }))
  redraw.push(() => ($('edge').querySelector(`[value=${get().edge}]`).checked = true))

  // A colour, or two to five of them along a bar. Drag a colour to move it, click it to change it, click the bar to add one.
  const mix = (a, b, q) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - q) + parseInt(b.slice(i, i + 2), 16) * q).toString(16).padStart(2, '0')).join('')
  const colourAt = (f, v) => { const p = places(f), i = p.findIndex((x) => x > v); return i < 0 ? f.stops.at(-1) : i === 0 ? f.stops[0] : mix(f.stops[i - 1], f.stops[i], (v - p[i - 1]) / (p[i] - p[i - 1] || 1)) }
  const fill = (box, key, fills, names, spare) => {
    const seg = el('div', { className: 'seg', role: 'radiogroup', ariaLabel: box.dataset.name + ' colour' }), ramp = el('div', { className: 'ramp' })
    let sel = 0
    for (const v in fills) seg.append(radio(key, v, fills[v], () => { const f = get()[key]; f.fill = v; if (v !== 'solid' && f.stops.length < 2) { f.stops.push(spare); delete f.at } refresh(); changed() }))
    const insert = (v) => { const f = get()[key], p = [...places(f)], c = colourAt(f, v), i = p.filter((x) => x <= v).length; f.stops.splice(i, 0, c); p.splice(i, 0, v); f.at = p; sel = i; refresh(); changed() }
    redraw.push(() => {
      const f = get()[key], solid = f.fill === 'solid', stops = solid ? f.stops.slice(0, 1) : f.stops, ends = names[f.fill] ?? [], track = el('div', { className: 'track' }), knobs = []
      seg.querySelector(`[value=${f.fill}]`).checked = true; ramp.classList.toggle('one', solid); sel = Math.min(sel, stops.length - 1)
      const label = (i) => (solid ? 'Colour' : `Colour ${i + 1} of ${stops.length}`), spot = el('input', { type: 'number', min: 0, max: 100, ariaLabel: 'Position of the selected colour' })
      const sync = () => { // after a colour moves or changes
        const p = places(f)
        track.style.setProperty('--g', `linear-gradient(90deg,${f.stops.map((c, i) => `${c} ${(p[i] * 100).toFixed(1)}%`).join(',')})`)
        knobs.forEach((k, i) => { k.parentElement.style.setProperty('--at', p[i]); k.style.background = f.stops[i]; k.ariaValueNow = Math.round(p[i] * 100); k.parentElement.classList.toggle('sel', !solid && i === sel) })
        if (document.activeElement !== spot) spot.value = Math.round((p[sel] ?? 0) * 100)
        pressed.forEach((q) => q())
      }
      const move = (i, v) => { const p = [...places(f)]; p[i] = Math.max(p[i - 1] ?? 0, Math.min(p[i + 1] ?? 1, Math.round(v * 1000) / 1000)); // never past a neighbour
        f.at = p; sync(); changed() }
      stops.forEach((c, i) => {
        const input = el('input', { type: 'color', value: c, tabIndex: -1, ariaLabel: `${box.dataset.name}: ${label(i)}`, oninput: (e) => { f.stops[i] = e.target.value; sync(); changed() } })
        const k = el('span', { className: 'knob', tabIndex: 0, role: solid ? 'button' : 'slider', ariaLabel: `${box.dataset.name}: ${label(i)}`, ariaValueMin: 0, ariaValueMax: 100, title: solid ? 'Change the colour' : 'Drag to move, click to change the colour' })
        const pick = () => input.click()
        let from = null
        k.onpointerdown = (e) => { if (e.button) return; sel = i; sync(); from = e.clientX; k.moved = false; if (!solid) k.setPointerCapture(e.pointerId) }
        k.onpointermove = (e) => { if (from === null || solid) return; if (!k.moved && Math.abs(e.clientX - from) < 4) return; k.moved = true; const r = track.getBoundingClientRect(); move(i, (e.clientX - r.left - 17) / (r.width - 34)) }
        k.onpointerup = k.onpointercancel = () => (from = null)
        k.onclick = () => { if (!k.moved) pick() }
        k.onfocus = () => { sel = i; sync() }
        k.onkeydown = (e) => { const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (d && !solid) { e.preventDefault(); move(i, places(f)[i] + (d * (e.shiftKey ? 10 : 1)) / 100) } else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick() } else if ((e.key === 'Delete' || e.key === 'Backspace') && !solid && stops.length > 2) { e.preventDefault(); drop(i) } }
        const s = el('span', { className: 'stop' }, input, k)
        if (!solid && stops.length > 2) s.append(el('button', { type: 'button', className: 'x', tabIndex: -1, ariaLabel: 'Remove ' + label(i), onclick: () => drop(i) }, icon('M5.500 5.500l9 9M14.500 5.500l-9 9')))
        knobs.push(k); track.append(s)
      })
      const drop = (i) => { const p = [...places(f)]; f.stops.splice(i, 1); p.splice(i, 1); f.at = p; sel = Math.max(0, i - 1); refresh(); changed() }
      track.onclick = (e) => { if (e.target !== track || solid || stops.length > 4) return; const r = track.getBoundingClientRect(), v = (e.clientX - r.left - 17) / (r.width - 34); if (v >= 0 && v <= 1) insert(Math.round(v * 1000) / 1000) }
      spot.oninput = () => { if (spot.value !== '' && +spot.value >= 0 && +spot.value <= 100) move(sel, +spot.value / 100) }; spot.onblur = () => (spot.value = Math.round(places(f)[sel] * 100)); spot.onfocus = () => spot.select()
      const edit = el('div', { className: 'edit' })
      if (!solid) edit.append(el('button', { type: 'button', title: 'Swap direction', ariaLabel: 'Swap direction', onclick: () => { const p = places(f).map((v) => Math.round((1 - v) * 1e4) / 1e4).reverse(); f.stops.reverse(); if (f.at) f.at = p; sel = stops.length - 1 - sel; refresh(); changed() } }, icon('M3 7h13M12.5 3.5 16 7l-3.500 3.500M17 13H4M7.500 9.500 4 13l3.500 3.500')),
        el('button', { type: 'button', title: 'Add a colour', ariaLabel: 'Add a colour', disabled: stops.length > 4, onclick: () => { const p = [0, ...places(f), 1]; let b = 0; p.forEach((v, i) => { if (i && v - p[i - 1] > p[b + 1] - p[b]) b = i - 1 }); insert(Math.round((p[b] + p[b + 1]) * 500) / 1000) } }, icon('M10 4v12M4 10h12')))
      ramp.replaceChildren(track, edit, ...(solid ? [] : [el('div', { className: 'ends' }, el('span', {}, ends[0]), el('label', { className: 'num' }, 'Position', spot, '%'), el('span', {}, ends[1]))]))
      sync()
    })
    box.append(seg, ramp)
  }
  fill($('line-fill'), 'lines', LINE_FILLS, { depth: ['Back', 'Front'], across: ['Left', 'Right'], altitude: ['Lowest', 'Highest'] }, '#ffb35c')
  fill($('back-fill'), 'back', BACK_FILLS, { down: ['Top', 'Bottom'], diagonal: ['Top left', 'Bottom right'], centre: ['Centre', 'Edge'] }, '#3a3f5c')

  // One block of text at a time.
  let k = 'title'
  const on = (b) => (b === 'facts' ? Object.keys(FACTS).some((f) => get().show[f]) : get().show[b]), t = () => get().text[k], sw = $('shown').querySelector('input')
  for (const b in TEXTS) $('pick').append(radio('block', b, TEXTS[b][0], () => { k = b; refresh() }))
  for (const f in FACTS) $('facts').append(el('label', { className: 'chip' }, el('input', { type: 'checkbox', value: f, onchange: (e) => { get().show[f] = e.target.checked; refresh(); changed() } }), el('span', { className: 'cap' }, FACTS[f])))
  FONTS.forEach((f, i) => { const l = radio('font', i, f.name, () => { t().font = i; changed() }); l.style.fontFamily = f.stack; $('fonts').append(l) })
  sw.onchange = () => { get().show[k] = sw.checked; refresh(); changed() }
  const size = $('size'), n = $('n-size'), resize = (v) => { t().size = v; size.value = v; fillBar(size); changed() }
  size.oninput = () => { resize(+size.value); n.value = size.value }; n.oninput = () => { if (n.value !== '' && +n.value >= +size.min && +n.value <= +size.max) resize(+n.value) }; n.onblur = () => (n.value = size.value); n.onfocus = () => n.select()
  size.ondblclick = () => { resize(TEXTS[k][3]); n.value = size.value }
  $('ink').oninput = () => { t().colour = $('ink').value; changed() }
  $('all').onclick = () => { for (const b in TEXTS) get().text[b].font = t().font; changed(); $('all').textContent = 'Done'; setTimeout(() => ($('all').textContent = 'Use for all text'), 1200) }
  const owed = $('owed'), copy = el('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(credit()); copy.firstChild.textContent = 'Copied' } catch { getSelection().selectAllChildren(owed.querySelector('q')) } setTimeout(() => (copy.firstChild.textContent = 'Copy the credit'), 1500) } }, el('span', { className: 'cap' }, 'Copy the credit'))
  redraw.push(() => {
    owed.classList.toggle('off', !get().show.credit)
    if (get().show.credit) owed.replaceChildren('The licence of the terrain asks for this credit.')
    else owed.replaceChildren(el('strong', {}, 'You are now responsible for the credit.'), ' The terrain is free to use, but its licence (CC BY 4.0) asks you to credit it wherever you share or print this poster, for example in the caption: ', el('q', {}, credit()), copy)
    for (const l of $('pick').children) { l.firstChild.checked = l.firstChild.value === k; l.classList.toggle('off', !on(l.firstChild.value)) }
    for (const w of $('words').children) w.classList.toggle('on', w.dataset.for === k)
    for (const l of $('facts').children) l.firstChild.checked = get().show[l.firstChild.value]
    $('shown').hidden = k === 'facts'; sw.checked = !!get().show[k]
    $('fonts').children[t().font].firstChild.checked = true
    size.min = n.min = TEXTS[k][1]; size.max = n.max = TEXTS[k][2]; size.value = n.value = t().size; fillBar(size); $('ink').value = t().colour
  })
  refresh()
  return { refresh, thumbs }
}
