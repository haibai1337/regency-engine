import {leafSector} from '../core/adventure-malentor';
import * as THREE from 'three';
import type { AdventureArt } from './battlefield-art';

// DOOM_MW sector -> solid wall in the same room. Use the original masonry,
// timber or column facing, never a switch, door or stair riser.
const wallExamples: Readonly<Record<number, number>> = {
  17: 23, 36: 29, 69: 250, 70: 255, 72: 274, 166: 703, 188: 822, 248: 555,
};

/** Close only the open span of a cut portal in the rendering copy. The original
 * WAD still drives collision, sight tests, replay fingerprints and door motion. */
export function malentorBoundaryWalls(wad: AdventureArt['wad'], sectors: readonly number[], limits: readonly number[]) {
  const sides = wad.sides.slice();
  for (const id of limits) {
    const line = wad.lines[id]!;
    const front = wad.sides[line.front]!, back = wad.sides[line.back]!;
    const [side, other] = sectors.includes(front.sector) ? [front, back] : [back, front];
    if (!sectors.includes(side.sector) || sectors.includes(other.sector) || side.middle !== '-') continue;
    const here = wad.sectors[side.sector]!, beyond = wad.sectors[other.sector]!;
    if (Math.max(here.floor, beyond.floor) >= Math.min(here.ceiling, beyond.ceiling)) continue;
    // At the lower stair (161) continue the existing upper bricks down with
    // exactly the same UV origin. The normal wall builder handles both spans.
    if (here.ceiling > beyond.ceiling && side.upper !== '-') {
      sides[side.id] = { ...side, middle: side.upper };
    } else {
      const source = wallExamples[side.sector];
      const facing = source === undefined ? undefined : wad.sides[wad.lines[source]!.front];
      if (!facing || facing.sector !== side.sector || facing.middle === '-')
        throw Error('Unqualified Malentor boundary material at line ' + id);
      sides[side.id] = { ...side, middle: facing.middle, xOffset: facing.xOffset, yOffset: facing.yOffset };
    }
  }
  return { ...wad, sides };
}

/** Side faces span the current height difference between each pair of floors. */
export function towerLiftWalls(art: AdventureArt, sectors: number[], texture: (id:string)=>THREE.Texture) {
  const group = new THREE.Group();
  const updates: ((floors:Record<number,number>)=>void)[]=[];
  const {wad}=art;
  for (const l of wad.lines) {
    const a=wad.sides[l.front]!, b=wad.sides[l.back];
    if (!b || (!sectors.includes(a.sector) && !sectors.includes(b.sector))) continue;
    const name=[a.lower,b.lower].find(n=>n && n!=='-');
    if (!name) continue;
    const image=art.images.get('TEXTURES/'+name+'.PCX')!;
    const p=wad.vertices[l.start]!, q=wad.vertices[l.end]!;
    const geometry=new THREE.PlaneGeometry(Math.hypot(q.x-p.x,q.y-p.y),1);
    const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
      map:texture('TEXTURES/'+name+'.PCX'),side:THREE.DoubleSide,
      color:new THREE.Color().setScalar(wad.sectors[a.sector]!.light/255),
    }));
    group.add(mesh);
    mesh.rotation.y=Math.atan2(q.y-p.y,q.x-p.x);
    updates.push(floors=>{
      const h1=floors[a.sector]??wad.sectors[a.sector]!.floor;
      const h2=floors[b.sector]??wad.sectors[b.sector]!.floor;
      mesh.visible=h1!==h2;
      if (!mesh.visible) return;
      mesh.position.set((p.x+q.x)/2,(h1+h2)/2,-(p.y+q.y)/2);
      mesh.scale.y=Math.abs(h1-h2);
      const uv=geometry.attributes.uv!;
      const u=geometry.parameters.width*image.scale/(5*image.width), v=mesh.scale.y*image.scale/(5*image.height);
      uv.setXY(0,0,0); uv.setXY(1,u,0); uv.setXY(2,0,v); uv.setXY(3,u,v);
      uv.needsUpdate=true;
    });
  }
  return {group,update:(floors:Record<number,number>)=>updates.forEach(update=>update(floors))};
}

/** Rotate the source leaf around its actual WAD hinge. The two faces have
 * different original textures. Keep the narrow end strips on the same pivot. */
export function swingingDoor(art: AdventureArt, id:number, texture:(id:string)=>THREE.Texture) {
  const {wad}=art, line=wad.lines[id]!;
  const left=line.special===26 || (line.special>=70 && line.special<80);
  const pivot=wad.vertices[left?line.start:line.end]!;
  const group=new THREE.Group();
  group.position.set(pivot.x,0,-pivot.y);
  const leaf=leafSector(wad,id);
  for (const l of wad.lines) {
    if(wad.sides[l.front]!.sector!==leaf && wad.sides[l.back]?.sector!==leaf) continue;
    const front=wad.sides[l.front]!,side=front.middle==='-' ? wad.sides[l.back]! : front;
    if(!side || side.middle==='-') continue;
    const a=wad.vertices[side===front?l.start:l.end]!,b=wad.vertices[side===front?l.end:l.start]!;
    const sector=wad.sectors[side.sector]!, name='TEXTURES/'+side.middle+'.PCX',image=art.images.get(name)!;
    const width=Math.hypot(a.x-b.x,a.y-b.y),height=sector.ceiling-sector.floor;
    const geometry=new THREE.PlaneGeometry(width,height),uv=geometry.attributes.uv!;
    for(let i=0;i<4;i++) uv.setXY(i,(side.xOffset+width*uv.getX(i))*image.scale/(5*image.width),
      (side.yOffset-sector.floor-height*uv.getY(i))*image.scale/(5*image.height));
    const mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map:texture(name),side:THREE.DoubleSide,
      color:new THREE.Color().setScalar(sector.light/255)}));
    mesh.position.set((a.x+b.x)/2-pivot.x,sector.floor+height/2,pivot.y-(a.y+b.y)/2);
    mesh.rotation.y=Math.atan2(b.y-a.y,b.x-a.x);
    group.add(mesh);
  }
  return {id,group,update(ticks:number){group.rotation.y=(left?1:-1)*Math.min(18,Math.max(0,ticks))*Math.PI/32;}};
}

/** Moving ceiling and panels derived from one source sector. */
export function createAdventureDoor(
  art: AdventureArt,
  sectorId: number,
  texture: (id: string) => THREE.Texture,
) {
  const group = new THREE.Group(),
    updates: ((height: number) => void)[] = [];
  const sector = art.wad.sectors[sectorId]!;
  function mesh(
    name: string,
    light: number,
    points: {
      x: number;
      z: number;
      height: (h: number) => number;
      u: number;
      v: (h: number) => number;
    }[],
  ) {
    const geometry = new THREE.BufferGeometry();
    const position = new THREE.Float32BufferAttribute(new Float32Array(points.length * 3), 3),
      uv = new THREE.Float32BufferAttribute(new Float32Array(points.length * 2), 2);
    geometry.setAttribute('position', position);
    geometry.setAttribute('uv', uv);
    const material = new THREE.MeshBasicMaterial({
      map: texture(`TEXTURES/${name}.PCX`),
      side: THREE.DoubleSide,
      alphaTest: 0.5,
      color: new THREE.Color().setScalar(light / 255),
    });
    const object = new THREE.Mesh(geometry, material);
    object.frustumCulled = false;
    group.add(object);
    updates.push((h) => {
      points.forEach((p, i) => {
        position.setXYZ(i, p.x, p.height(h), p.z);
        uv.setXY(i, p.u, p.v(h));
      });
      position.needsUpdate = uv.needsUpdate = true;
      geometry.computeBoundingSphere();
    });
  }
  for (const c of art.cells.filter((c) => c.sector === sector.id)) {
    const image = art.images.get(`TEXTURES/${sector.ceilingTexture}.PCX`)!;
    const triangles = c.points.slice(1, -1).flatMap((p, i) => [c.points[0]!, p, c.points[i + 2]!]);
    mesh(
      sector.ceilingTexture,
      sector.light,
      triangles.map((p) => ({
        x: p.x,
        z: -p.y,
        height: (h: number) => h,
        u: (p.y * image.scale) / (5 * image.width),
        v: () => (p.x * image.scale) / (5 * image.height),
      })),
    );
  }
  const lines = art.wad.lines.filter((l) =>
    [l.front, l.back].some((i) => art.wad.sides[i]?.sector === sector.id),
  );
  for (const line of lines)
    for (const index of [line.front, line.back]) {
      const side = art.wad.sides[index];
      if (!side) continue;
      const own = art.wad.sectors[side.sector]!,
        inside = own.id === sector.id;
      const other = art.wad.sides[index === line.front ? line.back : line.front];
      if (inside && other) continue;
      const name = inside ? side.middle : side.upper;
      if (!name || name === '-') continue;
      const a = art.wad.vertices[index === line.front ? line.start : line.end]!,
        b = art.wad.vertices[index === line.front ? line.end : line.start]!;
      const image = art.images.get(`TEXTURES/${name}.PCX`)!,
        k = image.scale / (5 * image.height);
      const bottom = (h: number) => (inside ? sector.floor : h),
        top = (h: number) => (inside ? h : own.ceiling);
      const anchor = inside ? 0 : line.flags & 8 ? own.ceiling : 0;
      const u0 = (side.xOffset * image.scale) / (5 * image.width),
        u1 = u0 + (Math.hypot(a.x - b.x, a.y - b.y) * image.scale) / (5 * image.width);
      const point = (p: typeof a, up: boolean, u: number) => ({
        x: p.x,
        z: -p.y,
        height: up ? top : bottom,
        u,
        v: (h: number) => (side.yOffset + anchor - (up ? top(h) : bottom(h))) * k,
      });
      mesh(name, own.light, [
        point(a, false, u0),
        point(b, false, u1),
        point(b, true, u1),
        point(a, false, u0),
        point(b, true, u1),
        point(a, true, u0),
      ]);
    }
  let lastHeight: number | undefined;
  const update = (h: number) => {
    if (h === lastHeight) return;
    updates.forEach((f) => f(h));
    lastHeight = h;
  };
  update(sector.ceiling);
  return { group, update, lines: lines.map((l) => l.id) };
}
