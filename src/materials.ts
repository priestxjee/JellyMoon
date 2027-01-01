import * as THREE from 'three'

/** Richtung ZUM Hauptlicht (ferner Stern hinter dem Planeten, links) */
export const KEY_DIR = new THREE.Vector3(-.66, .50, -.56).normalize()
export const KEY_COL = new THREE.Color(.90, .95, 1.0)
export const GLOWS = 14
export const U = {
  uTime: { value: 0 },
  uKey: { value: KEY_DIR }, uKeyCol: { value: KEY_COL },
  uPlayer: { value: new THREE.Vector3() },
  /** dynamische Leuchtquellen: xyz + Reichweite, Farbe*Intensität */
  uGlowP: { value: Array.from({ length: GLOWS }, () => new THREE.Vector4(0, -999, 0, 1)) },
  uGlowC: { value: Array.from({ length: GLOWS }, () => new THREE.Vector3()) },
}
/** 64³ Zufallswerte: Value-Noise kostet damit nur EINEN Texturzugriff statt acht Hashes */
function randTex() {
  const n = 64, d = new Uint8Array(n ** 3 * 4); let s = 12345; for (let i = 0; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s >>> 24 }
  const t = new THREE.Data3DTexture(d, n, n, n); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t
}
export const RAND = { value: randTex() }
/** Bild der undurchsichtigen Welt (halbe Auflösung, Mipmaps) für die Gel-Brechung */
export const SCENE = { value: null as THREE.Texture | null }
export const NOISE = /* glsl */`
precision highp sampler3D;uniform sampler3D tRnd;
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){return texelFetch(tRnd,ivec3(p)&63,0).gba;}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(tRnd,(i+f+.5)/64.,0.).r;}
float fb(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
vec2 cell(vec3 p){vec3 i=floor(p),f=fract(p);float a=9.,b=9.;for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 g=vec3(x,y,z);vec3 r=g+h33(i+g)-f;float d=dot(r,r);if(d<a){b=a;a=d;}else if(d<b)b=d;}return sqrt(vec2(a,b));}
`
const COMMON = /* glsl */`
uniform float uTime;uniform vec3 uKey,uKeyCol,uPlayer;uniform vec4 uGlowP[${GLOWS}];uniform vec3 uGlowC[${GLOWS}];
varying vec3 vWP,vRest,vBk;varying vec3 vGl;
`
const DYN = /* glsl */`
vec3 dynGlow(vec3 wp,vec3 wn,float wrap){vec3 s=vec3(0);for(int i=0;i<${GLOWS};i++){vec3 d=uGlowP[i].xyz-wp;float r=uGlowP[i].w,q=dot(d,d);if(q>r*r)continue;float l=sqrt(q);float a=1.-q/(r*r);s+=uGlowC[i]*a*a/(1.+q*1.4)*max(0.,(dot(wn,d/max(l,.01))+wrap)/(1.+wrap));}return s;}
`
export interface Patch {
  key: string; vHead?: string; vMain?: string; fHead?: string; color?: string; rough?: string; normal?: string; emissive?: string; ao?: string
  uniforms?: Record<string, THREE.IUniform>
}
/** Erweitert ein PBR-Material an klar definierten Stellen. */
export function patch<T extends THREE.MeshStandardMaterial>(m: T, p: Patch): T {
  m.customProgramCacheKey = () => p.key
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { tRnd: RAND, tScene: SCENE }, p.uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${COMMON}\nattribute vec3 bake;\n#ifdef USE_INSTANCING\nattribute vec3 iGlow;\n#endif\n${p.vHead ?? ''}`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>\nvRest=position;vBk=bake;vGl=vec3(0);\n#ifdef USE_INSTANCING\nvGl=iGlow;\n#endif\n${p.vMain ?? ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n{vec4 q=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nq=instanceMatrix*q;\n#endif\nvWP=(modelMatrix*q).xyz;}`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMMON}${NOISE}${DYN}${p.fHead ?? ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${p.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${p.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${p.normal ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec3 wN=inverseTransformDirection(normal,viewMatrix);vec3 wV=normalize(cameraPosition-vWP);\n${p.emissive ?? ''}`)
      .replace('#include <aomap_fragment>', p.ao ? `float aoB=${p.ao};reflectedLight.indirectDiffuse*=aoB;reflectedLight.indirectSpecular*=aoB;reflectedLight.directDiffuse*=mix(1.,aoB,.35);\n#ifdef USE_CLEARCOAT\nclearcoatSpecularIndirect*=aoB;\n#endif` : '')
  }
  return m
}

// ---------- Gelee ----------
export const REFRACT = /* glsl */`uniform sampler2D tScene;uniform mat4 projectionMatrix;
vec3 refr(vec3 wp,vec3 n,vec3 v,float ior,float path,float lod){vec3 d=refract(-v,n,1./ior);vec4 q=projectionMatrix*viewMatrix*vec4(wp+d*path,1.);vec2 u=clamp(q.xy/q.w*.5+.5,.002,.998);return min(textureLod(tScene,u,lod).rgb,vec3(8.));}
`
export const GEL_WOBBLE_U = () => ({ uLag: { value: new THREE.Vector3() }, uRip: { value: 0 }, uHurt: { value: 0 } })
const WOBBLE = /* glsl */`uniform vec3 uLag;uniform float uRip;`
const wobbleMain = (w: string) => `{float w=${w};transformed+=uLag*w*w;float ph=position.y*15.-uTime*17.;vec3 rn=normalize(position-vec3(0.,position.y*.9,-.05));
transformed+=rn*sin(ph)*uRip*.030*w;transformed+=rn*(sin(uTime*2.1+position.y*9.+position.x*5.)*.0022)*w;}`

/** Lichtdurchlässiges Gel: echte Brechung (Transmission) + Streuung, Randlicht, Einschlüsse. */
export function gelMaterial(o: { color: number, deep: number, back?: number, atten: number, dist: number, thick: number, wobble?: Record<string, THREE.IUniform>, trans?: number, glow?: number, bubbles?: number, soft?: number, rim?: number, extra?: Partial<Patch>, key: string }) {
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: .16, metalness: 0, ior: 1.38, iridescence: .3, iridescenceIOR: 1.35, clearcoat: 1, clearcoatRoughness: .06, specularIntensity: .9, envMapIntensity: 1.1,
  })
  return patch(m, {
    key: 'gel' + o.key, uniforms: { uA: { value: new THREE.Color(o.color) }, uB: { value: new THREE.Color(o.deep) }, uC: { value: new THREE.Color(o.back ?? o.color) }, uGlowK: { value: o.glow ?? 1 }, uRim: { value: o.rim ?? 1 }, uBub: { value: o.bubbles ?? 34 }, uTr: { value: new THREE.Vector3(o.trans ?? .72, o.thick, o.dist) }, uAt: { value: new THREE.Color(o.atten) }, uHurt: { value: 0 }, ...o.wobble, ...o.extra?.uniforms },
    vHead: WOBBLE + 'varying vec3 vOV,vNr;' + (o.extra?.vHead ?? ''),
    vMain: 'vNr=normal;' + (o.wobble ? wobbleMain((o.soft ?? 1).toFixed(2) + '*(smoothstep(.25,1.05,position.y)+smoothstep(.12,.34,-position.z)*.8)') : '') + (o.extra?.vMain ?? '') + 'vOV=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz-position;',
    fHead: REFRACT + 'varying vec3 vOV,vNr;uniform vec3 uTr,uAt;uniform vec3 uA,uB,uC;uniform float uGlowK,uBub,uHurt,uRim;' + (o.extra?.fHead ?? ''),
    color: `float thk=vBk.y;float bk=smoothstep(.02,-.30,vRest.z);vec3 gc=mix(uA,uC,bk);gc=mix(gc,uB,smoothstep(.35,1.,thk)*.45);gc=mix(gc,uB*.55,vBk.z*.85);
      float mott=fb(vRest*13.);gc*=.80+.36*mott;diffuseColor.rgb*=gc;${o.extra?.color ?? ''}`,
    rough: `roughnessFactor=clamp(roughnessFactor+.10*(fb(vRest*22.)-.5),.05,1.);`,
    normal: `{vec3 q=vRest*26.;float e=.35;float a=vn(q);vec3 g=vec3(vn(q+vec3(e,0,0))-a,vn(q+vec3(0,e,0))-a,vn(q+vec3(0,0,e))-a);normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*.10);}`,
    emissive: `float fr=pow(1.-clamp(dot(wN,wV),0.,1.),3.2);
      vec3 ov=normalize(vOV);float inc=0.,fold=0.;vec3 ri=refract(-ov,normalize(vNr),1./1.36);float us=34./uBub;
      // Blick ins Innere: gefaltete Membranen und feine Kanäle in mehreren Tiefen, wie bei einer Qualle
      for(int L=1;L<6;L++){float dp=(.014+.021*float(L))*us;vec3 p=(vRest+ri*dp)/us;float at=exp(-float(L)*.30)*smoothstep(0.,.25,thk+.12-float(L)*.03);
        float w=vn(p*vec3(9.,5.,9.)+vn(p*16.)*.9+float(L)*.13)-.5;fold+=smoothstep(.060,.0,abs(w))*at*.34;
        float an=atan(p.x,p.z+.02)*13.+vn(p*11.)*3.;fold+=smoothstep(.90,1.,sin(an))*at*.16*smoothstep(.0,.3,thk);}
      for(int L=0;L<2;L++){vec3 p=(vRest+ri*(.018+.030*float(L))*us)*uBub*(1.+.7*float(L))+float(L)*9.;vec3 ci=floor(p);vec3 r=h33(ci);if(r.x>.58){vec3 c=ci+.3+.4*h33(ci+5.);float d=length(p-c),R=.05+.11*r.y;inc+=(smoothstep(R,R*.8,d)*.15+smoothstep(.035,.0,abs(d-R*.86))*.8+smoothstep(.05,.0,length(p-c-vec3(-.4,.5,.3)*R))*1.2)*(1.-.45*float(L));}}
      float back=pow(clamp(dot(-wV,normalize(uKey+wN*.35)),0.,1.),2.6)*(1.-thk*.55);
      float wrap=clamp((dot(wN,uKey)+.55)/1.55,0.,1.);float ao0=vBk.x;
      vec3 sc=diffuseColor.rgb*(wrap*.13*uKeyCol+vec3(.020,.028,.040))*ao0;
      sc+=gc*uKeyCol*back*.85;
      sc+=gc*(dynGlow(vWP,wN,.7)+vGl)*.55;
      float rim=pow(1.-clamp(dot(wN,wV),0.,1.),5.5);float top=.45+.55*clamp(wN.y*.6+dot(wN,uKey)*.5+.4,0.,1.);
      sc+=(mix(gc,vec3(.70,.95,1.),.35)*fr*.22+mix(gc,vec3(.80,1.,1.),.7)*rim*.95)*top*(.3+.7*ao0)*uRim;
      sc+=mix(gc,vec3(.55,.95,1.),.45)*fold*(.16+.55*back+.25*wrap)*(1.-vBk.z*.6);
      // Glimmen von innen: im Kern am stärksten, atmet langsam; bleibt unter der Bloom-Schwelle
      float core=pow(clamp(dot(wN,wV),0.,1.),1.6)*smoothstep(.1,.8,thk);sc+=gc*(.05+.13*core)*uGlowK*(1.-.75*vBk.z)*(.88+.12*sin(uTime*1.4+vRest.y*3.))*(.55+.45*ao0);
      sc+=mix(gc,vec3(.7,.95,1.),.5)*inc*(.22+.5*back+.2*wrap);
      // Brechung: Hintergrund durch das Gel, nach Beer-Lambert eingefärbt
      float pth=uTr.y*(.30+1.0*thk)*(1.-.8*vBk.z*.5);vec3 bg=refr(vWP,wN,wV,1.36,pth,1.2+2.6*thk);vec3 ab=pow(max(uAt,vec3(.001)),vec3(pth/uTr.z));
      float tr=uTr.x*(1.-fr*.55);diffuseColor.rgb*=1.-tr;sc=sc*mix(1.,.80,tr)+bg*ab*tr*.95;
      sc=mix(sc,vec3(1.2,.12,.05)*(.25+fr),uHurt*.65);
      totalEmissiveRadiance+=sc;${o.extra?.emissive ?? ''}`,
    ao: 'mix(.35,1.,vBk.x)',
  })
}

// ---------- Körper: violettes Gel, zu den Füßen hin magenta, mit weichem Schuppenmuster ----------
export function bodyMaterial(wob: Record<string, THREE.IUniform>) {
  const m = gelMaterial({ key: 'body', color: 0x6a3fd0, deep: 0x4a1f9c, atten: 0xa985f4, dist: .62, thick: .30, trans: .82, wobble: wob, glow: 1.5, bubbles: 30, soft: .6, rim: 1.25, extra: {
    color: `float bell=exp(-dot(vRest.xy-vec2(0.,.40),vRest.xy-vec2(0.,.40))*26.)*step(-.14,vRest.z);vec3 b2=mix(vec3(.20,.22,.62),vec3(.50,.20,.72),smoothstep(.62,.36,vRest.y));b2=mix(b2,vec3(.46,.20,.66),smoothstep(.22,.05,vRest.y));b2=mix(b2,vec3(.12,.34,.72),smoothstep(.24,.44,abs(vRest.x)));b2=mix(b2,vec3(.20,.14,.62),smoothstep(.15,.6,-vRest.z));
      vec2 c1=cell(vRest*30.);float limb=clamp(smoothstep(.20,.34,abs(vRest.x))+smoothstep(.26,.12,vRest.y)*step(-.2,vRest.z),0.,1.);float pl=smoothstep(.0,.20,c1.y-c1.x);
      gc=b2*(.78+.4*mott)*mix(1.,.72+.28*pl,limb*.8);diffuseColor.rgb=gc;`,
    emissive: 'totalEmissiveRadiance+=vec3(.50,.10,.85)*bell*.13*(.8+.2*sin(uTime*1.6))*vBk.x;' } })
  m.iridescence = .55; m.iridescenceIOR = 1.35; Object.assign(m, { iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: 420 }); return m
}

// ---------- Pflanzen ----------
export function plantMaterial(o: { stem: number, cap: number, glow: number, power: number, key: string, spot?: boolean }) {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .5, clearcoat: .5, clearcoatRoughness: .25 })
  return patch(m, {
    key: 'plant', uniforms: { uS: { value: new THREE.Color(o.stem) }, uCp: { value: new THREE.Color(o.cap) }, uG: { value: new THREE.Color(o.glow) }, uPw: { value: o.power }, uSpot: { value: o.spot ? 1 : 0 } },
    vMain: `{float w=max(0.,position.y);vec3 o=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz;float ph=o.x*1.7+o.z*2.3;
      vec3 sw=vec3(sin(uTime*.9+ph),0.,cos(uTime*.7+ph*1.3))*.022+vec3(sin(uTime*2.3+ph+position.y*3.))*.006;sw.y=0.;
      vec3 pd=o-uPlayer;float dd=length(pd.xz);float sc=length(instanceMatrix[1].xyz);float pu=smoothstep(1.1,.1,dd)*smoothstep(1.6,.3,sc);mat3 im=mat3(instanceMatrix);sw+=(normalize(vec3(pd.x,0.,pd.z)+1e-4)*pu*.55)*im/(sc*sc)*sc;
      transformed+=sw*w*w;}`,
    fHead: 'uniform vec3 uS,uCp,uG;uniform float uPw,uSpot;',
    color: `float hh=smoothstep(.25,.85,vRest.y);float mt=fb(vRest*11.);vec3 pc=mix(uS,uCp,hh)*(.55+.9*mt);pc*=.75+.5*smoothstep(.35,.65,fb(vRest*vec3(22.,7.,22.)));diffuseColor.rgb=pc;`,
    rough: `roughnessFactor=.38+.4*mt;`,
    normal: `{vec3 q=vRest*vec3(46.,20.,46.);float e=.4;float a=vn(q);vec3 g=vec3(vn(q+vec3(e,0,0))-a,vn(q+vec3(0,e,0))-a,vn(q+vec3(0,0,e))-a);normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*.35);}`,
    emissive: `float fr=pow(1.-clamp(dot(wN,wV),0.,1.),3.);float pul=.78+.22*sin(uTime*1.1+vWP.x*.9+vWP.z*1.1);
      float back=pow(clamp(dot(-wV,normalize(uKey+wN*.3)),0.,1.),2.5)*(1.-vBk.y);
      float vein=.25+.75*smoothstep(.35,.7,vn(vRest*vec3(30.,9.,30.)));float und=smoothstep(.35,-.5,wN.y)+.55*smoothstep(.45,.25,abs(wN.y))*step(vBk.z,.5);float spt=0.;if(uSpot>.5&&wN.y>-.1&&vBk.z<.5&&vRest.y>.25){vec2 cs=cell(vRest*vec3(8.5,6.,8.5)+3.);spt=smoothstep(.34,.25,cs.x+.10*(mt-.5))*smoothstep(-.05,.3,wN.y);}
      totalEmissiveRadiance+=uG*uPw*pul*(vBk.z*vein*(.16+1.25*und)*(.45+.55*clamp(dot(wN,wV),0.,1.))+spt*.55+fr*.22*vBk.x)+pc*(vGl*.7+dynGlow(vWP,wN,.5))+pc*uKeyCol*back*1.5+mix(uG,vec3(.6,.7,1.),.5)*fr*.10*vBk.x;`,
    ao: 'mix(.3,1.,vBk.x)*smoothstep(-.1,.35,vRest.y+.12)',
  })
}

// ---------- Verfolger: nasser Panzer mit glühenden Fugen ----------
export const STALK_U = { uRage: { value: 0 } }
export function stalkerMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: .38, clearcoat: .8, clearcoatRoughness: .2, iridescence: .6, iridescenceIOR: 1.6, envMapIntensity: 1.5 })
  return patch(m, {
    key: 'stalk', uniforms: STALK_U, fHead: 'uniform float uRage;',
    color: `float mt=fb(vRest*6.);vec2 ce=cell(vRest*vec3(9.,9.,6.));float pl=smoothstep(.02,.2,ce.y-ce.x);vec3 pc=mix(vec3(.014,.012,.022),vec3(.075,.045,.07),mt*mt*1.6)*(.5+.5*pl);diffuseColor.rgb=pc;`,
    rough: `roughnessFactor=.28+.45*mt;`,
    normal: `{vec3 q=vRest*24.;float e=.4;float a=fb(q);vec3 g=vec3(fb(q+vec3(e,0,0))-a,fb(q+vec3(0,e,0))-a,fb(q+vec3(0,0,e))-a);normal=normalize(normal-(viewMatrix*vec4(g,0.)).xyz*.55);}`,
    emissive: `float fr=pow(1.-clamp(dot(wN,wV),0.,1.),3.);float cr=smoothstep(.07,.0,ce.y-ce.x)*smoothstep(.35,.75,1.-vBk.x+.3*mt);
      vec3 em=mix(vec3(.9,.30,.06),vec3(1.,.10,.03),uRage);
      totalEmissiveRadiance+=em*(smoothstep(.15,.9,vBk.z)*(3.+4.*uRage)+cr*(.35+1.5*uRage)*(.7+.3*sin(uTime*(3.+6.*uRage)-vRest.z*5.)))+vec3(.10,.14,.26)*fr*.5*vBk.x+pc*dynGlow(vWP,wN,.2)*3.;`,
    ao: 'mix(.2,1.,vBk.x)',
  })
}
