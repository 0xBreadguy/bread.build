var So={none:3,flow:1,orb:2,drift:4,swell:5,caustics:6,contour:7,aurora:8,ripple:9,halo:10,interference:11,mesh:12,cascade:13,constellation:14},Gr=e=>e?`
const float VSCALE=6.;
vec4 decodeFluid(vec4 t){return vec4((t.xy*2.-1.)*VSCALE,t.z,t.w);}
vec4 encodeFluid(vec4 v){return vec4(clamp(v.xy/VSCALE*.5+.5,0.,1.),clamp(v.z,0.,1.),1.);}`:`
vec4 decodeFluid(vec4 t){return t;}
vec4 encodeFluid(vec4 v){return vec4(v.xyz,1.);}`,zr=e=>`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uSource, uFluid;
uniform vec2 uResolution, uCell;
uniform float uCount, uBlend;
const float BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
uniform vec4 uSourceMap;
uniform int uScene;
uniform vec3 uInk, uHighlight;
uniform vec4 uBackground;
uniform float uBrightness, uContrast, uGamma, uInvert, uVignette, uSourceColor;
uniform float uRefraction, uGlow, uTime, uDrift, uFluidOn, uLod, uSaturation, uBackdrop, uShade, uHighlightAuto, uFluidMode;
uniform vec2 uFluidTexel;
uniform int uHoverMode;
uniform vec3 uLight;
uniform vec3 uTrail[12];
uniform float uLightRadius, uLightGain, uClock, uFlicker, uTrailAmount;
uniform sampler2D uTrailMap, uScope;
uniform float uScopeMode;
uniform vec2 uLevels;
uniform int uMark;
uniform float uScale, uClearFeather, uClearShape;
uniform vec4 uClear;
uniform vec4 uPulse[4];
layout(location=0) out vec4 outInk;
layout(location=1) out vec4 outUnder;
${Gr(e)}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
vec3 generated(vec2 uv,float aspect){
  vec2 p=(uv-.5)*vec2(aspect,1.)*uScale;
  if(uScene==1){
    float t=uTime*.08;
    vec2 q=vec2(fbm(p*1.6+t),fbm(p*1.6-t+3.1));
    return vec3(smoothstep(.28,.86,fbm(p*1.8+q*1.6+vec2(t*.6,-t*.4))));
  }
  if(uScene==2){
    float r=.36,d=length(p),a=uTime*.25;
    vec3 l=normalize(vec3(cos(a)*.8,.55,sin(a)*.6+.6));
    if(d<r){
      vec3 n=normalize(vec3(p.x,-p.y,sqrt(r*r-d*d)));
      float diffuse=max(dot(n,l),0.),rim=pow(1.-n.z,2.5);
      float lon=atan(n.x,n.z)+uTime*.35,lat=asin(clamp(n.y,-1.,1.));
      float bands=.5+.25*sin(lat*14.)+.25*sin(lon*6.);
      return vec3(clamp(diffuse*.85+rim*.5+bands*.12,0.,1.));
    }
    return vec3(exp(-pow((d-r)*9.,2.))*.35);
  }
  if(uScene==4){
    // Drift: a few broad lobes that wander slowly. Built for halftone, where large soft shapes read best.
    float t=uTime*.045;
    vec2 q=p*1.15;
    vec2 w=vec2(fbm(q*.7+vec2(t,-t*.7)),fbm(q*.7+vec2(4.3-t*.8,t+1.7)));
    float n=fbm(q+w*1.3+vec2(t*.4,t*.25));
    return vec3(smoothstep(.36,.74,n));
  }
  if(uScene==5){
    // Swell: three crossing swells, the second bent by the first, so crests roll diagonally instead of pooling.
    float t=uTime;
    float s=sin((dot(p,vec2(.94,.33))/.95-t/9.)*6.2831853);
    float c=sin((dot(p,vec2(.6,-.8))/.58-t/13.)*6.2831853+s*.9);
    float k=sin((dot(p,vec2(-.29,.96))/.36+t/17.)*6.2831853);
    return vec3(smoothstep(.3,.9,.5+.5*(s*.5+c*.35+k*.15)));
  }
  // The kit's background scenes. Each starts a little way in, so a reduced-motion still is already composed.
  float t=uTime+40.,px=uCell.y/uResolution.y*uScale;
  if(uScene==6){
    // Caustics: light focused by a moving water surface. Two layers of warped sine waves drift against each other; each draws
    // smooth filaments along its zero line, about a character wide. Where they cross the light lifts a little, never to a blot.
    float tt=t*.12,a=0.,b=0.;
    for(int l=0;l<2;l++){
      float f=float(l),sc=5.4+f*2.4;
      vec2 q=(l==0?p:mat2(.8,-.6,.6,.8)*p)*sc;
      q+=vec2(sin(q.y*.45+tt*(1.+f*.3)),cos(q.x*.4-tt*(.8+f*.4)))*1.3;
      float v=sin(q.x+1.4*sin(q.y*.7+tt))+sin(q.y*1.1+1.2*sin(q.x*.8-tt*1.3))*.9;
      float wv=max(fwidth(v),1e-4);
      float line=(1.-smoothstep(.2,1.5,abs(v)/wv))*(l==0?.78:.62)+exp(-abs(v)/(wv*5.))*.16;
      if(l==0)a=line;else b=line;
    }
    float pulse=.85+.15*sin(tt*3.+p.x*1.7-p.y*1.1);
    float light=max(a,b)+.3*min(a,b);
    return vec3(clamp(light*light*pulse,0.,.78));
  }
  if(uScene==7){
    // Contour: a slow terrain read as survey lines about a character wide at any size; every fifth is an index line.
    float tt=t*.02;
    vec2 q=p*1.15+vec2(tt,-tt*.6);
    float h=noise(q)*.62+noise(q*2.07+3.1)*.27+noise(q*4.3-tt+7.)*.11;
    h+=.08*sin(tt*2.+p.x*.8);
    float k=h*13.,w=max(fwidth(k),1e-4),d=abs(fract(k+.5)-.5)/w;
    float major=mod(floor(k+.5),5.)<.5?1.:0.;
    return vec3((1.-smoothstep(.35,1.25-major*.25,d))*mix(.55,1.,major));
  }
  if(uScene==8){
    // Aurora: three curtains at different distances hang from the top. Far ones sit higher and dimmer; the nearest is tallest
    // and brightest. Each folds slowly and is brightest along its lower hem, fading upward. The rays are set per character
    // column, so the curtains read as vertical strokes at any stage size, from a small card to a phone.
    float tt=t*.05,a=0.,cw=uCell.x/uResolution.x;
    float col=floor(uv.x/cw+.5);
    for(int n=0;n<3;n++){
      float f=float(n),near=f/2.;
      float x=p.x*(1.3-near*.4)+f*3.7;
      float hem=-.28+near*.3+.16*sin(x*1.3+tt*(.9+f*.25)+f*2.)+.045*sin(x*3.4-tt*1.5+f);
      float d=hem-p.y;
      float body=d>0.?exp(-d/(.14+near*.26))*(.45+.55*exp(-d/.03)):exp(-d*d/.0002);
      float fold=.5+.5*sin(x*2.1+tt*.9+f*1.7+.7*sin(x*.8-tt*.6));
      float ray=mix(hash(vec2(col,f*7.1)),noise(vec2(col*.18+f*9.,tt*.7+f)),.55);
      float layer=clamp(body*(.1+.9*fold*fold)*(.2+.8*ray)*(.4+near*.6)*4.2,0.,1.);
      a=1.-(1.-a)*(1.-layer);
    }
    return vec3(smoothstep(.12,.9,a));
  }
  if(uScene==9){
    // Ripple: still water. Drops land here and there, each a few rings that widen and fade; the pointer drops its own.
    float tone=0.,g=.72;
    vec2 q=p/g,id=floor(q);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j),h=vec2(hash(c),hash(c+7.3));
      float period=5.+h.x*5.,age=fract(t*.3/period*4.+h.y);
      vec2 at=(c+.2+.6*h)*g;
      float d=length(p-at),r=age*.62;
      float rings=max(0.,cos((d-r)*34.))*exp(-pow((d-r)/.11,2.));
      tone+=rings*pow(1.-age,1.8)*smoothstep(0.,.06,age)*(.7+.3*h.x);
    }
    return vec3(clamp(tone*1.25,0.,1.));
  }
  if(uScene==10){
    // Halo: a slow breathing corona that frames the content, its rays turning. The ring fits the stage: wide on a desktop
    // hero, tall on a phone, so the whole halo stays on screen; the middle stays empty for a headline.
    vec2 r=vec2(min(.46,aspect*.4),min(.34,.36/max(aspect,.01)*.5+.2));
    vec2 e=p/r;
    float d=length(e),a=atan(e.y,e.x),tt=t*.07,k=min(r.x,r.y);
    float breathe=1.+.04*sin(tt*3.1);
    float rays=.5+.5*noise(vec2(a*3.2+tt,tt*.5))*(.6+.4*noise(vec2(a*7.-tt*1.2,3.+tt*.4)));
    float s=(d-breathe)*k;
    float rim=exp(-pow(s/.03,2.));
    float corona=exp(-max(0.,s)/(.1+.08*rays))*smoothstep(-.04,.015,s)*rays*smoothstep(.36,.12,s);
    return vec3(clamp(rim*(.55+.45*rays)+corona*.85,0.,1.));
  }
  if(uScene==11){
    // Interference: two ring grids from slowly orbiting centres. Where they cross, broad moire bands open and close.
    float tt=t*.05;
    vec2 a=vec2(-.3+.12*sin(tt),.07*cos(tt*1.3)),b=vec2(.3+.1*cos(tt*.8),-.06*sin(tt*1.1));
    float f=6.2831853/max(px*4.6,.004);
    float m=cos(length(p-a)*f)+cos(length(p-b)*f);
    return vec3(smoothstep(.7,2.,m));
  }
  if(uScene==12){
    // Mesh: four soft lights on slow Lissajous paths, a gradient mesh written in characters.
    float tt=t*.07,m=0.;
    for(int n=0;n<4;n++){
      float f=float(n)*1.7;
      vec2 c=vec2(.66*sin(tt*(.7+f*.13)+f),.34*cos(tt*(.9-f*.07)+f*1.3));
      float s=.3+.07*sin(tt+f);
      m+=exp(-dot(p-c,p-c)/(s*s))*(.8-float(n)*.1);
    }
    return vec3(smoothstep(.06,1.1,m));
  }
  if(uScene==13){
    // Cascade: streaks fall in three depths. Far ones are frequent, faint, short and slow; near ones rare, long, bright and
    // quick. Each has a bright head and a tail that fades behind it, and a column can carry two streaks at once.
    float tone=0.,cw=uCell.x/uResolution.x,ch=uCell.y/uResolution.y;
    float col=floor(uv.x/cw+.5);
    for(int n=0;n<3;n++){
      float f=float(n);
      for(int k=0;k<2;k++){
        float seed=f*13.1+float(k)*41.7,h=hash(vec2(col,seed));
        if(h<1.-(.5-f*.15))continue;
        float speed=(.045+f*.07)*(.75+.5*hash(vec2(col,seed+2.)));
        float tail=.12+f*.16,y=fract(t*speed+hash(vec2(col,seed+5.)))*(1.+tail*2.)-tail;
        float d=y-uv.y;
        if(d<0.||d>tail)continue;
        float head=d<ch*1.2?1.:0.;
        tone=max(tone,max(head*(.55+f*.22),pow(1.-d/tail,1.7)*(.28+f*.3)));
      }
    }
    return vec3(clamp(tone,0.,1.));
  }
  if(uScene==14){
    // Constellation: points wander in their own cells; neighbours close enough are linked by fine lines. Each point is a
    // bright core in a soft halo, so it reads at card size as well as full width.
    float g=.23,tt=t*.18;
    vec2 q=p/g,id=floor(q);
    vec2 pts[9];
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
      vec2 c=id+vec2(i,j);
      float h=hash(c),k=hash(c+3.7);
      pts[(j+1)*3+i+1]=c+.5+.36*vec2(sin(tt*(.6+h)+h*6.28),cos(tt*(.5+k)+k*6.28));
    }
    float line=0.,star=0.,lw=max(px/g,.02);
    for(int n=0;n<9;n++){
      vec2 e=q-pts[n];
      float d2=dot(e,e),tw=.8+.2*sin(tt*3.+float(n)*1.7);
      star=max(star,max(exp(-d2/(lw*lw*1.6)),.38*exp(-d2/(lw*lw*7.)))*tw);
      for(int m=n+1;m<9;m++){
        vec2 a=pts[n],ba=pts[m]-a;
        float len=length(ba);
        if(len>1.35)continue;
        float hh=clamp(dot(q-a,ba)/dot(ba,ba),0.,1.);
        float d=length(q-a-ba*hh);
        line=max(line,(1.-smoothstep(lw*.3,lw*.75,d))*smoothstep(1.35,.6,len)*.72);
      }
    }
    return vec3(clamp(max(line,star),0.,1.));
  }
  return vec3(0.);
}
// Hover scope: 1 where the pointer response may act. The map holds the source's soft subject coverage in alpha.
float hoverScope(vec2 uv){
  if(uScopeMode<.5||uScene!=0)return 1.;
  vec2 s=uv*uSourceMap.xy+uSourceMap.zw;
  float c=(s.x<0.||s.y<0.||s.x>1.||s.y>1.)?0.:texture(uScope,s).a;
  return uScopeMode<1.5?c:1.-c;
}
void main(){
  vec2 cell=floor(gl_FragCoord.xy);
  vec2 uv=(cell+.5)*uCell/uResolution;
  float aspect=uResolution.x/uResolution.y;
  float hs=hoverScope(uv);
  vec4 fluid=vec4(0.);
  // lift: signed tone change. The solver's flow brightens one side of each eddy and opens the other into gaps.
  float lift=0.,wake=0.,bend=1.,swirl=0.,speed=0.;
  if(uFluidOn>.5){
    vec4 raw=texture(uFluid,vec2(uv.x,1.-uv.y));
    if(uFluidMode>.5){
      vec2 v=raw.xy*uFluidTexel*vec2(aspect,1.)*hs;
      fluid=vec4(v,0.,1.);
      swirl=clamp(dot(v,vec2(.4,.65))*uGlow*.32,-.65,.65);
      speed=clamp(length(v)*uGlow*.055,0.,.38);
      bend=.4;
    } else {
      fluid=decodeFluid(raw);
      fluid.xyz*=hs;
      wake=clamp(fluid.z*uGlow,0.,1.);
      lift=wake*.55;
    }
  }
  vec2 drift=uDrift*.006*vec2(sin(uv.y*5.3+uTime*.6),cos(uv.x*4.1-uTime*.5));
  vec2 sampleAt=uv-vec2(fluid.x/aspect,-fluid.y)*uRefraction*bend+drift;
  float spot=0.;
  if(uHoverMode==4||uHoverMode==5){
    vec2 d=(uv-uLight.xy)*vec2(aspect,1.);
    float q2=dot(d,d)/(uLightRadius*uLightRadius*2.2);
    // Loupe: flat-topped zoom with a soft rim. Reveal: a soft spot in the source's colours.
    if(uHoverMode==4) sampleAt-=(uv-uLight.xy)*exp(-q2*q2)*.45*uLight.z*min(1.,uLightGain*1.6)*hs;
    else spot=exp(-q2*1.6)*uLight.z*min(1.,uLightGain*1.6)*hs;
  }
  vec3 rgb,glow=vec3(0.);
  if(uScene==0){
    vec2 s=sampleAt*uSourceMap.xy+uSourceMap.zw;
    bool inside=!(s.x<0.||s.y<0.||s.x>1.||s.y>1.);
    rgb=inside?textureLod(uSource,s,uLod).rgb:vec3(0.);
    if(uBackdrop>0.){
      vec2 b=(uv-vec2(fluid.x/aspect,-fluid.y)*uRefraction*bend*.5)*uSourceMap.xy+uSourceMap.zw;
      glow=(b.x<0.||b.y<0.||b.x>1.||b.y>1.)?vec3(0.):textureLod(uSource,b,uLod+3.).rgb*uBackdrop;
    }
  } else rgb=generated(sampleAt,aspect);
  float tone=dot(rgb,vec3(.2126,.7152,.0722));
  tone=clamp((tone-uLevels.x)/max(uLevels.y-uLevels.x,.01),0.,1.);
  tone=clamp((tone-.5)*uContrast+.5+uBrightness,0.,1.);
  tone=pow(tone,1./uGamma);
  if(uInvert>.5)tone=1.-tone;
  float flick=0.,trailFold=0.;
  // Reveal: under the spot the characters take the source's own colour and a little more ink.
  if(spot>0.)lift=spot*.22;
  if(uHoverMode==2){
    // Lantern: a soft light and its fading tail lift the characters they pass. Nothing moves the image.
    vec2 ap=vec2(aspect,1.),d=(uv-uLight.xy)*ap;
    float r2=uLightRadius*uLightRadius,glowL=uLight.z*exp(-dot(d,d)/r2);
    for(int i=0;i<12;i++){vec2 e=(uv-uTrail[i].xy)*ap;glowL+=uTrail[i].z*exp(-dot(e,e)/(r2*.55));}
    glowL=min(glowL,1.)*hs;
    float grain=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    lift=glowL*uLightGain*(.7+.6*grain);
    wake=glowL*.4;
    // A few letters at the light's rim step up the ramp and back, as if being retyped.
    flick=uFlicker*step(.9,fract(grain*13.7+floor(uClock*7.+grain*5.)*.37))*glowL*(1.-glowL)*4.;
  }
  if(uHoverMode==3){
    // Trail: the studio's ink field, as a 16-bit density. Sparse marks fill in, dense marks open up.
    vec4 ink=texture(uTrailMap,uv);
    float density=(ink.r*65280.+ink.g*255.)/65535.*uTrailAmount;
    float t=clamp(density/.38,0.,1.);
    trailFold=t*t*(3.-2.*t)*hs;
  }
  if(uFluidMode>.5&&uHoverMode==1){
    // Dark ground: any motion lights the characters. Lit ground: the flow lights one side of each eddy and opens the other.
    // A little cell-to-cell grain keeps the lit area a shimmer of letters rather than a solid block.
    float grain=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
    lift=mix(abs(swirl)*.5+speed,swirl+speed*.35,smoothstep(.12,.55,tone))*(.65+.7*grain);
    wake=clamp(lift*1.6,0.,1.);
  }
  tone=clamp(tone+lift,0.,1.);
  tone+=(1.-2.*tone)*trailFold;
  // Pulses: rings sent by the interface (field.pulse()), e.g. on a save or a notification.
  for(int i=0;i<4;i++){
    if(uPulse[i].w<=0.)continue;
    float dist=length((uv-uPulse[i].xy)*vec2(aspect,1.)),front=uPulse[i].z*.95;
    float ring=exp(-pow((dist-front)/.1,2.))*uPulse[i].w*exp(-uPulse[i].z*.85);
    tone=clamp(tone+ring*.85,0.,1.);
  }
  tone*=1.-uVignette*smoothstep(.35,1.05,length((uv-.5)*vec2(min(aspect,1.8),1.)*2.));
  if(uClear.z>0.){
    // Clear zone: the field fades out around content so text above it stays readable.
    vec2 half_=uClear.zw*.5*vec2(aspect,1.),q=(uv-uClear.xy-uClear.zw*.5)*vec2(aspect,1.);
    float dz;
    if(uClearShape>.5){vec2 e=abs(q)-half_;dz=length(max(e,0.))+min(max(e.x,e.y),0.);}
    else dz=(length(q/max(half_,vec2(1e-4)))-1.)*min(half_.x,half_.y);
    tone*=smoothstep(0.,uClearFeather,dz);
  }
  // Blend: a shade between two characters takes the upper one in the share of cells a 4x4 Bayer pattern gives it.
  float level=tone*(uCount-1.),upper=fract(level)>=.5?1.:0.;
  if(uBlend>.5&&tone>.02&&tone<.98){
    ivec2 q=ivec2(mod(gl_FragCoord.xy,4.));
    upper=fract(level)>(BAYER[q.y*4+q.x]+.5)/16.?1.:0.;
  }
  float index=min(uCount-1.,floor(level)+upper+(flick>.5&&tone>.02?1.:0.));
  // Landing word mode: encode letter and 24 opacity levels in the cell byte.
  if(uCount==6. || uCount==21. || uCount==22.) {
    index=tone<.035?0.:128.+floor(clamp(tone,0.,.999)*24.)*5.+mod(cell.x,5.);
    if(uCount==21. && tone>=.65) index=6.;
    if(uCount==22. && tone>=.035 && (tone<=.18 || tone>=.7)) index=tone>=.7?6.:7.;
  }
  vec3 hue=rgb/max(max(rgb.r,rgb.g),max(rgb.b,.03));
  hue=mix(vec3(dot(hue,vec3(.2126,.7152,.0722))),hue,uSaturation);
  vec3 ink=mix(uInk*mix(1.,.3+.7*tone,uShade),clamp(hue*(.38+.62*tone),0.,1.),uSourceColor);
  vec3 lifted=uHighlightAuto>.5?ink/max(max(ink.r,ink.g),max(ink.b,.06)):uHighlight;
  ink=mix(ink,lifted,wake*.7);
  if(spot>0.)ink=mix(ink,clamp(rgb/max(max(rgb.r,rgb.g),max(rgb.b,.08))*(.45+.55*tone),0.,1.),spot);
  float underAlpha=max(uBackground.a,min(1.,max(glow.r,max(glow.g,glow.b))));
  vec3 under=min(uBackground.rgb*uBackground.a+glow,vec3(underAlpha));
  // Glyphs keep their atlas index, exact in 8 bits; the other marks keep the tone, and empty where the charset is blank.
  outInk=vec4(ink,uMark==0?index/255.:uMark==1?(tone>.003?tone:0.):index>0.?max(tone,1./255.):0.);
  outUnder=vec4(under,underAlpha);
}`,qr=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uAtlas, uCells, uUnder;
uniform vec2 uResolution, uCell, uPitch;
uniform float uColumns, uDotScale, uSourceColor;
uniform int uMark;
out vec4 outColor;
const float BAYER[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
// The Studio's print defaults: screen angle -35deg, roughness .35, seed 7, registration .2 and its coral second ink.
const vec2 DIR=vec2(.81915,-.57358);
const float ROUGH=.35,SEED=7.;
const vec3 SECOND=vec3(.925,.404,.322);
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
// Coverage of a signed distance given in device pixels.
float cover(float d){return clamp(.5-d,0.,1.);}
float box(vec2 p,vec2 lo,vec2 hi){vec2 a=clamp(p-lo,0.,1.)*clamp(hi-p,0.,1.);return a.x*a.y;}
float disc(vec2 p,vec2 c,float r){return r>.05?cover(length(p-c)-r):0.;}
float ellipse(vec2 p,vec2 c,vec2 r,float a){vec2 d=p-c;d=vec2(cos(a)*d.x+sin(a)*d.y,-sin(a)*d.x+cos(a)*d.y);float k=length(d/r);return cover((k-1.)*min(r.x,r.y));}
// World-anchored parallel cuts across direction d: period and width in cell heights, so lines run on from cell to cell.
float cuts(vec2 w,vec2 d,float period,float width,float px){
  if(width<=0.)return 0.;
  float proj=dot(vec2(-d.y,d.x),w);
  return cover((abs(fract(proj/period+.5)-.5)*period-width*.5)*px);
}
// Lays an ink over what is already down, multiplying where they overlap, as transparent inks do on paper.
void lay(inout vec3 rgb,inout float a,vec3 c,float k){
  float next=a+k*(1.-a);
  rgb=next>0.?(rgb*a*(1.-k)+mix(c,rgb*c,a)*k)/next:c;
  a=next;
}
void main(){
  vec2 frag=vec2(gl_FragCoord.x,uResolution.y-gl_FragCoord.y);
  // The pitch is the atlas cell, or a fractional one under cellFit 'fill', where each glyph sits centred in its stretched cell.
  vec2 cell=floor(frag/uPitch);
  vec4 ink=texelFetch(uCells,ivec2(cell),0),under=texelFetch(uUnder,ivec2(cell),0);
  vec2 local=frag-cell*uPitch;
  float coverage;
  vec3 rgb=ink.rgb;
  if(uMark==0){
    float index=floor(ink.a*255.+.5);
    float wordOpacity=1.;
    if(index>=128.){float packed=index-128.; wordOpacity=(floor(packed/5.)+1.)/24.; index=1.+mod(cell.x,5.);}
    ivec2 tile=ivec2(int(mod(index,uColumns)),int(floor(index/uColumns)));
    vec2 texel=floor(local-floor((uPitch-uCell)*.5));
    coverage=all(greaterThanEqual(texel,vec2(0.)))&&all(lessThan(texel,uCell))?texelFetch(uAtlas,tile*ivec2(uCell)+ivec2(texel),0).a*wordOpacity:0.;
  } else if(uMark==1){
    // Halftone: dot area follows tone, so midtones read true; edges are antialiased to one device pixel.
    float r=sqrt(ink.a)*min(uPitch.x,uPitch.y)*.5*uDotScale;
    coverage=ink.a>.003?clamp(r-length(local-uPitch*.5)+.5,0.,1.):0.;
  } else if(ink.a<=0.){
    coverage=0.;
  } else {
    float tone=ink.a,side=min(uPitch.x,uPitch.y);
    vec2 q=local/uPitch,c=uPitch*.5,p=local+.5;
    // Tiles fade with the tone in one ink, as the Studio's do; in source colour the colour already carries it.
    float fade=uSourceColor>.5?1.:tone,gap=max(.5,uPitch.x*.06),grain=hash(cell+SEED);
    vec2 w=(cell+q)*uPitch/uPitch.y;
    if(uMark==2)coverage=fade;
    else if(uMark==3)coverage=box(p,vec2(0.),uPitch-gap)*fade;
    else if(uMark==4){
      // Lego: a gapped brick, lit from above, with a raised stud ringed by its shadow.
      coverage=box(p,vec2(0.),uPitch-gap)*fade;
      rgb*=1.06-.14*q.y;
      float r=side*.28,d=length(local-c)-r,lit=clamp(dot(c-local,vec2(.6,.8))/r,-1.,1.);
      rgb=mix(rgb,mix(rgb,vec3(1.),.2+.12*lit),cover(d));
      rgb=mix(rgb,rgb*.72,cover(abs(d)-max(.5,side*.04)));
    } else if(uMark==5){
      // Voxel: an isometric cube; top, left and right faces at full, .72 and .42 strength.
      float h=.5*abs(q.x-.5);
      coverage=cover(-min(q.y-h,1.-h-q.y)*uPitch.y)*cover(-min(q.x,1.-q.x)*uPitch.x);
      coverage*=mix(q.x<.5?.72:.42,1.,cover((q.y-(.5-h))*uPitch.y))*fade;
    } else if(uMark==6){
      // Disco: a gapped mirror tile, its upper facet catching light and its lower in shade.
      coverage=box(p,vec2(0.),uPitch-gap)*fade;
      rgb=q.y<.35?mix(rgb,vec3(1.),.1+grain*.25):q.y>.65?rgb*.75:rgb;
    } else if(uMark==7){
      // Dither: an ordered 4x4 Bayer screen at about five dots a cell, lit where the cell's tone passes the threshold.
      ivec2 b=ivec2(mod(floor(frag/max(1.,floor(side/5.))),4.));
      coverage=tone>(BAYER[b.y*4+b.x]+.5)/16.?1.:0.;
    } else if(uMark==8){
      // Hex: a flat-topped hexagon filling the cell.
      vec2 h=abs((local-c)/(uPitch*.49));
      coverage=cover(max(h.y-.866,h.x*.866+h.y*.5-.866)*side*.49)*fade;
    } else if(uMark==9){
      // LED: a round lamp with a soft halo and a specular glint, separated by an unlit matrix.
      float r=side*.39,d=length(local-c);
      coverage=max(cover(d-r),.3*exp(-pow(max(0.,d-r)/(side*.12),2.)))*fade;
      rgb=mix(rgb,vec3(1.),.35*disc(local,uPitch*vec2(.43,.4),side*.11));
    } else if(uMark==10){
      // CMYK: the cell's hue separated into offset cyan, magenta and yellow dots, each sized by its share of the tone. The
      // key screen carries the neutral share in the ink's own lightness, since a light ink on a dark page has no black.
      float top=max(rgb.r,max(rgb.g,rgb.b)),low=min(rgb.r,min(rgb.g,rgb.b));
      vec3 cmy=(top-rgb)/max(top,.001);
      float a=0.;vec3 col=vec3(1.);
      lay(col,a,vec3(top),disc(local,c,side*.48*sqrt(tone*low/max(top,.001))));
      lay(col,a,vec3(0.,1.,1.),disc(local,uPitch*vec2(.36,.36),side*.48*sqrt(tone*cmy.x)));
      lay(col,a,vec3(1.,0.,1.),disc(local,uPitch*vec2(.64,.36),side*.48*sqrt(tone*cmy.y)));
      lay(col,a,vec3(1.,1.,0.),disc(local,uPitch*vec2(.5,.66),side*.48*sqrt(tone*cmy.z)));
      rgb=col;coverage=a;
    } else if(uMark==11||uMark==16){
      // Stipple and pointillism: four jittered marks a cell, their size following the tone.
      coverage=0.;vec3 col=rgb;
      for(int m=0;m<4;m++){
        vec2 o=vec2(float(m%2),float(m/2));
        float j=hash(cell*2.+o+SEED),jy=hash(cell+o*11.+SEED+1.);
        vec2 at=((o+.5)/2.+(vec2(j,jy)-.5)*ROUGH*.28)*uPitch;
        float r=min(min(min(at.x,uPitch.x-at.x),min(at.y,uPitch.y-at.y)),side*min(.245,.21*sqrt(tone)*(1.-ROUGH*j*.35)));
        float k=uMark==11?disc(local,at,r):ellipse(local,at,vec2(r,r*.64),j*3.14159);
        if(uMark==16&&k>coverage)col=uSourceColor>.5?clamp(rgb+(j-.5)*ROUGH*.25*vec3(1.,-.4,-1.),0.,1.):rgb*(1.+(j-.5)*ROUGH*.5);
        coverage=max(coverage,k);
      }
      rgb=col;
    } else if(uMark==12||uMark==13){
      // Engraving and crosshatch: parallel cuts whose weight follows the tone; crossings join only in the darker tones.
      float cv=tone*(1.-ROUGH*grain*.3),px=uPitch.y;
      coverage=cuts(w,DIR,.5,min(.47,.36*cv),px);
      if(uMark==13){
        coverage=max(coverage,cuts(w,vec2(-DIR.y,DIR.x),.5,min(.47,.36*max(0.,cv*1.5-.3)),px)*step(.2,cv));
        coverage=max(coverage,cuts(w,normalize(DIR+vec2(-DIR.y,DIR.x)),.5,min(.47,.36*max(0.,cv*2.-1.2)),px)*step(.6,cv));
      }
    } else if(uMark==14){
      // Woodblock: broad carved bands in five stepped weights, their edges wavering along the grain.
      float cv=ceil(tone*(1.-ROUGH*grain*.3)*5.)/5.,width=min(.94,.72*cv);
      float proj=dot(vec2(-DIR.y,DIR.x),w),line=floor(proj+.5),along=dot(DIR,w);
      float cut=sin(along*5.3+line*1.9+SEED)*.5+sin(along*13.1+line)*.25;
      coverage=cover((abs(proj-line)-width*.5*(1.+ROUGH*cut*.5))*uPitch.y);
    } else if(uMark==15){
      // Risograph: two offset screens, the main ink and the coral second ink, misregistered along the screen angle.
      float split=uSourceColor>.5?clamp(.5+(rgb.r-rgb.b)*.5,0.,1.):.5,r=side*min(.48,.44*sqrt(tone));
      float a=0.;vec3 col=rgb;
      lay(col,a,rgb,disc(local,c,r*sqrt(.35+(1.-split)*.65)));
      lay(col,a,SECOND,disc(local,c+DIR*.2*.38*side,r*sqrt(.3+split*.7)*(1.-ROUGH*hash(cell+SEED+13.)*.3)));
      rgb=col;coverage=a;
    } else coverage=0.;
  }
  outColor=vec4(rgb*coverage+under.rgb*(1.-coverage),coverage+under.a*(1.-coverage));
}`,Le=`#version 300 es
precision highp float;
precision highp sampler2D;
uniform vec2 uTexel;
out vec4 outColor;
vec2 here(){return gl_FragCoord.xy*uTexel;}
`,Fo=Le+`
uniform sampler2D uVelocity;
uniform vec2 uFrom, uTo, uForce;
uniform float uAspect, uRadius;
float segment(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-8),0.,1.);return length(pa-ba*h);}
void main(){
  vec2 uv=here(),scale=vec2(uAspect,1.);
  float d=segment(uv*scale,uFrom*scale,uTo*scale);
  outColor=vec4(texture(uVelocity,uv).xy+uForce*exp(-d*d/(uRadius*uRadius)),0.,1.);
}`,Lo=Le+`
uniform sampler2D uVelocity;
void main(){
  vec2 uv=here();
  float l=texture(uVelocity,uv-vec2(uTexel.x,0.)).y,r=texture(uVelocity,uv+vec2(uTexel.x,0.)).y;
  float t=texture(uVelocity,uv+vec2(0.,uTexel.y)).x,b=texture(uVelocity,uv-vec2(0.,uTexel.y)).x;
  outColor=vec4(.5*(r-l-t+b),0.,0.,1.);
}`,Co=Le+`
uniform sampler2D uVelocity, uCurl;
uniform float uStrength, uDt;
void main(){
  vec2 uv=here();
  float l=texture(uCurl,uv-vec2(uTexel.x,0.)).x,r=texture(uCurl,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uCurl,uv+vec2(0.,uTexel.y)).x,b=texture(uCurl,uv-vec2(0.,uTexel.y)).x,c=texture(uCurl,uv).x;
  vec2 force=.5*vec2(abs(t)-abs(b),abs(r)-abs(l));
  force=force/(length(force)+1e-4)*uStrength*c;
  force.y=-force.y;
  outColor=vec4(clamp(texture(uVelocity,uv).xy+force*uDt,-1000.,1000.),0.,1.);
}`,Po=Le+`
uniform sampler2D uVelocity;
void main(){
  vec2 uv=here(),c=texture(uVelocity,uv).xy;
  float l=texture(uVelocity,uv-vec2(uTexel.x,0.)).x,r=texture(uVelocity,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uVelocity,uv+vec2(0.,uTexel.y)).y,b=texture(uVelocity,uv-vec2(0.,uTexel.y)).y;
  if(uv.x-uTexel.x<0.)l=-c.x;
  if(uv.x+uTexel.x>1.)r=-c.x;
  if(uv.y+uTexel.y>1.)t=-c.y;
  if(uv.y-uTexel.y<0.)b=-c.y;
  outColor=vec4(.5*(r-l+t-b),0.,0.,1.);
}`,_o=Le+`
uniform sampler2D uSource;
uniform float uAmount;
void main(){outColor=vec4(texture(uSource,here()).x*uAmount,0.,0.,1.);}`,Do=Le+`
uniform sampler2D uPressure, uDivergence;
void main(){
  vec2 uv=here();
  float l=texture(uPressure,uv-vec2(uTexel.x,0.)).x,r=texture(uPressure,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uPressure,uv+vec2(0.,uTexel.y)).x,b=texture(uPressure,uv-vec2(0.,uTexel.y)).x;
  outColor=vec4((l+r+b+t-texture(uDivergence,uv).x)*.25,0.,0.,1.);
}`,Io=Le+`
uniform sampler2D uPressure, uVelocity;
void main(){
  vec2 uv=here();
  float l=texture(uPressure,uv-vec2(uTexel.x,0.)).x,r=texture(uPressure,uv+vec2(uTexel.x,0.)).x;
  float t=texture(uPressure,uv+vec2(0.,uTexel.y)).x,b=texture(uPressure,uv-vec2(0.,uTexel.y)).x;
  outColor=vec4(texture(uVelocity,uv).xy-vec2(r-l,t-b),0.,1.);
}`,Uo=Le+`
uniform sampler2D uVelocity;
uniform float uDt, uDissipation;
void main(){
  vec2 uv=here();
  vec2 back=uv-uDt*texture(uVelocity,uv).xy*uTexel;
  outColor=vec4(texture(uVelocity,back).xy/(1.+uDissipation*uDt),0.,1.);
}`,We=new Set,Fe=0,Mn=0,Ar=null,Ue=[],Ve=0,ct=1,Rt=0,Sr=0;function Bo(e){Fe=0,Ve&&e>Ve&&(Ue.push(e-Ve),Ue.length>120&&Ue.shift()),Ve=e,Mn=performance.now();let t=[...We];We.clear();for(let s of t)try{s(e)}catch(a){typeof console<"u"&&console.error(a)}xe?.endFrame(e);let r=performance.now()-Mn;if(Rt=.9*Rt+.1*r,e-Sr>500){Sr=e;let s=Hr(),a=!!xe?.overloaded;(Rt>.5*s||a)&&ct<3?ct++:Rt<.2*s&&!a&&ct>1&&ct--}We.size||(Ve=0)}var Oo=()=>ct;function Ct(e){We.add(e),Fe&&Ar!==requestAnimationFrame&&(Fe=0),Fe||(Ar=requestAnimationFrame,Fe=requestAnimationFrame(Bo))}function Pt(e){We.delete(e),!We.size&&Fe&&(cancelAnimationFrame(Fe),Fe=0,Ve=0)}function Hr(){if(Ue.length<20)return 1e3/60;let e=[...Ue].sort((t,r)=>t-r);return Math.min(1e3/60,Math.max(1e3/360,e[Math.floor(.2*e.length)]))}var ut=new Set,Sn=new Set,Fn=new Set,Ln=new Set,Cn=new Set,xn=!1,Fr=null,At=null,St=null,at=null,Lr=e=>{let t=null;for(let r of ut){if(r.target===window){(!r.near||r.near()||r.inside)&&r.move(e);continue}t??(t=e.composedPath()),t.includes(r.target)?(r.inside=!0,r.move(e)):r.inside&&(r.inside=!1,r.leave())}},Go=()=>{for(let e of ut)e.inside=!1,e.leave()},zo=()=>{for(let e of[...Sn])e()},qo=()=>{for(let e of[...Fn])e()},Cr=()=>{for(let e of[...Ln])e()},Ho=e=>{for(let t of[...Cn])t(e)};function Pr(){let e=ut.size+Sn.size+Fn.size+Ln.size+Cn.size>0;if(typeof document>"u"||(Fr!==document&&(xn=!1,Fr=document,At=St=null,at=null),e===xn))return;xn=e;let t=e?"addEventListener":"removeEventListener";if(typeof window<"u"&&(window[t]?.("pointermove",Lr,{capture:!0,passive:!0}),window[t]?.("pointerdown",Lr,{capture:!0,passive:!0})),document[t]?.("pointerleave",Go),document[t]?.("visibilitychange",zo),(typeof document>"u"?void 0:document.fonts)?.[t]?.("loadingdone",Ho),At??(At=typeof matchMedia=="function"?matchMedia("(prefers-reduced-motion: reduce)"):null),St??(St=typeof matchMedia=="function"?matchMedia("(prefers-color-scheme: dark)"):null),At?.[t]?.("change",qo),St?.[t]?.("change",Cr),e){at??(at=typeof MutationObserver=="function"?new MutationObserver(Cr):null);for(let r of[document.documentElement,document.body])r&&at?.observe(r,{attributes:!0,attributeFilter:["class","data-theme","data-mode","style"]})}else at?.disconnect()}var je=(e,t)=>(e.add(t),Pr(),()=>{e.delete(t)&&Pr()});function No(e){let t=e.target;if(typeof window>"u"||t===window||typeof document>"u")return je(ut,e);let r=t,s=r.getRootNode?.();if(r.ownerDocument===document&&(!s||s===document))return je(ut,e);let a=e.move,o=()=>e.leave();return r.addEventListener("pointermove",a,{passive:!0}),r.addEventListener("pointerdown",a,{passive:!0}),r.addEventListener("pointerleave",o),()=>{r.removeEventListener("pointermove",a),r.removeEventListener("pointerdown",a),r.removeEventListener("pointerleave",o)}}var Xo=e=>je(Sn,e),Vo=e=>je(Fn,e),Nr=e=>je(Ln,e),st=new Map,Xe=null,yn=new Map,Xr=e=>t=>{for(let r of t)for(let s of[...e.get(r.target)??[]])s(r)},Vr=(e,t,r)=>{let s=e.get(t);return s?(s.add(r),!1):(e.set(t,new Set([r])),!0)},Wr=(e,t,r)=>{let s=e.get(t);return!(!s?.delete(r)||s.size)&&(e.delete(t),!0)};function bn(e,t){return typeof ResizeObserver!="function"?()=>{}:(Xe??(Xe=new ResizeObserver(Xr(st))),Vr(st,e,t)?Xe.observe(e):queueMicrotask(()=>{st.get(e)?.has(t)&&t({target:e})}),()=>{Wr(st,e,t)&&Xe?.unobserve(e),st.size||(Xe?.disconnect(),Xe=null)})}var Wo=268435456,Ft=[1,.85,.7,.58,.5],jo=class{constructor(){this.lost=!1,this.level=0,this.programs=new Map,this.atlases=new Map,this.vertex=null,this.vao=null,this.clients=new Set,this.parallel=null,this.timer=null,this.queries=[],this.open=null,this.drew=!1,this.gpuMs=[],this.cpuMs=[],this.changedAt=0,this.lostTimer=0,this.renderer="",this.overloaded=!1,this.onLost=e=>{e.preventDefault(),this.lost=!0,this.reset();for(let t of[...this.clients])t.lost();clearTimeout(this.lostTimer),this.lostTimer=setTimeout(()=>{if(this.lost){this.canvas.removeEventListener?.("webglcontextlost",this.onLost),this.canvas.removeEventListener?.("webglcontextrestored",this.onRestored);try{this.create()}catch{return}this.restored()}},1e3)},this.onRestored=()=>{clearTimeout(this.lostTimer),this.lost=!1,this.restored()},this.idleTimer=0,this.create()}create(){let e=null,t=null,r={alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,preserveDrawingBuffer:!0,powerPreference:"high-performance"};if(typeof document<"u"&&(e=document.createElement("canvas"),t=e.getContext("webgl2",r)),!t&&typeof OffscreenCanvas=="function")try{e=new OffscreenCanvas(1,1),t=e.getContext("webgl2",r)}catch{t=null}if(!t||!e)throw new Error("WebGL2 is not available for the glyph field.");this.canvas=e,this.gl=t,this.lost=!1,e.width=e.height=1,this.parallel=t.getExtension("KHR_parallel_shader_compile"),this.timer=t.getExtension("EXT_disjoint_timer_query_webgl2");let s=t.getExtension("WEBGL_debug_renderer_info");this.renderer=String(t.getParameter(s?s.UNMASKED_RENDERER_WEBGL:t.RENDERER)??""),e.addEventListener?.("webglcontextlost",this.onLost),e.addEventListener?.("webglcontextrestored",this.onRestored);let a=!t.getExtension("EXT_color_buffer_float")&&!t.getExtension("EXT_color_buffer_half_float");this.program(zr(a)),this.program(qr)}restored(){for(let e of[...this.clients])e.restored()}reset(){this.programs.clear(),this.atlases.clear(),this.vertex=null,this.vao=null,this.queries=[],this.open=null,this.gpuMs=[],this.cpuMs=[]}join(e){this.clients.add(e),clearTimeout(this.idleTimer)}leave(e){this.clients.delete(e),this.clients.size?this.fit():(this.lost||(this.canvas.width=this.canvas.height=1,this.level=0),clearTimeout(this.idleTimer),this.idleTimer=setTimeout(()=>{this.clients.size||this.dispose()},3e3))}dispose(){if(clearTimeout(this.lostTimer),this.canvas.removeEventListener?.("webglcontextlost",this.onLost),this.canvas.removeEventListener?.("webglcontextrestored",this.onRestored),!this.lost)try{this.gl.getExtension("WEBGL_lose_context")?.loseContext()}catch{}this.reset(),xe===this&&(xe=null)}program(e){let t=this.programs.get(e);if(t)return t;let r=this.gl,s=(p,d)=>{let v=r.createShader(p);return r.shaderSource(v,d),r.compileShader(v),v};this.vertex??(this.vertex=s(r.VERTEX_SHADER,`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`));let a=r.createProgram(),o=s(r.FRAGMENT_SHADER,e);r.attachShader(a,this.vertex),r.attachShader(a,o),r.linkProgram(a);let f={program:a,locations:null,fragment:o};return this.programs.set(e,f),f}linked(e,t=!1){if(e.locations)return!0;let r=this.gl;if(!t&&this.parallel&&!r.getProgramParameter(e.program,this.parallel.COMPLETION_STATUS_KHR))return!1;if(!r.getProgramParameter(e.program,r.LINK_STATUS)){if(r.isContextLost())return!1;throw new Error(e.fragment&&r.getShaderInfoLog(e.fragment)||r.getProgramInfoLog(e.program)||"Glyph field program failed to link.")}let s={};for(let a=r.getProgramParameter(e.program,r.ACTIVE_UNIFORMS)-1;a>=0;a--){let o=r.getActiveUniform(e.program,a).name.replace(/\[0\]$/,"");s[o]=r.getUniformLocation(e.program,o)}return e.locations=s,!0}get canCompileInParallel(){return!!this.parallel}vertexArray(){return this.vao??(this.vao=this.gl.createVertexArray())}atlas(e,t,r){let s=this.atlases.get(e);if(s)s.refs||(this.atlases.delete(e),this.atlases.set(e,s));else{let a=this.gl,o=a.createTexture();a.bindTexture(a.TEXTURE_2D,o);for(let[f,p]of[[a.TEXTURE_MIN_FILTER,a.NEAREST],[a.TEXTURE_MAG_FILTER,a.NEAREST],[a.TEXTURE_WRAP_S,a.CLAMP_TO_EDGE],[a.TEXTURE_WRAP_T,a.CLAMP_TO_EDGE]])a.texParameteri(a.TEXTURE_2D,f,p);s={key:e,texture:o,refs:0,final:!1,users:new Set,bytes:0},this.atlases.set(e,s),this.paintAtlas(s,t)}return s.refs++,s.users.add(r),s}hasAtlas(e){return this.atlases.has(e)}paintAtlas(e,t){let r=this.gl,{image:s,final:a}=t();r.bindTexture(r.TEXTURE_2D,e.texture),r.pixelStorei(r.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),r.pixelStorei(r.UNPACK_FLIP_Y_WEBGL,!1),r.texImage2D(r.TEXTURE_2D,0,r.RGBA8,r.RGBA,r.UNSIGNED_BYTE,s),e.bytes=s.width*s.height*4,e.final=a;for(let o of[...e.users])o()}releaseAtlas(e,t){e&&e.users.delete(t)&&(--e.refs>0||this.evictAtlases())}evictAtlases(){let e=[...this.atlases.values()].filter(r=>!r.refs),t=e.length-32;for(let r of e){if(t<=0&&!this.overBudget)break;t--,this.atlases.delete(r.key),this.lost||this.gl.deleteTexture(r.texture)}}fit(){if(this.lost)return;let e=1,t=1;for(let a of this.clients){let[o,f]=a.size();e=Math.max(e,o),t=Math.max(t,f)}let r=this.canvas,s=a=>256*Math.ceil(a/256);r.width*r.height>s(e)*s(t)*2&&(r.width=s(e),r.height=s(t))}get bytes(){let e=this.canvas.width*this.canvas.height*4*2;for(let t of this.clients)e+=t.bytes();for(let t of this.atlases.values())e+=t.bytes;return e}get overBudget(){return this.bytes>Wo}get roomy(){return this.bytes<2281701376e-1}begin(e,t){let r=this.canvas;if(r.width<e||r.height<t){let s=a=>256*Math.ceil(a/256);r.width=Math.max(r.width,s(e)),r.height=Math.max(r.height,s(t))}if(!this.drew&&(this.drew=!0,this.timer&&!this.open&&this.queries.length<4)){let s=this.gl.createQuery();s&&(this.gl.beginQuery(this.timer.TIME_ELAPSED_EXT,s),this.open=s)}}present(e,t,r){e.globalCompositeOperation="copy",e.imageSmoothingEnabled=!1,e.drawImage(this.canvas,0,this.canvas.height-r,t,r,0,0,t,r)}endFrame(e){if(this.lost)return void(this.drew=!1);let t=this.gl,r=this.timer;if(this.drew&&(this.cpuMs.push(performance.now()-Mn),this.cpuMs.length>60&&this.cpuMs.shift(),r&&this.open&&(t.endQuery(r.TIME_ELAPSED_EXT),this.queries.push({query:this.open,frame:e}),this.open=null)),this.drew=!1,r){let s=t.getParameter(r.GPU_DISJOINT_EXT);for(;this.queries.length&&t.getQueryParameter(this.queries[0].query,t.QUERY_RESULT_AVAILABLE);){let{query:a}=this.queries.shift();s||(this.gpuMs.push(t.getQueryParameter(a,t.QUERY_RESULT)/1e6),this.gpuMs.length>60&&this.gpuMs.shift()),t.deleteQuery(a)}}this.adapt(e)}adapt(e){let t=Hr(),r=this.gpuMs.length>=5&&Math.min(...this.gpuMs.slice(-5))>1.5*t,s=this.gpuMs.length>=10||r?this.gpuMs:null,a;if(s)a=[...s].sort((f,p)=>f-p)[Math.floor(.75*s.length)]/t;else{if(Ue.length<30||this.cpuMs.length<10)return;let f=Ue.slice(-30).sort((d,v)=>d-v),p=[...this.cpuMs].sort((d,v)=>d-v)[this.cpuMs.length>>1];a=f[Math.floor(.75*f.length)]/t>1.6&&p<.5*t?1:.5}if(this.overloaded=a>.8&&this.atMinimum,e-this.changedAt<(a>.8?800:4e3))return;let o=this.level;if(a>2?o=Ft.length-1:a>.8&&o<Ft.length-1?o++:a<.3&&o>0&&o--,o!==this.level){this.level=o,this.changedAt=e,this.gpuMs=[],this.cpuMs=[];for(let f of[...this.clients])f.rescale()}}get scale(){return Ft[this.level]}get atMinimum(){return this.level===Ft.length-1}},xe=null,_r=!1;function Pn(){if(xe||_r)return xe;try{xe=new jo}catch{_r=!0}return xe}var jr=()=>xe,Yr=new WeakSet,$r=e=>Yr.has(e),Yo=class{constructor(e,t,r){this.previous=null,this.peak=0,this.width=e,this.height=t,this.span=r??Math.min(e,t);let s=e*t;this.pixels=new Uint8Array(4*s),this.signal=new Float32Array(s),this.offsetX=new Float32Array(s),this.offsetY=new Float32Array(s),this.driftX=new Float32Array(s),this.driftY=new Float32Array(s),this.u=new Float32Array(s),this.v=new Float32Array(s),this.ink=new Float32Array(s),this.a=new Float32Array(s),this.b=new Float32Array(s),this.c=new Float32Array(s),this.pressure=new Float32Array(s),this.pressureNext=new Float32Array(s),this.divergence=new Float32Array(s),this.curl=new Float32Array(s)}get active(){return this.peak>2e-4}clear(){for(let e of[this.u,this.v,this.ink,this.a,this.b,this.c,this.pressure,this.pressureNext,this.divergence,this.curl,this.signal,this.pixels,this.offsetX,this.offsetY,this.driftX,this.driftY])e.fill(0);this.previous=null,this.peak=0}leave(){this.previous=null}move(e,t,r,s=performance.now()){if(!Number.isFinite(e+t+r+s))return;e=Math.max(0,Math.min(1,e)),t=Math.max(0,Math.min(1,t)),r=Math.max(.1,Math.min(1,r));let a=this.previous;if(this.previous={x:e,y:t,time:s},!a)return;let o=(e-a.x)*(this.width-1),f=(t-a.y)*(this.height-1),p=Math.hypot(o,f);if(p<.001)return;let d=this.span,v=s>a.time?Math.max(1/240,(s-a.time)/1e3):1/60,h=Math.min(12,p/d/v),x=1-Math.exp(-h/2.2),n=d*(.022+.075*r)*(.65+.95*x),R=Math.min(128,Math.max(1,Math.ceil(p/(.4*n)))),m=p/n*(.32+.22*x)/R,F=o/p,G=f/p,S=-G,N=F,V=p*(2+18*x)/R;for(let w=0;w<R;w++){let A=(w+.5)/R,I=(a.x+(e-a.x)*A)*(this.width-1),Z=(a.y+(t-a.y)*A)*(this.height-1),ee=Math.max(1,Math.floor(I-3*n)),j=Math.min(this.width-2,Math.ceil(I+3*n)),fe=Math.max(1,Math.floor(Z-3*n)),he=Math.min(this.height-2,Math.ceil(Z+3*n));for(let ce=fe;ce<=he;ce++)for(let g=ee;g<=j;g++){let E=((g-I)*F+(ce-Z)*G)/n,X=((g-I)*S+(ce-Z)*N)/n,te=Math.exp(-E*E*.65-X*X*1.7),q=ce*this.width+g;this.ink[q]=1-(1-this.ink[q])*Math.exp(-te*m);let ae=1-X*X*.55,$=E*X*.7;this.u[q]=Math.max(-80,Math.min(80,this.u[q]+(F*ae+S*$)*te*V)),this.v[q]=Math.max(-80,Math.min(80,this.v[q]+(G*ae+N*$)*te*V))}}this.peak=1}read(e,t,r){let s=0|(t=Math.max(.5,Math.min(this.width-1.5,t))),a=0|(r=Math.max(.5,Math.min(this.height-1.5,r))),o=t-s,f=r-a,p=a*this.width+s;return(e[p]*(1-o)+e[p+1]*o)*(1-f)+(e[p+this.width]*(1-o)+e[p+this.width+1]*o)*f}sample(e,t){return this.read(this.signal,e*(this.width-1),t*(this.height-1))}displacement(e,t,r){r[0]=this.read(this.offsetX,e*(this.width-1),t*(this.height-1)),r[1]=this.read(this.offsetY,e*(this.width-1),t*(this.height-1))}step(e){if(!this.active||!Number.isFinite(e))return;let t=Math.max(0,Math.min(.05,e)),r=this.width,s=this.height;for(;t>1e-7;){let a=Math.min(.016666666666666666,t);t-=a;let o=Math.exp(-1.9*a),f=Math.exp(-3.2*a);for(let d=1;d<s-1;d++)for(let v=1;v<r-1;v++){let h=d*r+v,x=Math.max(.5,Math.min(r-1.5,v-this.u[h]*a)),n=Math.max(.5,Math.min(s-1.5,d-this.v[h]*a)),R=0|x,m=0|n,F=x-R,G=n-m,S=m*r+R,N=(1-F)*(1-G),V=F*(1-G),w=(1-F)*G,A=F*G;this.a[h]=(this.u[S]*N+this.u[S+1]*V+this.u[S+r]*w+this.u[S+r+1]*A)*o,this.b[h]=(this.v[S]*N+this.v[S+1]*V+this.v[S+r]*w+this.v[S+r+1]*A)*o,this.c[h]=(this.ink[S]*N+this.ink[S+1]*V+this.ink[S+r]*w+this.ink[S+r+1]*A)*f}[this.u,this.a]=[this.a,this.u],[this.v,this.b]=[this.b,this.v],[this.ink,this.c]=[this.c,this.ink];for(let d=1;d<s-1;d++)for(let v=1;v<r-1;v++){let h=d*r+v;this.curl[h]=.5*(this.v[h+1]-this.v[h-1]-this.u[h+r]+this.u[h-r])}for(let d=1;d<s-1;d++)for(let v=1;v<r-1;v++){let h=d*r+v,x=Math.abs(this.curl[h+1])-Math.abs(this.curl[h-1]),n=Math.abs(this.curl[h+r])-Math.abs(this.curl[h-r]),R=Math.hypot(x,n)+1e-4,m=this.curl[h]*a*10,F=Math.hypot(this.u[h],this.v[h]);this.u[h]+=n/R*m,this.v[h]-=x/R*m;let G=Math.min(1,F/(Math.hypot(this.u[h],this.v[h])+1e-6));this.u[h]*=G,this.v[h]*=G,this.divergence[h]=-.5*(this.u[h+1]-this.u[h-1]+this.v[h+r]-this.v[h-r])}this.pressure.fill(0);for(let d=0;d<4;d++){for(let v=1;v<s-1;v++)for(let h=1;h<r-1;h++){let x=v*r+h;this.pressureNext[x]=.25*(this.divergence[x]+this.pressure[x-1]+this.pressure[x+1]+this.pressure[x-r]+this.pressure[x+r])}[this.pressure,this.pressureNext]=[this.pressureNext,this.pressure]}let p=0;for(let d=1;d<s-1;d++)for(let v=1;v<r-1;v++){let h=d*r+v;this.u[h]=Math.max(-80,Math.min(80,this.u[h]-.5*(this.pressure[h+1]-this.pressure[h-1]))),this.v[h]=Math.max(-80,Math.min(80,this.v[h]-.5*(this.pressure[h+r]-this.pressure[h-r]))),this.driftX[h]+=(3.6*this.u[h]-58*this.offsetX[h]-12*this.driftX[h])*a,this.driftY[h]+=(3.6*this.v[h]-58*this.offsetY[h]-12*this.driftY[h])*a,this.offsetX[h]=Math.max(-2,Math.min(2,this.offsetX[h]+this.driftX[h]*a)),this.offsetY[h]=Math.max(-2,Math.min(2,this.offsetY[h]+this.driftY[h]*a)),this.signal[h]=1-Math.exp(.06*-Math.hypot(this.u[h],this.v[h])-.16*this.ink[h]),p=Math.max(p,this.signal[h])}this.peak=p}if(this.active)for(let a=0;a<this.ink.length;a++){let o=Math.round(65535*Math.min(1,this.signal[a]));this.pixels[4*a]=o>>>8,this.pixels[4*a+1]=255&o,this.pixels[4*a+2]=Math.round(128+63.5*this.offsetX[a]),this.pixels[4*a+3]=Math.round(128+63.5*this.offsetY[a])}else this.clear()}};function Dr(e,t,r,s,a){if(!(a<1))for(let o=0;o<2;o++){for(let f=0;f<s;f++){let p=0,d=f*r;for(let v=-a;v<=a;v++)p+=e[d+Math.max(0,Math.min(r-1,v))];for(let v=0;v<r;v++)t[d+v]=p/(2*a+1),p+=e[d+Math.min(r-1,v+a+1)]-e[d+Math.max(0,v-a)]}for(let f=0;f<r;f++){let p=0;for(let d=-a;d<=a;d++)p+=t[Math.max(0,Math.min(s-1,d))*r+f];for(let d=0;d<s;d++)e[d*r+f]=p/(2*a+1),p+=t[Math.min(s-1,d+a+1)*r+f]-t[Math.max(0,d-a)*r+f]}}}var wn=new Float32Array(0),Lt,$o=["none","flow","orb","drift","swell","caustics","contour","aurora","ripple","halo","interference","mesh","cascade","constellation"],kn=["glyph","dot","pixel","mosaic","lego","voxel","disco","dither","hex","led","cmyk","stipple","engraving","crosshatch","woodblock","risograph","pointillism"],Ko=[{value:"fluid",label:"Fluid",description:"An ink-in-water wake that bends the image and swirls the characters."},{value:"lantern",label:"Lantern",description:"A soft light follows the pointer and lifts the characters it passes, without distortion."},{value:"trail",label:"Trail",description:"The Asciify Trail: in the wake, sparse characters fill in and dense ones open up, then settle. No distortion."},{value:"loupe",label:"Loupe",description:"A glass loupe glides after the pointer and magnifies the characters it covers."},{value:"reveal",label:"Reveal",description:"Under a soft spotlight the characters take the source image's own colours. Best over a photo or video in one ink."},{value:"none",label:"Off",description:"The field stays still under the pointer."}],Qo={radius:.13,strength:.5,trail:.45,follow:12},Jo={strength:.55,radius:.45},ve={radius:.075,force:1,dissipation:1.6,refraction:.03,glow:.55,resolution:128,curl:24},Zo={charset:" .,:-=+*#%@",cellSize:12,cellAspect:1,cellFit:"pixel",font:'ui-monospace, "SF Mono", Menlo, Consolas, monospace',fontWeight:500,glyphScale:.8,mark:"glyph",dotScale:.9,color:"ink",ink:"#f3ba32",highlight:"auto",background:"transparent",brightness:0,contrast:1,gamma:1,invert:!1,levels:"auto",blend:"auto",saturation:1.1,shade:.5,backdrop:0,fit:"cover",focus:{x:.5,y:.5},vignette:0,drift:0,scene:"flow",scale:1,clear:!1,speed:1,hover:"fluid",fluid:ve,lantern:Qo,trail:Jo,scope:"all",maxPixelRatio:2,respectReducedMotion:!0},B=(e,t,r,s)=>typeof e=="number"&&Number.isFinite(e)?Math.min(r,Math.max(t,e)):s,En=(e,t)=>typeof e=="string"&&/^#([\da-f]{3}|[\da-f]{6})$/i.test(e.trim())?e.trim().toLowerCase():t,Ir=/^[\u0020-\u007e\u00a0-\u02ff\u0370-\u0482\u048a-\u052f\u2010-\u20cf\u2100-\u2bff]*$/;function Ye(e){if(!Ir.test(e)&&Lt===void 0){let t=Intl.Segmenter;Lt=t?new t(void 0,{granularity:"grapheme"}):null}return(Lt&&!Ir.test(e)?Array.from(Lt.segment(e),t=>t.segment):Array.from(e)).filter(t=>t!==`
`&&t!=="\r"&&t!=="	").slice(0,256)}function Rn(e={},t=Zo){let r=typeof e.charset=="string"&&Ye(e.charset).length>=2?e.charset:t.charset,s=t.fluid||ve,a=e.fluid===void 0?t.fluid:e.fluid,o=a!==!1&&(()=>{let x=a!==!0&&a?{...s,...a}:s;return{radius:B(x.radius,.005,.5,ve.radius),force:B(x.force,0,8,ve.force),dissipation:B(x.dissipation,.05,20,ve.dissipation),refraction:B(x.refraction,0,.5,ve.refraction),glow:B(x.glow,0,2,ve.glow),resolution:Math.round(B(x.resolution,16,512,ve.resolution)),curl:B(x.curl,0,80,ve.curl)}})(),f=$o.includes(e.scene)?e.scene:t.scene,p=!!e.clear&&typeof e.clear=="object"&&("element"in e.clear||"nodeType"in e.clear),d=e.clear===void 0||p?t.clear:e.clear,v=!!d&&{x:B(d.x,-.5,1.5,.25),y:B(d.y,-.5,1.5,.3),width:B(d.width,0,2,.5),height:B(d.height,0,2,.4),feather:B(d.feather,.005,1,.12),shape:d.shape==="rect"?"rect":"ellipse"};return{charset:r,cellSize:B(e.cellSize,3,96,t.cellSize),cellAspect:B(e.cellAspect,.3,2,t.cellAspect),cellFit:e.cellFit==="fill"||e.cellFit==="pixel"?e.cellFit:t.cellFit,font:typeof e.font=="string"&&e.font.trim()?e.font:t.font,fontWeight:Math.round(B(e.fontWeight,100,900,t.fontWeight)),glyphScale:B(e.glyphScale,.3,1.6,t.glyphScale),mark:kn.includes(e.mark)?e.mark:t.mark,dotScale:B(e.dotScale,.1,1.4,t.dotScale),color:e.color==="source"||e.color==="ink"?e.color:t.color,ink:En(e.ink,t.ink),highlight:e.highlight==="auto"?"auto":En(e.highlight,t.highlight),background:e.background==="transparent"?"transparent":En(e.background,t.background),brightness:B(e.brightness,-1,1,t.brightness),contrast:B(e.contrast,0,4,t.contrast),gamma:B(e.gamma,.2,5,t.gamma),invert:typeof e.invert=="boolean"?e.invert:t.invert,levels:e.levels==="none"||e.levels==="auto"?e.levels:t.levels,blend:e.blend==="auto"||e.blend==="coarse"||e.blend==="on"||e.blend==="off"?e.blend:t.blend,saturation:B(e.saturation,0,3,t.saturation),shade:B(e.shade,0,1,t.shade),backdrop:B(e.backdrop,0,1,t.backdrop),fit:e.fit==="contain"||e.fit==="cover"?e.fit:t.fit,focus:{x:B(e.focus?.x,0,1,t.focus.x),y:B(e.focus?.y,0,1,t.focus.y)},vignette:B(e.vignette,0,1,t.vignette),drift:B(e.drift,0,2,t.drift),scene:f,scale:B(e.scale,.2,6,t.scale),clear:v,speed:B(e.speed,0,5,t.speed),hover:Ko.some(x=>x.value===e.hover)?e.hover:t.hover,fluid:o,lantern:{radius:B(e.lantern?.radius,.02,.6,t.lantern.radius),strength:B(e.lantern?.strength,0,1.5,t.lantern.strength),trail:B(e.lantern?.trail,0,3,t.lantern.trail),follow:B(e.lantern?.follow,1,60,t.lantern.follow)},trail:{strength:B(e.trail?.strength,0,1,t.trail.strength),radius:B(e.trail?.radius,.1,1,t.trail.radius)},scope:e.scope===void 0?t.scope:(h=e.scope,h==="subject"||h==="outside"?h:"all"),maxPixelRatio:B(e.maxPixelRatio,.5,4,t.maxPixelRatio),respectReducedMotion:typeof e.respectReducedMotion=="boolean"?e.respectReducedMotion:t.respectReducedMotion};var h}function Ur(e,t,r,s,a,o={x:.5,y:.5}){if(!(e>0&&t>0&&r>0&&s>0))return{scale:[1,1],offset:[0,0]};let f=e/t,p=r/s,d=p>f,v=a==="cover"?d?[f/p,1]:[1,p/f]:d?[1,p/f]:[f/p,1];return{scale:v,offset:a==="cover"?[(1-v[0])*o.x,(1-v[1])*o.y]:[.5*(1-v[0]),.5*(1-v[1])]}}function An(e,t,r,s){let a=Math.max(2,Math.round(e*r)),o=Math.max(2,Math.round(a*t)),f=Math.min(16,Math.max(1,s)),p=Math.ceil(s/f);return{width:o,height:a,columns:f,rows:p,atlasWidth:f*o,atlasHeight:p*a}}function Tn(e){let t=e.replace("#",""),r=t.length===3?t.split("").map(a=>a+a).join(""):t,s=Number.parseInt(r,16);return Number.isFinite(s)&&r.length===6?[(s>>16&255)/255,(s>>8&255)/255,(255&s)/255]:[0,0,0]}function ei(e){let t=new Uint32Array(256),r=0;for(let f=0;f+3<e.length;f+=4)e[f+3]<8||(t[Math.round(.2126*e[f]+.7152*e[f+1]+.0722*e[f+2])]++,r++);if(!r)return[0,1];let s=f=>{let p=0;for(let d=0;d<256;d++)if(p+=t[d],p>=r*f)return d/255;return 1},a=s(.02),o=s(.98);return o-a<.08?[0,1]:[a,o]}var lt=e=>e.hover!=="fluid"||e.fluid?e.hover:"none";function ti(e,t,r=24,s=.12,a="ellipse"){return e.width>0&&e.height>0&&{x:(t.left-r-e.left)/e.width,y:(t.top-r-e.top)/e.height,width:(t.width+2*r)/e.width,height:(t.height+2*r)/e.height,feather:s,shape:a}}var Ie,ni=/\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i,Br=/swiftshader|llvmpipe|softpipe|software|basic render/i;function Kr(){if(Ie)return Ie;if(typeof document>"u"||globalThis.WebGL2RenderingContext===void 0)return Ie="none";try{let e=Pn();if(e)return Ie=Br.test(e.renderer)?"software":"gpu";let t=document.createElement("canvas").getContext("webgl2");if(!t)return Ie="none";let r=t.getExtension("WEBGL_debug_renderer_info"),s=String(t.getParameter(r?r.UNMASKED_RENDERER_WEBGL:t.RENDERER)??"");return t.getExtension("WEBGL_lose_context")?.loseContext(),Ie=Br.test(s)?"software":"gpu"}catch{return Ie="none"}}var _n=(e,t)=>`${e.fontWeight} ${Math.max(1,t.height*e.glyphScale)}px ${e.font}`,Qr=(e,t)=>`${Ye(e.charset).join("")}\0${_n(e,t)}\0${t.width}x${t.height}x${t.columns}`;function Jr(e,t,r,s){let a=Math.min(globalThis.devicePixelRatio||1,e.maxPixelRatio,Math.sqrt(8294400/Math.max(1,t*r)));return s<1&&a>1?Math.max(1,a*s):a}function Zr(e,t,r){let s=Ye(e.charset),a=document.createElement("canvas");a.width=t.atlasWidth,a.height=t.atlasHeight;let o=a.getContext("2d");o.fillStyle="#fff",o.textAlign="center",o.textBaseline="alphabetic",o.font=_n(e,t);let f=o.measureText("M"),p=f.actualBoundingBoxAscent||t.height*e.glyphScale*.7,d=f.actualBoundingBoxDescent||0,v=(t.height+p-d)/2;s.forEach((n,R)=>{let m=R%t.columns*t.width+t.width/2,F=Math.floor(R/t.columns)*t.height+v,G=o.measureText(n).width;o.save(),o.beginPath(),o.rect(m-t.width/2,F-v,t.width,t.height),o.clip(),o.translate(m,F),G>.96*t.width&&o.scale(.96*t.width/G,1),o.fillText(n,0,0),o.restore()});let h=!0,x=document.fonts;try{h=!x?.check||x.check(o.font,s.join(""))}catch{}return r&&queueMicrotask(()=>{a.width=a.height=1}),{image:a,final:h}}var Or=()=>{};function eo(e,t={}){if(typeof document>"u"||e.ownerDocument!==document)return!1;let r=e.clientWidth,s=e.clientHeight;if(!r||!s)return!1;let a=Pn();if(!a||a.lost)return!1;let{clear:o,source:f,interactionTarget:p,onError:d,label:v,...h}=t,x=Rn(h),n=An(x.cellSize,x.cellAspect,Jr(x,r,s,a.scale),Ye(x.charset).length),R=Qr(x,n);if(a.hasAtlas(R))return!1;try{a.releaseAtlas(a.atlas(R,()=>Zr(x,n,!0),Or),Or)}catch{return!1}return!0}function to(e={}){let t=Kr();return t==="gpu"||t==="software"&&!!e.allowSoftware}function no(e,t={}){let r=i=>typeof HTMLElement<"u"&&i instanceof HTMLElement,s=i=>{let c=i.clear;return r(c)?{element:{element:c},rest:{...i,clear:void 0}}:c&&typeof c=="object"&&r(c.element)?{element:c,rest:{...i,clear:void 0}}:{element:null,rest:i}},a=s(t).element,o=Rn(s(t).rest),f=t.onError,p=e.ownerDocument,d=p&&typeof document<"u"&&p!==document?null:Pn(),v=d?e.getContext("2d",{alpha:!0}):null,h=!(!d||!v),x=h?d.gl:e.getContext("webgl2",{alpha:!0,antialias:!1,depth:!1,stencil:!1,premultipliedAlpha:!0,powerPreference:"high-performance"});if(!x)throw new Error("WebGL2 is not available for the glyph field.");let n=x;h&&(i=>{Yr.add(i)})(e),e.setAttribute("role","img"),e.setAttribute("aria-label",t.label??"ASCII artwork"),e.dataset.renderer="glyph-field";let R=!1,m=h?null:n.getExtension("KHR_parallel_shader_compile"),F,G,S=null,N=null,V=null,w=null,A=null,I=[],Z=[],ee=null,j=!1,fe=null,he=null,ce=[],g=0,E=0,X=1,te=0,q=An(o.cellSize,o.cellAspect,1,2),ae=2,$=0,ue=0,oe=0,C=null,Be=!1,de=null,me=0,we=0,Je=0,mt=null,Ze=0,Xt=0,pt=!0,et=0,tt=[0,1],Wn=-1/0,jn=-1/0,Yn=!1,Mo=(()=>{let i=typeof navigator>"u"?void 0:navigator;return 1e3/(i&&(i.hardwareConcurrency>0&&i.hardwareConcurrency<=2||i.deviceMemory&&i.deviceMemory<=2||i.connection?.saveData)?30:60)-2})(),Ee=!1,Vt=0,$n=0,K=!0,Te=!1,Me=!1,gt=!1,vt=!1,xt=!0,ke=null,Re=null,Wt=1/60,nt=0,Ce=0,pe=[],Oe=new Float32Array(16),jt=()=>{if(!a)return;let{element:i,padding:c=32,feather:u=.16,shape:l="rect"}=a,b=ti(e.getBoundingClientRect(),i.getBoundingClientRect(),c,u,l),T=o.clear;JSON.stringify(T)!==JSON.stringify(b)&&(o={...o,clear:b},K=!0)},Yt=i=>i==="lantern"||i==="loupe"||i==="reveal",Q={target:null,at:null,strength:0,trail:[]},rt=new Float32Array(36),se=null,Ae=null,yt=!1,Kn=()=>{if(!g||!E)return null;let i=g/E,c=Math.round(i>=1?128:128*i),u=Math.round(i>=1?128/i:128);return se&&se.width===c&&se.height===u||(se=new Yo(c,u),Ae||(Ae=ze(n.LINEAR)),n.bindTexture(n.TEXTURE_2D,Ae),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,c,u,0,n.RGBA,n.UNSIGNED_BYTE,se.pixels),yt=!0),se},$t=0,ko=typeof matchMedia=="function"?matchMedia("(prefers-reduced-motion: reduce)"):null,Ge=()=>o.respectReducedMotion&&!!ko?.matches,Kt,Ro=new Promise(i=>{Kt=i}),Pe=!0,ot=i=>f?.(i instanceof Error?i:new Error(String(i))),Qn=(i,c)=>{let u=n.createShader(i);return ce.push(u),n.shaderSource(u,c),n.compileShader(u),u},bt=i=>{if(h)return d.program(i);he??(he=Qn(n.VERTEX_SHADER,`#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`));let c=n.createProgram(),u=Qn(n.FRAGMENT_SHADER,i);return n.attachShader(c,he),n.attachShader(c,u),n.linkProgram(c),{program:c,locations:null,fragment:u}},wt=(i,c=!1)=>{if(i.locations)return!0;if(h)return d.linked(i,c);let{program:u,fragment:l}=i;if(!c&&m&&!n.getProgramParameter(u,m.COMPLETION_STATUS_KHR))return!1;if(!n.getProgramParameter(u,n.LINK_STATUS)){if(n.isContextLost())return!1;throw new Error(n.getShaderInfoLog(l)||n.getProgramInfoLog(u)||"Glyph field program failed to link.")}let b={};for(let T=n.getProgramParameter(u,n.ACTIVE_UNIFORMS)-1;T>=0;T--){let k=n.getActiveUniform(u,T).name.replace(/\[0\]$/,"");b[k]=n.getUniformLocation(u,k)}return i.locations=b,!0},Qt=(i=!1)=>!!S&&!!N&&wt(S,i)&&wt(N,i),ze=i=>{let c=n.createTexture();return n.bindTexture(n.TEXTURE_2D,c),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,i),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,i===n.LINEAR_MIPMAP_LINEAR?n.LINEAR:i),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),c},Jt=()=>{A&&(n.deleteTexture(A.ink),n.deleteTexture(A.under),n.deleteFramebuffer(A.buffer),A=null)},Jn=()=>(function(i,c,u,l,b,T,k){if(i!=="fill"||!(b>0&&T>0))return[k.width,k.height];let y=c*l,H=y*u;return[b/Math.max(1,Math.floor(b/H+1e-6)),T/Math.max(1,Math.floor(T/y+1e-6))]})(o.cellFit,o.cellSize,o.cellAspect,X,g,E,q),Zt=()=>!!o.fluid&&lt(o)==="fluid",en=()=>{ee?.release(),j=!1,I.forEach(i=>n.deleteTexture(i)),Z.forEach(i=>n.deleteFramebuffer(i)),I=[],Z=[]};function Zn(){V&&!h&&n.deleteProgram(V.program),V=bt((i=>`#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D uPrevious;
uniform vec2 uSize;
uniform float uAspect, uDt, uDecay, uEnergyDecay, uRadius, uSplat;
uniform vec2 uFrom, uTo, uForce;
out vec4 outColor;
${Gr(i)}
float segment(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-8),0.,1.);return length(pa-ba*h);}
void main(){
  vec2 uv=gl_FragCoord.xy/uSize;
  vec4 here=decodeFluid(texture(uPrevious,uv));
  vec4 state=decodeFluid(texture(uPrevious,uv-uDt*here.xy*vec2(1./uAspect,1.)));
  state.xy*=exp(-uDt*uDecay);
  state.z*=exp(-uDt*uEnergyDecay);
  if(uSplat>.5){
    vec2 scale=vec2(uAspect,1.);
    float d=segment(uv*scale,uFrom*scale,uTo*scale);
    float g=exp(-d*d/(uRadius*uRadius));
    state.xy+=uForce*g;
    state.z=min(1.,state.z+g*min(1.,length(uForce)*.5+.08));
  }
  float speed=length(state.xy);
  if(speed>5.)state.xy*=5./speed;
  outColor=encodeFluid(state);
}`)(R)),h?ee?.release():ee?.dispose(),ee=R?null:(function(i,c,u){let l={splat:c(Fo),curl:c(Lo),vorticity:c(Co),divergence:c(Po),fade:c(_o),pressure:c(Do),gradient:c(Io),advect:c(Uo)},b=Object.values(l),T=0,k=0,y=[],H=[],P=null,L=null,_=z=>{let D=i.createTexture();i.bindTexture(i.TEXTURE_2D,D),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MIN_FILTER,z),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_MAG_FILTER,z),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_S,i.CLAMP_TO_EDGE),i.texParameteri(i.TEXTURE_2D,i.TEXTURE_WRAP_T,i.CLAMP_TO_EDGE),i.texImage2D(i.TEXTURE_2D,0,i.RGBA16F,T,k,0,i.RGBA,i.HALF_FLOAT,null);let M=i.createFramebuffer();return i.bindFramebuffer(i.FRAMEBUFFER,M),i.framebufferTexture2D(i.FRAMEBUFFER,i.COLOR_ATTACHMENT0,i.TEXTURE_2D,D,0),i.checkFramebufferStatus(i.FRAMEBUFFER)!==i.FRAMEBUFFER_COMPLETE?(i.deleteFramebuffer(M),i.deleteTexture(D),null):(i.viewport(0,0,T,k),i.clearColor(0,0,0,1),i.clear(i.COLOR_BUFFER_BIT),{texture:D,buffer:M})},O=z=>{z&&(i.deleteTexture(z.texture),i.deleteFramebuffer(z.buffer))},Y=()=>{[...y,...H,P,L].forEach(O),y=[],H=[],P=L=null},U=(z,D)=>{let M=z.locations;return i.useProgram(z.program),i.bindFramebuffer(i.FRAMEBUFFER,D.buffer),i.uniform2f(M.uTexel,1/T,1/k),M},W=(z,D,M,le)=>{i.activeTexture(i.TEXTURE0+M),i.bindTexture(i.TEXTURE_2D,le),i.uniform1i(z[D],M)},ne=()=>i.drawArrays(i.TRIANGLES,0,3),ie=z=>{let D=z[0];z[0]=z[1],z[1]=D};return{resize(z,D){Y(),T=z,k=D;let M=[_(i.LINEAR),_(i.LINEAR),_(i.NEAREST),_(i.NEAREST),_(i.NEAREST),_(i.NEAREST)];return i.bindFramebuffer(i.FRAMEBUFFER,null),M.some(le=>!le)?(M.forEach(O),!1):(y=[M[0],M[1]],H=[M[2],M[3]],P=M[4],L=M[5],!0)},ready:()=>b.every(u),step(z,D){if(!y.length||!P||!L)return;let M;i.viewport(0,0,T,k),z&&(M=U(l.splat,y[1]),W(M,"uVelocity",0,y[0].texture),i.uniform2f(M.uFrom,z.from[0],z.from[1]),i.uniform2f(M.uTo,z.to[0],z.to[1]),i.uniform2f(M.uForce,z.force[0],z.force[1]),i.uniform1f(M.uAspect,D.aspect),i.uniform1f(M.uRadius,D.radius),ne(),ie(y)),D.curl>0&&(M=U(l.curl,L),W(M,"uVelocity",0,y[0].texture),ne(),M=U(l.vorticity,y[1]),W(M,"uVelocity",0,y[0].texture),W(M,"uCurl",1,L.texture),i.uniform1f(M.uStrength,D.curl),i.uniform1f(M.uDt,D.dt),ne(),ie(y)),M=U(l.divergence,P),W(M,"uVelocity",0,y[0].texture),ne(),M=U(l.fade,H[1]),W(M,"uSource",0,H[0].texture),i.uniform1f(M.uAmount,.8),ne(),ie(H);for(let le=0;le<20;le++)M=U(l.pressure,H[1]),W(M,"uPressure",0,H[0].texture),W(M,"uDivergence",1,P.texture),ne(),ie(H);M=U(l.gradient,y[1]),W(M,"uPressure",0,H[0].texture),W(M,"uVelocity",1,y[0].texture),ne(),ie(y),M=U(l.advect,y[1]),W(M,"uVelocity",0,y[0].texture),i.uniform1f(M.uDt,D.dt),i.uniform1f(M.uDissipation,D.dissipation),ne(),ie(y),i.bindFramebuffer(i.FRAMEBUFFER,null)},get velocity(){return y[0]?.texture??null},get size(){return[T,k]},release:Y,dispose(){Y(),b.forEach(({program:z})=>i.deleteProgram(z))}}})(n,bt,i=>wt(i))}let er=()=>{en();let i=o.fluid;if(!(i&&Zt()&&g&&E))return;V||Zn();let c=i.resolution,u=g/E;if($=u>=1?c:Math.max(8,Math.round(c*u)),ue=u>=1?Math.max(8,Math.round(c/u)):c,j=!!ee&&ee.resize($,ue),j)return void(oe=0);let l=()=>{en();for(let b=0;b<2;b++){let T=ze(n.LINEAR);n.texImage2D(n.TEXTURE_2D,0,R?n.RGBA8:n.RGBA16F,$,ue,0,n.RGBA,R?n.UNSIGNED_BYTE:n.HALF_FLOAT,null);let k=n.createFramebuffer();n.bindFramebuffer(n.FRAMEBUFFER,k),n.framebufferTexture2D(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,T,0),I.push(T),Z.push(k)}return n.checkFramebufferStatus(n.FRAMEBUFFER)===n.FRAMEBUFFER_COMPLETE};if(!l()){if(R)throw new Error("The glyph field could not allocate its fluid buffers.");R=!0,tr(),Zn(),l()}for(let b of Z)n.bindFramebuffer(n.FRAMEBUFFER,b),n.viewport(0,0,$,ue),n.clearColor(R?.5:0,R?.5:0,0,1),n.clear(n.COLOR_BUFFER_BIT);n.bindFramebuffer(n.FRAMEBUFFER,null),oe=0};function tr(){S&&!h&&n.deleteProgram(S.program),N&&!h&&n.deleteProgram(N.program),Jt(),S=bt(zr(R)),N=bt(qr),(h?d.canCompileInParallel:m)||Qt(!0)}let nr=()=>_n(o,q),tn=()=>{K=!0,J()},rr=()=>Qr(o,q),nn=()=>{if(ae=Ye(o.charset).length,q=An(o.cellSize,o.cellAspect,X,ae),te=X,h){let u=rr();if(w?.key!==u){let l=w;w=d.atlas(u,rn,tn),d.releaseAtlas(l,tn),F=w.texture}return void(K=!0)}let{image:c}=rn();n.bindTexture(n.TEXTURE_2D,F),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,n.RGBA,n.UNSIGNED_BYTE,c),c.width=c.height=1,K=!0};function rn(){return Zr(o,q,h)}let or=typeof document>"u"?void 0:document.fonts,on=()=>{if(!or?.load)return;let i=nr();or.load(i,Ye(o.charset).join("")).then(()=>{if(!Te&&!Me&&nr()===i)return h?void(w&&!w.final&&w.key===rr()&&d.paintAtlas(w,rn)):(nn(),void J())},()=>{})},ir=i=>i.trim().replace(/^["']|["']$/g,"").toLowerCase(),ar=()=>{if(tt=[0,1],C&&o.levels!=="none")try{let i=document.createElement("canvas");i.width=i.height=64;let c=i.getContext("2d",{willReadFrequently:!0});C===mt&&(c.imageSmoothingQuality="medium"),c.drawImage(C,0,0,64,64),tt=ei(c.getImageData(0,0,64,64).data)}catch{tt=[0,1]}},_e=null,Et=null,Tt=!1,an=-1/0,Mt=new Uint8Array(0),De=null,sr=()=>{if(Tt=!1,!C||o.scope==="all")return;let i=me||1,c=we||1,u=Math.max(8,Math.round(i>=c?96:96*i/c)),l=Math.max(8,Math.round(c>=i?96:96*c/i));try{if(De??(De=document.createElement("canvas").getContext("2d",{willReadFrequently:!0})),!De)return;let b=De.canvas;b.width!==u||b.height!==l?(b.width=u,b.height=l):De.clearRect(0,0,u,l),De.drawImage(C,0,0,u,l),Et=(function(T,k,y,H,P){let L=k*y,_=P&&P.width===k&&P.height===y?P:{width:k,height:y,subject:new Float32Array(L),depth:new Float32Array(L),key:"none"},{subject:O,depth:Y}=_,U=0;for(let D=0;D<L;D++)T[4*D+3]<250&&U++;let W=D=>(.2126*T[4*D]+.7152*T[4*D+1]+.0722*T[4*D+2])/255,ne="none",ie=0;if(U>.01*L)ne="alpha";else{let D=0,M=0,le=0,Se=Math.max(1,Math.round(.03*Math.min(k,y)));for(let ge=0;ge<y;ge++)for(let it=0;it<k;it++){if(it>=Se&&ge>=Se&&it<k-Se&&ge<y-Se)continue;let vn=W(ge*k+it);D+=vn,M+=vn*vn,le++}ie=D/Math.max(1,le),Math.sqrt(Math.max(0,M/Math.max(1,le)-ie*ie))<.07&&(ne="ground")}for(let D=0;D<L;D++){let M=T[4*D+3]/255,le=W(D),Se=1;if(ne==="alpha")Se=M;else if(ne==="ground"){let ge=Math.max(0,Math.min(1,(Math.abs(le-ie)-.035)/.12));Se=ge*ge*(3-2*ge)}O[D]=1*Se,Y[D]=le*M}_.key=ne,wn.length<L&&(wn=new Float32Array(L));let z=wn;return Dr(O,z,k,y,Math.max(1,Math.round(.02*Math.min(k,y)))),Dr(Y,z,k,y,Math.max(1,Math.round(.035*Math.min(k,y)))),_})(De.getImageData(0,0,u,l).data,u,l,0,Et)}catch{return}if(Et.key!=="none"){Mt.length!==u*l*4&&(Mt=new Uint8Array(u*l*4));for(let b=0;b<u*l;b++)Mt[4*b+3]=Math.round(255*Et.subject[b]);_e??(_e=ze(n.LINEAR)),n.bindTexture(n.TEXTURE_2D,_e),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,u,l,0,n.RGBA,n.UNSIGNED_BYTE,Mt),Tt=!0}},sn=()=>{if(!C)return;let i=performance.now();C instanceof HTMLVideoElement&&!(i-Wn>1500)||(ar(),Wn=i),C instanceof HTMLVideoElement&&!(i-an>160)||(sr(),an=i),n.bindTexture(n.TEXTURE_2D,G),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1);try{n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,n.RGBA,n.UNSIGNED_BYTE,C),n.generateMipmap(n.TEXTURE_2D);let c=C;Xt=(c.videoWidth||c.naturalWidth||c.width)*(c.videoHeight||c.naturalHeight||c.height)*4*4/3}catch(c){ot(c)}},lr=()=>{R=!n.getExtension("EXT_color_buffer_float")&&!n.getExtension("EXT_color_buffer_half_float"),tr(),fe=h?d.vertexArray():n.createVertexArray(),h||(F=ze(n.NEAREST)),G=ze(n.LINEAR_MIPMAP_LINEAR),n.bindTexture(n.TEXTURE_2D,G),n.texImage2D(n.TEXTURE_2D,0,n.RGBA8,1,1,0,n.RGBA,n.UNSIGNED_BYTE,new Uint8Array([0,0,0,255])),n.generateMipmap(n.TEXTURE_2D),g=E=0,te=0,qe(),on(),C&&sn()};function qe(){let i=e.clientWidth||e.clientHeight?{width:e.clientWidth,height:e.clientHeight}:e.getBoundingClientRect();Yn=!i.width||!i.height;let c=Jr(o,i.width,i.height,h?d.scale:1),u=Math.max(1,Math.round(i.width*c)),l=Math.max(1,Math.round(i.height*c));if(u===g&&l===E&&c===X)return!1;let b=!g||Math.abs(u/l-g/E)>.01;return X=c,g=u,E=l,e.width=g,e.height=E,te!==X&&nn(),(b||Zt()&&!I.length&&!j)&&er(),K=!0,!0}let cr=null,ur=[0,0,0],hr=[1,1,1],fr=[0,0,0,0],He=Ur(1,1,1,1,"cover"),dr=null,mr=0,pr=0,gr=0,vr=0,xr=()=>{cr!==o&&(cr=o,ur=Tn(o.ink),hr=Tn(o.highlight==="auto"?"#ffffff":o.highlight),fr=o.background==="transparent"?[0,0,0,0]:[...Tn(o.background),1]),dr===o&&mr===g&&pr===E&&gr===me&&vr===we||(dr=o,mr=g,pr=E,gr=me,vr=we,He=Ur(g,E,me||1,we||1,o.fit,o.focus)),h&&d.begin(g,E);let i=o.fluid,c=C&&Ze?q.height/E*Ze*He.scale[1]:1,u=(()=>{let[O,Y]=Jn(),U=Math.ceil(g/O-1e-4),W=Math.ceil(E/Y-1e-4);if(A&&A.columns===U&&A.rows===W)return A;Jt();let ne=()=>{let M=ze(n.NEAREST);return n.texStorage2D(n.TEXTURE_2D,1,R?n.RGBA8:n.RGBA16F,U,W),M},ie=ne(),z=ne(),D=n.createFramebuffer();return n.bindFramebuffer(n.FRAMEBUFFER,D),n.framebufferTexture2D(n.FRAMEBUFFER,n.COLOR_ATTACHMENT0,n.TEXTURE_2D,ie,0),n.framebufferTexture2D(n.FRAMEBUFFER,n.COLOR_ATTACHMENT1,n.TEXTURE_2D,z,0),n.drawBuffers([n.COLOR_ATTACHMENT0,n.COLOR_ATTACHMENT1]),A={ink:ie,under:z,buffer:D,columns:U,rows:W}})(),l=S.locations,b=N.locations,T=lt(o),k=!Ge();n.bindFramebuffer(n.FRAMEBUFFER,u.buffer),n.viewport(0,0,u.columns,u.rows),n.useProgram(S.program),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,G),n.uniform1i(l.uSource,0),n.activeTexture(n.TEXTURE2),n.bindTexture(n.TEXTURE_2D,(j?ee?.velocity:I[oe])??G),n.uniform1i(l.uFluid,2),n.activeTexture(n.TEXTURE3),n.bindTexture(n.TEXTURE_2D,Ae??G),n.uniform1i(l.uTrailMap,3),n.activeTexture(n.TEXTURE6),n.bindTexture(n.TEXTURE_2D,_e??G),n.uniform1i(l.uScope,6),n.uniform1f(l.uScopeMode,Tt&&o.scope!=="all"?o.scope==="subject"?1:2:0),n.uniform1f(l.uFluidMode,j?1:0),n.uniform1i(l.uHoverMode,T==="fluid"?1:T==="lantern"?2:T==="trail"&&yt?3:T==="loupe"?4:T==="reveal"?5:0),n.uniform1f(l.uTrailAmount,o.trail.strength),n.uniform3f(l.uLight,Q.at?.[0]??-1,Q.at?.[1]??-1,Yt(T)?Q.strength:0),n.uniform3fv(l.uTrail,rt),n.uniform1f(l.uLightRadius,o.lantern.radius),n.uniform1f(l.uLightGain,o.lantern.strength),n.uniform1f(l.uClock,performance.now()/1e3),n.uniform1f(l.uFlicker,k?1:0),n.uniform2f(l.uFluidTexel,1/Math.max(1,$),1/Math.max(1,ue)),n.uniform2f(l.uResolution,g,E);let[y,H]=Jn();var P;n.uniform2f(l.uCell,y,H),n.uniform1f(l.uCount,ae),n.uniform1f(l.uBlend,o.blend==="on"||ae<=9&&(o.blend==="coarse"||o.blend==="auto"&&Be)?1:0),n.uniform4f(l.uSourceMap,He.scale[0],He.scale[1],He.offset[0],He.offset[1]),n.uniform1i(l.uScene,C?0:(P=o.scene,So[P]??3)),n.uniform1i(l.uMark,kn.indexOf(o.mark)),n.uniform1f(l.uScale,o.scale);let L=o.clear;n.uniform4f(l.uClear,L?L.x:0,L?L.y:0,L?L.width:0,L?L.height:0),n.uniform1f(l.uClearFeather,L?L.feather:.1),n.uniform1f(l.uClearShape,L&&L.shape==="rect"?1:0);let _=performance.now();Oe.fill(0);for(let O=0;O<pe.length;O++){let Y=pe[O],U=4*O;Oe[U]=Y.x,Oe[U+1]=Y.y,Oe[U+2]=(_-Y.born)/1e3,Oe[U+3]=Y.strength}n.uniform4fv(l.uPulse,Oe),n.uniform3fv(l.uInk,ur),n.uniform3fv(l.uHighlight,hr),n.uniform1f(l.uHighlightAuto,o.highlight==="auto"?1:0),n.uniform4fv(l.uBackground,fr),n.uniform1f(l.uBrightness,o.brightness),n.uniform1f(l.uContrast,o.contrast),n.uniform1f(l.uGamma,o.gamma),n.uniform1f(l.uInvert,o.invert?1:0),n.uniform1f(l.uVignette,o.vignette),n.uniform1f(l.uSourceColor,o.color==="source"?1:0),n.uniform1f(l.uRefraction,i?i.refraction*(k?1:.25):0),n.uniform1f(l.uGlow,i?i.glow:0),n.uniform1f(l.uTime,$n),n.uniform1f(l.uDrift,k?o.drift:0),n.uniform1f(l.uFluidOn,i&&T==="fluid"&&(I.length||j)?1:0),n.uniform1f(l.uLod,Math.max(0,Math.log2(Math.max(1,c))-.5)),n.uniform1f(l.uSaturation,o.saturation),n.uniform1f(l.uShade,o.shade),n.uniform1f(l.uBackdrop,C?o.backdrop:0),n.uniform2f(l.uLevels,C&&o.levels==="auto"?tt[0]:0,C&&o.levels==="auto"?tt[1]:1),n.bindVertexArray(fe),n.drawArrays(n.TRIANGLES,0,3),n.bindFramebuffer(n.FRAMEBUFFER,null),n.viewport(0,0,g,E),n.useProgram(N.program),n.activeTexture(n.TEXTURE1),n.bindTexture(n.TEXTURE_2D,F),n.uniform1i(b.uAtlas,1),n.activeTexture(n.TEXTURE4),n.bindTexture(n.TEXTURE_2D,u.ink),n.uniform1i(b.uCells,4),n.activeTexture(n.TEXTURE5),n.bindTexture(n.TEXTURE_2D,u.under),n.uniform1i(b.uUnder,5),n.uniform2f(b.uResolution,g,E),n.uniform2f(b.uCell,q.width,q.height),n.uniform2f(b.uPitch,y,H),n.uniform1f(b.uColumns,q.columns),n.uniform1f(b.uDotScale,o.dotScale),n.uniform1i(b.uMark,kn.indexOf(o.mark)),n.uniform1f(b.uSourceColor,o.color==="source"?1:0),n.drawArrays(n.TRIANGLES,0,3),h&&d.present(v,g,E)},yr=()=>!Te&&!Me&&!gt&&!Yn&&(xt||Pe)&&!(typeof document<"u"&&document.hidden),kt=i=>{if(Ee=!1,!yr())return;let c=(i-Vt)/1e3,u=Math.min(1/30,Math.max(1/480,c));Vt=i,Wt=.9*Wt+.1*Math.min(c,.25),nt=Wt>1/24?nt+1:0;try{h&&d.overloaded&&Ce<2&&nt>10&&(Ce=2),nt>45&&Ce<2&&(!h||d.atMinimum)&&(nt=0,Ce++,Ce===1&&X>1?(o={...o,maxPixelRatio:1},qe()):Ce=2);let l=Qt(),b=!(vt||Ce>=2&&!(C instanceof HTMLVideoElement)||(!(C instanceof HTMLVideoElement)||C.paused||C.ended)&&(Ge()||!(!C&&o.scene!=="none"||o.drift>0)));b&&($n+=u*o.speed),C instanceof HTMLVideoElement&&C.readyState>=2&&pt&&(pt=!("requestVideoFrameCallback"in C),sn(),K=!0);let T=lt(o),k=T==="fluid"&&(Re!==null||i<$t);if(k?((y,H)=>{let P=o.fluid;if(!P||!Z.length&&!j||(j?!ee?.ready():!V||!wt(V)))return;let L=g/E,_=Re;if(Re=null,j&&ee){let W=5200*P.force*(Ge()?.35:1);return _&&($t=H+1e3*Math.min(9,6/Math.max(.3,P.dissipation))),void ee.step(_?{from:_.from,to:_.to,force:[(_.to[0]-_.from[0])*W,(_.to[1]-_.from[1])*W]}:null,{dt:Math.min(y,1/60),radius:1.1*P.radius,curl:P.curl,dissipation:P.dissipation,aspect:L})}let O=0,Y=0;if(_){let W=(Ge()?1:3)*P.force;O=(_.to[0]-_.from[0])*L*W*4,Y=(_.to[1]-_.from[1])*W*4,$t=H+7/Math.min(P.dissipation,1.1*P.dissipation)*1e3}let U=V.locations;n.bindFramebuffer(n.FRAMEBUFFER,Z[1-oe]),n.viewport(0,0,$,ue),n.useProgram(V.program),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,I[oe]),n.uniform1i(U.uPrevious,0),n.uniform2f(U.uSize,$,ue),n.uniform1f(U.uAspect,L),n.uniform1f(U.uDt,y),n.uniform1f(U.uDecay,P.dissipation),n.uniform1f(U.uEnergyDecay,1.1*P.dissipation),n.uniform1f(U.uRadius,P.radius),n.uniform1f(U.uSplat,_?1:0),n.uniform2f(U.uFrom,_?.from[0]??0,_?.from[1]??0),n.uniform2f(U.uTo,_?.to[0]??0,_?.to[1]??0),n.uniform2f(U.uForce,O,Y),n.drawArrays(n.TRIANGLES,0,3),oe=1-oe})(u,i):Re=null,Yt(T)&&(k=((y,H)=>{let P=o.lantern,L=Q.target;if(L){let O=Q.at;if(O)if(Ge())O[0]=L[0],O[1]=L[1];else{let W=1-Math.exp(-P.follow*y);O[0]+=(L[0]-O[0])*W,O[1]+=(L[1]-O[1])*W}else Q.at=[L[0],L[1]];let Y=Q.at,U=Q.trail[Q.trail.length-1];P.trail>0&&(!U||H-U.born>28&&Math.hypot(Y[0]-U.x,Y[1]-U.y)>.004)&&(Q.trail.push({x:Y[0],y:Y[1],born:H}),Q.trail.length>12&&Q.trail.shift())}Q.strength+=((L?1:0)-Q.strength)*(1-Math.exp(-y*(L?9:5)));let _=Q.trail;for(let O=_.length-1;O>=0;O--)P.trail>0&&H-_[O].born<4e3*P.trail||_.splice(O,1);rt.fill(0);for(let O=0;O<_.length;O++){let Y=_[O];rt[3*O]=Y.x,rt[3*O+1]=Y.y,rt[3*O+2]=.55*Math.exp(-(H-Y.born)/1e3/Math.max(.01,P.trail))}return Q.strength>.003||_.length>0})(u,i)||k),T==="trail"){let y=!!se?.active;k=(H=>{let P=Kn();return!(!P||!P.active||(P.step(H),n.bindTexture(n.TEXTURE_2D,Ae),n.texSubImage2D(n.TEXTURE_2D,0,0,0,P.width,P.height,n.RGBA,n.UNSIGNED_BYTE,P.pixels),yt=!0,0))})(u)||k,y&&!se?.active&&(K=!0)}if(pe.length){for(let y=pe.length-1;y>=0;y--)i-pe[y].born>=2400&&pe.splice(y,1);k=!0,pe.length||(K=!0)}l&&(k||K||b&&i-jn>=Mo*Oo())&&(xr(),jn=i,K=!1,!Pe||Je&&!C||(Pe=!1,Kt())),(b||k||Re||!l)&&(Ee=!0,Ct(kt))}catch(l){gt=!0,ot(l)}};function J(){!Ee&&yr()&&(Vt=performance.now(),Ee=!0,Ct(kt))}let br=(i,c)=>{let u=e.getBoundingClientRect();if(!u.width||!u.height)return null;let l=(i-u.left)/u.width,b=(c-u.top)/u.height;return l<-.05||l>1.05||b<-.05||b>1.05?null:[l,1-b]},ln=i=>{let c=lt(o);if(c==="none"||vt)return ke=null,void(Q.target=null);if(Yt(c))return Q.target=i?[i[0],1-i[1]]:null,ke=null,void J();if(c==="trail"){let u=Kn();return u?(i?u.move(i[0],1-i[1],o.trail.radius,performance.now()):u.leave(),ke=null,void J()):void 0}i?(ke&&(Re=Re?{from:Re.from,to:i}:{from:ke,to:i}),ke=i,J()):ke=null},wr=t.interactionTarget??window,Er={target:wr,move:i=>{let c=br(i.clientX,i.clientY);wr===window&&(Er.inside=!!c),ln(c)},leave:()=>{ke=null,se?.leave(),Q.target&&(Q.target=null,J())},near:()=>xt},Ne=[No(Er)],cn=()=>{let i=qe();jt(),(i||K)&&J()},un=a?bn(a.element,cn):()=>{};Ne.push(bn(e,cn),()=>un()),Ne.push((function(i,c,u){if(typeof IntersectionObserver!="function")return()=>{};let l=yn.get(c);if(!l){let k=new Map;l={observer:new IntersectionObserver(Xr(k),{rootMargin:c}),watch:k},yn.set(c,l)}let{observer:b,watch:T}=l;return Vr(T,i,u)||b.unobserve(i),b.observe(i),()=>{Wr(T,i,u)&&b.unobserve(i),T.size||(b.disconnect(),yn.delete(c))}})(e,"25% 0px",i=>{xt=i.isIntersecting,xt&&(K=!0,J())})),Ne.push(Xo(()=>{document.hidden||(K=!0,J())})),Ne.push(Vo(()=>{K=!0,J()})),Ne.push(je(Cn,i=>{let c=i.fontfaces??[],u=o.font.split(",").map(ir);c.some(l=>u.includes(ir(l.family)))&&on()}));let hn=i=>{i?.preventDefault(),Me=!0,Ee&&Pt(kt),Ee=!1},fn=()=>{Me=!1,h&&(n=d.gl),ce.length=0,he=null,w=null,S=N=V=null,A=null,I=[],Z=[],ee=null,j=!1,Ae=null,se=null,yt=!1,_e=null,Tt=!1;try{lr(),K=!0,J()}catch(i){ot(i)}},Tr={lost:()=>hn(),restored:fn,rescale:()=>{qe()&&J()},size:()=>[g,E],bytes:()=>{let i=R?4:8;return g*E*4+Xt+(A?A.columns*A.rows*i*2:0)+$*ue*i*(j?6:I.length)+(se?se.width*se.height*4:0)}};h?d.join(Tr):(e.addEventListener("webglcontextlost",hn),e.addEventListener("webglcontextrestored",fn));let dn=()=>{de&&(de.pause(),de.removeAttribute("src"),de.load(),de=null),et&&C instanceof HTMLVideoElement&&"cancelVideoFrameCallback"in C&&C.cancelVideoFrameCallback(et),et=0},mn=()=>{mt?.close(),mt=null},Ao=async i=>{let c=await createImageBitmap(i,{premultiplyAlpha:"none"}),u=[c.width,c.height],l=(function(b,T,k,y,H,P,L=8){if(!(k>=16&&y>=16&&b>0&&T>0&&H>0))return 1;let _=L/H/(P==="cover"?Math.min(b/k,T/y):Math.max(b/k,T/y));return _>.5?1:2**-Math.floor(Math.log2(1/_))})(c.width,c.height,g,E,q.height,o.fit);if(l===1)return{element:c,owned:!0,natural:u};try{return{element:await createImageBitmap(c,{resizeWidth:Math.max(1,Math.round(c.width*l)),resizeHeight:Math.max(1,Math.round(c.height*l)),resizeQuality:"medium",premultiplyAlpha:"none"}),owned:!0,natural:u}}finally{c.close()}},pn=i=>new Promise((c,u)=>{let l=new Image;l.crossOrigin="anonymous",l.decoding="async",l.onload=()=>c({element:l,owned:!1}),l.onerror=()=>u(new Error("The glyph field could not load this image.")),l.src=i}),Mr=(i,c,u)=>{let{element:l,owned:b}=i;if(Te||u!==Je)return void(b&&l instanceof HTMLVideoElement?(l.pause(),l.removeAttribute("src"),l.load()):b&&l.close());l!==C&&(dn(),mn()),de=b&&l instanceof HTMLVideoElement?l:null,!b||l instanceof HTMLVideoElement||(mt=l);let T=l!==C;C=l,Be=typeof c=="string"||c instanceof HTMLImageElement||c instanceof HTMLVideoElement,Ze=l instanceof HTMLVideoElement?l.videoHeight:l instanceof HTMLImageElement?l.naturalHeight:l.height,me=i.natural?.[0]??(l instanceof HTMLVideoElement?l.videoWidth:l instanceof HTMLImageElement?l.naturalWidth:l.width),we=i.natural?.[1]??Ze,pt=!0,l instanceof HTMLVideoElement&&T&&(k=>{let y=k;if(!y.requestVideoFrameCallback)return;let H=()=>{Te||C!==k||(pt=!0,J(),et=y.requestVideoFrameCallback(H))};et=y.requestVideoFrameCallback(H)})(l),Me||sn(),K=!0,J()},kr=(i,c)=>{Pe&&i===Je&&(Pe=!1,Kt()),ot(c)},gn=i=>{let c=++Je;if(!i)return dn(),mn(),C=null,me=we=Ze=Xt=0,Be=!1,K=!0,J(),Promise.resolve();if((u=>!(typeof u=="string"||u instanceof HTMLImageElement&&!u.complete||u instanceof HTMLVideoElement&&u.readyState<2))(i)){try{Mr({element:i,owned:!1},i,c)}catch(u){kr(c,u)}return Promise.resolve()}return(async u=>{if(typeof u!="string")return u instanceof HTMLImageElement&&!u.complete?u.decode().then(()=>({element:u,owned:!1})):u instanceof HTMLVideoElement&&u.readyState<2?new Promise((T,k)=>{u.addEventListener("loadeddata",()=>T({element:u,owned:!1}),{once:!0}),u.addEventListener("error",()=>k(new Error("The glyph field could not load this video.")),{once:!0})}):{element:u,owned:!1};if(ni.test(u))return new Promise((T,k)=>{let y=document.createElement("video");y.crossOrigin="anonymous",y.muted=!0,y.loop=!0,y.playsInline=!0,y.preload="auto",y.addEventListener("loadeddata",()=>{y.play().catch(()=>{}),T({element:y,owned:!0})},{once:!0}),y.addEventListener("error",()=>k(new Error("The glyph field could not load this video.")),{once:!0}),y.src=u});if(typeof createImageBitmap!="function"||typeof fetch!="function")return pn(u);let l;try{l=await(await fetch(u).then(T=>{if(!T.ok)throw new Error("The glyph field could not load this image.");return T})).blob()}catch(T){if(T instanceof Error&&T.message.startsWith("The glyph field"))throw T;return pn(u)}if(!/svg/i.test(l.type))try{return await Ao(l)}catch{}let b=URL.createObjectURL(l);try{return await pn(b)}finally{URL.revokeObjectURL(b)}})(i).then(u=>Mr(u,i,c),u=>kr(c,u))};lr(),jt();let Rr=t.source??null;return Rr?(Je=1,gn(Rr)):J(),{canvas:e,ready:Ro,get settings(){return o},update(i){let c=o,{element:u,rest:l}=s(i);"clear"in i&&a?.element!==u?.element?(un(),a=u,un=u?bn(u.element,cn):()=>{}):"clear"in i&&(a=u),o=Rn(u?{...l,clear:o.clear}:l,o),jt(),i.label&&e.setAttribute("aria-label",i.label),o.maxPixelRatio!==c.maxPixelRatio&&qe(),o.charset===c.charset&&o.cellSize===c.cellSize&&o.cellAspect===c.cellAspect&&o.font===c.font&&o.fontWeight===c.fontWeight&&o.glyphScale===c.glyphScale||(nn(),on()),o.levels!==c.levels&&ar(),o.scope===c.scope||Me||(sr(),an=performance.now()),((!!c.fluid&&lt(c)==="fluid")!==Zt()||o.fluid&&c.fluid&&o.fluid.resolution!==c.fluid.resolution)&&er(),"source"in i&&gn(i.source??null),K=!0,J()},setSource:gn,pointer(i,c=0){if(i===null)return void ln(null);let u=e.getBoundingClientRect();ln(br(u.left+i,u.top+c))},redraw(){if(!(Te||Me||gt)&&g)try{Qt(!(Pe&&(h?d.canCompileInParallel:m)))&&(xr(),Pe||(K=!1))}catch(i){gt=!0,ot(i)}},pulse(i={}){if(Te||Ge())return;let c=e.getBoundingClientRect();if(!c.width||!c.height)return;let u=i.x??c.width/2,l=i.y??c.height/2;if(i.element){let T=i.element.getBoundingClientRect();u=T.left+T.width/2-c.left,l=T.top+T.height/2-c.top}let b=Math.max(0,Math.min(2,i.strength??1));pe=[...pe,{x:u/c.width,y:l/c.height,born:performance.now(),strength:b}].slice(-4),J()},play(){vt=!1,C instanceof HTMLVideoElement&&C.play().catch(()=>{}),K=!0,J()},pause(){vt=!0,C instanceof HTMLVideoElement&&C.pause()},resize(){qe()&&J()},destroy(){if(!Te){if(Te=!0,Ee&&Pt(kt),Ee=!1,Ne.forEach(i=>i()),h?d.leave(Tr):(e.removeEventListener("webglcontextlost",hn),e.removeEventListener("webglcontextrestored",fn)),dn(),mn(),C=null,!Me)if(en(),Jt(),n.deleteTexture(G),Ae&&n.deleteTexture(Ae),_e&&n.deleteTexture(_e),h)d.releaseAtlas(w,tn),ee?.release();else{n.deleteTexture(F);for(let i of[S,N,V])i&&n.deleteProgram(i.program);ee?.dispose(),ce.forEach(i=>n.deleteShader(i)),fe&&n.deleteVertexArray(fe)}w=null}}}}var ri={ascii:{mark:"glyph",charset:" .:-=+*#%@"},blocks:{mark:"glyph",charset:" \u2591\u2592\u2593\u2588"},braille:{mark:"glyph",charset:" \u2801\u2803\u2807\u2847\u28C7\u28E7\u28F7\u28FF"},dots:{mark:"dot"},lines:{mark:"glyph",charset:" -\u2550\u256A\u256C"},cross:{mark:"glyph",charset:" \xB7+xX#"},diagonal:{mark:"glyph",charset:" /\u2571\u2573"},diamond:{mark:"glyph",charset:" \xB7\u25C7\u25C8\u25C6"},mixed:{mark:"glyph",charset:" .:+/\u25C7#@"},pixel:{mark:"pixel"},mosaic:{mark:"mosaic"},lego:{mark:"lego"},voxel:{mark:"voxel"},disco:{mark:"disco"},dither:{mark:"dither"},hex:{mark:"hex"},led:{mark:"led"},cmyk:{mark:"cmyk"},stipple:{mark:"stipple"},engraving:{mark:"engraving"},crosshatch:{mark:"crosshatch"},woodblock:{mark:"woodblock"},risograph:{mark:"risograph"},pointillism:{mark:"pointillism"}};var oi=/\p{L}/u,_t=null;var ro=new Set;var oo=12,re=new Set,ye=null,ft=null,It=0,ht=-1e9,Ut=0,Bt=0,Dn=!1,In=!1,ii=()=>{let e=ft?.timeline?.currentTime;return typeof e=="number"?e:null};var Un=()=>typeof performance<"u"?performance.now():Date.now(),On=()=>typeof innerHeight=="number"?innerHeight:0;function Gt(e,t=e.getBoundingClientRect()){if(e.isConnected===!1||typeof e.getClientRects=="function"&&e.getClientRects().length===0)return 1/0;let r=t.bottom<0?-t.bottom:t.top-On();return r>0?r:0}function ai(){try{let e=ft?.querySelectorAll?.("dialog:modal");return e?.length?e[e.length-1]:null}catch{return null}}var si=1e8;function co(e,t){if(e.eager)return void(e.wanted=!0);let r=On(),s=Gt(e.host,t);!r||s<=2*r?e.wanted=!0:s>3*r&&(e.wanted=!1)}function li(e){let t=!1;for(let r of e)if(r?.target)for(let s of re)s.host===r.target&&(co(s,r.boundingClientRect??void 0),t=!0);t&&Qe()}var io=()=>Qe(),zt=0,Ot=0,ao=()=>{let e=typeof scrollY=="number"?scrollY:0;e!==Ot&&(zt=e>Ot?1:-1),Ot=e};function ci(e,t){return!t||!zt||e.getBoundingClientRect().top>0==zt>0?t:2*t}var Dt=null,uo=e=>{Dt!==e&&(Dt?.removeEventListener?.("close",io,!0),Dt?.removeEventListener?.("scroll",ao,!0),e?.addEventListener?.("close",io,!0),e?.addEventListener?.("scroll",ao,{capture:!0,passive:!0}),Dt=e)},Bn=new WeakSet,$e=0;function Gn(){$e||typeof requestIdleCallback!="function"||($e=requestIdleCallback(ui,{timeout:2e3}))}function ui(e){$e=0;let t=[...re].filter(r=>!r.live&&r.prewarm&&!Bn.has(r)).sort((r,s)=>Gt(r.host)-Gt(s.host));for(let r of t){if(e.timeRemaining()<2&&!e.didTimeout)return void Gn();Bn.add(r);try{r.prewarm()}catch{}}}function hi(e){ft!==e.doc&&(ft=e.doc,re.clear(),It=Ut=Bt=zt=0,ht=-1e9,Ot=typeof scrollY=="number"?scrollY:0),uo(ft),re.add(e);let t=(function(){let r=typeof IntersectionObserver=="function"?IntersectionObserver:null;if(!r)return null;if(ye?.ctor!==r){ye?.list.forEach(s=>s.disconnect()),ye={ctor:r,list:["200% 0px","300% 0px","0px"].map(s=>new r(li,{rootMargin:s}))};for(let s of re)ye.list.forEach(a=>a.observe(s.host))}return ye.list})();t?.forEach(r=>r.observe(e.host)),t?co(e):e.wanted=!0,Qe(),e.live||Gn()}function Qe(e=!1){if(Dn)In=!0;else{Dn=!0;try{do{In=!1;let t=Un(),r=ii();(e||(r===null?t-ht>16||t<ht:r!==ht))&&(ht=r??t,Ut=Bt=0);for(let m of re)m.host.isConnected===!1&&(m.wanted=!1);for(let m of re)m.live&&!m.wanted&&m.release();let s=[...re].filter(m=>m.live&&!m.shared),a=ai(),o=m=>!!a&&!a.contains(m.host),f=m=>Gt(m.host)+(o(m)?si:0),p=m=>m.eager&&!o(m),d=()=>s.filter(m=>m.live&&!m.shared).map(m=>[m,f(m)+(p(m)?0:1e9)]).sort((m,F)=>F[1]-m[1]);for(let m=s.length-oo,F=m>0?d():[];m>0;m--)F.shift()?.[0].release();let v=jr(),h=1*On(),x=()=>[...re].filter(m=>m.live&&m.shared&&f(m)>h).sort((m,F)=>f(F)-f(m));if(v?.overBudget)for(let m of x()){if(!v.overBudget)break;m.release()}let n=[...re].filter(m=>m.wanted&&!m.live).map(m=>[m,m.eager?-1:f(m)]).map(([m,F])=>[m,F,F>0?ci(m.host,F):F]).sort((m,F)=>m[2]-F[2]),R=0;for(let[m,F]of n){if(!re.has(m)||m.live)continue;if(v&&!v.roomy){let S=x()[0];if(!S||f(S)<=f(m)||(S.release(),!v.roomy))break}if(!m.eager&&(Ut>=4||Bt>=2)&&(!e||R)){It||(It=requestAnimationFrame(()=>{It=0,Qe(!0)}));break}if(s.filter(S=>S.live&&!S.shared).length>=oo){let S=d()[0]?.[0];if(!S||(p(S)?!m.eager||f(S)<=f(m):!m.eager&&f(S)<=F))break;S.release()}let G=Un();m.mount(),Ut+=Un()-G,R++,m.eager||Bt++,m.live&&!m.shared&&s.push(m)}}while(In)}finally{Dn=!1}}}var ho='ui-monospace, "SF Mono", Menlo, Consolas, monospace',so=new Map;function fi(e,t=ho){let r=`${t}\0${e}`,s=so.get(r);if(s)return s;let a={max:1,mean:1};try{let o=typeof document>"u"?null:Object.assign(document.createElement("canvas"),{width:48,height:48}).getContext("2d",{willReadFrequently:!0});if(o&&typeof o.getImageData=="function"){o.font=`500 36px ${t}`,o.textAlign="center",o.textBaseline="middle";let f=n=>{o.clearRect(0,0,48,48),o.fillStyle="#000",o.fillText(n,24,25);let R=o.getImageData(0,0,48,48).data,m=0;for(let F=3;F<R.length;F+=4)m+=R[F];return m/255},p=n=>[...n].filter(R=>R.trim()).map(f),d=n=>n.reduce((R,m)=>R+m,0)/Math.max(1,n.length),v=p(e),h=p(".:-=+*#%@"),x=f("@");v.length&&x>0&&d(h)>0&&(a={max:Math.max(...v)/x,mean:d(v)/d(h)})}}catch{}return so.set(r,a),a}function di(e,t){let{max:r,mean:s}=fi(e,t.font??ho),a=t.glyphScale??.8,o=t.gamma??1,f=t.fontWeight??500;return r>1.15?{glyphScale:Math.max(.3,a*Math.max(.62,r**-.36)),gamma:o,fontWeight:f}:s>1.5?{glyphScale:Math.max(.3,a*s**-.25),gamma:o,fontWeight:f}:r<.85?{glyphScale:Math.min(1.6,a*Math.min(1.3,r**-.3)),gamma:o,fontWeight:r<.6?Math.max(f,700):f}:{glyphScale:a,gamma:o,fontWeight:f}}var Ke=new WeakMap;function zn(e,t){for(let r of Ke.get(e)?.keys()??[])r.getAttribute("src")!==t&&(r.src=t)}function qn(e){let t=Ke.get(e);Ke.delete(e),t?.forEach(r=>r())}function Hn(e,t,r,s,a){let o=document.createElement("img");o.alt="",o.decoding="async",o.setAttribute("aria-hidden","true"),o.setAttribute("style",`${r};object-fit:cover`),o.style.opacity="1",o.dataset.asciiPoster="",o.src=t;let f=e.style.getPropertyValue("position"),p=typeof getComputedStyle=="function"&&getComputedStyle(e).position==="static";p&&e.style.setProperty("position","relative");let d=e.style.getPropertyValue("isolation"),v=/z-index:\s*-1/.test(r)&&typeof getComputedStyle=="function"&&getComputedStyle(e).isolation==="auto";v&&e.style.setProperty("isolation","isolate"),a?.parentElement===e?e.insertBefore(o,a):e.appendChild(o);let h=!1,x=()=>{h||(h=!0,o.remove(),Ke.get(s)?.delete(o),p&&(f?e.style.setProperty("position",f):e.style.removeProperty("position")),v&&(d?e.style.setProperty("isolation",d):e.style.removeProperty("isolation")))},n=Ke.get(s)??new Map;return n.set(o,x),Ke.set(s,n),{show(R){o.style.opacity=R?"1":"0"},remove:x}}function lo(e){let t=document.createElement("canvas");for(let r of e.getAttributeNames?.()??[])r!=="width"&&r!=="height"&&t.setAttribute(r,e.getAttribute(r));return t.style.cssText=e.style.cssText,Object.assign(t.dataset,e.dataset),e.replaceWith?e.replaceWith(t):e.parentElement&&(e.parentElement.insertBefore(t,e),e.remove()),t}function fo(e){let{host:t,kit:r}=e,s,a=e.canvas,o=null,f=!1,p=!1,d=!1,v=!1,h={},x={},n=e.source,R=!1,m={},F=null,G=null,S=!1,N=null,V=()=>{},w=!e.ownPoster&&r?.current.poster?Hn(t,r.current.poster,e.place,r,a):null,A=()=>{if(!_t||r?.current.globalLook===!1||(x.mark??"glyph")!=="glyph"&&!e.glyphs||oi.test(x.charset??""))return;let g=_t.style?ri[_t.style]:void 0,E=g?.mark??"glyph",X=E==="glyph"?_t.charset||(g&&"charset"in g?g.charset:void 0):void 0;return g||X?{mark:E,charset:X}:void 0},I=()=>({...e.glyphs?Object.fromEntries(Object.keys(e.glyphs()).map(g=>[g,x[g]]).filter(([,g])=>g!==void 0)):{},mark:x.mark??"glyph",charset:x.charset??" .,:-=+*#%@",glyphScale:x.glyphScale??.8,gamma:x.gamma??1,fontWeight:x.fontWeight??500}),Z=g=>{if(!g.charset)return{...I(),mark:g.mark};let E=e.glyphs&&(x.mark??"glyph")!=="glyph"?e.glyphs():{};return{...E,mark:g.mark,charset:g.charset,...di(g.charset,{...x,...E})}},ee=()=>{let g=A(),E=g&&`${g.mark}\0${g.charset??""}`;return E===s?null:(s=E,g?Z(g):I())},j={host:t,doc:document,eager:r?.current.lazy===!1,wanted:!1,live:!1,poster:!!w||!!e.ownPoster,mount(){if(p||o)return;f&&(a=e.canvas=lo(a)),f=!0,x={...e.options(),...h},s=void 0;let g=ee(),E;try{E=no(a,{...x,...g,...n===void 0?{}:{source:n},onError:()=>{o===E&&fe()}})}catch{return void fe()}o=E,j.live=!0,j.shared=$r(a);let X=a;if(j.shared)V=()=>{};else{let te=0,q=()=>{o===E&&(w?.show(!0),clearTimeout(te),te=setTimeout(()=>{o===E&&a===X&&(j.release(),Qe())},1e3))},ae=()=>{clearTimeout(te),requestAnimationFrame(()=>requestAnimationFrame(()=>{o===E&&w?.show(!1)}))};X.addEventListener?.("webglcontextlost",q),X.addEventListener?.("webglcontextrestored",ae),V=()=>{clearTimeout(te),X.removeEventListener?.("webglcontextlost",q),X.removeEventListener?.("webglcontextrestored",ae)}}R&&E.pause(),E.ready.then(()=>{o===E&&(S=!0,w?.show(!1),F?.(),F=G=null)},()=>{}),e.onMount?.(E,a)},release(){if(!o)return;let g=o;o=null,j.live=!1,S=!1,V(),N?.clear(),N=null,m=g.settings,g.destroy(),j.shared?p||(a.width=a.width,f=!1):((E=>{try{let X=E.getContext("webgl2");X&&!X.isContextLost?.()&&X.getExtension("WEBGL_lose_context")?.loseContext()}catch{}})(a),p||(a=e.canvas=lo(a),f=!1)),w?.show(!0),e.onRelease?.()},prewarm(){if(p||o)return;x={...e.options(),...h};let g=A();eo(a,{...x,...g?Z(g):{}})}};function fe(){d||(d=!0,he(),v||e.onFail())}function he(){p||(p=!0,j.release(),(function(g){re.delete(g)&&([...re].some(E=>E.host===g.host)||ye?.list.forEach(E=>E.unobserve(g.host)),!re.size&&ye&&(ye.list.forEach(E=>E.disconnect()),ye=null),re.size||(uo(null),$e&&typeof cancelIdleCallback=="function"&&cancelIdleCallback($e),$e=0),Qe())})(j),ro.delete(ce),a.remove(),d?w?.show(!0):w?.remove())}let ce={relook(){o||(q=>{Bn.delete(q),re.has(q)&&Gn()})(j);let g=ee();if(!g||!o)return;let E=o,X=S&&!(r?.current.reducedMotion??(typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches));N?.clear(),N=null,X&&(E.redraw(),N=(function(q,ae){if(!q.width||!q.height||typeof document>"u")return null;let $=document.createElement("canvas");$.width=q.width,$.height=q.height;let ue=$.getContext("2d");if(!ue||typeof $.animate!="function")return null;try{ue.drawImage(q,0,0)}catch{return null}$.setAttribute("aria-hidden","true"),$.dataset.asciiSweep="",$.setAttribute("style",ae);let oe=document.createElement("span"),C,Be;oe.setAttribute("aria-hidden","true"),oe.dataset.asciiSweep="",oe.setAttribute("style",`${ae};right:auto;width:2px;margin-left:-1px;opacity:0;background:var(--ascii-sweep, #f3ba32);box-shadow:0 0 10px 1px color-mix(in srgb, var(--ascii-sweep, #f3ba32) 40%, transparent)`),q.after($,oe);let de=()=>{C?.cancel(),Be?.cancel(),$.remove(),oe.remove()};return{clear:de,reveal(){if(!$.isConnected)return;let me={duration:200,delay:40,easing:"cubic-bezier(.23,1,.32,1)",fill:"both"};C=$.animate([{clipPath:"inset(0% 0% 0% 0%)"},{clipPath:"inset(0% 0% 0% 100%)"}],me);let we=q.clientWidth||q.getBoundingClientRect().width;Be=oe.animate([{transform:"translateX(0px)",opacity:.35},{opacity:.35,offset:.7},{transform:`translateX(${we}px)`,opacity:0}],me),C.onfinish=de}}})(a,e.place)),E.update(g);let te=N;te&&requestAnimationFrame(()=>requestAnimationFrame(()=>{N===te&&o===E?te.reveal():te.clear()}))}};return{field:{get canvas(){return a},get ready(){return o?o.ready:G??(G=new Promise(g=>{F=g}))},get settings(){return o?.settings??m},update(g){if(h={...h,...g},x={...x,...g},!o)return;let E=ee(),X=A();o.update(X?{...g,...Z(X)}:E?{...g,...E}:g)},setSource:g=>(n=g,o?o.setSource(g):Promise.resolve()),pointer(g,E){o?.pointer(g,E)},redraw(){o?.redraw()},pulse(g){o?.pulse(g)},play(){R=!1,o?.play()},pause(){R=!0,o?.pause()},resize(){o?.resize()},destroy(){he()}},get canvas(){return a},get live(){return!!o},get failed(){return d},start(){ro.add(ce),v=!0;try{hi(j)}finally{v=!1}},destroy:he}}var be,mi=(e,t=0,r=1)=>Math.min(r,Math.max(t,e));var qt=()=>typeof matchMedia=="function"&&matchMedia("(prefers-reduced-motion: reduce)").matches;var Nn={scene:"none",background:"transparent",color:"ink",levels:"none",fit:"cover",focus:{x:.5,y:.5},vignette:0,drift:0,hover:"none",shade:0,contrast:1,brightness:0,gamma:1,maxPixelRatio:2,clear:!1};function dt(e,t,r){let s=(e??"").trim(),a=/^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/.exec(s);if(a?s=mo(t,a[1])||(a[2]??"").trim():s.startsWith("--")&&(s=mo(t,s)),!s)return r?dt(r,t):null;if(/^#[\da-f]{6}$/i.test(s))return s.toLowerCase();if(/^#[\da-f]{3}$/i.test(s))return`#${[...s.slice(1)].map(v=>v+v).join("")}`.toLowerCase();let o=/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(s);if(o)return po([+o[1],+o[2],+o[3]]);if(be===void 0)try{be=typeof document>"u"?null:Object.assign(document.createElement("canvas"),{width:1,height:1}).getContext("2d",{willReadFrequently:!0})}catch{be=null}if(!be)return r?dt(r,t):null;be.clearRect(0,0,1,1),be.fillStyle="#000",be.fillStyle=s,be.fillRect(0,0,1,1);let[f,p,d]=be.getImageData(0,0,1,1).data;return po([f,p,d])}var mo=(e,t)=>typeof getComputedStyle=="function"?getComputedStyle(e).getPropertyValue(t).trim():"",po=e=>`#${e.map(t=>Math.round(mi(t,0,255)).toString(16).padStart(2,"0")).join("")}`,pi=e=>{let t=parseInt(e.slice(1,7),16);return[t>>16&255,t>>8&255,255&t]};function Xn(e){let t=typeof getComputedStyle=="function"?getComputedStyle(e):null,r=/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?/i.exec(t?.backgroundColor??"");if(r&&(r[4]===void 0?1:r[4].endsWith("%")?parseFloat(r[4])/100:parseFloat(r[4]))>=.5)return .2126*+r[1]+.7152*+r[2]+.0722*+r[3]<128;let s=dt(t?.color??"",e);if(!s)return typeof matchMedia=="function"&&matchMedia("(prefers-color-scheme: dark)").matches;let[a,o,f]=pi(s);return .2126*a+.7152*o+.0722*f>140}function go(){let e=[];return{set(t,r,s){e.some(([a,o])=>a===t&&o===r)||e.push([t,r,t.style.getPropertyValue(r)]),t.style.setProperty(r,s)},restore(){for(let[t,r,s]of e.reverse())s?t.style.setProperty(r,s):t.style.removeProperty(r);e.length=0}}}function Vn(e,t){let r={...e,...t},s=e.look,a=t.look;return a&&(r.look=Object.fromEntries(Object.entries({...s,...a}).filter(([,o])=>o!==void 0))),r}function vo(e){let{host:t,layer:r="under",kit:s}=e;if(typeof document>"u")return null;let a=`position:absolute;inset:0;width:100%;height:100%;pointer-events:none;border-radius:inherit;z-index:${r==="under"?-1:"auto"}`;if(!to())return s?.current.poster&&!e.ownPoster&&Hn(t,s.current.poster,a,s),null;let o=go(),f=document.createElement("canvas");getComputedStyle(t).position==="static"&&o.set(t,"position","relative"),r==="under"&&o.set(t,"isolation","isolate"),f.dataset.asciiKit="",f.dataset.asciiLayer=r,t.appendChild(f);let p=Xn(t),d=!1,v=()=>{let N=e.reducedMotion();return N===!0?{speed:0,drift:0,respectReducedMotion:!0}:{respectReducedMotion:N!==!1}},h=()=>dt(e.ink(p),t,p?"#d8d6cf":"#1d1d1b")??"#888888",x=fo({host:t,canvas:f,kit:s,place:a,ownPoster:e.ownPoster,glyphs:e.glyphs,source:e.source??null,options:()=>({...Nn,...e.look(p),...v(),ink:h(),interactionTarget:t,label:e.label??""}),onMount:(N,V)=>{e.label||(V.removeAttribute("role"),V.removeAttribute("aria-label"),V.setAttribute("aria-hidden","true")),e.onMount?.()},onRelease:e.onRelease,onFail:()=>{S(),e.onFail?.()}}),n=x.field,R=!1,m=()=>{d||(p=Xn(t),n.update({...Nn,...e.look(p),...v(),ink:h()}))},F=()=>{R=!1,m()},G=Nr(()=>{R||d||(R=!0,Ct(F))});function S(){d||(d=!0,R&&Pt(F),G(),x.destroy(),o.restore())}return x.start(),x.failed?(S(),null):{field:n,get canvas(){return x.canvas},get live(){return x.live},dark:()=>p,still:()=>!!(e.reducedMotion()??qt()),refresh:m,destroy:S}}var xo=(e,t)=>e.cursor===!1?"none":typeof e.cursor=="string"?e.cursor:t;function yo(e,t,r,s){let a=null;if(a=vo({host:e.host,kit:e.kit,layer:"under",glyphs:s&&(()=>s(e.settings())),look:f=>{let p=e.settings();return{...t(p,f),...p.look}},ink:f=>e.ink(f)??(f?r.dark:r.light),reducedMotion:e.reducedMotion,onFail:()=>{a=null,e.onFail()}}),!a)return null;let o=a.canvas;return{get field(){return a?.field??null},get canvas(){return a?.canvas??o},refresh(){a?.refresh()},play(){a?.field.play()},pause(){a?.field.pause()},destroy(){a?.destroy(),a=null}}}var Ht=()=>typeof innerWidth=="number"&&innerWidth<760;var bo={standard:{label:"Classic ASCII",chars:" .:-=+*#%@"},asciify:{label:"Asciify",chars:" .:-=+YCIFSA#@"},minimal:{label:"Minimal",chars:" .:+"},detailed:{label:"Detailed",chars:" .,:;-~=+*xX#%@"},letters:{label:"Letters",chars:" .liLTYCFSAWM"},technical:{label:"Technical",chars:" ._:;+/>=][{}*$#@"},blocks:{label:"Tonal blocks",chars:" \u2591\u2592\u2593\u2588"},braille:{label:"Braille",chars:" \u2801\u2803\u2807\u2847\u28C7\u28E7\u28F7\u28FF"}},Nt=(e,t,r,s)=>typeof e=="number"&&Number.isFinite(e)?Math.min(s,Math.max(r,e)):t;function wo(e){if(!e)return;if(e==="dots")return" \xB7\u2219\u2022\u25CF";let t=bo[e];return t&&Object.prototype.hasOwnProperty.call(bo,e)?t.chars:e.startsWith(" ")?e:" "+e}function Eo(e,t){if(!t||!t.preset||typeof t.preset.mount!="function")throw new TypeError("background() needs a preset, such as `aurora` imported from asciify-engine/kit.");let r=t.preset,s=t.poster,a=w=>({...w,poster:w.preset===r?s:void 0}),o={current:a({...t})},f=null,p=!1,d=!1,v=new Set,h=()=>{let w=o.current,A=w.preset;return{speed:Nt(w.speed,A.speed,0,5),cellSize:Nt(w.cellSize,A.cellSize,3,96),charset:wo(w.charset),cursor:w.look?.hover!=="none"&&(w.cursor??A.cursor),mark:w.mark==="glyph"||w.mark==="dot"?w.mark:void 0,clear:w.clear??!1,dither:Nt(w.dither,0,0,1),accent:w.accent,text:w.text?.trim()||"ASCIIFY",look:w.look}},x=w=>{let A=o.current,I=A.palette;return(typeof I=="string"?I:I?.[w?"dark":"light"])??A.color??A.ink},n=()=>String(Nt(o.current.opacity,o.current.preset.opacity??1,0,1)),R=()=>!!(o.current.reducedMotion??qt()),m=w=>{let A=null;if(A=o.current.preset.mount({host:e,kit:o,settings:h,ink:x,reducedMotion:()=>o.current.reducedMotion,onFail:()=>{f===A&&(f=null)}}),!A)return null;let I=A.canvas.style;return w&&(I.opacity="0",I.transition="opacity 320ms cubic-bezier(.16, 1, .3, 1)",A.canvas.offsetWidth),I.opacity=n(),p&&A.pause(),A},F={position:e.style.getPropertyValue("position"),isolation:e.style.getPropertyValue("isolation")},G=(w,A)=>{A?e.style.setProperty(w,A):e.style.removeProperty(w)},S=!1,N=w=>{S=!0,w.destroy(),f&&!d&&(typeof getComputedStyle=="function"&&getComputedStyle(e).position==="static"&&e.style.setProperty("position","relative"),e.style.setProperty("isolation","isolate"))},V=w=>{if(d||!w||typeof w.mount!="function"||w===o.current.preset)return;o.current=a({...o.current,preset:w});let A=f;f=m(!!A&&!R()),A&&(I=>{if(R())return void N(I);I.canvas.style.transition="opacity 320ms cubic-bezier(.16, 1, .3, 1)",I.canvas.style.opacity="0";let Z={run:I,timer:setTimeout(()=>{v.delete(Z),N(I)},340)};v.add(Z)})(A)};return f=m(!1),{get supported(){return!!f&&!d},get field(){return d?null:f?.field??null},get preset(){return o.current.preset},update(w){if(d||!w)return;let{preset:A,...I}=w;"poster"in I&&(s=I.poster),o.current=a(Vn(o.current,I)),I.poster&&o.current.poster&&zn(o,I.poster),A&&A!==o.current.preset?V(A):f&&(f.canvas.style.opacity=n(),f.refresh())},play(){!d&&p&&(p=!1,f?.play())},pause(){d||(p=!0,f?.pause())},setPreset:V,destroy(){if(!d){d=!0;for(let w of v)clearTimeout(w.timer),w.run.destroy(),S=!0;v.clear(),f?.destroy(),f=null,S&&(G("position",F.position),G("isolation",F.isolation)),qn(o)}}}}var To={id:"field",name:"Field",description:"A word becomes the background, drawn by the GPU with a soft wake.",cellSize:13,speed:1,cursor:!0,mount:e=>yo(e,(t,r)=>({scene:"flow",levels:"auto",charset:t.charset??" .,:-+"+t.text.replace(/\s+/g,"").toUpperCase(),font:'"Geist", Arial, sans-serif',fontWeight:500,cellSize:t.cellSize,cellAspect:.8,glyphScale:.76,color:"ink",shade:r?Ht()?.1:.4:0,background:"transparent",contrast:1.1,scale:Ht()?1.6:1,brightness:Ht()&&r?.08:0,vignette:0,speed:t.speed,maxPixelRatio:2,hover:xo(t,"trail"),fluid:{radius:.09,refraction:.04,glow:.7,dissipation:1.3},lantern:{radius:.13,strength:.6,trail:.5,follow:11},trail:{strength:.9,radius:.4}}),{light:"#9a9891",dark:"#7d7b75"})};export{Eo as background,Kr as glyphFieldTier,To as wordField};
