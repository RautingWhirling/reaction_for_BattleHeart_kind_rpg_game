import type { Vec2 } from '../types';

export interface NavBoxObstacle {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface NavCircleObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface NavBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

interface AStarNode {
  idx: number;
  gx: number;
  gz: number;
  g: number;
  f: number;
}

/**
 * 2D Grid A* Pathfinder with obstacle inflation, strict no-corner-cutting,
 * nearest-walkable goal snapping, and line-of-sight string-pulling path smoothing.
 */
export class NavGrid {
  public readonly bounds: NavBounds;
  public readonly cellSize: number;
  public readonly agentRadius: number;
  public readonly cols: number;
  public readonly rows: number;

  /** 0 = walkable, 1 = blocked */
  public readonly cells: Uint8Array;

  constructor(bounds: NavBounds, cellSize = 0.5, agentRadius = 0.58) {
    this.bounds = { ...bounds };
    this.cellSize = cellSize;
    this.agentRadius = agentRadius;
    this.cols = Math.max(2, Math.ceil((bounds.maxX - bounds.minX) / cellSize));
    this.rows = Math.max(2, Math.ceil((bounds.maxZ - bounds.minZ) / cellSize));
    this.cells = new Uint8Array(this.cols * this.rows);
  }

  public bakeObstacles(
    boxes: NavBoxObstacle[],
    circles: NavCircleObstacle[] = []
  ): void {
    this.cells.fill(0);
    const pad = this.agentRadius;

    for (let gz = 0; gz < this.rows; gz++) {
      for (let gx = 0; gx < this.cols; gx++) {
        const w = this.gridToWorld(gx, gz);
        let blocked = false;

        for (const box of boxes) {
          if (
            w.x >= box.minX - pad &&
            w.x <= box.maxX + pad &&
            w.z >= box.minZ - pad &&
            w.z <= box.maxZ + pad
          ) {
            blocked = true;
            break;
          }
        }

        if (!blocked) {
          for (const c of circles) {
            const r = c.radius + pad;
            const dx = w.x - c.x;
            const dz = w.z - c.z;
            if (dx * dx + dz * dz <= r * r) {
              blocked = true;
              break;
            }
          }
        }

        if (blocked) {
          this.cells[gz * this.cols + gx] = 1;
        }
      }
    }
  }

  public worldToGrid(x: number, z: number): { gx: number; gz: number } {
    const gx = Math.max(
      0,
      Math.min(this.cols - 1, Math.floor((x - this.bounds.minX) / this.cellSize))
    );
    const gz = Math.max(
      0,
      Math.min(this.rows - 1, Math.floor((z - this.bounds.minZ) / this.cellSize))
    );
    return { gx, gz };
  }

  public gridToWorld(gx: number, gz: number): Vec2 {
    return {
      x: this.bounds.minX + (gx + 0.5) * this.cellSize,
      z: this.bounds.minZ + (gz + 0.5) * this.cellSize,
    };
  }

  public isCellWalkable(gx: number, gz: number): boolean {
    if (gx < 0 || gx >= this.cols || gz < 0 || gz >= this.rows) return false;
    return this.cells[gz * this.cols + gx] === 0;
  }

  public isWalkableWorld(x: number, z: number): boolean {
    if (
      x < this.bounds.minX ||
      x > this.bounds.maxX ||
      z < this.bounds.minZ ||
      z > this.bounds.maxZ
    ) {
      return false;
    }
    const { gx, gz } = this.worldToGrid(x, z);
    return this.isCellWalkable(gx, gz);
  }

  /**
   * Spiral search to find the closest walkable cell to an arbitrary clicked world point.
   */
  public findNearestWalkableCell(
    gx0: number,
    gz0: number,
    maxRadius = 14
  ): { gx: number; gz: number } | null {
    if (this.isCellWalkable(gx0, gz0)) return { gx: gx0, gz: gz0 };

    let best: { gx: number; gz: number } | null = null;
    let bestDistSq = Infinity;

    for (let r = 1; r <= maxRadius; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
          const gx = gx0 + dx;
          const gz = gz0 + dz;
          if (!this.isCellWalkable(gx, gz)) continue;
          const d2 = dx * dx + dz * dz;
          if (d2 < bestDistSq) {
            bestDistSq = d2;
            best = { gx, gz };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  /**
   * Supercover line-of-sight clearance check between two world points.
   * Samples densely along the segment so smoothing never cuts across obstacle corners.
   */
  public hasLineOfSight(a: Vec2, b: Vec2): boolean {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) return true;

    const stepSize = this.cellSize * 0.35;
    const steps = Math.max(1, Math.ceil(dist / stepSize));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const sx = a.x + dx * t;
      const sz = a.z + dz * t;
      if (!this.isWalkableWorld(sx, sz)) {
        return false;
      }
    }
    return true;
  }

  /**
   * Computes a smooth obstacle-avoiding path from `start` to `goal`.
   * Returns an array of waypoints (excluding `start`, ending at reachable goal).
   */
  public findPath(start: Vec2, goal: Vec2): Vec2[] {
    const startRaw = this.worldToGrid(start.x, start.z);
    const goalRaw = this.worldToGrid(goal.x, goal.z);

    const startCell = this.findNearestWalkableCell(startRaw.gx, startRaw.gz);
    const goalCell = this.findNearestWalkableCell(goalRaw.gx, goalRaw.gz);
    if (!startCell || !goalCell) return [];

    // Use exact clicked goal if walkable, else snapped cell center
    const finalPoint = this.isWalkableWorld(goal.x, goal.z)
      ? { x: goal.x, z: goal.z }
      : this.gridToWorld(goalCell.gx, goalCell.gz);

    if (startCell.gx === goalCell.gx && startCell.gz === goalCell.gz) {
      return Math.hypot(finalPoint.x - start.x, finalPoint.z - start.z) > 0.08
        ? [finalPoint]
        : [];
    }

    // Fast path: completely unobstructed line of sight!
    if (this.isWalkableWorld(start.x, start.z) && this.hasLineOfSight(start, finalPoint)) {
      return [finalPoint];
    }

    const total = this.cols * this.rows;
    const gScore = new Float32Array(total);
    gScore.fill(Infinity);
    const parent = new Int32Array(total);
    parent.fill(-1);
    const closed = new Uint8Array(total);

    const startIdx = startCell.gz * this.cols + startCell.gx;
    const goalIdx = goalCell.gz * this.cols + goalCell.gx;
    gScore[startIdx] = 0;

    const open: AStarNode[] = [
      {
        idx: startIdx,
        gx: startCell.gx,
        gz: startCell.gz,
        g: 0,
        f: this.octile(startCell.gx, startCell.gz, goalCell.gx, goalCell.gz),
      },
    ];

    const dirs: Array<[number, number, number]> = [
      [1, 0, 1],
      [-1, 0, 1],
      [0, 1, 1],
      [0, -1, 1],
      [1, 1, Math.SQRT2],
      [1, -1, Math.SQRT2],
      [-1, 1, Math.SQRT2],
      [-1, -1, Math.SQRT2],
    ];

    let found = false;
    while (open.length > 0) {
      // Pop lowest f-score node
      let bestPos = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bestPos].f) bestPos = i;
      }
      const cur = open[bestPos];
      open[bestPos] = open[open.length - 1];
      open.pop();

      if (closed[cur.idx]) continue;
      closed[cur.idx] = 1;

      if (cur.idx === goalIdx) {
        found = true;
        break;
      }

      for (const [dx, dz, stepCost] of dirs) {
        const nx = cur.gx + dx;
        const nz = cur.gz + dz;
        if (!this.isCellWalkable(nx, nz)) continue;

        // Strict no-corner-cutting on diagonals
        if (dx !== 0 && dz !== 0) {
          if (!this.isCellWalkable(cur.gx + dx, cur.gz) || !this.isCellWalkable(cur.gx, cur.gz + dz)) {
            continue;
          }
        }

        const nIdx = nz * this.cols + nx;
        if (closed[nIdx]) continue;

        const tentativeG = cur.g + stepCost;
        if (tentativeG < gScore[nIdx]) {
          gScore[nIdx] = tentativeG;
          parent[nIdx] = cur.idx;
          const h = this.octile(nx, nz, goalCell.gx, goalCell.gz);
          open.push({ idx: nIdx, gx: nx, gz: nz, g: tentativeG, f: tentativeG + h });
        }
      }
    }

    if (!found) return [];

    // Reconstruct raw cell centers
    const rawPath: Vec2[] = [];
    let trace = goalIdx;
    while (trace !== -1 && trace !== startIdx) {
      const gx = trace % this.cols;
      const gz = Math.floor(trace / this.cols);
      rawPath.push(this.gridToWorld(gx, gz));
      trace = parent[trace];
    }
    rawPath.reverse();
    if (rawPath.length > 0) {
      rawPath[rawPath.length - 1] = finalPoint;
    }

    // String-pull smoothing: keep minimal unobstructed corners
    return this.smoothPath(start, rawPath);
  }

  private smoothPath(start: Vec2, rawPath: Vec2[]): Vec2[] {
    if (rawPath.length <= 1) return rawPath;

    const full: Vec2[] = [start, ...rawPath];
    const smoothed: Vec2[] = [];
    let anchor = 0;

    while (anchor < full.length - 1) {
      let furthest = anchor + 1;
      for (let probe = full.length - 1; probe > anchor + 1; probe--) {
        if (this.hasLineOfSight(full[anchor], full[probe])) {
          furthest = probe;
          break;
        }
      }
      smoothed.push(full[furthest]);
      anchor = furthest;
    }

    return smoothed;
  }

  private octile(x1: number, z1: number, x2: number, z2: number): number {
    const dx = Math.abs(x1 - x2);
    const dz = Math.abs(z1 - z2);
    return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
  }
}
