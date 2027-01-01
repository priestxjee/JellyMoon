// Aufnahmen definierter Szenen: node tools/scenes.mjs <präfix> [name,name…]
import { chromium } from 'playwright-core'
const [, , pre = 'r', only] = process.argv
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1600, height: 900 } }); const t0 = Date.now()
p.on('console', m => { const x = m.text(); if (/vite/.test(x)) return; if (/Shader Error/.test(x)) { console.log(x.match(/ERROR:.*/g)?.join('\n') ?? x.slice(0, 800)); console.log((x.match(/^>.*$/m) ?? [''])[0].slice(0, 400)); process.exit(1) } console.log(m.type(), x.slice(0, 600)) }); p.on('pageerror', e => console.log('ERR', e.message))
await p.goto('http://localhost:5199/?debug&pr=1'); await p.waitForFunction('window.ready', null, { timeout: 45000 }); console.log('geladen', Date.now() - t0, 'ms')
await p.evaluate(() => { __jm.D.hold = true; window.run = (s, d = true) => { for (let i = 0; i < s * 60; i++) __jm.tick(1 / 60); if (d) for (let i = 0; i < 40; i++) __jm.draw(1 / 30) }
  window.shotCam = (x, y, z, a, b, c, f = 40) => { const j = __jm; j.cam.position.set(x, y, z); j.cam.fov = f; j.cam.updateProjectionMatrix(); j.cam.lookAt(a, b, c); j.cam.updateMatrixWorld(); for (let i = 0; i < 3; i++) j.draw(1 / 60) }
  window.put = (x, z, yaw, face = yaw + Math.PI) => { const j = __jm; j.pos.set(x, j.floor(x, z), z); j.vel.set(0, 0, 0); j.yaw = yaw; j.face(face); run(1.2) } })
const S = {
  menu: () => { run(2); document.querySelector('#load').remove() },
  start: () => { __jm.start(); run(2.6) },
  front: () => { if (__jm.mode === 'menu') { __jm.start(); run(2.5) } const q = __jm.pos; __jm.face(-.5); run(.3); shotCam(q.x - .55, q.y + .85, q.z + 1.9, q.x, q.y + .62, q.z, 42) },
  side: () => { const q = __jm.pos; shotCam(q.x + 2.1, q.y + .8, q.z + .5, q.x, q.y + .55, q.z, 42) },
  run: () => { put(-2, 18, 0); __jm.inp.y = 1; __jm.inp.run = true; __jm.D.hold = true; run(.9); __jm.inp.y = 0; __jm.inp.run = false },
  field: () => { put(-9, -2, .9) },
  cliff: () => { put(8, -13, -.5) },
  wall: () => { put(-20, 14, 1.5) },
  crystal: () => { const c = __jm.crystals[1].pos; put(c.x - 1.8, c.z + 1.6, -.7); shotCam(c.x - 1.6, c.y + .35, c.z + 1.5, c.x, c.y, c.z, 40) },
  foe: () => { const f = __jm.foe; f.set('roam', 0); put(f.pos.x + 3, f.pos.z + 9, .3); run(.8); const q = f.pos; shotCam(q.x + 2.4, q.y + .9, q.z + 4.2, q.x, q.y + .6, q.z, 42) },
  bridge: () => { __jm.foe.reset(); __jm.give(10); __jm.foe.reset(); put(3, -29, 0); run(5); put(3, -35, 0) },
  bridgeSide: () => { shotCam(15, 2.5, -29, 2, 0, -43, 50) },
  portal: () => { put(2.4, -59, -.05); run(2) },
}
for (const n of only ? only.split(',').filter(n => S[n]) : Object.keys(S)) { await p.evaluate(S[n]); if (n === 'start' || n === 'bridge') await p.waitForTimeout(900); await p.screenshot({ path: `shots/${pre}_${n}.jpg`, type: 'jpeg', quality: 88 }) }
if (!only || only.includes('perf')) console.log('GPU', await p.evaluate(() => { const gl = __jm.r.getContext(), px = new Uint8Array(4), o = {}; __jm.r.setPixelRatio(1.25); __jm.post.comp.setSize(1600, 900)
  const m = n => { const t = []; for (let i = 0; i < 25; i++) { const a = performance.now(); __jm.draw(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a) } t.sort((a, b) => a - b); o[n] = +t[12].toFixed(1) }
  m('alles'); __jm.r.setPixelRatio(.5); __jm.post.comp.setSize(1600, 900); m('kleinesBild'); __jm.r.setPixelRatio(1.25); __jm.post.comp.setSize(1600, 900); const sc = __jm.scene, kids = sc.children.filter(k => k.visible), hide = (n, f) => { const v = []; sc.traverse(k => { if (k.isMesh && f(k) && k.material.visible) { v.push(k.material); k.material.visible = false } }); m(n); v.forEach(k => k.visible = true) }
  const key = k => k.material.customProgramCacheKey(); hide('ohneBoden', k => key(k) === 'terrain'); hide('ohneFels', k => key(k) === 'rock'); hide('ohnePflanzen', k => key(k) === 'plant'); hide('ohneFigur', k => /gelalien|skin/.test(key(k)))
  for (const q of __jm.post.comp.passes.slice(1)) { q.enabled = false; m('ohne ' + q.name); q.enabled = true } return o }))
console.log(JSON.stringify(await p.evaluate(() => ({ calls: __jm.r.info.render.calls, tris: __jm.r.info.render.triangles, mode: __jm.mode, got: __jm.got, br: [__jm.bridge.len, __jm.bridge.zA, __jm.bridge.zB, [...__jm.bridge.base].filter((_, i) => i % 8 == 0), [...__jm.bridge.y].filter((_, i) => i % 8 == 0)] }))))
await b.close()
