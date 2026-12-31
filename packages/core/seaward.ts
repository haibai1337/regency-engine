import type { AdventureState, AdventureWorld } from './adventure-exploration';
import { at, below, bridgeTag, grid, onSpan, passages, prisonTag, quay } from './seaward-world';

type Visit = AdventureState<unknown>;
type Clear = (
  w: AdventureWorld,
  s: Visit,
  p: Visit['position'],
  to: { x: number; y: number },
  m?: undefined,
  reaching?: boolean,
) => boolean;
export type Crossing = 'boat' | 'chest' | 'shadow';
type Load = 'boat' | 'chest';
export type SeawardState = {
  lowered: boolean;
  bell: boolean;
  pin: boolean;
  arm: 0 | 1 | 2;
  shortcut: boolean;
  winch: boolean;
  freed: boolean;
  crossed: boolean;
  question?: 'heard' | 'can-answer';
  hook?: Load;
  checked?: Crossing;
  result?: Crossing;
  log: { id: string; title: string; text: string }[];
};
export const initialHarbour = (): SeawardState => ({
  lowered: false,
  bell: false,
  pin: false,
  arm: 0,
  shortcut: false,
  winch: false,
  freed: false,
  crossed: false,
  log: [],
});
const station = (label: string, x: number, y: number, lower = false) => ({
  label,
  ...at(x, y, lower),
});
export const stations = {
  captain: station('Ship’s captain', -1.78, 1.395),
  merra: station('Merra', 1.9, 1.31),
  boot: station('The boot line', 3, 0.64),
  tablet: station('A brass tablet', 4, 1.38),
  net: station('The net mender', 5.34, 2),
  tally: station('Split tally', 1, 3.35),
  ferryman: station('The ferryman', 0.29, 4.26),
  pilot: station('Light the pilot lamp', -3.69, 6.05),
  baker: station('The bread seller', -6.31, 6.09),
  terrace: station('The lookout', 2.26, 9.3),
  death: station('Avanil · death roll', 4.26, 5),
  work: station('Mieres · pay office', 4.74, 5),
  carbon: station('A discarded waybill', 2.2, 6.32),
  law: station('Clerk of assizes', 3.3, 4.25),
  fees: station('The book of tolls', 6.26, 6.19),
  drain: station('Scale drain', 6.22, 5.32),
  watch: station('A watchman’s supper', 8.5, 3.34),
  pin: station('Greased stop pin', 8.1, 8.34),
  chalk: station('Chalk on the flagstones', 9.17, 7.31),
  crane: station('Crane wheel', 10.34, 5),
  bell: station('The customs bell', 10.32, 8),
  oath: station('An imperial oath', 9.66, 6.15),
  return: station('A second bell mouth', 9.66, 9.3, true),
  boy: station('A boy with a slate', 6.15, 9.34, true),
  skiff: station('Haul up the basket', -2, 7.68, true),
  flour: station('A floury handprint', -6.31, 6.09, true),
  echo: station('The empty stool', 4.22, 5, true),
  spool: station('The other end', 3, 0.64, true),
  loaf: station('An oven still warm', 2.1, 3.34, true),
  master: station('A pilot’s log', 6.28, 5.85, true),
  span: station('A mooring post', 10, 5.32, true),
  door: station('Chain to the upper pier', 14, 4.33, true),
  roll: station('Roll of the missing', 16.12, 4.35, true),
  winch: station('Chain brake', 15, 9.34, true),
  lantern: station('The lamp keeper', 18.33, 5, true),
  gate: station('Tow gate', 15, 3.63, true),
  tom: station('Tom', 14.15, 3.22, true),
  chest: station('The chained chest', 16, 3.24, true),
  boat: station('Hook the boat', 14.16, 2.55, true),
  freight: station('Hook the chest', 16.15, 2.55, true),
  warning: station('The scale beam', 15.14, 3.18, true),
  check: station('Check the load · brass ring', 14.67, 2.1, true),
  bolt: station('Red lever', 15.55, 2.1, true),
} as const;
export type Station = keyof typeof stations;
export const stationIds = Object.keys(stations) as Station[];
export const armNames = ['Along the tide', 'Across the breach', 'Over the sill'] as const;
const read = (h: SeawardState, id: string) => h.log.some((e) => e.id === id);
export const lampLit = (h: SeawardState) => read(h, 'pilot');
export const hasBrakeKey = (h: SeawardState) => read(h, 'skiff');
export const tollOpen = (h: SeawardState) =>
  read(h, 'death') && read(h, 'work') && read(h, 'boot') && lampLit(h);
export function visibleStation(h: SeawardState, id: Station) {
  if (id === 'pin') return !h.pin;
  if (['tom', 'chest', 'boat', 'freight', 'warning', 'check', 'bolt'].includes(id))
    return h.freed && (!h.result || id === 'warning' || id === 'bolt');
  if (id === 'gate') return !h.freed;
  return true;
}
export function harbourTarget(w: AdventureWorld, s: Visit, clear: Clear) {
  const h = s.seaward,
    p = s.position;
  if (!h || s.phase !== 'exploring') return;
  const yaw = (p.yaw * Math.PI) / 1800;
  let best: { id: Station; distance: number; score: number } | undefined;
  for (const id of stationIds) {
    const t = stations[id],
      dx = t.x - p.x,
      dy = t.y - p.y,
      d = Math.hypot(dx, dy);
    if (d > 100 || p.floor > 70 || !visibleStation(h, id)) continue;
    const dot = (dx * Math.cos(yaw) + dy * Math.sin(yaw)) / Math.max(1, d);
    if ((d > 16 && dot < 0.59) || !clear(w, s, p, t, undefined, true)) continue;
    const score = d - 55 * dot;
    if (!best || best.score > score) best = { id, distance: d, score };
  }
  return best;
}
export function harbourBarrier(
  w: AdventureWorld,
  h: SeawardState,
  l: AdventureWorld['wad']['lines'][number],
) {
  if (l.tag === prisonTag) return !h.freed;
  const portal = passages[l.tag - 1];
  if (portal) return !h[portal.lock];
  return (
    h.arm !== 1 &&
    [l.front, l.back].some(
      (side) => w.wad.sectors[w.wad.sides[side]?.sector ?? -1]?.tag === bridgeTag,
    )
  );
}
export function harbourStep(s: Visit, w: AdventureWorld, from: { x: number; y: number }) {
  const h = s.seaward!,
    p = s.position;
  const gate = passages.find(
    ({ from: a, dx, dy, lock }) =>
      h[lock] &&
      (from.x - a.x) * dx + (from.y - a.y) * dy < quay / 2 &&
      (p.x - a.x) * dx + (p.y - a.y) * dy >= quay / 2 &&
      Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) < quay / 2,
  );
  if (gate) {
    const sector = w.regions!.find(
      (r) =>
        r.rings[0]![0]!.x === gate.to.x - quay / 2 && r.rings[0]![0]!.y === gate.to.y - quay / 2,
    )!.sector;
    s.position = { ...p, ...gate.to, sector, floor: 0 };
    s.tower!.velocity = 0;
    s.feedback = below(gate.to.x)
      ? 'Lower Seaward. Ash falls upwards in the puddles.'
      : 'Seaward. You taste salt again.';
  }
}
function record(s: Visit, id: string, title: string, text: string) {
  const h = s.seaward!;
  // Re-reading a document moves it to the front of the current notebook.
  h.log = [...h.log.filter((entry) => entry.id !== id), { id, title, text }];
  s.feedback = title;
  return undefined;
}
export function observeHarbour(s: Visit) {
  const h = s.seaward!;
  if (!h.crossed && s.team?.members.some((m) => m.hp > 0 && onSpan(m.position))) {
    h.crossed = true;
    const n = s.team.members.length;
    record(
      s,
      'prints',
      'Wet footprints',
      'You count ' +
        n +
        ' in your company. In the film of salt there are ' +
        (n + 1) +
        ' sets of prints. The last set stops when you do.',
    );
  }
}
const pathFor = (h: SeawardState): Crossing | undefined =>
  h.hook === 'chest' && h.arm === 2 ? 'shadow' : h.hook;
export const manifest = {
  boat: 'The boat will rise through the bell with all twelve aboard. The chest and its papers will sink.',
  chest: 'Only the sealed chest will rise. All twelve people will remain below.',
  shadow:
    'The sealed chest will rise. All twelve will cross on the shadow, past the sill. The bell counts everyone who passes through it.',
};
// The journal, map and world markers all read the same evidence. Neither
// dialogue order nor the number of journeys through the arch is prescribed.
export function voyageNotes(h: SeawardState) {
  const notes: string[] = [];
  notes.push(
    read(h, 'captain') || read(h, 'merra') || read(h, 'boot')
      ? 'Merra wants you to find her husband Tom, the missing helmsman. Someone used your Court’s mark on a receipt for twelve men.'
      : 'A cobbler heard her missing husband knocking under the wharf. A receipt bears your Court’s stolen mark.',
  );
  if (read(h, 'merra'))
    notes.push(
      'Three knocks, a pause, two knocks. That is how Tom used to ask Merra to let him in.',
    );
  if (read(h, 'boot'))
    notes.push(
      'The boot stayed on its cord. Someone below stepped on its shadow as if it were solid.',
    );
  if (read(h, 'ferryman'))
    notes.push(
      'The ferryman’s son sailed with Tom. His father sends bread out to the crew in an empty skiff.',
    );
  if (lampLit(h))
    notes.push(
      'The skiff brought back Tom’s pay token. The two stamps match the offices at the customs grille.',
    );
  if (read(h, 'death') !== read(h, 'work'))
    notes.push(
      read(h, 'death')
        ? 'The Prince’s clerk recorded Tom and eleven sailors as lost at sea on 8 Haelynir.'
        : 'On 9 Haelynir Tom collected the wages of twelve men in person.',
    );
  if (read(h, 'death') && read(h, 'work'))
    notes.push(
      'Both offices certified Tom and eleven sailors dead. The next day he signed for their pay in person.',
    );
  if (h.bell)
    notes.push(
      'The old bell obeys the papers. It sent the twelve to the Shadow World alive. Lower Seaward is the same port on the other side.',
    );
  if (hasBrakeKey(h))
    notes.push(
      'You found Tom’s key under North Bridge. His crew are being forced to tow ships. The key locks the brake in the yard.',
    );
  if (h.crossed)
    notes.push(
      'You walked across a gap on the shadow of a gangway. Below the harbour, shadows can carry people.',
    );
  if (read(h, 'fees') || h.freed)
    notes.push(
      'Oren Vey sells secret crossings. The ships pass under the patrols in shadow.' +
        (h.freed ? ' Tom’s crew have been forced to tow them.' : ''),
    );
  if (h.freed && !h.result)
    notes.push(
      'The bell still counts the crew as dead. It will let them through as cargo. The customs scales can lift a load back to daylight, but the rope will only hold once.',
    );
  if (read(h, 'chest'))
    notes.push(
      'The sealed chest holds the names of sixty people marked to go missing next. The ink fades outside it.',
    );
  if (h.result) notes.push('You used the last lift. The rope broke.');
  return notes;
}
export function harbourGuide(h: SeawardState, p: { x: number; y: number }) {
  const { lower, x, y } = grid(p);
  const aim = (why: string, next: string, ...focus: Station[]) => ({ why, next, focus });
  if (h.result)
    return aim(
      'The crossing is over. Your party is still in Seaward.',
      'Choose Complete adventure to sail home and read the letters at Court.',
    );
  if (!read(h, 'boot')) {
    if (!read(h, 'merra'))
      return aim(
        'Merra heard her missing husband under the wharf.',
        x < 0 && y < 3
          ? 'Walk down the gangplank. Speak to Merra by the fishing net.'
          : x > 2 || y > 1
            ? 'Return to Cobblers’ Wharf. Merra is by the net near your ship.'
            : 'Find Merra by the fishing net on Cobblers’ Wharf.',
        'merra',
      );
    return aim(
      'Merra can hear Tom through the boards.',
      'Lower the boot on the cord, just east of Merra. Watch the water.',
      'boot',
    );
  }
  if (!read(h, 'ferryman'))
    return aim(
      'Merra says the ferryman still feeds Tom’s crew.',
      y <= 1
        ? x <= 0
          ? 'Head north from the gangplank to Red Bridge.'
          : 'Go west past Merra to the gangplank. Turn north into Lantern Canal.'
        : x > 0
          ? 'Take the west road from the offices to Lantern Canal. Find the ferryman by Red Bridge.'
          : x < 0
            ? 'Cross to the east bank. The ferryman is at the east end of Red Bridge.'
            : 'Meet the ferryman at Red Bridge on this bank.',
      'ferryman',
    );
  if (!lampLit(h))
    return aim(
      'Tom’s skiff comes when the pilot lamp burns.',
      x <= -5
        ? 'Go east under the arch to the pilot lamp by the water.'
        : x <= -4
          ? y > 6
            ? 'Follow the west bank south to the pilot lamp.'
            : 'Light the pilot lamp on the west bank, north of Red Bridge.'
          : x < 0
            ? 'Cross west to the lamp midway between the two bridges.'
            : y >= 8
              ? 'Cross North Bridge to the west bank. Turn south to the pilot lamp.'
              : 'Cross Red Bridge to the west bank. Turn north to the pilot lamp.',
      'pilot',
    );
  if (!lower && y === 9 && x > 0)
    return aim(
      'The lookout is at the end of the north quay.',
      'Return west to the canal. Turn south and take the east road to the offices.',
      ...(!read(h, 'death') ? ['death' as const] : []),
      ...(!read(h, 'work') ? ['work' as const] : []),
    );
  if (x <= 0 && y >= 2 && !lower && !tollOpen(h))
    return aim(
      'The stamped token belongs to the two customs offices.',
      x <= -5
        ? 'Go east through the arch. Follow the quay north.'
        : x < 0
          ? y === 4 && x > -4
            ? 'Finish crossing Red Bridge to the east. Take the next road north to the offices.'
            : y >= 8
              ? 'Cross North Bridge east. Turn south for the offices.'
              : 'Go north along the west bank. Cross North Bridge to the east.'
          : y > 5
            ? 'Go south to the OFFICES sign. Turn east and find the iron grille.'
            : 'Take the east passage marked OFFICES. Read the records beside the grille.',
      ...(!read(h, 'death') ? ['death' as const] : []),
      ...(!read(h, 'work') ? ['work' as const] : []),
    );
  if (!tollOpen(h)) {
    const why = 'Two offices stamped Tom’s token. What did each record?';
    if (read(h, 'death'))
      return aim(
        'The Prince’s office says Tom drowned.',
        'Go around the south end of the grille. Read the green pay slip on the east side.',
        'work',
      );
    if (read(h, 'work'))
      return aim(
        'Tom collected his pay in person.',
        'Go around the south end of the grille. Read the red death roll on the west side.',
        'death',
      );
    return aim(
      why,
      y <= 2
        ? 'Follow the wharf east and turn north towards the offices.'
        : 'Read the red and green records on opposite sides of the iron grille.',
      'death',
      'work',
    );
  }
  if (!lower && x <= 0 && y >= 2)
    return aim(
      'You need the customs pier east of the offices.',
      x <= -5
        ? 'Take the arch east. Cross either bridge to the east bank.'
        : x < 0
          ? 'Cross either bridge east and take the road marked OFFICES.'
          : 'Take the road marked OFFICES and go around the south end of the grille.',
      'bell',
    );
  if (!h.bell)
    return aim(
      'Tom collected his wages a day after both offices declared him dead.',
      x >= 10
        ? 'Ring the customs bell at the north end of the pier.'
        : y >= 7
          ? 'Go east out of the watch house. The bell hangs in the arch.'
          : 'Reach the bell to the east. Take the watch road or crouch through the drain.',
      'bell',
    );
  if (!lower) {
    if (!hasBrakeKey(h))
      return aim(
        'The skiff is waiting on the other side.',
        'Go north through the bell arch. Follow the quay west to the canal.',
        'bell',
      );
    if (h.shortcut)
      return aim(
        'The chain now links both ports.',
        y > 5
          ? 'Go south past the crane. Walk east through the chain ferry frame.'
          : 'Walk east through the chain ferry frame just south of the crane.',
      );
    if (read(h, 'span') && h.arm !== 1)
      return aim(
        'The broken pier below needs a bridge. Shadows can carry weight there.',
        'Turn the crane wheel south of the bell until the hanging gangway points east.',
        'crane',
      );
    if (h.arm === 1 && read(h, 'span'))
      return aim(
        'The gangway’s shadow spans the broken pier below.',
        'Go north through the bell arch. Return to the broken pier and walk across.',
        'bell',
      );
    return aim(
      'Tom’s key fits the brake in the tow yard below.',
      'Walk north through the bell arch. Go south from the OFFICES sign.',
      'bell',
    );
  }
  if (!hasBrakeKey(h)) {
    const why = 'Tom left something for you in the skiff at North Bridge.';
    if (x >= 14) {
      if (h.arm !== 1)
        return aim(why, 'Take the chain west to daylight. Go north through the bell arch.', 'door');
      return aim(
        why,
        y > 5
          ? 'Go south to the broken pier. Cross west towards the old offices.'
          : 'Return west over the broken pier. Turn north at the pay office.',
        'skiff',
      );
    }
    if (y === 9 && x > 0)
      return aim(why, 'Follow the north quay all the way west. Turn south at the canal.', 'skiff');
    if (x > 5)
      return aim(why, 'Go west to the pay office. Follow the north passage to the quay.', 'skiff');
    if (x === 5)
      return aim(why, 'Take the passage north from the pay office. Follow the quay west.', 'skiff');
    if (x > 0) return aim(why, 'Head west to the canal, then north to North Bridge.', 'skiff');
    if (y === 4 && x < 0 && x > -4)
      return aim(
        why,
        'Finish crossing Red Bridge. Follow the bank north to North Bridge.',
        'skiff',
      );
    if (x <= -5) return aim(why, 'Go east through the arch. Turn north along the water.', 'skiff');
    return aim(
      why,
      y === 8
        ? 'Find the rope at the middle of North Bridge. Haul up the basket.'
        : y === 9
          ? 'Go south one turning. Cross onto North Bridge to the west.'
          : 'Follow the canal north to North Bridge. Find the rope on the bridge.',
      'skiff',
    );
  }
  if (x <= 13) {
    if (x <= 0 || (y === 9 && x < 5))
      return aim(
        'You have the key to the brake in the tow yard.',
        x <= -5
          ? 'Go east through the arch to the canal.'
          : x < 0
            ? 'Cross the nearest bridge to the east bank.'
            : y === 9
              ? 'Go east to the old offices. Turn south at the OFFICES sign.'
              : y > 5
                ? 'Go north to the corner, then east to the old offices.'
                : 'Follow the bank to the OFFICES sign. Head east and go around the grille.',
        'span',
      );
    // When the wheel is elsewhere, guide the reverse journey too. A
    // different camera or an unvisited map square cannot reveal a shortcut.
    if (h.arm !== 1 && (read(h, 'span') || h.shortcut)) {
      return aim(
        'The crane in daylight controls the shadow here.',
        y === 9
          ? x === 10
            ? 'Walk south through the bell arch to reach the crane in daylight.'
            : 'Follow the north quay east to the arch. Walk south through it.'
          : x > 5
            ? 'Go west to the offices, then north and east to the bell arch.'
            : x === 5
              ? 'Go north to the corner, then east to the bell arch.'
              : 'Find the north passage from the pay office. Turn east at the corner.',
        'return',
      );
    }
    if (x >= 10 && y === 5 && h.arm !== 1)
      return aim(
        'There is a gap in the pier. Remember the boot’s shadow.',
        'Check the mooring post here. The bell arch leads back to the crane above.',
        'span',
      );
    return aim(
      'You are under Seaward. Follow Tom’s knocking.',
      y === 9 && x > 5
        ? 'Go west to the corner. Turn south there, towards the old offices.'
        : y >= 6 && x === 5
          ? 'Follow the passage south. Turn east at the old pay office.'
          : x >= 10 && h.arm === 1
            ? 'Walk east across the dark planks. The shadow will hold you.'
            : 'Follow the pier east from the pay office to the mooring post.',
      'span',
    );
  }
  if (!h.shortcut && y === 4 && x === 14)
    return aim(
      'The chain ferry can give you a way back.',
      'Fasten the chain here for a shortcut, or go north to the brake.',
      'door',
    );
  if (!h.winch)
    return aim(
      'A chain holds the sailors at work.',
      y === 9
        ? 'Use Tom’s key to lock the brake at the west end of this pier.'
        : x === 18
          ? 'Crouch and head north. Turn west at the end of the passage.'
          : 'Lock the brake on the north pier. The low passage to the east avoids the guard.',
      'winch',
    );
  if (!h.freed)
    return aim(
      'The rope has gone slack.',
      y >= 6
        ? x === 18
          ? 'Crouch and go south, then turn west towards the barred gate.'
          : 'Return by the eastern passage or the guarded pier. The gate is south of the broken pier.'
        : 'Open the barred gate south of the broken pier.',
      'gate',
    );
  if (!read(h, 'chest'))
    return aim(
      'The customs scales can lift one load to daylight.',
      read(h, 'tom')
        ? 'Inspect the chained chest east of the boat.'
        : 'Talk to Tom beside the boat and inspect the chest on the opposite pan.',
      ...(!read(h, 'tom') ? ['tom' as const] : []),
      'chest',
    );
  if (!h.hook)
    return aim(
      'Twelve sailors are in the boat. The chest holds the next sixty names.',
      'Attach the hook beside either load. You can still change it.',
      'boat',
      'freight',
    );
  if (!h.checked)
    return aim(
      'The hook is on the ' + h.hook + '. Nothing has moved yet.',
      y <= 2
        ? 'Face the brass ring by the CHECK LOAD sign. It is safe to look.'
        : 'Go south past the scales. Find the brass ring marked CHECK LOAD near the rail.',
      'check',
    );
  return aim(
    manifest[h.checked],
    'Move the hook to change your choice. Pull the red lever marked FINAL LIFT to commit.',
    'bolt',
  );
}
export function answerVey(s: Visit, answer: boolean) {
  const h = s.seaward;
  if (!h?.question || (answer && h.question !== 'can-answer'))
    return 'No one is waiting for that answer.';
  delete h.question;
  record(
    s,
    'reply',
    'The gallery',
    (answer
      ? '“Grain. And who pulled the ship?”\n\nVey puts his knife away and leaves without a word.'
      : '“I knew the names of every child in the bread queue,” Vey says. “I still do.” He closes his knife and leaves.') +
      '\n\nTom takes your arm. “Vey made us tow his ships under the patrols. We’ve been hauling them for weeks.”\n\nHe points to the scales. “The bell will take us home as cargo. But Vey cut one rope. We have one lift left.”',
  );
}
export function useHarbour(w: AdventureWorld, s: Visit, clear: Clear) {
  const h = s.seaward!,
    id = harbourTarget(w, s, clear)?.id;
  if (!id) return 'Move closer and face the brass marker.';
  const note = (text: string, title: string = stations[id].label) => record(s, id, title, text);
  const known = read(h, id);
  const rotate = () => {
    delete h.checked;
  };
  switch (id) {
    case 'captain':
      return note(
        '“Welcome to Seaward. We’ve tied up at Cobblers’ Wharf. See the woman mending a net? That’s Merra, the one who wrote to you.”\n\nThe captain lowers his voice. “Her husband Tom steered my ship for six years. I went to his funeral last week.”',
        'Landfall in Mieres',
      );
    case 'merra':
      return note(
        h.freed
          ? '“I can mend any shoe he brings me. That was our bargain when we married. He never said what he’d do if I wore out first.”'
          : known
            ? '“Tom’s a helmsman. Three knocks, a rest, two more. When he came back from a night tide I’d hear it through two streets of rain. Try the cord by the south edge.”'
            : '“My husband Tom never used a key. Three knocks, a pause, two more. I’d always open the door.”\n\nMerra puts her net down. The boards knock beneath your feet.\n\n“His feet were cold. In the dark I sent him two left boots. There’s a right one on that cord now. Will you lower it?”',
      );
    case 'boot':
      h.lowered = !h.lowered;
      return note(
        h.lowered
          ? 'The boot hangs above the water. A bare foot steps into its shadow. The cord goes taut.\n\n“Tom!” Merra kneels on the boards. “He’s alive. Oh, I owe that ferryman an apology. He says he still feeds Tom and his men.”\n\n“Try Red Bridge on Lantern Canal, just north of your ship.”'
          : 'You haul up an empty boot. Far below, something takes one last step and stops. A thumbprint of black salt is drying on the rope.',
        h.lowered ? 'Lowering the line' : 'Hauling in',
      );
    case 'ferryman':
      return note(
        lampLit(h)
          ? hasBrakeKey(h)
            ? 'The ferryman turns the scrap of sailcloth over. “That knot. My lad tied it.” He fastens it round his wrist. “Go on, then. I’ll have the kettle on.”'
            : '“Did she come in straight? Tom always did take pride in making a good landing.”'
          : '“My son sailed with Tom. I send twelve loaves out in their skiff every dawn. Every dusk she comes back empty.”\n\n“Why don’t you go with her?”\n\n“I did. She sat there till I got out.”\n\nHe cups a flame between his hands. “Here. Light the pilot lamp. Cross Red Bridge, then turn north. Tom will bring her in.”',
      );
    case 'pilot':
      if (!read(h, 'ferryman'))
        return record(
          s,
          'cold-lamp',
          'The pilot lamp',
          'The wick is dry. A note on the glass reads “Ask the ferryman at Red Bridge for a light.”',
        );
      return note(
        known
          ? 'The lamp burns steadily. The stamped token from Tom’s boat belongs in the slot below the customs bell.'
          : 'You lift the shutter. A skiff crosses without a rower. The bow rope goes taut. Three tugs. A pause. Two more.\n\nUnder the bread cloth you find Tom’s brass pay token, stamped twice. On its edge are the words “Present at the customs bell.”\n\nCompare the stamps with the records in the two offices.',
        'An empty boat',
      );
    case 'baker':
      return note(
        '“When we were starving, Oren Vey brought in the grain. I baked the first loaf myself.”\n\nShe puts aside a dozen loaves for the ferryman. “One with caraway for Tom.”\n\nShe cuts you a heel. “His wife hates caraway. He used to kiss her just to hear her complain.”',
      );
    case 'terrace':
      return note(
        'The canal runs all the way back to your ship. The ferryman is setting a second cup beside his own.\n\nFrom up here you can see that he does it even when there’s no one about.',
        'A moment above the roofs',
      );
    case 'skiff':
      return note(
        known
          ? 'The skiff is tied up safely. Tom’s key fits the iron brake in the tow yard east of the old offices.'
          : 'An iron key lies among the crumbs. A strip of sailcloth is knotted round it. Two different hands have written on it.\n\n“Merra, send help. They make us tow the ships. Go east from the pay office. This key locks the brake in the yard. Tom.”\n\nOn the hem, in smaller letters, “Dad, we got the bread.”',
        'The bread basket',
      );
    case 'flour':
      return note(
        'Eleven small heaps of flour on a cold counter. A twelfth has been swept into the shape of a heart. Someone has pressed a single caraway seed into the middle.',
      );
    case 'tablet':
      return note(
        'TO OREN VEY, CUSTOMS CLERK\n\nFor the first ship through the blockade. One hundred and twelve sacks of grain. For the winter in which no child of Cobblers’ Wharf went hungry.\n\nUnder the names of the bakers, someone has scratched a question. “Where are the crew?”',
      );
    case 'net':
      return note(
        '“The Governor’s men carry green wax. Prince Darien’s men use red. If you have a grievance you go up the stairs to the north. Then you spend the rest of your life walking round the grille.”\n\nHe gives you directions to the west door, then changes his mind. “Try the east first. They close at ebb.”',
      );
    case 'tally':
      return note(
        'Two halves of a hazel stick fit together. A notch on one half means a day’s work. A notch across both means a death. Here the cut goes clean through a name and a thumbprint. On the back are a dozen little crosses.',
      );
    case 'law':
      return note(
        '“Arron Vaumel owns the trade here. Every guild answers to him. The law he shares with Darien Avan, Prince of Avanil. Each keeps his own register. I’m paid by the line to copy from one into the other.”\n\n“Have they seen these pages?”\n\n“Which pages did you have in mind?” The clerk dips his pen.',
      );
    case 'carbon':
      return note(
        'A rubbing in lampblack. The flourishes of your own Court’s trade mark include a fly’s leg trapped in the wax of a waybill. The same leg is on the slip in Merra’s boot.\n\nA row of clean sheets bears the mark, ready for names.',
      );
    case 'death':
      return note(
        'OFFICE OF THE PRINCE OF AVANIL · 8 HAELYNIR\n\nTom, helmsman of the Salt Wife. Lost at sea with eleven hands. Certified at ebb by both offices. Relief payable to Merra, cobbler.\n\nThe wax is genuine. A red cord passes through the page, the binding and the Prince’s seal.' +
          (read(h, 'work') ? ' His wages were paid a day later.' : ''),
      );
    case 'work':
      return note(
        'GUILD PAY OFFICE · 9 HAELYNIR\n\nTom, helmsman. One night hauling across the Straits of Aerele. Eleven hands under his charge. Payment received in person.\n\nThe green wax is genuine. The mark is a boot with the toe turned out.' +
          (read(h, 'death') ? ' He was already a day dead.' : ''),
      );
    case 'fees':
      return note(
        'The first entry has no price. Beneath it are charges for passage by shadow under the Straits of Aerele, clear of the Prince’s patrols. Flour gives way to wine, weapons and eventually passengers. Oren Vey has signed for every coin.\n\nA note in the margin reads “Next sixty certified. No dates on this copy. Ask me alone. O.V.”',
      );
    case 'drain':
      return note(
        'The sluice under the weighing floor is just high enough to crawl through. Keep low all the way east. The iron rings on the ceiling are polished by the backs of other travellers.',
      );
    case 'watch':
      return note(
        'Two bowls of broth and three spoons. A folded order calls for a search of every cart on the road to the bell. The space for a signature is blank. On the back, a child has drawn a ship with its mast pointing down.',
      );
    case 'chalk':
      return note(
        'Two brass arcs trace the sweep of the crane. There is a third, older groove under the chalk. It runs from the loading berth to the far side of the customs sill. A deep nick marks where a stop pin was fitted.',
      );
    case 'pin':
      h.pin = true;
      return note(
        'You pull the greased pin out of its socket in the watch house. A rod slides back through the wall. Out on the pier, the crane clicks once past its old stop.',
      );
    case 'crane': {
      if (h.result) return 'The snapped tackle has jammed the drum.';
      if (
        s.team?.members.some((m) => onSpan(m.position)) ||
        s.tower?.foes.some((f) => f.hp && onSpan(f))
      )
        return 'The gangway is bearing weight. Clear its shadow before turning the wheel.';
      if (
        h.arm === 1 &&
        !h.shortcut &&
        s.team?.members.some((m) => below(m.position.x) && grid(m.position).x >= 14)
      )
        return 'Someone is still across the breach. Open the return chain on the far pier first.';
      h.arm = ((h.arm + 1) % (h.pin ? 3 : 2)) as 0 | 1 | 2;
      rotate();
      return note(
        [
          'The hanging gangway lies along the current. Its shadow ends in open water.',
          'The gangway swings east. Its shadow touches both broken ends of the pier below.',
          'The wheel slips into the worn groove. From the boat’s berth a single dark stripe runs beyond the threshold under the bell.',
        ][h.arm]!,
        armNames[h.arm],
      );
    }
    case 'oath':
      return note(
        '“At ebb I shall conduct all whom the two keepers of the law certify lost at sea to the farther shore.”\n\nThe bronze dates from the Empire. The word for “lost” has been polished smooth by a thousand thumbs. There is no word for “breathing”.',
      );
    case 'bell':
      if (h.bell)
        return note(
          'The slot still holds Tom’s token. Walk through the arch to the north to reach Lower Seaward.',
        );
      if (!lampLit(h))
        return note(
          'An empty slot beneath the bell takes a brass pay token. Ask the ferryman on Lantern Canal about Tom’s boat.',
        );
      if (!tollOpen(h))
        return note(
          'The clapper is bound with a pair of legal ribbons. One bears the date of Tom’s death, the other the date of his last wages. Compare the originals at the grille and listen at the boot line.',
        );
      h.bell = true;
      return note(
        'You slip Tom’s token into the bell. “Both offices certify twelve souls lost at sea.”\n\nNow you understand. The bell believes the two seals. It took Tom and his crew into the Shadow World while they were still alive.\n\nBeyond the arch, the same harbour lies in darkness. The pilot lamp lights up Tom’s skiff at North Bridge. Three knocks. Then two.',
      );
    case 'return':
      if (hasBrakeKey(h))
        return note(
          'The arch to the south leads back to daylight. For the tow yard, turn south at the OFFICES sign and follow the pier east.',
        );
      return note(
        'Follow the street west past the old offices to North Bridge. Over their roofs, hulls roll in a swell you cannot feel. The ashes of breakfast fires sift down on your sleeves.\n\nThe arch to the south leads back to daylight.',
      );
    case 'boy':
      if (!hasBrakeKey(h))
        return note(
          'The boy tilts his slate. A little boat runs along the chalk line, all the way to the left edge. “Keep going west. Turn south when you get to the water. It’s tied under the white bridge.”',
        );
      return note(
        'The boy rubs at his slate. “I write the names as they pass. But I have to write very fast. Sometimes my chalk gets ahead of me.”\n\nHe turns the slate face down. “Go south at the corner. You can hear their rope from the old offices.”',
      );
    case 'echo':
      return note(
        'On this side of the grille a pen is moving by itself. Each time it reaches the end of a line it waits for an answer from the empty chair. On the floor under the chair are little heaps of red and green wax.',
      );
    case 'spool':
      return note(
        h.lowered
          ? 'You can stand on the boot’s shadow. When you press your heel down, waxed thread bites into your skin. From the boards above comes the sound of Merra laughing in disbelief.'
          : 'The shadow of the cord is far overhead. A man has written in the salt with his toe. “Tell her the patch held.”',
      );
    case 'loaf':
      return note(
        'There are twelve heels of bread in the oven. Each has a name picked out in grain. One, no bigger than a copper, is for the helmsman. Some of the loaves are still warm.',
      );
    case 'master':
      return note(
        '“They put a rope in our hands and a ship on the other end. We took her under the patrols, keel overhead the whole crossing. When I asked Vey to let us go he said he had another tide booked.”\n\nThe last page is a diagram of the crane beyond the east drain.',
      );
    case 'span':
      return note(
        h.arm === 1
          ? 'The planks overhead are out of reach. Their shadow is firm under your foot. The chain on the far side leads back to the crane.'
          : 'The mooring rope ends in mid-air. Above, the gangway lies off the line of the pier. Return through the bell arch and turn the crane.',
      );
    case 'door':
      h.shortcut = true;
      return note(
        'The return chain locks onto the upper bollard. Walk west through this frame to the crane. Come east through the matching frame above to return here.',
      );
    case 'roll':
      return note(
        'Twelve sets of clothes hang from the rail. In each pocket is a receipt for burial at sea. Beyond the bars you see the owners leaning into the same wet rope. The brake chain runs north past the sentry.',
      );
    case 'lantern':
      return note(
        '“The thing in the north aisle can’t bend its back. Crawl behind the lamps up this side and you’ll come out beyond it. Mind you leave the wicks alone. They’ve got to last until morning.”',
      );
    case 'winch':
      if (!hasBrakeKey(h))
        return record(
          s,
          'brake-lock',
          'The brake needs a key',
          'The key is missing. Return west to Lantern Canal. Look in Tom’s skiff under North Bridge.',
        );
      h.winch = true;
      return note(
        'You turn Tom’s key. The brake catches. In the yard to the south twelve pairs of hands let go of the towrope.\n\n“Did my father get my message?” a sailor calls. For the first time you hear a voice instead of knocking.\n\nThe chain hangs slack. You can lift the grille now.',
      );
    case 'gate':
      if (!h.winch)
        return note(
          'The rope climbs through a brake on the north pier. Behind the grille a barefoot man beats time on an iron ring. Three knocks, a rest, two more. He will not let the others stop while there is still a pull on the line.',
        );
      h.freed = true;
      h.question = read(h, 'tablet') ? 'can-answer' : 'heard';
      return note(
        'Tom runs for the exit. Something hurls him back. The two official seals burn through his shirt.\n\n“The bell thinks we’re dead,” he gasps. “It won’t let us walk out.”\n\nOn the gallery, customs clerk Oren Vey cuts one of the two ropes above the scales. “Do you know what we carried the first time?”',
        'The customs gallery',
      );
    case 'tom':
      return note(
        known
          ? '“The bell thinks we’re dead. We can’t walk home. But it lets paid cargo through, so I put my crew in the boat.”\n\nTom touches the rope. “Hook the load you want to send up. Look through the brass ring at the south rail. The red lever starts the lift.”'
          : '“Their ship came through in an hour. We spent a week hauling it. My crew thought the knocking was to keep us in step.”\n\nTom holds out two raw hands. “It was so Merra would hear me.”\n\n“We can go up in the boat as cargo. But look in the chest before you choose what to lift.”',
      );
    case 'chest':
      return note(
        'Sixty more death orders. Sixty people still alive, just as Tom was. Their names and the dates are here, beside the dies used to stamp the seals.\n\nYou ease one slip through the lid. Its ink vanishes in the light. The papers can only reach the surface inside the sealed chest.',
      );
    case 'warning':
      return note(
        '“The bell counts everyone who passes through it.”\n\nThe surviving rope is fraying. It can lift one load. Move the hook and check the load at the brass ring as often as you wish. Only the red lever starts the lift.',
      );
    case 'boat':
    case 'freight':
      if (h.result) return 'The rope has parted.';
      h.hook = id === 'boat' ? 'boat' : 'chest';
      rotate();
      return note(
        'The scales will lift the ' +
          h.hook +
          '. You can move the hook as often as you like.\n\nGo to the south rail, past the two pans. Look through the large brass ring to check what will reach the surface. The red lever starts the lift.',
      );
    case 'check':
      if (!read(h, 'chest'))
        return note(
          'A scrap of paper sticks out of the lid. Inspect the chest before checking the load.',
        );
      if (!h.hook) return note('The hook hangs loose between the pans.');
      h.checked = pathFor(h);
      return note(
        manifest[h.checked!] +
          '\n\nThe bell counts everyone who passes through it. The red lever will start the lift. Once you pull it, the rope will break. You can still change the rigging and check again.',
        'The route is clear',
      );
    case 'bolt':
      if (h.result) return 'The rope has snapped. The bolt cannot be used again.';
      if (!h.checked || h.checked !== pathFor(h))
        return note(
          'The lever is locked. Attach the hook to a load, then look through the brass ring at the south rail.',
        );
      h.result = h.checked;
      return note(manifest[h.result], 'The last weighing');
  }
}
