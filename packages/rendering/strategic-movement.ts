import registry from '../import-tools/strategic-movement.json';
import relief from '../import-tools/strategic-movement-hd.json';
import named from '../import-tools/named-movement-hd.json';

export const MARCH_DURATION = registry.timing.durationMs;
export type MovementSheet = Extract<(typeof registry.sheets)[number], { id: string }>;
const sheets = new Map(
  registry.sheets.filter((s): s is MovementSheet => 'id' in s).map((s) => [s.name, s]),
);
export const movementSheet = (name: string) => sheets.get(name);
function movementRegistry(dir: string, sheets: readonly { name: string; file: string }[]) {
  return new Map(
    sheets.map((s) => [
      s.name,
      {
        file: '/original/enhanced/' + dir + '/runtime/' + s.file,
        width: relief.frame * registry.columns,
        height: relief.frame * registry.rows,
      },
    ]),
  );
}
const enhanced = movementRegistry('strategic-movement', relief.sheets);
const regents = movementRegistry('named-movement', named.sheets);
export const reliefFrameSize = relief.frame;
export const reliefFigureExtent = relief.extent;
export const reliefMovementSheet = (name: string) => regents.get(name) ?? enhanced.get(name);

/** Source sheets share a bounded cache with Relief. A named override must
 * never become somebody else (e.g. Chimaera -> WZRDF1) as the march begins. */
export function marchSheetKey(name: string, illustrated: boolean, regentId?: string) {
  if (!illustrated) return movementSheet(name) ? name : undefined;
  if (regentId) return regents.has(regentId) ? 'hd:' + regentId : undefined;
  return enhanced.has(name) ? 'hd:' + name : undefined;
}

/** A full stride roughly spans one standing figure. Keep the 450ms movement
 * independent of zoom, ending on a whole cycle with at most 16 source steps. */
export function reliefMarchColumn(progress: number, distance: number, name: string) {
  const stride = ['A_KNT', 'A_CAV', 'G_CAV', 'C_HEL', 'C_HPY', 'C_WYV'].includes(name) ? 58 : 36;
  const steps = Math.max(1, Math.min(4, Math.round(distance / stride))) * registry.columns;
  return (Math.min(steps - 1, Math.floor(Math.max(0, progress) * steps)) + 1) % registry.columns;
}

/** Screen/world axes: south=0, east=2, north=4, west=6. Camera-independent.
 * Native angle quantization is approximated by nearest octant; zero vectors stay still. */
export function movementDirection(dx: number, dy: number) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.hypot(dx, dy) < 1e-6) return null;
  const direction = (Math.floor(Math.atan2(dx, dy) / (Math.PI / 4) + 0.5) + 8) % 8;
  return registry.directions[direction]!;
}
export const marchProgress = (elapsed: number) =>
  Math.max(0, Math.min(1, elapsed / MARCH_DURATION));
/** Native MovePart's low two bits select the column. 450ms/16 is an HD cadence. */
export const marchColumn = (progress: number) =>
  Math.min(15, Math.floor(Math.max(0, progress) * 16) + 1) % 4;
export function movementFrame(sheet: MovementSheet, row: number, column: number) {
  if (
    !Number.isInteger(row) ||
    row < 0 ||
    row > 4 ||
    !Number.isInteger(column) ||
    column < 0 ||
    column > 3
  )
    throw Error('Invalid movement frame');
  return {
    x: column * sheet.frameWidth,
    y: row * sheet.frameHeight,
    width: sheet.frameWidth,
    height: sheet.frameHeight,
  };
}

/** Shared, bounded lazy resources. Busy entries are never evicted out from under a marker.
 * When all slots are busy a new type uses its safe stationary graphic for that march. */
export class MovementSheetCache<T> {
  private entries = new Map<string, { pending: Promise<T | undefined>; retired: boolean }>();
  constructor(
    private load: (name: string) => Promise<T>,
    private dispose: (value: T) => void,
    readonly limit = 12,
  ) {}
  get size() {
    return this.entries.size;
  }
  get(name: string, active: ReadonlySet<string>): Promise<T | undefined> {
    const existing = this.entries.get(name);
    if (existing) {
      this.entries.delete(name);
      this.entries.set(name, existing);
      return existing.pending;
    }
    if (this.entries.size >= this.limit) {
      const idle = [...this.entries.keys()].find((key) => !active.has(key));
      if (!idle) return Promise.resolve(undefined);
      this.retire(idle);
    }
    const entry: { pending: Promise<T | undefined>; retired: boolean } = {
      pending: Promise.resolve(undefined),
      retired: false,
    };
    entry.pending = this.load(name)
      .then((value) => {
        if (entry.retired) {
          this.dispose(value);
          return undefined;
        }
        return value;
      })
      .catch(() => {
        if (this.entries.get(name) === entry) this.entries.delete(name);
        return undefined;
      });
    this.entries.set(name, entry);
    return entry.pending;
  }
  private retire(name: string) {
    const entry = this.entries.get(name);
    if (!entry) return;
    entry.retired = true;
    this.entries.delete(name);
    void entry.pending.then((value) => {
      if (value !== undefined) this.dispose(value);
    });
  }
  clear() {
    for (const name of this.entries.keys()) this.retire(name);
  }
}
