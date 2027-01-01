import * as THREE from 'three'
import { IOS, MOBILE, upright } from './device'
import { Touch } from './touch'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { U, GLOWS, KEY_DIR } from './materials'
import { buildTerrain } from './terrain'
import { buildSky } from './sky'
import { buildFlora, CRYSTAL_SPOTS } from './flora'
import { Alien } from './alien'
import { Stalker } from './stalker'
import { Bridge, buildCrystals, CRYSTAL_GLOW, Portal, type Crystal } from './objects'
import { FX, motes } from './particles'
import { buildPost } from './post'
import { Sound } from './audio'
import { UI } from './ui'
import { clamp, damp, groundH, landDist, lerp, Nav, posts, slopeN, smooth, START, terrainH } from './height'

const Q = new URLSearchParams(location.search), BASE = import.meta.env.BASE_URL
const canvas = document.querySelector('#c') as HTMLCanvasElement, ui = new UI(), snd = new Sound()
type Mode = 'load' | 'menu' | 'intro' | 'play' | 'pause' | 'down' | 'over' | 'win'

/** iPhone-Safari rechnet den Schattenvergleich der Grafikkarte falsch (alles liegt im Schatten). Auf Handys deshalb selbst vergleichen und 2×2 weich mischen */
function softBasicShadows() {
  const C = THREE.ShaderChunk as unknown as Record<string, string>, k = 'shadowmap_pars_fragment', re = /float depth = textureLod\( shadowMap, shadowCoord\.xy, 0\.0 \)\.r;[\s\S]*?shadow = step\( shadowCoord\.z, depth \);\s*#endif/
  if (!re.test(C[k])) { console.error('Schatten-Shader passt nicht zu dieser Three-Version'); return }
  C[k] = C[k].replace(re, 'vec2 sp = shadowCoord.xy * shadowMapSize - .5, sf = fract( sp ); ivec2 si = ivec2( floor( sp ) ), sm = ivec2( shadowMapSize ) - 1; vec4 sd = vec4( texelFetch( shadowMap, clamp( si, ivec2( 0 ), sm ), 0 ).r, texelFetch( shadowMap, clamp( si + ivec2( 1, 0 ), ivec2( 0 ), sm ), 0 ).r, texelFetch( shadowMap, clamp( si + ivec2( 0, 1 ), ivec2( 0 ), sm ), 0 ).r, texelFetch( shadowMap, clamp( si + 1, ivec2( 0 ), sm ), 0 ).r ); sd = step( vec4( shadowCoord.z ), sd ); shadow = mix( mix( sd.x, sd.y, sf.x ), mix( sd.z, sd.w, sf.x ), sf.y );')
}
async function main() {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
  r.shadowMap.enabled = true; r.shadowMap.type = MOBILE ? THREE.BasicShadowMap : THREE.PCFShadowMap; if (MOBILE) softBasicShadows(); r.info.autoReset = false
  const W = () => Math.max(1, canvas.clientWidth), HH = () => Math.max(1, canvas.clientHeight)
  // Grafikstufen von schön nach schnell. Das Spiel wählt selbst, sodass mindestens 50 FPS herauskommen
  const LV = (MOBILE ? [[2, 0, .5, 2], [1.75, 0, .5, 2], [1.5, 0, .5, 2], [1.25, 0, .5, 2], [1, 0, .45, 2], [.85, 0, .36, 3], [.7, 0, .3, 4], [.6, 0, .25, 6], [.5, 0, .2, 8]]
    : [[1.5, 1, .5, 1], [1.38, 1, .5, 1], [1.25, 1, .5, 1], [1.12, 1, .5, 1], [1, 1, .5, 1], [.87, 1, .5, 1], [.75, 1, .5, 1], [.75, 0, .36, 1], [.6, 0, .3, 2], [.5, 0, .25, 3]]).map(([p, ao, fog, sh]) => ({ p, ao: !!ao, fog, sh }))
  const KEY = MOBILE ? 'jm-stufe-h' : 'jm-stufe', saved = localStorage.getItem(KEY), fixedPR = +(Q.get('pr') ?? 0)
  let lv = clamp(saved === null ? (MOBILE ? 3 : 2) : +saved || 0, 0, LV.length - 1), pr = fixedPR || Math.min(devicePixelRatio, LV[lv].p)
  r.setPixelRatio(pr); r.setSize(W(), HH(), false)
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(52, W() / HH(), .12, 2400); cam.position.set(0, 3, 36)
  const tl = new THREE.TextureLoader(), jobs: Promise<unknown>[] = []
  const tex = (f: string, srgb = false) => { const t = new THREE.Texture(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; jobs.push(tl.loadAsync(BASE + 'assets/' + f).then(s => { t.image = s.image; t.needsUpdate = true })); return t }
  const ground = { d: tex('ground/moon_dusted_05_diff.jpg', true), n: tex('ground/moon_dusted_05_nor.jpg'), c: tex('ground/dark_rock_diff.jpg', true), cn: tex('ground/dark_rock_nor.jpg') }
  const [hdr, terr] = await Promise.all([new HDRLoader().loadAsync(BASE + 'assets/sky.hdr'), buildTerrain(tex)])
  scene.add(terr.group); const sky = buildSky(r, hdr, scene)
  const flora = await buildFlora(scene, ground); terr.bakeGlow(flora.emit)
  const portal = new Portal(), bridge = new Bridge(); await portal.build(scene); bridge.build(scene)
  const nav = new Nav(); nav.build(); const reach = nav.field(START.x, START.z)
  const crystals: Crystal[] = buildCrystals(scene, CRYSTAL_SPOTS.map(([x, z]) => { const p = nav.pos(nav.nearest(x, z, reach)); return { ...p, y: groundH(p.x, p.z) - .02 } }), flora.rock)
  const alien = new Alien(); await alien.load(); scene.add(alien.root)
  const foe = new Stalker(nav); await foe.load(4, -19, reach); scene.add(foe.root)
  const fx = new FX(scene); motes(scene); await Promise.all(jobs)
  const post = buildPost(r, scene, cam, sky.sun); post.comp.setSize(W(), HH(), false)
  const effects = () => { const l = LV[lv]; post.ao.enabled = l.ao /* auf Handys nie: bricht dort von 60 auf 17 FPS ein */; post.vol.scale = l.fog; post.world.every = l.sh }; effects()
  // ---------- Eingabe ----------
  const keys = new Set<string>(), inp = { x: 0, y: 0, jump: false, run: false }
  let yaw = 0, pitch = .16
  addEventListener('keydown', e => { if (e.code === 'Space' && mode !== 'menu') e.preventDefault(); if (!e.repeat) keys.add(e.code); if (e.code === 'Space' && !e.repeat) jumpBuf = .14; if (e.code === 'Escape' && mode === 'play' && !document.pointerLockElement) pause(); if (e.code === 'KeyM') snd.mute(!snd.muted) })
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (mode === 'play' && !Q.has('debug')) pause() })
  addEventListener('mousemove', e => { if (document.pointerLockElement !== canvas || mode !== 'play') return; yaw -= clamp(e.movementX, -200, 200) * .0021; pitch = clamp(pitch + clamp(e.movementY, -200, 200) * .0019, -.52, 1.15) })
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && mode === 'play' && !Q.has('debug')) pause() })
  canvas.addEventListener('click', () => { if (mode === 'play') lock() })
  const turn = (dx: number, dy: number) => { if (mode !== 'play') return; yaw -= dx * .0062; pitch = clamp(pitch + dy * .0048, -.52, 1.15) }
  const touch = MOBILE ? new Touch(turn, () => { jumpBuf = .14 }, () => { if (mode === 'play') pause() }) : null
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play' && !Q.has('debug')) pause(); snd.sleep(document.hidden) })
  // Handys haben keinen Mausfang: dort stattdessen Vollbild im Querformat, soweit der Browser es kann
  const lock = () => { if (MOBILE) { touch!.reset(); const o = screen.orientation as unknown as { lock?: (s: string) => Promise<void> } | undefined; if (!IOS && !document.fullscreenElement) void Promise.resolve(document.documentElement.requestFullscreen?.()).then(() => o?.lock?.('landscape')).catch(() => { }); return } if (!Q.has('debug')) void Promise.resolve(canvas.requestPointerLock()).catch(() => { }) }

  // ---------- Spielzustand ----------
  let mode: Mode = 'load', T = 0, playT = 0, lives = 3, got = 0, stam = 1, tired = false, coyote = 0, jumpBuf = 0, downT = 0, hurtFx = 0, flash = 0, fade = 1, introT = 0, inv = 0, shake = 0, winT = 0, safeT = 0, stepGel = false, roared = false, fellBy = 'fall'
  const pos = new THREE.Vector3(START.x, groundH(START.x, START.z), START.z), vel = new THREE.Vector3(), safe = pos.clone(); let face = Math.PI, onG = true
  const floor = (x: number, z: number) => Math.max(groundH(x, z), bridge.height(x, z))
  const camP = new THREE.Vector3(), tgt = new THREE.Vector3(), camT = new THREE.Vector3(), cv = new THREE.Vector3(); let camD = 3.5, fov = 52, lift = 0
  alien.onStep = f => { const s = f ? 1 : -1, x = pos.x + Math.cos(face) * .11 * s, z = pos.z - Math.sin(face) * .11 * s, run = smooth(3.5, 6, Math.hypot(vel.x, vel.z)); stepGel = bridge.height(pos.x, pos.z) > groundH(pos.x, pos.z); snd.step(run, stepGel); if (stepGel) bridge.hit(pos.x, pos.z, .45 + run * .6); else { fx.print(x, z, face); fx.puff(x, pos.y, z, 1 + Math.round(run * 3), .45 + run * .6) } }
  foe.onStep = p => { const d = p.distanceTo(pos); fx.puff(p.x, p.y, p.z, 2, .5); if (d < 14) shake = Math.max(shake, .05 * (1 - d / 14)) }
  foe.onMood = m => { if (m === 'hunt') { if (!roared || Math.random() < .5) snd.roar(); roared = true } }

  function reset() { mode = 'play'; playT = 0; lives = 3; got = 0; stam = 1; tired = false; inv = 0; winT = 0; hurtFx = 0; flash = 0; roared = false; vel.set(0, 0, 0); pos.set(START.x, groundH(START.x, START.z), START.z); safe.copy(pos); face = Math.PI; yaw = 0; pitch = .16; onG = true; bridge.reset(); portal.target = 0; portal.on = 0; foe.reset(); for (const c of crystals) { c.taken = false; c.t = 0; c.g.visible = true; c.g.scale.setScalar(1) } ui.state(0, 3); keys.clear() }
  function start() { snd.start(); snd.ui(); reset(); mode = 'intro'; introT = 0; wait = 2; win.length = 0; winS = 0; camP.copy(cam.position); ui.play(); lock(); ui.goal('Sammle 10 Energiekristalle', 6) }
  function resume() { snd.ui(); mode = 'play'; ui.play(); lock(); T0 = performance.now() }
  function pause() { mode = 'pause'; document.exitPointerLock?.(); ui.menu('Pause', `${got} von 10 Kristallen gesammelt.`, [['Weiterspielen', resume], ['Neu starten', start], ...opts()]) }
  const opts = (): [string, (b: HTMLButtonElement) => void][] => [[snd.muted ? 'Ton aus' : 'Ton an', b => { snd.mute(!snd.muted); b.textContent = snd.muted ? 'Ton aus' : 'Ton an' }]]
  function menu() { mode = 'menu'; face = .62; ui.menu('JellyMoon', 'Zehn Kristalle halten das Portal wach. Sammle sie ein, bevor der Schlinger dich findet.', [['Spiel starten', start], ...opts()]) }
  function down(by: string) { if (mode !== 'play') return; lives--; ui.state(got, lives); fellBy = by; mode = 'down'; downT = 0; if (by === 'fall') snd.fall(); if (lives <= 0) { snd.lose() } }
  function over() { mode = 'over'; document.exitPointerLock?.(); ui.menu('Verschlungen', fellBy === 'fall' ? `Der Abgrund behält dich. ${got} von 10 Kristallen.` : `Der Schlinger war schneller. ${got} von 10 Kristallen.`, [['Noch einmal versuchen', start], ...opts()], false) }
  function won() { mode = 'win'; document.exitPointerLock?.(); const m = Math.floor(playT / 60), s = Math.floor(playT % 60); ui.menu('Entkommen', `Du bist durch das Portal. Zeit: ${m}:${String(s).padStart(2, '0')} Minuten.`, [['Noch einmal spielen', start], ...opts()], false) }

  // ---------- Simulation ----------
  const v3 = new THREE.Vector3(), slide = [0, .35, -.35, .7, -.7, 1.05, -1.05, 1.4, -1.4]
  function move(dt: number) {
    const mx = inp.x, my = inp.y, ml = Math.hypot(mx, my), want = ml > .1
    if (inp.run && want && !tired && onG || (inp.run && !tired && !onG)) { if (want) stam = Math.max(0, stam - dt / 6.5); if (stam <= 0) tired = true } else { stam = Math.min(1, stam + dt / 4.2); if (stam > .35) tired = false }
    const sp = (inp.run && !tired ? 6.1 : 3.5) * (bridge.height(pos.x, pos.z) > -900 && onG ? .92 : 1), sx = Math.sin(yaw), cz = Math.cos(yaw), k = ml > 1 ? 1 / ml : 1
    const wx = (-sx * my + cz * mx) * k * sp, wz = (-cz * my - sx * mx) * k * sp, ac = onG ? (want ? 11 : 13) : 3.2; vel.x = damp(vel.x, wx, ac, dt); vel.z = damp(vel.z, wz, ac, dt)
    if (want) { let a = Math.atan2(vel.x, vel.z) - face; a = Math.atan2(Math.sin(a), Math.cos(a)); face += a * (1 - Math.exp(-11 * dt)) }
    coyote = onG ? .12 : coyote - dt; jumpBuf -= dt
    if (jumpBuf > 0 && coyote > 0) { vel.y = 5.25; onG = false; coyote = 0; jumpBuf = 0; alien.jolt(-2.2); snd.jump(); if (bridge.height(pos.x, pos.z) > -900) bridge.hit(pos.x, pos.z, 1.4); else fx.puff(pos.x, pos.y, pos.z, 6, .8) }
    vel.y -= (vel.y > 0 && !inp.jump ? 15 : 9.2) * dt
    // seitlich: zu steile Stufen blocken, daran entlanggleiten
    const step = onG ? .34 : .12, can = (x: number, z: number) => { const h = floor(x, z); return h - pos.y < step + Math.hypot(x - pos.x, z - pos.z) * (onG ? 1.15 : .6) }
    const R = .24; let nx = pos.x, nz = pos.z; const v = Math.hypot(vel.x, vel.z)
    if (v > .02) { // an Hindernissen entlanggleiten: kleinste Ablenkung suchen, die frei ist
      const ux = vel.x / v, uz = vel.z / v; for (const a of slide) { const c = Math.cos(a), s = Math.sin(a), dx = ux * c - uz * s, dz = ux * s + uz * c, q = v * dt * Math.max(.25, c); if (can(pos.x + dx * (q + R), pos.z + dz * (q + R)) && can(pos.x + dx * q, pos.z + dz * q)) { nx += dx * q; nz += dz * q; if (a) { const k = Math.exp(-9 * dt * (1 - c)); vel.x *= k; vel.z *= k } break } } }
    for (const p of posts) { const dx = nx - p.x, dz = nz - p.z, d = Math.hypot(dx, dz), m = p.r + R; if (d < m && pos.y < p.top) { nx = p.x + dx / (d || 1) * m; nz = p.z + dz / (d || 1) * m } }
    pos.x = nx; pos.z = nz; pos.y += vel.y * dt
    const g = floor(pos.x, pos.z), n = slopeN(pos.x, pos.z, .3)
    if (pos.y <= g || (onG && vel.y <= 0 && pos.y - g < .32)) { if (!onG) { const v = -vel.y; if (v > 1.5) { alien.land(v); snd.land(v); const br = bridge.height(pos.x, pos.z) > groundH(pos.x, pos.z); if (br) { bridge.hit(pos.x, pos.z, v * .7); fx.gel(pos.x, pos.y, pos.z, 8) } else fx.puff(pos.x, g, pos.z, 8 + v * 2, .7 + v * .15); shake = Math.max(shake, v * .008) } } pos.y = onG ? damp(pos.y, g, 26, dt) : g; if (pos.y < g - .1) pos.y = g - .1; vel.y = Math.max(vel.y, 0); onG = true
      if (n[1] < .62 && bridge.height(pos.x, pos.z) < -900) { vel.x += n[0] * 20 * dt; vel.z += n[2] * 20 * dt } } else onG = false
    if (onG) { safeT += dt; if (safeT > .3 && landDist(pos.x, pos.z) > 1.6 && n[1] > .8) { safe.copy(pos); safeT = 0 } } else safeT = 0
  }
  function sim(dt: number) {
    T += dt; U.uTime.value = T; playT += mode === 'play' ? dt : 0; inv -= dt
    const active = mode === 'play' || mode === 'intro'
    if (active) { move(dt)
      if (mode === 'play') {
        for (const c of crystals) if (!c.taken && Math.hypot(c.pos.x - pos.x, c.pos.z - pos.z) < 1.05 && Math.abs(c.pos.y - pos.y - .5) < 1.6) {
          c.taken = true; got++; fx.burst(c.pos); snd.crystal(got); alien.jolt(1.2); ui.state(got, lives)
          if (got === 2) { foe.set('roam', 0); snd.roar(); shake = .25; ui.goal('Etwas ist erwacht. Halte Abstand!', 6, true) }
          else if (got === 10) { bridge.target = 1; portal.target = 1; snd.grow(); shake = .3; ui.goal('Die Gelee-Brücke wächst. Lauf zum Portal!', 8) } else ui.goal(got === 9 ? 'Noch ein Kristall' : `Noch ${10 - got} Kristalle`, 2.6)
        }
        if (pos.y < terrainSafeY()) down('fall')
        const c = portal.center; if (got === 10 && portal.on > .5 && Math.abs(pos.z - c.z) < .7 && Math.abs(pos.x - c.x) < 1.6 && pos.y < c.y + 1) { mode = 'win'; winT = .001; snd.win(); ui.cine(true) }
      } }
    else if (mode === 'down') { downT += dt; if (fellBy === 'fall') { vel.y -= 9 * dt; pos.addScaledVector(vel, dt) } else { vel.x = damp(vel.x, 0, 3, dt); vel.z = damp(vel.z, 0, 3, dt); pos.y = damp(pos.y, floor(pos.x, pos.z), 12, dt) }
      if (downT > 1.25) { if (lives <= 0) over(); else { mode = 'play'; pos.copy(safe); pos.y = floor(safe.x, safe.z); vel.set(0, 0, 0); onG = true; inv = 2.5; camP.set(pos.x + Math.sin(yaw) * 3.5, pos.y + 1.6, pos.z + Math.cos(yaw) * 3.5); tgt.copy(pos); ui.goal(lives === 1 ? 'Letzter Tropfen Gelee' : 'Weiter', 2.5, lives === 1) } } }
    else if (mode === 'win' && winT > 0) { winT += dt; pos.z -= dt * 1.1; flash = smooth(.3, 1.6, winT); if (winT > 2.1) { winT = 0; won() } }
    const enr = got === 10
    if (mode !== 'menu' && mode !== 'pause') { const alive = mode === 'play' && pos.z > -33; if (foe.update(dt, T, pos, alive && inv < 0, enr) && inv < 0) { snd.hit(); fx.hit(v3.copy(pos).setY(pos.y + .6)); alien.hurt = 1; alien.jolt(3); hurtFx = 1; shake = .5; lives--; ui.state(got, lives); inv = 2.2; const d = v3.subVectors(pos, foe.pos).setY(0).normalize(); vel.set(d.x * 6.5, 2.8, d.z * 6.5); onG = false; if (lives <= 0) { lives = 1; down('foe') } else ui.goal('Erwischt! Weg von ihm!', 2.5, true) } } else foe.update(dt, T, pos, false, false)
    bridge.update(dt, onG && bridge.height(pos.x, pos.z) > -900 ? pos : null, T); portal.update(dt)
    alien.update(dt, T, { pos, vel: mode === 'win' && winT > 0 ? v3.set(0, 0, -2) : vel, yaw: face, ground: onG, look: mode === 'menu' ? face + .25 : yaw + Math.PI, win: false }); U.uPlayer.value.copy(pos)
    for (const c of crystals) if (c.taken && c.g.visible) { c.t += dt; c.g.scale.setScalar(Math.max(.001, 1 - c.t * 3.2)); c.g.position.y += dt * 1.5; if (c.t > .32) { c.g.visible = false; c.g.position.y = c.pos.y - .5 } }
    fx.update(dt, v3.copy(pos).setY(pos.y + .6)); lights()
  }
  const terrainSafeY = () => -4.6
  function lights() {
    const P = U.uGlowP.value, C = U.uGlowC.value; let i = 0
    for (const c of crystals) { const k = c.taken ? Math.max(0, 1 - c.t * 2) * 2.5 : .85 + .15 * Math.sin(T * 2 + c.pos.x); P[i].set(c.pos.x, c.pos.y + .1, c.pos.z, 4.6); C[i++].set(CRYSTAL_GLOW.r, CRYSTAL_GLOW.g, CRYSTAL_GLOW.b).multiplyScalar(k * 1.15) }
    P[i].set(pos.x, pos.y + .75, pos.z, 3.0); C[i++].set(.05, .34, .40)
    const h = foe.head; P[i].set(h.x, h.y, h.z, 4.5); C[i++].set(1, .16, .05).multiplyScalar(.15 + foe.rage * .75)
    P[i].set(portal.center.x, portal.center.y, portal.center.z + .8, 15); C[i++].set(.18, .85, 1).multiplyScalar(.05 + portal.on * 3.4)
    P[i].set(3, -1.2, -41.5, 11); C[i].set(.06, .5, .6).multiplyScalar(bridge.grow * .8); void GLOWS
  }
  // ---------- Kamera ----------
  function camera(dt: number) {
    if (mode === 'menu' || mode === 'load') { const a = Math.sin(T * .07) * .16; camT.set(pos.x - .1 + a * 1.6, pos.y + .50 + Math.sin(T * .11) * .05, pos.z + 2.7); camT.y = Math.max(camT.y, floor(camT.x, camT.z) + .35); cam.position.copy(camT); cam.lookAt(pos.x - .78 + a * .4, pos.y + .92, pos.z); cam.fov = damp(cam.fov, 46, 3, dt); cam.updateProjectionMatrix(); return }
    const spd = Math.hypot(vel.x, vel.z), run = smooth(4, 6.2, spd); const lead = .22
    tgt.x = damp(tgt.x, pos.x + vel.x * lead * .5, 9, dt); tgt.z = damp(tgt.z, pos.z + vel.z * lead * .5, 9, dt); tgt.y = damp(tgt.y, pos.y, onG ? 7 : 4.5, dt)
    const ty = tgt.y + .98, sx = Math.cos(yaw) * .42, sz = -Math.sin(yaw) * .42, D = MOBILE ? 3.9 : lerp(3.7, 4.25, run), aim = (p: number) => cv.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p))
    const reach = () => { for (let s = .3; s <= D; s += .16) if (ty + cv.y * s < floor(tgt.x + sx + cv.x * s, tgt.z + sz + cv.z * s) + .22) return Math.max(.9, s - .2); return D }
    // Verdeckt ein Fels die Sicht, weicht die Kamera weich nach oben aus
    let bestD = -1, bestL = 0; for (const l of [0, .2, .4, .65, .9, 1.15]) { if (pitch + l > 1.35) break; aim(pitch + l); const q = reach(); if (q > bestD + .3) { bestD = q; bestL = l } if (q > 2.6) break }
    lift = damp(lift, bestL, bestL > lift ? 9 : 2.2, dt); aim(pitch + lift); const d = reach()
    camD = d < camD ? damp(camD, d, MOBILE ? 9 : 18, dt) : damp(camD, d, MOBILE ? 1.2 : 2.6, dt); camT.set(tgt.x + sx + cv.x * camD, ty + cv.y * camD, tgt.z + sz + cv.z * camD); camT.y = Math.max(camT.y, floor(camT.x, camT.z) + .2)
    if (mode === 'intro') { introT += dt; const k = smooth(0, 1.9, introT); cam.position.lerpVectors(camP, camT, k); if (introT > 1.9) mode = 'play' } else cam.position.copy(camT)
    shake = damp(shake, 0, 5, dt); const q = T * 31; cam.position.x += Math.sin(q) * shake * .18; cam.position.y += Math.sin(q * 1.31 + 2) * shake * .18 + Math.sin(T * .9) * .006
    cam.lookAt(tgt.x + sx - cv.x * 2, ty - cv.y * 2 + .08, tgt.z + sz - cv.z * 2); cam.rotateZ(Math.sin(q * .9) * shake * .03 + Math.sin(T * .6) * .0025)
    fov = damp(fov, 54 + (MOBILE ? 0 : run * 7), 4, dt); cam.fov = fov; cam.updateProjectionMatrix()
  }
  // ---------- Bild ----------
  function draw(dt: number) {
    const dFoe = foe.awake ? clamp(1 - (foe.pos.distanceTo(pos) - 2) / 15) : 0; snd.frame(dt, mode === 'play' ? dFoe * (foe.mood === 'hunt' ? 1 : .6) : 0, portal.on * clamp(1 - portal.center.distanceTo(pos) / 26))
    hurtFx = damp(hurtFx, lives === 1 && mode === 'play' ? .10 + .06 * Math.sin(T * 4) : 0, 2.4, dt); fade = damp(fade, mode === 'down' && downT > .7 && lives > 0 ? 1 : mode === 'load' ? 1 : 0, mode === 'down' ? 9 : 2.6, dt); if (mode !== 'win') flash = damp(flash, 0, 2, dt); else if (!winT) flash = damp(flash, .12, 1.2, dt)
    post.grade.set('uT', T % 61); post.grade.set('uHurt', hurtFx * .8); post.grade.set('uFlash', flash); post.grade.set('uFade', mode === 'over' ? .45 : fade)
    sky.follow(cam.position, pos); flora.lod(cam.position); terr.lod(cam.position)
    const pts = crystals.filter(c => !c.taken).map(c => ({ x: c.pos.x, z: c.pos.z, k: '' })); if (got === 10) pts.push({ x: portal.center.x, z: portal.center.z, k: 'portal' }); if (foe.awake && foe.pos.distanceTo(pos) < 24) pts.push({ x: foe.pos.x, z: foe.pos.z, k: 'foe' }); ui.frame(dt, T, stam, tired, -yaw, pts, pos)
    post.dofPass.enabled = mode === 'menu' || mode === 'over' || mode === 'win' && !winT; r.info.reset(); post.comp.render(dt)
  }
  const fit = () => { cam.aspect = W() / HH(); cam.updateProjectionMatrix(); r.setSize(W(), HH(), false); post.comp.setSize(W(), HH(), false) }
  const setPR = (v: number) => { pr = v; r.setPixelRatio(v); fit() }
  let lw = W(), lh = HH(); const resized = () => { if (upright() && (mode === 'play' || mode === 'intro')) pause(); if (W() === lw && HH() === lh) return; lw = W(); lh = HH(); fit() }
  addEventListener('resize', resized); addEventListener('orientationchange', () => setTimeout(resized, 300))
  let T0 = performance.now(), fps = 60, winS = 0, wait = 2, low = 0, good = 0, best = 0, capped = false; const win: number[] = []
  // best = oberste noch erlaubte Stufe: auf eine gescheiterte geht es nie zurück, also kein Pumpen
  const level = (n: number) => { lv = n; good = 0; wait = 1; effects(); setPR(Math.min(devicePixelRatio, LV[n].p)) }
  const read = () => { inp.x = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0); inp.y = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0); inp.jump = keys.has('Space'); inp.run = keys.has('ShiftLeft') || keys.has('ShiftRight'); if (touch) { inp.x += touch.x; inp.y += touch.y; inp.jump ||= touch.jump; inp.run ||= touch.run } }
  const tick = (dt: number) => { if (mode === 'pause') return; const n = Math.ceil(dt / .0168); for (let i = 0; i < n; i++) sim(dt / n); camera(dt) }
  function loop() {
    requestAnimationFrame(loop); if (D.hold) return; if (upright()) { T0 = performance.now(); return } const n = performance.now(), raw = n - T0; T0 = n; const dt = Math.min(raw / 1000, .05); read(); tick(dt); draw(dt)
    // Messfenster von 0,7 s, die zwei längsten Bilder (Ruckler) zählen nicht
    if (mode !== 'play') { win.length = 0; winS = 0; return } win.push(raw); winS += raw; if (winS < 700 || win.length < 6) return
    win.sort((a, b) => a - b); const k = win.slice(0, -2); fps = 1000 / (k.reduce((a, b) => a + b) / k.length); win.length = 0; winS = 0
    if (fixedPR) return; if (wait > 0) { wait--; return }
    if (fps < 53) { good = 0; if (fps > 45 && !low++) return; low = 0; best = Math.max(best, lv + 1); const last = LV.length - 1
      if (lv < last) { let n = Math.min(last, lv + (fps < 25 ? 3 : fps < 38 ? 2 : 1)); while (n < last && LV[n].p >= devicePixelRatio && LV[n].ao === LV[lv].ao) n++; level(n) } else if (fps > 28.5 && fps < 31.5 && !capped) { capped = true; level(MOBILE ? 4 : 5) } } // genau 30 trotz kleinster Stufe: Stromsparmodus begrenzt, dann lieber schön
    else { low = 0; if (++good === 5) localStorage.setItem(KEY, String(lv)); if (good >= 9 && fps > 57 && lv > best && Math.min(devicePixelRatio, LV[lv - 1].p) >= pr) level(lv - 1) }
    if (capped) wait = 1e9
  }
  if (Q.has('fps')) { const e = document.createElement('div'); e.style.cssText = 'position:fixed;left:50%;bottom:6px;z-index:8;font:14px monospace;color:#fff;background:#000a;padding:2px 6px;pointer-events:none'; document.body.append(e); setInterval(() => { e.textContent = `${fps.toFixed(0)} FPS · Grafikstufe ${LV.length - lv} von ${LV.length} · Schärfe ${pr.toFixed(2)}` }, 500) }
  const D = { hold: false }
  if (Q.has('debug')) (window as any).__jm = { D, flora, terr, cam, pos, vel, foe, crystals, bridge, portal, nav, inp, r, scene, post, alien, start, tick, draw, sim, landDist, floor, terrainH, slopeN, T: () => T, get mode() { return mode }, get got() { return got }, get lives() { return lives }, get playT() { return playT }, set yaw(v: number) { yaw = v }, get yaw() { return yaw }, set pitch(v: number) { pitch = v }, jump: () => { jumpBuf = .14 }, face: (v: number) => { face = v }, give: (n: number) => { for (const c of crystals) if (!c.taken && n-- > 0) { c.pos.y > -99 && pos.copy(c.pos).setY(c.pos.y - .5); vel.set(0, 0, 0); sim(.016) } } }
  menu(); tick(.016); draw(.016)
  // Alles einmal rundum zeichnen, solange der Ladebildschirm davor liegt: sonst ruckeln die ersten Sekunden
  if (MOBILE) { const p = cam.position.clone(), q = cam.quaternion.clone(); cam.position.set(pos.x, pos.y + 1.8, pos.z); for (let i = 0; i < 6; i++) { cam.rotation.set(0, i * Math.PI / 3, 0); cam.updateMatrixWorld(); flora.lod(cam.position); terr.lod(cam.position); post.comp.render(.016); await new Promise(f => setTimeout(f)) } cam.position.copy(p); cam.quaternion.copy(q) }
  ui.loaded(); (window as any).ready = true; T0 = performance.now(); void KEY_DIR; loop()
}
main().catch(e => { console.error(e); ui.fail('Start fehlgeschlagen: ' + e.message) })
