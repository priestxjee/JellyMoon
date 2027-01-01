// Modelliert alle organischen Formen. Aufruf: node tools/bake.mjs [name ...]
import { ell, cone, torus, fn, mirror, compile, mesh, noise, fbm, rng, project, clamp } from './sdf.mjs'
import { spawn } from 'node:child_process'
const { sin, cos, PI, hypot, abs, max, min } = Math

const BONES = ['hips', 'spine', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'legL', 'shinL', 'footL', 'legR', 'shinR', 'footR', 'tail1', 'tail2', 'tail3', 'tail4', 'tail5']

function alienSkin() {
  const d = [.82, -.57] // Armrichtung
  const finger = (sp, len, up = 0) => { // Finger aus zwei Gliedern
    const a = [.43 + d[0] * .018, .404 + d[1] * .018, sp * .55], b = [a[0] + d[0] * len * .55, a[1] + d[1] * len * .55 + up, sp * 1.1], c = [b[0] + d[0] * len * .45, b[1] + d[1] * len * .55, sp * 1.3]
    return [cone(a, b, .0165, .0145, { bone: 'handL', k: .014 }), cone(b, c, .0145, .0165, { bone: 'handL', k: .008 })]
  }
  const toe = (x, z, r) => cone([.1 + x * .6, .034, .055], [.1 + x, r * .92, z], r * 1.05, r, { bone: 'footL', k: .012 })
  const fan = [-1, -.5, 0, .5, 1].flatMap(a => {
    const t = a * .95, L = .2 - abs(a) * .035, s = sin(t), c = cos(t)
    return [cone([s * .012, .085, -.54], [s * L * .6, .062, -.54 - c * L * .6], .022, .026, { bone: 'tail4', flat: 1.7, k: .02 }),
    cone([s * L * .6, .062, -.54 - c * L * .6], [s * L, .05 + abs(a) * .015, -.54 - c * L], .026, .009, { bone: 'tail5', flat: 1.7, k: .015 })]
  })
  return [
    ell([0, .50, 0], [.140, .17, .112], { bone: 'chest', k: .05 }), ell([0, .42, .022], [.132, .12, .108], { bone: 'spine', k: .06 }),
    ell([0, .335, -.005], [.146, .105, .118], { bone: 'hips', k: .05 }), ell([0, .655, .01], [.115, .07, .095], { bone: 'chest', k: .05 }),
    cone([0, .32, -.07], [0, .215, -.27], .08, .046, { bone: 'tail1', k: .07 }), cone([0, .215, -.27], [0, .135, -.42], .046, .034, { bone: 'tail2', k: .02 }),
    cone([0, .135, -.42], [0, .088, -.56], .034, .03, { bone: 'tail3', k: .02 }), ...fan,
    ...mirror([
      cone([.12, .615, -.005], [.27, .52, 0], .054, .040, { bone: 'armL', k: .05 }), cone([.27, .52, 0], [.405, .425, 0], .041, .031, { bone: 'foreL', k: .02, bulge: .010 }),
      cone([.275, .50, -.02], [.235, .445, -.055], .024, .005, { bone: 'foreL', k: .03 }), cone([.305, .48, -.022], [.285, .425, -.05], .018, .004, { bone: 'foreL', k: .02 }),
      ell([.428, .407, 0], [.036, .026, .038], { bone: 'handL', rot: [0, 0, -.6], k: .02 }),
      ...finger(-.027, .07), ...finger(0, .078), ...finger(.027, .068),
      cone([.415, .405, .03], [.437, .372, .062], .017, .0155, { bone: 'handL', k: .012 }),
      cone([.085, .29, 0], [.096, .135, .004], .092, .070, { bone: 'legL', k: .045 }), cone([.096, .135, .004], [.1, .055, 0], .070, .058, { bone: 'shinL', k: .025 }),
      ell([.1, .04, .03], [.066, .042, .082], { bone: 'footL', k: .03 }), toe(-.04, .112, .0255), toe(.002, .125, .028), toe(.044, .108, .0245),
      // Kapuzen-Hörner seitlich am Kopf
      cone([.118, .645, -.02], [.176, .775, -.012], .052, .030, { bone: 'chest', k: .05 }), cone([.176, .775, -.012], [.190, .945, -.035], .030, .006, { bone: 'chest', k: .03 }),
      cone([.12, .66, -.06], [.135, .80, -.10], .04, .008, { bone: 'chest', k: .04 }),
    ]),
    fn((x, y, z) => y - .004, { sub: true, k: .012 }),
  ]
}
const skinDisp = (x, y, z) => {
  let d = fbm(x * 9 + 3, y * 9, z * 9, 3) * .0035
  const leg = clamp((.30 - y) / .05) * clamp(1 - max(0, -z - .1) * 12)
  d += leg * sin(y * 190 + noise(x * 14, y * 9, z * 14) * 3) * .0006 * clamp((y - .07) / .03) // Falten
  if (y < .07 && z > .05) d += sin(z * 310) * .0011 // Zehenringe
  d += clamp((abs(x) - .2) / .05) * sin(abs(x) * 170 + z * 30) * .0006
  return d
}
// oben fast gerade, unten bauchig, an den Seiten hochgezogen
const smile = (x, y, z) => {
  const u = x / .138, q = max(0, 1 - u * u), top = .790 + .018 * u * u * u * u + .006 * u * u, h = .066 * Math.pow(q, .8) + .003
  const c = top - h * .5
  return max((abs(y - c) - h * .5) * .72, (abs(x) - .138) * .8, .12 - .10 * u * u * 0.6 - z)
}
function alienGel() {
  const skin = compile(alienSkin(), { k: .03 })
  const spot = (p, r, bone) => { const q = project(skin, p); return ell(q, [r, r * 1.05, r * .8], { bone, k: .004 }) }
  const leaf = [-.75, -.25, .25, .75].map(a => { const s = sin(a), c = cos(a); return cone([s * .05, .105, -.60], [s * .2, .085, -.60 - c * .19], .026, .012, { bone: 'tail5', flat: 1.5, bulge: .012, k: .02 }) })
  return [
    ell([0, .838, .040], [.180, .128, .170], { bone: 'head' }), ell([0, .875, .0], [.150, .098, .140], { bone: 'head', k: .05 }), ell([0, .775, .095], [.163, .088, .150], { bone: 'head', k: .07 }),
    ell([0, .69, .085], [.125, .10, .078], { bone: 'head', k: .06 }), ell([0, .625, .098], [.066, .062, .036], { bone: 'chest', k: .05 }),
    ...mirror([ell([.094, .862, .125], [.072, .070, .066], { bone: 'head', k: .05 }), ell([.115, .768, .095], [.066, .062, .078], { bone: 'head', k: .05 })]),
    // Mund: breites, offenes Lächeln (Mundwinkel nach oben)
    fn(smile, { sub: true, k: .026 }),
    ell([0, .738, .135], [.056, .022, .075], { bone: 'head', k: .012 }),
    // Kamm
    ell([0, .972, -.035], [.050, .052, .062], { bone: 'head', k: .018, rot: [.5, 0, 0] }), ell([0, 1.005, -.078], [.026, .024, .03], { bone: 'head', k: .03 }), ell([0, .868, -.135], [.088, .086, .078], { bone: 'head', k: .03 }),
    ell([0, .75, -.172], [.084, .080, .082], { bone: 'chest', k: .025 }), ell([0, .775, -.235], [.04, .038, .04], { bone: 'chest', k: .03 }),
    ell([0, .63, -.19], [.078, .075, .10], { bone: 'chest', k: .025 }), ell([0, .675, -.285], [.046, .046, .046], { bone: 'chest', k: .035 }),
    ell([0, .51, -.20], [.070, .068, .10], { bone: 'spine', k: .025 }), ell([0, .55, -.30], [.042, .042, .046], { bone: 'spine', k: .035 }),
    ell([0, .405, -.225], [.060, .060, .10], { bone: 'hips', k: .025 }), ell([0, .445, -.325], [.038, .038, .042], { bone: 'hips', k: .035 }),
    ell([0, .29, -.33], [.050, .052, .085], { bone: 'tail2', k: .025 }), ell([0, .33, -.395], [.033, .036, .034], { bone: 'tail2', k: .03 }),
    ell([0, .205, -.45], [.048, .048, .08], { bone: 'tail3', k: .025 }), ell([0, .25, -.51], [.034, .036, .034], { bone: 'tail3', k: .03 }),
    ell([0, .15, -.57], [.046, .044, .07], { bone: 'tail4', k: .025 }), ell([0, .215, -.655], [.066, .070, .066], { bone: 'tail5', k: .05 }), ...leaf,
    spot([.078, .50, .12], .037, 'chest'), spot([-.07, .455, .13], .031, 'spine'), spot([-.015, .515, .12], .013, 'chest'), spot([.022, .435, .13], .015, 'spine'), spot([.052, .39, .12], .020, 'spine'),
    spot([-.115, .36, .08], .028, 'hips'), spot([.15, .445, .01], .038, 'spine'), spot([.14, .365, .05], .019, 'hips'), spot([-.15, .52, .02], .030, 'chest'), spot([-.14, .43, -.03], .017, 'spine'),
    spot([-.10, .55, .09], .014, 'chest'), spot([.17, .61, .04], .013, 'armL'), spot([-.2, .6, .03], .015, 'armR'), spot([-.34, .5, .03], .010, 'foreR'), spot([.13, .22, .07], .018, 'legL'), spot([-.15, .25, .04], .022, 'legR'), spot([.0, .36, .12], .011, 'hips'),
  ]
}
const mouthMask = (x, y, z) => z < .08 ? 0 : clamp(1 - smile(x, y, z) / .010)

// ---------- Verfolger ----------
function stalker() {
  const P = [
    ell([0, .0, .25], [.36, .26, .5], { k: .15 }), ell([0, .10, -.25], [.42, .36, .5], { k: .2 }), ell([0, .06, -.8], [.28, .26, .42], { k: .2 }), cone([0, .02, -1.05], [0, .35, -1.75], .17, .02, { k: .15 }),
    cone([0, -.02, .55], [0, -.10, .98], .25, .13, { k: .14 }), ell([0, .07, .80], [.21, .12, .26], { k: .08 }),
  ]
  for (let i = 0; i < 8; i++) { const z = .5 - i * .22, h = .26 + .2 * sin((i + 1) / 9 * PI); P.push(cone([0, .15, z], [0, .22 + h, z - .2], .085, .006, { k: .08 })) }
  P.push(...mirror([0, 1, 2, 3, 4].map(i => { const z = .35 - i * .27; return cone([.26, .12, z], [.46 + .04 * sin(i), .32, z - .22], .07, .006, { k: .08 }) })))
  P.push(ell([0, -.13, .98], [.10, .065, .26], { sub: true, k: .05 }))
  P.push(...mirror([.03, .065, .095].map((x, i) => cone([x, -.065 - i * .004, 1.02 - i * .05], [x * .9, -.145, 1.03 - i * .05], .016, .002, { k: .006 }))))
  P.push(...mirror([.02, .055, .085].map((x, i) => cone([x, -.20, 1.0 - i * .05], [x, -.125, 1.03 - i * .05], .016, .002, { k: .006 }))))
  P.push(...mirror([cone([.10, -.06, .95], [.20, -.22, 1.22], .05, .008, { k: .05 }), cone([.14, .10, .78], [.30, .30, .55], .06, .006, { k: .06 })]))
  P.push(...mirror([ell([.135, .085, .93], [.05, .022, .05], { sub: true, k: .02, rot: [0, .6, .35] }), ell([.175, .055, .80], [.04, .018, .04], { sub: true, k: .02, rot: [0, 1, .3] }), ell([.085, .135, .96], [.03, .015, .05], { sub: true, k: .015 })]))
  return P
}
const stalkDisp = (x, y, z) => fbm(x * 5, y * 5, z * 5, 4) * .045 + sin(z * 24 + noise(x * 5, y * 5, z * 5) * 2.5) * .009 * clamp((.5 - z) * 2)
const eyeMask = (x, y, z) => { x = abs(x); const e = (a, b, c, r) => clamp(1.3 - hypot(x - a, (y - b) * 1.3, z - c) / r); return max(e(.135, .085, .93, .045), e(.175, .055, .80, .036), e(.085, .135, .96, .03)) }

// ---------- Pflanzen ----------
function mushroom(seed, caps) {
  const r = rng(seed), P = []
  const caplist = []
  for (let i = 0; i < caps; i++) {
    const a = i * 2.4 + r(), big = i ? .35 + r() * .3 : 1, lean = .12 + r() * .1, b = i ? [cos(a) * .12, 0, sin(a) * .12] : [0, 0, 0]
    const H = big * .88, t = [b[0] + cos(a) * lean * (i ? 2 : 1), H, b[2] + sin(a) * lean * (i ? 2 : 1)], m = [b[0] + cos(a) * lean * .1, H * .5, b[2] + sin(a) * lean * .1]
    P.push(cone([b[0], -.05, b[2]], m, .100 * big + .012, .060 * big + .008, { k: .05 }), cone(m, t, .060 * big + .008, .056 * big + .006, { k: .03 }), fn((x, y, z) => { const q = hypot(x - t[0], z - t[2]), Y = y - (H - .13 * big), th = Math.atan2(z - t[2], x - t[0]); return hypot(max(0, abs(q - (.075 - Y * .35) * big) - .004), max(0, abs(Y) - (.045 + .012 * sin(th * 9)) * big)) - .006 }, { k: .02 }))
    const R = .40 * big; caplist.push([t, R])
    P.push(fn((x, y, z) => {
      x -= t[0]; y -= t[1]; z -= t[2]; const q = hypot(x, z), th = Math.atan2(z, x)
      const rim = R * (1 + .07 * sin(th * 3 + i) + .035 * sin(th * 7)), u = q / rim
      const top = y - (.33 * big * Math.pow(max(0, 1 - Math.pow(u, 2.3) * .97), .62) - .10 * big), bot = (-.085 * big + .12 * big * (1 - u * u)) - y - (.5 + .5 * sin(th * 26)) * .014 * big * clamp(u * 2)
      return max(top * .75, bot * .8, (q - rim) * .8)
    }, { k: .035 * big }))
  }
  return { P, caplist }
}
function coral(seed) {
  const r = rng(seed), P = []
  const grow = (p, d, rad, lvl) => {
    const L = (.20 + r() * .1) * (1 - lvl * .14), q = [p[0] + d[0] * L, p[1] + d[1] * L, p[2] + d[2] * L]
    P.push(cone(p, q, rad, rad * .78, { k: .03 }))
    if (lvl >= 3) { P.push(ell(q, rad * 1.75, { k: .025 })); return }
    const n = lvl === 0 ? 4 : 2
    for (let i = 0; i < n; i++) { const a = i / n * 6.28 + r() * 1.3, s = .5 + r() * .35; let e = [d[0] + cos(a) * s, d[1] * 1.05 + .15, d[2] + sin(a) * s]; const l = hypot(...e); grow(q, e.map(v => v / l), rad * .76, lvl + 1) }
  }
  grow([0, -.05, 0], [0, 1, 0], .052, 0); return P
}
function fern(seed) { // eingerollte Farnspirale mit Blattknospen
  const r = rng(seed), P = []
  for (let s = 0; s < 3; s++) {
    const A = s * 2.1 + r(), ca = cos(A), sa = sin(A), H = .62 + r() * .35 - s * .1, pts = []
    for (let i = 0; i <= 26; i++) {
      const t = i / 26; let u, v
      if (t < .5) { const q = t / .5; u = .05 + .12 * q * q; v = H * q } else { const q = (t - .5) / .5, th = q * 8.2, R = .15 * (1 - q * .82); u = .17 + .15 - cos(th) * R; v = H + sin(th) * R }
      pts.push([ca * u, v - .03, sa * u, t])
    }
    for (let i = 0; i < 26; i++) { const a = pts[i], b = pts[i + 1]; P.push(cone(a, b, .030 * (1 - a[3] * .66), .030 * (1 - b[3] * .66), { k: .012, lin: true })); if (i > 4 && i < 20 && i % 2) for (const q of [-1, 1]) P.push(cone(a, [a[0] - sa * q * .075 + ca * .01, a[1] + .025, a[2] + ca * q * .075 + sa * .01], .011, .017, { k: .014 })) }
    P.push(ell(pts[26], .036, { k: .02 }))
  }
  return P
}
function bulbs(seed) { // Stängel mit hängenden Leuchtkapseln
  const r = rng(seed), P = [], tips = []
  for (let s = 0; s < 5; s++) {
    const A = s * 1.26 + r() * .6, ca = cos(A), sa = sin(A), H = .6 + r() * .42, R = .14 + r() * .16; let pr = null
    for (let i = 0; i <= 9; i++) { const t = i / 9, u = R * t * t * 1.3 + .03, v = H * sin(t * 1.95) ; const p = [ca * u, v - .04, sa * u]; if (pr) P.push(cone(pr, p, .026 * (1 - t * .5), .024 * (1 - t * .5), { k: .02 })); pr = p }
    const b = [pr[0], pr[1] - .075, pr[2]]; tips.push(b); P.push(ell(b, [.055, .082, .055], { k: .022 }))
  }
  P.push(ell([0, -.01, 0], [.1, .06, .1], { k: .06 })); return { P, tips }
}
const PB = { lo: [-.75, -.03, -.75], hi: [.75, 1.3, .75], aoScale: .12, thickScale: .22 }
const plant = (n, P, mask, disp, fine, coarse) => () => { mesh(n, P, { ...PB, cell: fine, mask, disp }); mesh(n + '_lo', P, { ...PB, cell: coarse, mask, disp }) }

// ---------- Lavafelsen: porös, zerklüftet ----------
function lava(seed, H, lean) {
  const r = rng(seed), P = [], n = 7
  for (let i = 0; i < n; i++) { const t = i / (n - 1), w = .62 * (1 - t * .55) * (.75 + r() * .5); P.push(ell([lean * t * t + (r() - .5) * .3, H * t * .86, (r() - .5) * .3], [w, H / n * 1.25, w * (.7 + r() * .5)], { rot: [(r() - .5) * .9, r() * 3, (r() - .5) * .9], k: .10 })) }
  for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = .45 + r() * .4, s = .22 + r() * .25; P.push(ell([cos(a) * d, s * .3 + r() * r() * H * .4, sin(a) * d], [s, s * (.7 + r() * .6), s * (.8 + r() * .5)], { rot: [r() * 3, r() * 3, r() * 3], k: .05 })) }
  return P
}
const worley = (x, y, z) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z); let m = 9; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const a = X + i, b = Y + j, c = Z + k; const q = hypot(a + .5 + .45 * noise(a * 7.3 + .5, b * 3.1 + .5, c * 5.7 + .5) - x, b + .5 + .45 * noise(a * 2.9 + 9.5, b * 8.3 + .5, c * 4.1 + .5) - y, c + .5 + .45 * noise(a * 5.3 + 4.5, b * 6.1 + .5, c * 3.7 + .5) - z); if (q < m) m = q } return m }
const lavaDisp = s => (x, y, z, d) => {
  if (abs(d) > .5) return 0
  const a = fbm(x * 1.7 + s, y * 1.7, z * 1.7, 4), rd = 1 - abs(noise(x * 3.4 + s, y * 3.1, z * 3.4)), rf = 1 - abs(noise(x * 7.5, y * 7.1 + s, z * 7.5))
  const c = worley(x * 3.6 + s, y * 3.6, z * 3.6), p = worley(x * 11 + a * 2, y * 11, z * 11 + s)
  const st = Math.abs(((y * 2.1 + a * 1.4) % 1 + 1) % 1 - .5) // Schichtbrüche
  return a * .30 - rd * rd * .10 - rf * rf * .022 + (c - .5) * .10 + clamp(.36 - p, 0, .3) * .09 + st * .07
}
const JOBS = {
  lavaA() { mesh('lavaA', lava(3, 2.3, .45), { lo: [-1.4, -.15, -1.4], hi: [1.7, 2.9, 1.4], cell: .030, disp: lavaDisp(1), aoScale: .28, thickScale: .6 }) },
  lavaB() { mesh('lavaB', lava(14, 1.15, -.3), { lo: [-1.6, -.15, -1.4], hi: [1.4, 1.8, 1.4], cell: .028, disp: lavaDisp(7), aoScale: .28, thickScale: .6 }) },
  lavaC() { mesh('lavaC', lava(29, 3.1, -.5), { lo: [-1.8, -.15, -1.4], hi: [1.4, 3.7, 1.4], cell: .033, disp: lavaDisp(13), aoScale: .28, thickScale: .6 }) },
  skin() { mesh('alien_skin', alienSkin(), { lo: [-.56, -.02, -.80], hi: [.56, .98, .22], cell: .0062, k: .03, disp: skinDisp, bones: BONES, aoScale: .07, thickScale: .16 }) },
  gel() { mesh('alien_gel', alienGel(), { lo: [-.42, .03, -.86], hi: [.42, 1.06, .30], cell: .0062, k: .03, disp: (x, y, z) => fbm(x * 7, y * 7, z * 7, 2) * .003, bones: BONES, mask: mouthMask, aoScale: .06, thickScale: .3 }) },
  stalker() {
    mesh('stalker', stalker(), { lo: [-.7, -.5, -1.9], hi: [.7, .95, 1.35], cell: .018, disp: stalkDisp, mask: eyeMask, aoScale: .18, thickScale: .5 })
    const ld = (x, y, z) => fbm(x * 9, y * 9, z * 9, 3) * .018
    mesh('leg_up', [cone([0, 0, -.03], [0, .05, .5], .085, .075, { k: .05, bulge: .025 }), cone([0, .05, .5], [0, 0, 1], .075, .05, { k: .05 }), cone([0, .07, .55], [0, .2, .42], .04, .004, { k: .04 }), cone([0, .05, .8], [0, .15, .7], .03, .004, { k: .04 })], { lo: [-.2, -.2, -.2], hi: [.2, .3, 1.15], cell: .019, disp: ld, aoScale: .1, thickScale: .2 })
    mesh('leg_lo', [cone([0, 0, -.02], [0, .045, .45], .062, .045, { k: .05, bulge: .012 }), cone([0, .045, .45], [0, 0, 1], .045, .007, { k: .05 }), cone([0, .02, .05], [0, .15, -.08], .045, .004, { k: .04 }), cone([0, .05, .4], [0, .11, .3], .025, .003, { k: .03 })], { lo: [-.15, -.15, -.2], hi: [.15, .25, 1.05], cell: .015, disp: (x, y, z) => ld(x, y, z) * .6, aoScale: .1, thickScale: .2 })
  },
  mushroom() {
    for (const [n, s, c] of [['mushA', 3, 3], ['mushB', 11, 5]]) {
      const { P, caplist } = mushroom(s, c)
      const mask = (x, y, z, a, b) => { let m = 0; for (const [t, R] of caplist) { const q = hypot(x - t[0], z - t[2]), dy = y - t[1]; if (q < R * 1.15 && dy > -.12 * R * 2.5) m = max(m, b < -.1 ? .62 : clamp((q / R - .62) * 1.3) * .30) } return max(m, .34 * clamp(y * 1.3)) }
      plant(n, P, mask, (x, y, z) => fbm(x * 8, y * 8, z * 8, 3) * .014, .0135, .027)()
    }
  },
  coral() { for (const [n, s] of [['coralA', 5], ['coralB', 23]]) { const P = coral(s); plant(n, P, (x, y) => clamp((y - .42) / .35), (x, y, z) => fbm(x * 12, y * 12, z * 12, 2) * .008, .0125, .022)() } },
  fern() { const P = fern(8); plant('fern', P, (x, y, z) => clamp((y - .3) / .5) * .8 + .2 * clamp(noise(x * 20, y * 20, z * 20) * 2), (x, y, z) => fbm(x * 14, y * 14, z * 14, 2) * .005, .0105, .019)() },
  bulbs() { const { P, tips } = bulbs(4); plant('bulbs', P, (x, y, z) => { let m = 0; for (const t of tips) m = max(m, clamp(1.6 - hypot(x - t[0], (y - t[1]) * .72, z - t[2]) / .055 * .9)); return m }, (x, y, z) => fbm(x * 12, y * 12, z * 12, 2) * .006, .0115, .021)() },
  portal() {
    const P = [torus([0, 2.35, 0], 2.15, .34, { k: .3 })], r = rng(5)
    for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283 + r() * .15, R = 2.2 + r() * .2, s = .25 + r() * .22; P.push(ell([cos(a) * R, 2.35 + sin(a) * R, (r() - .5) * .3], [s, s * (.7 + r() * .6), s * (.9 + r() * .5)], { rot: [r() * 3, r() * 3, a], k: .07 })) }
    for (const q of [-1, 1]) P.push(cone([q * 2.5, -.5, .1], [q * 2.25, 1.7, 0], .75, .35, { k: .4 }), cone([q * 1.9, 3.9, 0], [q * 2.5, 5.5, -.15], .32, .03, { k: .3 }), cone([q * 1.2, 4.35, .05], [q * 1.45, 5.35, .1], .24, .02, { k: .25 }), cone([q * 2.35, 2.9, 0], [q * 3.15, 4.1, -.1], .3, .02, { k: .25 }))
    P.push(ell([0, -.35, .1], [2.7, .6, 1.1], { k: .4 }))
    const vein = (x, y, z) => abs(noise(x * 1.7 + 4, y * 1.7, z * 1.7) + .35 * noise(x * 4, y * 4, z * 4))
    mesh('portal', P, { lo: [-3.7, -.6, -1.3], hi: [3.7, 5.8, 1.4], cell: .046, disp: (x, y, z) => { const s = fbm(x * 1.6, y * 1.6, z * 1.6, 5) * .22 + abs(noise(x * 3.1, y * 5, z * 3.1)) * .06; return s + .05 * clamp(1 - vein(x, y, z) / .07) }, mask: (x, y, z) => clamp(1.2 - vein(x, y, z) / .055), aoScale: .4, thickScale: .8 })
  },
}
const want = process.argv.slice(2)
if (want.length === 1) JOBS[want[0]]()
else for (const j of want.length ? want : Object.keys(JOBS)) spawn(process.execPath, [new URL(import.meta.url).pathname, j], { stdio: 'inherit' }) // parallel
