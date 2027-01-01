// The rectangle is local to the footprint (positive y points down). Only the
// visible patch is shaded. No scene capture or change to the map's own inks.
export const localVertex = `
attribute vec2 aPosition;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
varying vec2 vUV;
void main(){
  vUV = aPosition;
  gl_Position = vec4((uProjectionMatrix*uWorldTransformMatrix*uTransformMatrix*vec3(aPosition,1.0)).xy,0.,1.);
}`;

export const common = `
precision highp float;
varying vec2 vUV;
uniform sampler2D uMist;
uniform sampler2D uImage;
uniform vec4 uRect;
uniform vec4 uAtlas;
uniform vec4 uCast;
uniform float uMode;
#define beat uCast.x
#define ramp smoothstep
float bell(float s) { return exp(-s*s); }
float band(float x,float a,float b,float c,float d) { return ramp(a,b,x)*(1.-ramp(c,d,x)); }
vec3 field(vec2 q) { return texture2D(uMist,q).rgb; }
vec4 veil(vec3 rgb, float a) { return vec4(rgb*a,a); }
vec4 shine(vec3 rgb, float a) { return vec4(rgb*a,a*.24); }
const vec3 bone = vec3(.87,1.,.75);
const vec3 spectral = vec3(.18,.8,.55);
const vec3 amber = vec3(1.,.48,.09);
const vec3 silver = vec3(.66,.88,1.);
`;

// Crop in the original atlas frame. The ground line cuts through the advancing
// ranks. For construction it travels up the actual façade, including landmarks.
export const figureFragment = common + `
void main(){
  vec2 q = vUV;
  if(uCast.w < 0.) q.x = 1.-q.x;
  vec3 n = field(q*.42+vec2(.01,-beat*.16));
  float reveal = uCast.y;
  if(uMode == 2.) q.x += (n.g-.5)*.064*bell((q.y-reveal)*3.);
  vec4 ink = texture2D(uImage,uAtlas.xy+clamp(q,.006,.994)*uAtlas.zw);
  float grey = dot(ink.rgb, vec3(.27,.64,.09));
  if(uMode < 1.5){
    float cold = abs(uCast.w)-1.;
    vec3 rim = mix(vec3(1.,.58,.22),spectral,cold);
    float edge = reveal - vUV.y + .064*(n.r-.5) + .032*(n.g-.5);
    float fade = ramp(-.02,.04,edge);
    float back = max(0.,texture2D(uImage,uAtlas.xy+clamp(q+vec2(.026,.012),.006,.994)*uAtlas.zw).a-ink.a);
    vec3 ghost = mix(ink.rgb,grey*vec3(.86,1.,.94),cold*.83);
    ghost *= .55 + .79*ramp(.15,.83,reveal);
    ghost += rim*(.08+.22*n.r)*ink.a;
    vec4 c = vec4(ghost,ink.a);
    c += shine(rim,back*.7+bell(18.*edge)*(.8+n.g)*ink.a);
    gl_FragColor = c*fade*uCast.z;
  } else if (uMode == 2.) {
    // A granular, wind-torn travelling edge for both endpoints.
    float edge = reveal - q.y + .34*(n.g-.5)+.28*(n.r-.5);
    vec4 c = ink + shine(silver,ink.a*(bell(edge*11.)*1.8+.36*bell(edge*3.)));
    gl_FragColor = c * ramp(-.055,.035,edge)*uCast.z;
  } else if(uMode == 3.){
    float edge = q.y - (1.-reveal) + .042*(n.g-.5);
    float width = .042 + .011*n.r;
    float fuse = bell(edge/width);
    vec4 c = ink + shine(mix(amber,silver,n.b),ink.a*(1.8*fuse+.42*bell(edge*6.)));
    gl_FragColor = c * (uCast.w > 0. ? ramp(-.015,.01,edge) : 1.) * uCast.z;
  } else {
    gl_FragColor = (ink+shine(amber,ink.a*ramp(.75,.97,reveal)))*uCast.z;
  }
}`;

export const localFragment = common + `
vec3 landscape(vec2 p) { return texture2D(uImage,uAtlas.xy+p*uAtlas.zw).rgb; }
float luma(vec3 c) { return dot(c,vec3(.28,.61,.11)); }
vec2 turn(vec2 p,float a) { float c=cos(a), s=sin(a); return mat2(c,s,-s,c)*p; }
float length2(vec2 a) { return dot(a,a); }

// Two intersecting fault networks, sharp crust above an underlit interior.
// The thresholds move out from the anchor. The stone itself stays still.
vec4 grave(vec2 p){
  float t=beat, power=band(t,0.,.18,.70,1.);
  vec2 g=p*vec2(1.,2.05);
  vec3 n=field(g*.008);
  vec3 veins=field(g*.013+(n.gb-.5)*.032);
  float r=length(g)+7.*(n.r-.5);
  float reach=38.+min(uCast.y,9.)*3.35;
  float roll=ramp(.15,.40,t)*(reach+16.);
  float mask=(1.-ramp(reach*.49,reach+7.,r))*power;
  float split=band(t,.145,.32,.71,.94)*(1.-ramp(roll-14.,roll,r))*mask;
  float k=abs(veins.r-.5+.13*(veins.g-.5));
  float crack=min(k,abs(n.b-.54+.17*(n.g-.5))*1.9+.023);
  vec3 soil=landscape(p);
  vec4 outc=veil(vec3(.015,.031,.034)+luma(soil)*vec3(.17,.23,.22),.84*mask);
  outc=mix(outc,veil(vec3(.006,.009,.012),.98),split*bell(9.*crack));
  outc+=shine(spectral,split*(.39*bell(crack*12.)+.19*n.r));
  outc+=shine(bone,split*bell(41.*crack)*(.61+.45*n.g));
  vec2 w=p*vec2(.015,.043);
  vec3 f=field(w+vec2(-.46*t,.10*t)+.06*n.gb);
  float fog=bell((p.y+4.+7.*f.r)/13.)*bell(p.x/52.)*power;
  outc+=shine(vec3(.3,.58,.47),fog*ramp(.27,.81,f.r)*.65);
  float rise=band(t,.26,.45,.61,.84);
  float wisps=field(vec2(p.x*.024+f.r*.07,p.y*.005+t*.32)).r;
  outc+=shine(spectral,rise*bell(p.x/41.)*bell((p.y+15.)/27.)*ramp(.44,.9,wisps)*(.27+.5*f.g));
  return outc;
}

// Upright torn veil with two advecting rims and receding smoke.
vec4 gate(vec2 p){
  float t=beat, open=band(t,.17,.43,.70,.825);
  float lit=band(t,.01,.32,.75,.99);
  vec2 q=(p+vec2(0.,35.))/vec2(22.,40.);
  vec3 cloud=field(vec2(q.x*.24,q.y*.3+t*.72));
  vec3 ash=field(q*.51+cloud.rg*.16-vec2(0.,t*1.12));
  float wave=.13*(cloud.g-.5)+.31*(cloud.r-.5)+.15*(ash.r-.5);
  float curve=sqrt(max(0.,1.-q.y*q.y));
  float width=(.77+wave+.11*sin(q.y*4.+t*8.))*curve*open;
  float slit=abs(q.x+.12*(cloud.b-.5)+.07*sin(5.*q.y+t*9.));
  float edge=slit-width;
  float foot=length(p*vec2(1.,2.85));
  vec4 c=veil(vec3(.10,.012,.046),bell(foot/39.)*lit*.86);
  c+=shine(amber,lit*bell(foot/29.)*(.44+.36*cloud.r));
  float body=1.-ramp(.97,1.12,abs(q.y));
  float glow=body*ramp(.15,.26,t)*(1.-ramp(.80,.84,t));
  vec3 deep=mix(vec3(.021,.008,.043),vec3(.39,.045,.069),ash.r*cloud.b+.55*bell(4.*edge));
  deep+=vec3(.23,.13,.34)*ramp(.32,.83,field(q*.35+cloud.br*.16+vec2(t*.3)).r);
  deep+=vec3(.18,.035,.01)*bell((edge+.25+wave)*13.)*ash.g;
  c=mix(c,veil(deep,1.),(1.-ramp(-.04,.04,edge))*glow);
  c+=shine(vec3(.98,.19,.04),glow*bell(edge*2.7)*(.48+.42*ash.r));
  c+=shine(amber,glow*(bell(edge*13.)+.54*bell((edge-.19-wave*.6)*20.))*(.29+ash.g));
  c+=shine(vec3(1.,.91,.54),glow*bell(edge*21.)*(.62+cloud.r));
  c+=shine(amber,bell((t-.815)*31.)*bell(p.x/20.)*bell((p.y+14.)/36.));
  return c;
}

// Phase is offset for the secondary strikes. One thunderhead spans the group.
vec4 storm(vec2 p){
  float t=beat, height=-p.y;
  float charge=band(t,.0,.22,.38,.61);
  float surge=band(t,.295,.324,.365,.50);
  float flash=bell(43.*(t-.33));
  float after=band(t,.32,.39,.53,.88);
  vec2 q=p*vec2(.014,.019);
  vec3 n=field(q+vec2(-.35*t,.44*t));
  vec3 f=field(q*1.6+n.rg*.11+vec2(t,-t*.83));
  float r=length(p*vec2(1.,2.55));
  vec4 c=vec4(0.);
  if(uCast.y<.5){
    float stormBase=bell(p.x/51.)*bell((height-110.+(n.r-.5)*16.)/16.);
    float billows=ramp(.15,.83,n.b+.41*(f.r-.48));
    float light=bell(31.*(t-.14))+bell(38.*(t-.24))+surge;
    vec3 sky=mix(vec3(.016,.022,.054),vec3(.18,.235,.35),billows);
    sky+=silver*light*billows*billows;
    float shade=bell(length(p*vec2(1.,1.4))/58.)*charge;
    c=veil(mix(vec3(.021,.025,.073),landscape(p+(n.rg-.5)*7.),.19),.68*shade);
    c+=veil(sky,stormBase*(.73+.52*billows)*charge);
    c+=shine(silver,light*bell((height-104.+12.*(n.r-.5)+3.*f.g)*.86)*bell(p.x/36.)*1.7);
  }
  float live=surge*band(height,-6.,3.,105.,119.);
  float travel=ramp(.29,.335,t);
  float s=height/108.;
  vec3 fork=field(vec2(floor(t*42.)*.078+s*.15+uCast.z,s*.88));
  float sway=(fork.r-.5)*16.+(fork.g-.5)*5.8;
  float spine=p.x+uCast.w*s+sway*ramp(.0,.17,s);
  float fringe=abs(spine+6.*(f.r-.5));
  float w=1.3+2.65*n.r+1.5*flash;
  float line=bell(spine/w)+.52*bell(fringe/(.48*w));
  float arms=min(abs(spine+6.*(n.g-.5)-(.68-s)*(31.+f.b*21.)),
    abs(spine+5.*(f.r-.5)+(.43-s)*(42.+n.b*19.)));
  float bolt=live*ramp(1.-travel-.1,1.-travel+.01,s+.02);
  c+=shine(vec3(.33,.56,1.),bolt*(.48*bell(spine/13.)+.32*bell(arms/2.5)));
  c+=shine(vec3(1.,.72,.33),bolt*(.78*line+.54*bell(arms*1.4)));
  c+=shine(vec3(.88,.96,1.),bolt*(1.62*bell(spine/(w*.49))+bell(fringe*1.24)+bell(arms*2.7)));
  float blast=r-(t-.323)*246.+(n.g-.5)*3.;
  c+=shine(vec3(1.,.74,.39),band(t,.32,.35,.40,.61)*(bell(blast*.6)+.52*bell(blast*.16)));
  float plume=ramp(-6.,2.,height)*(1.-ramp(22.,59.,height+19.*(f.r-.5)));
  vec3 flame=field(vec2(p.x*.027+f.g*.061,p.y*.012+t*1.91));
  float tongues=bell((p.x+(flame.g-.5)*9.)/(17.-10.*ramp(0.,38.,height)))*plume;
  float fire=after*tongues*(.16+1.21*flame.r+.49*n.r)*ramp(.12,.59,flame.r+.3*n.g);
  c+=veil(vec3(.83,.095,.013),fire*.78);
  c+=shine(amber,fire*ramp(.13,.74,flame.b+.34*(n.g-.5))*1.09);
  c+=shine(vec3(1.,.77,.27),bell((height-6.)/10.)*bell(p.x/10.)*(.63*fire+.36*after));
  c+=shine(vec3(1.,.88,.69),flash*1.32*bell(length(p+vec2(0.,9.))/24.));
  return c;
}

// A silver-edged fold of the map itself, with opposite spin at the receiving end.
vec4 fold(vec2 p){
  float t=beat;
  float power=band(t,0.,.26,.78,.966);
  float size=mix(.05,1.,band(t,-.06,.37,.57,.895));
  vec2 q=(p+vec2(0.,14.))*vec2(1.,1.07);
  float r=length(q), a=atan(q.y,q.x);
  float spiral=a*uCast.y+r*.118-9.7*t;
  vec3 n=field(turn(q*.013,t*uCast.y)+t*.19);
  float k=cos(spiral*3.)*.63+.36*sin(spiral*5.)+.19*(n.g-.5);
  float d=r-(24.+4.8*k+3.1*(n.r-.5))*size;
  vec2 bent=turn(q,.69*power*bell(d/14.)*uCast.y);
  vec3 terrain=landscape((bent*(1.+.23*cos(.54*d)))+vec2(0.,-14.));
  float mask=power*bell(r/(31.*size+4.));
  vec4 c=veil(mix(vec3(.036,.024,.139),terrain,.38+.24*k),.92*mask);
  c+=shine(vec3(.27,.34,.92),power*(.61*bell(d/8.)+.31*bell((d+9.)/6.)));
  float ripple=bell(d*1.3)+.58*bell((d+6.+2.*k)*1.13)+.52*bell((d-7.-n.g*3.)*1.9);
  c+=shine(mix(vec3(.47,.37,.89),silver,n.b),power*ripple*(.77+.68*k));
  float flash=bell((t-.882)*16.);
  c+=shine(silver,flash*(1.47*bell(r/10.)+.65*bell(q.y*1.7)*bell(p.x/37.)));
  if(uCast.y<0.) {
    float wave=length(p*vec2(1.,2.75))-(.51-t)*126.;
    c+=shine(silver,band(t,0.,.15,.42,.55)*(bell(wave*1.1)+.31*bell(wave*.27)));
  }
  return c;
}

vec4 vision(vec2 p){
  float t=beat, open=band(t,.24,.42,.65,.82);
  float power=band(t,.0,.23,.78,1.);
  vec2 q=(p+vec2(0.,42.+2.*sin(4.2*t)))/(21.*(.66+.34*power));
  float r=length(q);
  vec3 n=field(q*.24-vec2(.39,.21)*t);
  vec3 f=field(q*.51+vec2(.27,-.32)*t+.12*n.rb);
  float wave=length(p*vec2(1.,2.6))+(n.g-.5)*2.1;
  float ring=wave-(t-.29)*136.;
  vec4 c=veil(vec3(.13,.21,.45),.43*power*bell(wave/57.));
  c+=shine(silver,.45*band(t,.27,.39,.66,.94)*(bell(ring*.64)+.52*bell((ring+13.)*.83))*ramp(.1,.8,f.g));
  c+=shine(silver,bell(p.x/28.)*bell(p.y/7.)*power*.52);
  float z=sqrt(max(0.,1.-r*r));
  vec3 sky=landscape(p-q*(z*24.+5.));
  float swirl=field(q*.3+f.br*.13+vec2(.19*t,.36*t)).r;
  vec3 glass=mix(vec3(.052,.086,.20),vec3(.44,.45,.72),swirl*n.r+.36*f.g);
  glass+=.25*sky+.20*silver*(1.-z);
  float w=abs(q.x)/.79;
  float lid=abs(q.y-.05)-(.36*open+.01)*max(0.,1.-w*w)+.035*(n.g-.5);
  float eye=1.-ramp(-.06,.049,lid);
  vec2 gaze=q-vec2(.06*sin(t*9.),.05);
  float iris=length(gaze);
  float rays=field(vec2(atan(gaze.y,gaze.x)*.31,iris*.67+t*.14)).g;
  vec3 sclera=mix(vec3(.34,.48,.68)+silver*(.45*swirl+.35*f.r),vec3(.10,.19,.38)+silver*(.55*rays+.17*n.r),1.-ramp(.23,.28,iris));
  sclera+=silver*.38*bell((iris-.145)*38.);
  sclera=mix(sclera,vec3(.007,.018,.062),1.-ramp(.086,.126,iris));
  glass=mix(glass,sclera,eye*open);
  glass+=silver*bell(lid*27.)*band(t,.17,.28,.76,.88)*(1.-ramp(.59,.87,abs(q.x)))*(.53+.33*swirl);
  glass+=silver*(.34*bell((r-.88)*18.)+.83*bell(length(q+vec2(.35,.52))/.12));
  glass+=vec3(1.)*bell(length(q+vec2(.066,.06))/.064)*open;
  c+=veil(glass,power*(1.-ramp(.91,1.01,r))*.94);
  c+=shine(silver,power*(.68*bell((r-.978)*41.)+.21*bell((r-.95)*5.))*(.66+.48*n.r));
  return c;
}

vec4 masonry(vec2 p) {
  float t=beat, radius=uCast.y;
  vec2 q=turn(p*vec2(1.,2.6),.32)/radius;
  float d=max(abs(q.x),abs(q.y));
  float outer=max(abs(q.x)+abs(q.y),1.52*d);
  float power=band(t,.01,.23,.65,.94);
  float sweep=band(t,.29,.45,.67,.87);
  vec3 n=field(p*.015+vec2(.02,t*.43));
  float face=bell((p.y+uCast.z*ramp(.20,.78,t))*.26)*bell(p.x/(radius*.8));
  float line=bell((outer-1.42)*39.)+.68*bell((d-.73)*35.);
  vec4 c=veil(vec3(.14,.08,.048),bell(d*.75)*power*.64);
  c+=shine(amber,power*(line+.43*bell((outer-1.43)*5.))*(.44+n.r));
  c+=shine(silver,sweep*face*(.25+.68*n.g));
  float cap=length(p+vec2(0.,uCast.z));
  c+=shine(silver,bell(cap/13.)*bell((t-.76)*22.));
  return c;
}

void main(){
  vec2 p=uRect.xy+vUV*uRect.zw;
  vec4 c;
  if(uMode==0.) c=grave(p);
  else if(uMode==1.) c=gate(p);
  else if(uMode==2.) c=storm(p);
  else if(uMode==3.) c=fold(p);
  else if(uMode==4.) c=vision(p);
  else c=masonry(p);
  vec2 edge=min(vUV,1.-vUV);
  gl_FragColor=c*ramp(0.,.092,min(edge.x,edge.y));
}`;
