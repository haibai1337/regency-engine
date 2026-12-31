import * as T from 'three';
import type { HarbourWorkshop } from './seaward-view';
import { harbourWater, reflectionLayer, reflectPort } from './seaward-water';
import { deep } from '../core/seaward-world';
import { portFinishes } from './seaward-finishes';

export function wind(t: number) {
  return 0.48 + 0.25 * Math.sin(t * 1.8) + 0.27 * Math.sin(t * 0.93 + Math.sin(t * 1.22));
}

// Mist is confined to the water and the arcade. No fog screen over the HUD.
function vapour(root: T.Group, cold: boolean, tools: HarbourWorkshop) {
  const group = tools.group(root);
  const haze = tools.canvasMap(256, 64, (c) => {
    for (let i = 0; i < 60; i++) {
      const x = 27 + ((i * 79) % 202),
        y = 22 + 8 * Math.sin(i * 3.47);
      const g = c.createRadialGradient(x, y, 1, x, y, 23);
      g.addColorStop(0, '#ffffff27');
      g.addColorStop(1, '#ffffff00');
      c.fillStyle = g;
      c.fillRect(x - 23, y - 23, 46, 46);
    }
  });
  const drift = new T.MeshBasicMaterial({
    map: haze,
    transparent: true,
    opacity: cold ? 0.28 : 0.12,
    depthWrite: false,
    color: cold ? 0x97bdd5 : 0xffe6bf,
    side: T.DoubleSide,
  });
  const bands = [-823, -1085, -395, 40, -1610].map((z, i) =>
    tools.put(
      group,
      new T.Mesh(new T.PlaneGeometry(i < 2 ? 550 : 880, cold ? 86 : 57), drift),
      0,
      -5,
      z,
    ),
  );
  const beam = tools.canvasMap(128, 256, (c) => {
    for (let j = 0; j < 256; j++) {
      const radius = 7 + j * 0.2,
        a = c.createLinearGradient(64 - radius, 0, 64 + radius, 0);
      a.addColorStop(0, '#ffffff00');
      a.addColorStop(0.5, '#fff');
      a.addColorStop(1, '#ffffff00');
      c.globalAlpha = 0.6 * Math.sin((Math.PI * j) / 256) * (1 - j / 256);
      c.fillStyle = a;
      c.fillRect(0, j, 128, 1);
    }
  });
  for (const d of [-1, 1]) {
    const shaft = tools.put(
      group,
      new T.Mesh(
        new T.PlaneGeometry(90, 145),
        new T.MeshBasicMaterial({
          map: beam,
          transparent: true,
          blending: T.AdditiveBlending,
          opacity: cold ? 0.56 : 0.4,
          depthWrite: false,
          color: cold ? 0x90dafa : 0xffcf84,
          side: T.DoubleSide,
        }),
      ),
      -845,
      52,
      -960 + 52 * d,
    );
    shaft.rotation.z = -0.65;
  }
  return (time: number, economy: boolean, show: boolean) => {
    group.visible = show;
    bands.forEach((plane, i) => {
      plane.visible = !economy || i < 2;
      plane.position.x =
        (i === 3 ? 660 : -320) + Math.sin(time * (cold ? 0.14 : 0.24) + i * 4.27) * 110;
      plane.position.y = -4 + Math.sin(time * 0.49 + i) * 6;
      plane.rotation.y = 0.27 * Math.sin(time * 0.18 + i);
    });
  };
}

export function harbourLight(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  hall: T.Group[],
  terrain: T.Group,
  sun: T.DirectionalLight,
  sky: T.HemisphereLight,
  key: T.PointLight,
  tools: HarbourWorkshop,
  surfaces: T.Mesh[],
) {
  const water = harbourWater();
  const finishes = portFinishes(tools);
  hall.forEach(finishes.add);
  const original = surfaces.map((s) => s.material);
  const fog = hall.map((root, i) => vapour(root, !!i, tools));
  const fire = tools.canvasMap(64, 128, (c) => {
    const heat = c.createLinearGradient(0, 0, 0, 128);
    heat.addColorStop(0, '#ff760000');
    heat.addColorStop(0.45, '#ffd82e96');
    heat.addColorStop(0.78, '#fffada');
    heat.addColorStop(1, '#ff811600');
    c.fillStyle = heat;
    c.beginPath();
    c.moveTo(32, 0);
    c.bezierCurveTo(22, 62, -4, 115, 31, 127);
    c.bezierCurveTo(66, 115, 43, 69, 32, 0);
    c.fill();
  });
  const wickMaterial = new T.SpriteMaterial({
    map: fire,
    depthWrite: false,
    blending: T.AdditiveBlending,
    opacity: 0.81,
  });
  const fixtures = hall.map((root) => {
    const lights: {
      halo: T.Sprite;
      wick: T.Sprite;
      size: number;
      x: number;
      pos: T.Vector3;
      strength: number;
      distance: number;
    }[] = [];
    root.traverse((o) => {
      if (o instanceof T.Sprite && o.scale.x >= 80 && o.layers.isEnabled(reflectionLayer)) {
        const wick = new T.Sprite(wickMaterial);
        reflectPort(wick);
        lights.push({
          halo: o,
          wick,
          x: o.position.x,
          size: o.scale.x,
          pos: o.getWorldPosition(new T.Vector3()),
          strength: 0,
          distance: 0,
        });
      }
      if (
        o instanceof T.Mesh &&
        (o.material instanceof T.MeshLambertMaterial || o.material instanceof T.MeshPhongMaterial)
      ) {
        o.receiveShadow = true;
        o.castShadow = !(
          o.geometry instanceof T.TorusGeometry || o.geometry instanceof T.SphereGeometry
        );
      }
    });
    for (const { halo, wick } of lights) halo.parent!.add(wick);
    return lights;
  });
  // Two real lights, irrespective of how many lanterns are in sight.
  const pools = water.uniforms.lamps.value.map(() => {
    const light = new T.PointLight(0xffab55, 0, 246, 1);
    scene.add(light);
    return light;
  });
  [sky, key, sun, ...pools].forEach(reflectPort);
  scene.add(sun.target);
  const shadow = sun.shadow;
  shadow.camera.layers.enable(reflectionLayer);
  Object.assign(shadow.camera, {
    left: -548,
    right: 548,
    top: 548,
    bottom: -548,
    near: 12,
    far: 1960,
  });
  shadow.camera.updateProjectionMatrix();
  shadow.mapSize.set(1024, 1024);
  shadow.bias = -0.00032;
  shadow.normalBias = 1.1;
  shadow.radius = 1.35;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.info.autoReset = false;
  // Use fewer facets for repeated fittings. The silhouettes of the
  // character meshes, masonry, arches and clinker-built boats are unchanged.
  const coarse = new Map<T.BufferGeometry, T.BufferGeometry>();
  const fittings: { mesh: T.InstancedMesh; fine: T.BufferGeometry; low: T.BufferGeometry }[] = [];
  for (const root of hall)
    root.traverse((o) => {
      if (!(o instanceof T.InstancedMesh)) return;
      const fine = o.geometry;
      if (!coarse.has(fine)) {
        if (fine instanceof T.CylinderGeometry)
          coarse.set(fine, new T.CylinderGeometry(1, 1, 1, 7));
        else if (fine instanceof T.SphereGeometry) coarse.set(fine, new T.SphereGeometry(1, 7, 5));
        else if (fine instanceof T.TorusGeometry && fine.parameters.arc === 2 * Math.PI)
          coarse.set(fine, new T.TorusGeometry(1, 0.085, 4, 12));
        else return;
      }
      fittings.push({ mesh: o, fine, low: coarse.get(fine)! });
    });

  // Keep the real sector triangles for both height and lighting. The source
  // material remains the authority for equipment-based illumination.
  const paving = new Map<T.MeshBasicMaterial, T.MeshPhongMaterial>();
  const floors: { mesh: T.Mesh; source: T.MeshBasicMaterial; stone: T.MeshPhongMaterial }[] = [];
  for (const mesh of terrain.children) {
    if (!(mesh instanceof T.Mesh) || mesh.userData.kind !== 'floor') continue;
    const source = mesh.material as T.MeshBasicMaterial;
    mesh.geometry.computeVertexNormals();
    mesh.receiveShadow = true;
    const wet = mesh.geometry.attributes.position!.getX(0) > deep / 2;
    if (!paving.has(source)) {
      const map = source.map!.clone();
      map.magFilter = T.LinearFilter;
      map.anisotropy = 4;
      map.needsUpdate = true;
      const stone = new T.MeshPhongMaterial({
        map,
        side: T.DoubleSide,
        color: source.color,
        specular: wet ? 0x657f8e : 0x282425,
        shininess: wet ? 34 : 13,
        bumpMap: map,
        bumpScale: wet ? 0.44 : 0.21,
      });
      paving.set(source, stone);
    }
    floors.push({ mesh, source, stone: paving.get(source)! });
  }
  const warm = new T.FogExp2(0xd79872, 0.00087);
  const cool = new T.FogExp2(0x244057, 0.00129);
  let enabled = false,
    lastShadow = -Infinity,
    lastTime = 0,
    economy = false,
    slow = 0,
    frames = 0;
  let reflected = false,
    shadowed = false;
  const anchor = new T.Vector3();
  function set(hd: boolean) {
    enabled = hd;
    finishes.set(hd);
    for (const { mesh, fine, low } of fittings) mesh.geometry = hd ? low : fine;
    renderer.shadowMap.enabled = sun.castShadow = hd;
    renderer.shadowMap.needsUpdate = hd;
    water.invalidate();
    lastShadow = -Infinity;
    frames = slow = 0;
    for (const light of pools) light.visible = hd;
    for (const { mesh, source, stone } of floors) mesh.material = hd ? stone : source;
    surfaces.forEach((mesh, i) => (mesh.material = hd ? water.sheet : original[i]!));
    fixtures.flat().forEach(({ halo, size, x, wick }) => {
      halo.scale.set(size, size, 1);
      halo.position.x = x;
      wick.visible = hd;
    });
    fog.forEach((draw) => draw(0, false, false));
    if (!hd) {
      sun.position.set(-220, 380, 100);
      sun.target.position.set(0, 0, 0);
      sun.intensity = 2;
      sky.intensity = 1.8;
      sky.groundColor.setHex(0x695846);
    }
  }
  return {
    set,
    wake: water.uniforms.wake.value,
    get hd() {
      return enabled;
    },
    get stats() {
      return {
        enabled,
        economy,
        reflected,
        shadowed,
        width: water.target.width,
        height: water.target.height,
      };
    },
    before(camera: T.PerspectiveCamera, cold: boolean, t: number, reading: boolean) {
      renderer.info.reset();
      reflected = shadowed = false;
      if (!enabled) {
        scene.updateMatrixWorld();
        return;
      }
      const dt = t - lastTime;
      lastTime = t;
      if (!reading && dt > 0 && dt < 0.16) {
        if (dt > 0.036) slow++;
        if (++frames === 60) {
          if (slow >= 12) economy = true;
          else if (slow < 2 && dt < 0.024) economy = false;
          frames = slow = 0;
        }
      }
      const view = camera.position;
      const gust = wind(t);
      const lamps = fixtures[+cold]!;
      lamps.forEach((source) => {
        const { halo, pos, size, wick } = source;
        const i = pos.z * 0.07;
        const strength =
          0.94 + 0.055 * Math.sin(13 * t + i) + 0.071 * Math.sin(7 * t + 2 * i) - 0.086 * gust;
        source.strength = strength;
        source.distance = view.distanceToSquared(pos);
        halo.scale.set(size * strength * 1.25, size * strength * (1.3 + 0.28 * gust), 1);
        halo.position.x = source.x + Math.sin(i + t * 4.1) * gust * 1.5;
        wick.position.copy(halo.position);
        const azimuth = Math.atan2(view.x - pos.x, view.z - pos.z);
        wick.position.x += 6.7 * Math.sin(azimuth);
        wick.position.z += 6.7 * Math.cos(azimuth);
        wick.scale.set(6 * strength, 16 * strength + 2 * Math.cos(t * 9 + i), 1);
      });
      lamps.sort((a, b) => a.distance - b.distance);
      pools.forEach((light, i) => {
        const { pos, strength } = lamps[i]!;
        light.position.copy(pos);
        light.intensity = strength * (cold ? 327 : 137);
        light.color.setHex(cold ? 0xffab54 : 0xffb661);
        water.uniforms.lamps.value[i]!.set(pos.x, pos.y, pos.z, strength);
      });
      fog[+cold]!(t, economy, true);
      scene.fog = cold ? cool : warm;
      sky.color.setHex(cold ? 0x95bdf4 : 0xfff0db);
      sky.groundColor.setHex(cold ? 0x876f7a : 0x946752);
      sky.intensity = cold ? 1.48 : 1.55;
      sun.color.setHex(cold ? 0x82c4ff : 0xffca8d);
      sun.intensity = cold ? 1.7 : 2.55;
      for (const [base, mat] of paving)
        mat.color.copy(base.color).multiplyScalar(cold ? 1.48 : 1.16);
      if (t - lastShadow > (economy ? 0.13 : 0.067) || anchor.distanceToSquared(view) > 72 * 72) {
        anchor.copy(view);
        const x = 32 * Math.round(view.x / 32),
          z = 32 * Math.round(view.z / 32);
        sun.target.position.set(x, 40, z);
        sun.position.set(x - 610, 843, z + 418);
        renderer.shadowMap.needsUpdate = shadowed = true;
        lastShadow = t;
      }
      scene.updateMatrixWorld();
      reflected = water.draw(renderer, scene, camera, t, cold, economy);
    },
    dispose() {
      set(false);
      wickMaterial.dispose();
      fire.dispose();
      finishes.dispose();
      coarse.forEach((g) => g.dispose());
      shadow.dispose();
      water.dispose();
      for (const m of paving.values()) {
        m.map?.dispose();
        m.dispose();
      }
    },
  };
}
