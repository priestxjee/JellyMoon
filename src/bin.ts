import * as THREE from 'three'
import { MeshoptSimplifier } from 'meshoptimizer'
const T: Record<string, any> = { Float32Array, Uint32Array, Uint8Array }
/** Lädt ein mit tools/bake.mjs erzeugtes Mesh. bake = (AO, Dicke, Maske) */
export async function loadBin(name: string, tris = 0): Promise<THREE.BufferGeometry> {
  const buf = await (await fetch(`${import.meta.env.BASE_URL}models/${name}.bin`)).arrayBuffer()
  const n = new DataView(buf).getUint32(0, true)
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)))
  const g = new THREE.BufferGeometry()
  for (const a of head.attrs) {
    const arr = new T[a.t](buf, 4 + n + a.o, a.l)
    if (a.n === 'index') g.setIndex(new THREE.BufferAttribute(arr, 1)); else g.setAttribute(a.n, new THREE.BufferAttribute(arr, a.s))
  }
  if (tris && g.index!.count / 3 > tris) { await MeshoptSimplifier.ready; const [ix] = MeshoptSimplifier.simplify(g.index!.array as Uint32Array, g.attributes.position.array as Float32Array, 3, tris * 3, .02, []); g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix), 1)) }
  g.computeBoundingSphere(); g.computeBoundingBox()
  return g
}
