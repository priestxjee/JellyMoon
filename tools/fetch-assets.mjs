// Lädt die CC0-Assets von Poly Haven (polyhaven.com/license) nach public/assets.
import fs from 'node:fs'; import path from 'node:path'
const OUT = new URL('../public/assets/', import.meta.url).pathname
const H = { headers: { 'User-Agent': 'asset-fetch/1.0' } }
const api = async id => (await fetch('https://api.polyhaven.com/files/' + id, H)).json()
async function dl(url, file) {
  // Pfade und Adressen kommen vom Server: nur erwartete Ziele zulassen
  const rel = file, u = new URL(url); file = path.resolve(OUT, rel)
  if (!file.startsWith(path.resolve(OUT) + path.sep) || !/\.(jpg|bin|gltf|hdr)$/.test(file)) throw new Error('Unerlaubter Pfad: ' + rel)
  if (u.protocol !== 'https:' || u.hostname !== 'dl.polyhaven.org') throw new Error('Unerlaubte Adresse: ' + url)
  if (fs.existsSync(file)) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const r = await fetch(url, H); if (!r.ok) throw new Error(r.status + ' ' + url)
  fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()))
  console.log(file.replace(OUT, ''), (fs.statSync(file).size / 1e6).toFixed(1) + ' MB')
}
const hdri = await api('qwantani_night_puresky')
await dl(hdri.hdri['2k'].hdr.url, 'sky.hdr')
for (const id of ['moon_01', 'moon_dusted_05', 'dark_rock']) {
  const f = await api(id)
  for (const [k, n] of [['Diffuse', 'diff'], ['nor_gl', 'nor'], ['Displacement', 'disp']])
    await dl(f[k]['2k'].jpg.url, `ground/${id}_${n}.jpg`)
}
const rocks = { moon_rock_02: '2k', moon_rock_03: '1k', moon_rock_04: '2k', moon_rock_05: '1k', moon_rock_06: '2k', moon_rock_07: '1k', rock_face_01: '2k' }
for (const [id, res] of Object.entries(rocks)) {
  const g = (await api(id)).gltf[res].gltf
  await dl(g.url, `rocks/${id}/${id}.gltf`)
  await Promise.all(Object.entries(g.include).map(([p, v]) => dl(v.url, `rocks/${id}/${p}`)))
}
