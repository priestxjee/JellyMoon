import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptSimplifier } from 'meshoptimizer'
import { terrainH, landDist, slopeN, rng, rasterRock, posts, fbm, START, PORTAL, BRIDGE_X } from './height'
import { patch, plantMaterial } from './materials'
import { loadBin } from './bin'
import { lite, MOBILE } from './device'
import type { Emitter } from './terrain'

const { hypot, PI, cos, sin } = Math
function simplify(g: THREE.BufferGeometry, tris: number) {
  const idx = g.index!.array instanceof Uint32Array ? g.index!.array : new Uint32Array(g.index!.array), p = new Float32Array(g.attributes.position.array)
  const [out] = MeshoptSimplifier.simplify(idx, p, 3, Math.min(tris * 3, idx.length), 1, [])
  const o = new THREE.BufferGeometry()
  for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.setIndex(new THREE.BufferAttribute(new Uint32Array(out), 1)); return o
}
interface Inst { m: THREE.Matrix4, p: THREE.Vector3 }
export const CRYSTAL_SPOTS: [number, number][] = [[-7, 22], [11, 25], [25, 14], [-25, 21], [-27, -1], [-10, -6], [2, 2], [18, -14], [27, -23], [-21, -25]]

export async function buildFlora(scene: THREE.Scene, dustTex: { d: THREE.Texture, n: THREE.Texture, c: THREE.Texture, cn: THREE.Texture }) {
  await MeshoptSimplifier.ready
  const R = rng(77), loader = new GLTFLoader(), emit: Emitter[] = []
  const q = new THREE.Quaternion(), e = new THREE.Euler(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3()
  const names = ['moon_rock_02', 'moon_rock_03', 'moon_rock_04', 'moon_rock_05', 'moon_rock_06', 'moon_rock_07', 'rock_face_01']
  const rocks = await Promise.all(names.map(async n => {
    const gl = await loader.loadAsync(`${import.meta.env.BASE_URL}assets/rocks/${n}/${n}.gltf`); let mesh!: THREE.Mesh
    gl.scene.updateMatrixWorld(true); gl.scene.traverse(o => { if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh })
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld); g.computeBoundingBox(); const b = g.boundingBox!, c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3())
    g.translate(-c.x, -b.min.y, -c.z); const k = 2 / Math.max(s.x, s.z); g.scale(k, k, k) // Radius ~1, Boden bei 0
    const src = mesh.material as THREE.MeshStandardMaterial
    for (const t of [src.map, src.normalMap, src.roughnessMap]) if (t) t.anisotropy = 8
    const mat = patch(new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, aoMap: null, roughness: 1, normalScale: new THREE.Vector2(1.3, 1.3) }), {
      key: 'rock', uniforms: { tDn: { value: dustTex.n }, tD: { value: dustTex.d } }, fHead: 'uniform sampler2D tDn,tD;',
      color: `vec3 gn=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));float lm=dot(diffuseColor.rgb,vec3(.333));float n1=fb(vWP*.5),n2=fb(vWP*2.3+4.);
        vec3 alb=mix(diffuseColor.rgb,vec3(lm),.72)*vec3(.30,.32,.45)*(.55+.55*n1);alb*=mix(1.,.5,smoothstep(.52,.68,n2));
        vec3 du=texture2D(tD,vWP.xz*.36).rgb*vec3(.26,.27,.37);float dst=smoothstep(.55,.9,gn.y+.25*(n2-.5));alb=mix(alb,du,dst*.75);diffuseColor.rgb=alb;`,
      rough: 'roughnessFactor=mix(clamp(roughnessFactor*.62,.25,1.),.9,dst);',
      normal: `{vec3 a=texture2D(tDn,vWP.zy*.55).xyz*2.-1.,b=texture2D(tDn,vWP.xy*.55).xyz*2.-1.,c=texture2D(tDn,vWP.xz*.55).xyz*2.-1.;vec3 w=pow(abs(gn),vec3(4.));w/=w.x+w.y+w.z;normal=normalize(normal+(viewMatrix*vec4(vec3(0.,a.y,a.x)*w.x+vec3(b.x,b.y,0.)*w.z+vec3(c.x,0.,-c.y)*w.y,0.)).xyz*.7);}`,
      emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(vGl*(.5+.5*clamp(.6-wN.y*.4,0.,1.))+dynGlow(vWP,wN,.15))*1.6;',
      ao: 'smoothstep(-.10,.55,vRest.y)*.65+.35',
    })
    const n0 = g.attributes.position.count; g.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(n0 * 3).fill(1), 3))
    return { full: g, half: simplify(g, lite(2600, .25)), mid: simplify(g, lite(1400, .2)), tiny: simplify(g, lite(260, .35)), low: simplify(g, lite(100, .5)), ras: simplify(g, 700), mat, h: s.y * k }
  }))
  const lavaMat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .9, envMapIntensity: 1.1 }), {
    key: 'lava', uniforms: { tC: { value: dustTex.c }, tCn: { value: dustTex.cn } }, fHead: 'uniform sampler2D tC,tCn;',
    color: `vec3 gn=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));vec3 bw=pow(abs(gn),vec3(6.));bw/=bw.x+bw.y+bw.z;vec3 wp=vWP*.55;
      vec3 cc=texture2D(tC,wp.zy).rgb*bw.x+texture2D(tC,wp.xy).rgb*bw.z+texture2D(tC,wp.xz).rgb*bw.y;float n1=fb(vWP*.8),n2=fb(vWP*4.5);
      vec3 alb=cc*mix(vec3(.95,.92,1.10),vec3(1.10,.95,1.15),smoothstep(.45,.65,n1))*1.25+.012;
      float cr=smoothstep(.50,.72,gn.y*.5+.5*n2+.15*n1)*smoothstep(.35,.8,vBk.x);alb=mix(alb,vec3(.085,.088,.115)*(.55+.9*n2),cr*.7);diffuseColor.rgb=alb;`,
    rough: 'roughnessFactor=mix(.36+.4*n2,.8,cr);',
    normal: `{vec3 a=texture2D(tCn,wp.zy).xyz*2.-1.,b=texture2D(tCn,wp.xy).xyz*2.-1.,c=texture2D(tCn,wp.xz).xyz*2.-1.;vec3 q=vWP*13.;float e=.3,h=vn(q);vec3 g=vec3(vn(q+vec3(e,0,0))-h,vn(q+vec3(0,e,0))-h,vn(q+vec3(0,0,e))-h);normal=normalize(normal+(viewMatrix*vec4(vec3(0.,a.y,a.x)*bw.x+vec3(b.x,b.y,0.)*bw.z+vec3(c.x,0.,-c.y)*bw.y-g*.9,0.)).xyz*.9);}`,
    emissive: 'totalEmissiveRadiance+=diffuseColor.rgb*(vGl*(.5+.5*clamp(.6-wN.y*.4,0.,1.))+dynGlow(vWP,wN,.15))*1.8*vBk.x;', ao: 'mix(.06,1.,vBk.x)*(smoothstep(-.1,.45,vRest.y)*.5+.5)',
  })
  for (const n of ['lavaA', 'lavaB', 'lavaC']) { const g = await loadBin(n); rocks.push({ full: simplify(g, lite(36000, .14)), half: simplify(g, lite(5200, .25)), mid: simplify(g, lite(3600, .2)), tiny: simplify(g, lite(500, .35)), low: simplify(g, lite(140, .5)), ras: simplify(g, 900), mat: lavaMat, h: 2 }) }
  type Lod = 'full' | 'mid' | 'low'
  const lists: Record<string, Inst[]> = {}
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  function addRock(t: number, lod: Lod, x: number, z: number, s: number, o: { sink?: number, rot?: number, tilt?: number, sy?: number, solid?: boolean, y?: number } = {}) {
    const y = (o.y ?? terrainH(x, z)) - (o.sink ?? .22) * s
    q.setFromEuler(e.set((R() - .5) * (o.tilt ?? .5), o.rot ?? R() * 6.28, (R() - .5) * (o.tilt ?? .5)))
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s * (o.sy ?? .8 + R() * .5), s));
    (lists[t + lod] ??= []).push({ m, p: new THREE.Vector3(x, y, z) })
    if (o.solid) { const g = rocks[t].ras, P = g.attributes.position, I = g.index!; for (let i = 0; i < I.count; i += 3) { for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(P, I.getX(i + k)).applyMatrix4(m); rasterRock(v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z) } }
  }
  const free = (x: number, z: number, r: number) => landDist(x, z) > r && hypot(x - START.x, z - START.z) > 3 + r && !(Math.abs(x) < 2.2 + r && z > 12 && z < 34) && hypot(x - PORTAL.x, z - PORTAL.z) > 5 + r && !(Math.abs(x - BRIDGE_X) < 3.4 + r && z < -22 && z > -66)
    && CRYSTAL_SPOTS.every(c => hypot(x - c[0], z - c[1]) > 1.8 + r)
  const valley = (x: number, z: number) => hypot(x / 35, (z - 3) / 38)
  // --- komponierte Felsgruppen: Vordergrund am Start, Landmarken, Rahmen der Brücke ---
  const hero: [number, number, number, number, number, number][] = [ // typ,x,z,s,drehung,sy  (7–9 = Lava)
    [7, -6.4, 27.6, 1.15, 2.4, .95], [8, -8.4, 29.6, 1.3, 2, 1], [8, 6.6, 29.4, 1.05, 1, 1], [7, 8.6, 31.0, 1.2, 4, .9], [8, -3.9, 33.2, .7, .6, .8],
    [8, -12.5, 1.5, 1.7, 1, 1.1], [9, -17.5, -3, 1.8, 2.5, 1.1], [7, 9.5, -2.5, 1.5, .5, 1.1], [8, 17, 4, 2.0, 3, 1.2], [0, -19, 16.5, 2.2, 5, 1.1], [9, 21, 21, 1.7, 1, 1.05], [7, -10.5, 15.5, 1.3, 3.6, 1],
    [9, -4.6, -26.5, 1.35, .2, 1.1], [7, 10.8, -26, 1.9, 3.4, 1.15], [8, 12.6, -23.5, 1.5, 1, 1.1], [8, -6.9, -24.2, 1.3, 2, 1],
    [9, -5.4, -74, 1.5, 1.1, 1.1], [7, 11.8, -74, 1.9, 4.0, 1.2], [8, 13, -66, 1.7, 1, 1.1], [8, -8, -63, 1.6, 2, .9], [9, 8.9, -80, 1.6, 2, 1.1], [8, -2, -80, 2.0, 2, 1.2],
  ]
  for (const [t, x, z, s, r, sy] of hero) addRock(t, 'full', x, z, s, { rot: r, sy, tilt: .22, solid: true, sink: .3 })
  for (let i = 0, n = 0; i < 900 && n < 30; i++) { const x = (R() - .5) * 68, z = -32 + R() * 72, s = .7 + R() * R() * 1.8; if (!free(x, z, s + .5) || valley(x, z) > 1.03) continue; { const lv = R() < .62; addRock(lv ? 7 + (R() * 3 | 0) : R() * 6 | 0, 'full', x, z, lv ? s * .72 : s, { solid: true }) } n++ }
  // Wandfuß und Felsnadeln
  for (let i = 0; i < 46; i++) { const a = PI * (-.12 + R() * 1.24), k = 1.03 + R() * .35, x = cos(a) * 35 * k, z = 3 + sin(a) * 38 * k, s = 1.5 + R() * 3.4; if (landDist(x, z) > s * .4) addRock(R() < .2 ? 6 : 7 + (R() * 3 | 0), 'full', x, z, s * .8, { sy: .8 + R() * .7, sink: .35, solid: k < 1.15 }) }
  // schwebende Inselbrocken / Nadeln im Abgrund als Mittelgrund
  const spire: [number, number, number, number, number][] = [[-25, -56, 5, 3.0, -25], [-38, -84, 8, 3.2, -38], [31, -60, 5, 2.9, -25], [47, -90, 8, 3.1, -37], [-20, -118, 8, 3.0, -38], [38, -130, 9, 3.1, -40], [-62, -62, 10, 3.2, -38], [66, -56, 10, 3.2, -38]]
  for (const [x, z, s, sy, y] of spire) { addRock(9, 'full', x, z, s * .95, { sy: (-y + 2 + sy * 2.2) / (2.9 * s * .95), y, tilt: .1, sink: 0 }); addRock(7, 'full', x + s * .7, z + s * .5, s * .8, { sy: (-y - 3) / (2.2 * s * .8), y, tilt: .1, sink: 0 }) }
  // mittlere Steine in Nestern
  for (let i = 0, n = 0; i < 5200 && n < 560; i++) { const x = (R() - .5) * 74, z = -84 + R() * 128, s = .08 + R() ** 3 * .5, c = fbm(x * .16 + 9, z * .16, 3); if (c < .03 || landDist(x, z) < s * .5 + .1 || valley(x, z) > 1.16 && z > -40) continue; if (hypot(x - START.x, z - START.z) < 1.2) continue; addRock(R() < .55 ? 7 + (R() * 2 | 0) : R() * 6 | 0, 'mid', x, z, s, { tilt: 2, sink: .35 }); n++ }
  // Kiesel
  for (let i = 0, n = 0; i < 60000 && n < 7000; i++) { const x = (R() - .5) * 72, z = -84 + R() * 126, c = fbm(x * .3 + 2, z * .3, 3); if (c < -.02 + R() * .2 || landDist(x, z) < .1 || valley(x, z) > 1.08 && z > -40) continue; addRock(R() * 6 | 0, 'low', x, z, .022 + R() ** 3 * .10, { tilt: 3, sink: .4 }); n++ }

  // ---------- Pflanzen ----------
  const spec: Record<string, { stem: number, cap: number, glow: number, power: number, col: THREE.Color, files: string[], rad: number }> = {
    mush: { stem: 0x7fa9b8, cap: 0x1f6f88, glow: 0x3fe6ea, power: 1.15, col: new THREE.Color(.07, .58, .66), files: ['mushA', 'mushB'], rad: 4.2 },
    mushv: { stem: 0x9a86c0, cap: 0x5a2f8e, glow: 0xb56bff, power: 1.25, col: new THREE.Color(.42, .14, .80), files: ['mushA', 'mushB'], rad: 4.0 },
    mushb: { stem: 0x8090c0, cap: 0x2f3f9a, glow: 0x6a8cff, power: 1.25, col: new THREE.Color(.16, .26, .85), files: ['mushB', 'mushA'], rad: 3.6 },
    coral: { stem: 0x3c3550, cap: 0x6f4f9a, glow: 0xd07aff, power: .75, col: new THREE.Color(.36, .14, .55), files: ['coralA', 'coralB'], rad: 2.6 },
    fern: { stem: 0x34454a, cap: 0x4d7a76, glow: 0x55e8c4, power: .55, col: new THREE.Color(.08, .55, .38), files: ['fern'], rad: 2.8 },
    bulbs: { stem: 0x4a4e66, cap: 0x7f86b8, glow: 0xa398ff, power: 1.5, col: new THREE.Color(.30, .24, .85), files: ['bulbs'], rad: 3.2 },
  }
  const files = [...new Set(Object.values(spec).flatMap(s => s.files).flatMap(f => [f, f + '_lo']))]
  const geo = Object.fromEntries(await Promise.all(files.map(async f => [f, await loadBin(f)] as const)))
  const pl: Record<string, Inst[]> = {}
  const place = (k: string, x: number, z: number, s: number, hi = false, light = 1) => {
    const sp = spec[k], f = sp.files[R() * sp.files.length | 0], y = terrainH(x, z); nv.set(...slopeN(x, z, .2)).lerp(up, .6).normalize()
    q.setFromUnitVectors(up, nv).multiply(new THREE.Quaternion().setFromAxisAngle(up, R() * 6.28))
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y - .03 * s, z), q, new THREE.Vector3(s, s * (.85 + R() * .35), s));
    (pl[k + '|' + f + (hi ? '' : '_lo')] ??= []).push({ m, p: new THREE.Vector3(x, y, z) })
    if (light) emit.push({ x, y: y + s * .62, z, r: sp.rad * (.55 + s * .62), c: sp.col.clone().multiplyScalar(light * (.45 + s * .75)) })
    if (s > 1.25 && k.startsWith('mush')) posts.push({ x, z, r: .13 * s, top: y + s })
  }
  const heroP: [string, number, number, number][] = [
    ['mush', -4.4, 24.6, 2.3], ['mushv', 4.9, 26.8, 1.3], ['mushb', 4.0, 27.5, .7], ['mush', 5.6, 26.0, .8], ['mushv', -3.4, 25.3, .9], ['mushb', -5.3, 23.9, 1.1], ['bulbs', -3.5, 26.4, 1.15], ['coral', 3.6, 25.4, .9], ['fern', 5.9, 27.3, 1.1], ['coral', -5.5, 25.9, .8],
    ['mush', -14.8, .2, 3.2], ['mushv', 15.6, 1.6, 2.8], ['mush', 22.5, 17.5, 3.4], ['mushb', -21.5, 14.2, 2.7], ['mush', -1.9, -25.2, 2.6], ['mushv', 8.4, -24.4, 2.2], ['bulbs', -1.0, -27.4, 1.5], ['fern', 7.4, -26.9, 1.5], ['coral', 8.9, -25.6, 1.1],
    ['mush', -3.6, -70, 2.9], ['mushv', 9.6, -70.6, 2.5], ['bulbs', 8.0, -67.2, 1.7], ['fern', -2.4, -67.4, 1.6], ['coral', 7.4, -65.4, 1.2], ['mush', -5.5, -58.5, 1.9],
  ]
  for (const [k, x, z, s] of heroP) if (landDist(x, z) > .5) place(k, x, z, s, true)
  const cl: [number, number][] = []
  for (let i = 0; i < 900 && cl.length < 46; i++) { const x = (R() - .5) * 66, z = -82 + R() * 122; if (!free(x, z, .9) || valley(x, z) > 1.03 && z > -40 || cl.some(c => hypot(c[0] - x, c[1] - z) < 4.2)) continue; cl.push([x, z]) }
  const ks = ['mush', 'mushv', 'mushb', 'mush', 'mushv', 'coral', 'fern', 'bulbs']
  for (const [cx, cz] of cl) { const main = ks[R() * 8 | 0], n = 5 + R() * 7 | 0
    for (let i = 0; i < n; i++) { const a = R() * 6.28, d = R() ** .7 * 1.9, x = cx + cos(a) * d, z = cz + sin(a) * d; if (landDist(x, z) < .35) continue; place(R() < .5 ? main : ks[R() * 5 | 0], x, z, .28 + R() ** 2 * .95, false, i < 3 ? 1 : .35) } }
  // Bewuchs an den Abgrundkanten: leuchtet die Spalten aus
  for (let i = 0, n = 0; i < 9000 && n < 150; i++) { const x = (R() - .5) * 66, z = -52 + R() * 84, d = landDist(x, z); if (d < .12 || d > .55 || valley(x, z) > 1.05 || Math.abs(x - BRIDGE_X) < 2.4 && z < -20) continue; place(R() < .5 ? 'fern' : 'coral', x, z, .22 + R() * .4, false, .5); n++ }

  // ---------- Instanzen anlegen ----------
  const glowAt = (p: THREE.Vector3, skip = .3) => { const c = [0, 0, 0]; for (const l of emit) { const a = (l.x - p.x) ** 2 + (l.y - p.y) ** 2 + (l.z - p.z) ** 2, r = l.r * l.r; if (a > r || a < skip * skip) continue; const f = (1 - a / r) ** 2 / (1 + a * 1.5) * .6; c[0] += l.c.r * f; c[1] += l.c.g * f; c[2] += l.c.b * f } return c }
  const lods: { near: THREE.Object3D, far: THREE.Object3D | null, c: THREE.Vector3, d: number, r: number, cast: boolean, sh: number }[] = []
  const make = (g0: THREE.BufferGeometry, mat: THREE.Material, L: Inst[], cast: boolean, skip?: number, far?: THREE.BufferGeometry | null, fd = 24) => {
    // räumlich gruppieren, damit das Culling greift
    const cells = new Map<string, Inst[]>(); const solo = g0.index!.count / 3 > 8000; for (const i of L) { const k = solo ? String(cells.size) : L.length > 40 ? `${Math.floor(i.p.x / 15)},${Math.floor(i.p.z / 15)}` : L.length > 3 ? `${Math.floor(i.p.x / 22)},${Math.floor(i.p.z / 22)}` : '0'; (cells.get(k) ?? cells.set(k, []).get(k)!).push(i) }
    for (const A of cells.values()) { const two: THREE.InstancedMesh[] = []; for (const g of far ? [g0, far] : [g0]) {
      const gg = new THREE.BufferGeometry(); for (const k in g.attributes) gg.setAttribute(k, g.attributes[k]); gg.setIndex(g.index)
      const gl = new Float32Array(A.length * 3), m = new THREE.InstancedMesh(gg, mat, A.length); A.forEach((i, n) => { m.setMatrixAt(n, i.m); gl.set(glowAt(i.p, skip), n * 3) })
      gg.setAttribute('iGlow', new THREE.InstancedBufferAttribute(gl, 3)); m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); scene.add(m); two.push(m) }
      const bs = two[0].boundingSphere!; if (far !== undefined) lods.push({ near: two[0], far: two[1] ?? null, c: bs.center, r: bs.radius, d: fd, cast, sh: far && far.index!.count > lite(14000, .25) ? lite(48, .7) : lite(13, .6) })
    }
  }
  for (const k in lists) { const t = +k[0], lod = k.slice(1) as Lod; make(rocks[t][lod], rocks[t].mat, lists[k], lod !== 'low', undefined, lod === 'full' ? rocks[t].half : lod === 'mid' ? rocks[t].tiny : null, lod === 'full' ? (t > 6 ? 8 : 10) : lod === 'mid' ? 8 : 26) }
  const pm = Object.fromEntries(Object.entries(spec).map(([k, s]) => [k, plantMaterial({ ...s, key: k, spot: k.startsWith('mush') })]))
  for (const k in pl) { const [s, f] = k.split('|'); const lo = f.endsWith('_lo'), g = lo ? simplify(geo[f], lite(3000, .35)) : MOBILE ? simplify(geo[f], 5000) : geo[f]; make(g, pm[s], pl[k], true, .8, simplify(geo[lo ? f : f + '_lo'], lo ? lite(650, .4) : lite(3000, .35)), lo ? 5 : 8) }
  const lod = (cam: THREE.Vector3) => { for (const l of lods) { const e = l.c.distanceTo(cam) - l.r, n = e < l.d; l.near.visible = n; if (l.far) { l.far.visible = !n; l.far.castShadow = l.cast && e < l.sh } } }
  return { emit, rock: rocks[4], lod }
}
