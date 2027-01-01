// node tools/shot.mjs <url-pfad> <datei> [breite höhe]
import { chromium } from 'playwright-core'
const [, , url, file, w = 1600, h = 900] = process.argv
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: +w, height: +h } })
p.on('console', m => console.log(m.type(), m.text())); p.on('pageerror', e => console.log('ERR', e.message))
await p.goto('http://localhost:5199' + url); await p.waitForFunction('window.ready', null, { timeout: 40000 })
await p.screenshot({ path: file }); await b.close()
