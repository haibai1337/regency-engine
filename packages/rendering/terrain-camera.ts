import {
  TERRAIN_TILE_SIZE, visibleTerrainPages, type TerrainPage, type TerrainForecast,
} from './base-terrain';

export interface TerrainCamera {
  x: number;
  y: number;
  scale: number;
  cursor?: readonly [number, number];
}

export const TERRAIN_SETTLE_MS = 110;

export function terrainLevel(scale: number, previous: number) {
  if (scale > 1.6 || (previous === 4 && scale >= 1.5)) return 4;
  if (scale >= 0.8 || (previous >= 2 && scale >= 0.74)) return 2;
  return 0;
}

/** Track actual camera displacements, ignoring stationary renders caused by tile
 * completions, animation of markers or pointer hover. Units are world units/ms. */
export class TerrainMotion {
  private last?: TerrainCamera;
  private time = 0;
  private vx = 0;
  private vy = 0;
  private level = 0;
  moving = false;
  target?: TerrainCamera;

  settle() {
    this.vx = this.vy = 0;
    this.moving = false;
  }

  update(camera: TerrainCamera, now: number) {
    const last = this.last;
    if (last && camera.x === last.x && camera.y === last.y && camera.scale === last.scale) return false;
    const dt = Math.max(8, now - this.time);
    this.last = camera;
    this.time = now;
    this.level = terrainLevel(camera.scale, this.level);
    if (!last || !this.level) {
      this.settle();
    } else if (this.target || camera.scale !== last.scale) {
      this.vx = this.vy = 0;
      this.moving = true;
    } else {
      const dx = (last.x - camera.x) / camera.scale, dy = (last.y - camera.y) / camera.scale;
      // Reverse immediately. Do not extrapolate a teleport or a stale sample.
      const retain = dt < TERRAIN_SETTLE_MS && dx * this.vx + dy * this.vy > 0 ? 0.35 : 0;
      this.vx = retain * this.vx + (1 - retain) * dx / dt;
      this.vy = retain * this.vy + (1 - retain) * dy / dt;
      if (Math.hypot(dx, dy) > TERRAIN_TILE_SIZE * 3) this.vx = this.vy = 0;
      const speed = Math.hypot(this.vx, this.vy) * camera.scale;
      if (speed >= 0.24 || Math.hypot(dx, dy) >= 12) this.moving = true;
    }
    return true;
  }

  plan(camera: TerrainCamera, width: number, height: number, bounds: TerrainPage) {
    const pages = (c: TerrainCamera, requested: number) => visibleTerrainPages(
      bounds.width, bounds.height, c.x, c.y, c.scale, width, height, bounds.x, bounds.y, requested,
    );
    const visible = pages(camera, this.level);
    // Look ahead for ~220 ms, limited to three columns even on a very fast drag.
    const ms = Math.min(220, 3 * TERRAIN_TILE_SIZE / (Math.hypot(this.vx, this.vy) || 1));
    const aim = this.target ?? {
      x: camera.x - this.vx * ms * camera.scale,
      y: camera.y - this.vy * ms * camera.scale,
      scale: camera.scale,
    };
    const [sx, sy] = aim.cursor ?? [width / 2, height / 2];
    const forecast: TerrainForecast = {
      moving: this.moving || Boolean(this.target),
      ahead: this.target || this.vx || this.vy ? pages(aim, terrainLevel(aim.scale, this.level)) : [],
      focusX: (sx - aim.x) / aim.scale,
      focusY: (sy - aim.y) / aim.scale,
    };
    return { visible, forecast };
  }
}

export function terrainReadLimit(threads: number, memoryGiB: number) {
  return Math.max(1, Math.min(4, Math.floor(threads / 2), Math.floor(memoryGiB / 2)));
}
