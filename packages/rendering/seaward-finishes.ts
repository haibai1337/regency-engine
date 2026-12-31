import * as T from 'three';
import type { HarbourWorkshop } from './seaward-view';

// Weathered surfaces shared across the two districts. Everything here is
// generated once, in map-relative proportions, without campaign randomness.
export function portFinishes(tools: HarbourWorkshop) {
  function masonry(roof: boolean) {
    return tools.canvasMap(512, 512, (c) => {
      c.fillStyle = roof ? '#4c3730' : '#b0a290';
      c.fillRect(0, 0, 512, 512);
      const h = roof ? 32 : 16,
        w = roof ? 24 : 42.66667;
      for (let j = 0; j < 512 / h; j++)
        for (let i = -1; i < 512 / w; i++) {
          const x = (i + 0.5 * (j % 2)) * w,
            y = j * h,
            n = Math.sin(i * 42.11 + j * 17.81);
          const ramp = c.createLinearGradient(x, y, x + (roof ? w : 2), y + (roof ? 4 : h));
          ramp.addColorStop(0, roof ? '#624036' : '#817667');
          ramp.addColorStop(0.21, roof ? '#956d57' : '#d7c6ac');
          ramp.addColorStop(0.65, roof ? '#e7c198' : '#bdad9e');
          ramp.addColorStop(1, roof ? '#856754' : '#96806d');
          c.fillStyle = ramp;
          c.beginPath();
          c.roundRect(x + 0.4, y + 0.4, w - 1, h - 1, roof ? [1, 1, 7, 7] : 1.4);
          c.fill();
          c.fillStyle = n > 0.5 ? '#fff5ce2a' : n < -0.43 ? '#4d20194b' : '#68262015';
          c.fill();
          if (!roof && n > 0.61) {
            c.fillStyle = '#41432b70';
            c.fillRect(x + 4, y + h - 1, 23 * n, 1.8);
          }
        }
      const pixels = c.getImageData(0, 0, 512, 512);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const n = Math.sin(i * 117.31) * Math.sin(i * 0.241) * 24;
        for (let k = i; k < i + 3; k++) pixels.data[k] = pixels.data[k]! + n;
      }
      c.putImageData(pixels, 0, 0);
    });
  }
  const brick = masonry(false),
    tiles = masonry(true);
  const glass = tools.canvasMap(96, 192, (c) => {
    const tint = c.createRadialGradient(44, 131, 5, 45, 92, 111);
    tint.addColorStop(0, '#fffcd7');
    tint.addColorStop(0.44, '#ffd289');
    tint.addColorStop(0.87, '#a06942');
    tint.addColorStop(1, '#53352b');
    c.fillStyle = tint;
    c.fillRect(0, 0, 96, 192);
    c.strokeStyle = '#482c22ad';
    c.lineWidth = 2;
    for (let i = -8; i < 12; i++) {
      c.beginPath();
      c.moveTo(i * 25, 0);
      c.lineTo(i * 25 + 136, 192);
      c.stroke();
      c.beginPath();
      c.moveTo(i * 25, 0);
      c.lineTo(i * 25 - 136, 192);
      c.stroke();
    }
    c.fillStyle = '#381c1468';
    c.fillRect(0, 0, 96, 12);
    c.fillRect(0, 0, 9, 192);
  });
  const enamel = tools.canvasMap(128, 256, (c) => {
    const g = c.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#87552c');
    g.addColorStop(0.23, '#f9da8e');
    g.addColorStop(0.7, '#ffffe4');
    g.addColorStop(1, '#be7129');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 256);
    for (let i = 2; i < 128; i += 32) {
      c.fillStyle = '#6b431f59';
      c.fillRect(i, 0, 2, 256);
      c.fillStyle = '#fff9cead';
      c.fillRect(i + 2, 0, 1, 256);
    }
  });
  const swaps: { mesh: T.Mesh; standard: T.Material; hd: T.Material }[] = [];
  const materials = new Map<T.Material, T.Material>();
  function add(root: T.Group) {
    root.traverse((m) => {
      if (!(m instanceof T.Mesh)) return;
      const base = m.material as T.Material;
      const fabric = base.userData.fabric,
        tint = (base as T.MeshBasicMaterial).color?.getHex();
      if (fabric === undefined || !('color' in base)) return;
      let next = materials.get(base);
      if (!next) {
        if (fabric === 'BRIKC102' || fabric === 'CVWOD201') {
          const roof = fabric === 'CVWOD201',
            map = roof ? tiles : brick;
          next = new T.MeshPhongMaterial({
            map,
            bumpMap: map,
            bumpScale: 0.44,
            shininess: 8,
            specular: 0x201c1a,
            color: new T.Color(tint).lerp(
              new T.Color(roof ? 0xd68863 : 0xffe6cb),
              roof ? 0.17 : 0.09,
            ),
          });
        } else if (fabric === 'lit' && [0xffc368, 0x92d6e5, 0xe9a455, 0x53859a].includes(tint)) {
          next = new T.MeshBasicMaterial({
            map: glass,
            color: tint === 0x92d6e5 || tint === 0x53859a ? 0x8bc4e9 : 0xffdeb5,
          });
        } else if (fabric === 'lit' && [0xffd871, 0xffcb69, 0xa9f4ff].includes(tint)) {
          next = new T.MeshBasicMaterial({ map: enamel, color: 0xfff1b1 });
        } else if (fabric === 'rail') {
          next = new T.MeshPhongMaterial({
            map: tools.grain,
            color: tint,
            shininess: 18,
            specular: 0x604039,
          });
        } else return;
        materials.set(base, next);
      }
      swaps.push({ mesh: m, standard: base, hd: next });
    });
  }
  return {
    add,
    set(hd: boolean) {
      for (const pair of swaps) pair.mesh.material = hd ? pair.hd : pair.standard;
    },
    dispose() {
      for (const m of materials.values()) m.dispose();
      for (const t of [brick, tiles, glass, enamel]) t.dispose();
    },
  };
}
