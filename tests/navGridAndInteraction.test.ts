import { describe, expect, it } from 'vitest';
import { NavGrid } from '../src/core/navigation/NavGrid';
import {
  CITY_DISTRICTS,
  getGrandCityHeightAt,
  resolveDistrictAt,
  TIER_1_Y,
  TIER_2_Y,
  TIER_3_Y,
} from '../src/showcase/GrandCityBuilder';

describe('NavGrid A* Pathfinding & Obstacle Avoidance', () => {
  it('routes cleanly around a central blocking wall/table without intersecting it', () => {
    const grid = new NavGrid({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 0.5, 0.55);
    const table = { minX: -1.5, maxX: 1.5, minZ: -3.0, maxZ: 3.0 };
    grid.bakeObstacles([table]);

    const start = { x: -4.5, z: 0 };
    const goal = { x: 4.5, z: 0 };
    const path = grid.findPath(start, goal);

    expect(path.length).toBeGreaterThanOrEqual(2);
    // Final destination reaches goal cleanly
    expect(path[path.length - 1].x).toBeCloseTo(goal.x, 1);
    expect(path[path.length - 1].z).toBeCloseTo(goal.z, 1);

    // Every segment along the smoothed path must stay clear of the obstacle
    let prev = start;
    for (const wp of path) {
      expect(grid.hasLineOfSight(prev, wp)).toBe(true);
      prev = wp;
    }
    // Must actually detour around z > 3 or z < -3
    const maxAbsZ = Math.max(...path.map((p) => Math.abs(p.z)));
    expect(maxAbsZ).toBeGreaterThan(3.0);
  });

  it('snaps gracefully to the nearest walkable point when clicking inside an obstacle', () => {
    const grid = new NavGrid({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 0.5, 0.5);
    const pillar = { minX: -1.0, maxX: 1.0, minZ: -1.0, maxZ: 1.0 };
    grid.bakeObstacles([pillar]);

    const path = grid.findPath({ x: -5, z: 0 }, { x: 0, z: 0 });
    expect(path.length).toBeGreaterThan(0);
    const end = path[path.length - 1];
    expect(grid.isWalkableWorld(end.x, end.z)).toBe(true);
    // Snapped right next to the pillar's west edge (~ -1.75)
    expect(Math.hypot(end.x, end.z)).toBeGreaterThan(1.4);
  });

  it('returns a single direct waypoint when the path is completely unobstructed', () => {
    const grid = new NavGrid({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, 0.5, 0.5);
    grid.bakeObstacles([{ minX: 6, maxX: 8, minZ: 6, maxZ: 8 }]);

    const path = grid.findPath({ x: -3, z: -2 }, { x: 2, z: 1 });
    expect(path).toHaveLength(1);
    expect(path[0]).toEqual({ x: 2, z: 1 });
  });

  it('computes continuous 3-tier concentric circular citadel elevation and resolves all 10 districts', () => {
    // Cloud Summit (r <= 24.5 -> 15.0m) -> Cloud Stairs mid (r = 29.5 -> 11.0m) -> Wind Ring (r = 46 -> 7.0m)
    // -> Plains Stairs mid (r = 63.5 -> 3.5m) -> Plains Ring (r = 80 -> 0.0m)
    expect(TIER_1_Y).toBe(0.0);
    expect(TIER_2_Y).toBe(7.0);
    expect(TIER_3_Y).toBe(15.0);
    expect(getGrandCityHeightAt(0, 10)).toBeCloseTo(TIER_3_Y, 4);
    expect(getGrandCityHeightAt(0, 29.5)).toBeCloseTo((TIER_2_Y + TIER_3_Y) * 0.5, 4);
    expect(getGrandCityHeightAt(0, 46)).toBeCloseTo(TIER_2_Y, 4);
    expect(getGrandCityHeightAt(46, 0)).toBeCloseTo(TIER_2_Y, 4);
    expect(getGrandCityHeightAt(-46, 0)).toBeCloseTo(TIER_2_Y, 4);
    expect(getGrandCityHeightAt(0, 63.5)).toBeCloseTo((TIER_1_Y + TIER_2_Y) * 0.5, 4);
    expect(getGrandCityHeightAt(63.5, 0)).toBeCloseTo((TIER_1_Y + TIER_2_Y) * 0.5, 4);
    expect(getGrandCityHeightAt(0, 80)).toBeCloseTo(TIER_1_Y, 4);
    expect(getGrandCityHeightAt(-80, 0)).toBeCloseTo(TIER_1_Y, 4);

    // Distinct concentric district resolution across all 3 rings
    expect(CITY_DISTRICTS).toHaveLength(10);
    expect(resolveDistrictAt(0, 10).id).toBe('dragonsreach');
    expect(resolveDistrictAt(0, 52).id).toBe('gildergreen');
    expect(resolveDistrictAt(46, 12).id).toBe('jorrvaskr');
    expect(resolveDistrictAt(-46, -16).id).toBe('academy');
    expect(resolveDistrictAt(-30, 36).id).toBe('cathedral');
    expect(resolveDistrictAt(30, 36).id).toBe('bards_college');
    expect(resolveDistrictAt(10, -45).id).toBe('royal_library');
    expect(resolveDistrictAt(0, 78).id).toBe('south_gate');
    expect(resolveDistrictAt(52, 58).id).toBe('market');
    expect(resolveDistrictAt(-55, 55).id).toBe('residential');
  });
});
