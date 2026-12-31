import { patchData, type Scenario, type CharacterOverlays35, type StoredCampaign } from '../../../packages/core';
import type { PlayerReply15, PlayerWork15, PlayerWorkResult15 } from './player-worker15';
/** Keep expensive validated replay off the map/UI thread. Structured clone retains BigInts.
 * The worker keeps the state it last replied with: when the page sends that very state back,
 * only its token crosses the thread, and the reply carries only what changed. */
export class PlayerClient15 {
  private worker = new Worker(new URL('./player-worker15.ts', import.meta.url), { type: 'module' });
  private serial = 0;
  private stopped?: Error;
  private snapshots = new WeakMap<StoredCampaign, Promise<string>>();
  private pending = new Map<
    number,
    { resolve: (r: PlayerReply15) => void; reject: (e: Error) => void }
  >();
  /** The state object the page holds for the worker's last state reply, and that reply's token. */
  private replied: { state: object; token: number } | null = null;
  readonly ready: Promise<PlayerWorkResult15>;
  constructor(scenario: Scenario, overlays: CharacterOverlays35 | null, legacyScenario = scenario) {
    this.worker.onmessage = (event: MessageEvent<PlayerReply15>) => {
      const p = this.pending.get(event.data.id);
      if (!p) return;
      this.pending.delete(event.data.id);
      if (event.data.error) p.reject(Error(event.data.error));
      else p.resolve(event.data);
    };
    this.worker.onerror = () =>
      this.rejectAll(
        'The rules worker stopped. Your last accepted state is unchanged; reload to retry.',
      );
    this.worker.onmessageerror = () => this.rejectAll('The rules worker reply could not be read. Reload to retry.');
    const initialize = () => this.run({ kind: 'init', scenario, overlays, legacyScenario });
    // Engine modules await local tables before installing their message handler.
    // Reserve id 0 for startup so a failed load also rejects through rejectAll.
    this.ready = import.meta.env.MODE === 'engine'
      ? new Promise<PlayerReply15>((resolve, reject) => {
          this.pending.set(0, { resolve, reject });
        }).then(initialize)
      : initialize();
  }
  /** Manual, automatic and exported copies of the same accepted revision share one encode.
   * Never pin old campaigns or cache a failed operation. */
  snapshot(state: StoredCampaign): Promise<string> {
    const saved = this.snapshots.get(state);
    if (saved) return saved;
    const text = this.ready.then(() => this.run({ kind: 'save', state })).then(result => {
      if (!result.saveText) throw Error('The rules worker returned an empty save.');
      return result.saveText;
    });
    this.snapshots.set(state, text);
    void text.catch(() => this.snapshots.delete(state));
    return text;
  }
  /** Leaving 1.5 must free both copies of its world and journals. A later load may
   * finish while the old session's last write drains, so release only its own token. */
  async releaseAfter(writes: Promise<void>) {
    const previous = this.replied;
    if (!previous) return;
    await writes;
    if (this.stopped || previous !== this.replied) return;
    this.replied = null;
    await this.post({ kind: 'release' }, previous.token);
  }
  async run(work: PlayerWork15): Promise<PlayerWorkResult15> {
    const base = 'state' in work && this.replied?.state === work.state ? this.replied : null;
    let reply = await this.post(
      base ? ({ ...work, state: undefined } as unknown as PlayerWork15) : work,
      base?.token,
    );
    // The worker has moved on from that state (another reply came in between): send it in full.
    if (reply.resend) reply = await this.post(work);
    const result = { ...reply.result } as PlayerWorkResult15;
    if (reply.patch !== undefined && base) result.state = patchData(base.state, reply.patch.data) as typeof result.state;
    if (result.state && reply.token !== undefined) this.replied = { state: result.state, token: reply.token };
    if (result.legacyState) this.replied = null;
    return result;
  }
  private post(work: PlayerWork15, reuse?: number): Promise<PlayerReply15> {
    if (this.stopped) return Promise.reject(this.stopped);
    return new Promise((resolve, reject) => {
      const id = ++this.serial;
      this.pending.set(id, { resolve, reject });
      try {
        this.worker.postMessage({ id, work, reuse });
      } catch (error) {
        this.pending.delete(id);
        reject(error);
      }
    });
  }
  private rejectAll(message: string) {
    this.stopped = Error(message);
    for (const p of this.pending.values()) p.reject(this.stopped);
    this.pending.clear();
  }
  destroy() {
    this.worker.terminate();
    this.rejectAll('Rules session closed');
  }
}
