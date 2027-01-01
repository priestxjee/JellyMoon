// Gelände als reine Funktion: dieselbe Quelle für Mesh, Physik und Navigation.
const { sin, cos, hypot, abs, min, max, floor, sqrt, atan2 } = Math
export const clamp = (x: number, a = 0, b = 1) => min(b, max(a, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const damp = (a: number, b: number, k: number, dt: number) => b + (a - b) * Math.exp(-k * dt)
export function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
function h2(x: number, y: number) { let n = (x * 374761393 + y * 668265263) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); n ^= n >>> 16; return (n >>> 0) / 4294967295 }
export function noise2(x: number, y: number) {
  const X = floor(x), Y = floor(y); x -= X; y -= Y
  const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10)
  const a = h2(X, Y), b = h2(X + 1, Y), c = h2(X, Y + 1), d = h2(X + 1, Y + 1)
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1
}
export function fbm(x: number, y: number, o: number) { let s = 0, a = .5; for (let i = 0; i < o; i++) { s += a * noise2(x, y); const t = x * 1.62 - y * 1.21 + 3.1; y = x * 1.21 + y * 1.62 + 7.7; x = t; a *= .5 } return s }
function ridge(x: number, y: number, o: number) { let s = 0, a = .5, w = 1; for (let i = 0; i < o; i++) { let n = 1 - abs(noise2(x, y)); n *= n * w; w = clamp(n * 1.6); s += a * n; const t = x * 1.62 - y * 1.21 + 3.1; y = x * 1.21 + y * 1.62 + 7.7; x = t; a *= .5 } return s }

export const START = { x: 0, z: 31 }
export const PORTAL = { x: 3, z: -69 }
export const BRIDGE_X = 3
const VOID = -46
// Spalten als Linienzüge: [x, z, Halbbreite]
const FISSURES: [number, number, number][][] = [
  [[-40, 12, 2.6], [-27, 9, 1.9], [-16, 11.5, 1.6], [-7, 8, 1.45], [-1.5, 9.5, .3]],
  [[42, -7, 2.6], [30, -9, 2.0], [20, -6, 1.6], [12, -10, 1.45], [7.5, -9, .3]],
  [[-13, -38, 2.6], [-14.5, -27, 1.7], [-11, -19, 1.35], [-13, -14, .3]],
]
const PITS: [number, number, number][] = [[13.5, 13, 3.1], [-27, -12, 2.9]]
const CRATERS: [number, number, number, number][] = [[1, 20, 4.6, .75], [-15, 26, 5.5, .95], [24, 22, 6, 1.0], [-4, -3, 6.2, .9], [25, -20, 6.5, 1.1], [-25, -25, 5, .8], [8, -60, 3.6, .5]]

/** Vorzeichenbehafteter Abstand zur nächsten Abgrundkante (>0 = festes Land) */
export function landDist(x: number, z: number) {
  const w = noise2(x * .16, z * .16) * 1.5 + noise2(x * .5 + 9, z * .5) * .55
  const a = z + 32 + w + noise2(x * .06 + 4, 1) * 2.5
  const bx = x - 3, bz = z + 66, B = 16.5 - hypot(bx * .93, bz) + w * 1.5 + noise2(atan2(bz, bx) * 1.6, 7) * 2 + noise2(x * .95, z * .95 + 3) * .7
  let d = max(a, B)
  if (z > -42) {
    const n = w * .22 + noise2(x * .9, z * .9) * .16
    for (const f of FISSURES) for (let i = 0; i < f.length - 1; i++) {
      const p = f[i], q = f[i + 1], ex = q[0] - p[0], ez = q[1] - p[1], t = clamp(((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez))
      d = min(d, hypot(x - p[0] - ex * t, z - p[1] - ez * t) - lerp(p[2], q[2], t) + n)
    }
    for (const p of PITS) d = min(d, hypot(x - p[0], z - p[1]) - p[2] + n * 2)
  }
  return d
}
function crater(d: number, r: number, dep: number) { const t = d / r; if (t > 1.9) return 0; return t < 1 ? dep * (t * t * 1.28 - 1) : dep * .28 * (1 - smooth(1, 1.9, t)) }

export function terrainH(x: number, z: number): number {
  const ld = landDist(x, z)
  let h = fbm(x * .035 + 2, z * .035, 3) * 2.1 + fbm(x * .17, z * .17 + 5, 3) * .55 + fbm(x * .9, z * .9, 3) * .10
  for (const c of CRATERS) { const d = hypot(x - c[0], z - c[1]); if (d < c[2] * 2) h += crater(d * (1 + .1 * noise2(x * .7, z * .7)), c[2], c[3]) }
  // viele kleine Einschläge
  for (const [s, rmin, rvar] of [[4.6, .35, .95], [1.7, .12, .3]] as const) {
    const cx = floor(x / s), cz = floor(z / s)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const k = h2(cx + i + 77 * s, cz + j); if (k > .62) continue
      const px = (cx + i + h2(cx + i, cz + j + 31)) * s, pz = (cz + j + h2(cx + i + 17, cz + j)) * s, r = rmin + rvar * (k / .62) ** 2
      const d = hypot(x - px, z - pz); if (d < r * 1.9) h += crater(d, r, r * .26)
    }
  }
  // Stricklava-Polster wie im Lavafeld: unregelmäßige, dicht gepackte Kuppen
  const pm = smooth(-.02, .22, fbm(x * .085 + 20, z * .085, 3)) * smooth(2.5, 6, hypot(x - START.x, z - START.z)) * smooth(5, 9, hypot(x - PORTAL.x, z - PORTAL.z))
  if (pm > 0 && abs(x) < 60 && abs(z + 20) < 75) { const s = 1.55, wx = x + noise2(x * .8, z * .8) * .5, wz = z + noise2(x * .8 + 9, z * .8) * .5, cx = floor(wx / s), cz = floor(wz / s); let m = 9, m2 = 9
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const px = (cx + i + .15 + .7 * h2(cx + i, cz + j + 5)) * s, pz = (cz + j + .15 + .7 * h2(cx + i + 8, cz + j)) * s, d = hypot(wx - px, wz - pz); if (d < m) { m2 = m; m = d } else if (d < m2) m2 = d }
    h += pm * (.20 * smooth(.02, .22, m2 - m) - .09) }
  // Talwände (nicht im Norden)
  const ang = atan2(z - 3, x), r = hypot(x / 35, (z - 3) / 38) + .07 * noise2(cos(ang) * 2.2 + 5, sin(ang) * 2.2) + .03 * noise2(x * .22, z * .22)
  const side = smooth(-44, -31, z)
  if (r > .95 && side > 0) {
    const w = smooth(.98, 1.3, r), rd = ridge(x * .032 + 1, z * .032 + 4, 5)
    const strata = (v: number) => { const s = 2.6, k = v / s, f = floor(k); return (f + smooth(.25, .9, k - f)) * s }
    let wall = w * (5 + 17 * rd) + smooth(1.25, 2.6, r) * (10 + 26 * rd)
    wall = lerp(wall, strata(wall + noise2(x * .2, z * .2) * 1.2), .55 * (1 - smooth(1.5, 3, r)))
    h += wall * side
  }
  if (z < -44) h = lerp(h, 1.3 + h * .35, smooth(-46, -52, z)) // Insel etwas höher und ruhiger
  // ferne Gebirge
  const far = hypot(x, z + 20), mt = smooth(150, 270, far) * ridge(x * .0062 + 3.3, z * .0062 + 1.7, 7) * (86 + 40 * noise2(x * .004, z * .004))
  const deep = VOID + fbm(x * .05, z * .05, 4) * 12 + ridge(x * .03, z * .03, 4) * 14 * smooth(70, 110, far)
  if (ld > .3) return h + mt * .4
  // Abbruchkante: überhängend steil, dann Simse und Schuttfächer statt glatter Wand
  const n1 = noise2(x * .55, z * .55), n2 = noise2(x * .23 + 5, z * .23), q = -ld + n2 * .35
  const deepZ = z > -30 && hypot(x, z) < 45 ? -24 : deep
  const a1 = smooth(-.15, .75 + .25 * n1, -ld) * (6.5 + 2 * n2), a2 = smooth(1.0, 1.9 + .5 * n1, q) * (7 + 3 * n1), a3 = smooth(2.2, 3.1, q) * 6, a4 = smooth(3.0, 8.5, q)
  const c = h - a1 - a2 - a3 + fbm(x * .7, z * .7, 3) * 1.3 * smooth(.6, 1.6, q)
  return lerp(c, Math.min(c, deepZ), a4) + mt
}

// ---------- Felsen-Höhenraster (wird beim Streuen der Felsen gefüllt) ----------
const RX = -42, RZ = -90, RC = .2, RW = 420, RH = 680
const rocks = new Float32Array(RW * RH).fill(-999)
export function rasterRock(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number) {
  const x0 = max(0, Math.ceil((min(ax, bx, cx) - RX) / RC)), x1 = min(RW - 1, floor((max(ax, bx, cx) - RX) / RC))
  const z0 = max(0, Math.ceil((min(az, bz, cz) - RZ) / RC)), z1 = min(RH - 1, floor((max(az, bz, cz) - RZ) / RC))
  const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (abs(det) < 1e-9) return
  for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
    const x = RX + i * RC, z = RZ + j * RC, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det, w = 1 - u - v
    if (u < -.001 || v < -.001 || w < -.001) continue
    const y = u * ay + v * by + w * cy; if (y > rocks[i + j * RW]) rocks[i + j * RW] = y
  }
}
function rockH(x: number, z: number) {
  const u = (x - RX) / RC, v = (z - RZ) / RC, i = floor(u), j = floor(v)
  if (i < 0 || j < 0 || i >= RW - 1 || j >= RH - 1) return -999
  const a = rocks[i + j * RW], b = rocks[i + 1 + j * RW], c = rocks[i + (j + 1) * RW], d = rocks[i + 1 + (j + 1) * RW]
  if (min(a, b, c, d) < -900) return max(a, b, c, d) < -900 ? -999 : rocks[Math.round(u) + Math.round(v) * RW]
  const fx = u - i, fz = v - j
  return lerp(lerp(a, b, fx), lerp(c, d, fx), fz)
}
export const groundH = (x: number, z: number) => max(terrainH(x, z), rockH(x, z))
/** dünne Hindernisse (Stängel, Portal) */
export const posts: { x: number, z: number, r: number, top: number }[] = []
export function slopeN(x: number, z: number, e = .35): [number, number, number] {
  const a = groundH(x - e, z) - groundH(x + e, z), b = groundH(x, z - e) - groundH(x, z + e), l = sqrt(a * a + b * b + 4 * e * e)
  return [a / l, 2 * e / l, b / l]
}

// ---------- Navigation: BFS-Flussfeld auf 1-m-Raster ----------
export class Nav {
  readonly x0 = -38; readonly z0 = -84; readonly w = 76; readonly h = 128
  ok = new Uint8Array(this.w * this.h)
  /** begehbare Kanten: Bit 1 = nach +x, Bit 2 = nach +z (Gelände auch ZWISCHEN den Zellen geprüft) */
  private edge = new Uint8Array(this.w * this.h)
  build(clear = .9) {
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const x = this.x0 + i, z = this.z0 + j; let good = landDist(x, z) > clear ? 1 : 0
      if (good) { const c = groundH(x, z); for (const [a, b] of [[.5, 0], [-.5, 0], [0, .5], [0, -.5]]) if (abs(groundH(x + a, z + b) - c) > .42) good = 0
        for (const p of posts) if (hypot(x - p.x, z - p.z) < p.r + .45) good = 0 }
      this.ok[i + j * this.w] = good
    }
    const clearWay = (x: number, z: number, dx: number, dz: number) => { for (const o of [-.28, 0, .28]) { let p = groundH(x + dz * o, z + dx * o); for (let k = 1; k <= 8; k++) { const q = groundH(x + dx * k / 8 + dz * o, z + dz * k / 8 + dx * o); if (abs(q - p) > .24) return false; p = q } } return true }
    for (let j = 0; j < this.h - 1; j++) for (let i = 0; i < this.w - 1; i++) { const c = i + j * this.w, x = this.x0 + i, z = this.z0 + j; if (this.ok[c]) this.edge[c] = (this.ok[c + 1] && clearWay(x, z, 1, 0) ? 1 : 0) | (this.ok[c + this.w] && clearWay(x, z, 0, 1) ? 2 : 0) }
  }
  idx(x: number, z: number) { const i = clamp(Math.round(x - this.x0), 0, this.w - 1), j = clamp(Math.round(z - this.z0), 0, this.h - 1); return i + j * this.w }
  pos(i: number) { return { x: this.x0 + i % this.w, z: this.z0 + floor(i / this.w) } }
  /** nächste begehbare Zelle; optional nur aus der Menge `among` erreichbarer Zellen */
  nearest(x: number, z: number, among?: Int32Array) {
    let b = -1, bd = 1e9
    for (let i = 0; i < this.ok.length; i++) if (this.ok[i] && (!among || among[i] >= 0)) { const p = this.pos(i), d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = i } }
    return b
  }
  private link(c: number, o: number) { return o === 1 ? this.edge[c] & 1 : o === -1 ? this.edge[c - 1] & 1 : o > 0 ? this.edge[c] & 2 : this.edge[c - this.w] & 2 }
  field(x: number, z: number) {
    const D = new Int32Array(this.ok.length).fill(-1), q: number[] = []; const s = this.ok[this.idx(x, z)] ? this.idx(x, z) : this.nearest(x, z)
    D[s] = 0; q.push(s)
    for (let k = 0; k < q.length; k++) { const c = q[k], ci = c % this.w; for (const o of [1, -1, this.w, -this.w]) { const n = c + o; if (n < 0 || n >= D.length || (o === 1 && ci === this.w - 1) || (o === -1 && ci === 0)) continue; if (this.ok[n] && D[n] < 0 && this.link(c, o)) { D[n] = D[c] + 1; q.push(n) } } }
    return D
  }
  /** Richtung bergab im Feld, über mehrere Zellen geglättet */
  dir(D: Int32Array, x: number, z: number, look = 3): [number, number] | null {
    let c = this.idx(x, z); if (D[c] < 0) { let b = -1, bd = 99; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const n = this.idx(x + i, z + j); if (D[n] >= 0 && hypot(i, j) < bd) { bd = hypot(i, j); b = n } } if (b < 0) return null; c = b; const p = this.pos(c), l = hypot(p.x - x, p.z - z) || 1; return [(p.x - x) / l, (p.z - z) / l] }
    for (let s = 0; s < look; s++) { let b = c; for (const o of [1, -1, this.w, -this.w, this.w + 1, this.w - 1, -this.w + 1, -this.w - 1]) { const n = c + o; if (n < 0 || n >= D.length || D[n] < 0) continue; if (abs(o) > 1 && abs(o) !== this.w) { const dx = (n % this.w) - (c % this.w); const dz = o - dx; if (!this.link(c, dx) || !this.link(c + dx, dz) || !this.link(c, dz) || !this.link(c + dz, dx)) continue } else if (!this.link(c, o)) continue; if (D[n] < D[b]) b = n } if (b === c) break; c = b }
    const p = this.pos(c), l = hypot(p.x - x, p.z - z); return l < .05 ? [0, 0] : [(p.x - x) / l, (p.z - z) / l]
  }
}
