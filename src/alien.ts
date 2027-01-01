import { lite } from './device'
import * as THREE from 'three'
import { loadBin } from './bin'
import { GEL_WOBBLE_U, gelMaterial, bodyMaterial } from './materials'
import { clamp, damp, lerp, smooth } from './height'
import { shadowProxy } from './objects'

const REST: [string, string | null, number, number, number][] = [
  ['hips', null, 0, .32, 0], ['spine', 'hips', 0, .42, 0], ['chest', 'spine', 0, .55, 0], ['head', 'chest', 0, .70, .01],
  ['armL', 'chest', .135, .61, 0], ['foreL', 'armL', .27, .52, 0], ['handL', 'foreL', .405, .425, 0], ['armR', 'chest', -.135, .61, 0], ['foreR', 'armR', -.27, .52, 0], ['handR', 'foreR', -.405, .425, 0],
  ['legL', 'hips', .087, .27, 0], ['shinL', 'legL', .096, .145, .004], ['footL', 'shinL', .1, .055, 0], ['legR', 'hips', -.087, .27, 0], ['shinR', 'legR', -.096, .145, .004], ['footR', 'shinR', -.1, .055, 0],
  ['tail1', 'hips', 0, .30, -.11], ['tail2', 'tail1', 0, .215, -.27], ['tail3', 'tail2', 0, .135, -.42], ['tail4', 'tail3', 0, .088, -.55], ['tail5', 'tail4', 0, .065, -.66],
]
const { sin, cos, abs, max, min, PI, sqrt } = Math
export class Alien {
  root = new THREE.Group(); private body = new THREE.Group(); B: Record<string, THREE.Bone> = {}
  wob = GEL_WOBBLE_U(); private ph = 0; private sq = 1; private sqv = 0; private lag = new THREE.Vector3(); private lagV = new THREE.Vector3(); private pv = new THREE.Vector3()
  private ty: number[] = [0, 0, 0, 0, 0]; private tp: number[] = [0, 0, 0, 0, 0]; private yawP = 0; private lean = 0; private roll = 0; private air = 0; private rip = 0; private blink = 2; private eyes: THREE.Mesh[] = []; hurt = 0
  private lookY = 0; private cheer = 0; onStep: (foot: number) => void = () => { }
  async load() {
    const [sk, gl] = await Promise.all([loadBin('alien_skin', lite(42000, .33)), loadBin('alien_gel', lite(44000, .33))])
    const bones = REST.map(([n, p, x, y, z]) => { const b = new THREE.Bone(); b.name = n; const q = p && REST.find(r => r[0] === p)!; b.position.set(x - (q ? q[2] : 0), y - (q ? q[3] : 0), z - (q ? q[4] : 0)); b.userData.r = b.position.clone(); this.B[n] = b; if (p) this.B[p].add(b); return b })
    this.body.add(bones[0]); this.root.add(this.body); this.body.scale.setScalar(1.15); this.root.updateMatrixWorld(true)
    const skel = new THREE.Skeleton(bones)
    const gel = gelMaterial({ key: 'alien', color: 0x16c8dc, deep: 0x2a8fe0, back: 0x12b8a8, atten: 0x3fe0ee, dist: .62, thick: .34, trans: .80, wobble: this.wob, glow: 1 })
    for (const [g, m] of [[sk, bodyMaterial(this.wob)], [gl, gel]] as const) { const s = new THREE.SkinnedMesh(g, m); s.castShadow = true; s.receiveShadow = true; s.frustumCulled = false; this.body.add(s); s.updateMatrixWorld(true); s.bind(skel, s.matrixWorld); { s.renderOrder = m === gel ? 1 : 0; s.castShadow = false; s.layers.set(1); const p = shadowProxy(s) as unknown as THREE.SkinnedMesh; this.body.add(p); p.updateMatrixWorld(true); p.bind(skel, p.matrixWorld) } }
    const em = new THREE.MeshPhysicalMaterial({ color: 0x07060d, roughness: .08, clearcoat: 1, clearcoatRoughness: .02, envMapIntensity: 2.2, iridescence: .5, iridescenceIOR: 1.4 })
    em.onBeforeCompile = s => { // Iris nur unter flachem Licht sichtbar
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvR=position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vR;').replace('#include <emissivemap_fragment>', `float rr=length(vR.xy);totalEmissiveRadiance+=mix(vec3(.05,.62,.66),vec3(.16,.14,.55),vR.y*.5+.5)*smoothstep(.56,.84,rr)*smoothstep(.985,.90,rr)*step(0.,vR.z)*(.93+.07*sin(atan(vR.y,vR.x)*41.))*.62*(.62-.50*vR.y);
        {vec2 q=vR.xy-vec2(-.26,.38);float h=smoothstep(.17,.12,length(q*vec2(1.,.8)));vec2 q2=vR.xy-vec2(.24,-.34);h+=.35*smoothstep(.10,.04,length(q2));totalEmissiveRadiance+=vec3(.80,.93,1.)*h*.85*step(0.,vR.z);}`) }
    const eg = new THREE.SphereGeometry(1, 40, 28)
    for (const s of [1, -1]) { const m = new THREE.Mesh(eg, em); m.scale.set(.057, .066, .034); m.position.set(.126 * s, .866 - .70, .168 - .01); m.rotation.set(-.05, s * .82, 0, 'YXZ'); m.castShadow = true; this.B.head.add(m); this.eyes.push(m) }
  }
  land(v: number) { this.sqv -= clamp(v * .55, .6, 5.5); this.rip = min(1.3, this.rip + v * .13) }
  jolt(k: number) { this.sqv -= k; this.rip = min(1.5, this.rip + k * .4) }
  /** f: Zustand aus der Spiellogik */
  update(dt: number, t: number, f: { pos: THREE.Vector3, vel: THREE.Vector3, yaw: number, ground: boolean, look: number, win?: boolean }) {
    const B = this.B, sp = Math.hypot(f.vel.x, f.vel.z), run = smooth(3.6, 6, sp), mv = smooth(.15, 1.6, sp)
    this.root.position.copy(f.pos); let dy = f.yaw - this.yawP; dy = Math.atan2(sin(dy), cos(dy)); this.yawP = f.yaw; this.root.rotation.y = f.yaw
    const yr = clamp(dy / max(dt, .001), -9, 9)
    // Feder: Stauchen / Strecken volumenerhaltend
    const n = 4, h = dt / n; for (let i = 0; i < n; i++) { this.sqv += (-210 * (this.sq - 1) - 10.5 * this.sqv) * h; this.sq += this.sqv * h }
    this.sq = clamp(this.sq, .62, 1.34)
    const str = f.ground ? 0 : clamp(abs(f.vel.y) * .016, 0, .10), sy = this.sq + str; this.body.scale.set(1.15 / sqrt(sy), 1.15 * sy, 1.15 / sqrt(sy))
    // Nachschwingen: Beschleunigung in Körperkoordinaten treibt eine gedämpfte Feder
    const ac = f.vel.clone().sub(this.pv).divideScalar(max(dt, .004)).clampLength(0, 60); this.pv.copy(f.vel); ac.applyAxisAngle(new THREE.Vector3(0, 1, 0), -f.yaw); ac.x += yr * sp * .25; ac.y *= .5
    for (let i = 0; i < n; i++) { this.lagV.addScaledVector(ac, -.055 * h * 1).addScaledVector(this.lag, -150 * h).addScaledVector(this.lagV, -6.5 * h); this.lag.addScaledVector(this.lagV, h * 6) }
    this.lag.clampLength(0, .11); this.wob.uLag.value.copy(this.lag); this.rip = damp(this.rip, mv * .10 * (1 + run), 3.2, dt); this.wob.uRip.value = this.rip
    this.hurt = damp(this.hurt, 0, 2.2, dt); this.wob.uHurt.value = this.hurt
    this.air = damp(this.air, f.ground ? 0 : 1, 12, dt); const air = this.air, gr = 1 - air
    const p0 = this.ph; this.ph += dt * lerp(6.2, 12.2, run) * clamp(sp / lerp(3.2, 6.2, run), .0, 1.3) * (sp > .2 ? 1 : 0); const ph = this.ph
    if (f.ground && mv > .3 && Math.floor(p0 / PI) !== Math.floor(ph / PI)) { this.onStep(Math.floor(ph / PI) % 2); this.sqv -= .35 + run * .5 }
    const s = sin(ph), c = cos(ph), A = lerp(.72, 1.15, run) * mv * gr
    const leg = (L: string, ss: number, cc: number, off: number) => {
      B['leg' + L].rotation.x = -ss * A - .25 * air * (off ? 1 : -.7) - .55 * air; B['shin' + L].rotation.x = max(0, cc) * A * 1.15 + .15 * mv + .95 * air; B['foot' + L].rotation.x = ss * A * .35 - max(0, cc) * .3 * A - .1 * air
      B['leg' + L].rotation.z = (off ? -1 : 1) * .05 * air; B['foot' + L].position.y = B['foot' + L].userData.r.y; B['leg' + L].position.y = B['leg' + L].userData.r.y + max(0, cc) * .035 * mv * gr
    }
    leg('L', s, c, 0); leg('R', -s, -c, 1)
    const br = sin(t * 1.9), bob = abs(c) * lerp(.018, .050, run) * mv * gr
    this.lean = damp(this.lean, run * .26 + mv * .07 + clamp(-this.lag.z * 2.5, -.25, .25), 9, dt); this.roll = damp(this.roll, clamp(-yr * .045 * mv, -.28, .28), 8, dt)
    B.hips.position.y = .32 + bob - .012 * mv * gr + br * .0035; B.hips.rotation.set(this.lean * .6 + .12 * air * sin(t * 3), s * .13 * mv, this.roll + c * .06 * mv * gr)
    B.spine.rotation.set(this.lean * .25 + br * .012, -s * .12 * mv, -c * .045 * mv); B.chest.rotation.set(this.lean * .2 - br * .02, -s * .16 * mv, -c * .03 * mv); const bs = 1 + br * .012; B.chest.scale.set(bs, 1, bs)
    const lk = clamp(Math.atan2(sin(f.look - f.yaw), cos(f.look - f.yaw)), -.75, .75); this.lookY = damp(this.lookY, lk * (1 - .5 * run) + (1 - mv) * sin(t * .43) * .22, 5, dt)
    B.head.rotation.set(-this.lean * .75 + br * .025 + .10 * s * c * mv - air * clamp(f.vel.y * .04, -.3, .25), this.lookY + s * .08 * mv, c * .05 * mv + sin(t * .7) * .03 - this.lookY * .12)
    this.cheer = damp(this.cheer, f.win ? 1 : 0, 4, dt); const ch = this.cheer
    const arm = (L: string, q: number, ss: number) => {
      const up = air * (.95 + .2 * sin(t * 15 + q)) + ch * 1.35, run1 = run * .32
      B['arm' + L].rotation.set(ss * lerp(.5, .95, run) * mv * gr * .9 + .1, -q * (ss * .35 * mv + .12), q * (-.50 + run1 + .035 * br + up), 'ZXY')
      B['fore' + L].rotation.set(0, -q * (.35 + .55 * run + .2 * ss * mv) * (1 - air * .6), q * (-.18 + .1 * br + .22 * air + ch * .5), 'ZYX'); B['hand' + L].rotation.set(0, 0, q * (.28 + .18 * sin(t * 1.9 - .6) + .35 * air + run * .2 * ss))
    }
    arm('L', 1, s); arm('R', -1, -s)
    // Schwanz: Kette folgt verzögert
    let ay = clamp(-yr * .085, -.5, .5) + s * .10 * mv, ap = clamp(f.vel.y * .055, -.45, .4) + run * .16
    for (let i = 0; i < 5; i++) {
      const k = 11 - i * 1.6; this.ty[i] = damp(this.ty[i], ay, k, dt); this.tp[i] = damp(this.tp[i], ap, k, dt); ay = this.ty[i]; ap = this.tp[i]
      const w = sin(t * 1.5 - i * .75) * .07 * (1 - mv * .4) + sin(ph - i * .7) * .07 * mv; B['tail' + (i + 1)].rotation.set(this.tp[i] * .75 + (i < 2 ? .06 : -.05) * (1 - air) - this.sqv * .008 - this.lean * (i ? 0 : .5) + .035 * sin(t * 1.3 - i * .6), this.ty[i] * .75 + w, 0)
    }
    this.blink -= dt; if (this.blink < 0) this.blink = 1.8 + Math.random() * 3.6; const bl = this.blink < .16 ? abs(this.blink - .08) / .08 : 1; for (const e of this.eyes) e.scale.y = .066 * max(.08, bl * (1 - ch * .0))
  }
}
