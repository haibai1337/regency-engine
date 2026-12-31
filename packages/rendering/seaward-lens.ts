import * as T from 'three';

// Only the face shots use an offscreen main view. The exploration path goes
// directly to the native canvas. Dialogues and all HUD type remain in HTML.
export function portraitLens(renderer: T.WebGLRenderer) {
  const view = new T.WebGLRenderTarget(1, 1, {
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: 2,
  });
  const shader = new T.ShaderMaterial({
    uniforms: {
      frame: { value: view.texture },
      depth: { value: view.depthTexture },
      pixel: { value: new T.Vector2() },
      focus: { value: 0 },
      range: { value: new T.Vector2() },
    },
    depthWrite: false,
    depthTest: false,
    vertexShader: `
      varying vec2 coord;
      void main(){
        coord=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader: `
      uniform sampler2D frame, depth;
      uniform vec2 pixel,range;
      uniform float focus;
      varying vec2 coord;
      void main(){
        vec3 base=texture2D(frame,coord).rgb;
        float z=texture2D(depth,coord).x;
        float dist=range.x*range.y/mix(range.y,range.x,z);
        float blur=smoothstep(focus*1.3,focus*3.1,dist);
        vec3 colour=base;
        vec3 glow=vec3(0.);
        for(int i=0;i<12;i++){
          float a=float(i)*2.399963;
          vec2 off=pixel*sqrt(float(i)+1.)*vec2(cos(a),sin(a));
          vec3 nearTap=texture2D(frame,coord+off*blur*1.23).rgb;
          colour+=nearTap;
          vec3 shine=texture2D(frame,coord+off*3.4).rgb;
          glow+=shine*smoothstep(.72,.93,dot(shine,vec3(.28,.61,.11)));
        }
        gl_FragColor=vec4(colour/13.+glow*.012,1.);
        #include <colorspace_fragment>
      }`,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), shader);
  quad.frustumCulled = false;
  const screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    render(scene: T.Scene, camera: T.PerspectiveCamera, focus: number) {
      if (focus === 0) {
        renderer.render(scene, camera);
        return;
      }
      const { width, height } = renderer.domElement;
      view.setSize(width, height);
      shader.uniforms.pixel!.value.set(1 / width, 1 / height);
      shader.uniforms.range!.value.set(camera.near, camera.far);
      shader.uniforms.focus!.value = focus;
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(view);
        renderer.render(scene, camera);
      } finally {
        renderer.setRenderTarget(previous);
      }
      renderer.render(quad, screen);
    },
    dispose() {
      quad.geometry.dispose();
      shader.dispose();
      view.dispose();
    },
  };
}
