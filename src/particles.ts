import * as THREE from 'three'
import { KEY_DIR, NOISE, U, RAND } from './materials'
import { groundH, slopeN } from './height'

/** Schwebstaub und Sporen: reine GPU-Bewegung in einem Kasten um die Kamera */
export function motes(scene: THREE.Scene) {
  const n = 1700, p = new Float32Array(n * 3), s = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) { p[i] = Math.random(); s[i] = Math.random() }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('s', new THREE.BufferAttribute(s, 3))
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime: U.uTime, uH: { value: 900 } },
    vertexShader: `attribute vec3 s;uniform float uTime,uH;varying vec4 vC;varying float vB;void main(){vec3 B=vec3(34.,11.,34.);vec3 w=position*B+vec3(uTime*.22,sin(uTime*.25+s.x*6.28)*.6,uTime*.13)+vec3(sin(uTime*.6+s.y*9.),0.,cos(uTime*.5+s.z*9.))*.35;vec3 o=cameraPosition-B*.5;w=mod(w-o,B)+o;
      vec4 v=viewMatrix*vec4(w,1.);gl_Position=projectionMatrix*v;float d=-v.z;float big=step(.86,s.z),bok=step(.985,s.z);gl_PointSize=clamp((.010+.016*s.x+.016*big+.085*bok)*uH/max(d,.3),1.2,46.);vB=bok;float tw=.5+.5*sin(uTime*(1.+2.*s.y)+s.z*30.);
      vec3 c=mix(vec3(.55,.68,1.)*.22,mix(vec3(.15,1.,.85),vec3(.75,.45,1.),s.x)*1.1*tw,big);vC=vec4(c,smoothstep(17.,7.,d)*smoothstep(.5,2.2,d));}`,
    fragmentShader: 'varying vec4 vC;varying float vB;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*4.5)*(1.-r*r);a=mix(a,smoothstep(1.,.86,r)*(.10+.10*r),vB);gl_FragColor=vec4(vC.rgb*max(a,0.)*vC.a,1.);}' }))
  m.frustumCulled = false; m.renderOrder = 6; m.layers.set(1); scene.add(m); return m
}
class Pool {
  p: Float32Array; v: Float32Array; c: Float32Array; l: Float32Array; i = 0; g = new THREE.BufferGeometry(); mode: Uint8Array; alive = 0; tgt: THREE.Vector3 | null = null
  constructor(scene: THREE.Scene, private n: number, soft: boolean) {
    this.p = new Float32Array(n * 3).fill(-999); this.v = new Float32Array(n * 3); this.c = new Float32Array(n * 4); this.l = new Float32Array(n * 4); this.mode = new Uint8Array(n)
    this.g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); this.g.setAttribute('c', new THREE.BufferAttribute(this.c, 4)); this.g.setAttribute('l', new THREE.BufferAttribute(this.l, 4))
    const m = new THREE.Points(this.g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: soft ? THREE.NormalBlending : THREE.AdditiveBlending, uniforms: { uH: { value: 900 }, uKey: U.uKey, tRnd: RAND },
      vertexShader: `attribute vec4 c,l;uniform float uH;varying vec4 vC;varying float vS,vA;void main(){vec4 v=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;float a=l.x/max(l.y,.001);vA=a;vC=c;vS=l.w;gl_PointSize=l.x>=l.y?0.:clamp(l.z*${soft ? '(.5+1.8*sqrt(a))' : '(1.-.7*a)'}*uH/max(-v.z,.2),0.,420.);}`,
      fragmentShader: `varying vec4 vC;varying float vS,vA;${NOISE}void main(){vec2 q=gl_PointCoord*2.-1.;float r=length(q);if(r>1.)discard;${soft ? 'float n=fb(vec3(q*1.7+vS*50.,vS*9.+vA));float a=smoothstep(1.,.1,r+(n-.5)*.9)*pow(1.-vA,1.4)*smoothstep(0.,.08,vA);gl_FragColor=vec4(vC.rgb*(.65+.7*n-q.y*.18),a*vC.a);' : 'float a=exp(-r*r*6.)*(1.-r);gl_FragColor=vec4(vC.rgb*a*vC.a*(1.-vA),1.);'}}` }))
    m.frustumCulled = false; m.renderOrder = soft ? 3 : 7; m.layers.set(1); scene.add(m)
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, a: number, mode = 0) { const i = this.i = (this.i + 1) % this.n; this.p.set([x, y, z], i * 3); this.v.set([vx, vy, vz], i * 3); this.c.set([r, g, b, a], i * 4); this.l.set([0, life, size, Math.random()], i * 4); this.mode[i] = mode }
  update(dt: number) {
    for (let i = 0; i < this.n; i++) { const k = i * 4, j = i * 3; if (this.l[k] >= this.l[k + 1]) continue; this.l[k] += dt; const md = this.mode[i], dr = Math.exp(-(md === 0 ? 2.6 : md === 2 ? 1.2 : .5) * dt)
      if (md === 1) this.v[j + 1] -= 7 * dt; if (md === 2 && this.tgt) { const a = this.l[k] / this.l[k + 1], f = a > .25 ? 34 * a : 0; for (let q = 0; q < 3; q++) this.v[j + q] += (this.tgt.getComponent(q) - this.p[j + q]) * f * dt }
      for (let q = 0; q < 3; q++) { this.v[j + q] *= dr; this.p[j + q] += this.v[j + q] * dt } }
    for (const a of ['position', 'c', 'l']) this.g.attributes[a].needsUpdate = true
  }
}
export class FX {
  dust: Pool; spark: Pool; private prints: THREE.InstancedMesh; private pi = 0; private born: THREE.InstancedBufferAttribute
  constructor(scene: THREE.Scene) {
    this.dust = new Pool(scene, 260, true); this.spark = new Pool(scene, 900, false)
    // Fußabdrücke: abgesenkte Form mit beleuchtetem Rand
    const n = 160, g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); this.born = new THREE.InstancedBufferAttribute(new Float32Array(n).fill(-999), 1); g.setAttribute('born', this.born)
    this.prints = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { uTime: U.uTime, uKey: U.uKey },
      vertexShader: 'attribute float born;uniform float uTime;varying vec2 vU;varying float vA;varying mat3 vM;void main(){vU=uv*2.-1.;vA=smoothstep(45.,25.,uTime-born);vM=mat3(instanceMatrix);gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
      fragmentShader: `varying vec2 vU;varying float vA;varying mat3 vM;uniform vec3 uKey;float h(vec2 p){p.y=-p.y;float d=length((p-vec2(0.,-.18))/vec2(.40,.52))-1.;for(int i=-1;i<=1;i++)d=min(d,length((p-vec2(float(i)*.27,.50-abs(float(i))*.08))/vec2(.15,.20))-1.);return smoothstep(-.10,.28,d)-.35*smoothstep(.25,.02,abs(d-.35));}
        void main(){float e=.05;float a=h(vU);vec2 g=vec2(h(vU+vec2(e,0.))-a,h(vU+vec2(0.,e))-a)/e;vec3 n=normalize(vM*vec3(-g.x*.55,1.,g.y*.55)*1.);vec3 up=normalize(vM*vec3(0.,1.,0.));float d=dot(n,uKey)-dot(up,uKey);float f=smoothstep(1.,.75,max(abs(vU.x),abs(vU.y)));
          float dk=clamp(-d,0.,1.)*1.1+(1.-a)*.30;float lt=clamp(d,0.,1.)*.5;gl_FragColor=vec4(vec3(.30,.34,.46)*lt/max(lt+dk,.001),clamp(lt+dk,0.,.85)*f*vA);}` }), n)
    this.prints.frustumCulled = false; this.prints.renderOrder = 1; const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < n; i++) this.prints.setMatrixAt(i, z); scene.add(this.prints)
  }
  print(x: number, z: number, yaw: number) { const i = this.pi = (this.pi + 1) % 160, n = new THREE.Vector3(...slopeN(x, z, .15)), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw)); this.prints.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, groundH(x, z) + .012, z), q, new THREE.Vector3(.20, .20, .24))); this.prints.instanceMatrix.needsUpdate = true; this.born.setX(i, U.uTime.value); this.born.needsUpdate = true }
  puff(x: number, y: number, z: number, n: number, k: number) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = (.4 + Math.random()) * k; this.dust.add(x + Math.cos(a) * .1, y + .05, z + Math.sin(a) * .1, Math.cos(a) * s, .25 + Math.random() * .5 * k, Math.sin(a) * s, .9 + Math.random() * .9, .16 + Math.random() * .16 * k, .19, .21, .30, .30) } }
  gel(x: number, y: number, z: number, n: number) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 2.2; this.spark.add(x, y, z, Math.cos(a) * s, 1 + Math.random() * 2.6, Math.sin(a) * s, .5 + Math.random() * .6, .05 + Math.random() * .06, .1, .9, 1, 1.4, 1) } }
  burst(p: THREE.Vector3) { for (let i = 0; i < 90; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.28, r = Math.sqrt(1 - u * u), s = 1.5 + Math.random() * 3.2; this.spark.add(p.x, p.y, p.z, r * Math.cos(a) * s, u * s + 1, r * Math.sin(a) * s, .8 + Math.random() * .8, .05 + Math.random() * .09, 1, .5 + Math.random() * .25, .15, 2.4, 2) } }
  hit(p: THREE.Vector3) { for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 4; this.spark.add(p.x, p.y, p.z, Math.cos(a) * s, Math.random() * 4, Math.sin(a) * s, .5 + Math.random() * .7, .07 + Math.random() * .08, i % 3 ? .1 : 1, i % 3 ? .8 : .2, i % 3 ? 1 : .05, 1.8, 1) } }
  update(dt: number, tgt: THREE.Vector3) { this.spark.tgt = tgt; this.dust.update(dt); this.spark.update(dt); void KEY_DIR }
}
