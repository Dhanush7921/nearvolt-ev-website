const NOISE = /* glsl */ `
  float sq(float x){ return x*x; }
  float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
  float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
  float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s; }
`;
const FOG = /* glsl */ `
  uniform float uFog; uniform vec3 uFogCol; uniform vec3 uCam;
  vec3 fogged(vec3 c, vec3 p){ float d=distance(p,uCam); return mix(uFogCol*(.55+.45*exp(-max(p.y,0.)*.03)), c, exp(-pow(d*uFog,1.35))); }
`;
export const QUAD_VERT = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;
export const ACC_FRAG = `uniform sampler2D tMap; uniform float uW; varying vec2 vUv; void main(){ vec4 c=texture2D(tMap,vUv); if(any(isnan(c))||any(isinf(c))) c=vec4(0.); gl_FragColor=min(c,vec4(40.))*uW; }`;

export const SKY_VERT = `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const SKY_FRAG = /* glsl */ `
  varying vec3 vP; ${NOISE}
  void main(){
    vec3 d=normalize(vP); float y=max(d.y,0.);
    vec3 c=mix(vec3(.0095,.0300,.0500),vec3(.0016,.0050,.0125),smoothstep(0.,.42,y));
    c+=vec3(.012,.036,.040)*exp(-y*9.)*(.55+.45*d.x);          // glow of the city
    c+=vec3(.020,.045,.070)*exp(-sq(distance(d,normalize(vec3(-.55,.42,.72)))*2.6)); // moonlit haze
    float cl=fbm(d.xz/(y+.18)*1.5); c+=vec3(.010,.022,.032)*smoothstep(.45,.85,cl)*smoothstep(.02,.25,y);
    gl_FragColor=vec4(c,1.);
  }`;

export const GROUND_VERT = `varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
export const GROUND_FRAG = /* glsl */ `
  uniform sampler2D uRefl; uniform mat4 uReflMat; uniform float uReflK,uHead,uChargerK,uAerial,uTime; uniform vec4 uCar; uniform vec2 uCarDir; uniform vec3 uGlow,uCharger;
  varying vec3 vP; ${NOISE} ${FOG}
  float coast(float z){ return -17.+7.*sin(z*.013+.6)-46.*exp(-sq((z+175.)/46.))+16.*exp(-sq((z+105.)/34.))-9.*exp(-sq((z-150.)/60.)); }
  float band(float x,float a,float b,float w){ return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }
  vec3 lampRow(vec2 p,float x){
    float z=mod(p.y,26.)-13.; vec3 s=vec3(0.);
    for(int i=-1;i<=1;i++){ vec2 d=vec2(p.x-x,z-float(i)*26.); float r2=dot(d,d); s+=vec3(1.,.80,.56)*pow(7.1/sqrt(r2+50.4),4.6); }
    return s;
  }
  void main(){
    vec2 p=vP.xz; float dist=distance(vP,uCam);
    float px=max(length(dFdx(p)),length(dFdy(p)));             // footprint of one pixel: detail fades before it can shimmer
    float det=1.-smoothstep(.02,.12,px); float det2=1.-smoothstep(.15,.9,px);
    float w=max(px*.7,.012);
    float cx=coast(p.y);
    float bay=band(p.x,3.9,9.5,w)*band(p.y,-15.,5.,.02+w)*smoothstep(-15.5,-9.,p.y+ (4.2-p.x)*1.2 + 4.);
    bay=max(bay, band(p.x,3.6,9.5,w)*band(p.y,-9.,5.,w));
    float road=max(band(p.x,-4.1,4.1,w),bay);
    float path=band(p.x,-6.6,6.9,w)*(1.-road);
    float sea=1.-smoothstep(-.6,.6,p.x-cx-.8*(vn(vec2(p.y*.35,uTime*.25))-.5)*det2);
    float sand=(1.-smoothstep(-6.6-w,-6.6+w,p.x))*(1.-sea);
    float n=fbm(p*1.1), g=mix(.5,h21(floor(p*70.)),det*.6);
    vec3 alb=vec3(.030,.044,.040)*(.6+.9*fbm(p*.11))*(1.+1.4*uAerial);                              // open land
    alb=mix(alb,vec3(.115,.105,.085)*(.75+.5*n),sand);
    alb=mix(alb,vec3(.105,.115,.118)*(.8+.3*n),path);
    alb=mix(alb,vec3(.036,.040,.045)*(.7+.5*n)*(.75+.5*g),road);
    // markings
    float edge=band(abs(p.x),3.72,3.84,w)*road*(1.-bay);
    float dash=band(abs(p.x),0.,.07,w)*band(mod(p.y,9.),0.,3.6,w+.02);
    float mk=max(edge,dash)*(1.-smoothstep(.25,.8,px))*(.72+.28*n);
    alb=mix(alb,vec3(.55,.58,.56),mk*.8);
    float joint=(1.-band(mod(p.x+6.6,1.1),.02,1.08,w))*path*det; alb*=1.-.35*joint;
    // light
    vec3 E=vec3(.024,.046,.070);
    vec3 lamps=lampRow(p,4.35)+lampRow(p,-4.35);
    E+=lamps*.62*mix(1.,.8,uAerial);
    vec2 rel=p-uCar.xz; float f=dot(rel,uCarDir), s=dot(rel,vec2(uCarDir.y,-uCarDir.x));
    float ahead=f-2.1;
    if(ahead>0.){ float sp=.75+ahead*.21; float b=(exp(-sq((s-.62)/sp))+exp(-sq((s+.62)/sp)))*smoothstep(0.,2.6,ahead)*exp(-ahead*.105)*.95; E+=vec3(.78,.92,1.)*b*uHead; }
    float back=-f-2.2; if(back>0.) E+=vec3(1.,.07,.04)*.42*exp(-back*.75)*exp(-s*s*.55);
    vec2 cc=p-uCharger.xz; float r2=dot(cc,cc); E+=vec3(.12,1.,.62)*uChargerK*1.3/(1.+r2*.55);
    E+=vec3(.75,1.,.92)*.55/(1.+dot(p-vec2(6.6,.6),p-vec2(6.6,.6))*.16)*bay;
    vec2 hh=p-vec2(11.4,3.6); E+=vec3(1.,.62,.32)*.8/(1.+dot(hh,hh)*.10)*step(p.x,13.);
    // side streets with small warm lights, only readable from the air
    vec2 sg=abs(mod(p-vec2(82.,-6.25)+31.25,62.5)-31.25); float land=smoothstep(12.,30.,p.x);
    float st=1.-smoothstep(.5,2.4,min(sg.x,sg.y)); float along=sg.x<sg.y?p.y:p.x;
    E+=vec3(1.,.70,.42)*st*land*(.12+1.3*pow(.5+.5*cos(along*.42),6.))*uAerial*2.2;
    E+=vec3(.045,.095,.125)*uAerial*(1.-road);
    alb=mix(alb,vec3(.05),st*land);
    vec3 col=alb*E;
    // wet surface: mirrored scene, blurred along the view direction, broken up by the asphalt
    vec3 V=normalize(uCam-vP); float fr=.03+.97*pow(clamp(1.-V.y,1e-4,1.),5.);
    float puddle=smoothstep(.42,.68,fbm(p*.42+3.1));
    float wet=road*mix(.42,1.,puddle)+path*.22+sand*.03;
    if(uReflK>0. && wet>.01){
      vec4 q=uReflMat*vec4(vP,1.); vec2 uv=q.xy/max(q.w,1e-3); // the environment camera also sees ground behind the mirror
      vec2 q1=mat2(.8,.6,-.6,.8)*p; vec2 bump=(vec2(fbm(q1*4.7),fbm(q1*5.3+31.))-.47)*det*mix(.009,.003,puddle);
      float spread=mix(.052,.022,puddle)*(.3+.65*smoothstep(2.,18.,dist));
      vec3 r=vec3(0.); float tw=0.; float j=h21(gl_FragCoord.xy*.37)-.5;
      for(int i=-4;i<=4;i++){ float o=(float(i)+j*.9)/4.; float ww=exp(-o*o*2.2); vec2 u2=uv+bump+vec2(o*spread*.16,o*spread); r+=min(texture2D(uRefl,clamp(u2,.002,.998)).rgb,vec3(6.))*ww; tw+=ww; }
      col+=r/tw*wet*min(fr*2.6+.05,1.)*uReflK;
    }
    // sea: dark water, moon path, a soft line of foam
    float rip=vn(vec2(p.x*.55+uTime*.5,p.y*.16))*.6+vn(p*vec2(1.7,.5)-uTime*.3)*.4;
    vec3 wc=vec3(.0040,.0135,.0230)+vec3(.030,.060,.080)*pow(rip,5.)*det2*(1.-.75*uAerial)+vec3(.02,.05,.07)*fr;
    float foam=exp(-sq((p.x-cx-.7+1.2*vn(vec2(p.y*.22,uTime*.2)))*.9))*.055*(1.-uAerial)+exp(-sq((p.x-cx)/2.4))*.06*uAerial;
    col=mix(col,wc,sea)+vec3(.55,.8,.9)*foam;
    col=fogged(col,vP); if(any(isnan(col))||any(isinf(col))) col=vec3(0.); // one bad pixel would spread through the live reflections
    gl_FragColor=vec4(col,1.);
  }`;

export const CITY_VERT = /* glsl */ `
  attribute float aSeed; varying vec3 vP,vL; flat varying vec3 vN,vS; flat varying float vSeed;
  void main(){ vSeed=aSeed; vS=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vL=position*vS; vN=normal;
    vec4 p=instanceMatrix*vec4(position,1.); vP=p.xyz; gl_Position=projectionMatrix*modelViewMatrix*p; }`;
export const CITY_FRAG = /* glsl */ `
  uniform float uAerial; varying vec3 vP,vL; flat varying vec3 vN,vS; flat varying float vSeed; ${NOISE} ${FOG}
  void main(){
    vec3 c=vec3(.0055,.0125,.0185)*(1.+.8*vSeed);
    c+=vec3(.030,.020,.011)*exp(-vP.y*.32);
    if(vN.y>.5){ c*=1.5; vec2 e=min(vL.xz+vS.xz*.5,vS.xz*.5-vL.xz); c+=vec3(.01,.03,.034)*(1.-smoothstep(0.,.5,min(e.x,e.y))); }
    else {
      vec2 uv=vec2(abs(vN.x)>.5?vL.z:vL.x,vL.y); vec2 cell=vec2(1.7,1.55); vec2 id=floor(uv/cell); vec2 f=fract(uv/cell);
      float px=max(fwidth(uv.x),fwidth(uv.y)); float w=clamp(px*.8,.02,.5);
      float win=smoothstep(.22-w,.22+w,f.x)*(1.-smoothstep(.78-w,.78+w,f.x))*smoothstep(.28-w,.28+w,f.y)*(1.-smoothstep(.76-w,.76+w,f.y));
      float r=h21(id+vSeed*91.+vN.xz*7.); float on=step(.63,r);
      vec3 wc=mix(vec3(1.,.66,.36),vec3(.55,.85,1.),step(.93,r))*(.18+.5*fract(r*17.));
      float far=smoothstep(.35,1.1,px);
      c+=mix(wc*on*win,vec3(.9,.62,.38)*.035,far)*mix(1.,.75,uAerial);
    }
    gl_FragColor=vec4(fogged(c,vP),1.);
  }`;

export const FINAL_FRAG = /* glsl */ `
  uniform sampler2D tMap; uniform float uExp,uAspect,uSeed; varying vec2 vUv;
  float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
  vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
  void main(){
    vec2 c=(vUv-.5)*vec2(min(uAspect,1.6),1.);
    float v=dot(c,c);
    // the deep-navy brand stage behind the logo scenes
    vec3 stage=mix(vec3(.0105,.0300,.0460),vec3(.0016,.0050,.0105),smoothstep(0.,.62,sqrt(v)));
    vec3 col=stage;
    if(uExp>0.){ vec3 s=texture2D(tMap,vUv).rgb*2.35; s=aces(s*(1.-.55*smoothstep(.12,1.0,v))); s=mix(vec3(dot(s,vec3(.2126,.7152,.0722))),s,1.06); col=mix(stage,s,uExp); }
    col=mix(col*12.92,1.055*pow(max(col,vec3(.0031308)),vec3(1./2.4))-.055,step(.0031308,col));
    // dither only: hides 8-bit steps in the dark gradients without visible grain
    float n=h(gl_FragCoord.xy+uSeed*517.)+h(gl_FragCoord.yx+uSeed*911.+71.)-1.;
    gl_FragColor=vec4(col+n*1.1/255.,1.);
  }`;
