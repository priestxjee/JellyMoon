// Handy-Test: Stick, Umsehen, Springen, Pause per Touch. URL als Argument (Standard: lokaler Dev-Server)
import { chromium } from 'playwright-core'
const URL0 = process.argv[2] ?? 'http://localhost:5199/', b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'OK    ' : 'FEHLER', n, x); if (!c) bad++ }
const run = async (name, width, height) => {
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }), p = await c.newPage(), errs = [], big = []
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.push(m.text().slice(0, 200)) }); p.on('pageerror', e => errs.push(e.message)); p.on('requestfailed', r => errs.push('Netz ' + r.url())); p.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); if (/\/assets\/.*jpg/.test(r.url())) big.push(r.url()) })
  await p.goto(URL0 + '?debug'); await p.waitForFunction('window.ready', null, { timeout: 50000 }); await p.waitForTimeout(1500); await p.screenshot({ path: `shots/m_${name}_menu.jpg`, type: 'jpeg' })
  ok(name + ' Touch erkannt', await p.evaluate(() => document.documentElement.classList.contains('touch'))); ok(name + ' nur kleine Texturen', !big.length, big[0])
  await p.tap('#acts button:first-child'); await p.waitForTimeout(2600)
  const cdp = await c.newCDPSession(p), t = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }), st = () => p.evaluate(() => ({ z: __jm.pos.z, yaw: __jm.yaw, v: Math.hypot(__jm.vel.x, __jm.vel.z), m: __jm.mode, air: __jm.pos.y - __jm.floor(__jm.pos.x, __jm.pos.z) }))
  const sx = width * .2, sy = height * .72, a = await st(); await t('touchStart', [[sx, sy, 1]]); await t('touchMove', [[sx, sy - 50, 1]]); await p.waitForTimeout(900); const w = await st(); ok(name + ' Stick läuft', a.z - w.z > 1 && w.v < 4, `${(a.z - w.z).toFixed(1)} m, ${w.v.toFixed(1)} m/s`)
  await t('touchMove', [[sx, sy - 85, 1]]); await p.waitForTimeout(700); const r = await st(); ok(name + ' weit ziehen rennt', r.v > 4.5, r.v.toFixed(1) + ' m/s')
  const lx = width * .7, ly = height * .4; await t('touchStart', [[sx, sy - 85, 1], [lx, ly, 2]]); await t('touchMove', [[sx, sy - 85, 1], [lx - 40, ly, 2]]); await p.waitForTimeout(80); const l = await st(); ok(name + ' Umsehen beim Laufen', l.yaw - r.yaw > .1 && l.v > 3, (l.yaw - r.yaw).toFixed(2)); await p.screenshot({ path: `shots/m_${name}_play.jpg`, type: 'jpeg' }); await t('touchEnd', [])
  await p.waitForTimeout(500); const e = await st(); ok(name + ' loslassen stoppt', e.v < .6, e.v.toFixed(2))
  const bb = await p.locator('#tj').boundingBox(); const pb = await p.locator('#tp').boundingBox(); ok(name + ' Tasten am Platz', bb.x > width * .6 && bb.y > height * .6 && pb.x > width * .6 && pb.y < 40, JSON.stringify([bb, pb])); await t('touchStart', [[bb.x + 38, bb.y + 38, 3]]); await p.waitForTimeout(260); const j = await st(); await t('touchEnd', []); ok(name + ' springt', j.air > .3, j.air.toFixed(2) + ' m')
  await p.waitForTimeout(600); await p.tap('#tp'); await p.waitForTimeout(900); ok(name + ' Pause', (await st()).m === 'pause'); await p.screenshot({ path: `shots/m_${name}_pause.jpg`, type: 'jpeg' }); await p.tap('#acts button:first-child'); await p.waitForTimeout(200); ok(name + ' weiter', (await st()).m === 'play')
  ok(name + ' keine Fehler', !errs.length, errs.slice(0, 3).join(' | ')); await c.close() }
await run('quer', 844, 390); await run('hoch', 390, 844); await b.close(); console.log(bad ? bad + ' Fehler' : 'Alles bestanden'); process.exit(bad ? 1 : 0)
