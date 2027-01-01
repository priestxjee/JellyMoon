// Prüft die Grafik-Automatik mit künstlich gebremsten Geräten: Ziel mindestens 50 FPS, ohne Hin und Her
import { chromium } from 'playwright-core'
const URL0 = process.argv[2] ?? 'http://localhost:5199/', b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] })
let bad = 0; const ok = (n, c, x = '') => { console.log(c ? 'OK    ' : 'FEHLER', n, x); if (!c) bad++ }
// Zusatzlast je Bild in ms: fest + proportional zur Pixelzahl; cap30 = Stromsparmodus
const only = process.argv[3], run = async (name, fix, px, min, sec = 20, cap30 = false) => { if (only && !name.includes(only)) return; const c = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true }), p = await c.newPage()
  await p.addInitScript(({ fix, px, cap30 }) => { const R = requestAnimationFrame.bind(window); window.requestAnimationFrame = f => { let odd = 0; const g = t => { if (cap30 && odd++ % 2 === 0) return R(g); f(t); const j = window.__jm; if (!j || j.mode !== 'play') return; const e = performance.now() + fix + px * j.r.getPixelRatio() ** 2; while (performance.now() < e); }; return R(g) } }, { fix, px, cap30 })
  await p.goto(URL0 + '?debug'); await p.waitForFunction('window.ready', null, { timeout: 50000 }); await p.tap('#acts button:first-child')
  const r = await p.evaluate(async sec => { const seq = []; let n = 0, last = 0, t0 = performance.now(); return new Promise(res => { const f = () => { const t = performance.now(), v = +__jm.r.getPixelRatio().toFixed(2); if (v !== last) { seq.push([+((t - t0) / 1000).toFixed(1), v]); last = v } if (t - t0 > (sec - 5) * 1000) n++; if (t - t0 < sec * 1000) requestAnimationFrame(f); else res({ fps: +(n / 5).toFixed(0), stufen: seq }) }; requestAnimationFrame(f) }) }, sec)
  const v = r.stufen.map(s => s[1]); let flips = 0; for (let i = 2; i < v.length; i++) if ((v[i] - v[i - 1]) * (v[i - 1] - v[i - 2]) < 0) flips++
  ok(name, r.fps >= min && flips <= 1, JSON.stringify(r)); await c.close() }
await run('schnelles Gerät wird schärfer', 0, 0, 55, 24); await run('mittleres Gerät', 2, 9, 50); await run('langsames Gerät', 4, 18, 50); await run('Stromsparmodus (30er-Sperre)', 0, 0, 28, 20, true)
await b.close(); console.log(bad ? bad + ' Fehler' : 'Alles bestanden'); process.exit(bad ? 1 : 0)
