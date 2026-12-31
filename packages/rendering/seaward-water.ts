import * as T from 'three';
import { deep } from '../core/seaward-world';

// Geometry is admitted explicitly. World markers, the party, clues and the
// authored shadow crossing stay on the main camera's layer only.
export const reflectionLayer = 1;
export const waterline = -17;
export function reflectPort(root: T.Object3D) {
  root.traverse((part) => part.layers.enable(reflectionLayer));
}

// Reflect in world space, then replace the near plane with the water surface
// (oblique near clipping, as in Three's Reflector). A small guard band lets
// nearby ripples and the next frame reproject outside the main frustum.
export function mirrorCamera(eye: T.PerspectiveCamera, mirror: T.PerspectiveCamera) {
  mirror.position.copy(eye.position);
  mirror.position.y = 2 * waterline - eye.position.y;
  mirror.quaternion.set(-eye.quaternion.x, eye.quaternion.y, -eye.quaternion.z, eye.quaternion.w);
  mirror.updateMatrixWorld();
  const projection = mirror.projectionMatrix.copy(eye.projectionMatrix);
  const m = projection.elements;
  m[0] *= 0.9;
  m[5] *= 0.9;
  const plane = new T.Plane(new T.Vector3(0, 1, 0), -waterline).applyMatrix4(
    mirror.matrixWorldInverse,
  );
  const clip = new T.Vector4(...plane.normal.toArray(), plane.constant);
  const far = new T.Vector4(Math.sign(clip.x), Math.sign(clip.y), 1, 1).applyMatrix4(
    mirror.projectionMatrixInverse.copy(projection).invert(),
  );
  const span = clip.dot(far);
  if (span < 0.001) return false;
  clip.multiplyScalar(2 / span);
  m[2] = clip.x;
  m[6] = clip.y;
  m[10] = clip.z + 1;
  m[14] = clip.w;
  mirror.projectionMatrixInverse.copy(projection).invert();
  return true;
}

export function harbourWater() {
  const target = new T.WebGLRenderTarget(1, 1, { generateMipmaps: false });
  const mirror = new T.PerspectiveCamera();
  mirror.layers.set(reflectionLayer);
  const uniforms = {
    port: { value: target.texture },
    mirrorVP: { value: new T.Matrix4() },
    time: { value: 0 },
    night: { value: 0 },
    wake: { value: new T.Vector4() },
    lamps: { value: [new T.Vector4(), new T.Vector4()] },
  };
  const sheet = new T.ShaderMaterial({
    uniforms,
    vertexShader: `
      uniform mat4 mirrorVP;
      varying vec3 world;
      varying vec4 projected;
      void main(){
        vec4 p = modelMatrix * vec4(position,1.);
        projected = mirrorVP * p;
        world = p.xyz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 world;
      varying vec4 projected;
      uniform sampler2D port;
      uniform vec4 wake;
      uniform vec4 lamps[2];
      uniform float time, night;
      float ring(vec2 p) {
        float r=length(p);
        return (1.-smoothstep(6.,55.,r))*sin(.52*r-time*3.1);
      }
      void main(){
        vec3 eye = normalize(cameraPosition - world);
        vec2 p = world.xz - vec2(night * ${deep.toFixed(1)},0.);
        float t = time * (1.-night*.38);
        // Long tidal undulation and short, crossing wind ripples.
        float a = dot(p,vec2(.045,.109))+t*1.35;
        float b = dot(p,vec2(-.084,.033))-t*.98;
        float c = dot(p,vec2(.15,.43)) + sin(a+b) - t*2.7;
        float d = dot(p,vec2(-.29,.21)) + cos(a) + t*2.1;
        float fine = sin(c)*cos(d);
        vec2 slope = vec2(sin(a)*.59+cos(b),cos(a)-sin(b)*.64) + vec2(fine,sin(d)+cos(c))*.61;
        vec2 post = vec2(abs(p.x+319.5)-220.5,abs(p.y+957.)-213.);
        float rings = ring(post);
        // The disturbance runs into the two stone stairs beside the canal.
        float stair = length(vec2(abs(p.x+320.)-208.,p.y+1072.)*vec2(1.,.51));
        rings+=sin(stair*.42+t*3.1)*(1.-smoothstep(8.,56.,stair))*(.55+.45*sin(.91*t));
        // Two receding crests. The wave train widens until it reaches the quay.
        vec2 delta = p-wake.xy;
        float aft=dot(delta,wake.zw);
        float trail=smoothstep(8.,45.,aft)*(1.-smoothstep(80.,275.,aft));
        float radial=abs(dot(delta,vec2(wake.w,-wake.z)))-12.-.41*aft;
        float foam=trail*exp(-abs(radial)*.061)*(.6+.4*sin(radial*.71-t*2.));
        slope += vec2(rings+foam*2.,rings*.56+foam*sign(delta.y)*2.6);
        float dist=length(world-cameraPosition);
        vec3 n=normalize(vec3(.048*slope.x,1.,.055*slope.y));
        float fresnel=pow(1.-clamp(dot(n,eye),0.,1.),3.);
        vec2 uv=projected.xy/projected.w*.5+.5;
        vec2 refractUV=uv+vec2(.0028,.006)*slope*clamp(310./dist,.27,1.22);
        vec3 reflected=texture2D(port,clamp(refractUV,.001,.999)).rgb;
        float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));
        float cover=smoothstep(0.,.04,edge)*step(0.,projected.w);
        vec3 tide=mix(vec3(.014,.110,.132),vec3(.003,.026,.057),night);
        vec3 col=mix(tide*(.94+.14*slope.y),reflected*vec3(.66,.83,.88),cover*(.40+.48*fresnel));
        vec3 ray = reflect(-eye,n);
        float sparkle=pow(max(0.,dot(ray,normalize(vec3(-.57,.72,.39)))),120.);
        col+=sparkle*mix(vec3(1.,.67,.31),vec3(.24,.51,.72),night);
        for(int i=0;i<2;i++){
          vec3 toLamp=lamps[i].xyz-world;
          float streak=pow(max(0.,dot(ray,normalize(toLamp))),52.);
          col+=vec3(1.,.48,.13)*streak*lamps[i].w*min(1.,36000./dot(toLamp,toLamp));
        }
        float glints=smoothstep(.84,1.,fine)*smoothstep(.25,1.35,slope.x)*(.13+.22*fresnel);
        col+=vec3(.33,.51,.52)*(foam+.054*max(0.,rings)+glints);
        vec3 mist=mix(vec3(.48,.25,.14),vec3(.032,.086,.14),night);
        gl_FragColor=vec4(mix(col,mist,smoothstep(550.,2200.,dist)),1.);
        #include <colorspace_fragment>
      }`,
  });
  const previous = new T.Vector3(),
    facing = new T.Quaternion();
  let fresh = false,
    last = -Infinity;
  return {
    sheet,
    uniforms,
    target,
    invalidate() {
      fresh = false;
    },
    draw(
      renderer: T.WebGLRenderer,
      scene: T.Scene,
      eye: T.PerspectiveCamera,
      time: number,
      night: boolean,
      economy: boolean,
    ) {
      const changed = uniforms.night.value !== Number(night);
      uniforms.time.value = time;
      uniforms.night.value = Number(night);
      const width = Math.min(economy ? 352 : 544, Math.round(renderer.domElement.width * 0.5));
      const height = Math.round(width / eye.aspect);
      const moved = previous.distanceToSquared(eye.position);
      const rotation = Math.abs(facing.dot(eye.quaternion));
      const interval = economy ? 0.103 : 0.052;
      if (
        fresh &&
        !changed &&
        target.width === width &&
        target.height === height &&
        time - last < interval &&
        rotation > 0.999 &&
        moved < (economy ? 340 : 60)
      )
        return false;
      if (!mirrorCamera(eye, mirror)) return false;
      target.setSize(width, height);
      uniforms.mirrorVP.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse);
      const saved = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, mirror);
        previous.copy(eye.position);
        facing.copy(eye.quaternion);
        last = time;
        fresh = true;
        return true;
      } finally {
        renderer.setRenderTarget(saved);
      }
    },
    dispose() {
      sheet.dispose();
      target.dispose();
    },
  };
}
