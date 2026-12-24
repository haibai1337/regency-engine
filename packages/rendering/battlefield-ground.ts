import * as THREE from 'three';
import type { BattlefieldSceneId } from '../import-tools/battlefield';
import { plainsDetail } from './battlefield-plains';

// Sample each secondary surface twice within its own painting. Vary scale and
// orientation in world UVs without introducing another sampler or frame input.
const surface = `
  vec2 p = vMapUv;
  vec2 drift = sin(mat2(1.3, 0.8, -0.7, 1.5) * p);
  p += 0.17 * drift + 0.036 * sin(p.yx * 5.2 + drift);
  vec3 first = texture2D(map, mat2(1.35, 0.41, -0.41, 1.35) * p).rgb;
  vec3 second = texture2D(map, mat2(1.91, -0.53, 0.53, 1.91) * p + 0.37).rgb;
  diffuseColor.rgb *= mix(first, second, 0.48 + 0.27 * drift.x);
`;

export function variedGround(
  id: BattlefieldSceneId,
  floors: THREE.Mesh[],
  textures: ReadonlyMap<string, THREE.Texture>,
  scenery: Parameters<typeof plainsDetail>[2],
) {
  if (id === 'BATLP0') return plainsDetail(floors, textures, scenery);

  // Bind the three approved sampler slots to the local ground paintings.
  // Single-material fields sample the same painting at three scales. Never
  // mix water, banks, cobbles, rock outcrops or wall panels into the soil.
  const names =
    id[4] === 'P'
      ? ['PLN02A', 'PLN03A', 'PLN04A']
      : id[4] === 'W'
        ? ['FRS02A', 'FRS01B']
        : id[4] === 'M'
          ? ['MTN04A', 'MTN02A', 'MTN03A', 'MTN01A']
          : ['SWP02A', 'SWP03A', 'SWP04A'];
  const soils = names.flatMap((name) => {
    const texture = textures.get(`TEXTURES/F_${name}.PCX`);
    return texture ? [texture] : [];
  });
  if (!soils.length) return;
  const layers = new Map<string, THREE.Texture>();
  for (let i = 0; i < 3; i++) layers.set(`TEXTURES/F_PLN0${i + 2}A.PCX`, soils[i % soils.length]!);
  const primary = plainsDetail(floors, layers, scenery);
  if (!primary) return;
  const secondary = new Set(
    [...textures].flatMap(([name, texture]) =>
      /^TEXTURES\/(F_(SWP|MTN|WATR|RVR)|X_ROK)/.test(name) && !soils.includes(texture) ? [texture] : [],
    ),
  );
  const bindings = floors.flatMap((floor) => {
    const source = floor.material;
    if (!(source instanceof THREE.MeshBasicMaterial) || !source.map || !secondary.has(source.map))
      return [];
    const varied = source.clone();
    varied.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', surface);
    };
    varied.customProgramCacheKey = () => 'battlefield-local-surface';
    floor.material = varied;
    return [{ floor, source, varied }];
  });
  return {
    ...primary,
    dispose() {
      for (const { floor, source, varied } of bindings) {
        floor.material = source;
        varied.dispose();
      }
      primary.dispose();
    },
  };
}
