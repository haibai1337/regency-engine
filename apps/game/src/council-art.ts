import plates from '../../../packages/import-tools/council-art.json';
import selections from '../../../packages/import-tools/art-selections.json';
import { variantForFaction } from './council-reports';

export type Court = keyof typeof plates.courts;
export type Introduction = { index: number; recording: string; elapsedMs: () => number };

// The two extensions retain the original human voice bank and their own realm texts.
export function courtForFaction(index?: number): Court {
  if (index === 13) return 'elinie';
  if (index === 19 || index === 32) return 'goblin';
  return variantForFaction(index);
}

export const frameWidth = plates?.frameWidth;
export const frameHeight = plates?.frameHeight;
const hashes: Record<string, string> = plates?.sha256;
const selection = selections.councilArtwork;

async function decode(file: string, width: number, height: number) {
  const img = new Image();
  img.src = selections.base + plates.base + file + '?v=' + hashes[file];
  await img.decode();
  if (img.naturalWidth !== width || img.naturalHeight !== height)
    throw Error('Unexpected Council art dimensions for ' + file);
  return img;
}

// Publish a single decoded set. Never mix a new hall with the old cast or vice versa.
export async function loadCourt(court: Court) {
  if (!plates || !selection) return;
  if (
    selection.status !== 'approved' &&
    !(selection.status === 'candidate' && selection.inGameReview)
  )
    return;
  const scene = plates.courts[court];
  const scroll = new Image();
  const frameFile = selections.assets['UI/SCRLBTN0.PCX']?.frameFile;
  if (!frameFile) throw Error('Missing Council scroll frame');
  scroll.src = selections.base + frameFile;
  const [room, frame, actors, torch] = await Promise.all([
    decode(scene.room, scene.width, scene.height),
    decode(scene.frame, 348, 660),
    Promise.all(
      scene.actors.map(async (actor) => ({
        ...actor,
        sheet: await decode(actor.file, actor.atlas.width, actor.atlas.height),
      })),
    ),
    'torch' in scene ? decode(scene.torch, 768, 768) : undefined,
    scroll.decode(),
  ]);
  const voice: Record<string, string> = scene.voice;
  return { court, room, frame, actors, torch, voice, extension: scene.extension };
}
export type PaintedCourt = NonNullable<Awaited<ReturnType<typeof loadCourt>>>;

// Overlap the first decode with campaign creation. Consume it once, so subsequent
// visits recheck the selected pack and never retain five courts of decoded sheets.
let opening: { court: Court; ready: ReturnType<typeof loadCourt> } | undefined;
export function prepareOpeningCourt(index?: number) {
  const court = courtForFaction(index);
  opening = { court, ready: loadCourt(court).catch(() => undefined) };
}
export function takeCourt(court: Court) {
  const prepared = opening;
  opening = undefined;
  return prepared?.court === court ? prepared.ready : loadCourt(court).catch(() => undefined);
}

// Timed accents in milliseconds. A hand can hold a prop aloft through a nod,
// and the mouth follows the recording independently of both.
type Track = [ms: number, position: number][];
const gestures: { cycle: number; head: Track; arm: Track }[] = [
  {
    // Chamberlain offers the scroll, then dips his chin.
    cycle: 3010,
    head: [
      [350, 0.8],
      [840, -0.85],
      [1360, 0.18],
      [1820, -0.36],
      [2410, 0],
    ],
    arm: [
      [620, 1],
      [940, 0.94],
      [1600, 0.1],
      [2060, 0.36],
      [2610, 0],
    ],
  },
  {
    // General leads with a firm nod and a shorter lift.
    cycle: 2590,
    head: [
      [290, -0.64],
      [820, 0.9],
      [1270, -0.47],
      [1670, 0.2],
      [2190, 0],
    ],
    arm: [
      [430, 0.94],
      [870, 0.44],
      [1220, 0.76],
      [1810, 0],
    ],
  },
  {
    // Wizard raises both hands slowly and holds the gesture.
    cycle: 3270,
    head: [
      [570, 1],
      [1230, -0.62],
      [1750, 0.4],
      [2280, -0.61],
      [2810, 0],
    ],
    arm: [
      [850, 1],
      [1390, 0.87],
      [2090, 0.16],
      [2540, 0.35],
      [2990, 0],
    ],
  },
  {
    // Spymaster looks down before drawing the message closer.
    cycle: 2830,
    head: [
      [460, -0.94],
      [1080, 0.72],
      [1580, -0.24],
      [1950, 0.31],
      [2380, 0],
    ],
    arm: [
      [710, 0.57],
      [1010, 0.46],
      [1440, 0.95],
      [2240, 0],
    ],
  },
];

function ease(t: number) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

function sample(track: Track, time: number) {
  let start = 0,
    from = 0;
  for (const [end, to] of track) {
    if (time < end) return from + (to - from) * ease((time - start) / (end - start));
    start = end;
    from = to;
  }
  return from;
}

function speechMouth(envelope: string, ms: number) {
  // Samples measure a window of sound. Interpolate between its centres, including silence.
  const t = Math.max(0, ms / plates.voiceStepMs - 0.5);
  const i = Math.floor(t);
  const a = Number(envelope[i] ?? 0),
    b = Number(envelope[i + 1] ?? 0);
  return Math.round(((a + (b - a) * ease(t - i)) * ease(ms / 40) * plates.mouthSteps) / 2);
}

export const restingPose = { head: 0, arm: 0, mouth: 0, eyes: 0 };
export type AdvisorPose = typeof restingPose;

export function advisorFrame(index: number, elapsed: number, envelope?: string) {
  const speaking = envelope !== undefined;
  const gesture = gestures[index]!;
  const ms = Math.max(0, elapsed);
  const offset = ms + index * 1379;
  const t = speaking ? ms % gesture.cycle : offset % (5900 + index * 310);
  const breath = (1 - Math.cos((2 * Math.PI * offset) / (3800 + index * 270))) / 2;
  const blink = (offset % (3470 + index * 410)) - 1220;
  const head = speaking
    ? sample(gesture.head, t)
    : 0.13 * breath + 0.42 * sample(gesture.head, t - 2870);
  const arm = speaking
    ? sample(gesture.arm, t)
    : 0.08 * breath + 0.35 * sample(gesture.arm, t - 2870);
  return {
    head: Math.round(head * plates.headSteps),
    arm: Math.round(arm * plates.armSteps),
    eyes: Math.round(plates.blinkSteps * (ease(blink / 60) - ease((blink - 90) / 90))),
    mouth: speaking ? speechMouth(envelope, ms) : 0,
  };
}

// Keep the last displayed joint positions across a change of speaker. The new
// voice owns the lips immediately, even during the short settling movement.
export function settleAdvisor(from: AdvisorPose, to: AdvisorPose, elapsed: number) {
  if (elapsed >= 320) return to;
  const weight = ease(elapsed / 320);
  return {
    ...to,
    head: Math.round(from.head + (to.head - from.head) * weight),
    arm: Math.round(from.arm + (to.arm - from.arm) * weight),
  };
}

export type AdvisorAtlas = PaintedCourt['actors'][number]['atlas'];

export function drawAdvisor(
  context: CanvasRenderingContext2D,
  sheet: HTMLImageElement,
  atlas: AdvisorAtlas,
  pose: AdvisorPose,
  previous?: AdvisorPose,
) {
  const { head, arm, mouth, eyes } = pose;
  const headChanged = previous?.head !== head;
  const mouthChanged = previous?.mouth !== mouth;
  const eyesChanged = previous?.eyes !== eyes;
  const armChanged = previous?.arm !== arm;
  if (!headChanged && !mouthChanged && !eyesChanged && !armChanged) return;

  // Replace only the moving rectangles. Erase the previous silhouette first so
  // semi-transparent hair, fingers and the edges of props never leave a trail.
  function replace(tile: AdvisorAtlas['head'], cell: number) {
    const { x, y, width, height, sx, sy, columns } = tile;
    context.clearRect(x, y, width, height);
    context.drawImage(
      sheet,
      sx + (cell % columns) * width,
      sy + Math.floor(cell / columns) * height,
      width,
      height,
      x,
      y,
      width,
      height,
    );
  }
  if (!previous) {
    context.clearRect(0, 0, frameWidth, frameHeight);
    context.drawImage(sheet, 0, 0, frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
  }
  if (armChanged) replace(atlas.arm, arm);
  const angle = head + plates.headSteps;
  // The head includes the open eyes and closed mouth. Restore it only when
  // the head moves or a facial detail returns to that neutral expression.
  const restore = headChanged || (mouthChanged && !mouth) || (eyesChanged && !eyes);
  if (restore) replace(atlas.head, angle);
  if (mouth && (restore || mouthChanged))
    replace(atlas.mouth, angle * plates.mouthSteps + mouth - 1);
  if (eyes && (restore || eyesChanged)) replace(atlas.eyes, angle * plates.blinkSteps + eyes - 1);
  // Stable diagnostic identifier. Zero is the resting frame.
  const joint = head < 0 ? plates.headSteps - head : head;
  const body = joint * (plates.armSteps + 1) + arm;
  context.canvas.dataset.frame = String(
    (body * (plates.mouthSteps + 1) + mouth) * (plates.blinkSteps + 1) + eyes,
  );
}
