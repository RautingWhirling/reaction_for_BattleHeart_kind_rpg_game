import type { Vec2 } from '../types';
import type { NavGrid } from './NavGrid';

export interface DynamicObstacleCircle {
  id: string;
  x: number;
  z: number;
  radius: number;
}

/**
 * Computes a smooth obstacle-avoiding movement direction combining:
 * 1. Primary goal/waypoint direction (typically from static A* NavGrid around walls/tables/pillars)
 * 2. Dynamic local tangential steering around moving/blocking actors (other enemies, summons, NPCs)
 *
 * When another actor blocks the straight line to the waypoint, the agent smoothly flanks around the
 * clearer left/right tangent side instead of walking head-on into them and jittering!
 */
export function computeAvoidanceDirection(params: {
  selfId: string;
  selfX: number;
  selfZ: number;
  selfRadius: number;
  goalX: number;
  goalZ: number;
  ignoreIds?: Set<string>;
  obstacles: DynamicObstacleCircle[];
  navGrid?: NavGrid | null;
  lookahead?: number;
}): Vec2 {
  const {
    selfId,
    selfX,
    selfZ,
    selfRadius,
    goalX,
    goalZ,
    ignoreIds,
    obstacles,
    navGrid,
    lookahead = 1.45,
  } = params;

  const toGoalX = goalX - selfX;
  const toGoalZ = goalZ - selfZ;
  const goalDist = Math.hypot(toGoalX, toGoalZ);
  if (goalDist < 0.001) return { x: 0, z: 0 };

  const desX = toGoalX / goalDist;
  const desZ = toGoalZ / goalDist;

  let steerX = desX;
  let steerZ = desZ;

  for (const obs of obstacles) {
    if (obs.id === selfId || ignoreIds?.has(obs.id)) continue;

    const ox = obs.x - selfX;
    const oz = obs.z - selfZ;
    const dist = Math.hypot(ox, oz);
    const minClear = selfRadius + obs.radius + 0.22;
    const detectRange = minClear + lookahead;

    if (dist >= detectRange || dist < 0.0001) continue;

    // Project obstacle onto desired forward ray
    const forwardDot = ox * desX + oz * desZ;
    // Also don't steer around obstacles well behind our goal
    if (forwardDot > goalDist + obs.radius) continue;

    // 1. Immediate close-range personal separation repulsion
    if (dist < minClear) {
      const pushStrength = ((minClear - dist) / minClear) * 1.45;
      steerX -= (ox / dist) * pushStrength;
      steerZ -= (oz / dist) * pushStrength;
    }

    // 2. Tangential sidestep around blockers lying in front of our forward cone!
    if (forwardDot > -0.1) {
      // Signed perpendicular offset: cross = desX * oz - desZ * ox
      const cross = desX * oz - desZ * ox;
      const perpDist = Math.abs(cross);
      if (perpDist < minClear + 0.25) {
        // Choose side away from obstacle center; deterministic tie-breaker when dead-center
        let sideSign: number;
        if (Math.abs(cross) > 0.08) {
          // If obstacle is to our right (cross > 0), flank left (-1); else flank right (+1)
          sideSign = cross > 0 ? -1 : 1;
        } else {
          sideSign = selfId < obs.id ? 1 : -1;
        }

        // Left tangent of (desX, desZ) is (-desZ, desX); right is (desZ, -desX)
        let tanX = -desZ * sideSign;
        let tanZ = desX * sideSign;

        // If NavGrid is available and chosen flank hits a static wall, try the opposite flank!
        if (navGrid) {
          const probeDist = 0.85;
          const canPrimary = navGrid.isWalkableWorld(
            selfX + (desX * 0.4 + tanX) * probeDist,
            selfZ + (desZ * 0.4 + tanZ) * probeDist
          );
          if (!canPrimary) {
            const canAlt = navGrid.isWalkableWorld(
              selfX + (desX * 0.4 - tanX) * probeDist,
              selfZ + (desZ * 0.4 - tanZ) * probeDist
            );
            if (canAlt) {
              tanX = -tanX;
              tanZ = -tanZ;
            }
          }
        }

        const proximity = 1 - Math.min(1, dist / detectRange);
        const alignment = 1 - Math.min(1, perpDist / (minClear + 0.25));
        const flankWeight = (0.75 + proximity * 1.4) * (0.45 + alignment * 0.85);
        steerX += tanX * flankWeight;
        steerZ += tanZ * flankWeight;
      }
    }
  }

  const len = Math.hypot(steerX, steerZ);
  if (len < 0.001) return { x: desX, z: desZ };
  return { x: steerX / len, z: steerZ / len };
}
