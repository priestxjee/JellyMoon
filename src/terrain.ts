import * as THREE from 'three'
import { terrainH, clamp, landDist } from './height'
import { patch } from './materials'
import { MeshoptSimplifier } from 'meshoptimizer'
import { MOBILE } from './device'

export interface Emitter { x: number, y: number, z: number, r: number, c: THREE.Color }
const N = 512, L = 430, A = .165, CZ = -16
const warp = (u: number) => L * (A * u + (1 - A) * u * u * u * u * u)

export async function buildTerrain(tex: (f: string, srgb?: boolean) => THREE.Texture) {
  const V = N + 1, pos = new Float32Array(V * V * 3), nor = new Float32Array(V * V * 3), bake = new Float32Array(V * V * 3), gl = new Float32Array(V * V * 3)
  const ax = new Float32Array(V); for (let i = 0; i < V; i++) ax[i] = warp(i / N * 2 - 1)
  const H = new Float32Array(V * V)
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) H[i + j * V] = terrainH(ax[i], ax[j] + CZ)
  const at = (i: number, j: number) => H[clamp(i, 0, N) + clamp(j, 0, N) * V]
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = i + j * V, h = H[k]
    pos[k * 3] = ax[i]; pos[k * 3 + 1] = h; pos[k * 3 + 2] = ax[j] + CZ
    const i0 = Math.max(0, i - 1), i1 = Math.min(N, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(N, j + 1)
    const dx = (at(i1, j) - at(i0, j)) / (ax[i1] - ax[i0]), dz = (at(i, j1) - at(i, j0)) / (ax[j1] - ax[j0]), l = Math.hypot(dx, 1, dz)
    nor[k * 3] = -dx / l; nor[k * 3 + 1] = 1 / l; nor[k * 3 + 2] = -dz / l
    // Horizont-AO in 8 Richtungen, zwei Reichweiten
    let o = 0
    for (let q = 0; q < 8; q++) { const cx = Math.round(Math.cos(q * .785) * 1.4), cz = Math.round(Math.sin(q * .785) * 1.4); let m = 0
      for (const s of [2, 5, 11, 22]) { const ii = clamp(i + cx * s, 0, N), jj = clamp(j + cz * s, 0, N), d = Math.hypot(ax[ii] - ax[i], ax[jj] - ax[j]) || 1; m = Math.max(m, (H[ii + jj * V] - h) / d) }
      o += m / Math.sqrt(1 + m * m) }
    bake[k * 3] = clamp(1 - o / 8 * 1.15, .08, 1)
    bake[k * 3 + 1] = landDist(ax[i], ax[j] + CZ)
  }
  const mat = patch(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, envMapIntensity: .9 }), {
    key: 'terrain', uniforms: {
      tD: { value: tex('ground/moon_dusted_05_diff.jpg', true) }, tDn: { value: tex('ground/moon_dusted_05_nor.jpg') }, tDh: { value: tex('ground/moon_dusted_05_disp.jpg') },
      tR: { value: tex('ground/moon_01_diff.jpg', true) }, tRn: { value: tex('ground/moon_01_nor.jpg') },
      tC: { value: tex('ground/dark_rock_diff.jpg', true) }, tCn: { value: tex('ground/dark_rock_nor.jpg') }, tCh: { value: tex('ground/dark_rock_disp.jpg') },
    },
    vHead: 'attribute vec3 glow;', vMain: 'vGl=glow;',
    fHead: `uniform sampler2D tD,tDn,tDh,tR,tRn,tC,tCn,tCh;vec3 gN;float gR;float gH;float gCl;
      vec3 cr2(vec2 p){vec2 i=floor(p),f=p-i;float a=9.,b=9.;vec2 id=i;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y);vec2 r=g+.12+.76*texelFetch(tRnd,ivec3(ivec2(i+g)&63,7),0).gb-f;float d=dot(r,r);if(d<a){b=a;a=d;id=i+g;}else if(d<b)b=d;}return vec3(sqrt(b)-sqrt(a),texelFetch(tRnd,ivec3(ivec2(id)&63,11),0).rg);}
      float gCk,gCw;
      vec3 un(vec4 t){return t.xyz*2.-1.;}`,
    color: `
      vec3 gn=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));float dist=length(cameraPosition-vWP);
      vec2 uv=vWP.xz;
      float n1=fb(vec3(uv*.11,3.)),n2=fb(vec3(uv*.55,8.));
      // Parallaxe: echte Tiefe im Staubboden nahe der Kamera
      vec3 vv=normalize(cameraPosition-vWP);float pf=smoothstep(11.,4.,dist)*smoothstep(.55,.85,gn.y);
      float pre=1.-gn.y+.22*(n2-.5);vec2 ud=uv*.36,gx=dFdx(ud),gy=dFdy(ud);
      vec3 cg=vec3(.3),ng=vec3(0.,0.,1.),cd=vec3(.3);float hd=.5,kr=0.;
      if(pre<.54){
      if(pf>.01){vec2 st=vv.xz/max(vv.y,.28)*.050*pf;vec2 dl=st/8.;vec2 p=ud;float h=1.-textureGrad(tDh,p,gx,gy).r;float cur=0.;for(int i=0;i<8;i++){if(cur>=h)break;p-=dl;h=1.-textureGrad(tDh,p,gx,gy).r;cur+=.125;}ud=p;}
      const mat2 RT=mat2(.8,.6,-.6,.8);vec2 ur=RT*uv*.19,rx=RT*gx*.528,ry=RT*gy*.528;
      hd=textureGrad(tDh,ud,gx,gy).r;cd=textureGrad(tD,ud,gx,gy).rgb;vec3 nd=un(textureGrad(tDn,ud,gx,gy));
      vec3 cr=textureGrad(tR,ur,rx,ry).rgb,nr=un(textureGrad(tRn,ur,rx,ry));nr.xy=mat2(.8,-.6,.6,.8)*nr.xy;
      vec3 nb=un(textureGrad(tRn,uv*.043,gx*.12,gy*.12));cd*=.62+.66*textureGrad(tR,uv*.031,gx*.086,gy*.086).g+.12*n1;
      kr=smoothstep(.42,.62,n1+.35*(hd-.5)+.28*(1.-smoothstep(.8,.97,gn.y)));
      cg=mix(cd,cr*1.05,kr);ng=mix(nd,nr*vec3(1.35,1.35,1.),kr);ng.xy+=nb.xy*.55;ng.xy*=mix(1.0,.6,smoothstep(5.,40.,dist));}
      vec3 cc=vec3(.2),wnC=gn;float ch=.5;
      vec3 wpw=vWP+vec3(0.,n1*2.,0.);const float S=.17;vec3 wx=dFdx(vWP)*S,wy=dFdy(vWP)*S;
      if(pre>-.25){vec3 bw=pow(abs(gn),vec3(6.));bw/=bw.x+bw.y+bw.z;cc=vec3(0.);ch=0.;vec3 an=vec3(0.);
        if(bw.x>.04){vec2 q=wpw.zy*S;cc+=bw.x*textureGrad(tC,q,wx.zy,wy.zy).rgb;vec3 t=un(textureGrad(tCn,q,wx.zy,wy.zy));an+=vec3(0.,t.y,t.x*sign(gn.x))*bw.x;ch+=bw.x*textureGrad(tCh,q,wx.zy,wy.zy).r;}
        if(bw.z>.04){vec2 q=wpw.xy*S;cc+=bw.z*textureGrad(tC,q,wx.xy,wy.xy).rgb;vec3 t=un(textureGrad(tCn,q,wx.xy,wy.xy));an+=vec3(t.x*sign(gn.z),t.y,0.)*bw.z;ch+=bw.z*textureGrad(tCh,q,wx.xy,wy.xy).r;}
        if(bw.y>.04){vec2 q=wpw.xz*S;cc+=bw.y*textureGrad(tC,q,wx.xz,wy.xz).rgb;vec3 t=un(textureGrad(tCn,q,wx.xz,wy.xz));an+=vec3(t.x,0.,-t.y)*bw.y;ch+=bw.y*textureGrad(tCh,q,wx.xz,wy.xz).r;}
        wnC=normalize(an*1.6+gn);}
      float steep=pre+.25*(ch-.5);float kc=smoothstep(.27,.40,steep);
      // Basaltplatten: fast überall dunkler Fels, Staub nur in Senken
      float slab=smoothstep(.62,.46,n1+.25*(n2-.5))*(1.-kc);gCl=kc;
      vec2 wv=vec2(n2-.5,vn(vec3(uv*.9,2.))-.5)+(vec2(vn(vec3(uv*4.3,5.)),vn(vec3(uv*4.3,8.)))-.5)*.24+(vec2(vn(vec3(uv*13.,5.)),vn(vec3(uv*13.,8.)))-.5)*.07;vec3 k1=cr2(uv*.62+wv*.55);float wd=.018+.034*n2*n2;float ck=(1.-smoothstep(wd*.35,wd*1.5,k1.x))*slab;float ck2=(1.-smoothstep(.02,.07,cr2(uv*1.9+wv*1.2).x))*slab*.55*smoothstep(.45,.6,n2);
      gCk=max(ck,ck2);{float e=k1.x/wd;float brk=smoothstep(.38,.62,vn(vec3(uv*1.15,4.)));gCw=(exp(-e*e*2.2)*.9+exp(-e*.55)*.10)*slab*smoothstep(.52,.70,vn(vec3(uv*.17,31.)))*brk*(.5+.7*ch);}
      vec3 wnG=normalize(gn+vec3(ng.x,0.,-ng.y)*1.15);
      // Staub sammelt sich auf Felskanten
      float dustTop=smoothstep(.62,.86,wnC.y)*kc;
      gN=normalize(mix(mix(wnG,wnC,slab*.85),wnC,kc));gN=normalize(gN+vec3(k1.y-.5,0.,k1.z-.5)*.16*slab);
      vec3 tintG=mix(vec3(.30,.30,.40),vec3(.27,.23,.36),n1),tintC=vec3(.95,.92,1.20);
      vec3 alb=mix(cg*tintG*.95,cc*tintC*1.25+.012,kc);alb=mix(alb,(cc*tintC*1.15+.010)*(.75+.5*k1.y),slab*.92);alb=mix(alb,cd*tintG*.8,dustTop*.6);alb*=1.-.85*gCk;
      float gl1=dot(alb,vec3(.333));alb=mix(alb,vec3(gl1)*vec3(.80,.88,1.12),.35);
      // mineralische Adern / dunkle Senken
      alb*=mix(1.,.55,smoothstep(.55,.75,n2)*.5*(1.-kc));
      alb*=mix(.55,1.,smoothstep(.15,.6,mix(hd,ch,kc)));
      diffuseColor.rgb*=alb;float wet=smoothstep(.40,.62,vn(vec3(uv*.33,17.))+.2*(n2-.5))*slab;gR=mix(.92-.12*kr,.58+.2*(1.-ch),max(kc,slab));gR=mix(gR,.20+.35*ch,wet*.85);gH=mix(hd,ch,max(kc,slab))*(1.-gCk*.6);`,
    rough: `roughnessFactor=gR;`,
    normal: `normal=normalize((viewMatrix*vec4(gN,0.)).xyz);`,
    emissive: `vec3 gg=vGl*(.55+.45*clamp(gN.y,0.,1.))+dynGlow(vWP,gN,.15);totalEmissiveRadiance+=diffuseColor.rgb*gg*smoothstep(-.1,.5,gH)*3.0;
      // Licht aus den Rissen + breiter Widerschein auf nassem Fels
      {vec3 vc=mix(vec3(.62,.16,1.),vec3(.10,.80,.90),smoothstep(.42,.58,vn(vec3(uv*.11,9.))));float pu=.75+.25*sin(uTime*1.2+uv.x*.7+uv.y*.5);totalEmissiveRadiance+=vc*gCw*pu*1.25+vec3(.5,.6,.7)*gCw*gCw*.35;
      vec3 rv=reflect(-wV,gN);vec3 sp=dynGlow(vWP+gN*.1,rv,0.)+vGl*.5;totalEmissiveRadiance+=sp*pow(1.-clamp(dot(gN,wV),0.,1.),2.)*(1.-gR)*.35;}
      // Glimmer im Regolith
      {vec3 q=floor(vWP*70.);float r=h13(q);if(r>.992&&dist<16.){vec3 rn=normalize(h33(q+3.)*2.-1.+gN);float s=pow(clamp(dot(rn,normalize(uKey+wV)),0.,1.),60.);totalEmissiveRadiance+=vec3(.7,.85,1.)*s*1.3*smoothstep(16.,6.,dist);}}
      // Abgründe glimmen von unten
      if(vWP.y<-5.){float dp=smoothstep(-5.,-24.,vWP.y)*smoothstep(150.,90.,length(vWP.xz));totalEmissiveRadiance+=diffuseColor.rgb*mix(vec3(.05,.55,.6),vec3(.35,.12,.7),n1)*dp*.9;}`,
    ao: 'vBk.x*mix(.55,1.,smoothstep(.1,.7,gH))',
  })
  // in Kacheln teilen, damit Kamera und Schatten nur Sichtbares zeichnen
  const group = new THREE.Group(), T = 16, S = N / T, tiles: { m: THREE.Mesh, c: THREE.Vector3, r: number, full: THREE.BufferAttribute, low: THREE.BufferAttribute }[] = []; if (MOBILE) await MeshoptSimplifier.ready
  const aP = new THREE.BufferAttribute(pos, 3), aN = new THREE.BufferAttribute(nor, 3), aB = new THREE.BufferAttribute(bake, 3), aG = new THREE.BufferAttribute(gl, 3)
  for (let b = 0; b < T; b++) for (let a = 0; a < T; a++) {
    const idx = new Uint32Array(S * S * 6); let c = 0; const box = new THREE.Box3(), v = new THREE.Vector3()
    for (let j = b * S; j < (b + 1) * S; j++) for (let i = a * S; i < (a + 1) * S; i++) {
      const p = i + j * V, q = p + 1, r = p + V, s = r + 1; box.expandByPoint(v.fromArray(pos, p * 3)); box.expandByPoint(v.fromArray(pos, s * 3))
      if (Math.abs(H[p] - H[s]) < Math.abs(H[q] - H[r])) { idx[c++] = p; idx[c++] = r; idx[c++] = s; idx[c++] = p; idx[c++] = s; idx[c++] = q } else { idx[c++] = p; idx[c++] = r; idx[c++] = q; idx[c++] = q; idx[c++] = r; idx[c++] = s }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', aP); g.setAttribute('normal', aN); g.setAttribute('bake', aB); g.setAttribute('glow', aG)
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere())
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.castShadow = box.min.x < 75 && box.max.x > -75 && box.min.z < 75 && box.max.z > -110; group.add(m)
    if (MOBILE) { const [lo] = MeshoptSimplifier.simplify(idx, pos, 3, 900, 1, ['LockBorder']); tiles.push({ m, c: g.boundingSphere!.center, r: g.boundingSphere!.radius, full: g.index!, low: new THREE.BufferAttribute(new Uint32Array(lo), 1) }) }
  }
  /** Handy: nur der Boden in der Nähe ist voll aufgelöst */
  const lod = (cam: THREE.Vector3) => { for (const t of tiles) { const i = t.c.distanceTo(cam) - t.r < 7 ? t.full : t.low; if (t.m.geometry.index !== i) t.m.geometry.setIndex(i) } }
  /** Pflanzenlicht fest in die Vertices backen: beliebig viele Lampen, keine Laufzeitkosten */
  const bakeGlow = (em: Emitter[]) => {
    for (const e of em) for (let j = 0; j < V; j++) { const dz = ax[j] + CZ - e.z; if (Math.abs(dz) > e.r) continue
      for (let i = 0; i < V; i++) { const dx = ax[i] - e.x; if (Math.abs(dx) > e.r) continue; const k = i + j * V, dy = H[k] - e.y, q = dx * dx + dy * dy + dz * dz, R = e.r * e.r; if (q > R) continue
        const l = Math.sqrt(q) || 1, nd = Math.max(0, (-(dx * nor[k * 3] + dy * nor[k * 3 + 1] + dz * nor[k * 3 + 2]) / l + .25) / 1.25), f = (1 - q / R) ** 2 / (1 + q * 1.5) * nd
        gl[k * 3] += e.c.r * f; gl[k * 3 + 1] += e.c.g * f; gl[k * 3 + 2] += e.c.b * f } }
    aG.needsUpdate = true
  }
  return { group, bakeGlow, lod }
}
