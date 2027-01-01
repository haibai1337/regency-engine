// Owned by one pending campaign decision. Only validated compressed images survive
// a checkpoint return, never decoded pixels, failed loads or GPU objects.
export class BattleImageCache {
  private images = new Map<string, Uint8Array<ArrayBuffer>>();
  private bytes = 0;

  constructor(private limit = 64 * 1024 * 1024) {}

  read(hash: string, size: number) {
    const bytes = this.images.get(hash);
    if (!bytes || bytes.length !== size) return;
    this.images.delete(hash);
    this.images.set(hash, bytes);
    return bytes;
  }

  remember(hash: string, data: Uint8Array<ArrayBuffer>) {
    if (data.length > this.limit || this.images.has(hash)) return;
    while (this.bytes + data.length > this.limit) {
      const oldest = this.images.keys().next().value!;
      this.bytes -= this.images.get(oldest)!.length;
      this.images.delete(oldest);
    }
    this.images.set(hash, data);
    this.bytes += data.length;
  }
}
