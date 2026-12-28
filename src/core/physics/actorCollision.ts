import type { NavBounds, NavBoxObstacle } from '../navigation/NavGrid';

export interface PhysicalActorBody {
  id: string;
  x: number;
  z: number;
  radius: number;
  /** Stationary bodies (e.g. NPCs or static dummies) don't get pushed by others */
  immovable?: boolean;
}

/**
 * Resolves Circle-vs-AABB obstacle pushout and clamps inside arena bounds.
 * Guarantees neither Hero nor Enemies can clip through tables, pillars, barrels, chests, or walls!
 */
export function resolveStaticCollisions(
  body: { x: number; z: number; radius: number },
  bounds: NavBounds,
  boxes: NavBoxObstacle[]
): void {
  body.x = Math.max(bounds.minX + 0.1, Math.min(bounds.maxX - 0.1, body.x));
  body.z = Math.max(bounds.minZ + 0.1, Math.min(bounds.maxZ - 0.1, body.z));

  for (let pass = 0; pass < 2; pass++) {
    for (const box of boxes) {
      const closestX = Math.max(box.minX, Math.min(body.x, box.maxX));
      const closestZ = Math.max(box.minZ, Math.min(body.z, box.maxZ));
      const dx = body.x - closestX;
      const dz = body.z - closestZ;
      const distSq = dx * dx + dz * dz;
      const r = body.radius;

      if (distSq < r * r) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const overlap = r - dist;
          body.x += (dx / dist) * overlap;
          body.z += (dz / dist) * overlap;
        } else {
          // Center fell inside AABB -> push out along shallowest axis
          const penLeft = Math.abs(body.x - box.minX);
          const penRight = Math.abs(box.maxX - body.x);
          const penTop = Math.abs(body.z - box.minZ);
          const penBottom = Math.abs(box.maxZ - body.z);
          const m = Math.min(penLeft, penRight, penTop, penBottom);
          if (m === penLeft) body.x = box.minX - r;
          else if (m === penRight) body.x = box.maxX + r;
          else if (m === penTop) body.z = box.minZ - r;
          else body.z = box.maxZ + r;
        }
      }
    }

    body.x = Math.max(bounds.minX + 0.1, Math.min(bounds.maxX - 0.1, body.x));
    body.z = Math.max(bounds.minZ + 0.1, Math.min(bounds.maxZ - 0.1, body.z));
  }
}

/**
 * Resolves solid body-vs-body volume separation across Hero, NPCs, and Enemies,
 * followed by static obstacle clamping so separated actors never get pushed into walls or tables.
 */
export function resolveAllActorCollisions(
  actors: PhysicalActorBody[],
  bounds: NavBounds,
  boxes: NavBoxObstacle[]
): void {
  // 2 relaxation passes keep packed groups of 5+ enemies neatly fanned out without overlap!
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < actors.length; i++) {
      for (let j = i + 1; j < actors.length; j++) {
        const a = actors[i];
        const b = actors[j];
        if (a.immovable && b.immovable) continue;

        let dx = b.x - a.x;
        let dz = b.z - a.z;
        let dist = Math.hypot(dx, dz);
        const minDist = a.radius + b.radius;

        if (dist < minDist) {
          if (dist < 0.0001) {
            // Deterministic micro-offset so exact-overlap spawns separate cleanly
            dx = 1;
            dz = 0;
            dist = 1;
          }
          const overlap = minDist - dist;
          const nx = dx / dist;
          const nz = dz / dist;

          if (a.immovable) {
            b.x += nx * overlap;
            b.z += nz * overlap;
          } else if (b.immovable) {
            a.x -= nx * overlap;
            a.z -= nz * overlap;
          } else {
            a.x -= nx * overlap * 0.5;
            a.z -= nz * overlap * 0.5;
            b.x += nx * overlap * 0.5;
            b.z += nz * overlap * 0.5;
          }
        }
      }
    }

    for (const actor of actors) {
      if (!actor.immovable) {
        resolveStaticCollisions(actor, bounds, boxes);
      }
    }
  }
}
