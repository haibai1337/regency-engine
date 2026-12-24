export type AutoplayStatus = 'off' | 'running' | 'paused';
export type AutoplaySpeed = 'observe' | 'fast';
export const AUTOPLAY_DELAY = { observe: 650, fast: 80 } as const;

/** Synchronous stop latch, independent of React rendering and the worker's reply timing. */
export class AutoplaySession {
  status: AutoplayStatus = 'off';
  private inFlight = false;
  set(status: AutoplayStatus) {
    this.status = status;
  }
  async step<T>(operation: () => Promise<T>, accept: (result: T) => void): Promise<boolean> {
    if (this.status !== 'running' || this.inFlight) return false;
    this.inFlight = true;
    try {
      const result = await operation();
      // A stop never discards an already accepted atomic command.
      accept(result);
      return true;
    } catch (error) {
      if (this.status === 'running') this.status = 'paused';
      throw error;
    } finally {
      this.inFlight = false;
    }
  }
}
