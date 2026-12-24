import * as THREE from 'three';
import {
  cellPosition,
  movementRoute,
  type MovementUnit,
  type MovementPlan,
  unitPosition,
} from '../core/tactical-movement';

/** Visual guides only; no movement legality or figure collision lives here. */
export function movementGuides(
  floorAt?: (x: number, y: number) => number,
  cells: readonly { blocked: boolean }[] = [],
) {
  const group = new THREE.Group();
  const ground = floorAt ?? (() => 0);
  // Sample the original floor along each guide. This also follows lowered
  // river banks and raised ridges without moving the logical grid in X/Y.
  function segment(x: number, y: number, endX: number, endY: number, lift: number) {
    const points = [x, ground(x, y) + lift, -y];
    const steps = floorAt ? Math.ceil(Math.max(Math.abs(x - endX), Math.abs(y - endY)) / 48) : 1;
    for (let i = 1; i <= steps; i++) {
      const px = x + (endX - x) * i / steps;
      const py = y + (endY - y) * i / steps;
      const height = ground(px, py) + lift;
      points.push(px, height, -py);
      if (i < steps) points.push(px, height, -py);
    }
    return points;
  }
  const grid: number[] = [];
  for (let x = -1920; x <= 1920; x += 768) grid.push(...segment(x, -1152, x, 1152, 2));
  for (let y = -1152; y <= 1152; y += 384) grid.push(...segment(-1920, y, 1920, y, 2));
  const lines = (vertices: number[], color: number, opacity = 1) =>
    new THREE.LineSegments(
      new THREE.BufferGeometry().setAttribute(
        'position',
        new THREE.Float32BufferAttribute(vertices, 3),
      ),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthTest: false }),
    );
  const boundaries = lines(grid, 0xcbb986, 0.45);
  boundaries.renderOrder = 10;
  group.add(boundaries);
  const crosses: number[] = [];
  cells.forEach((cell, index) => {
    if (!cell.blocked) return;
    const { x, y } = cellPosition(index);
    crosses.push(...segment(x - 216, y - 24, x + 216, y + 408, 4));
    crosses.push(...segment(x - 216, y + 408, x + 216, y - 24, 4));
  });
  if (crosses.length) group.add(lines(crosses, 0xf18a64, 0.9));
  // Four selected units, one active edge and up to eight 14-edge paths each.
  const capacity = 4 * (1 + 8 * 14) * (floorAt ? 16 : 1);
  const path = lines(Array(capacity * 6).fill(0), 0xf6cf6d),
    preview = lines(Array((floorAt ? 4 * 14 * 16 : 128) * 6).fill(0), 0x96d9ee);
  path.renderOrder = 11;
  preview.renderOrder = 12;
  group.add(path, preview);
  const rings = new THREE.InstancedMesh(
    new THREE.RingGeometry(145, 153, 40),
    new THREE.MeshBasicMaterial({ color: 0xffdf75, side: THREE.DoubleSide, depthTest: false }),
    4,
  );
  rings.frustumCulled = false;
  rings.renderOrder = 15;
  group.add(rings);
  const object = new THREE.Object3D();
  const spans = new Map<number, number[]>();
  function setLines(mesh: THREE.LineSegments, segments: number[][]) {
    const data = mesh.geometry.getAttribute('position') as THREE.BufferAttribute;
    let i = 0;
    for (const [from, to] of segments) {
      const key = from! * 15 + to!;
      let span = spans.get(key);
      if (!span) {
        const a = cellPosition(from!),
          b = cellPosition(to!);
        span = segment(a.x, a.y, b.x, b.y, 5);
        spans.set(key, span);
      }
      if (i + span.length > data.array.length) break;
      data.array.set(span, i);
      i += span.length;
    }
    if (i) {
      data.clearUpdateRanges();
      data.addUpdateRange(0, i);
      data.needsUpdate = true;
    }
    mesh.geometry.setDrawRange(0, i / 3);
    mesh.frustumCulled = false;
  }
  function update(
    state: { units: readonly Pick<MovementUnit, 'id' | 'side' | 'cell' | 'edge' | 'queue'>[] },
    selected: readonly string[],
    plan?: MovementPlan,
    routeFor = movementRoute,
    drawSelectionRings = true,
  ) {
    const segments: number[][] = [];
    for (const u of state.units.filter((u) => selected.includes(u.id))) {
      let from = u.cell;
      if (u.edge) {
        segments.push([from, u.edge.to]);
        from = u.edge.to;
      }
      for (const target of u.queue) {
        const route = routeFor(state, u.id, target, from);
        if (route) for (let i = 1; i < route.length; i++) segments.push([route[i - 1]!, route[i]!]);
        from = target;
      }
    }
    setLines(path, segments);
    const previews = plan?.ok
      ? plan.orders.flatMap((o) => o.path.slice(1).map((to, i) => [o.path[i]!, to]))
      : [];
    setLines(preview, previews);
    const units = drawSelectionRings ? state.units.filter((u) => selected.includes(u.id)) : [];
    rings.count = units.length;
    units.forEach((u, i) => {
      const p = unitPosition(u);
      object.position.set(p.x, ground(p.x, p.y) + 4, -p.y);
      object.rotation.set(-Math.PI / 2, 0, 0);
      object.updateMatrix();
      rings.setMatrixAt(i, object.matrix);
    });
    rings.instanceMatrix.needsUpdate = true;
  }
  group.visible = false;
  return { group, update };
}
