// GPU-/CPU-Zeiten je Baustein
import { chromium } from 'playwright-core'
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), p = await b.newPage({ viewport: { width: 1512, height: 900 } })
await p.goto('http://localhost:5199/?debug&pr=1.25'); await p.waitForFunction('window.ready', null, { timeout: 45000 })
console.log(await p.evaluate(() => {
  const j = __jm, r = j.r, gl = r.getContext(), px = new Uint8Array(4), o = {}; j.D.hold = true; j.start(); for (let i = 0; i < 200; i++) j.tick(1 / 60); j.pos.set(-2, j.floor(-2, 12), 12); for (let i = 0; i < 60; i++) j.tick(1 / 60)
  const m = n => { const t = [], c = []; for (let i = 0; i < 24; i++) { const a = performance.now(); j.draw(1 / 60); c.push(performance.now() - a); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - a) } t.sort((a, b) => a - b); c.sort((a, b) => a - b); o[n] = `${t[11].toFixed(1)} (CPU ${c[11].toFixed(1)}) tris ${(r.info.render.triangles / 1e6).toFixed(2)}M calls ${r.info.render.calls}` }
  const sun = j.scene.children.find(c => c.isDirectionalLight); m('warm'); m('alles'); sun.castShadow = false; m('ohneSchatten'); sun.castShadow = true; m('_')
  for (const s of [2, 0]) { j.post.comp.multisampling = s; m('MSAA' + s) } j.post.comp.multisampling = 4
  const [, ao, vol] = j.post.comp.passes; for (const [n, q] of [['AO', ao], ['Nebel', vol]]) { q.enabled = false; m('ohne' + n); q.enabled = true }
  r.setPixelRatio(.3); j.post.comp.setSize(1512, 900); m('winzig'); r.setPixelRatio(1); j.post.comp.setSize(1512, 900); m('pr1'); return o }))
await b.close()
