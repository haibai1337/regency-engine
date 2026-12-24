import { z } from 'zod';

/** P2-C review contract. Independent of campaign state, RNG, assets and rendering.
 * Factual grid/rate inputs: docs/original/MILITARY.md. Scheduling, routing,
 * reservations and controls below are explicit HD policies, not retail emulation. */
export const MOVEMENT_CONTRACT = 'BATLP0-movement-v1';
export const BATTLEFIELD_SOURCES = {
  wad: 'e5a826ff06c8a34ab7e44852b1697fc4e47853f7b885c4d3188a36bca9b4d37a',
  scene: 'ff70915ea6413beae435ed14ae39c5983c7a2ba03c4e232e9bd75b5eab574e56',
} as const;
export const NAVIGATION_FINGERPRINT = `${MOVEMENT_CONTRACT}:${BATTLEFIELD_SOURCES.wad}:${BATTLEFIELD_SOURCES.scene}:3x5-normal`;
export const TICK_MS = 50; // HD 20 Hz, not a claim about native gTick duration.
export const MAX_REVIEW_TICKS = 100000;
export type Side = 'home' | 'away';
export const validCell = (cell: number) => Number.isInteger(cell) && cell >= 0 && cell < 15;
export function cellPosition(cell: number, side: Side = 'home') {
  if (!validCell(cell))
    throw Error('Outside the original 3×5 field; reserves are not implemented.');
  return {
    x: -1536 + (cell % 5) * 768,
    y: -960 + Math.floor(cell / 5) * 768 + (side === 'away' ? 384 : 0),
  };
}
/** Half-open UI boundaries are an HD convention. Native axes and dimensions are retained. */
export function groundCell(x: number, y: number): number | undefined {
  if (
    !Number.isFinite(x) ||
    !Number.isFinite(y) ||
    x < -1920 ||
    x >= 1920 ||
    y < -1152 ||
    y >= 1152
  )
    return;
  return Math.floor((y + 1152) / 768) * 5 + Math.floor((x + 1920) / 768);
}
export function neighbours(cell: number) {
  return [cell - 5, cell - 1, cell + 1, cell + 5]
    .filter(
      (n) =>
        validCell(n) &&
        Math.abs((n % 5) - (cell % 5)) + Math.abs(Math.floor(n / 5) - Math.floor(cell / 5)) === 1,
    )
    .sort((a, b) => a - b);
}
export interface MovementUnit {
  readonly id: string;
  readonly side: Side;
  readonly nativeType: 628;
  readonly strategicIcon: 3;
  readonly move: 2;
  readonly cell: number;
  readonly edge?: { readonly to: number; readonly distance: number };
  readonly queue: readonly number[];
  readonly facing: number; // radians, north=0; display only, does not affect legality
  readonly waits: number;
  readonly status: string;
}
const commandSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('move'),
      ids: z.array(z.string()).min(1).max(3),
      target: z.number().int(),
      append: z.boolean(),
    })
    .strict(),
  z.object({ kind: z.literal('stop'), ids: z.array(z.string()).min(1).max(3) }).strict(),
]);
export type MovementCommand = z.infer<typeof commandSchema>;
export interface MovementState {
  readonly contract: typeof MOVEMENT_CONTRACT;
  readonly fingerprint: typeof NAVIGATION_FINGERPRINT;
  readonly tick: number;
  readonly units: readonly MovementUnit[];
  readonly log: readonly { readonly tick: number; readonly command: MovementCommand }[];
}
export function createMovement(): MovementState {
  return {
    contract: MOVEMENT_CONTRACT,
    fingerprint: NAVIGATION_FINGERPRINT,
    tick: 0,
    log: [],
    units: [0, 2, 4, 12].map((cell, i) => ({
      id: i < 3 ? `archers-${i + 1}` : 'opponent-1',
      side: i < 3 ? 'home' : 'away',
      nativeType: 628,
      strategicIcon: 3,
      move: 2,
      cell,
      queue: [],
      facing: i < 3 ? 0 : Math.PI,
      waits: 0,
      status: i < 3 ? 'Standing' : 'Inert opponent; combat excluded',
    })),
  };
}
export function unitPosition(unit: Pick<MovementUnit, 'cell' | 'side' | 'edge'>) {
  const start = cellPosition(unit.cell, unit.side);
  if (!unit.edge) return start;
  const end = cellPosition(unit.edge.to, unit.side);
  return {
    x: start.x + Math.sign(end.x - start.x) * unit.edge.distance,
    y: start.y + Math.sign(end.y - start.y) * unit.edge.distance,
  };
}
// Conservative P2-C guard: either side blocks a cell, although original combat
// supports one unit in each side's half. Hold source AND destination until arrival.
function occupied(units: readonly Pick<MovementUnit, 'id' | 'cell' | 'edge'>[], id: string) {
  return new Set(
    units.filter((u) => u.id !== id).flatMap((u) => (u.edge ? [u.cell, u.edge.to] : [u.cell])),
  );
}
export function movementRoute(
  state: { units: readonly Pick<MovementUnit, 'id' | 'cell' | 'edge'>[] },
  id: string,
  target: number,
  from?: number,
): number[] | undefined {
  const unit = state.units.find((u) => u.id === id);
  if (!unit || !validCell(target)) return;
  const start = from ?? unit.edge?.to ?? unit.cell,
    blocked = occupied(state.units, id);
  if (blocked.has(target)) return;
  const paths = [[start]],
    seen = new Set([start]);
  for (let i = 0; i < paths.length && i < 15; i++) {
    const path = paths[i]!,
      current = path.at(-1)!;
    if (current === target) return path;
    for (const n of neighbours(current))
      if (!seen.has(n) && !blocked.has(n)) {
        seen.add(n);
        paths.push([...path, n]);
      }
  }
}
export type MovementPlan =
  | { ok: true; orders: { id: string; target: number; path: number[] }[] }
  | { ok: false; reason: string };
/** Shared by hover preview, UI submission and replay. Group allocation is atomic. */
export function planMovement(state: MovementState, input: unknown): MovementPlan {
  const parsed = commandSchema.safeParse(input);
  if (!parsed.success) return { ok: false, reason: 'Invalid movement command.' };
  const c = parsed.data,
    ids = [...new Set(c.ids)].sort();
  if (state.tick >= MAX_REVIEW_TICKS)
    return { ok: false, reason: 'Review tick budget reached; reopen the fixture.' };
  if (
    ids.length !== c.ids.length ||
    ids.some((id) => !state.units.some((u) => u.id === id && u.side === 'home'))
  )
    return { ok: false, reason: 'Select one to three friendly units with stable IDs.' };
  if (state.log.length >= 2048)
    return { ok: false, reason: 'Review command budget reached; reset the fixture.' };
  if (c.kind === 'stop') return { ok: true, orders: [] };
  if (!validCell(c.target))
    return { ok: false, reason: 'Outside the original 3×5 field; reserve deployment is excluded.' };
  if (
    state.units.some((u) => u.side === 'away' && (u.cell === c.target || u.edge?.to === c.target))
  )
    return {
      ok: false,
      reason: 'Enemy-occupied cell: entering it can trigger combat, outside P2-C.',
    };
  const claimed = new Set(
    state.units.filter((u) => !ids.includes(u.id)).flatMap((u) => [...u.queue]),
  );
  const distance = (a: number, b: number) =>
    Math.abs((a % 5) - (b % 5)) + Math.abs(Math.floor(a / 5) - Math.floor(b / 5));
  const candidates = Array.from({ length: 15 }, (_, i) => i).sort(
    (a, b) => distance(a, c.target) - distance(b, c.target) || a - b,
  );
  const orders: { id: string; target: number; path: number[] }[] = [];
  for (const id of ids) {
    const unit = state.units.find((u) => u.id === id)!;
    if (c.append && unit.queue.length >= 8)
      return { ok: false, reason: 'Queue is limited to eight destinations per unit.' };
    const from = c.append
      ? (unit.queue.at(-1) ?? unit.edge?.to ?? unit.cell)
      : (unit.edge?.to ?? unit.cell);
    let order;
    for (const target of ids.length === 1 ? [c.target] : candidates) {
      if (claimed.has(target)) continue;
      const path = movementRoute(state, id, target, from);
      if (path) {
        order = { id, target, path };
        break;
      }
    }
    if (!order)
      return {
        ok: false,
        reason:
          'No reachable unclaimed destination. Occupancy and active reservations block this order.',
      };
    orders.push(order);
    claimed.add(order.target);
  }
  return { ok: true, orders };
}
export function issueMovement(
  state: MovementState,
  input: unknown,
): { state: MovementState; result: MovementPlan } {
  const result = planMovement(state, input);
  if (!result.ok) return { state, result };
  const command = commandSchema.parse(input);
  const units = state.units.map((u) => {
    if (!command.ids.includes(u.id)) return u;
    const target = result.orders.find((o) => o.id === u.id)?.target;
    return {
      ...u,
      queue: command.kind === 'stop' ? [] : command.append ? [...u.queue, target!] : [target!],
      waits: 0,
      status:
        command.kind === 'stop'
          ? u.edge
            ? 'Stopping at next cell; reservation held'
            : 'Stopped'
          : 'Order accepted',
    };
  });
  return { state: { ...state, units, log: [...state.log, { tick: state.tick, command }] }, result };
}
/** One fixed tick. Stable ID order resolves simultaneous requests, no random draws. */
export function stepMovement(state: MovementState): MovementState {
  if (state.tick >= MAX_REVIEW_TICKS) return state;
  const units = [...state.units];
  for (const original of [...units].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
    if (original.side !== 'home') continue;
    const index = units.findIndex((u) => u.id === original.id);
    let u = original;
    if (!u.edge && u.queue.length) {
      if (u.queue[0] === u.cell) u = { ...u, queue: u.queue.slice(1), waits: 0 };
      if (u.queue.length) {
        const path = movementRoute({ units }, u.id, u.queue[0]!);
        if (!path || path.length < 2) {
          const waits = u.waits + 1;
          u = {
            ...u,
            waits,
            queue: waits >= 200 ? [] : u.queue,
            status:
              waits >= 200
                ? 'Order cancelled after 200 blocked ticks'
                : 'Waiting for occupied route',
          };
        } else {
          const to = path[1]!,
            start = cellPosition(u.cell, u.side),
            end = cellPosition(to, u.side);
          u = {
            ...u,
            edge: { to, distance: 0 },
            waits: 0,
            facing: Math.atan2(end.x - start.x, end.y - start.y),
            status: 'Marching',
          };
        }
      } else u = { ...u, status: 'Arrived' };
    }
    if (u.edge) {
      const distance = Math.min(768, u.edge.distance + 5 * u.move); // native base-rate multiplier, normal terrain only
      if (distance === 768) {
        const cell = u.edge.to;
        u = {
          ...u,
          cell,
          edge: undefined,
          queue: u.queue[0] === cell ? u.queue.slice(1) : u.queue,
          status: u.queue.length ? 'At cell' : 'Stopped',
        };
      } else u = { ...u, edge: { ...u.edge, distance } };
    }
    units[index] = u;
  }
  return { ...state, tick: state.tick + 1, units };
}
export function exportMovement(state: MovementState) {
  return {
    contract: state.contract,
    fingerprint: state.fingerprint,
    tick: state.tick,
    log: state.log,
  };
}
export function replayMovement(input: unknown): MovementState {
  const data = z
    .object({
      contract: z.literal(MOVEMENT_CONTRACT),
      fingerprint: z.literal(NAVIGATION_FINGERPRINT),
      tick: z.number().int().min(0).max(MAX_REVIEW_TICKS),
      log: z
        .array(z.object({ tick: z.number().int().min(0), command: commandSchema }).strict())
        .max(2048),
    })
    .strict()
    .parse(input);
  let state = createMovement();
  for (const event of data.log) {
    if (event.tick < state.tick || event.tick > data.tick) throw Error('Non-monotonic replay tick');
    while (state.tick < event.tick) state = stepMovement(state);
    const next = issueMovement(state, event.command);
    if (!next.result.ok) throw Error(`Invalid replay order: ${next.result.reason}`);
    state = next.state;
  }
  while (state.tick < data.tick) state = stepMovement(state);
  return state;
}
/** Scheduler retains backlog, processes at most eight ticks per frame. Hidden and
 * paused intervals deliberately do not enter simulation time; no tick is skipped. */
export class MovementClock {
  private pendingMs = 0;
  advance(elapsedMs: number, speed: 0.5 | 1 | 2, active: boolean, step: () => void) {
    if (!active) return 0;
    if (!Number.isFinite(elapsedMs) || elapsedMs < 0) throw Error('Invalid frame interval');
    this.pendingMs += elapsedMs * speed;
    let count = 0;
    while (this.pendingMs + 1e-7 >= TICK_MS && count < 8) {
      step();
      this.pendingMs = Math.max(0, this.pendingMs - TICK_MS);
      count++;
    }
    return count;
  }
  get alpha() {
    return Math.min(1, this.pendingMs / TICK_MS);
  }
  get backlogMs() {
    return this.pendingMs;
  }
}
