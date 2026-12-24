import { patchData, type Scenario, type CharacterOverlays35 } from '../../../packages/core';
import type { PlayerReply15, PlayerWork15, PlayerWorkResult15 } from './player-worker15';
/** Keep expensive validated replay off the map/UI thread. Structured clone retains BigInts.
 * The worker keeps the state it last replied with: when the page sends that very state back,
 * only its token crosses the thread, and the reply carries only what changed. */
export class PlayerClient15 {
  private worker = new Worker(new URL('./player-worker15.ts', import.meta.url), { type: 'module' });
  private serial = 0;
  private pending = new Map<
    number,
    { resolve: (r: PlayerReply15) => void; reject: (e: Error) => void }
  >();
  /** The state object the page holds for the worker's last state reply, and that reply's token. */
  private replied: { state: object; token: number } | null = null;
  readonly ready: Promise<PlayerWorkResult15>;
  constructor(scenario: Scenario, overlays: CharacterOverlays35 | null) {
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
    const initialize = () => this.run({ kind: 'init', scenario, overlays });
    // Engine modules await local tables before installing their message handler.
    // Reserve id 0 for startup so a failed load also rejects through rejectAll.
    this.ready = import.meta.env.MODE === 'engine'
      ? new Promise<PlayerReply15>((resolve, reject) => {
          this.pending.set(0, { resolve, reject });
        }).then(initialize)
      : initialize();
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
    return result;
  }
  private post(work: PlayerWork15, reuse?: number): Promise<PlayerReply15> {
    return new Promise((resolve, reject) => {
      const id = ++this.serial;
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ id, work, reuse });
    });
  }
  private rejectAll(message: string) {
    for (const p of this.pending.values()) p.reject(Error(message));
    this.pending.clear();
  }
  destroy() {
    this.worker.terminate();
    this.rejectAll('Rules session closed');
  }
}
