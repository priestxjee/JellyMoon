// Spieltest: gewinnen (Bot mit normaler Steuerung), verlieren, Neustart, Pause, echte FPS. Braucht laufenden Dev-Server.
import { chromium } from 'playwright-core'
const PORT = process.env.PORT ?? 5199, b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] })
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'OK    ' : 'FEHLER', n, x); if (!c) bad++ }
async function open(q) { const p = await (await b.newContext({ viewport: { width: 1512, height: 900 }, deviceScaleFactor: 2 })).newPage(); p.errs = []; p.on('console', m => { if (['error', 'warning'].includes(m.type())) p.errs.push(m.text().slice(0, 300)) }); p.on('pageerror', e => p.errs.push(e.message)); await p.goto(`http://localhost:${PORT}/?debug${q}`); await p.waitForFunction('window.ready', null, { timeout: 50000 }); return p }
const win = async () => { const p = await open('&pr=.3')
  for (const seed of [1, 2, 3]) { const r = await p.evaluate(() => { const j = __jm; j.D.hold = true; j.start(); let t = 0, hits = 0, lv = 3, target = null, D = null, tick = 0, at10 = 0; const log = []
    const go = (x, z) => { const a = Math.atan2(-(x - j.pos.x), -(z - j.pos.z)); j.yaw = a; j.inp.y = 1 }
    while (t < 420 && j.mode !== 'win' && j.mode !== 'over') {
      if (j.lives < lv) { hits++; log.push(`${t.toFixed(0)}s Treffer bei ${j.pos.x.toFixed(0)},${j.pos.z.toFixed(0)}`) } lv = j.lives
      const fd = j.foe.pos.distanceTo(j.pos); j.inp.run = j.foe.awake && fd < 11 || j.got === 10
      const n = j.nav, danger = j.foe.awake && fd < 16
      // Wegsuche wie ein Mensch: Bogen um das Wesen, notfalls weg von ihm
      const plan = (x, z) => { const sv = n.ok.slice(); if (danger) for (let i = 0; i < n.ok.length; i++) { const c = n.pos(i); if (Math.hypot(c.x - j.foe.pos.x, c.z - j.foe.pos.z) < Math.min(5.5, fd - .8)) n.ok[i] = 0 } const F = n.field(x, z); n.ok.set(sv); return F }
      const walk = (x, z) => { if (!D || tick % 12 === 0) D = plan(x, z); const d = D[n.idx(j.pos.x, j.pos.z)] >= 0 ? n.dir(D, j.pos.x, j.pos.z, 3) : null; if (d) return go(j.pos.x + d[0], j.pos.z + d[1]); let b = null, bs = -1e9; for (let a = 0; a < 6.28; a += .4) { const x1 = j.pos.x + Math.cos(a) * 2, z1 = j.pos.z + Math.sin(a) * 2; if (!n.ok[n.idx(x1, z1)] || !n.ok[n.idx((x1 + j.pos.x) / 2, (z1 + j.pos.z) / 2)]) continue; const s = Math.hypot(x1 - j.foe.pos.x, z1 - j.foe.pos.z); if (s > bs) { bs = s; b = [x1, z1] } } if (b) go(...b) }
      tick++
      if (j.got < 10) { const open = j.crystals.filter(c => !c.taken); if (!target || target.taken || tick % 120 === 0) { const F = plan(j.pos.x, j.pos.z), far = c => { const v = F[n.nearest(c.pos.x, c.pos.z)]; return v < 0 ? 999 : v }; target = open.sort((a, b) => far(a) - far(b))[0]; D = null }
        if (Math.hypot(target.pos.x - j.pos.x, target.pos.z - j.pos.z) < 1.6) go(target.pos.x, target.pos.z); else walk(target.pos.x, target.pos.z); if (target.taken) D = null }
      else if (j.pos.z > j.bridge.zA + .6) { const w = j.bridge.zA + 1.2; if (!at10) { at10 = 1; D = null } if (Math.hypot(3 - j.pos.x, w - j.pos.z) < 2.2 && j.bridge.solid) Math.abs(j.pos.x - 3) > .5 ? go(3, j.pos.z - .3) : go(3, j.pos.z - 3); else if (Math.hypot(3 - j.pos.x, w - j.pos.z) < 1 && fd > 6) j.inp.y = 0; else walk(3, w) }
      else if (j.pos.z > j.bridge.zB - 1) go(3, j.pos.z - 2); else go(3, -72)
      j.tick(1 / 60); t += 1 / 60 }
    const res = { mode: j.mode, got: j.got, t: Math.round(t), hits, pos: j.pos.toArray().map(v => +v.toFixed(1)), log }; for (let i = 0; i < 200; i++) j.tick(1 / 60); return res })
    ok(`Durchlauf ${seed} gewonnen`, r.mode === 'win', JSON.stringify(r)); ok('Siegbildschirm', /Entkommen/.test(await p.getAttribute('h1', 'aria-label'))) }
  ok('keine Konsolenfehler (Gewinnen)', !p.errs.length, p.errs.slice(0, 3).join(' | ')) }
const lose = async () => { const p = await open('&pr=.3')
  const fall = await p.evaluate(() => { const j = __jm; j.D.hold = true; j.start(); const sec = s => { for (let i = 0; i < s * 60; i++) j.tick(1 / 60) }; sec(2.2); const L = []; for (let k = 0; k < 3; k++) { j.pos.set(10, j.floor(3, -30) + 1, -40); sec(3.2); L.push(j.lives) } return { L, mode: j.mode } })
  ok('Sturz kostet Leben, 3 Stürze = verloren', fall.L.join() === '2,1,0' && fall.mode === 'over', JSON.stringify(fall)); ok('Niederlage-Bildschirm', (await p.getAttribute('h1', 'aria-label')) === 'Verschlungen')
  await p.click('#acts button:first-child'); const re = await p.evaluate(() => ({ m: __jm.mode, l: __jm.lives, g: __jm.got, z: __jm.pos.z, c: __jm.crystals.every(c => !c.taken && c.g.visible), br: __jm.bridge.grow })); ok('Neustart setzt alles zurück', re.m === 'intro' && re.l === 3 && re.g === 0 && re.c && re.br === 0 && Math.abs(re.z - 31) < .1, JSON.stringify(re))
  const foe = await p.evaluate(() => { const j = __jm; j.D.hold = true; const sec = s => { for (let i = 0; i < s * 60; i++) j.tick(1 / 60) }; sec(2.2); j.give(2); let t = 0, d0 = j.foe.pos.distanceTo(j.pos); while (j.mode !== 'over' && t++ < 160 * 60) j.tick(1 / 60); return { mode: j.mode, sek: Math.round(t / 60), start: d0.toFixed(0), mood: j.foe.mood } })
  ok('Schlinger findet und besiegt stehenden Spieler', foe.mode === 'over', JSON.stringify(foe)); ok('keine Konsolenfehler (Verlieren)', !p.errs.length, p.errs.slice(0, 3).join(' | ')) }
const real = async () => { const p = await open(''); await p.click('#acts button:first-child'); await p.waitForTimeout(2300); const a = await p.evaluate(() => __jm.pos.toArray())
  await p.keyboard.down('KeyW'); await p.waitForTimeout(700); await p.keyboard.press('Space'); await p.waitForTimeout(250); const air = await p.evaluate(() => __jm.pos.y - __jm.floor(__jm.pos.x, __jm.pos.z)); await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(900); const sp = await p.evaluate(() => Math.hypot(__jm.vel.x, __jm.vel.z)); const c = await p.evaluate(() => __jm.pos.toArray()); await p.keyboard.up('KeyW'); await p.keyboard.up('ShiftLeft')
  ok('W läuft nach vorn', a[2] - c[2] > 2, (a[2] - c[2]).toFixed(1) + ' m'); ok('Leertaste springt', air > .3, air.toFixed(2) + ' m'); ok('Shift rennt', sp > 4.5, sp.toFixed(1) + ' m/s')
  const fps = await p.evaluate(() => new Promise(res => { const T = []; let l = performance.now(), s = l; const f = n => { T.push(n - l); l = n; if (n - s < 22000) requestAnimationFrame(f); else { const k = T.slice(-400).sort((a, b) => a - b); res({ fps: +(1000 / (k.reduce((a, b) => a + b) / k.length)).toFixed(1), p95: +k[380].toFixed(1), pixelRatio: +__jm.r.getPixelRatio().toFixed(2) }) } }; requestAnimationFrame(f) })); ok('FPS', fps.fps > 57, JSON.stringify(fps))
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); ok('Esc pausiert', await p.evaluate(() => __jm.mode === 'pause')); await p.click('#acts button:first-child'); ok('Weiterspielen', await p.evaluate(() => __jm.mode === 'play')); ok('keine Konsolenfehler (Echtzeit)', !p.errs.length, p.errs.slice(0, 3).join(' | ')) }
await Promise.all([win(), lose()]); await real() // FPS allein messen
await b.close(); console.log(bad ? `${bad} Fehler` : 'Alles bestanden'); process.exit(bad ? 1 : 0)
