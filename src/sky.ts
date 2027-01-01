import { MOBILE } from './device'
import * as THREE from 'three'
import { NOISE, KEY_DIR, KEY_COL, U, RAND } from './materials'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'

/** Gasriese mit Ringen – einmalig in eine 2K-Textur gerechnet */
function planetTexture(r: THREE.WebGLRenderer) {
  const rt = new THREE.WebGLRenderTarget(MOBILE ? 1024 : 2048, MOBILE ? 1024 : 2048, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4 })
  const q = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tRnd: RAND, uL: { value: new THREE.Vector3(-.80, .34, .10).normalize() } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec2 vUv;uniform vec3 uL;${NOISE}
    float fb6(vec3 p){float s=0.,a=.5;for(int i=0;i<7;i++){s+=a*vn(p);p=p*2.07+vec3(3.1,7.7,1.3);a*=.5;}return s;}
    const float R=.50;
    vec2 ringHit(vec3 o,vec3 d,vec3 n){float t=-dot(o,n)/dot(d,n);return vec2(t,length(o+d*t));}
    float ringD(float r){float x=(r-.66)/(.98-.66);if(x<0.||x>1.)return 0.;float a=.55+.45*vn(vec3(r*90.,1.,1.));a*=.35+.65*vn(vec3(r*26.,4.,1.));a*=smoothstep(0.,.05,x)*smoothstep(1.,.93,x);a*=1.-.92*smoothstep(.018,.0,abs(x-.62));a*=1.-.6*smoothstep(.01,.0,abs(x-.3));return a*.85;}
    void main(){vec2 p=vUv*2.-1.;vec3 n=normalize(vec3(-.43,.86,.27));vec3 col=vec3(0);float al=0.;
      float rr=length(p);vec3 rd=vec3(0,0,-1);
      if(rr<R){vec3 s=vec3(p,sqrt(R*R-rr*rr))/R;
        vec3 t1=normalize(cross(n,vec3(0,0,1))),t2=cross(n,t1);vec3 q=vec3(dot(s,t1),dot(s,n),dot(s,t2));
        vec3 w=q*vec3(1.6,7.5,1.6);float wa=fb6(q*vec3(3.,6.,3.)+2.);float wb=fb6(q*vec3(5.,11.,5.)+wa*2.2);
        float lat=q.y*6.5+(wa-.5)*.9+(wb-.5)*.55;float b1=.5+.5*sin(lat*2.1),b2=.5+.5*sin(lat*5.3+1.);float fine=fb6(vec3(q.x*4.,q.y*34.,q.z*4.)+wb*2.);
        vec3 c=mix(vec3(.16,.20,.42),vec3(.62,.52,.66),b1);c=mix(c,vec3(.86,.70,.60),b2*b1*.65);c=mix(c,vec3(.20,.42,.52),smoothstep(.55,.9,abs(q.y))*.8);c*=.62+.8*fine;
        vec3 sp=normalize(vec3(-.25,-.30,.9));float st=length((s-sp)*vec3(1.,1.9,1.));c=mix(c,vec3(.80,.42,.34)*(.7+.6*fb6(q*14.)),smoothstep(.24,.12,st+.05*wb)*.75);
        float nl=dot(s,uL);float day=smoothstep(-.10,.55,nl);
        vec3 o=s*R;vec2 rh=ringHit(o,uL,n);float sh=rh.x>0.?ringD(rh.y):0.;
        col=c*day*(1.-.75*sh)*vec3(.56,.62,.78);
        float lim=pow(1.-s.z,2.6);col+=vec3(.25,.55,1.)*lim*smoothstep(-.35,.5,nl)*1.2;col+=vec3(.9,.35,.25)*smoothstep(.22,.0,abs(nl-.02))*day*.12;col+=c*vec3(.016,.020,.040);
        al=smoothstep(R,R-.0022,rr);col*=al;}
      else{float g=exp(-(rr-R)*30.);col+=vec3(.20,.45,1.)*g*.45*smoothstep(-.25,.7,dot(normalize(vec3(p,0.)),uL));}
      vec2 h=ringHit(vec3(p,2.),rd,n);vec3 hp=vec3(p,2.)+rd*h.x;float d=ringD(h.y);
      bool front=rr>=R||hp.z>sqrt(max(0.,R*R-rr*rr));
      if(front&&d>0.){float b=dot(hp,uL);float pd=length(hp-uL*b);float sh=(b<0.)?smoothstep(R*.96,R*1.03,pd):1.;vec3 rc=mix(vec3(.58,.56,.66),vec3(.85,.72,.62),vn(vec3(h.y*40.,2.,2.)))*(.05+.52*sh);col=mix(col,rc,d);al=max(al,d);}
      gl_FragColor=vec4(col,al);}`,
  }))
  r.setRenderTarget(rt); q.render(r); r.setRenderTarget(null); return rt.texture
}
function nebulaTexture(r: THREE.WebGLRenderer, hdr: THREE.Texture) {
  const rt = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, wrapS: THREE.RepeatWrapping })
  const q = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tRnd: RAND, tH: { value: hdr } }, vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: `varying vec2 vUv;uniform sampler2D tH;${NOISE}
    float fb7(vec3 p){float s=0.,a=.5;for(int i=0;i<7;i++){s+=a*vn(p);p=p*2.07+vec3(3.1,7.7,1.3);a*=.5;}return s;}
    void main(){float a=(vUv.x-.5)*6.28318,b=(vUv.y-.5)*3.14159;vec3 d=vec3(cos(b)*sin(a),sin(b),-cos(b)*cos(a));
      vec3 ax=normalize(vec3(.55,.62,.30));float bd=dot(d,ax);float w=fb7(d*2.3+1.);float w2=fb7(d*5.1+w*2.4);
      float band=exp(-pow((bd+(w-.5)*.5)*2.9,2.));float dust=smoothstep(.42,.66,fb7(d*4.2+w2*1.6+9.));
      vec3 c=mix(vec3(.010,.014,.040),vec3(.022,.026,.066),smoothstep(.5,-.05,d.y));
      c+=band*w2*w2*mix(vec3(.10,.13,.34),vec3(.34,.16,.36),smoothstep(.35,.65,w))*.95*(1.-.78*dust);
      c+=band*band*vec3(.16,.13,.15)*smoothstep(.45,.8,w2)*(1.-dust);
      c+=vec3(.03,.11,.13)*pow(smoothstep(.45,.8,fb7(d*1.7+20.)),2.)*.8;
      float cl=fb7(vec3(d.x*2.6,d.y*7.5,d.z*2.6)+w2*.7+30.);float hz=smoothstep(.62,.05,abs(d.y-.10));c+=mix(vec3(.05,.045,.16),vec3(.17,.06,.22),smoothstep(-.6,.6,d.x+.5*(w-.5)))*smoothstep(.46,.74,cl)*hz*1.05;
      gl_FragColor=vec4(c,1.);}`,
  }))
  r.setRenderTarget(rt); q.render(r); r.setRenderTarget(null); return rt.texture
}
export const PLANET_DIR = new THREE.Vector3(.20, .30, -1).normalize()
export function buildSky(r: THREE.WebGLRenderer, hdr: THREE.DataTexture, scene: THREE.Scene) {
  const g = new THREE.Group(), neb = nebulaTexture(r, hdr), plt = planetTexture(r)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { tRnd: RAND, tN: { value: neb }, uTime: U.uTime, uKey: U.uKey },
    vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vD;uniform sampler2D tN;uniform float uTime;uniform vec3 uKey;${NOISE}
      vec3 stars(vec3 d,float s,float th,float sz){vec3 p=d*s,i=floor(p);vec3 c=vec3(0);vec3 h=h33(i);if(h.x>th){vec3 o=i+.25+.5*h33(i+7.);float l=length(cross(d,normalize(o)))*s;float m=pow((h.x-th)/(1.-th),3.);float tw=.82+.18*sin(uTime*(1.+3.*h.y)+h.z*40.);c=mix(vec3(1.,.72,.5),vec3(.6,.78,1.),h.y)*(exp(-l*l/(sz*sz))*(.35+5.*m))*tw;}return c;}
      void main(){vec3 d=normalize(vD);vec2 uv=vec2(atan(d.x,-d.z)/6.28318+.5,asin(d.y)/3.14159+.5);
        vec3 c=textureGrad(tN,uv,vec2(.0003,0.),vec2(0.,.0003)).rgb;float dn=dot(c,vec3(.4));
        c+=stars(d,95.,.90,.045)*.8+stars(d,210.,.93-.6*dn,.085)*.42+stars(d,38.,.965,.022)*1.6;
        float s=dot(d,uKey);c+=vec3(.45,.60,1.)*(pow(max(s,0.),9.)*.10+pow(max(s,0.),90.)*.22);
        gl_FragColor=vec4(c,1.);}`,
  }))
  dome.renderOrder = -10; dome.frustumCulled = false
  const planet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
    transparent: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { t: { value: plt } },
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 vUv;uniform sampler2D t;void main(){gl_FragColor=texture2D(t,vUv);}',
  }))
  planet.position.copy(PLANET_DIR).multiplyScalar(1200); planet.scale.setScalar(1350); planet.lookAt(0, 0, 0); planet.renderOrder = -9; planet.frustumCulled = false
  // zweiter, kleiner Mond
  const moon = new THREE.Mesh(new THREE.SphereGeometry(26, 48, 32), new THREE.ShaderMaterial({
    depthWrite: false, uniforms: { tRnd: RAND, uKey: { value: new THREE.Vector3(-.8, .3, .35).normalize() } }, vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vP;uniform vec3 uKey;${NOISE}void main(){float n=fb(vP*4.),c=cell(vP*5.).x;float l=smoothstep(-.03,.5,dot(vP,uKey)+(n-.5)*.15);gl_FragColor=vec4(vec3(.62,.60,.66)*(.35+.8*n)*(.6+.6*smoothstep(.1,.4,c))*l*.9,1.);}`,
  }))
  moon.position.set(-620, 620, -950); moon.renderOrder = -9; moon.frustumCulled = false
  g.add(dome, planet, moon); scene.add(g)

  // Umgebungslicht: HDRI + Himmel + weiche Lichtflächen wie am Filmset
  const env = new THREE.Scene()
  const hs = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { t: { value: hdr }, n: { value: neb }, uKey: U.uKey }, vertexShader: 'varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `varying vec3 vD;uniform sampler2D t,n;uniform vec3 uKey;void main(){vec3 d=normalize(vD);vec2 uv=vec2(atan(d.z,d.x)/6.28318+.5,asin(d.y)/3.14159+.5);vec3 h=min(textureLod(t,uv,0.).rgb,vec3(6.));vec2 u2=vec2(atan(d.x,-d.z)/6.28318+.5,uv.y);
      vec3 c=h*vec3(.72,.80,1.0)*.50+textureLod(n,u2,0.).rgb*1.4;c=mix(vec3(.018,.024,.045),c,smoothstep(-.12,.05,d.y));
      c+=vec3(.7,.85,1.)*(pow(max(dot(d,uKey),0.),40.)*7.+pow(max(dot(d,uKey),0.),5.)*.35);
      c+=vec3(.25,.75,.8)*pow(max(dot(d,normalize(vec3(.9,.15,.5))),0.),14.)*.55+vec3(.55,.28,.9)*pow(max(dot(d,normalize(vec3(-.6,.2,.9))),0.),12.)*.45;
      gl_FragColor=vec4(c,1.);}`,
  }))
  const pc = planet.clone(); env.add(hs, pc)
  const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(env, .01, 1, 2000).texture; pm.dispose()

  const sun = new THREE.DirectionalLight(KEY_COL, 3.4); sun.castShadow = true
  sun.shadow.mapSize.setScalar(MOBILE ? 2048 : 4096); const c = sun.shadow.camera; c.left = -46; c.right = 46; c.top = 46; c.bottom = -46; c.near = 1; c.far = 260; sun.shadow.bias = -.0006; sun.shadow.normalBias = .035; sun.shadow.radius = 2.2
  sun.layers.enableAll(); scene.add(sun, sun.target)
  const fill = new THREE.HemisphereLight(0x6a78b0, 0x2a2440, .36); fill.layers.enableAll(); scene.add(fill)
  return { group: g, sun, follow(cam: THREE.Vector3, p: THREE.Vector3) {
    g.position.copy(cam)
    const s = 92 / 4096 * 8; const t = sun.target.position.set(Math.round(p.x / s) * s * .6, 0, Math.round((p.z - 8) / s) * s); sun.position.copy(KEY_DIR).multiplyScalar(130).add(t)
  } }
}
