import * as T from 'three';
import type { PartyMember } from '../core/adventure-party';
import { avatarNumber } from '../core/adventure-participant-state';
import { arrival, below, bridgeHeight, canalBridges, deep, quay } from '../core/seaward-world';
import type { HarbourWorkshop } from './seaward-view';
import { Carving, type Livery } from './seaward-figures';
import { armourWorkshop, outfit } from './seaward-armour';
import { portraitStudy } from './seaward-likeness';

type Actor = ReturnType<HarbourWorkshop['person']>;

function wornArmor(item: PartyMember['pack'][number]) {
  const { name, armorBonus } = item;
  if (/leather/i.test(name)) return 14;
  if (/breastplate/i.test(name)) return 2;
  if (/scale/i.test(name)) return 12;
  if (/field.?plate/i.test(name)) return 5;
  if (/half.?plate/i.test(name)) return 7;
  if (/plate.?mail/i.test(name)) return 10;
  if (/plate/i.test(name)) return 6;
  if (/improved.?mail/i.test(name)) return 9;
  if (/chain|mail/i.test(name)) return 17;
  return armorBonus >= 6 ? 6 : armorBonus >= 4 ? 17 : 14;
}

// Slots come from the live pack. A replacement takes precedence over AVA
// defaults and is never inferred from a character's profession or portrait.
export function kit(h: PartyMember) {
  const { equipment, values } = h.sheet;
  const slot = (name: string) => h.pack.find((i) => i.slot === name);
  const blade = slot('weapon'),
    suit = slot('armor');
  const weapon = blade
    ? ({ 7: 13, 9: 19, 10: 11, 116: 17, 122: 11 } as Record<number, number>)[
        blade.originalItemId ?? 0
      ]
    : values.stowedWeapon
      ? 0
      : equipment.nativeWeapon;
  const armor = suit ? wornArmor(suit) : values.stowedArmor ? 0 : equipment.nativeArmor;
  return {
    weapon,
    armor,
    shield: !!slot('shield'),
    cloak: !!slot('cloak'),
    relic: blade?.originalItemId === 122 || blade?.originalItemId === 116,
  };
}

// Silhouettes and hair follow the four approved portraits shown by the
// rehearsal Court. Other humanoids use the actual portrait palette, race,
// strength and class. Unqualified models keep the source animation.
const portraits: Record<string, Livery> = {
  'anuire-regent-001': {
    tunic: 0x69232b,
    scarf: 0xd9b473,
    hair: 0xbeb5a9,
    skin: 0xce906d,
    style: 'silver',
  },
  'anuire-regent-002': {
    tunic: 0x3f3359,
    scarf: 0x8c87bf,
    hair: 0x241d21,
    skin: 0xb97954,
    style: 'elf',
  },
  'anuire-regent-099': {
    tunic: 0x493049,
    scarf: 0xb97e30,
    hair: 0x594d41,
    skin: 0xb07c59,
    style: 'crown',
  },
  'anuire-regent-116': {
    tunic: 0x373768,
    scarf: 0xb79c75,
    hair: 0xa8a098,
    skin: 0xd79976,
    style: 'braid',
  },
};

export function portraitColours(image: HTMLImageElement) {
  const tile = document.createElement('canvas');
  tile.width = tile.height = 20;
  const c = tile.getContext('2d')!;
  c.drawImage(image, 0, 0, 20, 20);
  const pixels = c.getImageData(0, 0, 20, 20).data;
  function sample(x: number, y: number, w: number, h: number) {
    const total = new T.Color(0);
    let count = 0;
    for (let i = x; i < x + w; i++)
      for (let j = y; j < y + h; j++) {
        const n = (20 * j + i) * 4;
        if (pixels[n + 3]! < 128) continue;
        total.add(
          new T.Color().setRGB(
            pixels[n]! / 255,
            pixels[n + 1]! / 255,
            pixels[n + 2]! / 255,
            T.SRGBColorSpace,
          ),
        );
        count++;
      }
    return total.multiplyScalar(1 / Math.max(1, count)).getHex();
  }
  return { hair: sample(6, 1, 8, 3), tunic: sample(3, 15, 14, 4), skin: sample(8, 6, 5, 4) };
}

function livery(h: PartyMember, palette?: ReturnType<typeof portraitColours>): Livery | undefined {
  const s = h.sheet,
    values = s.values,
    race = values.race.toLowerCase();
  if (!/human|elf|elven|dwarf|dwarven|halfling|half-elf/.test(race)) return;
  const base = portraits[s.id];
  if (base && !values.portrait) return base;
  const wizard = values.classes.some((c) => ['wizard', 'magician', 'sorcerer'].includes(c.classId));
  const style = /elf|elven/.test(race)
    ? 'elf'
    : /dwarf|dwarven/.test(race)
      ? 'beard'
      : wizard
        ? 'braid'
        : 'short';
  const fallback = [0x554080, 0x354956, 0x823837, 0x2c5d54][avatarNumber(s) % 4]!;
  return {
    style: base?.style ?? style,
    hair: palette?.hair ?? base?.hair ?? 0x593326,
    tunic: palette?.tunic ?? base?.tunic ?? fallback,
    skin: palette
      ? new T.Color(palette.skin).lerp(new T.Color(0xd29977), 0.43).getHex()
      : (base?.skin ?? 0xc18463),
    scarf: base?.scarf ?? (wizard ? 0xac88c7 : 0xcb9b53),
  };
}

export function weapons(
  actor: Actor,
  body: Livery,
  equipment: ReturnType<typeof kit>,
  metal: T.Material,
) {
  const { weapon, shield, relic } = equipment;
  const gold = body.style === 'elf' ? 0xb5aba4 : 0xb18853,
    iron = 0x484747,
    brown = 0x4c3122;
  let grip: T.Mesh | undefined;
  if (weapon) {
    const blade = new Carving(metal),
      bright = relic ? 0xffdc83 : 0xc2cfdd;
    const staff = weapon === 19 || weapon === 26;
    blade.profile(
      0,
      0,
      0,
      brown,
      [
        [staff ? -31 : -6, 0.89, 0.92],
        [staff ? 34 : 6, 0.87, 0.9],
      ],
      8,
    );
    blade.oval(0, staff ? -31 : -6, 0, 1.29, 1.16, 1.26, gold);
    if ([6, 7, 11, 12, 13, 19].includes(weapon)) {
      const y = staff ? 32 : 5.6,
        height = weapon === 13 ? 12 : staff ? 11 : weapon === 12 ? 19 : 31;
      const w = weapon === 6 ? 1 : 1.75;
      if (!staff) {
        const span = weapon === 13 ? 3.5 : 5.86;
        blade.profile(
          0,
          y,
          0,
          gold,
          [
            [-0.81, 1.66, 1.02],
            [-0.4, span, 0.84],
            [0.44, span, 0.84],
            [0.79, 1.88, 0.91],
          ],
          8,
        );
        for (const s of [-1, 1])
          blade.oval(span * s, y - 0.18, 0, 0.47, 0.81, 0.59, iron, s * 0.42);
      }
      blade.profile(
        0,
        y,
        0,
        bright,
        [
          [0, w, 0.57],
          [height * 0.7, w * 0.79, 0.42],
          [height, 0.08, 0.08],
        ],
        4,
        0,
        weapon === 7 ? 0.13 : 0,
      );
      blade.oval(
        0,
        y + height * 0.31,
        0.47,
        0.19,
        height * 0.32,
        0.14,
        iron,
        weapon === 7 ? 0.13 : 0,
      );
    } else if (weapon === 26) {
      blade.profile(
        0,
        29,
        0,
        gold,
        [
          [0, 1.2, 1.2],
          [4, 1.51, 1.51],
        ],
        9,
      );
    } else {
      blade.profile(
        0,
        0,
        0,
        iron,
        [
          [5.44, 0.95, 0.95],
          [21, 1.1, 1.1],
        ],
        8,
      );
      if (weapon === 15 || weapon === 17) {
        blade.profile(
          0,
          21,
          0,
          bright,
          [
            [-3.61, 6.7, 2.73],
            [0, 6.21, 2.41],
            [3.51, 6.81, 2.81],
          ],
          8,
          0,
          weapon === 15 ? 0.67 : 0,
        );
        if (weapon === 15) blade.oval(5.7, 21, 0, 2.38, 6.5, 0.83, bright);
      } else {
        // A forged socket and six flanges. The morningstar has pointed
        // teeth in place of the footman's broad impact edges.
        blade.profile(
          0,
          0,
          0,
          iron,
          [
            [14.8, 1.1, 1.1],
            [16.4, 1.72, 1.72],
            [22.7, 1.67, 1.67],
            [24.6, 0.6, 0.6],
          ],
          10,
        );
        for (const y of [5.08, 14.61, 22.94])
          blade.profile(0, y, 0, gold, [
            [0, 1.35, 1.35],
            [0.31, 1.78, 1.78],
            [0.76, 1.32, 1.32],
          ]);
        const edge = weapon === 10 ? [1.43, 2.1, 4.7, 2.1, 1.5] : [1.25, 2.59, 3.54, 3.66, 1.53];
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI) / 3;
          blade.panel(6, 4, (u, v) => {
            const r = 1.27 + (edge[4 * v]! - 1.27) * Math.sin(u * Math.PI);
            const b = a + (u - 0.5) * 0.41;
            return [
              r * Math.sin(b),
              15.08 + v * 7.86,
              r * Math.cos(b),
              bright,
              0.34 + Math.sin(u * Math.PI) ** 4,
            ];
          });
        }
      }
    }
    grip = blade.finish(actor.hands[0]!, 1.45, -2, 0.38);
    if (weapon === 9 || weapon === 10) grip.rotation.z = 0.34;
  }
  if (shield) {
    const board = new Carving(metal);
    board.profile(
      0,
      0,
      0,
      body.tunic,
      [
        [-14, 0.64, 1],
        [-6, 8.3, 1.47],
        [4, 10.18, 1.72],
        [13, 10, 1.69],
      ],
      14,
    );
    board.oval(0, 2, 1.8, 3.31, 3.21, 1.51, gold);
    for (const side of [-1, 1]) board.oval(side * 6, 1, 1.42, 0.61, 10.57, 0.57, gold);
    board.finish(actor.elbows[1]!, 3, -6, 0).rotation.y = Math.PI / 2;
  }
  actor.g.traverse((m) => {
    if (m instanceof T.Mesh) m.castShadow = m.receiveShadow = true;
  });
  return grip;
}

// A leading foot can already be on the next tread while the body centre
// remains on the previous one. Only the authored steps need an offset.
export function stepRise(x: number, y: number, ground: number) {
  const cold = below(x);
  const local = x - (cold ? deep : 0);
  const j = Math.round(local / quay);
  if (canalBridges.some((row) => Math.abs(row * quay - y) <= quay / 2) && j >= -3 && j <= -1)
    return Math.max(0, bridgeHeight(j) - ground);
  if (
    !cold &&
    Math.abs(y - arrival.y) <= arrival.half &&
    local >= arrival.port &&
    local < arrival.lip
  )
    return Math.max(0, (local < arrival.starboard ? arrival.deck : arrival.deck / 2) - ground);
  return 0;
}

function buildModel(
  parent: T.Group,
  tools: HarbourWorkshop,
  h: PartyMember,
  body: Livery,
  gear: ReturnType<typeof kit>,
  forge: ReturnType<typeof armourWorkshop>,
  study: ReturnType<typeof portraitStudy>,
) {
  const { group } = tools;
  const root = group(parent),
    actor = tools.person(root, 0, 0, 'crew', avatarNumber(h.sheet) % 7, {
      ...body,
      armed: !!gear.weapon,
      likeness: study?.likeness(body, forge.metal),
    });
  const { g, trunk, head, legs, knees, feet, arms, elbows } = actor;
  const cape = outfit(actor, body, gear, forge, study);
  const grip = weapons(actor, body, gear, forge.metal);
  const hem = g.getObjectByName('overgown');
  const { race, abilities } = h.sheet.values;
  const compact = /dwarf|dwarven|halfling/i.test(race);
  const height = /halfling/i.test(race)
    ? 0.65
    : compact
      ? 0.8
      : body.style === 'elf'
        ? 1.04
        : body.style === 'braid'
          ? 0.94
          : 1;
  const width = compact
    ? 0.92
    : body.style === 'braid'
      ? 0.68
      : body.style === 'silver'
        ? 0.724
        : body.style === 'elf'
          ? 0.735
          : 0.744 + 0.009 * (abilities.strength - 10);
  const depth = 0.78 + 0.35 * (width - 0.74);
  g.scale.set(width, height, depth);
  head.scale.x *= (body.style === 'braid' ? 0.79 : 0.84) / width;
  head.scale.z *= 0.97 / depth;
  const patch = new T.Mesh(
    new T.PlaneGeometry(34, 26),
    new T.MeshBasicMaterial({
      color: 0x100b07,
      map: tools.glow,
      transparent: true,
      opacity: 0.81,
      depthWrite: false,
    }),
  );
  patch.rotation.x = -Math.PI * 0.5;
  root.add(patch);
  let lastX = h.position.x,
    lastY = h.position.y,
    phase = 0,
    lastTime = -1,
    weight = 0;
  return {
    root,
    dispose() {
      root.removeFromParent();
      root.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose();
      });
      patch.material.dispose();
    },
    pose(member: PartyMember, t: number, elapsed: number, ground: number, shown: boolean) {
      root.visible = shown;
      const p = member.position,
        theta = (p.yaw * Math.PI) / 1800;
      const travel = Math.hypot(p.x - lastX, p.y - lastY);
      const dt = lastTime < 0 ? 0 : Math.min(0.2, Math.max(0, t - lastTime));
      lastX = p.x;
      lastY = p.y;
      lastTime = t;
      if (travel < 96) phase += (Math.PI * travel) / ((member.action === 'M' ? 29 : 23) * height);
      const falling = member.action === 'X' || !member.hp;
      const down = falling ? T.MathUtils.smoothstep(elapsed, 0, 770) : 0;
      const air = p.floor > ground + 0.6 || member.velocity !== 0;
      const crouch = member.crouching || member.action === 'C';
      const stride =
        member.action === 'W' || member.action === 'M' || (travel > 0.1 && travel < 64);
      weight = T.MathUtils.damp(weight, stride && !falling && !air ? 1 : 0, 18, dt);
      if (!shown) return;
      const move = weight * Math.sin(phase),
        turn = weight * Math.cos(phase);
      root.position.set(p.x, p.floor, -p.y);
      root.rotation.y = Math.PI / 2 + theta;
      patch.visible = !air;
      patch.position.y = 0.57;
      patch.scale.set(1, 1 + down, 1);
      g.position.set(0, down * 7 * width, 0);
      g.rotation.x = -Math.PI * 0.5 * down;
      const lift = air ? 8 : 0,
        hip = crouch ? 18.4 : 31.63 - 1.81 * Math.abs(move) - 0.52 * weight;
      cape.rotation.x =
        0.028 * Math.sin(t * 2.9 + phase * 0.7) +
        0.085 * weight +
        (0.2 * lift) / 8 -
        (crouch ? 0.47 : 0);
      cape.rotation.z = 0.024 * turn + 0.015 * Math.sin(t * 1.6);
      cape.scale.y = crouch ? 0.74 : 1;
      if (hem) {
        hem.position.y = hip;
        hem.scale.y = Math.min(1, hip / 26);
      }
      const swing =
        member.action === 'A' ? Math.sin(Math.PI * T.MathUtils.clamp(elapsed / 640, 0, 1)) : 0;
      const guard = member.defending || member.action === 'D',
        magic = member.action === 'F';
      trunk.position.set(turn * 0.88, hip, 0);
      trunk.rotation.set(
        crouch ? 1 : 0.018 + 0.064 * weight + 0.22 * swing + 0.012 * Math.sin(t * 2.7),
        0.086 * move - 0.45 * swing,
        -0.037 * turn,
      );
      head.rotation.set(
        crouch ? -0.78 : -0.07 * swing,
        0.07 * Math.sin(t * 1.7) - 0.14 * move + 0.28 * swing,
        0,
      );
      actor.expression(t, Math.sin(t * 1.11) * 0.4, !falling);
      for (let i = 0; i < 2; i++) {
        const side = 2 * i - 1,
          swingFoot = Math.max(0, -side * turn);
        const z = side * move * (crouch ? 7 : 10.6) + side * lift;
        const lead = (z + 3) * depth,
          lateral = side * 4.23 * width;
        const step = air
          ? 0
          : stepRise(
              p.x + lead * Math.cos(theta) - lateral * Math.sin(theta),
              p.y + lead * Math.sin(theta) + lateral * Math.cos(theta),
              p.floor,
            );
        const raise = Math.max(
          step / height,
          swingFoot * (crouch ? 3 : 4.1) + lift * (i ? 0.32 : 1),
        );
        const thigh = legs[i]!,
          knee = knees[i]!;
        thigh.position.y = hip;
        // Two bone solution to the sole at the current sector floor.
        const y = hip - 2.55 - raise;
        const bend = Math.acos(
          T.MathUtils.clamp((y * y + z * z - 15.08 ** 2 - 14.42 ** 2) / (2 * 15.08 * 14.42), -1, 1),
        );
        thigh.rotation.x =
          -Math.atan2(z, y) - Math.atan2(14.42 * Math.sin(bend), 15.08 + 14.42 * Math.cos(bend));
        knee.rotation.x = bend;
        feet[i]!.rotation.x = -thigh.rotation.x - bend + 0.13 * swingFoot;
        const arm = arms[i]!,
          fore = elbows[i]!;
        arm.rotation.set(
          -0.12 +
            side * (i ? 0.36 : 0.24) * move -
            (guard ? 0.61 : 0) -
            (magic ? 1.21 : 0) -
            (i ? 0.25 * swing : 1.75 * swing) -
            (crouch ? 0.17 : 0),
          guard ? -side * 0.37 : 0,
          side * (0.14 + lift * 0.028 + down * 0.55),
        );
        fore.rotation.x = -0.32 - (guard ? 0.86 : 0) - (i ? 0 : 0.26 + 0.49 * swing);
        if (grip && !i)
          grip.rotation.x =
            -arm.rotation.x -
            fore.rotation.x -
            trunk.rotation.x +
            (gear.weapon === 26 || gear.weapon === 19
              ? 0.16
              : gear.weapon === 9 || gear.weapon === 10
                ? 0.52 - 0.27 * move
                : 0.93 - 0.19 * move) +
            0.88 * swing -
            (guard ? 0.63 : 0);
      }
    },
  };
}

export function harbourParty(
  scene: T.Scene,
  tools: HarbourWorkshop,
  forge: ReturnType<typeof armourWorkshop>,
) {
  const root = tools.group(scene);
  const palettes = new Map<string, ReturnType<typeof portraitColours>>();
  const models = new Map<string, { key: string; model: ReturnType<typeof buildModel> }>();
  const studies = new Map<string, NonNullable<ReturnType<typeof portraitStudy>>>();
  return {
    portrait(image: HTMLImageElement) {
      const id = image.dataset.characterId;
      if (!id || !image.naturalWidth) return;
      palettes.set(id, portraitColours(image));
      if (!studies.has(id)) {
        const study = portraitStudy(id, image);
        if (study) studies.set(id, study);
      }
    },
    show(
      h: PartyMember,
      t: number,
      elapsed: number,
      ground: number,
      visible: boolean,
      hd: boolean,
    ) {
      const id = h.sheet.id;
      let entry = models.get(id);
      const gear = kit(h);
      const body = livery(h, palettes.get(id));
      if (
        !hd ||
        !body ||
        gear.weapon === undefined ||
        ![0, 6, 7, 9, 10, 11, 12, 13, 15, 17, 19, 26].includes(gear.weapon)
      ) {
        if (entry) entry.model.root.visible = false;
        return false;
      }
      const study = h.sheet.values.portrait ? undefined : studies.get(id);
      const key = [
        !!study,
        gear.weapon,
        gear.armor,
        gear.shield,
        gear.cloak,
        gear.relic,
        body.tunic,
        body.skin,
        body.hair,
      ].join('/');
      if (entry?.key !== key) {
        entry?.model.dispose();
        entry = { key, model: buildModel(root, tools, h, body, gear, forge, study) };
        models.set(id, entry);
      }
      entry.model.pose(h, t, elapsed, ground, visible);
      return true;
    },
    dispose() {
      models.forEach(({ model }) => model.dispose());
      models.clear();
      palettes.clear();
      studies.forEach((s) => s.dispose());
      studies.clear();
    },
  };
}
