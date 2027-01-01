import * as THREE from 'three'
import { BlendFunction, BloomEffect, DepthOfFieldEffect, Effect, EffectComposer, EffectPass, Pass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode } from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { MOBILE } from './device'
import { GLOWS, KEY_COL, SCENE, U } from './materials'

function noise3D() { // kachelbares 3D-Rauschen für die Nebelschwaden
  const S = 48, base = [6, 12, 24].map(f => { const a = new Float32Array(f ** 3).map(() => Math.random()); return (x: number, y: number, z: number) => { x *= f; y *= f; z *= f; const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), s = (t: number) => t * t * (3 - 2 * t), u = s(x - X), v = s(y - Y), w = s(z - Z), g = (i: number, j: number, k: number) => a[(i % f) + (j % f) * f + (k % f) * f * f], l = (p: number, q: number, t: number) => p + (q - p) * t; return l(l(l(g(X, Y, Z), g(X + 1, Y, Z), u), l(g(X, Y + 1, Z), g(X + 1, Y + 1, Z), u), v), l(l(g(X, Y, Z + 1), g(X + 1, Y, Z + 1), u), l(g(X, Y + 1, Z + 1), g(X + 1, Y + 1, Z + 1), u), v), w) } })
  const d = new Uint8Array(S ** 3); for (let z = 0, i = 0; z < S; z++) for (let y = 0; y < S; y++) for (let x = 0; x < S; x++, i++) d[i] = 255 * (base[0](x / S, y / S, z / S) * .55 + base[1](x / S, y / S, z / S) * .3 + base[2](x / S, y / S, z / S) * .15)
  const t = new THREE.Data3DTexture(d, S, S, S); t.format = THREE.RedFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t
}
/** Welt → Bildkopie → Gel. Spart den kompletten zweiten Weltdurchgang der Three-Transmission. */
class WorldPass extends Pass {
  private n = 0; /** Schattenbild nur jedes n-te Mal erneuern */ every = 1
  private copy = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); private q = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: { value: null } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}', fragmentShader: 'varying vec2 vUv;uniform sampler2D t;void main(){gl_FragColor=vec4(clamp(texture2D(t,vUv).rgb,0.,12.),1.);}' }))
  constructor(private sc: THREE.Scene, private cm: THREE.PerspectiveCamera) { super('World'); this.needsSwap = false; (this as unknown as { needsDepthBlit: boolean }).needsDepthBlit = true; SCENE.value = this.copy.texture }
  override setSize(w: number, h: number) { this.copy.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1)) }
  override render(r: THREE.WebGLRenderer, i: THREE.WebGLRenderTarget) {
    const ac = r.autoClear, c = this.cm; r.autoClear = false; r.setRenderTarget(i); r.clear(); r.shadowMap.autoUpdate = false; r.shadowMap.needsUpdate = this.n++ % this.every === 0; c.layers.set(0); r.render(this.sc, c);
    (this.q.material as THREE.ShaderMaterial).uniforms.t.value = i.texture; r.setRenderTarget(this.copy); this.q.render(r)
    r.setRenderTarget(i); c.layers.set(1); r.render(this.sc, c); c.layers.enableAll(); r.autoClear = ac
  }
}
/** Raymarching-Nebel mit Schattenkarte (Lichtschächte) und Leuchthöfen, halbe Auflösung + tiefenbewusstes Hochskalieren */
class VolumetricPass extends Pass {
  private rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); private rt2 = this.rt.clone(); private q: FullScreenQuad; private b: FullScreenQuad; private c: FullScreenQuad; scale = .5
  constructor(private sun: THREE.DirectionalLight, private cam: THREE.PerspectiveCamera) {
    super('Volumetric'); this.needsDepthTexture = true; this.needsSwap = true
    const vs = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}'
    this.q = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tD: { value: null }, tS: { value: null }, tN: { value: noise3D() }, uSM: { value: sun.shadow.matrix }, uPI: { value: cam.projectionMatrixInverse }, uCW: { value: cam.matrixWorld }, uKeyCol: { value: KEY_COL }, uKey: U.uKey, uTime: U.uTime, uGlowP: U.uGlowP, uGlowC: U.uGlowC }, vertexShader: vs,
      fragmentShader: `precision highp sampler2DShadow;precision highp sampler3D;varying vec2 vUv;uniform sampler2D tD;uniform ${MOBILE ? 'sampler2D' : 'sampler2DShadow'} tS;uniform sampler3D tN;uniform mat4 uSM,uPI,uCW;uniform vec3 uKey,uKeyCol;uniform float uTime;uniform vec4 uGlowP[${GLOWS}];uniform vec3 uGlowC[${GLOWS}];
      float sh(vec3 p){vec3 q=(uSM*vec4(p,1.)).xyz;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.||q.z>1.)return .8;return ${MOBILE ? 'step(q.z-.001,texture(tS,q.xy).r)' : 'texture(tS,vec3(q.xy,q.z-.001))'};}
      vec2 dens(vec3 p){vec3 w=vec3(uTime*.28,0.,uTime*.16);float n=texture(tN,(p*vec3(1.,1.8,1.)+w)*.042).r;float n2=texture(tN,(p*vec3(1.,1.4,1.)-w*.6)*.13).r;float m=smoothstep(.34,.72,n*.68+n2*.32);
        float h=p.y;float low=.050*exp(-max(h+.2,0.)/1.15)*(.12+1.7*m);float mid=.0036*exp(-max(h,0.)/9.)*(.45+.9*n);float ab=smoothstep(-2.2,-9.,h)*(.035+.06*m);float vo=smoothstep(-26.,-52.,p.z);low*=mix(1.,.35,vo);return vec2(low+mid+ab,smoothstep(-3.,-15.,h));}
      void main(){float d=texture2D(tD,vUv).r;vec4 v=uPI*vec4(vUv*2.-1.,d*2.-1.,1.);v.xyz/=v.w;vec3 ro=uCW[3].xyz;vec3 rw=mat3(uCW)*v.xyz;float dist=length(rw);vec3 rd=rw/dist;bool sky=d>=.99999;if(sky)dist=900.;
        float mu=dot(rd,uKey);float ph=.26+.85*pow(max(mu,0.),8.)+.28*pow(max(mu,0.),2.);
        vec3 amb=mix(vec3(.028,.052,.125),vec3(.070,.036,.135),.5+.5*rd.x);
        float mx=min(dist,78.);float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 L=vec3(0);float T=1.;const int N=15;float pt=0.;
        for(int i=0;i<N;i++){float a=(float(i)+1.)/float(N);float t1=mx*pow(a,1.6);float dt=t1-pt;float t=pt+dt*ign;pt=t1;vec3 p=ro+rd*t;vec2 q=dens(p);float s=sh(p);
          vec3 e=vec3(.50,.62,1.)*ph*s*.72+amb*1.15;e=mix(e,vec3(.030,.26,.30)+.5*vec3(.16,.07,.30)*(.5+.5*sin(p.x*.13+p.z*.09)),q.y*.85);
          float tr=exp(-q.x*dt);L+=T*(1.-tr)*e;T*=tr;if(T<.02)break;}
        if(dist>78.){float y0=ro.y+rd.y*78.;float D=min(dist,850.)-78.;float k=rd.y/16.;float od=.0062*exp(-max(y0,-6.)/16.)*(abs(k)>1e-4?(1.-exp(-clamp(D*k,-6.,60.)))/k:D);od=min(od,sky?1.3:2.4);float tr=exp(-od);
          vec3 hc=mix(vec3(.034,.058,.150),vec3(.085,.046,.165),smoothstep(-.5,.7,rd.x))*1.05+vec3(.5,.64,1.)*(.03+.30*pow(max(mu,0.),6.));L+=T*(1.-tr)*hc;T*=tr;}
        for(int i=0;i<${GLOWS};i++){vec3 o=uGlowP[i].xyz-ro;float b=dot(o,rd);float h2=max(dot(o,o)-b*b,.012);float r=uGlowP[i].w;if(h2>r*r*1.6)continue;float h=sqrt(h2);float I=(atan((dist-b)/h)-atan(-b/h))/h;float fo=1.-h2/(r*r*1.6);L+=uGlowC[i]*I*.0085*fo*fo;}
        gl_FragColor=vec4(L,T);}` }))
    const common = 'varying vec2 vUv;uniform sampler2D tV,tD;uniform vec2 uT;uniform vec2 uNF;float lz(float d){return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x));}'
    const uf = () => ({ tV: { value: null }, tD: { value: null }, uT: { value: new THREE.Vector2() }, uNF: { value: new THREE.Vector2(cam.near, cam.far) }, tC: { value: null } })
    this.b = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: uf(), vertexShader: vs, fragmentShader: common + `void main(){float z=lz(texture2D(tD,vUv).r);vec4 s=vec4(0);float w=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){vec2 u=vUv+vec2(x,y)*uT;float k=exp(-abs(lz(texture2D(tD,u).r)-z)/(.03*z+.02))*exp(-float(x*x+y*y)*.10)+1e-4;s+=texture2D(tV,u)*k;w+=k;}gl_FragColor=s/w;}` }))
    this.c = new FullScreenQuad(new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: uf(), vertexShader: vs, fragmentShader: common + `uniform sampler2D tC;void main(){float z=lz(texture2D(tD,vUv).r);vec4 s=vec4(0);float w=0.;for(int y=0;y<2;y++)for(int x=0;x<2;x++){vec2 u=vUv+(vec2(x,y)-.5)*uT;float k=exp(-abs(lz(texture2D(tD,u).r)-z)/(.02*z+.01))+1e-4;s+=texture2D(tV,u)*k;w+=k;}s/=w;vec4 c=texture2D(tC,vUv);vec3 k=c.rgb;if(!(k.r>=0.&&k.r<1e4&&k.g>=0.&&k.g<1e4&&k.b>=0.&&k.b<1e4))k=vec3(0.);gl_FragColor=vec4(min(k,vec3(40.))*s.a+s.rgb,1.);}` }))
  }
  override setDepthTexture(t: THREE.Texture) { for (const q of [this.q, this.b, this.c]) (q.material as THREE.ShaderMaterial).uniforms.tD.value = t }
  override setSize(w: number, h: number) { const a = Math.max(2, Math.round(w * this.scale)), b = Math.max(2, Math.round(h * this.scale)); this.rt.setSize(a, b); this.rt2.setSize(a, b); for (const q of [this.b, this.c]) (q.material as THREE.ShaderMaterial).uniforms.uT.value.set(1 / a, 1 / b) }
  override render(r: THREE.WebGLRenderer, i: THREE.WebGLRenderTarget, o: THREE.WebGLRenderTarget | null) {
    const u = (q: FullScreenQuad) => (q.material as THREE.ShaderMaterial).uniforms; u(this.q).tS.value = this.sun.shadow.map?.depthTexture ?? null; if (!u(this.q).tS.value) return; void this.cam
    r.setRenderTarget(this.rt); this.q.render(r); u(this.b).tV.value = this.rt.texture; r.setRenderTarget(this.rt2); this.b.render(r); u(this.c).tV.value = this.rt2.texture; u(this.c).tC.value = i.texture; r.setRenderTarget(this.renderToScreen ? null : o); this.c.render(r)
  }
}
/** Farbkorrektur nach dem Tonemapping: kühle Tiefen, warme Spitzen, Vignette, Korn, feine Farbsäume */
class Grade extends Effect {
  constructor() { super('Grade', `uniform float uT,uHurt,uFlash,uFade;float hs(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
    void mainImage(const in vec4 i,const in vec2 uv,out vec4 o){vec3 c=pow(max(i.rgb,0.),vec3(1./2.2));float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.12);
      c=mix(c,c*vec3(.86,1.0,1.14)+vec3(.0,.004,.012),smoothstep(.45,.0,l));c=mix(c,c*vec3(1.06,1.0,.94),smoothstep(.45,1.,l));c=mix(c,smoothstep(0.,1.,c),.38);
      vec2 q=(uv-.5)*vec2(1.,.82);float v=smoothstep(.80,.22,length(q));c*=mix(.50,1.,v);c=mix(c,vec3(.55,.03,.02)*(.4+l),uHurt*(1.-v*.75));
      c=mix(c,vec3(.72,.97,1.),uFlash);c*=1.-uFade;c+=(hs(uv*vec2(1921.,1083.)+fract(uT*7.))-.5)*.020*(1.-l*.5);o=vec4(pow(max(c,0.),vec3(2.2)),i.a);}`, { blendFunction: BlendFunction.SRC, uniforms: new Map<string, THREE.Uniform>([['uT', new THREE.Uniform(0)], ['uHurt', new THREE.Uniform(0)], ['uFlash', new THREE.Uniform(0)], ['uFade', new THREE.Uniform(1)]]) }) }
  set(k: string, v: number) { this.uniforms.get(k)!.value = v }
}
export function buildPost(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.PerspectiveCamera, sun: THREE.DirectionalLight) {
  const comp = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType, multisampling: 0 })
  const world = new WorldPass(scene, cam); comp.addPass(world)
  const ao = new N8AOPostPass(scene, cam, innerWidth, innerHeight); Object.assign(ao.configuration, { aoRadius: 1.1, distanceFalloff: 1, intensity: 2.6, halfRes: true, gammaCorrection: false, color: new THREE.Color(.01, .012, .03), transparencyAware: false }); ao.setQualityMode('Low'); comp.addPass(ao as unknown as Pass)
  const vol = new VolumetricPass(sun, cam); comp.addPass(vol)
  const bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: .82, luminanceSmoothing: .35, intensity: .62, radius: .72, levels: 7 }), tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }), grade = new Grade()
  const dof = new DepthOfFieldEffect(cam, { focusDistance: 2.9, focusRange: 1.6, bokehScale: 5, resolutionScale: .5 } as never), dofPass = new EffectPass(cam, dof); comp.addPass(dofPass)
  comp.addPass(new EffectPass(cam, new SMAAEffect({ preset: SMAAPreset.HIGH }), bloom, tone, grade)); 
  return { world, comp, dofPass, dof, grade, bloom, ao, vol }
}
