import { lite } from './device'
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { gelMaterial, patch, NOISE, U, RAND, REFRACT } from './materials'
import { BRIDGE_X, clamp, damp, fbm, landDist, PORTAL, posts, rng, smooth, terrainH } from './height'
import { loadBin } from './bin'

/** Gel liegt auf Ebene 1 (nach der Bildkopie); dieser unsichtbare Zwilling wirft den Schatten */
export function shadowProxy(m: THREE.Mesh) {
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), sk = m as THREE.SkinnedMesh
  const p = sk.isSkinnedMesh ? new THREE.SkinnedMesh(m.geometry, mat) : new THREE.Mesh(m.geometry, mat); p.castShadow = true; p.position.copy(m.position); p.rotation.copy(m.rotation); p.scale.copy(m.scale); p.frustumCulled = false; return p
}
// ================= Gelee-Brücke =================
const BN = 48
/** Gedämpfte Wellengleichung in 1D für Höhe und Verdrehung; der Spieler ist eine echte Last. */
export class Bridge {
  mesh!: THREE.Mesh; zA = 0; zB = 0; len = 0; grow = 0; target = 0; w = 1.25
  private y = new Float32Array(BN); private vy = new Float32Array(BN); private r = new Float32Array(BN); private vr = new Float32Array(BN); private base = new Float32Array(BN); private tex: THREE.DataTexture; private data = new Float32Array(BN * 4); private gU = { value: 0 }
  constructor() { this.tex = new THREE.DataTexture(this.data, BN, 1, THREE.RGBAFormat, THREE.FloatType) }
  build(scene: THREE.Scene) {
    let a = -26, b = -60; while (landDist(BRIDGE_X, a) > .9) a -= .1; while (landDist(BRIDGE_X, b) > .9) b += .1; this.zA = a + .5; this.zB = b - .9; this.len = this.zA - this.zB
    const ya = terrainH(BRIDGE_X, this.zA), yb = terrainH(BRIDGE_X, this.zB); for (let i = 0; i < BN; i++) { const u = i / (BN - 1); this.base[i] = ya + (yb - ya) * smooth(.05, .93, u) + .05 - Math.sin(Math.PI * u) ** 1.7 * 1.35 }
    const S = 260, M = 56, P: number[] = [], K: number[] = [], I: number[] = []
    for (let j = 0; j <= S; j++) for (let i = 0; i <= M; i++) {
      const u = j / S, t = i / M * Math.PI * 2, z = u * this.len, fl = 1 + 1.0 * (smooth(.10, 0, u) + smooth(.90, 1, u)), cx = Math.cos(t), sy = Math.sin(t)
      const side = Math.sign(cx) * Math.abs(cx) ** .62, n = fbm(z * .45 + Math.sign(cx) * 30, 4, 2), w = (this.w + n * .5) * fl
      let x = side * w, y = Math.sign(sy) * Math.abs(sy) ** .8 * (sy > 0 ? .10 : .22) * (1 + n * .5) - .10
      if (sy > 0) y += Math.abs(x / w) ** 4 * .16 + fbm(x * .9, z * .9, 2) * .09 * smooth(1, .6, Math.abs(x / w)); else { const d = Math.max(0, fbm(z * 1.3 + 7, x * 1.3, 2) + .06); y -= d * d * 3.0 * -sy }
      P.push(x, y, z); K.push(1 - .35 * clamp(-sy), .25 + .25 * Math.abs(sy), 0)
      if (j < S && i < M) { const p = j * (M + 1) + i, q = p + M + 1; I.push(p, q, p + 1, p + 1, q, q + 1) }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('bake', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals()
    const nn = g.attributes.normal; if (nn.getY(Math.floor(S / 2) * (M + 1) + Math.floor(M / 4)) < 0) for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i)); for (let j = 0; j <= S; j++) { const p = j * (M + 1), q = p + M; const v = new THREE.Vector3(nn.getX(p) + nn.getX(q), nn.getY(p) + nn.getY(q), nn.getZ(p) + nn.getZ(q)).normalize(); nn.setXYZ(p, v.x, v.y, v.z); nn.setXYZ(q, v.x, v.y, v.z) }
    const mat = gelMaterial({ key: 'bridge', color: 0x19b9d8, deep: 0x1a5fae, back: 0x19b9d8, atten: 0x2ab4dc, dist: 1.25, thick: .5, trans: .92, glow: .35, bubbles: 11, rim: .30, extra: {
      uniforms: { tB: { value: this.tex }, uLen: { value: this.len }, uGr: this.gU },
      vHead: 'uniform sampler2D tB;uniform float uLen,uGr;vec4 bs(float u){float x=clamp(u,0.,1.)*' + (BN - 1) + '.;float i=floor(x);vec4 a=texelFetch(tB,ivec2(int(i),0),0),b=texelFetch(tB,ivec2(min(int(i)+1,' + (BN - 1) + '),0),0);return mix(a,b,x-i);}',
      vMain: `{float u=position.z/uLen;float s=min(u,1.-u),re=uGr*.58;float k=smoothstep(re+.004,re-.07,s);float s2=min(s,re);float u2=u<.5?s2:1.-s2;k=sqrt(max(k,0.));
        vec4 b=bs(u2),b1=bs(u2+.02);float w2=.35+.65*smoothstep(0.,.5,k);transformed=vec3(position.x*k*w2,position.y*k+b.x+position.x*b.y*k,-u2*uLen);
        transformed.x+=sin(uTime*1.3+u*9.)*.05*sin(u*3.14159);transformed.y+=sin(uTime*5.+position.x*4.+position.z*3.)*.008*abs(b.z)*3.;
        vec3 n=normal;n.z=-n.z;float sl=(b1.x-b.x)/(.02*uLen);n.z+=sl*n.y;n.x-=b.y*n.y;n.z-=(1.-k)*1.2*sign(.5-u);vNormal=normalize(normalMatrix*n);}`,
      emissive: 'totalEmissiveRadiance+=gc*.10*(.5+.5*sin(vRest.z*1.6-uTime*2.4))*pow(max(1.-abs(vRest.x)/1.6,0.),2.)*step(abs(vRest.x),1.6);' } })
    mat.side = THREE.FrontSide; mat.clearcoat = .12; mat.clearcoatRoughness = .3; mat.roughness = .48; mat.envMapIntensity = .55; mat.specularIntensity = .55; { // Außenseite nach der Spiegelung in der Tiefe sicherstellen
      const a = Math.floor(S / 2) * (M + 1) + Math.floor(M / 4), v = (i: number) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], -P[i * 3 + 2]), c = v(a + 1).sub(v(a)).cross(v(a + M + 1).sub(v(a))), up = c.y > 0, ix = g.index!; for (let i = 0; i < ix.count; i += 3) { const p = ix.getX(i), q = ix.getX(i + 1), t = ix.getX(i + 2), isA = q === p + 1; if (i === 0 && isA === up) break; ix.setX(i + 1, t); ix.setX(i + 2, q) } }
    const m = this.mesh = new THREE.Mesh(g, mat); m.position.set(BRIDGE_X, 0, this.zA); m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.visible = false; m.layers.set(1); scene.add(m)
    // Ansatzpunkte: Gel klebt schon vorher am Fels
  }
  get solid() { return this.grow > .93 }
  private at(A: Float32Array, z: number) { const u = clamp((this.zA - z) / this.len) * (BN - 1), i = Math.min(BN - 2, Math.floor(u)); return A[i] + (A[i + 1] - A[i]) * (u - i) }
  height(x: number, z: number): number { if (!this.solid || z > this.zA || z < this.zB) return -999; const dx = x - BRIDGE_X; if (Math.abs(dx) > this.w * 1.02) return -999; return this.at(this.base, z) + this.at(this.y, z) + this.at(this.r, z) * dx + .01 + Math.abs(dx / this.w) ** 4 * .1 }
  hit(x: number, z: number, v: number) { v = Math.min(v, 2.6); const u = (this.zA - z) / this.len * (BN - 1); for (let i = 1; i < BN - 1; i++) { const g = Math.exp(-((i - u) ** 2) / 8); this.vy[i] -= v * g; this.vr[i] -= v * .5 * (x - BRIDGE_X) * g } }
  update(dt: number, p: THREE.Vector3 | null, t: number) {
    const g0 = this.grow; this.grow = clamp(this.grow + Math.sign(this.target - this.grow) * dt * .24); if (this.target === 0 && this.grow < .01) this.grow = 0; this.mesh.visible = this.grow > .01; this.gU.value = this.grow
    if (g0 < .86 && this.grow >= .86) for (let i = 1; i < BN - 1; i++) this.vy[i] -= 1.5 * Math.sin(i / (BN - 1) * Math.PI * 3)
    if (!this.mesh.visible) return
    const n = Math.max(1, Math.ceil(dt / .004)), h = dt / n, u = p ? (this.zA - p.z) / this.len * (BN - 1) : -99
    for (let s = 0; s < n; s++) for (let i = 1; i < BN - 1; i++) {
      const L = this.y[i - 1] - 2 * this.y[i] + this.y[i + 1], R = this.r[i - 1] - 2 * this.r[i] + this.r[i + 1], q = (i - u) ** 2, ld = q < 60 ? Math.exp(-q / 7) : 0
      this.vy[i] += (L * 900 - this.y[i] * 12 - this.vy[i] * 2.6 - ld * 15 + Math.sin(t * 1.1 + i * .3) * .28) * h; this.vr[i] += (R * 700 - this.r[i] * 16 - this.vr[i] * 1.7 - (p ? ld * 9 * (p.x - BRIDGE_X) : 0) + Math.sin(t * .8 + i * .18) * .25) * h
      this.vy[i] = clamp(this.vy[i], -6, 6); { const m = Math.sin(i / (BN - 1) * Math.PI); this.y[i] = clamp(this.y[i] + this.vy[i] * h, -1.5 * m, .6 * m) } this.r[i] = clamp(this.r[i] + this.vr[i] * h, -.35, .35)
    }
    for (let i = 0; i < BN; i++) { this.data[i * 4] = this.base[i] + this.y[i]; this.data[i * 4 + 1] = this.r[i]; this.data[i * 4 + 2] = this.vy[i] } this.tex.needsUpdate = true
  }
  reset() { this.grow = this.target = 0; this.y.fill(0); this.vy.fill(0); this.r.fill(0); this.vr.fill(0) }
}

// ================= Energiekristalle =================
function shard(R: () => number, h: number, r: number) { // gebrochener Hexagonalkristall, Facetten ohne weiche Normalen
  const n = 6, ring = (y: number, k: number, sk: number) => Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + .2, q = r * k * (.82 + .3 * ((i * 7919) % 5) / 5); return new THREE.Vector3(Math.cos(a) * q, y + Math.cos(a + 1) * sk, Math.sin(a) * q) })
  const a = ring(-.15 * h, .72, 0), b = ring(h * .66, 1, h * .07), b2 = ring(h * .80, .66, h * .05), tip = new THREE.Vector3(r * (R() - .5) * .7, h, r * (R() - .5) * .7), P: number[] = [], tri = (...v: THREE.Vector3[]) => v.forEach(x => P.push(x.x, x.y, x.z))
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; tri(a[i], b[i], a[j]); tri(a[j], b[i], b[j]); tri(b[i], b2[i], b[j]); tri(b[j], b2[i], b2[j]); tri(b2[i], tip, b2[j]) }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); return g
}
export interface Crystal { g: THREE.Group, pos: THREE.Vector3, taken: boolean, t: number, beam: THREE.Mesh }
const AMBER = new THREE.Color(1.0, .52, .14)
export function buildCrystals(scene: THREE.Scene, spots: { x: number, z: number, y: number }[], rock: { mid: THREE.BufferGeometry, mat: THREE.Material }) {
  const R = rng(9), mat = patch(new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .10, ior: 1.9, iridescence: .55, iridescenceIOR: 1.5, envMapIntensity: 2.2 }), {
    key: 'crystal', fHead: REFRACT, color: 'float fl=vn(vRest*17.),cl=fb(vRest*7.);diffuseColor.rgb=vec3(.30,.10,.02)*(.4+.6*cl);', rough: 'roughnessFactor=.05+.25*smoothstep(.55,.8,fl);',
    emissive: `float nv=clamp(dot(wN,wV),0.,1.),fr=pow(1.-nv,2.5);vec3 rd=refract(-wV,wN,1./1.8);float mil=0.,crk=0.;
      for(int i=1;i<7;i++){vec3 p=vRest+rd*.022*float(i);float n=fb(p*vec3(9.,4.,9.)+3.);mil+=smoothstep(.50,.78,n)*.16;float w=abs(fract(dot(p,vec3(5.1,3.3,-4.2))+.3*vn(p*6.))-.5);crk+=smoothstep(.020,.0,w)*.22*smoothstep(.5,.7,vn(p*15.));}
      vec3 bg=refr(vWP,wN,wV,1.7,.16,1.6)*vec3(1.,.50,.16);float h=max(vRest.y,0.);float core=exp(-h*3.2);float pul=.85+.15*sin(uTime*2.+vWP.x);
      vec3 inner=mix(vec3(1.,.20,.02),vec3(1.,.55,.14),mil+core*.5);
      totalEmissiveRadiance+=bg*.85*(1.-fr)+inner*(mil*.75+core*.55+.05)*pul*(.45+.55*nv)+vec3(1.,.70,.35)*crk*.9*pul+vec3(1.,.62,.28)*fr*.55+vec3(1.,.5,.16)*pow(clamp(dot(-wV,normalize(uKey+wN*.4)),0.,1.),3.)*.9;`, ao: '1.',
  })
  const geos = [0, 1, 2].map(k => { const list: THREE.BufferGeometry[] = []; const n = 6 + k; for (let i = 0; i < n; i++) { const big = i === 0, h = big ? .92 : .28 + R() * .38, s = shard(R, h, (big ? .125 : .055 + R() * .045)); const a = i * 2.4 + k, t = big ? .08 : .35 + R() * .5; s.rotateX(t); s.rotateY(a); const d = big ? 0 : .09 + R() * .07; s.translate(Math.sin(a) * d, 0, Math.cos(a) * d); list.push(s) } const g = mergeGeometries(list)!; g.computeVertexNormals(); const c = g.attributes.position.count; g.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(c * 3).fill(1), 3)); return g })
  const beamM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, tRnd: RAND }, vertexShader: 'varying vec2 vUv;varying float vD;void main(){vUv=uv;vec3 c=(modelMatrix*vec4(0.,0.,0.,1.)).xyz;vec3 d=c-cameraPosition;vD=length(d);vec3 r=normalize(vec3(-d.z,0.,d.x));vec3 p=c+r*position.x*(1.+vD*.012)+vec3(0.,position.y*modelMatrix[1][1],0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
    fragmentShader: `varying vec2 vUv;varying float vD;uniform float uTime;${NOISE}void main(){float x=abs(vUv.x-.5)*2.;float a=exp(-x*x*9.)*max(1.-x,0.)*pow(max(1.-vUv.y,0.),1.7)*smoothstep(0.,.06,vUv.y);a*=.55+.6*vn(vec3(vUv.x*4.,vUv.y*5.-uTime*.35,2.));a*=smoothstep(3.,16.,vD);gl_FragColor=vec4(vec3(1.,.50,.15)*a*.34,1.);}` })
  const beamG = new THREE.PlaneGeometry(.9, 9, 1, 1); beamG.translate(0, 4.5, 0)
  return spots.map((s, i) => {
    const g = new THREE.Group(), m = new THREE.Mesh(geos[i % 3], mat); m.rotation.y = i * 1.7; m.scale.setScalar(.95); g.add(m); g.add(shadowProxy(m)); m.layers.set(1)
    const b = new THREE.Mesh(beamG, beamM); b.frustumCulled = false; b.renderOrder = 5; b.layers.set(1); g.add(b); g.position.set(s.x, s.y, s.z); scene.add(g); void rock
    return { g, pos: new THREE.Vector3(s.x, s.y + .5, s.z), taken: false, t: 0, beam: b } as Crystal
  })
}
export const CRYSTAL_GLOW = AMBER

// ================= Portal =================
export class Portal {
  on = 0; target = 0; center = new THREE.Vector3(); private uOn = { value: 0 }
  async build(scene: THREE.Scene) {
    const g = await loadBin('portal', lite(42000, .3)), y = terrainH(PORTAL.x, PORTAL.z) - .12
    const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .8, envMapIntensity: 1.2 }), { key: 'portal', uniforms: { uOn: this.uOn }, fHead: 'uniform float uOn;',
      color: `float n1=fb(vRest*1.3),n2=fb(vRest*6.);vec3 alb=mix(vec3(.055,.055,.085),vec3(.20,.19,.27),n1*n2*2.2);alb=mix(alb,vec3(.22,.22,.29),smoothstep(.62,.9,normalize(inverseTransformDirection(normalize(vNormal),viewMatrix)).y+.2*(n2-.5))*.8);diffuseColor.rgb=alb;`, rough: 'roughnessFactor=.45+.5*n2;',
      normal: `{vec3 q=vRest*9.;float e=.25;float a=fb(q);vec3 g=vec3(fb(q+vec3(e,0,0))-a,fb(q+vec3(0,e,0))-a,fb(q+vec3(0,0,e))-a);normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*1.5);}`,
      emissive: `float an=atan(vRest.y-2.35,vRest.x);float wv=.55+.45*sin(an*3.-uTime*2.2+n1*5.);totalEmissiveRadiance+=mix(vec3(.10,.16,.35)*.5,vec3(.10,.95,1.)*2.6*wv,uOn)*vBk.z*vBk.z;
        vec2 rr=vec2(vRest.x,vRest.y-2.35);float inn=smoothstep(2.7,1.8,length(rr))*clamp(-dot(wN.xy,normalize(rr))+.35,0.,1.);totalEmissiveRadiance+=diffuseColor.rgb*(vec3(.25,1.1,1.3)*inn*uOn*6.+dynGlow(vWP,wN,.2));`, ao: 'mix(.15,1.,vBk.x)' })
    const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.position.set(PORTAL.x, y, PORTAL.z); scene.add(m); this.center.set(PORTAL.x, y + 2.35, PORTAL.z)
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) posts.push({ x: PORTAL.x + s * (1.95 + i * .55), z: PORTAL.z + .05, r: .55, top: y + 3 })
    const disc = new THREE.Mesh(new THREE.CircleGeometry(2.05, 96), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime, uOn: this.uOn, tRnd: RAND },
      vertexShader: 'varying vec2 vP;varying vec3 vV;void main(){vP=position.xy;vec4 w=modelMatrix*vec4(position,1.);vV=w.xyz-cameraPosition;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec2 vP;varying vec3 vV;uniform float uTime,uOn;${NOISE}
        void main(){vec3 v=normalize(vV);vec3 col=vec3(0);float al=0.;float r0=length(vP)/2.05;
          for(int i=0;i<5;i++){float f=float(i)/5.;vec2 p=vP+v.xy/max(abs(v.z),.3)*f*2.6;float r=length(p)/2.05;float a=atan(p.y,p.x)+uTime*(.35-.12*f)+(1.-r)*(2.6+f*2.);vec2 q=vec2(cos(a),sin(a))*r;
            float n=fb(vec3(q*(2.4+f*3.),uTime*.14+f*6.));float fil=smoothstep(.10,.0,abs(n-.47))*(1.-f*.5);float cl=smoothstep(.35,.75,n);
            vec3 c=mix(vec3(.05,.55,.75),vec3(.42,.20,.95),f+.25*n);col+=c*(fil*.75+cl*cl*.16)*smoothstep(1.35,.5,r);}
          float s=h13(floor(vec3(vP*26.+v.xy*40.,1.)));col+=vec3(.8,1.,1.)*step(.992,s)*.9;
          col+=vec3(.35,1.,1.)*smoothstep(.62,1.,r0)*(.35+.5*fb(vec3(vP*2.,uTime*.6)));col*=.62;col+=vec3(.45,.9,1.)*exp(-r0*r0*26.)*.7;
          float op=uOn*smoothstep(1.35*uOn,1.35*uOn-.5,r0+.25*fb(vec3(vP*3.,uTime)));al=op*.90;gl_FragColor=vec4(col*op,al);}` }))
    disc.position.copy(this.center); disc.renderOrder = 4; disc.layers.set(1); scene.add(disc)
  }
  update(dt: number) { this.on = damp(this.on, this.target, 1.1, dt); this.uOn.value = this.on }
}
