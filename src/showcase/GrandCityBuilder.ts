import * as THREE from 'three';
import type { NavBounds, NavBoxObstacle } from '../core/navigation/NavGrid';
import { assetLoader } from './AssetLoader';
import { createCityBuildingArchetypes } from './CityBuildingArchetypes';
import type { NpcModelVariant } from './NpcActor';
import { PbrMaterialLibrary } from './PbrMaterialLibrary';

export interface TorchLightNode {
  light: THREE.PointLight;
  flame: THREE.Mesh;
  baseIntensity: number;
  phase: number;
}

export interface CityDistrictDef {
  id: string;
  tier: '平民区' | '风区' | '云区';
  name: string;
  subtitle: string;
  teleportPos: { x: number; z: number };
  teleportYaw: number;
}

export interface BuildingDoorHook {
  id: string;
  buildingName: string;
  englishName: string;
  interiorSceneId: string;
  districtTier: '平民区' | '风区' | '云区';
  category: '宫殿' | '工会' | '学院' | '圣殿' | '商业' | '住宅' | '军事';
  description: string;
  plannedFeatures: string[];
  doorPos: THREE.Vector3;
  interactRange: number;
  implemented: boolean;
  quickAction?: 'skills' | 'equipment' | 'arena' | 'stats';
  meshGroup: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  lockRing: THREE.Mesh;
}

export interface GrandCityNpcSpawn {
  id: string;
  name: string;
  title: string;
  modelVariant: NpcModelVariant;
  pos: THREE.Vector3;
  initialYaw: number;
  interactRange: number;
  greeting: string;
}

export interface GrandCityResult {
  group: THREE.Group;
  walkableMeshes: THREE.Object3D[];
  colliders: NavBoxObstacle[];
  bounds: NavBounds;
  getHeightAt: (x: number, z: number) => number;
  getDistrictAt: (x: number, z: number) => CityDistrictDef;
  districts: CityDistrictDef[];
  doorHooks: BuildingDoorHook[];
  torches: TorchLightNode[];
  chestPos: THREE.Vector3;
  chestObject: THREE.Object3D | null;
  chestRingMat: THREE.MeshBasicMaterial;
  chestLockRing: THREE.Mesh;
  npcSpawns: GrandCityNpcSpawn[];
  heroSpawn: THREE.Vector3;
  arenaCenter: THREE.Vector3;
  updateEnvironment: (dt: number, elapsedSec: number) => void;
  dispose: () => void;
}

// =========================================================================
// Concentric 3-Tier Circular Citadel Elevation & Radial Constants (R = 94m)
// =========================================================================
export const TIER_1_Y = 0.0; // 平民区外环 (r >= 68.5m)
export const TIER_2_Y = 7.0; // 风区中环 (r ∈ [34.5m, 58.5m]) — 7m 巍峨峭壁抬升
export const TIER_3_Y = 15.0; // 云区圣米歇尔式龙临堡顶环 (r <= 24.5m) — 15m 云巅绝壁

export const CLOUD_RADIUS = 24.5;
export const WIND_INNER_RADIUS = 34.5;
export const WIND_OUTER_RADIUS = 58.5;
export const PLAINS_INNER_RADIUS = 68.5;
export const CITY_WALL_RADIUS = 94.0;

/**
 * Exact continuous concentric 3-tier circular hilltop elevation function:
 * - Cloud Citadel Summit (r <= 24.5m): y = 15.0m
 * - Cloud <-> Wind Grand Stairs (24.5m < r < 34.5m): smooth 10m ramp 15.0m -> 7.0m
 * - Wind District Concentric Ring (34.5m <= r <= 58.5m): y = 7.0m
 * - Wind <-> Plains Cardinal Stairs (58.5m < r < 68.5m): smooth 10m ramp 7.0m -> 0.0m
 * - Plains District Outer Ring (r >= 68.5m): y = 0.0m
 */
export function getGrandCityHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  if (r <= CLOUD_RADIUS) return TIER_3_Y;
  if (r < WIND_INNER_RADIUS) {
    const t = (r - CLOUD_RADIUS) / (WIND_INNER_RADIUS - CLOUD_RADIUS);
    return TIER_3_Y + t * (TIER_2_Y - TIER_3_Y);
  }
  if (r <= WIND_OUTER_RADIUS) return TIER_2_Y;
  if (r < PLAINS_INNER_RADIUS) {
    const t = (r - WIND_OUTER_RADIUS) / (PLAINS_INNER_RADIUS - WIND_OUTER_RADIUS);
    return TIER_2_Y + t * (TIER_1_Y - TIER_2_Y);
  }
  return TIER_1_Y;
}

export const CITY_DISTRICTS: CityDistrictDef[] = [
  {
    id: 'dragonsreach',
    tier: '云区',
    name: '龙临堡',
    subtitle: '希腊列柱神庙前厅 × 圣米歇尔山主堡 · 全城俯瞰云区露台',
    teleportPos: { x: 0, z: 21.6 },
    teleportYaw: Math.PI,
  },
  {
    id: 'gildergreen',
    tier: '风区',
    name: '镀金圣树广场',
    subtitle: '风区南心 · 璀璨圣树、环池玉廊与登顶阶梯',
    teleportPos: { x: 0, z: 55.2 },
    teleportYaw: Math.PI,
  },
  {
    id: 'jorrvaskr',
    tier: '风区',
    name: '勇士工会 · 天空演武场',
    subtitle: '倒扣长船英灵大厅 · 自由切磋与群怪实战训练场',
    teleportPos: { x: 40.5, z: 13.5 },
    teleportYaw: Math.PI * 0.35,
  },
  {
    id: 'academy',
    tier: '风区',
    name: '皇家奥术学院',
    subtitle: '星轨穹顶与悬浮奥术水晶 · 法师、魔剑士、女巫与死灵秘术塔',
    teleportPos: { x: -39.5, z: -16.0 },
    teleportYaw: -Math.PI * 0.65,
  },
  {
    id: 'cathedral',
    tier: '风区',
    name: '圣光大教堂',
    subtitle: '飞扶壁彩窗圣殿 · 圣骑士与治愈圣歌回响之所',
    teleportPos: { x: -26.5, z: 32.5 },
    teleportYaw: -Math.PI * 0.72,
  },
  {
    id: 'bards_college',
    tier: '风区',
    name: '吟游诗人学院',
    subtitle: '环形露天剧场与乐律讲堂 · 诗人与旅人汇聚之地',
    teleportPos: { x: 26.5, z: 32.5 },
    teleportYaw: Math.PI * 0.72,
  },
  {
    id: 'royal_library',
    tier: '风区',
    name: '皇家大图书馆与游侠林阁',
    subtitle: '风区北环 · 穹顶典籍馆、暗影林阁与贵族庄园群',
    teleportPos: { x: 11.0, z: -39.5 },
    teleportYaw: Math.PI * 0.12,
  },
  {
    id: 'south_gate',
    tier: '平民区',
    name: '南城门广场',
    subtitle: '双碉楼雄关入口 · 战女铁匠铺与微风阁左右相迎',
    teleportPos: { x: 0, z: 76.0 },
    teleportYaw: Math.PI,
  },
  {
    id: 'market',
    tier: '平民区',
    name: '中央集市与旗帜客栈',
    subtitle: '平民区东环 · 露天商摊、旗帜客栈、商行商会与东门马厩',
    teleportPos: { x: 45.0, z: 60.5 },
    teleportYaw: Math.PI * 0.25,
  },
  {
    id: 'residential',
    tier: '平民区',
    name: '微风居民区与北城军营',
    subtitle: '平民区西/北环 · 诺德悬挑木构屋舍、炼金工坊与北关守备营',
    teleportPos: { x: -49.0, z: 57.5 },
    teleportYaw: -Math.PI * 0.28,
  },
];

const DISTRICT_BY_ID = new Map(CITY_DISTRICTS.map((d) => [d.id, d]));

export function resolveDistrictAt(x: number, z: number): CityDistrictDef {
  const r = Math.hypot(x, z);
  if (r < (CLOUD_RADIUS + WIND_INNER_RADIUS) * 0.5) {
    return DISTRICT_BY_ID.get('dragonsreach')!;
  }
  const deg = (Math.atan2(z, x) * 180) / Math.PI; // East=0, South=+90, West=+-180, North=-90

  if (r < (WIND_OUTER_RADIUS + PLAINS_INNER_RADIUS) * 0.5) {
    // Wind District Ring sectors
    if (deg >= 70 && deg <= 110) return DISTRICT_BY_ID.get('gildergreen')!;
    if (deg >= 38 && deg < 70) return DISTRICT_BY_ID.get('bards_college')!;
    if (deg >= -42 && deg < 38) return DISTRICT_BY_ID.get('jorrvaskr')!;
    if (deg > 110 && deg <= 148) return DISTRICT_BY_ID.get('cathedral')!;
    if (deg > 148 || deg <= -135) return DISTRICT_BY_ID.get('academy')!;
    return DISTRICT_BY_ID.get('royal_library')!;
  }

  // Plains District Outer Ring sectors
  if (deg >= 74 && deg <= 106) return DISTRICT_BY_ID.get('south_gate')!;
  if (deg >= -45 && deg < 74) return DISTRICT_BY_ID.get('market')!;
  return DISTRICT_BY_ID.get('residential')!;
}

const D = '/assets/kaykit/dungeon/';

/**
 * Builds the Concentric Circular 3-Tier Grand Capital City ("白漫城 · Whiterun"):
 * - Diameter 188m (R = 94m curtain wall + 16 perimeter watchtowers)
 * - Real CC0 1K PBR materials (Albedo + OpenGL Normal + Roughness via PbrMaterialLibrary)
 * - Tier 3 Cloud Citadel Summit (r <= 25.5m, y = 9.6m): Dragonsreach Keep, 4 waterfalls, Treasury, Portal
 * - Tier 2 Wind District Ring (r ∈ [33.5, 59.5m], y = 4.6m): Gildergreen Plaza, Jorrvaskr Longship + Skyforge Arena,
 *   Arcane Academy + Necromancer Spire + Enchanting Annex, Temple of Light Cathedral, Bards' College Amphitheater,
 *   Shadow & Rangers' Lodge, Grand Royal Library, Noble Manors
 * - Tier 1 Plains Outer Ring (r ∈ [67.5, 92m], y = 0.0m): South Gatehouse Plaza, Warmaiden's Forge, Central Market Square,
 *   Bannered Mare Tavern, Chamber of Commerce, Tailor Workshop, East Stables, Royal Granary, North Barracks,
 *   North Gate Fortress, Breezehome, Arcadia's Alchemy Shop, and 11+ Nordic Residential Houses
 * - 16 Clickable Enterable Building Door Hooks (BuildingDoorHook) with pre-wired `interiorSceneId`!
 */
export async function buildGrandCity(): Promise<GrandCityResult> {
  const group = new THREE.Group();
  const walkableMeshes: THREE.Object3D[] = [];
  const colliders: NavBoxObstacle[] = [];
  const doorHooks: BuildingDoorHook[] = [];
  const torches: TorchLightNode[] = [];
  const waterMeshes: THREE.Mesh[] = [];
  const windmillBlades: THREE.Object3D[] = [];
  let crystalMesh: THREE.Object3D | null = null;
  let armillaryOuter: THREE.Object3D | null = null;
  let armillaryInner: THREE.Object3D | null = null;
  let portalRing: THREE.Object3D | null = null;
  let blossomPoints: THREE.Points | null = null;

  const pbr = new PbrMaterialLibrary();
  const disposableGeos: THREE.BufferGeometry[] = [];
  const disposableMats: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMats.push(m);
    return m;
  };

  const bounds: NavBounds = { minX: -91.5, maxX: 91.5, minZ: -91.5, maxZ: 91.5 };

  const addBoxCollider = (cx: number, cz: number, hx: number, hz: number) => {
    colliders.push({ minX: cx - hx, maxX: cx + hx, minZ: cz - hz, maxZ: cz + hz });
  };

  /**
   * Tightly approximates a rotated rectangular footprint (width along local X, depth along local Z)
   * with overlapping square AABBs along its longer spine so circular ring roads never get over-blocked.
   */
  const addRotatedBoxCollider = (cx: number, cz: number, width: number, depth: number, yaw: number) => {
    const longX = width >= depth;
    const L = Math.max(width, depth);
    const S = Math.min(width, depth);
    const halfS = Math.max(0.8, S * 0.48);
    const steps = Math.max(1, Math.ceil(L / (S * 0.82)));
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);

    for (let i = 0; i < steps; i++) {
      const t = steps === 1 ? 0 : -0.5 + (i + 0.5) / steps;
      const offsetAlong = t * Math.max(0, L - S * 0.72);
      const lx = longX ? offsetAlong : 0;
      const lz = longX ? 0 : offsetAlong;
      const wx = cx + lx * cosY + lz * sinY;
      const wz = cz - lx * sinY + lz * cosY;
      addBoxCollider(wx, wz, halfS, halfS);
    }
  };

  // =========================================================================
  // 1. Real 1K CC0 PBR Architectural Material Palette
  // =========================================================================
  const mat = {
    cobblePlains: pbr.createMaterial({ key: 'cobble', repeatX: 36, repeatY: 36, tint: 0xe6e0d6, normalScale: 1.15, roughness: 0.9 }),
    cobbleWind: pbr.createMaterial({ key: 'cobble', repeatX: 24, repeatY: 24, tint: 0xeee5d5, normalScale: 1.1, roughness: 0.88 }),
    cobbleCloud: pbr.createMaterial({ key: 'cobble', repeatX: 11, repeatY: 11, tint: 0xf6eedf, normalScale: 1.0, roughness: 0.85 }),
    cobbleRoad: pbr.createMaterial({ key: 'cobble', repeatX: 28, repeatY: 28, tint: 0xd8cbb8, normalScale: 1.15, roughness: 0.9 }),
    cobbleSpoke: pbr.createMaterial({ key: 'cobble', repeatX: 2.4, repeatY: 6.2, tint: 0xdfd3c0, normalScale: 1.15, roughness: 0.88 }),
    cobblePlaza: pbr.createMaterial({ key: 'cobble', repeatX: 6, repeatY: 6, tint: 0xeae1d2, normalScale: 1.1, roughness: 0.88 }),
    cobbleStair: pbr.createMaterial({ key: 'cobble', repeatX: 2.6, repeatY: 0.45, tint: 0xe2d8c8, normalScale: 1.1, roughness: 0.88 }),

    stoneWallBig: pbr.createMaterial({ key: 'stone_wall', repeatX: 48, repeatY: 1.4, tint: 0xd4d8de, normalScale: 1.35, roughness: 0.9 }),
    stoneWallSeg: pbr.createMaterial({ key: 'stone_wall', repeatX: 1.6, repeatY: 2.4, tint: 0xd4d8de, normalScale: 1.35, roughness: 0.9 }),
    stoneCliffWind: pbr.createMaterial({ key: 'stone_wall', repeatX: 42, repeatY: 2.2, tint: 0xc8ced6, normalScale: 1.4, roughness: 0.92 }),
    stoneCliffCloud: pbr.createMaterial({ key: 'stone_wall', repeatX: 22, repeatY: 2.5, tint: 0xd2d8e0, normalScale: 1.35, roughness: 0.9 }),
    stoneBuilding: pbr.createMaterial({ key: 'stone_wall', repeatX: 2.4, repeatY: 1.8, tint: 0xdde1e6, normalScale: 1.15, roughness: 0.88 }),
    stoneDark: pbr.createMaterial({ key: 'stone_wall', repeatX: 2, repeatY: 1.6, tint: 0x8b95a3, normalScale: 1.25, roughness: 0.9 }),
    stoneLight: pbr.createMaterial({ key: 'stone_wall', repeatX: 1.8, repeatY: 1.6, tint: 0xf2f4f7, normalScale: 0.75, roughness: 0.82 }),

    plasterWarm: pbr.createMaterial({ key: 'plaster', repeatX: 2, repeatY: 1.5, tint: 0xf7efe1, normalScale: 0.75, roughness: 0.88 }),
    plasterCream: pbr.createMaterial({ key: 'plaster', repeatX: 2, repeatY: 1.5, tint: 0xefe2cc, normalScale: 0.8, roughness: 0.88 }),
    plasterSage: pbr.createMaterial({ key: 'plaster', repeatX: 2, repeatY: 1.5, tint: 0xe3e7dc, normalScale: 0.8, roughness: 0.88 }),

    timberDark: pbr.createMaterial({ key: 'timber', repeatX: 1.5, repeatY: 1.5, tint: 0x8f6b50, normalScale: 1.0, roughness: 0.85 }),
    timberWarm: pbr.createMaterial({ key: 'timber', repeatX: 1.5, repeatY: 1.5, tint: 0xb88c68, normalScale: 0.95, roughness: 0.82 }),

    // ExtrudeGeometry uses world-meter UVs -> ~0.32 repeat/m gives crisp individual PBR roof slates & cedar shakes!
    roofSlate: pbr.createMaterial({ key: 'roof_slate', repeatX: 0.34, repeatY: 0.34, tint: 0x7b93ad, normalScale: 1.35, roughness: 0.8, metalness: 0.08 }),
    roofRoyal: pbr.createMaterial({ key: 'roof_slate', repeatX: 0.32, repeatY: 0.32, tint: 0x5584b8, normalScale: 1.3, roughness: 0.72, metalness: 0.14 }),
    roofDarkGothic: pbr.createMaterial({ key: 'roof_slate', repeatX: 0.36, repeatY: 0.36, tint: 0x566078, normalScale: 1.3, roughness: 0.82, metalness: 0.1 }),
    roofWood: pbr.createMaterial({ key: 'roof_wood', repeatX: 0.34, repeatY: 0.34, tint: 0xc99a78, normalScale: 1.3, roughness: 0.82 }),
    roofTerracotta: pbr.createMaterial({ key: 'roof_wood', repeatX: 0.34, repeatY: 0.34, tint: 0xdf9572, normalScale: 1.25, roughness: 0.8 }),
    // Conical/spherical tower roofs use 0..1 UVs -> repeat 3x2.5!
    roofConeRoyal: pbr.createMaterial({ key: 'roof_slate', repeatX: 3.2, repeatY: 2.4, tint: 0x5584b8, normalScale: 1.25, roughness: 0.72, metalness: 0.14 }),
    roofConeSlate: pbr.createMaterial({ key: 'roof_slate', repeatX: 3.0, repeatY: 2.2, tint: 0x7b93ad, normalScale: 1.25, roughness: 0.8, metalness: 0.08 }),
    roofConeGothic: pbr.createMaterial({ key: 'roof_slate', repeatX: 3.0, repeatY: 2.4, tint: 0x566078, normalScale: 1.25, roughness: 0.82, metalness: 0.1 }),

    grassLawn: pbr.createMaterial({ key: 'grass', repeatX: 22, repeatY: 22, tint: 0x99b884, normalScale: 0.9, roughness: 0.95 }),
    tundraFloor: pbr.createMaterial({ key: 'grass', repeatX: 52, repeatY: 52, tint: 0xaab586, normalScale: 1.0, roughness: 0.96 }),
    rockCliff: pbr.createMaterial({ key: 'rock', repeatX: 4, repeatY: 3, tint: 0xbac4d0, normalScale: 1.35, roughness: 0.94 }),

    goldTrim: trackMat(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.34, metalness: 0.68 })),
    copperTrim: trackMat(new THREE.MeshStandardMaterial({ color: 0x3b8a84, roughness: 0.45, metalness: 0.42 })),
    ironDark: trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.65 })),
    windowGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.95,
        roughness: 0.28,
      })
    ),
    stainedGlass: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x93c5fd,
        emissive: 0xfde047,
        emissiveIntensity: 0.88,
        roughness: 0.24,
      })
    ),
    arcaneGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 1.55,
        roughness: 0.18,
      })
    ),
    necroGlow: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 1.35,
        roughness: 0.2,
      })
    ),
    arenaSand: trackMat(new THREE.MeshStandardMaterial({ color: 0xc9b48c, roughness: 0.95 })),
    water: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0284c7,
        emissive: 0x0369a1,
        emissiveIntensity: 0.42,
        roughness: 0.22,
        metalness: 0.14,
      })
    ),
    waterfall: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.52,
        roughness: 0.18,
        transparent: true,
        opacity: 0.86,
      })
    ),
    pineLeaf: trackMat(new THREE.MeshStandardMaterial({ color: 0x2d5a38, roughness: 0.9 })),
    pineLeafLight: trackMat(new THREE.MeshStandardMaterial({ color: 0x41784a, roughness: 0.88 })),
    gilderBlossomA: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf9a8d4,
        emissive: 0xf472b6,
        emissiveIntensity: 0.24,
        roughness: 0.72,
      })
    ),
    gilderBlossomB: trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfde68a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0.28,
        roughness: 0.7,
      })
    ),
    crimson: trackMat(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.82 })),
    royalBlue: trackMat(new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.82 })),
    emeraldCloth: trackMat(new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.82 })),
    amberCloth: trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.82 })),
    purpleCloth: trackMat(new THREE.MeshStandardMaterial({ color: 0x7e22ce, roughness: 0.82 })),
  };

  // =========================================================================
  // 2. 360° Horizon Sky Dome, Rolling Tundra Valley & High-Poly Snow-Capped Mountains
  // =========================================================================
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 16;
  skyCanvas.height = 128;
  const sctx = skyCanvas.getContext('2d');
  if (sctx) {
    const grad = sctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0.0, '#18427d');
    grad.addColorStop(0.38, '#4e9be0');
    grad.addColorStop(0.68, '#bae6fd');
    grad.addColorStop(0.85, '#fef3c7');
    grad.addColorStop(1.0, '#94a3b8');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 16, 128);
  }
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  const skyDome = new THREE.Mesh(
    trackGeo(new THREE.SphereGeometry(520, 28, 18)),
    trackMat(new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }))
  );
  group.add(skyDome);

  // Rolling Whiterun tundra valley surrounding the 188m circular citadel
  const outerValley = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(480, 64)), mat.tundraFloor);
  outerValley.rotation.x = -Math.PI / 2;
  outerValley.position.y = -2.2;
  outerValley.receiveShadow = true;
  group.add(outerValley);

  // High-poly vertex-displaced snow-capped alpine mountain range (crisp snow caps + rock PBR normal relief!)
  const mountainMat = pbr.createMaterial({
    key: 'rock',
    repeatX: 4,
    repeatY: 3,
    tint: 0xffffff,
    normalScale: 1.45,
    roughness: 0.9,
  });
  // Clear brown rock albedo so vertexColors render pure white alpine snow peaks while keeping PBR rock normal detail!
  mountainMat.map = null;
  mountainMat.vertexColors = true;
  mountainMat.needsUpdate = true;

  const addSnowMountain = (x: number, z: number, radius: number, height: number, seed: number) => {
    const geo = trackGeo(new THREE.ConeGeometry(radius, height, 28, 10, true));
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cBase = new THREE.Color(0x526173);
    const cMid = new THREE.Color(0x768599);
    const cSnow = new THREE.Color(0xf8fafc);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const hNorm = (vy + height * 0.5) / height; // 0 at base, 1 at peak
      const ang = Math.atan2(vz, vx);

      // Deterministic jagged alpine ridges
      const ridge =
        Math.sin(ang * 5 + seed) * 0.14 +
        Math.cos(ang * 9 - seed * 1.7) * 0.08 +
        Math.sin(hNorm * 7 + ang * 3 + seed) * 0.05;
      const radialScale = 1 + ridge * Math.sin(hNorm * Math.PI);
      if (hNorm > 0.04 && hNorm < 0.98) {
        pos.setX(i, vx * radialScale);
        pos.setZ(i, vz * radialScale);
      }

      // Crisp Nordic alpine snow caps cascading down the upper 60% of jagged mountain ridges!
      const snowThreshold = 0.36 + Math.sin(ang * 6 + seed * 2.1) * 0.08;
      if (hNorm >= snowThreshold) {
        const blend = Math.min(1, (hNorm - snowThreshold) / 0.12);
        tmp.copy(cMid).lerp(cSnow, blend);
      } else {
        tmp.copy(cBase).lerp(cMid, hNorm / Math.max(0.01, snowThreshold));
      }
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const mesh = new THREE.Mesh(geo, mountainMat);
    mesh.position.set(x, -2.4 + height * 0.5, z);
    group.add(mesh);
  };

  const mountainSpecs: Array<[number, number, number, number, number]> = [
    [0, -242, 82, 92, 1.1], // Hero Throat-of-the-World northern peak framing Dragonsreach!
    [-92, -222, 70, 78, 2.3],
    [98, -218, 72, 82, 3.7],
    [-184, -168, 66, 72, 4.4],
    [190, -162, 68, 76, 5.2],
    [-240, -52, 62, 66, 6.1],
    [244, -46, 64, 70, 7.3],
    [-234, 95, 60, 62, 8.2],
    [238, 102, 58, 58, 9.4],
    [-168, 208, 56, 52, 10.5],
    [172, 212, 54, 50, 11.7],
    [-55, 255, 50, 44, 12.1],
    [68, 258, 48, 42, 13.3],
  ];
  for (const [mx, mz, mr, mh, ms] of mountainSpecs) {
    addSnowMountain(mx, mz, mr, mh, ms);
  }

  // =========================================================================
  // 3. Concentric 3-Tier Circular Terrain Slabs, Open-Ended Retaining Drums & 6 Radial Stairways
  //    (Zero coplanar cylinder caps + strict polygonOffset layering -> ZERO ground Z-fighting!)
  // =========================================================================

  const applyOverlayOffset = (m: THREE.Material, level: number) => {
    m.polygonOffset = true;
    m.polygonOffsetFactor = -level;
    m.polygonOffsetUnits = -level * 2;
  };
  applyOverlayOffset(mat.cobblePlaza, 2);
  applyOverlayOffset(mat.cobbleSpoke, 2);
  applyOverlayOffset(mat.arenaSand, 3);

  const setPlanarUvs = <T extends THREE.BufferGeometry>(geo: T, tileMeters: number): T => {
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getX(i) / tileMeters, pos.getY(i) / tileMeters);
    }
    uv.needsUpdate = true;
    return trackGeo(geo);
  };

  const grassBaseMat = pbr.createMaterial({
    key: 'grass',
    repeatX: 1,
    repeatY: 1,
    tint: 0x99b884,
    normalScale: 0.9,
    roughness: 0.95,
  });

  const ringCobbleMat = pbr.createMaterial({
    key: 'cobble',
    repeatX: 1,
    repeatY: 1,
    tint: 0xdfd3c0,
    normalScale: 1.15,
    roughness: 0.88,
  });
  applyOverlayOffset(ringCobbleMat, 1);

  // --- TIER 1: Plains District Circular Base (R = 94m, y = 0.0m) ---
  // openEnded = true & recessed top -> ZERO coplanar cap Z-fighting!
  const tier1Drum = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(CITY_WALL_RADIUS + 1.5, CITY_WALL_RADIUS + 5.8, 3.4, 64, 1, true)),
    mat.stoneWallBig
  );
  tier1Drum.position.set(0, TIER_1_Y - 1.78, 0);
  tier1Drum.receiveShadow = true;
  group.add(tier1Drum);

  const tier1Floor = new THREE.Mesh(
    setPlanarUvs(new THREE.CircleGeometry(CITY_WALL_RADIUS + 0.5, 64), 10.0),
    grassBaseMat
  );
  tier1Floor.rotation.x = -Math.PI / 2;
  tier1Floor.position.y = TIER_1_Y;
  tier1Floor.receiveShadow = true;
  group.add(tier1Floor);
  walkableMeshes.push(tier1Floor);

  // Two-sided Plains Ring Cobblestone Street (r ∈ [74.8m, 80.6m]):
  // Leaves r ∈ [69.0m, 74.4m] for cliffside inner-street shops/arcades & r ∈ [81.4m, 92.4m] for outer landmarks/manors!
  const plainsBoulevard = new THREE.Mesh(
    setPlanarUvs(new THREE.RingGeometry(74.8, 80.6, 64, 3), 4.5),
    ringCobbleMat
  );
  plainsBoulevard.rotation.x = -Math.PI / 2;
  plainsBoulevard.position.y = TIER_1_Y + 0.06;
  plainsBoulevard.receiveShadow = true;
  group.add(plainsBoulevard);

  // Broad South Gatehouse Ceremonial Plaza & 3 Cardinal Radial Avenues on Plains Tier
  const southPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(26, 23.5)), mat.cobblePlaza);
  southPlaza.rotation.x = -Math.PI / 2;
  southPlaza.position.set(0, TIER_1_Y + 0.11, 80.0);
  southPlaza.receiveShadow = true;
  group.add(southPlaza);

  const addPlainsSpoke = (angleRad: number, width: number) => {
    const geo = trackGeo(new THREE.PlaneGeometry(width, 24.5));
    geo.rotateX(-Math.PI / 2);
    const spoke = new THREE.Mesh(geo, mat.cobbleSpoke);
    spoke.rotation.y = Math.PI / 2 - angleRad;
    const midR = 80.2;
    spoke.position.set(Math.cos(angleRad) * midR, TIER_1_Y + 0.11, Math.sin(angleRad) * midR);
    spoke.receiveShadow = true;
    group.add(spoke);
  };
  addPlainsSpoke(0, 9.5); // East spoke
  addPlainsSpoke(Math.PI, 9.5); // West spoke
  addPlainsSpoke(-Math.PI / 2, 9.5); // North spoke

  // --- TIER 2: Wind District Concentric Circular Drum (R = 58.5m, y = 7.0m!) ---
  const tier2Cliff = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(WIND_OUTER_RADIUS, WIND_OUTER_RADIUS + 3.0, TIER_2_Y + 0.4, 64, 1, true)),
    mat.stoneCliffWind
  );
  tier2Cliff.position.set(0, (TIER_2_Y - 0.56) * 0.5, 0);
  tier2Cliff.castShadow = true;
  tier2Cliff.receiveShadow = true;
  group.add(tier2Cliff);

  const tier2Floor = new THREE.Mesh(
    setPlanarUvs(new THREE.CircleGeometry(WIND_OUTER_RADIUS + 0.1, 64), 10.0),
    grassBaseMat
  );
  tier2Floor.rotation.x = -Math.PI / 2;
  tier2Floor.position.y = TIER_2_Y;
  tier2Floor.receiveShadow = true;
  group.add(tier2Floor);
  walkableMeshes.push(tier2Floor);

  const windBoulevard = new THREE.Mesh(
    setPlanarUvs(new THREE.RingGeometry(37.0, 43.5, 64, 3), 4.5),
    ringCobbleMat
  );
  windBoulevard.rotation.x = -Math.PI / 2;
  windBoulevard.position.y = TIER_2_Y + 0.06;
  windBoulevard.receiveShadow = true;
  group.add(windBoulevard);

  // Gildergreen Southern Ceremonial Apron connecting South Plains Stairs -> Gildergreen -> South Cloud Stairs
  const windSouthPlaza = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(24, 24.0)), mat.cobblePlaza);
  windSouthPlaza.rotation.x = -Math.PI / 2;
  windSouthPlaza.position.set(0, TIER_2_Y + 0.11, 46.5);
  windSouthPlaza.receiveShadow = true;
  group.add(windSouthPlaza);

  const addWindSpoke = (angleRad: number, width: number) => {
    const geo = trackGeo(new THREE.PlaneGeometry(width, 23.5));
    geo.rotateX(-Math.PI / 2);
    const spoke = new THREE.Mesh(geo, mat.cobbleSpoke);
    spoke.rotation.y = Math.PI / 2 - angleRad;
    const midR = 46.6;
    spoke.position.set(Math.cos(angleRad) * midR, TIER_2_Y + 0.11, Math.sin(angleRad) * midR);
    spoke.receiveShadow = true;
    group.add(spoke);
  };
  addWindSpoke(0, 8.8);
  addWindSpoke(Math.PI, 8.8);
  addWindSpoke(-Math.PI / 2, 8.8);

  // Decorative stone parapet rim along the Wind Ring outer edge (broken at the 4 cardinal stairs!)
  const addCircularParapet = (
    radius: number,
    baseY: number,
    segments: number,
    skipIntervalsDeg: Array<[number, number]>,
    height = 1.05
  ) => {
    const segArc = (Math.PI * 2 * radius) / segments;
    for (let i = 0; i < segments; i++) {
      const deg = -180 + (i / segments) * 360;
      const inGap = skipIntervalsDeg.some(([a, b]) => {
        const diff = ((deg - a + 540) % 360) - 180;
        const span = ((b - a + 360) % 360);
        return diff >= 0 && diff <= span;
      });
      if (inGap) continue;
      const rad = (deg * Math.PI) / 180;
      const block = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(segArc * 0.92, height, 0.65)),
        mat.stoneBuilding
      );
      block.position.set(Math.cos(rad) * radius, baseY + height * 0.5, Math.sin(rad) * radius);
      block.rotation.y = Math.PI / 2 - rad;
      block.castShadow = true;
      block.receiveShadow = true;
      group.add(block);

      if (i % 3 === 0) {
        const merlon = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(0.95, height + 0.5, 0.95)),
          mat.stoneLight
        );
        merlon.position.set(
          Math.cos(rad) * radius,
          baseY + (height + 0.5) * 0.5,
          Math.sin(rad) * radius
        );
        merlon.rotation.y = Math.PI / 2 - rad;
        merlon.castShadow = true;
        group.add(merlon);
      }
    }
  };

  addCircularParapet(WIND_OUTER_RADIUS - 0.35, TIER_2_Y, 96, [
    [-7.5, 7.5], // East stairs
    [80.5, 99.5], // South stairs
    [172.5, 187.5], // West stairs (wraps)
    [-187.5, -172.5],
    [-97.5, -82.5], // North stairs
  ]);

  // --- TIER 3: Cloud Citadel Summit Drum (R = 24.5m, y = 15.0m! Mont-Saint-Michel Crown!) ---
  const tier3Cliff = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(CLOUD_RADIUS, CLOUD_RADIUS + 3.2, TIER_3_Y - TIER_2_Y + 0.6, 56, 1, true)),
    mat.stoneCliffCloud
  );
  tier3Cliff.position.set(0, TIER_2_Y + (TIER_3_Y - TIER_2_Y - 0.76) * 0.5, 0);
  tier3Cliff.castShadow = true;
  tier3Cliff.receiveShadow = true;
  group.add(tier3Cliff);

  const tier3Floor = new THREE.Mesh(
    setPlanarUvs(new THREE.CircleGeometry(CLOUD_RADIUS + 0.1, 56), 4.4),
    ringCobbleMat
  );
  tier3Floor.rotation.x = -Math.PI / 2;
  tier3Floor.position.y = TIER_3_Y;
  tier3Floor.receiveShadow = true;
  group.add(tier3Floor);
  walkableMeshes.push(tier3Floor);

  // Royal golden sun compass inlay on the Cloud Citadel Front Overlook Balcony
  const royalInlayMat = mat.goldTrim.clone();
  applyOverlayOffset(royalInlayMat, 3);
  trackMat(royalInlayMat);
  const royalInlay = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(2.6, 3.25, 36)),
    royalInlayMat
  );
  royalInlay.rotation.x = -Math.PI / 2;
  royalInlay.position.set(0, TIER_3_Y + 0.12, 20.6);
  group.add(royalInlay);

  // Close the northern summit parapet completely (ONLY South Cloud Bridge connects to the Summit!)
  addCircularParapet(CLOUD_RADIUS - 0.35, TIER_3_Y, 56, [
    [77, 103], // South Cloud Stairs only
  ], 1.25);

  // --- Reusable Monumental Radial Stone Stairway Builder ---
  const addRadialStairway = (
    angleDeg: number,
    rInner: number,
    rOuter: number,
    yInner: number,
    yOuter: number,
    width: number,
    stepCount: number
  ) => {
    const rad = (angleDeg * Math.PI) / 180;
    const stairGrp = new THREE.Group();
    // Place local +Z pointing radially OUTWARD along angleDeg!
    stairGrp.rotation.y = Math.PI / 2 - rad;
    group.add(stairGrp);

    const len = rOuter - rInner;
    const rise = yInner - yOuter;
    const midR = (rInner + rOuter) * 0.5;
    const midY = (yInner + yOuter) * 0.5;

    // Invisible smooth walkable ramp plane for exact multi-tier raycasting
    const rampLen = Math.hypot(len, rise);
    const rampPlane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(width + 0.8, rampLen + 0.8)),
      trackMat(new THREE.MeshBasicMaterial({ visible: false }))
    );
    rampPlane.rotation.x = -Math.PI / 2 + Math.atan2(rise, len);
    rampPlane.position.set(0, midY + 0.02, midR);
    stairGrp.add(rampPlane);
    walkableMeshes.push(rampPlane);

    // Solid sculpted granite masonry under-ramp foundation
    const stepDepth = len / stepCount;
    for (let i = 0; i < stepCount; i++) {
      const t = (i + 0.5) / stepCount;
      const rz = rInner + t * len;
      const topY = yInner - t * rise;
      const h = Math.max(0.4, topY - yOuter + 0.4);
      const step = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(width, h, stepDepth + 0.14)),
        i % 2 === 0 ? mat.cobbleStair : mat.stoneLight
      );
      step.position.set(0, topY - h * 0.5, rz);
      step.castShadow = true;
      step.receiveShadow = true;
      stairGrp.add(step);
    }

    // Sloped monumental stone balustrades + top & bottom torch pillars
    for (const side of [-1, 1]) {
      const bx = side * (width * 0.5 + 0.52);
      const wall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.95, 2.6, rampLen + 0.6)),
        mat.stoneBuilding
      );
      wall.position.set(bx, midY + 0.35, midR);
      wall.rotation.x = Math.atan2(rise, len);
      wall.castShadow = true;
      wall.receiveShadow = true;
      stairGrp.add(wall);

      // Capping stone piers at top and bottom of stairs
      for (const [endR, endY] of [
        [rInner + 0.3, yInner],
        [rOuter - 0.3, yOuter],
      ]) {
        const pier = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(1.35, 2.3, 1.35)),
          mat.stoneLight
        );
        pier.position.set(bx, endY + 1.15, endR);
        pier.castShadow = true;
        stairGrp.add(pier);

        const cap = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(1.6, 0.28, 1.6)),
          mat.goldTrim
        );
        cap.position.set(bx, endY + 2.38, endR);
        stairGrp.add(cap);
      }

      // Narrow balustrade collider keeping Hero cleanly centered on the stairs
      const wx = Math.cos(rad) * midR + Math.sin(rad) * bx;
      const wz = Math.sin(rad) * midR - Math.cos(rad) * bx;
      addRotatedBoxCollider(wx, wz, 1.1, len + 0.4, Math.PI / 2 - rad);
    }
  };

  // 4 Cardinal Grand Stairways: Plains Ring (0.0m) <-> Wind Ring (7.0m)
  addRadialStairway(90, WIND_OUTER_RADIUS, PLAINS_INNER_RADIUS, TIER_2_Y, TIER_1_Y, 10.0, 18); // South Main Stairs
  addRadialStairway(0, WIND_OUTER_RADIUS, PLAINS_INNER_RADIUS, TIER_2_Y, TIER_1_Y, 7.6, 18); // East Stairs
  addRadialStairway(180, WIND_OUTER_RADIUS, PLAINS_INNER_RADIUS, TIER_2_Y, TIER_1_Y, 7.6, 18); // West Stairs
  addRadialStairway(-90, WIND_OUTER_RADIUS, PLAINS_INNER_RADIUS, TIER_2_Y, TIER_1_Y, 7.6, 18); // North Stairs

  // Sole Monumental Cloud Citadel Stairway (South Cloud Bridge: Wind 7.0m <-> Cloud Summit 15.0m; rear stairs removed!)
  addRadialStairway(90, CLOUD_RADIUS, WIND_INNER_RADIUS, TIER_3_Y, TIER_2_Y, 7.8, 20); // South Cloud Bridge Stairs

  // --- Bake Airtight Curved Cliff Retaining Wall & Outer Circular Curtain Wall Colliders ---
  const bakeRingColliders = (
    radius: number,
    stepDeg: number,
    boxHalfSize: number,
    openAnglesDeg: Array<[number, number]>
  ) => {
    for (let deg = -180; deg < 180; deg += stepDeg) {
      const isOpen = openAnglesDeg.some(([center, halfSpan]) => {
        let diff = deg - center;
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        return Math.abs(diff) < halfSpan;
      });
      if (isOpen) continue;
      const rad = (deg * Math.PI) / 180;
      addBoxCollider(Math.cos(rad) * radius, Math.sin(rad) * radius, boxHalfSize, boxHalfSize);
    }
  };

  // Cloud-to-Wind cliff colliders (r = 29.5m, open ONLY at South +90° Cloud Bridge!)
  bakeRingColliders(29.5, 5, 2.8, [
    [90, 15.5],
  ]);

  // Wind-to-Plains cliff colliders (r = 63.5m, open ONLY at South/East/West/North!)
  bakeRingColliders(63.5, 2.5, 2.85, [
    [90, 9.6],
    [0, 8.0],
    [180, 8.0],
    [-90, 8.0],
  ]);

  // Outer Circular Curtain Wall colliders (r = 93.2m, fully enclosing R <= 90.7m)
  bakeRingColliders(93.2, 2.0, 2.4, []);

  // =========================================================================
  // 4. Shared High-Poly Procedural Architectural Factories & Door Hook System
  // =========================================================================

  /**
   * Registers an interactive glowing entrance portal right outside a building's doorway.
   * Clicking selects it; pressing E within 3.8m opens the Interior Gateway Hook Modal
   * ready to swap into a full 3D interior scene (`interiorSceneId`).
   */
  const registerBuildingDoorHook = (opts: {
    id: string;
    buildingName: string;
    englishName: string;
    interiorSceneId: string;
    districtTier: BuildingDoorHook['districtTier'];
    category: BuildingDoorHook['category'];
    description: string;
    plannedFeatures: string[];
    x: number;
    z: number;
    yaw: number;
    quickAction?: BuildingDoorHook['quickAction'];
  }) => {
    const y = getGrandCityHeightAt(opts.x, opts.z);
    const doorPos = new THREE.Vector3(opts.x, y + 0.05, opts.z);
    const meshGroup = new THREE.Group();
    meshGroup.position.copy(doorPos);
    meshGroup.rotation.y = opts.yaw;
    meshGroup.userData.doorId = opts.id;

    // Glowing threshold doormat pad (clickable hit target!)
    const ringMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
      })
    );
    const groundRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.75, 1.08, 28)), ringMat);
    groundRing.rotation.x = -Math.PI / 2;
    groundRing.position.y = 0.08;
    groundRing.userData.doorId = opts.id;
    meshGroup.add(groundRing);

    const lockRing = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(1.18, 1.38, 32)),
      trackMat(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.92,
        })
      )
    );
    lockRing.rotation.x = -Math.PI / 2;
    lockRing.position.y = 0.1;
    lockRing.visible = false;
    meshGroup.add(lockRing);

    // Subtle floating golden doorway diamond marker + invisible generous raycast hitbox
    const sigil = new THREE.Mesh(
      trackGeo(new THREE.OctahedronGeometry(0.24, 0)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfde047,
          emissive: 0xf59e0b,
          emissiveIntensity: 1.3,
          roughness: 0.25,
        })
      )
    );
    sigil.position.y = 1.95;
    sigil.userData.doorId = opts.id;
    meshGroup.add(sigil);

    const hitVolume = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.3, 3.0, 1.8)),
      trackMat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false }))
    );
    hitVolume.position.y = 1.5;
    hitVolume.userData.doorId = opts.id;
    meshGroup.add(hitVolume);

    group.add(meshGroup);

    doorHooks.push({
      id: opts.id,
      buildingName: opts.buildingName,
      englishName: opts.englishName,
      interiorSceneId: opts.interiorSceneId,
      districtTier: opts.districtTier,
      category: opts.category,
      description: opts.description,
      plannedFeatures: opts.plannedFeatures,
      doorPos,
      interactRange: 4.0,
      implemented: false,
      quickAction: opts.quickAction,
      meshGroup,
      ringMat,
      lockRing,
    });
  };

  /**
   * Mathematically exact pitched gable roof prism (ExtrudeGeometry) — zero skew/clipping!
   */
  const createGableRoofGeo = (width: number, roofHeight: number, length: number): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(-width * 0.5, 0);
    shape.lineTo(0, roofHeight);
    shape.lineTo(width * 0.5, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
    geo.translate(0, 0, -length * 0.5);
    return trackGeo(geo);
  };

  /**
   * Curved Viking overturned longship hull (ExtrudeGeometry with quadratic arch cross-section).
   */
  const createLongshipHullGeo = (width: number, height: number, length: number): THREE.ExtrudeGeometry => {
    const shape = new THREE.Shape();
    shape.moveTo(-width * 0.5, 0);
    shape.quadraticCurveTo(-width * 0.44, height * 0.85, 0, height);
    shape.quadraticCurveTo(width * 0.44, height * 0.85, width * 0.5, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: length, curveSegments: 16, bevelEnabled: false });
    geo.translate(0, 0, -length * 0.5);
    return trackGeo(geo);
  };

  /**
   * Adds a warm flickering torch brazier or street lantern (budgeted PointLights for crisp 60fps!).
   */
  const addBrazier = (x: number, y: number, z: number, withLight = false, scale = 1.0) => {
    const b = new THREE.Group();
    b.position.set(x, y, z);
    const post = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18 * scale, 0.3 * scale, 1.35 * scale, 8)),
      mat.stoneDark
    );
    post.position.y = 0.675 * scale;
    post.castShadow = true;
    const bowl = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.42 * scale, 0.24 * scale, 0.32 * scale, 8)),
      mat.ironDark
    );
    bowl.position.y = 1.44 * scale;
    const flame = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.24 * scale, 0.6 * scale, 6)),
      trackMat(
        new THREE.MeshBasicMaterial({ color: 0xffaa33 })
      )
    );
    flame.position.y = 1.82 * scale;
    b.add(post, bowl, flame);

    if (withLight) {
      const light = new THREE.PointLight(0xffa94d, 10, 16, 1.5);
      light.position.y = 2.1 * scale;
      b.add(light);
      torches.push({ light, flame, baseIntensity: 10, phase: Math.random() * Math.PI * 2 });
    }
    group.add(b);
  };

  const addNordicPine = (x: number, z: number, scale = 1.0) => {
    const y = getGrandCityHeightAt(x, z);
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    const trunk = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18 * scale, 0.32 * scale, 1.9 * scale, 8)),
      mat.timberDark
    );
    trunk.position.y = 0.95 * scale;
    trunk.castShadow = true;
    tree.add(trunk);

    const tiers = [
      { r: 1.75, h: 2.3, y: 2.4, m: mat.pineLeaf },
      { r: 1.38, h: 2.1, y: 3.7, m: mat.pineLeafLight },
      { r: 0.95, h: 1.8, y: 4.9, m: mat.pineLeaf },
      { r: 0.52, h: 1.3, y: 5.9, m: mat.pineLeafLight },
    ];
    for (const t of tiers) {
      const cone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(t.r * scale, t.h * scale, 9)), t.m);
      cone.position.y = t.y * scale;
      cone.castShadow = true;
      tree.add(cone);
    }
    group.add(tree);
  };

  /**
   * High-poly sculpted Nordic half-timbered building factory:
   * - Stone foundation with 4 corner quoins
   * - Ground floor plaster + full oak timber framing
   * - Optional cantilevered 2nd-story jetty supported by oak corbel brackets
   * - Recessed glowing mullioned windows with side shutters & flower boxes
   * - Arched portico door + warm entrance lantern
   * - Exact ExtrudeGeometry roof + protruding roof dormer window + stepped stone chimney!
   */
  const buildDetailedNordicHouse = (opts: {
    x: number;
    z: number;
    yaw: number;
    w: number;
    d: number;
    h: number;
    twoStory?: boolean;
    roofMat?: THREE.Material;
    plasterMat?: THREE.Material;
    bannerColor?: THREE.Material;
    doorHook?: {
      id: string;
      buildingName: string;
      englishName: string;
      interiorSceneId: string;
      districtTier: BuildingDoorHook['districtTier'];
      category: BuildingDoorHook['category'];
      description: string;
      plannedFeatures: string[];
      quickAction?: BuildingDoorHook['quickAction'];
    };
  }) => {
    const y = getGrandCityHeightAt(opts.x, opts.z);
    const house = new THREE.Group();
    house.position.set(opts.x, y, opts.z);
    house.rotation.y = opts.yaw;

    const rMat = opts.roofMat ?? mat.roofWood;
    const pMat = opts.plasterMat ?? mat.plasterWarm;
    const isTwo = opts.twoStory ?? true;
    const plinthH = 0.95;

    // 1. Stone foundation plinth + 4 protruding corner quoins
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(opts.w + 0.36, plinthH, opts.d + 0.36)), mat.stoneDark);
    plinth.position.y = plinthH * 0.5;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    house.add(plinth);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const quoin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.55, plinthH + 0.14, 0.55)), mat.stoneLight);
        quoin.position.set(sx * (opts.w * 0.5 + 0.06), (plinthH + 0.14) * 0.5, sz * (opts.d * 0.5 + 0.06));
        house.add(quoin);
      }
    }

    // 2. Ground story walls + corner oak timbers
    const floor1H = isTwo ? opts.h * 0.52 : opts.h;
    const body1 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(opts.w, floor1H, opts.d)), pMat);
    body1.position.y = plinthH + floor1H * 0.5;
    body1.castShadow = true;
    body1.receiveShadow = true;
    house.add(body1);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, floor1H, 0.32)), mat.timberDark);
        post.position.set(sx * (opts.w * 0.5), plinthH + floor1H * 0.5, sz * (opts.d * 0.5));
        house.add(post);
      }
    }

    // 3. Cantilevered 2nd-story timber jetty + sculpted corbels
    let topWallY = plinthH + floor1H;
    let upperW = opts.w;
    let upperD = opts.d;
    if (isTwo) {
      const floor2H = opts.h * 0.48;
      upperW = opts.w + 0.68;
      upperD = opts.d + 0.68;

      const beltBeam = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(upperW + 0.12, 0.28, upperD + 0.12)),
        mat.timberDark
      );
      beltBeam.position.y = topWallY + 0.1;
      house.add(beltBeam);

      // Supporting wooden corbel brackets beneath the front & back overhangs
      const corbelCount = Math.max(3, Math.floor(opts.w / 2.2));
      for (let i = 0; i < corbelCount; i++) {
        const cx = -opts.w * 0.42 + (i / Math.max(1, corbelCount - 1)) * (opts.w * 0.84);
        for (const sz of [-1, 1]) {
          const corbel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.55, 0.48)), mat.timberDark);
          corbel.position.set(cx, topWallY - 0.18, sz * (opts.d * 0.5 + 0.15));
          house.add(corbel);
        }
      }

      const body2 = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(upperW, floor2H, upperD)), pMat);
      body2.position.y = topWallY + floor2H * 0.5;
      body2.castShadow = true;
      body2.receiveShadow = true;
      house.add(body2);

      // Vertical half-timber studs on 2nd story
      for (const sx of [-1, 0, 1]) {
        for (const sz of [-1, 1]) {
          const stud = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, floor2H, 0.24)), mat.timberDark);
          stud.position.set(sx * (upperW * 0.48), topWallY + floor2H * 0.5, sz * (upperD * 0.5));
          house.add(stud);
        }
      }
      topWallY += floor2H;
    }

    // 4. Exact pitched gable roof + ridge beam + roof dormer window + stepped chimney
    const roofH = Math.max(2.3, upperD * 0.52);
    const roof = new THREE.Mesh(createGableRoofGeo(upperD + 1.4, roofH, upperW + 1.25), rMat);
    roof.rotation.y = Math.PI / 2;
    roof.position.y = topWallY;
    roof.castShadow = true;
    roof.receiveShadow = true;
    house.add(roof);

    const ridge = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(upperW + 1.6, 0.28, 0.3)), mat.timberDark);
    ridge.position.y = topWallY + roofH + 0.05;
    house.add(ridge);

    // Decorative roof dormer window facing +Z front!
    const dormer = new THREE.Group();
    dormer.position.set(0, topWallY + roofH * 0.36, upperD * 0.28);
    const dBox = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.75, 1.35, 1.5)), pMat);
    const dRoof = new THREE.Mesh(createGableRoofGeo(2.2, 0.95, 1.8), rMat);
    dRoof.position.y = 0.68;
    const dPane = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 0.85, 0.14)), mat.windowGlow);
    dPane.position.set(0, 0.05, 0.74);
    dormer.add(dBox, dRoof, dPane);
    house.add(dormer);

    // Stepped stone chimney
    const chim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.15, roofH + 1.65, 1.15)),
      mat.stoneBuilding
    );
    chim.position.set(upperW * 0.3, topWallY + (roofH + 0.6) * 0.5, -upperD * 0.18);
    chim.castShadow = true;
    house.add(chim);

    // 5. Recessed glowing shuttered windows (front & sides)
    const addWindow = (wx: number, wy: number, wz: number, rotY = 0) => {
      const wg = new THREE.Group();
      wg.position.set(wx, wy, wz);
      wg.rotation.y = rotY;
      const frame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.22, 1.28, 0.16)), mat.timberDark);
      const glass = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.92, 0.98, 0.2)), mat.windowGlow);
      const mullV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 1.0, 0.23)), mat.timberDark);
      const mullH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.94, 0.08, 0.23)), mat.timberDark);
      const sill = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.42, 0.16, 0.34)), mat.stoneLight);
      sill.position.y = -0.66;
      // Side shutters
      for (const s of [-1, 1]) {
        const shut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.36, 1.16, 0.1)), mat.timberWarm);
        shut.position.set(s * 0.76, 0, 0.04);
        wg.add(shut);
      }
      wg.add(frame, glass, mullV, mullH, sill);
      house.add(wg);
    };

    const f1WinY = plinthH + floor1H * 0.52;
    addWindow(-opts.w * 0.29, f1WinY, opts.d * 0.5 + 0.04);
    addWindow(opts.w * 0.29, f1WinY, opts.d * 0.5 + 0.04);
    if (isTwo) {
      const f2WinY = plinthH + floor1H + opts.h * 0.24;
      addWindow(-upperW * 0.28, f2WinY, upperD * 0.5 + 0.04);
      addWindow(0, f2WinY, upperD * 0.5 + 0.04);
      addWindow(upperW * 0.28, f2WinY, upperD * 0.5 + 0.04);
    }
    addWindow(opts.w * 0.5 + 0.04, f1WinY, 0, Math.PI / 2);
    addWindow(-opts.w * 0.5 - 0.04, f1WinY, 0, -Math.PI / 2);

    // 6. Arched front timber-and-stone entrance portico (+Z face)
    const porch = new THREE.Group();
    porch.position.set(0, 0, opts.d * 0.5 + 0.45);
    const step = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 0.36, 1.35)), mat.stoneLight);
    step.position.y = 0.18;
    const doorSlab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.5, 2.35, 0.26)), mat.timberDark);
    doorSlab.position.set(0, 1.52, -0.35);
    const doorArch = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.76, 0.76, 0.32, 12)), mat.stoneLight);
    doorArch.rotation.x = Math.PI / 2;
    doorArch.position.set(0, 2.55, -0.32);
    const porchRoof = new THREE.Mesh(createGableRoofGeo(2.8, 0.95, 1.45), rMat);
    porchRoof.position.set(0, 2.85, 0.15);
    for (const sx of [-1.15, 1.15]) {
      const pCol = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 2.6, 0.24)), mat.timberDark);
      pCol.position.set(sx, 1.55, 0.55);
      porch.add(pCol);
    }
    porch.add(step, doorSlab, doorArch, porchRoof);
    house.add(porch);

    if (opts.bannerColor) {
      const ban = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 2.1, 0.08)), opts.bannerColor);
      ban.position.set(opts.w * 0.34, topWallY - 0.9, upperD * 0.5 + 0.12);
      house.add(ban);
    }

    group.add(house);
    addRotatedBoxCollider(opts.x, opts.z, opts.w + 0.6, opts.d + 0.9, opts.yaw);

    // Optional clickable enterable door hook right outside the front porch (+Z local)!
    if (opts.doorHook) {
      const distOut = opts.d * 0.5 + 2.05;
      const dx = opts.x + Math.sin(opts.yaw) * distOut;
      const dz = opts.z + Math.cos(opts.yaw) * distOut;
      registerBuildingDoorHook({
        ...opts.doorHook,
        x: dx,
        z: dz,
        yaw: opts.yaw,
      });
    }
  };

  // Initialize 8 Diverse Non-Enterable Background Architectural Archetypes
  const arch = createCityBuildingArchetypes({
    group,
    mat,
    trackGeo,
    getHeightAt: getGrandCityHeightAt,
    addRotatedBoxCollider,
    addBoxCollider,
    createGableRoofGeo,
    windmillBlades,
  });

  // =========================================================================
  // 5. TIER 3 — MONT-SAINT-MICHEL × GREEK TEMPLE PRONAOS DRAGONSREACH CITADEL
  //    (Occupies the entire R = 24.5m Cloud Summit with cascading 4-layer depth:
  //     Extended Greek Peristyle Pronaos -> Great Hall Nave -> Flying-Buttress Apse -> 57m Spire!)
  // =========================================================================
  const buildDragonsreachKeep = () => {
    const keep = new THREE.Group();
    keep.position.set(0, TIER_3_Y, -5.2);

    // 5A. 18 Monumental Gothic Buttress Ribs wrapping the full 8m Cloud Cliff wall (including the closed North cliff!)
    for (let i = 0; i < 18; i++) {
      const deg = i * 20;
      if (Math.abs(deg - 90) < 16) continue; // Only South Cloud Bridge stays open
      const rad = (deg * Math.PI) / 180;
      const rib = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(1.45, TIER_3_Y - TIER_2_Y + 1.8, 3.6)),
        mat.stoneBuilding
      );
      rib.position.set(
        Math.cos(rad) * (CLOUD_RADIUS + 0.6),
        TIER_2_Y + (TIER_3_Y - TIER_2_Y + 0.8) * 0.5,
        Math.sin(rad) * (CLOUD_RADIUS + 0.6)
      );
      rib.rotation.y = Math.PI / 2 - rad;
      rib.castShadow = true;
      group.add(rib);
    }

    // 4 Cantilevered Defensive Turrets perched over the Cloud Summit rim (Mont-Saint-Michel bastions!)
    for (const tDeg of [32, 148, -38, -142]) {
      const rad = (tDeg * Math.PI) / 180;
      const tx = Math.cos(rad) * (CLOUD_RADIUS - 0.5);
      const tz = Math.sin(rad) * (CLOUD_RADIUS - 0.5);
      const tur = new THREE.Group();
      tur.position.set(tx, TIER_3_Y, tz);
      const corbel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.6, 1.3, 4.2, 12)), mat.stoneDark);
      corbel.position.y = -2.0;
      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.5, 2.6, 8.2, 12)), mat.stoneBuilding);
      shaft.position.y = 4.1;
      shaft.castShadow = true;
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.15, 6.2, 12)), mat.roofConeRoyal);
      cap.position.y = 11.2;
      cap.castShadow = true;
      const fin = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.38, 8, 8)), mat.goldTrim);
      fin.position.y = 14.5;
      tur.add(corbel, shaft, cap, fin);
      group.add(tur);
      addBoxCollider(tx, tz, 2.6, 2.6);
    }

    // 5B. Massive Stepped Royal Acropolis Plinth & Great Hall Abbey Nave
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(28.0, 2.2, 17.5)), mat.stoneDark);
    plinth.position.set(0, 1.1, -1.2);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    keep.add(plinth);

    // Central Monumental Gothic-Nordic Great Hall Nave
    const nave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.2, 12.6, 18.0)), mat.stoneBuilding);
    nave.position.set(0, 2.2 + 6.3, -1.6);
    nave.castShadow = true;
    nave.receiveShadow = true;
    keep.add(nave);

    // Grand Steep Slate Abbey Nave Roof
    const naveRoof = new THREE.Mesh(createGableRoofGeo(17.4, 8.6, 19.2), mat.roofRoyal);
    naveRoof.position.set(0, 14.8, -1.6);
    naveRoof.castShadow = true;
    keep.add(naveRoof);

    // Cruciform Transept Wings extending East & West across the Summit Crown!
    const transept = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(30.5, 10.2, 8.4)), mat.stoneBuilding);
    transept.position.set(0, 2.2 + 5.1, -2.5);
    transept.castShadow = true;
    transept.receiveShadow = true;
    keep.add(transept);

    const transeptRoof = new THREE.Mesh(createGableRoofGeo(9.8, 6.2, 31.6), mat.roofSlate);
    transeptRoof.rotation.y = Math.PI / 2;
    transeptRoof.position.set(0, 12.4, -2.5);
    transeptRoof.castShadow = true;
    keep.add(transeptRoof);

    // 5C. Embracing East & West Royal Cloister Abbey Wings (set back gracefully to frame the Extended Greek Pronaos!)
    for (const sx of [-1, 1]) {
      const wing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.4, 8.4, 15.2)), mat.stoneBuilding);
      wing.position.set(sx * 12.8, 2.2 + 4.2, -0.2);
      wing.castShadow = true;
      wing.receiveShadow = true;
      keep.add(wing);

      const wingRoof = new THREE.Mesh(createGableRoofGeo(6.6, 4.4, 16.2), mat.roofRoyal);
      wingRoof.position.set(sx * 12.8, 10.6, -0.2);
      wingRoof.castShadow = true;
      keep.add(wingRoof);

      for (const lz of [-3.5, 0.0, 3.5, 6.0]) {
        const lancet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 3.6, 1.15)), mat.stainedGlass);
        lancet.position.set(sx * 10.05, 6.6, lz);
        keep.add(lancet);
      }

      // Flanking Front Cloister Belfry Towers framing the extended temple forehall!
      const fTow = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.75, 3.15, 16.0, 16)), mat.stoneLight);
      fTow.position.set(sx * 12.2, 8.0, 7.6);
      fTow.castShadow = true;
      const fCap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.55, 7.8, 16)), mat.roofConeRoyal);
      fCap.position.set(sx * 12.2, 19.9, 7.6);
      fCap.castShadow = true;
      const fFin = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.52, 0)), mat.goldTrim);
      fFin.position.set(sx * 12.2, 24.1, 7.6);
      keep.add(fTow, fCap, fFin);
    }

    // 5D. Iconic Mont-Saint-Michel Gothic Chevet Apse & 7 Double-Tier Flying Buttresses (-Z Rear!)
    const apseDrum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.8, 7.4, 13.8, 16)), mat.stoneLight);
    apseDrum.position.set(0, 6.9, -11.4);
    apseDrum.castShadow = true;
    const apseRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(7.3, 6.8, 16)), mat.roofConeRoyal);
    apseRoof.position.set(0, 17.2, -11.4);
    apseRoof.castShadow = true;
    keep.add(apseDrum, apseRoof);

    for (let i = 0; i < 7; i++) {
      const ang = -Math.PI * 0.85 + (i / 6) * Math.PI * 0.7;
      const bx = Math.cos(ang) * 9.4;
      const bz = -11.4 + Math.sin(ang) * 9.4;
      const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, 11.2, 1.35)), mat.stoneDark);
      pier.position.set(bx, 5.6, bz);
      pier.rotation.y = Math.PI / 2 - ang;
      const pinn = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.85, 3.2, 6)), mat.stoneLight);
      pinn.position.set(bx, 12.8, bz);
      for (const fy of [7.8, 11.2]) {
        const arch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.7, 0.75, 3.6)), mat.stoneLight);
        arch.position.set(Math.cos(ang) * 7.8, fy, -11.4 + Math.sin(ang) * 7.8);
        arch.rotation.y = Math.PI / 2 - ang;
        arch.rotation.x = 0.42;
        keep.add(arch);
      }
      keep.add(pier, pinn);
    }

    // 5E. SOARING MONT-SAINT-MICHEL ABBEY CROSSING TOWER & NEEDLE SPIRE (+48.5m above summit -> y = 63.5m!)
    const crossingBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.6, 12.5, 9.6)), mat.stoneLight);
    crossingBase.position.set(0, 18.8, -2.5);
    crossingBase.castShadow = true;
    keep.add(crossingBase);

    for (const px of [-4.6, 4.6]) {
      for (const pz of [-7.1, 2.1]) {
        const pShaft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 15.5, 1.4)), mat.stoneBuilding);
        pShaft.position.set(px, 21.0, pz);
        const pSpire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.05, 5.4, 6)), mat.roofConeRoyal);
        pSpire.position.set(px, 31.4, pz);
        const pGold = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.28, 8, 6)), mat.goldTrim);
        pGold.position.set(px, 34.3, pz);
        keep.add(pShaft, pSpire, pGold);
      }
    }

    for (const side of [-1, 1]) {
      const wFB = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 5.2, 0.3)), mat.stainedGlass);
      wFB.position.set(0, 21.0, -2.5 + side * 4.82);
      const wLR = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.3, 5.2, 4.4)), mat.stainedGlass);
      wLR.position.set(side * 4.82, 21.0, -2.5);
      keep.add(wFB, wLR);
    }

    const belfryDrum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.4, 4.1, 7.6, 8)), mat.stoneLight);
    belfryDrum.position.set(0, 28.4, -2.5);
    belfryDrum.castShadow = true;
    const goldCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.6, 0.28, 8, 24)), mat.goldTrim);
    goldCollar.rotation.x = Math.PI / 2;
    goldCollar.position.set(0, 32.0, -2.5);
    keep.add(belfryDrum, goldCollar);

    const needleSpire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.65, 13.5, 12)), mat.roofConeRoyal);
    needleSpire.position.set(0, 38.6, -2.5);
    needleSpire.castShadow = true;
    const crownRod = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.24, 3.8, 8)), mat.goldTrim);
    crownRod.position.set(0, 46.2, -2.5);
    const crownOrb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.1, 1)), mat.goldTrim);
    crownOrb.position.set(0, 48.4, -2.5);
    keep.add(needleSpire, crownRod, crownOrb);

    // 5F. GRAND EXTENDED GREEK-TEMPLE PERISTYLE PRONAOS (Deep 13m Cascading Colonnaded Forehall!)
    // Local Z spans +7.2m to +21.5m (World Z = +2.0m to +16.3m) — eliminates flat vertical front & oversized empty plaza!

    // 1) Stepped 6-tier Classical Marble Crepidoma & Broad Front Processional Staircase
    for (let s = 0; s < 6; s++) {
      const stepY = 0.18 + s * 0.36;
      const stepW = 15.6 - s * 0.42;
      const stepD = 14.6 - s * 0.56;
      const stepZ = 14.4 - s * 0.28;
      const crep = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(stepW, 0.38, stepD)),
        s % 2 === 0 ? mat.stoneLight : mat.stoneBuilding
      );
      crep.position.set(0, stepY, stepZ);
      crep.castShadow = true;
      crep.receiveShadow = true;
      keep.add(crep);
    }

    // Royal Crimson Processional Carpet ascending the Greek temple steps & colonnade floor!
    const carpet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 0.1, 13.2)), mat.crimson);
    carpet.position.set(0, 2.24, 13.4);
    keep.add(carpet);

    // 2) 14 Tall Fluted Greek Temple Columns (6-column hexastyle front + 4 deep along East & West flanks!)
    const addGreekColumn = (cx: number, cz: number, h = 7.4) => {
      const colGrp = new THREE.Group();
      colGrp.position.set(cx, 2.18, cz);
      const basePlinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.22, 0.36, 1.22)), mat.stoneDark);
      basePlinth.position.y = 0.18;
      const torusBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.52, 0.58, 0.28, 16)), mat.stoneLight);
      torusBase.position.y = 0.48;
      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.39, 0.48, h, 16)), mat.stoneLight);
      shaft.position.y = 0.62 + h * 0.5;
      shaft.castShadow = true;
      shaft.receiveShadow = true;
      const echinus = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.58, 0.4, 0.34, 16)), mat.goldTrim);
      echinus.position.y = 0.62 + h + 0.15;
      const abacus = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.28, 0.32, 1.28)), mat.stoneLight);
      abacus.position.y = 0.62 + h + 0.46;
      colGrp.add(basePlinth, torusBase, shaft, echinus, abacus);
      keep.add(colGrp);
    };

    // Front Hexastyle Row (6 columns across z = +18.8 -> World Z = +13.6!)
    for (const cx of [-5.8, -3.48, -1.16, 1.16, 3.48, 5.8]) {
      addGreekColumn(cx, 18.8, 7.4);
    }
    // Deep East & West Peristyle Flanking Rows (4 columns per side bridging back to Great Hall!)
    for (const cz of [15.9, 13.0, 10.1, 7.6]) {
      addGreekColumn(-5.8, cz, 7.4);
      addGreekColumn(5.8, cz, 7.4);
    }

    // 3) Deep Classical Entablature (Architrave + Gilded Frieze + Projecting Cornice)
    const entablatureY = 10.75;
    const architrave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13.6, 0.72, 13.0)), mat.stoneLight);
    architrave.position.set(0, entablatureY, 13.4);
    architrave.castShadow = true;
    const frieze = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(13.85, 0.46, 13.25)), mat.goldTrim);
    frieze.position.set(0, entablatureY + 0.56, 13.4);
    const cornice = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.6, 0.42, 14.0)), mat.stoneLight);
    cornice.position.set(0, entablatureY + 1.0, 13.4);
    cornice.castShadow = true;
    keep.add(architrave, frieze, cornice);

    // 4) Iconic Deep Overhanging Greek Pediment Roof with Recessed Gilded Sunburst Tympanum!
    const pronaosRoof = new THREE.Mesh(createGableRoofGeo(14.8, 4.3, 13.8), mat.roofRoyal);
    pronaosRoof.position.set(0, entablatureY + 1.2, 13.4);
    pronaosRoof.castShadow = true;
    keep.add(pronaosRoof);

    // Sculpted recessed cream marble tympanum & gilded sun emblem on the front pediment triangle
    const tympanumShape = new THREE.Shape();
    tympanumShape.moveTo(-6.2, 0);
    tympanumShape.lineTo(0, 3.55);
    tympanumShape.lineTo(6.2, 0);
    tympanumShape.closePath();
    const tympanum = new THREE.Mesh(
      trackGeo(new THREE.ExtrudeGeometry(tympanumShape, { depth: 0.25, bevelEnabled: false })),
      mat.plasterWarm
    );
    tympanum.position.set(0, entablatureY + 1.32, 20.12);
    const sunEmblem = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.95, 1)), mat.goldTrim);
    sunEmblem.scale.set(1.2, 1.2, 0.35);
    sunEmblem.position.set(0, entablatureY + 2.65, 20.42);
    const apexAcroterion = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.62, 0)), mat.goldTrim);
    apexAcroterion.position.set(0, entablatureY + 5.75, 20.1);
    keep.add(tympanum, sunEmblem, apexAcroterion);

    // 5) Stepped Upper Middle-Hall Rose Window & Recessed Royal Double Doors inside the Shaded Pronaos!
    const roseRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.15, 0.26, 8, 24)), mat.goldTrim);
    roseRim.position.set(0, 16.8, 7.45);
    const roseGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(2.05, 20)), mat.stainedGlass);
    roseGlass.position.set(0, 16.8, 7.42);
    keep.add(roseRim, roseGlass);

    const mainDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.9, 5.6, 0.48)), mat.timberDark);
    mainDoor.position.set(0, 4.9, 7.42);
    const doorGoldArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.0, 0.24, 8, 20, Math.PI)), mat.goldTrim);
    doorGoldArch.position.set(0, 7.5, 7.52);
    keep.add(mainDoor, doorGoldArch);

    // Royal Crimson & Gold Standards hanging between the inner & outer portico flanks
    for (const bx of [-6.9, 6.9]) {
      const ban = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.45, 5.0, 0.14)), mat.crimson);
      ban.position.set(bx, 7.4, 18.85);
      const trim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.52, 0.26, 0.16)), mat.goldTrim);
      trim.position.set(bx, 4.95, 18.86);
      keep.add(ban, trim);
    }

    // Twin flaming temple pedestal braziers framing the front Greek staircase!
    addBrazier(-8.2, TIER_3_Y, 16.6, true, 1.2);
    addBrazier(8.2, TIER_3_Y, 16.6, true, 1.2);

    group.add(keep);

    // Tight colliders around the palace + extended Greek pronaos footprint (World Z = -17..+16.5!)
    addBoxCollider(0, -6.5, 15.6, 10.6); // Main Keep + Transept + Apse
    addBoxCollider(-12.4, 0.5, 3.6, 4.6); // West Cloister Wing
    addBoxCollider(12.4, 0.5, 3.6, 4.6); // East Cloister Wing
    addBoxCollider(0, 9.2, 7.9, 7.3); // Extended Greek Temple Pronaos & Stepped Crepidoma (World Z = +1.9..+16.5)

    // Dragonsreach Keep Enterable Door Hook right at the grand front threshold of the Greek temple steps!
    registerBuildingDoorHook({
      id: 'door_dragonsreach',
      buildingName: '龙临堡大殿',
      englishName: 'Dragonsreach Temple-Keep',
      interiorSceneId: 'interior_dragonsreach_hall',
      districtTier: '云区',
      category: '宫殿',
      description: '以希腊列柱神庙延伸前厅衔接圣米歇尔山冲天穹顶的云巅王宫，踏上六阶大理石台即可步入领主王座厅。',
      plannedFeatures: ['领主巴尔古夫主线王座厅', '御前法师附魔与法术实验室', '全城沙盘战略地图与赏金悬赏板'],
      x: 0,
      z: 18.0,
      yaw: 0,
      quickAction: 'stats',
    });
  };
  buildDragonsreachKeep();

  // 4 Cascading Cliffside Waterfalls with sculpted stone spouts, multi-layer water streams & splash foam!
  const foamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf0f9ff,
      emissive: 0xbae6fd,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    })
  );
  for (const wfDeg of [45, 135, -45, -135]) {
    const rad = (wfDeg * Math.PI) / 180;
    const wfGrp = new THREE.Group();
    wfGrp.rotation.y = Math.PI / 2 - rad;

    const spout = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 0.7, 2.6)), mat.stoneLight);
    spout.position.set(0, TIER_3_Y - 0.15, CLOUD_RADIUS + 0.6);
    wfGrp.add(spout);

    const dropH = TIER_3_Y - TIER_2_Y;
    const sheet = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.7, dropH + 0.3, 0.6)), mat.waterfall);
    sheet.position.set(0, TIER_2_Y + dropH * 0.5, CLOUD_RADIUS + 1.85);
    sheet.rotation.x = -0.18;
    const foamCore = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.15, dropH + 0.2, 0.68)), foamMat);
    foamCore.position.set(0, TIER_2_Y + dropH * 0.5, CLOUD_RADIUS + 1.94);
    foamCore.rotation.x = -0.18;
    wfGrp.add(sheet, foamCore);
    waterMeshes.push(sheet);

    const basinRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(3.2, 0.42, 10, 24)), mat.stoneLight);
    basinRim.rotation.x = Math.PI / 2;
    basinRim.position.set(0, TIER_2_Y + 0.42, CLOUD_RADIUS + 5.1);
    const basinFloor = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(3.1, 20)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.9 }))
    );
    basinFloor.rotation.x = -Math.PI / 2;
    basinFloor.position.set(0, TIER_2_Y + 0.16, CLOUD_RADIUS + 5.1);
    const basinWater = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(3.05, 20)), mat.water);
    basinWater.rotation.x = -Math.PI / 2;
    basinWater.position.set(0, TIER_2_Y + 0.44, CLOUD_RADIUS + 5.1);
    const splashRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.25, 0.26, 8, 16)), foamMat);
    splashRing.rotation.x = Math.PI / 2;
    splashRing.position.set(0, TIER_2_Y + 0.52, CLOUD_RADIUS + 3.15);
    wfGrp.add(basinRim, basinFloor, basinWater, splashRing);
    waterMeshes.push(basinWater);
    group.add(wfGrp);
  }

  // Expedition Dungeon Portal (Cloud Citadel East Terrace beside Greek Temple Pronaos)
  const portalPos = new THREE.Vector3(12.0, TIER_3_Y, 14.5);
  const portalGrp = new THREE.Group();
  portalGrp.position.copy(portalPos);
  const pBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.2, 2.6, 0.5, 20)), mat.stoneDark);
  pBase.position.y = 0.25;
  const pArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.9, 0.26, 12, 28, Math.PI)), mat.stoneLight);
  pArch.position.y = 2.0;
  const pSwirl = new THREE.Mesh(
    trackGeo(new THREE.TorusGeometry(1.48, 0.14, 10, 28)),
    mat.arcaneGlow
  );
  pSwirl.position.y = 2.15;
  portalRing = pSwirl;
  portalGrp.add(pBase, pArch, pSwirl);
  group.add(portalGrp);
  addBoxCollider(portalPos.x, portalPos.z, 2.1, 2.1);

  // Royal Treasury Chest (Cloud Citadel West Terrace beside Greek Temple Pronaos)
  const chestPos = new THREE.Vector3(-12.0, TIER_3_Y + 0.05, 14.5);
  const chestRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.35,
    })
  );
  const chestRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(1.1, 1.32, 28)), chestRingMat);
  chestRing.rotation.x = -Math.PI / 2;
  chestRing.position.set(chestPos.x, TIER_3_Y + 0.09, chestPos.z);
  group.add(chestRing);

  const chestLockRing = new THREE.Mesh(
    trackGeo(new THREE.RingGeometry(1.42, 1.62, 32)),
    trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    )
  );
  chestLockRing.rotation.x = -Math.PI / 2;
  chestLockRing.position.set(chestPos.x, TIER_3_Y + 0.11, chestPos.z);
  chestLockRing.visible = false;
  group.add(chestLockRing);

  // =========================================================================
  // 6. TIER 2 — WIND DISTRICT 360° CONCENTRIC RING LANDMARKS
  // =========================================================================

  // --- 6A. South (+90°): Gildergreen Sacred Tree Plaza (r = 46.5m) ---
  const buildGildergreenPlaza = () => {
    const gz = 46.5;
    const gGrp = new THREE.Group();
    gGrp.position.set(0, TIER_2_Y, gz);

    // Circular marble coping & sunken deep-blue reflecting pool
    const outerRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(6.1, 0.45, 10, 44)), mat.stoneLight);
    outerRim.rotation.x = Math.PI / 2;
    outerRim.position.y = 0.42;
    gGrp.add(outerRim);

    const poolFloor = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(6.0, 40)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.9 }))
    );
    poolFloor.rotation.x = -Math.PI / 2;
    poolFloor.position.y = 0.14;
    gGrp.add(poolFloor);

    const poolWater = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(5.95, 40)), mat.water);
    poolWater.rotation.x = -Math.PI / 2;
    poolWater.position.y = 0.38;
    gGrp.add(poolWater);
    waterMeshes.push(poolWater);

    // Central raised island & towering 18.5m Ancient Botanical Skyrim Gildergreen Sacred Tree!
    const island = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.65, 3.15, 1.35, 20)), mat.stoneLight);
    island.position.y = 0.68;
    gGrp.add(island);

    // Massive tapering ancient bark trunk + 6 buttress roots gripping the marble island
    const lowerTrunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.05, 1.75, 5.2, 12)), mat.timberDark);
    lowerTrunk.position.y = 3.5;
    lowerTrunk.castShadow = true;
    const upperTrunk = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.65, 1.08, 5.0, 10)), mat.timberDark);
    upperTrunk.position.set(0.18, 8.2, -0.1);
    upperTrunk.rotation.z = -0.06;
    upperTrunk.castShadow = true;
    gGrp.add(lowerTrunk, upperTrunk);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const root = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.56, 2.8, 7)), mat.timberDark);
      root.position.set(Math.cos(a) * 1.45, 1.5, Math.sin(a) * 1.45);
      root.rotation.z = Math.cos(a) * 0.62;
      root.rotation.x = -Math.sin(a) * 0.62;
      gGrp.add(root);
    }

    // 7 Sweeping gnarled primary limbs + 14 secondary branches reaching up to 14m tall!
    const branchTips: Array<[number, number, number, number]> = [
      [0, 15.8, 0, 4.4],
      [0, 17.4, 0, 3.3],
    ];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.25;
      const reach = 3.8 + (i % 2) * 1.1;
      const baseH = 7.4 + (i % 3) * 1.1;
      const limb = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.22, 0.48, 5.8, 8)), mat.timberDark);
      limb.position.set(Math.cos(a) * (reach * 0.52), baseH + 1.5, Math.sin(a) * (reach * 0.52));
      limb.rotation.z = -Math.cos(a) * 0.78;
      limb.rotation.x = Math.sin(a) * 0.78;
      limb.castShadow = true;
      gGrp.add(limb);

      const tipX = Math.cos(a) * (reach + 1.5);
      const tipY = baseH + 3.4;
      const tipZ = Math.sin(a) * (reach + 1.5);
      branchTips.push([tipX, tipY, tipZ, 3.4]);

      // Secondary upper fork
      const a2 = a + 0.34;
      const subLimb = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.26, 3.8, 7)), mat.timberDark);
      subLimb.position.set(Math.cos(a2) * (reach * 0.68), baseH + 3.6, Math.sin(a2) * (reach * 0.68));
      subLimb.rotation.z = -Math.cos(a2) * 0.52;
      subLimb.rotation.x = Math.sin(a2) * 0.52;
      gGrp.add(subLimb);
      branchTips.push([Math.cos(a2) * (reach * 0.85), baseH + 5.2, Math.sin(a2) * (reach * 0.85), 3.1]);
    }

    // Procedural high-resolution alpha-cutout botanical leaf-and-blossom frond card texture!
    const createFoliageCardMat = (palette: [string, string, string]) => {
      const cv = document.createElement('canvas');
      cv.width = 256;
      cv.height = 256;
      const ctx = cv.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, 256, 256);
        // Fine dark woody twigs radiating inside the leaf card
        ctx.strokeStyle = '#3b2416';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(128, 240);
        ctx.lineTo(128, 42);
        ctx.moveTo(128, 175);
        ctx.lineTo(54, 96);
        ctx.moveTo(128, 165);
        ctx.lineTo(202, 88);
        ctx.moveTo(128, 118);
        ctx.lineTo(74, 58);
        ctx.moveTo(128, 112);
        ctx.lineTo(186, 56);
        ctx.stroke();

        // Crisp individual layered botanical leaves & sakura-gold blossoms (zero cotton-candy blobs!)
        for (let k = 0; k < 135; k++) {
          const ang = (k * 2.39996) % (Math.PI * 2);
          const dist = Math.sqrt(k / 135) * 102;
          const lx = 128 + Math.cos(ang) * dist;
          const ly = 122 + Math.sin(ang) * dist * 0.88;
          ctx.save();
          ctx.translate(lx, ly);
          ctx.rotate(ang + (k % 5) * 0.4);
          ctx.fillStyle = palette[k % 3];
          ctx.beginPath();
          ctx.ellipse(0, 0, 11 + (k % 5), 5.5 + (k % 3), 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return trackMat(
        new THREE.MeshStandardMaterial({
          map: tex,
          alphaTest: 0.42,
          side: THREE.DoubleSide,
          roughness: 0.78,
          metalness: 0.02,
        })
      );
    };

    const foliageMats = [
      createFoliageCardMat(['#d9778c', '#f2b8c6', '#a8556a']), // Rich sakura crimson-rose
      createFoliageCardMat(['#d49b38', '#e8c468', '#b57b24']), // Sunlit autumn Gildergreen gold
      createFoliageCardMat(['#4e7a48', '#d98a9c', '#c99c4a']), // Deep sage-blossom natural foliage
    ];
    const cardGeo = trackGeo(new THREE.PlaneGeometry(1, 1));

    // Populate 6 intersecting crossed foliage cards around every branch tip (~96 natural leafy fronds!)
    branchTips.forEach(([bx, by, bz, sz], bIdx) => {
      for (let c = 0; c < 6; c++) {
        const fMat = foliageMats[(bIdx + c) % foliageMats.length];
        const card = new THREE.Mesh(cardGeo, fMat);
        const ca = (c / 6) * Math.PI * 2 + bIdx * 0.7;
        card.position.set(
          bx + Math.cos(ca) * (sz * 0.24),
          by + ((c % 3) - 1) * (sz * 0.16),
          bz + Math.sin(ca) * (sz * 0.24)
        );
        card.scale.set(sz * 1.15, sz * 0.92, 1);
        card.rotation.set(
          (c % 2 === 0 ? 0.32 : -0.28) + (bIdx % 3) * 0.08,
          ca,
          ((c % 3) - 1) * 0.22
        );
        card.castShadow = true;
        gGrp.add(card);
      }
    });

    // 6 graceful marble colonnade pillars framing the East & West arcs of the pool
    for (const deg of [-35, 0, 35, 145, 180, 215]) {
      const a = (deg * Math.PI) / 180;
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 4.4, 12)), mat.stoneLight);
      col.position.set(Math.cos(a) * 6.55, 2.2, Math.sin(a) * 6.55);
      col.castShadow = true;
      gGrp.add(col);
    }

    // Drifting golden & cherry blossom particles floating down from the 18m Sacred Tree!
    const pCount = 150;
    const pArr = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = 1.5 + Math.random() * 7.2;
      pArr[i * 3] = Math.cos(a) * rr;
      pArr[i * 3 + 1] = 1.8 + Math.random() * 14.5;
      pArr[i * 3 + 2] = Math.sin(a) * rr;
    }
    const pGeo = trackGeo(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pArr, 3));
    blossomPoints = new THREE.Points(
      pGeo,
      trackMat(
        new THREE.PointsMaterial({
          color: 0xfbcfe8,
          size: 0.24,
          transparent: true,
          opacity: 0.88,
          depthWrite: false,
        })
      )
    );
    gGrp.add(blossomPoints);

    group.add(gGrp);
    addBoxCollider(0, gz, 6.2, 6.2);

    registerBuildingDoorHook({
      id: 'door_gildergreen',
      buildingName: '镀金圣树祈愿坛',
      englishName: 'Gildergreen Sacred Shrine',
      interiorSceneId: 'interior_gildergreen_sanctum',
      districtTier: '风区',
      category: '圣殿',
      description: '白漫城灵魂所系的古老圣树，在花雨之下向风之女神祈祷可获得庇佑与治愈。',
      plannedFeatures: ['圣树祝福（限时全属性加成）', '季节花雨与生态恢复支线任务', '树根秘境副本入口'],
      x: 0,
      z: gz + 7.4,
      yaw: 0,
      quickAction: 'stats',
    });
  };
  buildGildergreenPlaza();

  // Helper to place Wind Ring radial buildings cleanly facing INWARD toward (0,0)
  const windSlotPos = (deg: number, r = 51.2) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * r;
    const z = Math.sin(rad) * r;
    const yaw = Math.atan2(-x, -z); // Local +Z faces straight inward toward the Citadel!
    return { x, z, yaw, rad };
  };

  // --- 6B. East-Northeast (-22°): Jorrvaskr Viking Longship Guildhall ---
  const buildJorrvaskr = () => {
    const { x, z, yaw } = windSlotPos(-22, 51.0);
    const jGrp = new THREE.Group();
    jGrp.position.set(x, TIER_2_Y, z);
    jGrp.rotation.y = yaw;

    // Elevated carved granite terrace foundation
    const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(15.2, 1.3, 9.8)), mat.stoneDark);
    plinth.position.y = 0.65;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    jGrp.add(plinth);

    // Exact extruded parabolic overturned Viking Longship Hull (length 14.5m along local X!)
    const hull = new THREE.Mesh(createLongshipHullGeo(8.8, 6.4, 14.2), mat.roofWood);
    hull.rotation.y = Math.PI / 2;
    hull.position.y = 1.25;
    hull.castShadow = true;
    hull.receiveShadow = true;
    jGrp.add(hull);

    // 9 sculpted external oak hull ribs arching over the longship
    for (let i = 0; i < 9; i++) {
      const rx = -6.4 + (i / 8) * 12.8;
      const rib = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(4.45, 0.2, 8, 20, Math.PI)), mat.timberDark);
      rib.rotation.y = Math.PI / 2;
      rib.scale.set(1.0, 1.44, 1.0);
      rib.position.set(rx, 1.25, 0);
      jGrp.add(rib);
    }

    // Carved Norse Dragon Prow & Curled Tail Stern rising from both ends!
    for (const sx of [-1, 1]) {
      const prow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.85, 3.8, 0.95)), mat.timberDark);
      prow.position.set(sx * 7.6, 8.1, 0);
      prow.rotation.z = -sx * 0.32;
      const head = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.62, 1.7, 6)), mat.goldTrim);
      head.position.set(sx * 8.1, 9.9, 0);
      head.rotation.z = -sx * 0.95;
      jGrp.add(prow, head);
    }

    // 8 painted round Nordic shields lining the inward facade
    const shieldMats = [mat.crimson, mat.royalBlue, mat.amberCloth, mat.emeraldCloth];
    for (let i = 0; i < 6; i++) {
      const sx = -5.0 + i * 2.0;
      if (Math.abs(sx) < 1.8) continue;
      const sh = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 14)),
        shieldMats[i % shieldMats.length]
      );
      sh.rotation.x = Math.PI / 2;
      sh.position.set(sx, 2.7, 4.42);
      const boss = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 8, 8)), mat.goldTrim);
      boss.position.set(sx, 2.7, 4.52);
      jGrp.add(sh, boss);
    }

    // Glowing Mead-Hall Front Archway (+Z inward)
    const porch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 3.6, 1.8)), mat.stoneBuilding);
    porch.position.set(0, 2.8, 4.35);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 2.7, 0.3)), mat.timberDark);
    door.position.set(0, 2.35, 5.22);
    const doorGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.4, 0.35, 0.35)), mat.windowGlow);
    doorGlow.position.set(0, 3.85, 5.22);
    jGrp.add(porch, door, doorGlow);

    group.add(jGrp);
    addRotatedBoxCollider(x, z, 15.2, 9.8, yaw);

    const doorDist = 6.5;
    registerBuildingDoorHook({
      id: 'door_jorrvaskr',
      buildingName: '勇士工会「英灵长船大厅」',
      englishName: 'Jorrvaskr Mead Hall',
      interiorSceneId: 'interior_jorrvaskr_hall',
      districtTier: '风区',
      category: '工会',
      description: '以远古战船倒扣构筑的战友团大本营，大厅篝火长明，汇聚骑士、野蛮人与角斗士导师。',
      plannedFeatures: ['骑士 / 野蛮人 / 圣骑士进阶训练厅', '战友团狩猎委托与首领讨伐任务', '地下居住区与武器陈列廊'],
      x: x + Math.sin(yaw) * doorDist,
      z: z + Math.cos(yaw) * doorDist,
      yaw,
      quickAction: 'arena',
    });
  };
  buildJorrvaskr();

  // --- 6C. East-Southeast (+22°): Skyforge Sparring Arena (open combat pit!) ---
  const arenaPos = windSlotPos(22, 48.2);
  const arenaCenter = new THREE.Vector3(arenaPos.x, TIER_2_Y, arenaPos.z);
  const buildSkyforgeArena = () => {
    const aGrp = new THREE.Group();
    aGrp.position.copy(arenaCenter);
    aGrp.rotation.y = arenaPos.yaw;

    // Circular sandy combat pit (100% open & flat for clean 5-enemy + summon battles!)
    const pit = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(7.2, 36)), mat.arenaSand);
    pit.rotation.x = -Math.PI / 2;
    pit.position.y = 0.095;
    pit.receiveShadow = true;
    aGrp.add(pit);

    const stoneRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(7.1, 8.1, 36)), mat.stoneLight);
    stoneRing.rotation.x = -Math.PI / 2;
    stoneRing.position.y = 0.105;
    aGrp.add(stoneRing);

    // Blazing Skyforge Eagle Monument perched on the outer rim (-Z away from center)
    const forgeBase = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 1.8, 2.6)), mat.stoneDark);
    forgeBase.position.set(0, 0.9, -7.8);
    const forgeFire = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(0.95, 1.6, 7)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xf97316 }))
    );
    forgeFire.position.set(0, 2.45, -7.8);
    const eagleArch = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.4, 0.34, 8, 18, Math.PI)), mat.stoneLight);
    eagleArch.position.set(0, 2.2, -8.3);
    aGrp.add(forgeBase, forgeFire, eagleArch);

    // 4 Corner Arena Torch Pillars
    for (const deg of [45, 135, 225, 315]) {
      const a = (deg * Math.PI) / 180;
      const bx = arenaCenter.x + Math.cos(a) * 7.8;
      const bz = arenaCenter.z + Math.sin(a) * 7.8;
      addBrazier(bx, TIER_2_Y, bz, deg === 45 || deg === 225, 1.05);
    }

    group.add(aGrp);
  };
  buildSkyforgeArena();

  // --- 6D. West-Northwest (-158°): Royal Arcane Academy Observatory ---
  const buildArcaneAcademy = () => {
    const { x, z, yaw } = windSlotPos(-158, 51.2);
    const acGrp = new THREE.Group();
    acGrp.position.set(x, TIER_2_Y, z);
    acGrp.rotation.y = yaw;

    // 24-segment fluted marble rotunda base + encircling upper colonnade
    const rotunda = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5.6, 6.1, 8.6, 24)), mat.stoneLight);
    rotunda.position.y = 4.3;
    rotunda.castShadow = true;
    rotunda.receiveShadow = true;
    acGrp.add(rotunda);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 8.4, 10)), mat.stoneBuilding);
      col.position.set(Math.cos(a) * 5.85, 4.3, Math.sin(a) * 5.85);
      acGrp.add(col);
    }

    // Domed slate observatory roof with golden astronomical ribs
    const dome = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(5.9, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      mat.roofConeRoyal
    );
    dome.position.y = 8.5;
    dome.castShadow = true;
    acGrp.add(dome);

    const goldRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(5.95, 0.22, 8, 32)), mat.goldTrim);
    goldRing.rotation.x = Math.PI / 2;
    goldRing.position.y = 8.55;
    acGrp.add(goldRing);

    // Twin Flanking Star-Spires
    for (const sx of [-6.4, 6.4]) {
      const sp = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.55, 1.85, 12.2, 12)), mat.stoneBuilding);
      sp.position.set(sx, 6.1, -0.8);
      sp.castShadow = true;
      const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(2.15, 4.6, 12)), mat.roofConeRoyal);
      cap.position.set(sx, 14.4, -0.8);
      acGrp.add(sp, cap);
    }

    // Levitating Arcane Crystal + Dual Counter-Rotating Golden Armillary Rings!
    const crys = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(1.45, 0)), mat.arcaneGlow);
    crys.position.set(0, 17.6, 0);
    crystalMesh = crys;
    acGrp.add(crys);

    const ring1 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.6, 0.14, 10, 32)), mat.goldTrim);
    ring1.position.set(0, 17.6, 0);
    ring1.rotation.x = 0.7;
    armillaryOuter = ring1;
    acGrp.add(ring1);

    const ring2 = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(2.05, 0.11, 10, 28)), mat.arcaneGlow);
    ring2.position.set(0, 17.6, 0);
    ring2.rotation.y = 0.8;
    armillaryInner = ring2;
    acGrp.add(ring2);

    // Arched Academy Entrance (+Z inward)
    const portal = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.8, 4.2, 2.2)), mat.stoneLight);
    portal.position.set(0, 2.1, 5.4);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.0, 3.1, 0.3)), mat.arcaneGlow);
    door.position.set(0, 1.8, 6.48);
    acGrp.add(portal, door);

    group.add(acGrp);
    addRotatedBoxCollider(x, z, 15.0, 11.8, yaw);

    const dOut = 7.4;
    registerBuildingDoorHook({
      id: 'door_arcane_academy',
      buildingName: '皇家奥术学院',
      englishName: 'Royal Arcane Academy',
      interiorSceneId: 'interior_arcane_academy',
      districtTier: '风区',
      category: '学院',
      description: '悬浮星轨穹顶之下的魔法圣地，汇聚奥术法师、魔剑士与女巫学派的典籍与符文实验台。',
      plannedFeatures: ['法师 / 魔剑士 / 女巫奥术导师大厅', '元素附魔台与魔杖铸造室', '星象穹顶传送阵枢纽'],
      x: x + Math.sin(yaw) * dOut,
      z: z + Math.cos(yaw) * dOut,
      yaw,
      quickAction: 'skills',
    });
  };
  buildArcaneAcademy();

  // --- 6E. Southwest (+126°): Temple of Light Cathedral (Cruciform + Flying Buttresses + Rose Window) ---
  const buildCathedral = () => {
    const { x, z, yaw } = windSlotPos(126, 51.5);
    const cGrp = new THREE.Group();
    cGrp.position.set(x, TIER_2_Y, z);
    cGrp.rotation.y = yaw;

    // Cruciform Nave + Transept
    const nave = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(9.2, 8.6, 13.4)), mat.stoneLight);
    nave.position.y = 4.3;
    nave.castShadow = true;
    nave.receiveShadow = true;
    cGrp.add(nave);

    const transept = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.8, 7.6, 5.4)), mat.stoneBuilding);
    transept.position.set(0, 3.8, -0.8);
    transept.castShadow = true;
    cGrp.add(transept);

    const naveRoof = new THREE.Mesh(createGableRoofGeo(10.4, 4.8, 14.2), mat.roofSlate);
    naveRoof.position.y = 8.6;
    naveRoof.castShadow = true;
    cGrp.add(naveRoof);

    const tranRoof = new THREE.Mesh(createGableRoofGeo(6.4, 3.6, 15.6), mat.roofSlate);
    tranRoof.rotation.y = Math.PI / 2;
    tranRoof.position.set(0, 7.6, -0.8);
    cGrp.add(tranRoof);

    // 6 Angled Flying Buttresses bracing the nave walls!
    for (const sx of [-1, 1]) {
      for (const bz of [-4.6, 2.2, 4.6]) {
        const pier = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.1, 6.2, 1.1)), mat.stoneDark);
        pier.position.set(sx * 6.0, 3.1, bz);
        const strut = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 0.55, 0.65)), mat.stoneLight);
        strut.position.set(sx * 5.2, 5.8, bz);
        strut.rotation.z = sx * 0.45;
        cGrp.add(pier, strut);
      }
    }

    // Tall Gilded Bell Tower rising above the apse (-Z)
    const belfry = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.4, 15.6, 4.4)), mat.stoneLight);
    belfry.position.set(0, 7.8, -5.0);
    belfry.castShadow = true;
    const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.4, 7.6, 8)), mat.roofConeRoyal);
    spire.position.set(0, 19.3, -5.0);
    const crossV = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.32, 2.2, 0.32)), mat.goldTrim);
    crossV.position.set(0, 24.0, -5.0);
    const crossH = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.3, 0.28, 0.28)), mat.goldTrim);
    crossH.position.set(0, 24.3, -5.0);
    cGrp.add(belfry, spire, crossV, crossH);

    // Glowing Circular Rose Window + Gilded Portal (+Z inward!)
    const roseRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.65, 0.22, 8, 24)), mat.goldTrim);
    roseRim.position.set(0, 6.6, 6.75);
    const roseGlass = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.58, 20)), mat.stainedGlass);
    roseGlass.position.set(0, 6.6, 6.73);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 3.9, 0.35)), mat.timberDark);
    door.position.set(0, 2.0, 6.72);
    cGrp.add(roseRim, roseGlass, door);

    group.add(cGrp);
    addRotatedBoxCollider(x, z, 14.5, 13.6, yaw);

    const dOut = 8.1;
    registerBuildingDoorHook({
      id: 'door_cathedral',
      buildingName: '圣光大教堂',
      englishName: 'Cathedral of Light',
      interiorSceneId: 'interior_cathedral_nave',
      districtTier: '风区',
      category: '圣殿',
      description: '彩绘玫瑰窗与飞扶壁撑起的庄严圣殿，为旅人治愈伤痛并传授圣骑士神圣法术。',
      plannedFeatures: ['圣光祝福与免费生命回复祭坛', '圣骑士职业导师与净化卷轴贩售', '地下英灵墓室入口'],
      x: x + Math.sin(yaw) * dOut,
      z: z + Math.cos(yaw) * dOut,
      yaw,
      quickAction: 'skills',
    });
  };
  buildCathedral();

  // --- 6F. Southeast (+56°): Bards' College & Tiered Stone Amphitheater ---
  const buildBardsCollege = () => {
    const { x, z, yaw } = windSlotPos(56, 51.8);
    buildDetailedNordicHouse({
      x,
      z,
      yaw,
      w: 11.4,
      d: 7.8,
      h: 5.8,
      twoStory: true,
      roofMat: mat.roofTerracotta,
      plasterMat: mat.plasterWarm,
      bannerColor: mat.amberCloth,
      doorHook: {
        id: 'door_bards_college',
        buildingName: '吟游诗人学院',
        englishName: "Bards' College",
        interiorSceneId: 'interior_bards_college',
        districtTier: '风区',
        category: '学院',
        description: '白漫城最富活力的乐律学府，门前设有三阶环形露天石剧场，常年传出竖琴与颂歌。',
        plannedFeatures: ['吟游诗人职业曲谱与乐器工坊', '白漫城编年史图书角', '每晚酒馆与剧场演出事件'],
        quickAction: 'skills',
      },
    });

    // Solid grounded 3-tier stone outdoor amphitheater stage beside Bards' College (ZERO floating arcs!)
    const amph = windSlotPos(41, 49.5);
    const aGrp = new THREE.Group();
    aGrp.position.set(amph.x, TIER_2_Y, amph.z);
    aGrp.rotation.y = amph.yaw;

    // Grounded stone plaza pad & circular performance stage
    const stageBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.6, 6.9, 0.3, 24)), mat.stoneDark);
    stageBase.position.y = 0.15;
    stageBase.receiveShadow = true;
    const stage = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.1, 3.4, 0.65, 20)), mat.stoneLight);
    stage.position.y = 0.325;
    stage.castShadow = true;
    stage.receiveShadow = true;
    aGrp.add(stageBase, stage);

    // 3 Solid terraced masonry seating arcs extruded straight down to ground y = 0!
    const createSolidArcTierGeo = (rIn: number, rOut: number, height: number, halfSpanRad: number) => {
      const sh = new THREE.Shape();
      const segs = 18;
      for (let i = 0; i <= segs; i++) {
        const a = -halfSpanRad + (i / segs) * (halfSpanRad * 2);
        const px = Math.sin(a) * rOut;
        const py = Math.cos(a) * rOut;
        if (i === 0) sh.moveTo(px, py);
        else sh.lineTo(px, py);
      }
      for (let i = segs; i >= 0; i--) {
        const a = -halfSpanRad + (i / segs) * (halfSpanRad * 2);
        sh.lineTo(Math.sin(a) * rIn, Math.cos(a) * rIn);
      }
      sh.closePath();
      const geo = new THREE.ExtrudeGeometry(sh, { depth: height, bevelEnabled: false });
      geo.rotateX(-Math.PI / 2);
      return trackGeo(geo);
    };

    for (let tier = 0; tier < 3; tier++) {
      const rIn = 3.7 + tier * 0.9;
      const rOut = rIn + 0.94;
      const tierH = 0.62 + tier * 0.56;
      const solidTier = new THREE.Mesh(
        createSolidArcTierGeo(rIn, rOut, tierH, Math.PI * 0.44),
        tier % 2 === 0 ? mat.stoneBuilding : mat.stoneLight
      );
      solidTier.position.y = 0.0; // Firmly rooted into the ground!
      solidTier.castShadow = true;
      solidTier.receiveShadow = true;
      aGrp.add(solidTier);
    }

    // Two fluted marble backdrop columns behind the stage
    for (const sx of [-2.4, 2.4]) {
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 3.6, 10)), mat.stoneLight);
      col.position.set(sx, 2.1, -2.5);
      col.castShadow = true;
      aGrp.add(col);
    }
    group.add(aGrp);
    addBoxCollider(amph.x, amph.z, 5.2, 5.2);
  };
  buildBardsCollege();

  // --- 6G. North-Northeast (-70°): Grand Royal Library (Colonnaded Rotunda) ---
  const buildRoyalLibrary = () => {
    const { x, z, yaw } = windSlotPos(-70, 51.5);
    const lib = new THREE.Group();
    lib.position.set(x, TIER_2_Y, z);
    lib.rotation.y = yaw;

    const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(6.8, 7.2, 1.2, 24)), mat.stoneDark);
    base.position.y = 0.6;
    const drum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(5.5, 5.7, 6.8, 24)), mat.plasterCream);
    drum.position.y = 4.6;
    drum.castShadow = true;
    lib.add(base, drum);

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const col = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.32, 6.6, 10)), mat.stoneLight);
      col.position.set(Math.cos(a) * 6.3, 4.5, Math.sin(a) * 6.3);
      lib.add(col);
    }

    const copperDome = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(6.1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      mat.copperTrim
    );
    copperDome.position.y = 8.0;
    copperDome.castShadow = true;
    const finial = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(1.0, 0.14, 8, 18)), mat.goldTrim);
    finial.position.y = 14.9;
    lib.add(copperDome, finial);

    // Front Porch (+Z inward)
    const porch = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 4.4, 2.2)), mat.stoneLight);
    porch.position.set(0, 2.8, 6.1);
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.1, 3.1, 0.3)), mat.timberDark);
    door.position.set(0, 2.2, 7.2);
    lib.add(porch, door);

    group.add(lib);
    addBoxCollider(x, z, 6.8, 6.8);

    const dOut = 8.4;
    registerBuildingDoorHook({
      id: 'door_royal_library',
      buildingName: '皇家大图书馆',
      englishName: 'Grand Royal Library',
      interiorSceneId: 'interior_royal_library',
      districtTier: '风区',
      category: '学院',
      description: '铜绿穹顶环柱大殿，藏有全大陆怪兽生态图鉴、古代失落职业典籍与炼金秘方。',
      plannedFeatures: ['怪兽图鉴百科全书与弱点查询', '失落技能书查阅与属性重置卷轴', '古卷解谜支线任务'],
      x: x + Math.sin(yaw) * dOut,
      z: z + Math.cos(yaw) * dOut,
      yaw,
      quickAction: 'skills',
    });
  };
  buildRoyalLibrary();

  // --- 6H. North-Northwest (-112°): Necromancer's Gothic Spire ---
  const buildNecromancerSpire = () => {
    const { x, z, yaw } = windSlotPos(-112, 51.8);
    const nGrp = new THREE.Group();
    nGrp.position.set(x, TIER_2_Y, z);
    nGrp.rotation.y = yaw;

    const octBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.4, 5.0, 12.6, 8)), mat.stoneDark);
    octBase.position.y = 6.3;
    octBase.castShadow = true;
    const spire = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.9, 8.2, 8)), mat.roofConeGothic);
    spire.position.y = 16.6;
    spire.castShadow = true;
    const runeOrb = new THREE.Mesh(trackGeo(new THREE.OctahedronGeometry(0.95, 0)), mat.necroGlow);
    runeOrb.position.y = 21.8;
    const door = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 3.2, 0.35)), mat.necroGlow);
    door.position.set(0, 1.7, 4.55);
    nGrp.add(octBase, spire, runeOrb, door);

    group.add(nGrp);
    addBoxCollider(x, z, 4.6, 4.6);

    const dOut = 6.2;
    registerBuildingDoorHook({
      id: 'door_necromancer_spire',
      buildingName: '死灵秘术塔',
      englishName: "Necromancer's Spire",
      interiorSceneId: 'interior_necromancer_spire',
      districtTier: '风区',
      category: '学院',
      description: '风区北隅被幽绿魂火笼罩的八角黑石高塔，专研死灵召唤、灵魂收割与亡灵构造。',
      plannedFeatures: ['死灵法师 / 召唤上限进阶研究', '木乃伊与骷髅召唤物外观定制', '灵魂裂隙挑战入口'],
      x: x + Math.sin(yaw) * dOut,
      z: z + Math.cos(yaw) * dOut,
      yaw,
      quickAction: 'skills',
    });
  };
  buildNecromancerSpire();

  // --- 6I. Remaining Wind District Ring Buildings (Shadow Lodge, Enchanting Annex, Noble Manors!) ---
  const shadowSlot = windSlotPos(-134, 51.5);
  buildDetailedNordicHouse({
    ...shadowSlot,
    w: 10.6,
    d: 7.4,
    h: 5.2,
    twoStory: true,
    roofMat: mat.roofDarkGothic,
    plasterMat: mat.plasterSage,
    bannerColor: mat.emeraldCloth,
    doorHook: {
      id: 'door_shadow_lodge',
      buildingName: '暗影与游侠工会',
      englishName: "Shadow & Rangers' Lodge",
      interiorSceneId: 'interior_shadow_lodge',
      districtTier: '风区',
      category: '工会',
      description: '藏于古松影下的密林木阁，游侠、盗贼与忍者在此切磋箭术、潜行与淬毒之技。',
      plannedFeatures: ['游侠 / 盗贼 / 忍者高阶暗杀委托', '毒药、飞镖与复合弓专属工坊', '暗道直通城墙密门'],
      quickAction: 'skills',
    },
  });

  // Diverse Wind District Background Architecture filling open pockets (non-enterable skyline variety!)
  arch.buildTurretSplitCottage({
    ...windSlotPos(157, 51.6),
    roofMat: mat.roofRoyal,
    plasterMat: mat.plasterCream,
  });
  arch.buildOctagonalConservatory({
    ...windSlotPos(142, 51.8),
    radius: 3.05,
  });
  arch.buildStreetClockTower({
    ...windSlotPos(71, 51.6),
  });
  arch.buildSteppedGableTownhouse({
    ...windSlotPos(109, 51.6),
    w: 6.4,
    d: 5.4,
    plasterMat: mat.plasterWarm,
    roofMat: mat.roofSlate,
    awningMat: mat.royalBlue,
  });
  arch.buildSteppedGableTownhouse({
    ...windSlotPos(-58, 52.0),
    w: 6.2,
    d: 5.2,
    plasterMat: mat.plasterSage,
    roofMat: mat.roofTerracotta,
    awningMat: mat.crimson,
  });

  const nobleSlot1 = windSlotPos(-46, 51.8);
  buildDetailedNordicHouse({
    ...nobleSlot1,
    w: 11.4,
    d: 8.0,
    h: 6.0,
    twoStory: true,
    roofMat: mat.roofSlate,
    plasterMat: mat.plasterWarm,
    bannerColor: mat.royalBlue,
    doorHook: {
      id: 'door_noble_manor',
      buildingName: '风区贵族庄园「灰鬃府邸」',
      englishName: 'Wind District Noble Manor',
      interiorSceneId: 'interior_noble_manor',
      districtTier: '风区',
      category: '住宅',
      description: '白漫城名门望族的悬挑双层府邸，拥有雕花木窗与私家藏宝室。',
      plannedFeatures: ['贵族派系声望任务线', '高价古董与稀有饰品交易', '盗贼潜行潜入挑战场景'],
      quickAction: 'equipment',
    },
  });

  // =========================================================================
  // 7. TIER 1 — PLAINS OUTER RING (360° CURTAIN WALL, 16 TOWERS, GATEHOUSES & 24+ BUILDINGS!)
  // =========================================================================

  // --- 7A. 360° Circular Fortified Curtain Wall (R = 94m, 10.5m tall!) + 16 Watchtowers ---
  const buildCircularCurtainWall = () => {
    const segs = 96;
    const segLen = (Math.PI * 2 * CITY_WALL_RADIUS) / segs;

    for (let i = 0; i < segs; i++) {
      const deg = -180 + (i / segs) * 360;
      // Leave clean gate openings at South (+90°) and North (-90°) for the twin-bastion Gatehouses
      if (Math.abs(deg - 90) < 4.5 || Math.abs(deg + 90) < 4.5) continue;

      const rad = (deg * Math.PI) / 180;
      const wall = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(segLen * 1.06, 10.2, 2.4)),
        mat.stoneWallSeg
      );
      wall.position.set(Math.cos(rad) * CITY_WALL_RADIUS, 5.1, Math.sin(rad) * CITY_WALL_RADIUS);
      wall.rotation.y = Math.PI / 2 - rad;
      wall.castShadow = true;
      wall.receiveShadow = true;
      group.add(wall);

      // Crenellated battlement merlons every 2nd segment
      if (i % 2 === 0) {
        const merlon = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 1.6, 2.75)), mat.stoneLight);
        merlon.position.set(Math.cos(rad) * CITY_WALL_RADIUS, 10.9, Math.sin(rad) * CITY_WALL_RADIUS);
        merlon.rotation.y = Math.PI / 2 - rad;
        group.add(merlon);
      }
    }

    // 16 Evenly Spaced Fortified Cylindrical Watchtowers every 22.5°!
    for (let k = 0; k < 16; k++) {
      const deg = k * 22.5;
      if (Math.abs(deg - 90) < 6 || Math.abs(deg - 270) < 6) continue; // Gatehouses sit at 90° and 270°
      const rad = (deg * Math.PI) / 180;
      const tx = Math.cos(rad) * (CITY_WALL_RADIUS + 0.6);
      const tz = Math.sin(rad) * (CITY_WALL_RADIUS + 0.6);
      const tow = new THREE.Group();
      tow.position.set(tx, TIER_1_Y, tz);

      const shaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.5, 4.0, 14.5, 14)), mat.stoneBuilding);
      shaft.position.y = 7.25;
      shaft.castShadow = true;
      const crown = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.0, 3.6, 1.4, 14)), mat.stoneLight);
      crown.position.y = 14.6;
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.45, 5.2, 14)), mat.roofConeSlate);
      roof.position.y = 17.8;
      roof.castShadow = true;
      tow.add(shaft, crown, roof);
      group.add(tow);
    }
  };
  buildCircularCurtainWall();

  // --- 7B. Twin-Bastion Gatehouses (South Main Gate +90° & North Fortress Gate -90°) ---
  const buildGatehouse = (zSign: 1 | -1, titleBannerMat: THREE.Material) => {
    const gGrp = new THREE.Group();
    gGrp.position.set(0, TIER_1_Y, zSign * (CITY_WALL_RADIUS - 0.5));
    if (zSign === -1) gGrp.rotation.y = Math.PI;

    for (const sx of [-7.8, 7.8]) {
      const bastion = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.4, 5.0, 16.5, 16)), mat.stoneBuilding);
      bastion.position.set(sx, 8.25, 0);
      bastion.castShadow = true;
      const collar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.85, 4.45, 1.3, 16)), mat.stoneLight);
      collar.position.set(sx, 16.4, 0);
      const roof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(5.3, 6.2, 16)), mat.roofConeRoyal);
      roof.position.set(sx, 19.8, 0);
      roof.castShadow = true;
      gGrp.add(bastion, collar, roof);

      const ban = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 5.2, 0.14)), titleBannerMat);
      ban.position.set(sx, 9.2, -4.6);
      gGrp.add(ban);
    }

    // High overhead arched gate bridge (clearance > 7.5m so camera never clips!)
    const lintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(12.2, 4.6, 5.8)), mat.stoneBuilding);
    lintel.position.set(0, 11.2, 0);
    lintel.castShadow = true;
    const gateHouse = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(10.8, 3.6, 4.8)), mat.plasterWarm);
    gateHouse.position.set(0, 15.2, 0);
    const gateRoof = new THREE.Mesh(createGableRoofGeo(6.0, 3.2, 11.8), mat.roofRoyal);
    gateRoof.rotation.y = Math.PI / 2;
    gateRoof.position.set(0, 17.0, 0);
    gGrp.add(lintel, gateHouse, gateRoof);

    group.add(gGrp);
  };
  buildGatehouse(1, mat.crimson); // South Main Gatehouse
  buildGatehouse(-1, mat.royalBlue); // North Fortress Gate

  // Helper for Plains Outer Ring buildings positioned around r = 85.4m facing INWARD toward the two-sided street
  const plainsSlot = (deg: number, r = 85.4) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * r;
    const z = Math.sin(rad) * r;
    const yaw = Math.atan2(-x, -z);
    return { x, z, yaw };
  };

  // Helper for Plains INNER Ring roadside buildings (r = 71.4m backed against 7m Wind cliff, facing OUTWARD to street!)
  const plainsInnerSlot = (deg: number, r = 71.4) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * r;
    const z = Math.sin(rad) * r;
    const yaw = Math.atan2(x, z); // Local +Z faces outward onto the r = 74.8..80.6 cobblestone boulevard!
    return { x, z, yaw };
  };

  // --- 7C. South-East Commercial Quarter: Warmaiden's Forge, Central Market Square, Bannered Mare Tavern, Chamber of Commerce ---

  // 1. Warmaiden's Forge (+73° — immediately right of South Gate!)
  const forgeSlot = plainsSlot(73, 85.2);
  buildDetailedNordicHouse({
    ...forgeSlot,
    w: 11.2,
    d: 7.8,
    h: 5.2,
    twoStory: true,
    roofMat: mat.roofWood,
    plasterMat: mat.plasterCream,
    bannerColor: mat.crimson,
    doorHook: {
      id: 'door_warmaidens',
      buildingName: '战女铁匠铺',
      englishName: "Warmaiden's Forge",
      interiorSceneId: 'interior_warmaidens_forge',
      districtTier: '平民区',
      category: '商业',
      description: '南城门东侧炉火昼夜不熄的知名锻造坊，售卖精钢剑盾、战斧、匕首与护甲强化。',
      plannedFeatures: ['全系列兵器护甲锻造与强化炉', '艾诺迪亚风格随机词条重铸台', '铁匠学徒武器试炼任务'],
      quickAction: 'equipment',
    },
  });
  // Outdoor blazing forge furnace & anvil beside Warmaiden's!
  const forgeAnvilPos = plainsSlot(67.5, 81.5);
  addBrazier(forgeAnvilPos.x, TIER_1_Y, forgeAnvilPos.z, true, 1.15);

  // 2. Central Market Square (+55° — 6 colorful merchant stalls flanking a carved stone town well!)
  const buildCentralMarket = () => {
    const stallMats = [mat.crimson, mat.royalBlue, mat.emeraldCloth, mat.amberCloth, mat.purpleCloth, mat.crimson];
    const stallSpecs: Array<{ deg: number; r: number }> = [
      { deg: 64.0, r: 86.2 },
      { deg: 61.2, r: 83.6 },
      { deg: 58.6, r: 86.2 },
      { deg: 51.4, r: 86.2 },
      { deg: 48.8, r: 83.6 },
      { deg: 46.0, r: 86.2 },
    ];
    for (let i = 0; i < stallSpecs.length; i++) {
      const { x, z, yaw } = plainsSlot(stallSpecs[i].deg, stallSpecs[i].r);
      const st = new THREE.Group();
      st.position.set(x, TIER_1_Y, z);
      st.rotation.y = yaw;
      const counter = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.2, 1.05, 1.6)), mat.timberWarm);
      counter.position.y = 0.525;
      counter.castShadow = true;
      for (const sx of [-1.45, 1.45]) {
        for (const sz of [-0.68, 0.68]) {
          const post = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.14, 2.6, 0.14)), mat.timberDark);
          post.position.set(sx, 1.3, sz);
          st.add(post);
        }
      }
      const canopy = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 0.18, 2.2)), stallMats[i]);
      canopy.position.set(0, 2.68, 0);
      canopy.rotation.x = 0.2;
      canopy.castShadow = true;
      st.add(counter, canopy);
      group.add(st);
      addBoxCollider(x, z, 1.7, 1.2);
    }

    // Market Stone Well centered cleanly in the open central alcove between stall wings (+55.0°, r = 84.8)
    const wellPos = plainsSlot(55.0, 84.8);
    const wGrp = new THREE.Group();
    wGrp.position.set(wellPos.x, TIER_1_Y, wellPos.z);
    const wBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(1.4, 1.55, 1.1, 14)), mat.stoneBuilding);
    wBase.position.y = 0.55;
    const wWater = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(1.15, 14)), mat.water);
    wWater.rotation.x = -Math.PI / 2;
    wWater.position.y = 0.95;
    const wRoof = new THREE.Mesh(createGableRoofGeo(2.8, 1.15, 2.4), mat.roofWood);
    wRoof.position.y = 2.65;
    for (const sx of [-1.05, 1.05]) {
      const p = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 2.6, 0.18)), mat.timberDark);
      p.position.set(sx, 1.4, 0);
      wGrp.add(p);
    }
    wGrp.add(wBase, wWater, wRoof);
    group.add(wGrp);
    addBoxCollider(wellPos.x, wellPos.z, 1.5, 1.5);
  };
  buildCentralMarket();

  // 3. The Bannered Mare Tavern (+37°)
  buildDetailedNordicHouse({
    ...plainsSlot(37, 85.4),
    w: 13.8,
    d: 8.8,
    h: 6.2,
    twoStory: true,
    roofMat: mat.roofTerracotta,
    plasterMat: mat.plasterWarm,
    bannerColor: mat.amberCloth,
    doorHook: {
      id: 'door_bannered_mare',
      buildingName: '旗帜客栈',
      englishName: 'The Bannered Mare Tavern',
      interiorSceneId: 'interior_bannered_mare',
      districtTier: '平民区',
      category: '商业',
      description: '中央集市旁最为热闹的诺德大酒馆，壁炉烤肉飘香，冒险者与佣兵聚集于此交流传闻。',
      plannedFeatures: ['酒馆招募随从与佣兵伙伴', '休息恢复并触发奇遇传闻', '悬赏公告栏与蜂蜜酒补给品'],
      quickAction: 'stats',
    },
  });

  // 4. Chamber of Commerce (+22°)
  buildDetailedNordicHouse({
    ...plainsSlot(22, 85.4),
    w: 11.4,
    d: 8.0,
    h: 5.8,
    twoStory: true,
    roofMat: mat.roofSlate,
    plasterMat: mat.plasterCream,
    bannerColor: mat.royalBlue,
    doorHook: {
      id: 'door_commerce_guild',
      buildingName: '白漫商行商会',
      englishName: 'Chamber of Commerce',
      interiorSceneId: 'interior_commerce_guild',
      districtTier: '平民区',
      category: '商业',
      description: '掌管白漫城商队与稀有物资流通的总商会，可收购战利品与换购珍贵素材。',
      plannedFeatures: ['战利品批量寄售与金币银行', '稀有材料交易所', '商队护送委托任务'],
      quickAction: 'equipment',
    },
  });

  // 5. Stepped-Gable Tailor & Clothier (+10° — crow-step European gable!)
  arch.buildSteppedGableTownhouse({
    ...plainsSlot(10, 85.4),
    w: 7.4,
    d: 6.2,
    plasterMat: mat.plasterSage,
    roofMat: mat.roofTerracotta,
    awningMat: mat.emeraldCloth,
  });

  // --- 7D. East & North Plains Outer Sector (Diversified Silhouettes: L-Manors, Gambrel Mill, Spinning Windmill!) ---

  // 6. East Stables (-13°)
  buildDetailedNordicHouse({
    ...plainsSlot(-13, 85.4),
    w: 12.0,
    d: 7.6,
    h: 4.6,
    twoStory: false,
    roofMat: mat.roofWood,
    plasterMat: mat.plasterCream,
    bannerColor: mat.amberCloth,
    doorHook: {
      id: 'door_east_stables',
      buildingName: '东门马厩与车行',
      englishName: 'East Gate Stables',
      interiorSceneId: 'interior_east_stables',
      districtTier: '平民区',
      category: '商业',
      description: '白漫东门外的驿站与马厩，通往周边野外地图与远方地牢的马车皆由此出发。',
      plannedFeatures: ['野外地图与副本马车快速远行', '坐骑与驯兽补给商', '商路护卫支线任务'],
      quickAction: 'stats',
    },
  });

  // 7. L-Shaped East Artisan Manor (-27°)
  arch.buildLShapedCourtyardManor({
    ...plainsSlot(-27, 85.8),
    roofMat: mat.roofSlate,
    plasterMat: mat.plasterWarm,
    bannerMat: mat.amberCloth,
  });

  // 8. Gambrel Woodcutter & Saw Workshop (-41°)
  arch.buildGambrelWorkshop({
    ...plainsSlot(-41, 85.6),
    roofMat: mat.roofWood,
    plasterMat: mat.plasterCream,
  });

  // 9. Animated Spinning Royal Windmill & Grain Shed (-55°)
  arch.buildNordicWindmill({
    ...plainsSlot(-55, 86.0),
  });

  // 10. North Garrison Barracks (-71°)
  buildDetailedNordicHouse({
    ...plainsSlot(-71, 85.2),
    w: 13.6,
    d: 8.4,
    h: 6.0,
    twoStory: true,
    roofMat: mat.roofRoyal,
    plasterMat: mat.plasterSage,
    bannerColor: mat.royalBlue,
    doorHook: {
      id: 'door_north_barracks',
      buildingName: '北城守备军营',
      englishName: 'North Garrison Barracks',
      interiorSceneId: 'interior_north_barracks',
      districtTier: '平民区',
      category: '军事',
      description: '白漫卫兵团驻地与北关军械库，驻守着防备北方雪山魔物的精锐重甲步兵。',
      plannedFeatures: ['卫兵团讨伐令与野外清剿赏金', '盾牌、板甲军需官补给', '北门攻城防卫战备室'],
      quickAction: 'arena',
    },
  });

  // --- 7E. North-West & West Residential Quarter (Turret Cottages, L-Manors, Windmill, Gambrel, Stepped Gables!) ---

  // 11. North-West Turret Watch House (-109°)
  arch.buildTurretSplitCottage({
    ...plainsSlot(-109, 85.8),
    roofMat: mat.roofRoyal,
    plasterMat: mat.plasterCream,
  });

  // 12. L-Shaped Frostpine Courtyard Manor (-124°)
  arch.buildLShapedCourtyardManor({
    ...plainsSlot(-124, 85.8),
    roofMat: mat.roofWood,
    plasterMat: mat.plasterSage,
    bannerMat: mat.emeraldCloth,
  });

  // 13. West-North Spinning Windmill (-139°)
  arch.buildNordicWindmill({
    ...plainsSlot(-139, 86.0),
  });

  // 14. Gambrel Mead Brewery (-153°)
  arch.buildGambrelWorkshop({
    ...plainsSlot(-153, 85.6),
    roofMat: mat.roofTerracotta,
    plasterMat: mat.plasterWarm,
  });

  // 15. Stepped-Gable West-Gate Chandler (-167°)
  arch.buildSteppedGableTownhouse({
    ...plainsSlot(-167, 85.4),
    w: 7.2,
    d: 6.0,
    plasterMat: mat.plasterCream,
    roofMat: mat.roofSlate,
    awningMat: mat.crimson,
  });

  // 16. West Turret Split-Level Residence (+166°)
  arch.buildTurretSplitCottage({
    ...plainsSlot(166, 85.8),
    roofMat: mat.roofSlate,
    plasterMat: mat.plasterWarm,
  });

  // 17. L-Shaped Breezehome Neighbor Manor (+151°)
  arch.buildLShapedCourtyardManor({
    ...plainsSlot(151, 85.8),
    roofMat: mat.roofTerracotta,
    plasterMat: mat.plasterCream,
    bannerMat: mat.royalBlue,
  });

  // 18. Stepped-Gable Apothecary & Glassworks (+137°)
  arch.buildSteppedGableTownhouse({
    ...plainsSlot(137, 85.4),
    w: 7.2,
    d: 6.0,
    plasterMat: mat.plasterSage,
    roofMat: mat.roofWood,
    awningMat: mat.purpleCloth,
  });

  // 19. Arcadia's Alchemy Shop (+123°)
  buildDetailedNordicHouse({
    ...plainsSlot(123, 85.2),
    w: 10.4,
    d: 7.6,
    h: 5.4,
    twoStory: true,
    roofMat: mat.roofSlate,
    plasterMat: mat.plasterSage,
    bannerColor: mat.emeraldCloth,
    doorHook: {
      id: 'door_alchemy_shop',
      buildingName: '阿卡迪亚炼金工坊',
      englishName: "Arcadia's Cauldron",
      interiorSceneId: 'interior_alchemy_shop',
      districtTier: '平民区',
      category: '商业',
      description: '草药清香弥漫的炼金小屋，架上摆满红蓝药剂、解毒剂与稀有魔物炼金材料。',
      plannedFeatures: ['生命药水、法力药水与淬毒药膏合成', '怪兽掉落素材回收与配方解锁', '草药采集悬赏'],
      quickAction: 'equipment',
    },
  });

  // 20. Breezehome — Player's Residence (+107° — immediately left of South Gate Plaza!)
  buildDetailedNordicHouse({
    ...plainsSlot(107, 85.0),
    w: 11.4,
    d: 7.8,
    h: 5.6,
    twoStory: true,
    roofMat: mat.roofWood,
    plasterMat: mat.plasterWarm,
    bannerColor: mat.royalBlue,
    doorHook: {
      id: 'door_breezehome',
      buildingName: '微风阁（冒险者住宅）',
      englishName: 'Breezehome',
      interiorSceneId: 'interior_breezehome',
      districtTier: '平民区',
      category: '住宅',
      description: '紧邻南城门广场的温馨双层诺德木屋，英雄在白漫城专属的私人居所与储藏室。',
      plannedFeatures: ['无限容量装备储藏箱与套装展示假人', '私人炼金桌与壁炉休息区', '房屋装潢升级系统'],
      quickAction: 'equipment',
    },
  });

  // --- 7F. INNER SIDE OF PLAINS CIRCULAR STREET (14 Compact Cliffside Shops, Arcades, Clock Towers & Conservatories!) ---
  // Creates true cozy Skyrim two-sided streets with varied silhouettes lining BOTH sides of the road!

  // Southeast Cliffside Street Front (+14° .. +66°)
  arch.buildSteppedGableTownhouse({
    ...plainsInnerSlot(67, 71.4),
    w: 6.0,
    d: 4.8,
    plasterMat: mat.plasterCream,
    roofMat: mat.roofTerracotta,
    awningMat: mat.crimson,
  }); // Cozy South-Gate Stepped-Gable Shop (avoids stacking under Wind +71° Clock Tower!)
  arch.buildStoneArcadeGallery({
    ...plainsInnerSlot(54, 71.4),
    length: 11.2,
    awningMat: mat.crimson,
    roofMat: mat.roofTerracotta,
  });
  arch.buildSteppedGableTownhouse({
    ...plainsInnerSlot(38, 71.4),
    w: 6.2,
    d: 4.8,
    plasterMat: mat.plasterWarm,
    roofMat: mat.roofWood,
    awningMat: mat.amberCloth,
  });
  arch.buildOctagonalConservatory({ ...plainsInnerSlot(24, 71.5), radius: 2.7 });
  arch.buildSteppedGableTownhouse({
    ...plainsInnerSlot(13, 71.4),
    w: 5.8,
    d: 4.6,
    plasterMat: mat.plasterCream,
    roofMat: mat.roofSlate,
    awningMat: mat.royalBlue,
  });

  // Northeast Cliffside Street Front (-18° .. -68°)
  arch.buildStoneArcadeGallery({
    ...plainsInnerSlot(-19, 71.4),
    length: 10.4,
    awningMat: mat.amberCloth,
    roofMat: mat.roofWood,
  });
  arch.buildSteppedGableTownhouse({
    ...plainsInnerSlot(-35, 71.4),
    w: 6.0,
    d: 4.8,
    plasterMat: mat.plasterSage,
    roofMat: mat.roofTerracotta,
    awningMat: mat.emeraldCloth,
  });
  arch.buildStreetClockTower({ ...plainsInnerSlot(-52, 71.4) });
  arch.buildSteppedGableTownhouse({
    ...plainsInnerSlot(-68, 71.4),
    w: 6.2,
    d: 4.8,
    plasterMat: mat.plasterCream,
    roofMat: mat.roofRoyal,
    awningMat: mat.royalBlue,
  });

  // Northwest Cliffside Street Front (-114° .. -154°)
  arch.buildStoneArcadeGallery({
    ...plainsInnerSlot(-115, 71.4),
    length: 10.6,
    awningMat: mat.royalBlue,
    roofMat: mat.roofSlate,
  });
  arch.buildSteppedGableTownhouse({
    ...plainsInnerSlot(-133, 71.4),
    w: 6.2,
    d: 4.8,
    plasterMat: mat.plasterWarm,
    roofMat: mat.roofWood,
    awningMat: mat.crimson,
  });
  arch.buildOctagonalConservatory({ ...plainsInnerSlot(-154, 71.5), radius: 2.75 });

  // Southwest Cliffside Street Front (+116° .. +156°)
  arch.buildOctagonalConservatory({ ...plainsInnerSlot(116, 71.5), radius: 2.75 });
  arch.buildStoneArcadeGallery({
    ...plainsInnerSlot(135, 71.4),
    length: 10.8,
    awningMat: mat.emeraldCloth,
    roofMat: mat.roofSlate,
  });
  arch.buildStreetClockTower({ ...plainsInnerSlot(156, 71.4) }); // West-Quarter Stone Clock Belfry (balanced across quadrants!)

  // =========================================================================
  // 8. Lush Urban Landscaping: Pines, Warm Boulevards Braziers & Solid Banner Standards
  // =========================================================================

  // Ring of warm street braziers along Plains & Wind boulevards (budgeted PointLights on key landmarks!)
  for (let deg = 0; deg < 360; deg += 30) {
    const rad = (deg * Math.PI) / 180;
    // Plains boulevard inner kerb braziers (aligned cleanly with r = 74.8..80.6 street!)
    if (deg % 90 !== 0) {
      addBrazier(Math.cos(rad) * 74.3, TIER_1_Y, Math.sin(rad) * 74.3, deg === 60 || deg === 120, 0.92);
    }
    // Wind boulevard inner kerb braziers
    if (deg !== 90 && deg !== 270) {
      addBrazier(Math.cos(rad) * 36.2, TIER_2_Y, Math.sin(rad) * 36.2, deg === 0 || deg === 180, 0.92);
    }
  }
  // Ceremonial Braziers along South Gate Plaza (Cloud braziers now frame the extended Greek Pronaos!)
  addBrazier(-6.2, TIER_1_Y, 72.0, true, 1.1);
  addBrazier(6.2, TIER_1_Y, 72.0, true, 1.1);

  // Strict Roadside-Only Nordic Pine Landscaping (NEVER planted on any circular boulevard, spoke, plaza, or inner shop!)
  const isPointOnAnyRoadOrPlaza = (x: number, z: number): boolean => {
    const r = Math.hypot(x, z);
    // Reject Plains inner shop band + circular boulevard (68.0..81.6) & Wind Boulevard (35.9..44.6)
    if (r >= 68.0 && r <= 81.8) return true;
    if (r >= 35.9 && r <= 44.6) return true;
    // Reject Stairway Ramp Bands
    if (r >= CLOUD_RADIUS - 0.5 && r <= WIND_INNER_RADIUS + 0.5) return true;
    if (r >= WIND_OUTER_RADIUS - 0.5 && r <= PLAINS_INNER_RADIUS + 0.5) return true;
    // Reject South Plazas (Plains & Wind)
    if (Math.abs(x) <= 13.8 && z >= 33.5 && z <= 92.0) return true;
    // Reject Cardinal Radial Spokes (East, West, North)
    if (Math.abs(z) <= 6.2 && r >= 34.5) return true;
    if (Math.abs(x) <= 6.2 && z < 0 && r >= 34.5) return true;
    // Reject Skyforge Arena Pit
    if (Math.hypot(x - arenaCenter.x, z - arenaCenter.z) <= 9.2) return true;
    return false;
  };

  const addRoadsidePine = (deg: number, radius: number, scale = 1.05) => {
    const rad = (deg * Math.PI) / 180;
    const x = Math.cos(rad) * radius;
    const z = Math.sin(rad) * radius;
    if (isPointOnAnyRoadOrPlaza(x, z)) return;
    addNordicPine(x, z, scale);
  };

  // Wind Ring Roadside Pines: tucked neatly in remaining garden gaps between Wind landmarks
  const windRoadsidePines: Array<[number, number, number]> = [
    [64, 46.8, 1.1],
    [116, 46.8, 1.1],
    [168, 46.8, 1.05],
    [-168, 46.8, 1.05],
    [-145, 47.2, 1.15],
    [-123, 47.0, 1.1],
    [-101, 47.2, 1.05],
    [-81, 47.2, 1.05],
    [-34, 47.2, 1.1],
    [-10, 47.0, 1.05],
    [10, 47.0, 1.05],
    [32, 55.2, 1.1],
  ];
  for (const [deg, rr, sc] of windRoadsidePines) {
    addRoadsidePine(deg, rr, sc);
  }

  // Plains Ring Roadside Pines: tucked strictly in the garden pockets between outer buildings (r = 84.5m)!
  const plainsRoadsidePines: Array<[number, number, number]> = [
    [44, 84.5, 1.1],
    [29, 84.5, 1.05],
    [16, 84.5, 1.05],
    [-20, 84.5, 1.1],
    [-34, 84.5, 1.1],
    [-48, 84.5, 1.1],
    [-63, 84.5, 1.05],
    [-116, 84.5, 1.1],
    [-131, 84.5, 1.1],
    [-146, 84.5, 1.05],
    [-160, 84.5, 1.1],
    [159, 84.5, 1.1],
    [144, 84.5, 1.1],
    [130, 84.5, 1.1],
    [115, 84.5, 1.05],
  ];
  for (const [deg, rr, sc] of plainsRoadsidePines) {
    addRoadsidePine(deg, rr, sc);
  }

  // =========================================================================
  // 9. KayKit Prop Accents (Royal Chest, Market Crates/Barrels, Pole-Mounted Banners)
  // =========================================================================
  let chestObject: THREE.Object3D | null = null;
  try {
    const [chest, barrel, crates, bannerBlue, bannerRed] = await Promise.all([
      assetLoader.instantiateProp(`${D}chest_gold.gltf`),
      assetLoader.instantiateProp(`${D}barrel_large.gltf`),
      assetLoader.instantiateProp(`${D}crates_stacked.gltf`),
      assetLoader.instantiateProp(`${D}banner_blue.gltf`),
      assetLoader.instantiateProp(`${D}banner_red.gltf`),
    ]);

    chest.position.copy(chestPos);
    chest.rotation.y = Math.PI * 0.25;
    chest.scale.setScalar(1.3);
    chest.traverse((o) => {
      o.userData.chestId = 'royal_chest';
    });
    group.add(chest);
    chestObject = chest;
    addBoxCollider(chestPos.x, chestPos.z, 1.05, 0.9);

    const addMountedBanner = (template: THREE.Object3D, x: number, z: number, yaw: number) => {
      const y = getGrandCityHeightAt(x, z);
      const grp = new THREE.Group();
      grp.position.set(x, y, z);
      grp.rotation.y = yaw;
      const base = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 0.35, 8)), mat.stoneDark);
      base.position.y = 0.175;
      const pole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 4.1, 8)), mat.timberDark);
      pole.position.y = 2.05;
      const crossbar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8)), mat.goldTrim);
      crossbar.rotation.z = Math.PI / 2;
      crossbar.position.set(0, 3.85, 0.16);
      const cloth = template.clone(true);
      cloth.position.set(0, 2.0, 0.18);
      cloth.scale.setScalar(1.05);
      grp.add(base, pole, crossbar, cloth);
      group.add(grp);
    };

    // Pole-mounted Royal Standards flanking South Gate, Gildergreen, & Dragonsreach!
    addMountedBanner(bannerRed, -7.2, 82.0, Math.PI);
    addMountedBanner(bannerRed, 7.2, 82.0, Math.PI);
    addMountedBanner(bannerBlue, -7.5, 57.5, Math.PI);
    addMountedBanner(bannerBlue, 7.5, 57.5, Math.PI);
    addMountedBanner(bannerRed, -5.8, 22.5, Math.PI);
    addMountedBanner(bannerRed, 5.8, 22.5, Math.PI);

    // Market & Forge barrels/crates
    const propSpots: Array<[THREE.Object3D, number, number, number]> = [
      [barrel, 22.5, 76.5, 0.4],
      [crates, 25.0, 75.5, 0.9],
      [barrel, 44.5, 65.5, 1.1],
      [crates, 47.0, 63.0, 0.2],
      [barrel, -22.0, 77.5, 0.6],
    ];
    for (const [tmpl, px, pz, pyaw] of propSpots) {
      const c = tmpl.clone(true);
      c.position.set(px, getGrandCityHeightAt(px, pz), pz);
      c.rotation.y = pyaw;
      c.scale.setScalar(1.05);
      group.add(c);
    }
  } catch (err) {
    console.warn('Optional KayKit city props skipped:', err);
  }

  // =========================================================================
  // 10. 7 Iconic City NPC Spawns across Cloud, Wind, and Plains Concentric Rings
  // =========================================================================
  const makeNpc = (
    id: string,
    name: string,
    title: string,
    modelVariant: NpcModelVariant,
    x: number,
    z: number,
    initialYaw: number,
    greeting: string
  ): GrandCityNpcSpawn => ({
    id,
    name,
    title,
    modelVariant,
    pos: new THREE.Vector3(x, getGrandCityHeightAt(x, z) + 0.05, z),
    initialYaw,
    interactRange: 3.6,
    greeting,
  });

  const npcSpawns: GrandCityNpcSpawn[] = [
    makeNpc(
      'npc_jarl',
      '领主·巴尔古夫',
      '白漫城领主',
      'knight',
      -4.6,
      19.2,
      Math.PI * 0.15,
      '欢迎来到龙临堡！希腊列柱前厅与圣米歇尔式主塔守望着整座白漫城。整备好之后，便可从东侧传送门启程讨伐各路魔物！'
    ),
    makeNpc(
      'npc_orlan',
      '导师·奥兰',
      '皇家奥术首席',
      'mage',
      -37.5,
      -15.2,
      Math.PI * 0.35,
      '皇家奥术学院的星轨穹顶日夜运转。想钻研 12 职业 156 项技能或进入北侧死灵秘术塔？随时向我请教，或直接按 K 打开技能书！'
    ),
    makeNpc(
      'npc_kodlak',
      '大团长·科德拉克',
      '勇士工会领袖',
      'barbarian',
      41.0,
      -11.5,
      -Math.PI * 0.55,
      '英灵长船大厅欢迎每一位无畏战友！南侧即是天空熔炉演武场，可以在菜单中切换「群怪实战」检验你的技能组合与召唤军团！'
    ),
    makeNpc(
      'npc_adrianne',
      '铁匠·艾德里安',
      '战女铁匠铺主',
      'rogue',
      20.5,
      76.0,
      -Math.PI * 0.85,
      '踏入南城门第一眼就能听见我的打铁声！点击我身后的铁匠铺光门即可查看室内扩展接口，或按 I 键直接整备你的 7 槽神装！'
    ),
    makeNpc(
      'npc_danica',
      '祭司·丹妮卡',
      '镀金圣树守护者',
      'mage',
      -8.5,
      50.5,
      Math.PI * 0.28,
      '圣树在风区南心静静绽放，花雨将祝福整座环形城邦。沿着圣树后方的跨瀑云阶拾级而上，即可抵达龙临堡。'
    ),
    makeNpc(
      'npc_hulda',
      '老板娘·胡尔达',
      '旗帜客栈掌柜',
      'rogue',
      61.5,
      46.5,
      -Math.PI * 0.65,
      '刚逛完中央集市？进来旗帜客栈歇歇脚吧！听说风区东南的吟游诗人学院今晚又有新曲演出。'
    ),
    makeNpc(
      'npc_captain',
      '卫队长·伊里莱斯',
      '南城门铁卫长',
      'knight',
      -5.5,
      79.5,
      Math.PI * 0.12,
      '旅人，欢迎抵达白漫城！点击建筑门前的金色光印即可选中建筑并预览室内入口（按 E 进入）；按 M 键可快速传送至全城十大环形地标！'
    ),
  ];

  // Hero spawns on the wide South Gatehouse Plaza facing straight North toward Gildergreen & Dragonsreach!
  const heroSpawn = new THREE.Vector3(0, TIER_1_Y + 0.05, 76.0);

  const updateEnvironment = (dt: number, elapsedSec: number) => {
    if (crystalMesh) {
      crystalMesh.rotation.y += dt * 1.1;
      crystalMesh.position.y = 17.6 + Math.sin(elapsedSec * 2.2) * 0.5;
    }
    if (armillaryOuter) {
      armillaryOuter.rotation.z += dt * 0.55;
      armillaryOuter.rotation.y += dt * 0.35;
    }
    if (armillaryInner) {
      armillaryInner.rotation.x -= dt * 0.85;
      armillaryInner.rotation.z -= dt * 0.4;
    }
    if (portalRing) {
      portalRing.rotation.z -= dt * 1.8;
    }
    for (const blades of windmillBlades) {
      blades.rotation.z -= dt * 0.55;
    }
    for (const wm of waterMeshes) {
      const m = wm.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 0.38 + Math.sin(elapsedSec * 2.4) * 0.1;
    }
    for (const hook of doorHooks) {
      if (hook.lockRing.visible) {
        hook.lockRing.rotation.z += dt * 1.6;
      }
      const sigil = hook.meshGroup.children[2];
      if (sigil) {
        sigil.rotation.y += dt * 1.8;
        sigil.position.y = 1.95 + Math.sin(elapsedSec * 2.6 + hook.doorPos.x * 0.3) * 0.14;
      }
    }
    if (blossomPoints) {
      blossomPoints.rotation.y += dt * 0.14;
      const posAttr = blossomPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let py = posAttr.getY(i) - dt * 0.72;
        if (py < 0.8) py = 16.5;
        posAttr.setY(i, py);
      }
      posAttr.needsUpdate = true;
    }
  };

  const dispose = () => {
    pbr.dispose();
    skyTex.dispose();
    for (const g of disposableGeos) g.dispose();
    for (const m of disposableMats) m.dispose();
  };

  return {
    group,
    walkableMeshes,
    colliders,
    bounds,
    getHeightAt: getGrandCityHeightAt,
    getDistrictAt: resolveDistrictAt,
    districts: CITY_DISTRICTS,
    doorHooks,
    torches,
    chestPos,
    chestObject,
    chestRingMat,
    chestLockRing,
    npcSpawns,
    heroSpawn,
    arenaCenter,
    updateEnvironment,
    dispose,
  };
}
