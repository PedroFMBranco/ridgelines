// Draws the paper and the lines with WebGL, for the pictures on screen that change many times a second.
// Same shapes as the 2D drawing in poster.js, which still makes the files. Phones are slow at large 2D paths and fast at triangles.
const VERT = `#version 300 es
in vec4 v; out vec2 at; out float up, a; uniform vec2 sheet;
void main(){ at = v.xy; up = v.z; a = v.w; gl_Position = vec4(v.x / sheet.x * 2. - 1., 1. - v.y / sheet.y * 2., 0, 1); }`
// a below 0 is paper, which hides the lines behind; anything else is ink and how see-through it is.
const FRAG = `#version 300 es
precision highp float; in vec2 at; in float up, a; out vec4 c; uniform vec4 back, ink; uniform int round_, kind; uniform sampler2D ramp;
float along(vec4 g, vec2 p){ vec2 d = g.zw - g.xy; return dot(p - g.xy, d) / dot(d, d); }
void main(){
  if (a < 0.) c = vec4(texture(ramp, vec2(round_ == 1 ? distance(at, back.xy) / back.w : along(back, at), .25)).rgb, 1);
  else c = vec4(texture(ramp, vec2(kind == 1 ? up : along(ink, at), .75)).rgb * a, a);
}`
let gl = null, u, room = 0, shown = '', broken = false
function start() {
  const c = document.createElement('canvas'); gl = c.getContext('webgl2', { alpha: false, antialias: true, depth: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: true }); if (!gl) return false
  const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); gl.attachShader(p, h) }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return false
  gl.useProgram(p); u = (n) => gl.getUniformLocation(p, n); const at = Object.fromEntries(['sheet', 'back', 'ink', 'round_', 'kind'].map((n) => [n, u(n)])); u = at
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer())
  const v = gl.getAttribLocation(p, 'v'); gl.enableVertexAttribArray(v); gl.vertexAttribPointer(v, 4, gl.FLOAT, false, 0, 0)
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); room = 0; shown = ''
  return true
}
// Two rows of colour: the paper and the ink.
let strip
function ramps(fills) {
  const key = JSON.stringify(fills); if (key === shown) return; shown = key
  strip ??= Object.assign(document.createElement('canvas'), { width: 1024, height: 2 }); const g = strip.getContext('2d', { willReadFrequently: true })
  fills.forEach((f, i) => { const q = g.createLinearGradient(0, 0, 1024, 0); f.forEach(([at, colour]) => q.addColorStop(at, colour)); g.fillStyle = q; g.fillRect(0, i, 1024, 1) })
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, strip)
}
let verts = new Float32Array(0)
/** rows: { a, b, y, h, grow, reach, alpha(i) }, back to front. Returns the canvas to copy from, or null when WebGL is missing. */
export function fastLines({ w, h, W, H, x0, dx, nx, rows, stroke, curved, back, round, paper, ink, inkLine, climbs }) {
  if (broken) return null
  if (gl?.isContextLost()) gl = null
  if (!gl && !start()) { broken = true; gl = null; return null }
  const c = gl.canvas; if (c.width !== w || c.height !== h) { c.width = w; c.height = h }
  const need = 4 + rows.length * nx * 4; if (verts.length < need * 4) verts = new Float32Array(need * 4)
  if (!room || room < rows.length) { // each line is a paper strip down to its baseline, then an ink strip along the top
    room = Math.max(rows.length, 140); const ix = new Uint32Array(6 + room * (nx - 1) * 12); ix.set([0, 1, 2, 2, 1, 3]); let n = 6
    for (let r = 0; r < room; r++) for (const s of [0, 1]) for (let i = 0, k = 4 + r * nx * 4 + s * nx * 2; i < nx - 1; i++, k += 2) { ix[n++] = k; ix[n++] = k + 1; ix[n++] = k + 2; ix[n++] = k + 2; ix[n++] = k + 1; ix[n++] = k + 3 }
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW)
  }
  verts.set([0, 0, 0, -1, W, 0, 0, -1, 0, H, 0, -1, W, H, 0, -1]); let n = 16; const half = stroke / 2, y = new Float32Array(nx)
  for (const R of rows) {
    const { a, b, grow } = R, q = R.h, span = 1 / R.reach
    for (let i = 0; i < nx; i++) { const k = i < a ? a : i > b ? b : i; y[i] = R.y - grow * (curved && k > a && k < b ? (q[k - 1] + 6 * q[k] + q[k + 1]) / 8 : q[k]) }
    for (let i = 0; i < nx; i++) { const x = x0 + dx * (i < a ? a : i > b ? b : i); verts[n++] = x; verts[n++] = y[i]; verts[n++] = 0; verts[n++] = -1; verts[n++] = x; verts[n++] = R.y; verts[n++] = 0; verts[n++] = -1 }
    for (let i = 0; i < nx; i++) {
      const k = i < a ? a : i > b ? b : i, s1 = k > a ? (y[k] - y[k - 1]) / dx : (y[k + 1] - y[k]) / dx, s2 = k < b ? (y[k + 1] - y[k]) / dx : s1
      const l1 = 1 / Math.sqrt(1 + s1 * s1), l2 = 1 / Math.sqrt(1 + s2 * s2); let X = -s1 * l1 - s2 * l2, Y = l1 + l2; const m = 1 / Math.sqrt(X * X + Y * Y); X *= m; Y *= m
      const f = half * Math.min(2, 1 / Math.max(0.01, Y * l1 - X * s1 * l1)), x = x0 + dx * k, v = R.alpha(k), up = (R.y - y[i]) * span; X *= f; Y *= f
      verts[n++] = x - X; verts[n++] = y[i] - Y; verts[n++] = up + Y * span; verts[n++] = v; verts[n++] = x + X; verts[n++] = y[i] + Y; verts[n++] = up - Y * span; verts[n++] = v
    }
  }
  gl.viewport(0, 0, w, h); gl.bufferData(gl.ARRAY_BUFFER, verts.subarray(0, n), gl.DYNAMIC_DRAW); ramps([paper, ink])
  gl.uniform2f(u.sheet, W, H); gl.uniform4fv(u.back, back); gl.uniform4fv(u.ink, inkLine); gl.uniform1i(u.round_, round ? 1 : 0); gl.uniform1i(u.kind, climbs ? 1 : 0)
  gl.drawElements(gl.TRIANGLES, 6 + rows.length * (nx - 1) * 12, gl.UNSIGNED_INT, 0)
  return c
}
