// Kontaktbogen: node tools/sheet.mjs ziel.jpg spalten bild…
import { chromium } from 'playwright-core'; import fs from 'node:fs'
const [, , out, cols, ...f] = process.argv; const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 1920, height: 100 } })
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;background:#000">` + f.map(x => `<img style="width:100%;display:block" src="data:image/jpeg;base64,${fs.readFileSync(x).toString('base64')}">`).join('')); await p.screenshot({ path: out, fullPage: true, type: 'jpeg', quality: 86 }); await b.close()
