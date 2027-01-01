import * as THREE from 'three';
import { battleProbe } from './battlefield-profile';
import type { SceneImage } from './battlefield-art';
import { sceneTexture } from './battlefield-geometry';
export type SceneFigure = {
  id: string;
  label: string;
  source: string;
  x: number;
  y: number;
  nativeType?: number;
  group?: string;
  facing: number;
  phase: number;
  kind: number;
  ground: number;
};
type Figure = SceneFigure;
type FrameGeometry = Omit<SceneImage, 'rgba'>;
export function percentiles(samples: number[]) {
  const values = [...samples].sort((a, b) => a - b);
  const p = (n: number) =>
    values.length ? values[Math.min(values.length - 1, Math.ceil(values.length * n) - 1)]! : 0;
  return { p50: p(0.5), p95: p(0.95), p99: p(0.99) };
}
/** HD full-bright presentation for the source-backed SeeInDark effect; no new light passes. */
export function sceneIllumination(roots: THREE.Object3D[]) {
  const colors = new Map<THREE.MeshBasicMaterial, THREE.Color>();
  for (const root of roots) root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material])
      if (material instanceof THREE.MeshBasicMaterial && !colors.has(material)) colors.set(material, material.color.clone());
  });
  let lit: boolean | 'azrai' = false;
  return {
    set(active: boolean | 'azrai') {
      if (lit === active) return;
      for (const [material, original] of colors) {
        if (active==='azrai') material.color.setRGB(Math.min(1,original.r*1.5),
          Math.min(1,original.g*1.5),Math.min(1,original.b*1.5));
        else if (active) material.color.setScalar(1);
        else material.color.copy(original);
      }
      lit = active;
    },
    dispose() { colors.clear(); },
  };
}
function atlas<T extends FrameGeometry>(
  images: SceneImage[], maxTexture: number, coverage: boolean, frameData: (image: SceneImage) => T,
) {
  // Align roster cells to the coarsest sampled mip. Even at an eightfold
  // reduction a full transparent texel separates adjacent silhouettes.
  const padding = coverage ? 8 : 2;
  const start = performance.now();
  const span = (size: number) => (coverage ? Math.ceil(size / 8) * 8 : size) + 2 * padding;
  const cw = span(Math.max(...images.map((f) => f.width))),
    ch = span(Math.max(...images.map((f) => f.height)));
  const columns = Math.ceil(Math.sqrt((images.length * ch) / cw)),
    rows = Math.ceil(images.length / columns);
  let width = columns * cw, height = rows * ch;
  const positions = images.map((_, i) => ({ x: (i % columns) * cw, y: Math.floor(i / columns) * ch }));
  // The Gorgon's tallest frame is much larger than the item and torch sprites.
  // Pack large unmipped sheets by height without changing source frame indices.
  if (!coverage && width * height > 4096 * 4096) {
    const area = images.reduce((n, image) => n + span(image.width) * span(image.height), 0);
    const limit = Math.min(maxTexture, Math.max(cw, Math.ceil(Math.sqrt(area) * 1.15)));
    let left = 0, top = 0, rowHeight = 0;
    for (const i of images.map((_, i) => i).sort((a,b) => images[b]!.height - images[a]!.height)) {
      const image = images[i]!;
      if (left + span(image.width) > limit) { left = 0; top += rowHeight; rowHeight = 0; }
      positions[i] = { x: left, y: top };
      left += span(image.width);
      rowHeight = Math.max(rowHeight, span(image.height));
    }
    width = limit;
    height = top + rowHeight;
  }
  if (width > maxTexture || height > maxTexture)
    throw Error('Original animation atlas exceeds GPU texture limit');
  const rgba = new Uint8Array(width * height * 4);
  const frames = images.map((image, i) => {
    const x = positions[i]!.x + padding,
      y = positions[i]!.y + padding;
    for (let row = 0; row < image.height; row++)
      rgba.set(
        image.rgba.subarray(row * image.width * 4, (row + 1) * image.width * 4),
        ((y + row) * width + x) * 4,
      );
    return { image: frameData(image), x, y };
  });
  const texture = sceneTexture({ width, height, rgba, scale: 5, pivot: 0 });
  texture.generateMipmaps = coverage;
  texture.minFilter = coverage ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  battleProbe()?.span('atlas', start);
  return { frames, texture, width, height, bytes: rgba.length };
}
export function billboardBatch(images: SceneImage[], capacity: number, maxTexture: number, coverage = false) {
  return makeBatch(atlas(images, maxTexture, coverage, (image) => image), capacity, coverage);
}

// The roster can have hundreds of frames per company. Keep the packed pixels
// for rendering and picking, and release the individual decoded RGBA arrays.
export function rosterBillboardBatch(images: SceneImage[], capacity: number, maxTexture: number) {
  const sheet = atlas(images, maxTexture, true, ({ width, height, pivot, baseline, scale }) =>
    ({ width, height, pivot, baseline, scale }));
  const batch = makeBatch(sheet, capacity, true);
  // Slots can change owners, and combat mutates figures in place. Compare the
  // actual inputs to each transform, independently of the current atlas cell.
  const positions: { x: number; y: number; ground: number; cx: number; cz: number; mirror: boolean }[] = [];
  let transforms = false, cells = false;
  const set: typeof batch.set = (i, frame, figure, camera, ground, mirror = false) => {
    const last = positions[i], { x, y } = figure, { x: cx, z: cz } = camera.position;
    const prior = batch.current[i], next = sheet.frames[frame]!;
    const a = prior?.image, b = next.image;
    if (!last || last.x !== x || last.y !== y || last.ground !== ground ||
        last.cx !== cx || last.cz !== cz || last.mirror !== mirror ||
        !a || a.pivot !== b.pivot || a.baseline !== b.baseline ||
        a.width !== b.width || a.height !== b.height || a.scale !== b.scale) {
      batch.setTransform(i, frame, figure, camera, ground, mirror);
      transforms = true;
    }
    if (prior !== next || last?.mirror !== mirror) {
      batch.setCell(i, frame, mirror);
      cells = true;
    }
    if (!last) positions[i] = { x, y, ground, cx, cz, mirror };
    else {
      last.x = x; last.y = y; last.ground = ground;
      last.cx = cx; last.cz = cz; last.mirror = mirror;
    }
  };
  function finish() {
    const { mesh, figures } = batch;
    if (transforms || mesh.count !== figures.length) mesh.boundingSphere = null;
    mesh.count = figures.length;
    mesh.visible = mesh.count > 0;
    if (transforms) mesh.instanceMatrix.needsUpdate = true;
    if (cells) batch.rect.needsUpdate = true;
    transforms = cells = false;
  }
  return { ...batch, set, finish };
}

function makeBatch<T extends FrameGeometry>(
  sheet: ReturnType<typeof atlas<T>>, capacity: number, coverage: boolean,
) {
  const geometry = new THREE.PlaneGeometry(1, 1);
  const rect = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
    THREE.DynamicDrawUsage,
  );
  geometry.setAttribute('atlasRect', rect);
  const material = new THREE.MeshBasicMaterial({
    map: sheet.texture,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute vec4 atlasRect;\n' + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      '#include <uv_vertex>\nvMapUv = atlasRect.xy + uv * atlasRect.zw;',
    );
    if (coverage) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `vec2 footprint = fwidth(vMapUv) * vec2(textureSize(map, 0));
         float lod = clamp(log2(max(max(footprint.x, footprint.y), 1.0)), 0.0, 3.0);
         vec4 actor = textureLod(map, vMapUv, lod);
         actor.a = min(1.0, actor.a * (1.0 + lod * 0.12));
         diffuseColor *= actor;`,
      );
    }
  };
  material.customProgramCacheKey = () => coverage ? 'birthright-roster-atlas-v1' : 'birthright-original-atlas-v1';
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const object = new THREE.Object3D();
  const current: typeof sheet.frames = [];
  const setTransform = (
    i: number,
    frame: number,
    figure: Figure,
    camera: THREE.Camera,
    ground: number,
    mirror = false,
  ) => {
    const f = sheet.frames[frame]!,
      scale = 5 / f.image.scale;
    const angle = Math.atan2(camera.position.x - figure.x, camera.position.z + figure.y);
    const offset = (f.image.width / 2 - f.image.pivot) * scale * (mirror ? -1 : 1);
    object.position.set(
      figure.x + Math.cos(angle) * offset,
      ground +
        (f.image.height / 2 - (f.image.height - (f.image.baseline ?? f.image.height))) * scale,
      -figure.y - Math.sin(angle) * offset,
    );
    object.rotation.set(0, angle, 0);
    object.scale.set(f.image.width * scale, f.image.height * scale, 1);
    object.updateMatrix();
    mesh.setMatrixAt(i, object.matrix);
  };
  const setCell = (i: number, frame: number, mirror: boolean) => {
    const f = sheet.frames[frame]!;
    rect.setXYZW(
      i,
      (f.x + (mirror ? f.image.width : 0)) / sheet.width,
      (f.y + f.image.height) / sheet.height,
      (f.image.width / sheet.width) * (mirror ? -1 : 1),
      -f.image.height / sheet.height,
    );
    current[i] = f;
  };
  const set: typeof setTransform = (i, frame, figure, camera, ground, mirror = false) => {
    setTransform(i, frame, figure, camera, ground, mirror);
    setCell(i, frame, mirror);
  };
  function alphaAt(instance: number, px: number, py: number) {
    const { x, y } = current[instance]!;
    return sheet.texture.image.data![((y + py) * sheet.width + x + px) * 4 + 3]!;
  }
  return { mesh, sheet, set, setTransform, setCell, rect, current, alphaAt, figures: [] as Figure[] };
}

/** Original ten-panel order; modern equirectangular projection is an explicit approximation. */
export function originalPanorama(
  art: { scene: { panorama: string[] }; images: Map<string, SceneImage> },
  fillers?: { upper: string; lower: string },
) {
  const image = (name: string) => {
    const id = `TEXTURES/${name.toUpperCase()}.PCX`,
      decoded = art.images.get(id);
    if (!decoded) throw Error(`Missing panorama material ${id}`);
    return decoded;
  };
  const stem = art.scene.panorama.at(-1)!.slice(0, -1),
    upper = image(fillers?.upper ?? `${stem}Z`),
    lower = image(fillers?.lower ?? `${stem}X`);
  const panoramaWidth = 2560,
    panoramaHeight = 512,
    panorama = new Uint8Array(panoramaWidth * panoramaHeight * 4);
  art.scene.panorama.forEach((name, panel) => {
    const im = image(name);
    for (let y = 0; y < panoramaHeight; y++)
      for (let x = 0; x < 256; x++) {
        // Equirectangular v increases toward the zenith. Place the source horizon near latitude zero.
        const elevation = (y / (panoramaHeight - 1) - 0.5) * Math.PI;
        const sy = Math.floor(236 - (elevation * 256) / (Math.PI / 3));
        const source = sy < 0 ? upper : sy >= 256 ? lower : im;
        const row = sy < 0 ? 48 + (-sy % 208) : sy % 256;
        const pixel = (row * 256 + x) * 4;
        panorama.set(
          source.rgba.subarray(pixel, pixel + 4),
          (y * panoramaWidth + panel * 256 + x) * 4,
        );
      }
  });
  const sky = sceneTexture({
    width: panoramaWidth,
    height: panoramaHeight,
    rgba: panorama,
    scale: 5,
    pivot: 0,
  });
  sky.mapping = THREE.EquirectangularReflectionMapping;
  return sky;
}
