import { lite } from './device'
import * as THREE from 'three'
import { loadBin } from './bin'
import { stalkerMaterial, STALK_U } from './materials'
import { clamp, damp, groundH, Nav, lerp, smooth } from './height'

const SC = .92
interface Leg { side: number, hipL: THREE.Vector3, home: THREE.Vector3, foot: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3, t: number, up: THREE.Mesh, lo: THREE.Mesh, grp: number }
export type Mood = 'sleep' | 'roam' | 'hunt' | 'flee'
/** Der Schlinger: sechs Beine mit inverser Kinematik, folgt einem BFS-Flussfeld. */
export class Stalker {
  root = new THREE.Group(); pos = new THREE.Vector3(); yaw = 0; mood: Mood = 'sleep'; speed = 0; private legs: Leg[] = []; private body!: THREE.Mesh; private D: Int32Array | null = null; private reT = 0; private moodT = 0; private goal = { x: 0, z: 0 }; private reach!: Int32Array
  private by = 0; private vel = new THREE.Vector3(); private wake = 0; private lunge = 0; private tilt = new THREE.Quaternion(); rage = 0; onStep: (p: THREE.Vector3) => void = () => { }; onMood: (m: Mood) => void = () => { }; homePos = { x: 0, z: 0 }; lostT = 0
  constructor(private nav: Nav) { }
  async load(x: number, z: number, reach: Int32Array) {
    this.reach = reach; const [b, u, l] = await Promise.all(['stalker', 'leg_up', 'leg_lo'].map(n => loadBin(n, n === 'stalker' ? lite(30000, .3) : lite(3000, .4)))), mat = stalkerMaterial()
    this.body = new THREE.Mesh(b, mat); this.body.castShadow = true; this.body.receiveShadow = true; this.root.add(this.body)
    for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
      const up = new THREE.Mesh(u, mat), lo = new THREE.Mesh(l, mat); up.castShadow = lo.castShadow = true; up.receiveShadow = lo.receiveShadow = true; up.frustumCulled = lo.frustumCulled = false; this.root.add(up, lo)
      this.legs.push({ side: s, hipL: new THREE.Vector3(s * .30, .0, .42 - i * .5), home: new THREE.Vector3(s * (1.15 + (i === 1 ? .22 : 0)), 0, 1.05 - i * 1.05), foot: new THREE.Vector3(), from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1, up, lo, grp: (i + (s > 0 ? 0 : 1)) % 2 })
    }
    const c = this.nav.pos(this.nav.nearest(x, z, reach)); this.homePos = c; this.reset()
  }
  reset() { this.pos.set(this.homePos.x, groundH(this.homePos.x, this.homePos.z), this.homePos.z); this.mood = 'sleep'; this.rage = 0; this.speed = 0; this.wake = 0; this.vel.set(0, 0, 0); this.by = this.pos.y + .25; this.D = null; this.yaw = .6; for (const l of this.legs) { this.homeOf(l, l.foot); l.t = 1 } }
  private homeOf(l: Leg, o: THREE.Vector3, lead = 0) { o.copy(l.home).multiplyScalar(SC).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).add(this.pos).addScaledVector(this.vel, lead); o.y = groundH(o.x, o.z); if (o.y < this.pos.y - 1.4) { o.lerp(this.pos, .45); o.y = Math.max(groundH(o.x, o.z), this.pos.y - .6) } return o }
  set(m: Mood, t = 0) { if (m !== this.mood) { this.mood = m; this.moodT = t; this.reT = 0; this.onMood(m) } else this.moodT = Math.max(this.moodT, t) }
  /** liefert true, wenn der Spieler getroffen wird */
  update(dt: number, t: number, p: THREE.Vector3, alive: boolean, enraged: boolean): boolean {
    const dx = p.x - this.pos.x, dz = p.z - this.pos.z, dist = Math.hypot(dx, dz); this.moodT -= dt; this.reT -= dt; let hit = false
    this.wake = damp(this.wake, this.mood === 'sleep' ? 0 : 1, 1.8, dt); const sees = alive && dist < (enraged ? 60 : 15)
    if (this.mood === 'roam') { if (sees) this.set('hunt', 7); else if (this.moodT < 0 || Math.hypot(this.goal.x - this.pos.x, this.goal.z - this.pos.z) < 2) { const a = Math.random() * 6.28, r = 6 + Math.random() * 12, g = this.nav.pos(this.nav.nearest(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, this.reach)); this.goal = g; this.moodT = 9; this.reT = 0 } }
    else if (this.mood === 'hunt') { if (!alive) this.set('roam', 0); else if (dist < 20 || enraged) this.moodT = Math.max(this.moodT, 3.5); else if (this.moodT < 0) this.set('roam', 0) }
    else if (this.mood === 'flee' && this.moodT < 0) this.set('roam', 0)
    if (this.mood !== 'sleep' && this.reT < 0) { this.reT = this.mood === 'hunt' ? .22 : 1.2; const g = this.mood === 'hunt' ? p : this.goal; this.D = this.nav.field(g.x, g.z) }
    let want = 0, d: [number, number] | null = null
    if (this.mood !== 'sleep' && this.D) { d = this.mood === 'hunt' && dist < 2.2 ? [dx / (dist || 1), dz / (dist || 1)] : this.nav.dir(this.D, this.pos.x, this.pos.z, 3); want = this.mood === 'hunt' ? (enraged ? 4.9 : 4.25) : this.mood === 'flee' ? 3.6 : 1.7
      if (this.mood === 'flee') { const o = this.nav.dir(this.D, this.pos.x, this.pos.z, 2); d = o } }
    this.speed = damp(this.speed, d ? want : 0, 2.6, dt)
    if (d && (d[0] || d[1])) {
      const w = Math.atan2(d[0], d[1]); let a = w - this.yaw; a = Math.atan2(Math.sin(a), Math.cos(a)); const turn = clamp(a * 4, -3.1, 3.1); this.yaw += turn * dt; const f = Math.max(.15, Math.cos(a))
      const ox = Math.sin(this.yaw) * .35 + d[0] * .65, oz = Math.cos(this.yaw) * .35 + d[1] * .65, sx = ox * this.speed * f, sz = oz * this.speed * f
      const ok = (x: number, z: number) => this.nav.ok[this.nav.idx(x, z)]; let nx = this.pos.x + sx * dt, nz = this.pos.z + sz * dt
      if (!ok(nx, nz) && ok(this.pos.x, this.pos.z)) { if (ok(nx, this.pos.z)) nz = this.pos.z; else if (ok(this.pos.x, nz)) nx = this.pos.x; else { nx = this.pos.x + d[0] * this.speed * .3 * dt; nz = this.pos.z + d[1] * this.speed * .3 * dt } }
      this.vel.set((nx - this.pos.x) / dt, 0, (nz - this.pos.z) / dt); this.pos.x = nx; this.pos.z = nz
    } else this.vel.multiplyScalar(.9)
    this.pos.y = damp(this.pos.y, groundH(this.pos.x, this.pos.z), 9, dt)
    if (this.mood === 'hunt' && alive && dist < 1.75 && Math.abs(p.y - this.pos.y) < 1.15) { hit = true; this.lunge = 1; this.goal = this.nav.pos(this.nav.nearest(this.pos.x - dx * 6, this.pos.z - dz * 6, this.reach)); this.set('flee', 4.2) }
    this.lunge = damp(this.lunge, this.mood === 'hunt' && dist < 3.4 ? .45 : 0, 6, dt); this.rage = damp(this.rage, this.mood === 'hunt' ? 1 : 0, 2.4, dt); STALK_U.uRage.value = this.rage
    this.pose(dt, t); return hit
  }
  private va = new THREE.Vector3(); private vb = new THREE.Vector3(); private vc = new THREE.Vector3(); private vd = new THREE.Vector3(); private m4 = new THREE.Matrix4()
  private pose(dt: number, t: number) {
    const mv = clamp(this.speed / 4, 0, 1), L = this.legs; let avg = 0
    for (const l of L) {
      if (l.t < 1) { l.t = Math.min(1, l.t + dt * lerp(4.2, 7.5, mv)); const k = l.t * l.t * (3 - 2 * l.t); l.foot.lerpVectors(l.from, l.to, k); l.foot.y += Math.sin(l.t * Math.PI) * lerp(.22, .42, mv); if (l.t >= 1) this.onStep(l.foot) }
      else { this.homeOf(l, this.va, .05); const d = Math.hypot(this.va.x - l.foot.x, this.va.z - l.foot.z); if (d > lerp(.25, .62, mv) && !L.some(o => o.grp !== l.grp && o.t < .72) || d > 1.7) { l.from.copy(l.foot); this.homeOf(l, l.to, lerp(.06, .17, mv)); l.t = 0 } }
      avg += l.t < 1 ? l.to.y : l.foot.y
    }
    avg /= 6; this.by = damp(this.by, avg + lerp(.20, .84 + .04 * Math.sin(t * 2.2), this.wake) - this.lunge * .18, 7, dt)
    const f = (L[0].foot.y + L[3].foot.y - L[2].foot.y - L[5].foot.y) / 2, r = (L[0].foot.y + L[1].foot.y + L[2].foot.y - L[3].foot.y - L[4].foot.y - L[5].foot.y) / 3
    const e = new THREE.Euler(-Math.atan2(f, 2.1) * .7 - .10 * this.wake + this.lunge * .28 + Math.sin(t * 1.3) * .03, this.yaw, Math.atan2(r, 2.5) * .7 + Math.sin(t * 9) * .035 * mv, 'YXZ'); this.tilt.slerp(new THREE.Quaternion().setFromEuler(e), 1 - Math.exp(-9 * dt))
    this.body.position.set(this.pos.x, this.by, this.pos.z).addScaledVector(this.va.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), this.lunge * .35); this.body.quaternion.copy(this.tilt); const br = 1 + Math.sin(t * lerp(1.1, 4.5, this.rage)) * .018; this.body.scale.set(SC * br, SC * br, SC)
    for (const l of L) {
      const hip = this.va.copy(l.hipL).multiplyScalar(SC).applyQuaternion(this.tilt).add(this.body.position), ft = l.foot, A = .92, Bq = 1.08, D = this.vb.subVectors(ft, hip), d = clamp(D.length(), .25, A + Bq - .01); D.normalize()
      const a = Math.acos(clamp((A * A + d * d - Bq * Bq) / (2 * A * d), -1, 1)), out = this.vc.set(l.side, 0, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, this.yaw).multiplyScalar(.35); out.y += 1; out.addScaledVector(D, -out.dot(D)).normalize()
      const knee = this.vd.copy(hip).addScaledVector(D, Math.cos(a) * A).addScaledVector(out, Math.sin(a) * A)
      this.aim(l.up, hip, knee, out, A); this.aim(l.lo, knee, ft, out, knee.distanceTo(ft))
    }
  }
  private ax = new THREE.Vector3(); private ay = new THREE.Vector3(); private az = new THREE.Vector3()
  private aim(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, up: THREE.Vector3, len: number) { this.az.subVectors(b, a).normalize(); this.ax.crossVectors(up, this.az).normalize(); this.ay.crossVectors(this.az, this.ax); m.quaternion.setFromRotationMatrix(this.m4.makeBasis(this.ax, this.ay, this.az)); m.position.copy(a); m.scale.set(1.15, 1.15, len) }
  get awake() { return this.mood !== 'sleep' } get head() { return this.body.localToWorld(this.va.set(0, .06, .95)) } get near() { return smooth(18, 4, 0) }
}
