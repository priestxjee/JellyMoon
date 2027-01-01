// Kleines SDF-Modellierwerkzeug: Primitive weich verschmelzen, per Surface Nets
// vernetzen, Normalen / AO / Dicke / Bone-Gewichte backen.
import fs from 'node:fs'
const { sqrt, min, max, abs, floor, exp, sin, cos, hypot } = Math
export const clamp = (x, a = 0, b = 1) => min(b, max(a, x))

// ---------- Rauschen ----------
function h3(x, y, z) {
  let n = (x * 374761393 + y * 668265263 + z * 2147483647) | 0
  n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16
  return (n >>> 0) / 4294967295
}
export function noise(x, y, z) {
  const X = floor(x), Y = floor(y), Z = floor(z); x -= X; y -= Y; z -= Z
  const u = x * x * (3 - 2 * x), v = y * y * (3 - 2 * y), w = z * z * (3 - 2 * z)
  const l = (a, b, t) => a + (b - a) * t
  return l(l(l(h3(X, Y, Z), h3(X + 1, Y, Z), u), l(h3(X, Y + 1, Z), h3(X + 1, Y + 1, Z), u), v),
    l(l(h3(X, Y, Z + 1), h3(X + 1, Y, Z + 1), u), l(h3(X, Y + 1, Z + 1), h3(X + 1, Y + 1, Z + 1), u), v), w) * 2 - 1
}
export function fbm(x, y, z, o = 4) {
  let s = 0, a = .5
  for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 11.3; y = y * 2.03 + 5.1; z = z * 2.03 + 7.7; a *= .5 }
  return s
}
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }

// ---------- Primitive ----------
function basis(rx = 0, ry = 0, rz = 0) { // inverse Rotation (XYZ)
  const a = cos(rx), b = sin(rx), c = cos(ry), d = sin(ry), e = cos(rz), f = sin(rz)
  return [c * e, a * f + b * e * d, b * f - a * e * d, -c * f, a * e - b * f * d, b * e + a * f * d, d, -b * c, a * c]
}
export const ell = (c, r, o = {}) => {
  const m = o.rot ? basis(...o.rot) : null, [cx, cy, cz] = c, [rx, ry, rz] = typeof r === 'number' ? [r, r, r] : r
  return { ...o, b: [cx, cy, cz, max(rx, ry, rz)], f(x, y, z) {
    x -= cx; y -= cy; z -= cz
    if (m) { const X = m[0] * x + m[1] * y + m[2] * z, Y = m[3] * x + m[4] * y + m[5] * z; z = m[6] * x + m[7] * y + m[8] * z; x = X; y = Y }
    const k0 = hypot(x / rx, y / ry, z / rz), k1 = hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz))
    return k1 < 1e-9 ? -min(rx, ry, rz) : k0 * (k0 - 1) / k1
  } }
}
export const cone = (a, b, r1, r2, o = {}) => { // runder Kegel
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], l2 = bx * bx + by * by + bz * bz
  const flat = o.flat || 1 // y-Stauchung für blattartige Formen
  return { ...o, b: [a[0] + bx / 2, a[1] + by / 2, a[2] + bz / 2, sqrt(l2) / 2 + max(r1, r2) + abs(o.bulge || 0)], f(x, y, z) {
    const px = x - a[0], py = y - a[1], pz = z - a[2]
    const h = clamp((px * bx + py * by + pz * bz) / l2), s = h * h * (3 - 2 * h)
    const r = r1 + (r2 - r1) * (o.lin ? h : s) + (o.bulge || 0) * sin(h * Math.PI)
    const dy = (py - by * h)
    return hypot(px - bx * h, dy * flat, pz - bz * h) / (flat > 1 ? sqrt(flat) * .8 : 1) - r / (flat > 1 ? sqrt(flat) * .8 : 1)
  } }
}
export const torus = (c, R, r, o = {}) => ({ ...o, f: (x, y, z) => hypot(hypot(x - c[0], y - c[1]) - R, z - c[2]) - r })
export const fn = (f, o = {}) => ({ ...o, f })
export const mirror = list => list.flatMap(p => [p, { ...p, bone: p.bone?.replace(/L$/, 'R'), b: p.b && [-p.b[0], p.b[1], p.b[2], p.b[3]], f: (x, y, z) => p.f(-x, y, z) }])

const smin = (a, b, k) => { if (k <= 0) return min(a, b); const h = max(k - abs(a - b), 0) / k; return min(a, b) - h * h * k * .25 }
export function compile(prims, { k = .03, disp } = {}) {
  return (x, y, z) => {
    let d = 1e3
    for (const p of prims) {
      const kk = p.k ?? k
      // Hüllkugel: weit entfernte Teile überspringen
      if (p.b && !p.sub && d < 1e3) { const q = p.b, X = x - q[0], Y = y - q[1], Z = z - q[2], R = (d + kk) * 1.5 + q[3]; if (R > 0 && X * X + Y * Y + Z * Z > R * R) continue }
      const e = p.f(x, y, z)
      if (p.sub) d = -smin(-d, e, kk)
      else if (e < d + kk) d = smin(d, e, kk)
    }
    return disp ? d + disp(x, y, z, d) : d
  }
}

// ---------- Vernetzung ----------
export function mesh(name, prims, { lo, hi, cell, k, disp, bones, mask, aoScale = .08, thickScale = .2, out = '../public/models/' }) {
  const t0 = performance.now(), f = compile(prims, { k, disp })
  const nx = Math.ceil((hi[0] - lo[0]) / cell) + 1, ny = Math.ceil((hi[1] - lo[1]) / cell) + 1, nz = Math.ceil((hi[2] - lo[2]) / cell) + 1
  const g = new Float32Array(nx * ny * nz).fill(1)
  const at = (i, j, l) => i + nx * (j + ny * l)
  // grob abtasten, nur nahe der Oberfläche fein
  const B = 4
  for (let l = 0; l < nz; l += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
    const c = f(lo[0] + (i + B / 2) * cell, lo[1] + (j + B / 2) * cell, lo[2] + (l + B / 2) * cell)
    const far = abs(c) > cell * B * 1.9
    for (let w = l; w < min(l + B, nz); w++) for (let v = j; v < min(j + B, ny); v++) for (let u = i; u < min(i + B, nx); u++)
      g[at(u, v, w)] = far ? c : f(lo[0] + u * cell, lo[1] + v * cell, lo[2] + w * cell)
  }
  const vid = new Int32Array(nx * ny * nz).fill(-1), P = [], I = []
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]]
  for (let l = 0; l < nz - 1; l++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = []; let m = 0
    for (let q = 0; q < 8; q++) { c[q] = g[at(i + (q & 1), j + (q >> 1 & 1), l + (q >> 2))]; if (c[q] < 0) m |= 1 << q }
    if (m === 0 || m === 255) continue
    let x = 0, y = 0, z = 0, n = 0
    for (const [a, b] of E) if ((c[a] < 0) !== (c[b] < 0)) {
      const t = c[a] / (c[a] - c[b])
      x += (a & 1) + t * ((b & 1) - (a & 1)); y += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1)); z += (a >> 2) + t * ((b >> 2) - (a >> 2)); n++
    }
    vid[at(i, j, l)] = P.length / 3
    P.push(lo[0] + (i + x / n) * cell, lo[1] + (j + y / n) * cell, lo[2] + (l + z / n) * cell)
  }
  const quad = (a, b, c, d, flip) => flip ? I.push(a, c, b, a, d, c) : I.push(a, b, c, a, c, d)
  for (let l = 1; l < nz - 1; l++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = g[at(i, j, l)] < 0
    if (s !== g[at(i + 1, j, l)] < 0) quad(vid[at(i, j - 1, l - 1)], vid[at(i, j, l - 1)], vid[at(i, j, l)], vid[at(i, j - 1, l)], !s)
    if (s !== g[at(i, j + 1, l)] < 0) quad(vid[at(i - 1, j, l - 1)], vid[at(i - 1, j, l)], vid[at(i, j, l)], vid[at(i, j, l - 1)], !s)
    if (s !== g[at(i, j, l + 1)] < 0) quad(vid[at(i - 1, j - 1, l)], vid[at(i, j - 1, l)], vid[at(i, j, l)], vid[at(i - 1, j, l)], !s)
  }
  const nv = P.length / 3, N = new Float32Array(nv * 3), X = new Float32Array(nv * 3) // X = ao, dicke, maske
  const si = bones && new Uint8Array(nv * 4), sw = bones && new Float32Array(nv * 4), e = cell * .5
  for (let v = 0; v < nv; v++) {
    let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], a, b, c
    for (let it = 0; it < 3; it++) {
      const d = f(x, y, z)
      a = f(x + e, y, z) - f(x - e, y, z); b = f(x, y + e, z) - f(x, y - e, z); c = f(x, y, z + e) - f(x, y, z - e)
      const gl = hypot(a, b, c) || 1, q = clamp(d / (gl / (2 * e)), -cell * .5, cell * .5)
      a /= gl; b /= gl; c /= gl
      if (it < 2) { x -= a * q; y -= b * q; z -= c * q }
    }
    P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; N[v * 3] = a; N[v * 3 + 1] = b; N[v * 3 + 2] = c
    let occ = 0, wsum = 0
    for (let s = 1; s <= 5; s++) { const h = aoScale * s / 5, w = 1 / s; occ += w * clamp(1 - f(x + a * h, y + b * h, z + c * h) / h); wsum += w }
    X[v * 3] = 1 - occ / wsum
    let t = cell; for (let s = 0; s < 14 && t < thickScale; s++) { const d = -f(x - a * t, y - b * t, z - c * t); if (d < cell * .2) break; t += max(d, cell) }
    X[v * 3 + 1] = clamp(t / thickScale)
    X[v * 3 + 2] = mask ? mask(x, y, z, a, b, c) : 0
    if (bones) {
      const W = new Map(); let dm = 1e9
      const ds = prims.map(p => p.sub || !p.bone ? 1e9 : p.f(x, y, z)); for (const d of ds) dm = min(dm, d)
      prims.forEach((p, i) => { if (ds[i] < 1e8) W.set(p.bone, max(W.get(p.bone) || 0, exp(-(ds[i] - dm) / (p.sw || .02)))) })
      const top = [...W].sort((p, q) => q[1] - p[1]).slice(0, 4), s = top.reduce((u, p) => u + p[1], 0)
      top.forEach(([bn, w], i) => { const id = bones.indexOf(bn); if (id < 0) throw new Error('bone ' + bn); si[v * 4 + i] = id; sw[v * 4 + i] = w / s })
    }
  }
  const attrs = [['position', 3, new Float32Array(P)], ['normal', 3, N], ['bake', 3, X]]
  if (bones) attrs.push(['skinIndex', 4, si], ['skinWeight', 4, sw])
  attrs.push(['index', 1, new Uint32Array(I)])
  const head = { attrs: [] }, bufs = []; let off = 0
  for (const [n, s, a] of attrs) { head.attrs.push({ n, s, t: a.constructor.name, o: off, l: a.length }); const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength); bufs.push(b); off += b.length }
  let js = JSON.stringify(head); while ((js.length + 4) % 4) js += ' '
  const hb = Buffer.alloc(4); hb.writeUInt32LE(js.length)
  fs.writeFileSync(new URL(out + name + '.bin', import.meta.url), Buffer.concat([hb, Buffer.from(js), ...bufs]))
  console.log(name.padEnd(14), nv, 'Vertices', I.length / 3, 'Dreiecke', ((performance.now() - t0) / 1000).toFixed(1) + 's')
}
export function project(f, p, n = 12) { // Punkt auf Oberfläche ziehen
  let [x, y, z] = p; const e = .002
  for (let i = 0; i < n; i++) { const d = f(x, y, z), a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hypot(a, b, c) || 1; x -= a / l * d; y -= b / l * d; z -= c / l * d }
  return [x, y, z]
}
