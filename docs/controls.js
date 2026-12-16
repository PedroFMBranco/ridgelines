import { FONTS, EDGES, LINE_FILLS, BACK_FILLS, FACTS, TEXTS, PRESETS, preset } from './style.js'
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
    pressed.push(() => (b.ariaPressed = ['back', 'lines'].every((k) => [get()[k].fill, ...get()[k].stops].join() === PRESETS[name][k].join()))); $('presets').append(b)
    return [name, c]
  })
  redraw.push(() => pressed.forEach((f) => f()))
  // The thumbnails show the place in the frame, with fewer lines so they read at this size.
  let shown = null
  const thumbs = (t, opts) => { if (!t || $('colour').hidden || t.z === shown) return; shown = t.z; const o = opts(); for (const [name, c] of cards) { const style = preset(name); style.edge = get().edge; for (const k in style.show) style.show[k] = false; drawPoster(c, t, { ...o, style, lines: 20, smooth: 40, fade: 0, facts: '' }) } }

  for (const v in EDGES) $('edge').append(radio('edge', v, EDGES[v], () => { get().edge = v; edged(); shown = null; changed() }))
  redraw.push(() => ($('edge').querySelector(`[value=${get().edge}]`).checked = true))

  // A colour, or two to five of them along a bar.
  const fill = (box, key, fills, names, spare) => {
    const seg = el('div', { className: 'seg', role: 'radiogroup', ariaLabel: box.dataset.name + ' colour' }), ramp = el('div', { className: 'ramp' })
    for (const v in fills) seg.append(radio(key, v, fills[v], () => { const f = get()[key]; f.fill = v; if (v !== 'solid' && f.stops.length < 2) f.stops.push(spare); refresh(); changed() }))
    redraw.push(() => {
      const f = get()[key], solid = f.fill === 'solid', stops = solid ? f.stops.slice(0, 1) : f.stops, ends = names[f.fill] ?? [], track = el('div', { className: 'track' })
      seg.querySelector(`[value=${f.fill}]`).checked = true; ramp.classList.toggle('one', solid)
      const bar = () => track.style.setProperty('--g', `linear-gradient(90deg,${f.stops.join(',')})`)
      bar()
      stops.forEach((c, i) => {
        const label = solid ? 'Colour' : i === 0 ? ends[0] : i === stops.length - 1 ? ends[1] : 'Colour ' + (i + 1)
        const s = el('span', { className: 'stop' }, el('input', { type: 'color', value: c, title: label, ariaLabel: `${box.dataset.name}: ${label}`, oninput: (e) => { f.stops[i] = e.target.value; bar(); pressed.forEach((q) => q()); changed() } }))
        if (!solid && stops.length > 2) s.append(el('button', { type: 'button', className: 'x', ariaLabel: 'Remove ' + label, onclick: () => { f.stops.splice(i, 1); refresh(); changed() } }, icon('M5.500 5.500l9 9M14.500 5.500l-9 9')))
        track.append(s)
      })
      const edit = el('div', { className: 'edit' })
      if (!solid) edit.append(el('button', { type: 'button', title: 'Swap direction', ariaLabel: 'Swap direction', onclick: () => { f.stops.reverse(); refresh(); changed() } }, icon('M3 7h13M12.5 3.5 16 7l-3.500 3.500M17 13H4M7.500 9.500 4 13l3.500 3.500')), el('button', { type: 'button', title: 'Add a colour', ariaLabel: 'Add a colour', disabled: stops.length > 4, onclick: () => { f.stops.push(f.stops.at(-1)); refresh(); changed() } }, icon('M10 4v12M4 10h12')))
      ramp.replaceChildren(track, edit, ...(solid ? [] : [el('div', { className: 'ends' }, ...ends.map((e) => el('span', {}, e)))]))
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
