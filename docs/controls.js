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
  const thumbs = (t, opts) => { if (!t || $('colour').hidden || t.z === shown) return; shown = t.z; const o = opts(); for (const [name, c] of cards) { const style = preset(name); style.edge = get().edge; for (const k in style.show) style.show[k] = false; drawPoster(c, t, { ...o, style, lines: 20, smooth: 40, fade: 0, facts: '' }, 1, true) } }

  for (const v in EDGES) $('edge').append(radio('edge', v, EDGES[v], () => { get().edge = v; edged(); shown = null; changed() }))
  redraw.push(() => ($('edge').querySelector(`[value=${get().edge}]`).checked = true))

  // One colour, or a gradient: a bar with a pin per colour, and a row per colour with its swatch, position and remove button.
  const mix = (a, b, q) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - q) + parseInt(b.slice(i, i + 2), 16) * q).toString(16).padStart(2, '0')).join('')
  const fill = (box, key, fills, names, spare) => {
    const name = box.dataset.name, seg = el('div', { className: 'seg', role: 'radiogroup', ariaLabel: name + ' colour' }), ramp = el('div', { className: 'ramp' })
    for (const v in fills) seg.append(radio(key, v, fills[v], () => { const f = get()[key]; f.fill = v; if (v !== 'solid' && f.stops.length < 2) { f.stops.push(spare); delete f.at } refresh(); changed() }))
    let fresh = null // the colour just added, so its row can be pointed out
    redraw.push(() => {
      const f = get()[key], solid = f.fill === 'solid'
      seg.querySelector(`[value=${f.fill}]`).checked = true
      if (solid) return ramp.replaceChildren(el('div', { className: 'row' }, el('label', { htmlFor: key + '-one' }, 'Colour'), el('input', { id: key + '-one', type: 'color', value: f.stops[0], oninput: (e) => { f.stops[0] = e.target.value; pressed.forEach((q) => q()); changed() } })))

      const at = places(f), items = f.stops.map((c, i) => ({ c, p: at[i] })), bar = el('div', { className: 'bar', title: 'Click to add a colour here' }), rows = el('div', { className: 'stops' }), even = el('button', { type: 'button', className: 'reset', onclick: () => { delete f.at; refresh(); changed() } }, 'Space evenly')
      // Rows keep their order while a colour moves past another one. They are sorted when it is let go.
      const store = () => { const s = [...items].sort((a, b) => a.p - b.p); f.stops = s.map((x) => x.c); f.at = s.map((x) => x.p); bar.style.setProperty('--g', `linear-gradient(90deg,${s.map((x) => `${x.c} ${(x.p * 100).toFixed(1)}%`).join(',')})`) }
      const show = (x) => { x.pin.style.setProperty('--at', x.p); x.pin.style.background = x.row.style.color = x.swatch.value = x.c; x.slide.value = x.p * 100; fillBar(x.slide); if (document.activeElement !== x.num) x.num.value = Math.round(x.p * 100) }
      const move = (x, v) => { x.p = Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000; show(x); store(); even.hidden = false; pressed.forEach((q) => q()); changed() }
      const settle = () => {
        if (!items.some((x, i) => i && x.p < items[i - 1].p)) return
        const on = document.activeElement, x = items.find((y) => y.row.contains(on)), n = [...items].sort((a, b) => a.p - b.p).indexOf(x)
        store(); refresh(); if (n >= 0) ramp.querySelectorAll('.stop')[n].querySelector(`[type=${on.type}]`)?.focus()
      }
      const add = (v) => { if (items.length > 4) return; const s = [...items].sort((a, b) => a.p - b.p), n = s.findIndex((x) => x.p > v), c = n < 0 ? s.at(-1).c : n === 0 ? s[0].c : mix(s[n - 1].c, s[n].c, (v - s[n - 1].p) / (s[n].p - s[n - 1].p || 1)); fresh = { c, p: Math.round(v * 1000) / 1000 }; s.push(fresh); s.sort((a, b) => a.p - b.p); f.stops = s.map((x) => x.c); f.at = s.map((x) => x.p); refresh(); changed() }
      items.forEach((x, i) => {
        const label = `${name}, colour ${i + 1}`
        x.swatch = el('input', { type: 'color', ariaLabel: label, title: 'Change the colour', oninput: () => { x.c = x.swatch.value; show(x); store(); pressed.forEach((q) => q()); changed() } })
        x.slide = el('input', { type: 'range', min: 0, max: 100, step: 1, ariaLabel: label + ', position', oninput: () => move(x, x.slide.value / 100), onchange: settle })
        x.num = el('input', { type: 'number', min: 0, max: 100, ariaLabel: label + ', exact position', oninput: () => { if (x.num.value !== '' && +x.num.value >= 0 && +x.num.value <= 100) move(x, x.num.value / 100) }, onfocus: () => x.num.select(), onblur: () => { x.num.value = Math.round(x.p * 100); settle() } })
        x.row = el('div', { className: 'stop' }, x.swatch, x.slide, el('span', { className: 'num' }, x.num, '%'), el('button', { type: 'button', className: 'x', title: items.length > 2 ? 'Remove' : 'A gradient needs two colours', ariaLabel: 'Remove ' + label, disabled: items.length < 3, onclick: () => { items.splice(items.indexOf(x), 1); store(); refresh(); changed() } }, icon('M5.500 5.500l9 9M14.500 5.500l-9 9')))
        x.pin = el('i', { className: 'pin' })
        const lit = (on) => { x.row.classList.toggle('lit', on); x.pin.classList.toggle('lit', on) }
        x.row.onpointerenter = x.pin.onpointerenter = () => lit(true); x.row.onpointerleave = x.pin.onpointerleave = () => lit(false); x.row.onfocusin = () => lit(true); x.row.onfocusout = () => lit(false)
        x.pin.onpointerdown = (e) => { if (e.button) return; e.preventDefault(); x.held = true; lit(true); try { x.pin.setPointerCapture(e.pointerId) } catch {} }
        x.pin.onpointermove = (e) => { if (!x.held) return; const r = bar.getBoundingClientRect(); move(x, (e.clientX - r.left) / r.width) }
        x.pin.onpointerup = x.pin.onpointercancel = () => { if (x.held) { x.held = false; lit(false); settle() } }
        if (fresh && fresh.p === x.p && fresh.c === x.c) { x.row.classList.add('new'); fresh = null }
        show(x); bar.append(x.pin); rows.append(x.row)
      })
      bar.onclick = (e) => { if (e.target !== bar) return; const r = bar.getBoundingClientRect(); add((e.clientX - r.left) / r.width) }
      store(); if (at.every((v, i) => Math.abs(v - i / (at.length - 1)) < 0.006)) delete f.at
      const [a, b] = names[f.fill]
      ramp.replaceChildren(bar, el('div', { className: 'ends' }, el('span', {}, a), el('span', {}, b)), rows, el('div', { className: 'acts' },
        el('button', { type: 'button', className: 'reset', disabled: items.length > 4, onclick: () => { const p = [0, ...items.map((x) => x.p), 1]; let g = 0; p.forEach((v, i) => { if (i && v - p[i - 1] > p[g + 1] - p[g] + 1e-6) g = i - 1 }); add((p[g] + p[g + 1]) / 2) } }, 'Add colour'),
        el('button', { type: 'button', className: 'reset', onclick: () => { for (const x of items) x.p = Math.round((1 - x.p) * 1e4) / 1e4; items.reverse(); store(); refresh(); changed() } }, 'Reverse'),
        even))
      even.hidden = !f.at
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
