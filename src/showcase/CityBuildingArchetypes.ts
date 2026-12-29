import * as THREE from 'three';
import { assetLoader } from './AssetLoader';
import { normalizeStaticGlb, STYLIZED_ASSETS } from './AssetManifest';

export interface CityArchetypeDeps {
  group: THREE.Group;
  getHeightAt: (x: number, z: number) => number;
  addBoxCollider: (cx: number, cz: number, hx: number, hz: number) => void;
  addRotatedBoxCollider: (cx: number, cz: number, w: number, d: number, yaw: number) => void;
  windmillBlades: THREE.Object3D[];
  mat: {
    stoneBuilding: THREE.Material;
    stoneDark: THREE.Material;
    stoneLight: THREE.Material;
    plasterWarm: THREE.Material;
    plasterCream: THREE.Material;
    plasterSage: THREE.Material;
    timberDark: THREE.Material;
    timberWarm: THREE.Material;
    roofSlate: THREE.Material;
    roofRoyal: THREE.Material;
    roofWood: THREE.Material;
    roofTerracotta: THREE.Material;
    roofConeSlate: THREE.Material;
    goldTrim: THREE.Material;
    copperTrim: THREE.Material;
    ironDark: THREE.Material;
    windowGlow: THREE.Material;
    stainedGlass: THREE.Material;
    crimson: THREE.Material;
    royalBlue: THREE.Material;
    emeraldCloth: THREE.Material;
    amberCloth: THREE.Material;
    purpleCloth: THREE.Material;
  };
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  createGableRoofGeo: (w: number, h: number, l: number) => THREE.ExtrudeGeometry;
}

export type StylizedBuildingKey = keyof typeof STYLIZED_ASSETS.buildings;
export type StylizedNatureKey = keyof typeof STYLIZED_ASSETS.nature;
export type StylizedPropKey = keyof typeof STYLIZED_ASSETS.props;

export interface PreloadedCityGlbBank {
  buildings: Record<StylizedBuildingKey, THREE.Object3D>;
  nature: Record<StylizedNatureKey, THREE.Object3D>;
  props: Record<StylizedPropKey, THREE.Object3D>;
}

/**
 * Parallel-preloads all 26 cohesive Quaternius Fantasy Village, Stylized Nature & Medieval Prop GLBs.
 */
export async function preloadCityGlbBank(): Promise<PreloadedCityGlbBank> {
  const bKeys = Object.keys(STYLIZED_ASSETS.buildings) as StylizedBuildingKey[];
  const nKeys = Object.keys(STYLIZED_ASSETS.nature) as StylizedNatureKey[];
  const pKeys = Object.keys(STYLIZED_ASSETS.props) as StylizedPropKey[];

  const [bScenes, nScenes, pScenes] = await Promise.all([
    Promise.all(bKeys.map((k) => assetLoader.instantiateProp(STYLIZED_ASSETS.buildings[k]))),
    Promise.all(nKeys.map((k) => assetLoader.instantiateProp(STYLIZED_ASSETS.nature[k]))),
    Promise.all(pKeys.map((k) => assetLoader.instantiateProp(STYLIZED_ASSETS.props[k]))),
  ]);

  const buildings = {} as Record<StylizedBuildingKey, THREE.Object3D>;
  bKeys.forEach((k, i) => {
    buildings[k] = bScenes[i];
  });
  const nature = {} as Record<StylizedNatureKey, THREE.Object3D>;
  nKeys.forEach((k, i) => {
    nature[k] = nScenes[i];
  });
  const props = {} as Record<StylizedPropKey, THREE.Object3D>;
  pKeys.forEach((k, i) => {
    props[k] = pScenes[i];
  });

  return { buildings, nature, props };
}

function cloneWithTint(template: THREE.Object3D, tintHex?: number): THREE.Object3D {
  const clone = template.clone(true);
  if (tintHex !== undefined) {
    const tint = new THREE.Color(tintHex);
    clone.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      if (Array.isArray(m.material)) {
        m.material = m.material.map((mat) => {
          const c = mat.clone();
          if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            (c as THREE.MeshStandardMaterial).color.multiply(tint);
          }
          return c;
        });
      } else {
        const c = m.material.clone();
        if ((c as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          (c as THREE.MeshStandardMaterial).color.multiply(tint);
        }
        m.material = c;
      }
    });
  }
  return clone;
}

/**
 * Unified Quaternius Stylized Fantasy Building & Street Archetype Builders.
 * Every building in Whiterun's streets & districts now uses real sculpted Quaternius Fantasy Village
 * `.glb` geometry with automatic footprint normalization, tight navigation colliders, and subtle
 * per-house warm tonal variety so the city looks cohesive yet handcrafted.
 */
export function createCityBuildingArchetypes(
  deps: CityArchetypeDeps,
  bank: PreloadedCityGlbBank
) {
  const { group, getHeightAt, addRotatedBoxCollider, addBoxCollider, windmillBlades } = deps;

  const placeBuildingGlb = (opts: {
    key: StylizedBuildingKey;
    x: number;
    z: number;
    yaw: number;
    targetFootprint?: number;
    targetHeight?: number;
    tintHex?: number;
    colliderScale?: number;
    extraYaw?: number;
  }): { wrapper: THREE.Group; size: THREE.Vector3 } => {
    const y = getHeightAt(opts.x, opts.z);
    const wrapper = new THREE.Group();
    wrapper.position.set(opts.x, y - 0.08, opts.z);
    wrapper.rotation.y = opts.yaw + (opts.extraYaw ?? 0);

    const mesh = cloneWithTint(bank.buildings[opts.key], opts.tintHex);
    const size = normalizeStaticGlb(mesh, {
      targetFootprint: opts.targetFootprint,
      targetHeight: opts.targetHeight,
      centerXZ: true,
    });
    wrapper.add(mesh);
    group.add(wrapper);

    const cs = opts.colliderScale ?? 0.9;
    addRotatedBoxCollider(
      opts.x,
      opts.z,
      Math.max(2.6, size.x * cs),
      Math.max(2.6, size.z * cs),
      opts.yaw + (opts.extraYaw ?? 0)
    );

    return { wrapper, size };
  };

  /**
   * Direct landmark helper for enterable hero buildings (Warmaiden's Forge, Bannered Mare Tavern,
   * North Barracks, East Stables, Breezehome, Arcadia's Alchemy, Chamber of Commerce, Noble Manor).
   */
  const buildGlbLandmark = (opts: {
    key: StylizedBuildingKey;
    x: number;
    z: number;
    yaw: number;
    targetFootprint: number;
    tintHex?: number;
  }) => {
    return placeBuildingGlb({
      key: opts.key,
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetFootprint: opts.targetFootprint,
      tintHex: opts.tintHex,
      colliderScale: 0.88,
    });
  };

  /**
   * 1. Tall Gabled Medieval Townhouse (`Fantasy_House_2.glb` — full pitched dormer roof on every street!)
   */
  const buildSteppedGableTownhouse = (opts: {
    x: number;
    z: number;
    yaw: number;
    w?: number;
    d?: number;
    plasterMat?: THREE.Material;
    roofMat?: THREE.Material;
    awningMat?: THREE.Material;
  }) => {
    const compact = (opts.d ?? 6.0) <= 5.0;
    const key: StylizedBuildingKey = compact ? 'house1' : 'house2';
    const footprint = compact ? 5.6 : Math.max(7.6, (opts.w ?? 7.2) * 1.12);
    const tints = [undefined, 0xfff5e6, 0xf2ece1, 0xebe6df];
    const tintHex = tints[Math.abs(Math.round(opts.x + opts.z)) % tints.length];
    placeBuildingGlb({
      key,
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetFootprint: footprint,
      tintHex,
      colliderScale: 0.86,
    });
  };

  /**
   * 2. L-Shaped Courtyard Manor (`Fantasy_Stable` / `Fantasy_Inn` varied warm manor silhouettes)
   */
  const buildLShapedCourtyardManor = (opts: {
    x: number;
    z: number;
    yaw: number;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
    bannerMat?: THREE.Material;
  }) => {
    const useInn = Math.abs(Math.round(opts.x)) % 2 === 0;
    placeBuildingGlb({
      key: useInn ? 'inn' : 'stable',
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetFootprint: useInn ? 11.4 : 11.8,
      tintHex: useInn ? 0xf7efe4 : 0xf4f0e8,
      colliderScale: 0.86,
    });
  };

  /**
   * 3. Animated Spinning Quaternius Fantasy Windmill (`Fantasy_Mill.glb` with live rotating `Mill_Blades`!)
   */
  const buildNordicWindmill = (opts: { x: number; z: number; yaw: number }) => {
    const { wrapper } = placeBuildingGlb({
      key: 'mill',
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetHeight: 14.2,
      colliderScale: 0.84,
    });

    const blades = wrapper.getObjectByName('Mill_Blades');
    if (blades) {
      blades.userData.spinAxis = 'y';
      windmillBlades.push(blades);
    }
  };

  /**
   * 4. Tall Stone & Timber Bell Tower (`Fantasy_BellTower.glb`)
   */
  const buildStreetClockTower = (opts: { x: number; z: number; yaw: number }) => {
    placeBuildingGlb({
      key: 'bellTower',
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetHeight: 13.8,
      colliderScale: 0.84,
    });
  };

  /**
   * 5. Half-Timber Sawmill & Craft Workshop (`Fantasy_Sawmill.glb` with stacked logs & saw!)
   */
  const buildGambrelWorkshop = (opts: {
    x: number;
    z: number;
    yaw: number;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
  }) => {
    placeBuildingGlb({
      key: 'sawmill',
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetFootprint: 11.2,
      colliderScale: 0.86,
    });
  };

  /**
   * 6. Stylized Garden Gazebo Pavilion (`Gazebo.glb` framed with blooming flower bushes!)
   */
  const buildOctagonalConservatory = (opts: { x: number; z: number; yaw: number; radius?: number }) => {
    const y = getHeightAt(opts.x, opts.z);
    const r = opts.radius ?? 2.8;
    const grp = new THREE.Group();
    grp.position.set(opts.x, y - 0.04, opts.z);
    grp.rotation.y = opts.yaw;

    const gaz = bank.props.gazebo.clone(true);
    normalizeStaticGlb(gaz, { targetFootprint: r * 2.05, centerXZ: true });
    grp.add(gaz);

    // Lush stylized flowering bushes hugging the pavilion corners
    for (const sx of [-1, 1]) {
      const bush = bank.nature.bushFlowers.clone(true);
      normalizeStaticGlb(bush, { targetHeight: 1.25, centerXZ: true });
      bush.position.set(sx * (r * 0.82), 0, r * 0.55);
      bush.rotation.y = sx * 0.7;
      grp.add(bush);
    }

    group.add(grp);
    addBoxCollider(opts.x, opts.z, r * 0.9, r * 0.9);
  };

  /**
   * 7. Covered Cliffside Market Arcade (3 cleanly spaced striped `MarketStand` booths + wooden barrels/crates!)
   *    Zero roof-eave clipping, zero flat unroofed bases!
   */
  const buildStoneArcadeGallery = (opts: {
    x: number;
    z: number;
    yaw: number;
    length?: number;
    awningMat?: THREE.Material;
    roofMat?: THREE.Material;
  }) => {
    const y = getHeightAt(opts.x, opts.z);
    const len = opts.length ?? 10.6;
    const grp = new THREE.Group();
    grp.position.set(opts.x, y - 0.04, opts.z);
    grp.rotation.y = opts.yaw;

    // 3 evenly spaced medieval striped market booths tucked neatly along the Wind cliffside
    const spacing = Math.max(3.3, len * 0.32);
    for (let i = -1; i <= 1; i++) {
      const stand = (i === 0 ? bank.props.marketStand2 : bank.props.marketStand1).clone(true);
      normalizeStaticGlb(stand, { targetHeight: 2.95, centerXZ: true });
      stand.position.set(i * spacing, 0, 0.25);
      grp.add(stand);
    }

    // Crisp merchant barrel & crate details flanking the arcade ends
    const brl = bank.props.barrel.clone(true);
    normalizeStaticGlb(brl, { targetHeight: 1.0, centerXZ: true });
    brl.position.set(-spacing * 1.48, 0, 0.6);
    grp.add(brl);

    const crt = bank.props.crate.clone(true);
    normalizeStaticGlb(crt, { targetHeight: 0.9, centerXZ: true });
    crt.position.set(spacing * 1.48, 0, 0.6);
    grp.add(crt);

    group.add(grp);
    addRotatedBoxCollider(opts.x, opts.z, len * 0.88, 3.6, opts.yaw);
  };

  /**
   * 8. Cantilevered 2-Story Timber-over-Stone Residence (`Fantasy_House_1.glb`)
   */
  const buildTurretSplitCottage = (opts: {
    x: number;
    z: number;
    yaw: number;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
  }) => {
    placeBuildingGlb({
      key: 'house1',
      x: opts.x,
      z: opts.z,
      yaw: opts.yaw,
      targetFootprint: 9.2,
      colliderScale: 0.86,
    });
  };

  return {
    buildGlbLandmark,
    buildSteppedGableTownhouse,
    buildLShapedCourtyardManor,
    buildNordicWindmill,
    buildStreetClockTower,
    buildGambrelWorkshop,
    buildOctagonalConservatory,
    buildStoneArcadeGallery,
    buildTurretSplitCottage,
  };
}
