import * as THREE from 'three';
import type { SceneFigure } from './scene-presentation';

// BATLP0's three paintings share the same world-aligned floor UVs. Sample all
// three across joins. The source material still weights the local shade.
const turfNames = ['F_PLN02A', 'F_PLN03A', 'F_PLN04A'];
const turfShader = `
  uniform sampler2D tufts;
  uniform sampler2D clover;
  uniform sampler2D straw;
  uniform vec3 localTurf;

  vec2 fieldHash(vec2 cell) {
    vec3 p = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yzx + 33.33);
    return fract((p.xx + p.yz) * p.zy);
  }
  vec2 fieldNoise(vec2 p) {
    vec2 cell = floor(p);
    vec2 f = smoothstep(0.0, 1.0, fract(p));
    return mix(
      mix(fieldHash(cell), fieldHash(cell + vec2(1,0)), f.x),
      mix(fieldHash(cell + vec2(0,1)), fieldHash(cell + vec2(1,1)), f.x), f.y
    ) - 0.5;
  }
  vec3 plains(vec2 uv) {
    // Break the mirror axes without discontinuities or camera-dependent jitter.
    vec2 swath = fieldNoise(uv * 0.87 + vec2(3.75, 4.12));
    vec2 clump = fieldNoise(uv * 3.2 + swath + vec2(7.4, 5.2));
    vec2 roots = fieldNoise(uv * 9.5 + clump);
    vec2 p = uv + 0.26 * swath + 0.066 * clump + 0.015 * roots;
    vec3 a = texture2D(tufts, mat2(2.63, 1.48, -1.48, 2.63) * p + 0.31).rgb;
    vec3 b = texture2D(clover, mat2(1.34, -1.75, 1.75, 1.34) * p + 0.73).rgb;
    vec3 c = texture2D(straw, mat2(3.89, -0.91, 0.91, 3.89) * p + 0.18).rgb;
    vec2 coverage = smoothstep(-0.25, 0.25, swath + 0.65 * clump + 0.28 * roots);
    vec3 w = mix(vec3(coverage.x, 1.0 - coverage.x, 0.0), vec3(0,0,1), coverage.y * 0.85);
    w = mix(w, localTurf, 0.18);
    vec3 grass = a * w.x + b * w.y + c * w.z;
    vec3 hue = mix(vec3(0.68,0.88,0.98), vec3(1.13,0.88,0.75), coverage.x);
    return grass * hue * (0.89 + 0.36 * swath.y + 0.17 * clump.y);
  }
`;

type DrawnBatch = { figures: SceneFigure[]; mesh: THREE.InstancedMesh };

/** Optional Plains 1 review. Borrow loaded HQ textures and restore the exact
 * materials before the viewer changes or releases the environment. */
export function plainsDetail(
  floors: THREE.Mesh[],
  textures: ReadonlyMap<string, THREE.Texture>,
  scenery: DrawnBatch,
) {
  const turf = turfNames.map(name => textures.get(`TEXTURES/${name}.PCX`));
  if (turf.some(texture => !texture)) return;
  const bindings = floors.flatMap(floor => {
    const source = floor.material;
    if (!(source instanceof THREE.MeshBasicMaterial) || !source.map) return [];
    const index = turf.indexOf(source.map);
    if (index < 0) return [];
    const varied = source.clone();
    varied.onBeforeCompile = shader => {
      shader.uniforms.tufts = { value: turf[0] };
      shader.uniforms.clover = { value: turf[1] };
      shader.uniforms.straw = { value: turf[2] };
      shader.uniforms.localTurf = { value: new THREE.Vector3().setComponent(index, 1) };
      shader.fragmentShader = turfShader + shader.fragmentShader.replace(
        '#include <map_fragment>', 'diffuseColor.rgb *= plains(vMapUv);',
      );
    };
    varied.customProgramCacheKey = () => 'batlp0-varied-turf';
    floor.material = varied;
    return [{ floor, source, varied }];
  });
  if (!bindings.length) return;

  // One soft ground pass for scenery and up to the review's 450 figures.
  // Never bake shadows into the approved art or use the shadow for picking.
  const shadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      vertexShader: `
        varying vec2 offset;
        void main() {
          offset = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 offset;
        void main() {
          float falloff = max(0.0, 1.0 - dot(offset, offset));
          gl_FragColor = vec4(0.045, 0.033, 0.026, 0.60 * falloff * falloff);
        }`,
    }),
    scenery.figures.length + 450,
  );
  shadows.name = 'BATLP0 contact shadows';
  shadows.frustumCulled = false;
  shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shadows.count = 0;
  const transform = new THREE.Matrix4();
  function place(figure: SceneFigure, width: number) {
    transform.makeScale(width, 1, width * 0.68);
    transform.setPosition(figure.x, figure.ground, -figure.y);
    shadows.setMatrixAt(shadows.count++, transform);
  }
  for (const tree of scenery.figures) place(tree, 148);
  return {
    shadows,
    update(batches: DrawnBatch[]) {
      shadows.count = scenery.figures.length;
      for (const { figures, mesh } of batches) {
        if (!mesh.visible) continue;
        for (let i = 0; i < mesh.count; i++) {
          const figure = figures[i];
          // Legacy slots hidden below the floor can include HD replacements.
          if (!figure || mesh.instanceMatrix.array[i * 16 + 13]! < figure.ground - 1) continue;
          if (shadows.count === shadows.instanceMatrix.count) break;
          place(figure, 61);
        }
      }
      shadows.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const { floor, source, varied } of bindings) {
        floor.material = source;
        varied.dispose();
      }
      shadows.removeFromParent();
      shadows.geometry.dispose();
      shadows.material.dispose();
      shadows.dispose();
    },
  };
}
