import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { SoundEngine } from '../audio/SoundEngine';
import {
  ARENA_ENCOUNTER_PRESETS,
  MONSTER_BY_ID,
} from '../core/bestiary/monsterCatalog';
import type {
  MonsterAbilityDef,
  MonsterActiveCast,
  MonsterTelegraphSnapshot,
  MonsterTier,
} from '../core/bestiary/types';
import {
  hasLegacyStatus,
  isActorHardCC,
  LegacyCombatEngine,
  MAX_SUMMON_SLOTS,
  type LegacyCastContext,
} from '../core/legacy/LegacyCombatEngine';
import type {
  ActiveSkillCast,
  CombatActorTarget,
  CompanionActorState,
  EquippedGearMap,
  EquipSlotId,
  FriendlyCombatTarget,
  LegacyAttrKey,
  LegacyCombatEvent,
  LegacyComputedStats,
  LegacyDamageType,
  LegacyStatusEffect,
  LegacyStatusType,
} from '../core/legacy/types';
import { NavGrid } from '../core/navigation/NavGrid';
import type { DynamicObstacleCircle } from '../core/navigation/steering';
import {
  type PhysicalActorBody,
  resolveAllActorCollisions,
  resolveStaticCollisions,
} from '../core/physics/actorCollision';
import type { Vec2 } from '../core/types';
import { VfxManager } from '../engine3d/VfxManager';
import {
  HERO_CATALOG,
  type HeroId,
  WEAPON_LOADOUTS,
  type WeaponLoadoutId,
} from './AssetCatalog';
import { assetLoader } from './AssetLoader';
import { CompanionVisualManager } from './CompanionVisualManager';
import {
  buildGrandCity,
  type BuildingDoorHook,
  type CityDistrictDef,
  type GrandCityResult,
} from './GrandCityBuilder';
import type { CharacterProportionMode } from './HeroicProportions';
import { NpcActor } from './NpcActor';
import { SkeletalCharacterRig } from './SkeletalCharacterRig';
import { SkillVfxManager } from './SkillVfx';
import { SparringDummy } from './SparringDummy';
import { StatusAuraRenderer } from './StatusAuraParticles';

export type ArenaMode = 'dummies' | 'combat_pack' | 'goblin_raid' | 'undead_legion' | 'custom_bestiary';

export interface ShowcaseFloatingText {
  id: number;
  x: number;
  y: number;
  text: string;
  variant: 'normal' | 'crit' | 'magic' | 'poison' | 'heal' | 'player_hit' | 'status' | 'loot';
}

export interface GameSettings {
  autoMoveOnSelect: boolean;
  cameraFollowHero: boolean;
  showNavGrid: boolean;
  sandboxMode: boolean;
  proportionMode: CharacterProportionMode;
}

export type SelectedEntityHud =
  | {
      kind: 'enemy';
      id: string;
      archetypeId: string;
      tier: MonsterTier;
      name: string;
      hp: number;
      maxHp: number;
      state: 'alive' | 'dead' | 'resurrecting';
      distance: number;
      requiredRange: number;
      inRange: boolean;
      isHeroMoving: boolean;
      statuses: LegacyStatusEffect[];
      affinities: Partial<Record<LegacyDamageType, number>>;
      activeCast: MonsterActiveCast | null;
      aggroTargetName?: string | null;
    }
  | {
      kind: 'npc';
      id: string;
      name: string;
      title: string;
      greeting: string;
      distance: number;
      requiredRange: number;
      canInteract: boolean;
    }
  | {
      kind: 'chest';
      id: string;
      name: string;
      distance: number;
      requiredRange: number;
      canInteract: boolean;
    }
  | {
      kind: 'door';
      id: string;
      name: string;
      englishName: string;
      interiorSceneId: string;
      districtTier: BuildingDoorHook['districtTier'];
      category: BuildingDoorHook['category'];
      description: string;
      distance: number;
      requiredRange: number;
      canInteract: boolean;
      implemented: boolean;
    };

export interface ShowcaseUiState {
  ready: boolean;
  heroId: HeroId;
  loadoutId: WeaponLoadoutId;
  currentAnim: string;
  timeScale: number;
  showSkeleton: boolean;
  showHelmet: boolean;
  showCape: boolean;
  hoverKind: 'none' | 'enemy' | 'interactable';
  isMoving: boolean;
  arenaMode: ArenaMode;
  selected: SelectedEntityHud | null;
  settings: GameSettings;
  // Battleheart Legacy Character & 8+8 Skill Telemetry
  level: number;
  xp: number;
  xpToNext: number;
  gold: number;
  attributePoints: number;
  hp: number;
  maxHp: number;
  allocatedAttrs: Record<LegacyAttrKey, number>;
  stats: LegacyComputedStats;
  unlockedSkills: string[];
  equippedActives: (string | null)[];
  equippedPassives: (string | null)[];
  cooldowns: Record<string, number>;
  heroStatuses: LegacyStatusEffect[];
  activeSlotChecks: Array<{ ok: boolean; reason?: string }>;
  equippedGear: EquippedGearMap;
  ownedItemIds: string[];
  activeCast: ActiveSkillCast | null;
  isStealthed: boolean;
  aegisShield: number;
  aegisMaxShield: number;
  companion: CompanionActorState | null;
  companions: CompanionActorState[];
  usedSummonSlots: number;
  maxSummonSlots: number;
  corpseCount: number;
  currentDistrict: CityDistrictDef | null;
  districts: CityDistrictDef[];
  doorCount: number;
  bestiaryKills: Record<string, number>;
  activeEncounterLabel: string;
}

interface HomingProjectile {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  targetId: string;
  speed: number;
  kind: 'arcane' | 'arrow';
  isBowShot: boolean;
  life: number;
}

interface EnemyProjectile {
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  attackerId: string;
  targetKind: 'hero' | 'companion';
  targetId: string;
  rawDamage: number;
  damageType: LegacyDamageType;
  speed: number;
  life: number;
  reflected: boolean;
  extraDebuff?: {
    type: LegacyStatusType;
    name: string;
    duration: number;
    tickDamage?: number;
    tickDamageType?: LegacyDamageType;
  };
}

interface ActivePathDash {
  waypoints: Vec2[];
  speed: number;
  hitIds: Set<string>;
  targetId: string | null;
  baseDamage: number;
  forceCrit: boolean;
  color: number;
  trailAcc: number;
}

type SelectionRef =
  | { kind: 'enemy'; id: string }
  | { kind: 'npc'; id: string }
  | { kind: 'chest'; id: string }
  | { kind: 'door'; id: string }
  | null;

export interface ShowcaseCallbacks {
  onState: (state: ShowcaseUiState) => void;
  onFloatingText: (item: ShowcaseFloatingText) => void;
  onToast: (msg: string) => void;
  onOpenNpcDialogue: (npc: { id: string; name: string; title: string; greeting: string }) => void;
  onOpenBuildingDoor: (door: {
    id: string;
    buildingName: string;
    englishName: string;
    interiorSceneId: string;
    districtTier: BuildingDoorHook['districtTier'];
    category: BuildingDoorHook['category'];
    description: string;
    plannedFeatures: string[];
    implemented: boolean;
    quickAction?: BuildingDoorHook['quickAction'];
  }) => void;
}

const CHEST_INTERACT_RANGE = 3.0;

export class ShowcaseEngine {
  public readonly sound = new SoundEngine();
  public readonly legacy = new LegacyCombatEngine();

  private container: HTMLElement;
  private callbacks: ShowcaseCallbacks;

  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private orbitControls: OrbitControls;
  private vfx: VfxManager;
  private skillVfx: SkillVfxManager;

  private hall: GrandCityResult | null = null;
  private sunLight: THREE.DirectionalLight;
  private sunTarget = new THREE.Object3D();
  private currentDistrict: CityDistrictDef | null = null;
  private navGrid: NavGrid | null = null;
  private navDebugGroup: THREE.Group | null = null;
  private pathLine: THREE.Line;
  private pathPointsGeo: THREE.BufferGeometry;

  private hero = new SkeletalCharacterRig();
  private heroAura = new StatusAuraRenderer();
  private companionVisuals: CompanionVisualManager;
  private dummies: SparringDummy[] = [];
  private npcs: NpcActor[] = [];
  private dustPoints: THREE.Points | null = null;

  private heroPos = new THREE.Vector3(-0.6, 0.05, 3.2);
  private heroYaw = Math.PI;
  private waypoints: Vec2[] = [];
  private selected: SelectionRef = null;
  private hoverRef: SelectionRef = null;
  private manualPreviewLock = false;
  private arenaMode: ArenaMode = 'dummies';
  private activeEncounterLabel = '双人木桩（测试）';
  private bestiaryKills: Record<string, number> = {};

  private settings: GameSettings = {
    autoMoveOnSelect: false,
    cameraFollowHero: true,
    showNavGrid: false,
    sandboxMode: false,
    proportionMode: 'heroic',
  };

  private attackCooldown = 0;
  private comboIndex = 0;
  private heroRing: THREE.Mesh;

  private projectiles: HomingProjectile[] = [];
  private enemyProjectiles: EnemyProjectile[] = [];
  private activeDash: ActivePathDash | null = null;
  private arrowTemplate: THREE.Object3D | null = null;

  private raycaster = new THREE.Raycaster();
  private groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.05);
  private pointerNdc = new THREE.Vector2();
  private keys = new Set<string>();

  private hitstopTimer = 0;
  private rafId = 0;
  private lastTs = 0;
  private uiSyncAcc = 0;
  private floatingSeq = 1;
  private ready = false;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: ShowcaseCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const initW = container.clientWidth || 1280;
    const initH = container.clientHeight || 720;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(initW, initH);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x88c0ee);
    this.scene.fog = new THREE.FogExp2(0xa5cbf0, 0.00145);

    const aspect = initW / initH;
    this.camera = new THREE.PerspectiveCamera(44, aspect, 0.65, 700);
    this.camera.position.set(0, 15.5, 88.0);

    // Stylized Fantasy Post-Processing: RenderPass -> Selective UnrealBloomPass -> ACES OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.composer.setSize(initW, initH);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(initW, initH), 0.24, 0.52, 0.9);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.08;
    this.orbitControls.enablePan = false;
    this.orbitControls.minDistance = 4.2;
    this.orbitControls.maxDistance = 210.0;
    this.orbitControls.minPolarAngle = 0.22;
    this.orbitControls.maxPolarAngle = 1.32;
    this.orbitControls.rotateSpeed = 0.72;
    this.orbitControls.mouseButtons = {
      LEFT: null as unknown as THREE.MOUSE,
      MIDDLE: THREE.MOUSE.ROTATE,
      RIGHT: THREE.MOUSE.ROTATE,
    };
    this.orbitControls.target.set(0, 1.2, 41.0);
    this.orbitControls.update();

    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x8c7356, 1.18);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff2d6, 2.15);
    sun.position.set(24, 42, 26);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 195;
    const d = 48;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.04;
    this.scene.add(this.sunTarget);
    sun.target = this.sunTarget;
    this.scene.add(sun);
    this.sunLight = sun;

    const rim = new THREE.DirectionalLight(0x93c5fd, 0.55);
    rim.position.set(-28, 18, -32);
    this.scene.add(rim);

    this.createDustMotes();

    this.heroRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.76, 28),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.7,
      })
    );
    this.heroRing.rotation.x = -Math.PI / 2;
    this.heroRing.position.y = 0.08;
    // Soft grounded contact-shadow disc beneath Hero so footsteps stay anchored from every angle!
    const contactDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.64, 24),
      new THREE.MeshBasicMaterial({
        color: 0x0f172a,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    contactDisc.position.z = -0.015;
    this.heroRing.add(contactDisc);
    this.scene.add(this.heroRing);

    this.pathPointsGeo = new THREE.BufferGeometry();
    this.pathLine = new THREE.Line(
      this.pathPointsGeo,
      new THREE.LineBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.8,
      })
    );
    this.pathLine.visible = false;
    this.scene.add(this.pathLine);

    this.vfx = new VfxManager(this.scene);
    this.skillVfx = new SkillVfxManager(this.scene);
    this.companionVisuals = new CompanionVisualManager(this.scene);
    this.hero.attachHelperScene(this.scene);
    this.hero.container.add(this.heroAura.group);
    this.scene.add(this.hero.container);

    this.bindEvents();
    void this.initWorld();

    this.lastTs = performance.now();
    this.loop(this.lastTs);
  }

  private createDustMotes(): void {
    const count = 80;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 20;
      positions[i * 3 + 1] = 0.6 + Math.random() * 4.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 20;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xfef08a,
      size: 0.08,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    this.dustPoints = new THREE.Points(geo, mat);
    this.scene.add(this.dustPoints);
  }

  private async initWorld(): Promise<void> {
    try {
      const [hall, arrowObj] = await Promise.all([
        buildGrandCity(),
        assetLoader.instantiateProp('/assets/kaykit/weapons/arrow.gltf'),
      ]);
      if (this.disposed) return;

      this.hall = hall;
      this.arrowTemplate = arrowObj;
      this.legacy.worldBounds = { ...hall.bounds };
      this.skillVfx.setHeightProvider(hall.getHeightAt);
      this.vfx.setHeightProvider(hall.getHeightAt);
      this.scene.add(hall.group);

      this.heroPos.copy(hall.heroSpawn);
      this.heroYaw = Math.PI;
      this.hero.container.position.copy(this.heroPos);
      this.hero.container.rotation.y = this.heroYaw;
      this.currentDistrict = hall.getDistrictAt(this.heroPos.x, this.heroPos.z);

      this.npcs = hall.npcSpawns.map(
        (sp) =>
          new NpcActor({
            id: sp.id,
            name: sp.name,
            title: sp.title,
            spawnPos: sp.pos,
            interactRange: sp.interactRange,
            greeting: sp.greeting,
            modelVariant: sp.modelVariant,
            initialYaw: sp.initialYaw,
          })
      );
      for (const npc of this.npcs) this.scene.add(npc.container);

      await Promise.all([
        this.hero.loadHero('knight', 'sword_shield'),
        this.companionVisuals.preload(),
        ...this.npcs.map((n) => n.load()),
        this.spawnArenaEnemies('dummies'),
      ]);
      if (this.disposed) return;

      await this.hero.syncFromEquippedGear(this.legacy.equippedGear);
      this.resetCameraView('overview');
      this.ready = true;
      this.pushState();
      this.callbacks.onToast(
        `欢迎抵达「白漫城」！全城角色、怪物、武器、建筑与植被已统一为风格化 .glb 体系，并开启 ACES + 选择性泛光渲染。`
      );
    } catch (err) {
      console.error('Failed to initialize showcase:', err);
      this.callbacks.onToast('3D 资产加载失败，请检查控制台日志');
    }
  }

  private getGroundY(x: number, z: number): number {
    return this.hall ? this.hall.getHeightAt(x, z) : 0;
  }

  private rebakeNavGrid(): void {
    if (!this.hall) return;
    // 1.5m cell across 183m x 183m circular city = 122x122 cells -> <2ms A* pathfinding!
    this.navGrid = new NavGrid(this.hall.bounds, 1.5, 0.72);
    const enemyObstacles =
      this.arenaMode === 'dummies'
        ? this.dummies.map((d) => ({ x: d.pos.x, z: d.pos.z, radius: 0.62 }))
        : [];
    this.navGrid.bakeObstacles(this.hall.colliders, [
      ...this.npcs.map((n) => ({ x: n.pos.x, z: n.pos.z, radius: 0.65 })),
      ...enemyObstacles,
    ]);
    this.buildNavDebugOverlay();
  }

  public async spawnArenaEnemies(mode: ArenaMode): Promise<void> {
    const preset =
      ARENA_ENCOUNTER_PRESETS.find((p) => p.id === mode) ?? ARENA_ENCOUNTER_PRESETS[0];
    this.arenaMode = mode;
    this.activeEncounterLabel = preset.name;
    this.legacy.hp = this.legacy.stats.maxHp;
    this.setSelected(null);

    for (const d of this.dummies) {
      this.scene.remove(d.container);
      d.dispose();
    }
    this.dummies = [];

    const ac = this.hall?.arenaCenter ?? new THREE.Vector3(44.5, 7.0, 18.0);
    const makePos = (ox: number, oz: number) =>
      new THREE.Vector3(ac.x + ox, this.getGroundY(ac.x + ox, ac.z + oz) + 0.05, ac.z + oz);

    const counters: Record<string, number> = {};
    this.dummies = preset.spawns.map((sp, idx) => {
      const arch = MONSTER_BY_ID[sp.archetypeId] ?? MONSTER_BY_ID.skeleton_warrior;
      counters[arch.id] = (counters[arch.id] ?? 0) + 1;
      const totalSame = preset.spawns.filter((x) => x.archetypeId === sp.archetypeId).length;
      const suffix = totalSame > 1 ? `·${['甲', '乙', '丙', '丁', '戊'][counters[arch.id] - 1] ?? counters[arch.id]}` : '';
      return new SparringDummy({
        id: `${preset.id}_${arch.id}_${idx}`,
        archetypeId: arch.id,
        name: `${arch.name}${suffix}`,
        spawnPos: makePos(sp.offsetX, sp.offsetZ),
      });
    });

    for (const d of this.dummies) this.scene.add(d.container);
    this.rebakeNavGrid();
    await Promise.all(this.dummies.map((d) => d.load()));

    if (this.ready) {
      this.callbacks.onToast(`天空演武场已切换为【${preset.name}】！`);
      this.pushState();
    }
  }

  /**
   * Spawns any implemented Bestiary monster (1 or a squad of 3) directly into the Skyforge Arena
   * and teleports Hero to the Arena if Hero is currently far away!
   */
  public async spawnBestiaryMonster(archetypeId: string, count = 1): Promise<void> {
    const arch = MONSTER_BY_ID[archetypeId];
    if (!arch || !arch.implemented) {
      this.callbacks.onToast('该怪物将在后续 M2/M3 阶段实装！');
      return;
    }

    this.arenaMode = 'custom_bestiary';
    this.activeEncounterLabel = `${arch.name} ×${count}（图鉴试招）`;
    this.legacy.hp = this.legacy.stats.maxHp;
    this.setSelected(null);

    for (const d of this.dummies) {
      this.scene.remove(d.container);
      d.dispose();
    }
    this.dummies = [];

    const ac = this.hall?.arenaCenter ?? new THREE.Vector3(44.5, 7.0, 18.0);
    const makePos = (ox: number, oz: number) =>
      new THREE.Vector3(ac.x + ox, this.getGroundY(ac.x + ox, ac.z + oz) + 0.05, ac.z + oz);

    const offsets =
      count === 1
        ? [{ ox: 1.4, oz: 0 }]
        : [
            { ox: 1.2, oz: -2.4 },
            { ox: 2.2, oz: 0.4 },
            { ox: 0.8, oz: 2.8 },
          ];

    this.dummies = offsets.slice(0, count).map((off, idx) => {
      const suffix = count > 1 ? `·${['甲', '乙', '丙'][idx] ?? idx + 1}` : '';
      return new SparringDummy({
        id: `bestiary_${arch.id}_${idx}_${Date.now()}`,
        archetypeId: arch.id,
        name: `${arch.name}${suffix}`,
        spawnPos: makePos(off.ox, off.oz),
      });
    });

    for (const d of this.dummies) this.scene.add(d.container);
    this.rebakeNavGrid();
    await Promise.all(this.dummies.map((d) => d.load()));

    if (Math.hypot(this.heroPos.x - ac.x, this.heroPos.z - ac.z) > 16) {
      this.teleportToDistrict('jorrvaskr');
    }
    this.callbacks.onToast(
      `已从怪兽图鉴召唤【${arch.name} ×${count}】至天空演武场，注意观察弱点与施法预警！`
    );
    this.pushState();
  }

  private buildNavDebugOverlay(): void {
    if (!this.navGrid) return;
    if (this.navDebugGroup) {
      this.scene.remove(this.navDebugGroup);
    }
    const grp = new THREE.Group();
    const cellGeo = new THREE.PlaneGeometry(this.navGrid.cellSize * 0.86, this.navGrid.cellSize * 0.86);
    const blockedMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.32,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const walkMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    for (let gz = 0; gz < this.navGrid.rows; gz++) {
      for (let gx = 0; gx < this.navGrid.cols; gx++) {
        const w = this.navGrid.gridToWorld(gx, gz);
        const blocked = !this.navGrid.isCellWalkable(gx, gz);
        const tile = new THREE.Mesh(cellGeo, blocked ? blockedMat : walkMat);
        tile.rotation.x = -Math.PI / 2;
        tile.position.set(w.x, this.getGroundY(w.x, w.z) + 0.12, w.z);
        grp.add(tile);
      }
    }
    grp.visible = this.settings.showNavGrid;
    this.navDebugGroup = grp;
    this.scene.add(grp);
  }

  // =========================================================================
  // Public UI, Progression & Skill Actions
  // =========================================================================

  public updateSettings(patch: Partial<GameSettings>): void {
    const prevSandbox = this.settings.sandboxMode;
    this.settings = { ...this.settings, ...patch };
    if (this.navDebugGroup) {
      this.navDebugGroup.visible = this.settings.showNavGrid;
    }
    if (patch.sandboxMode !== undefined && patch.sandboxMode !== prevSandbox) {
      this.legacy.setSandboxMode(patch.sandboxMode);
      this.flushLegacyEvents();
    }
    if (patch.proportionMode !== undefined) {
      this.hero.setProportionMode(patch.proportionMode);
      for (const n of this.npcs) n.setProportionMode(patch.proportionMode);
    }
    this.pushState();
  }

  public unlockAllReadySkills(): void {
    this.legacy.unlockAllReadySkills();
    this.flushLegacyEvents();
    this.pushState();
  }

  public dismissCompanion(id: string): void {
    if (this.legacy.dismissCompanion(id)) {
      this.flushLegacyEvents();
      this.pushState();
    }
  }

  public allocateAttr(key: LegacyAttrKey, amount = 1): void {
    if (this.legacy.allocateAttr(key, amount)) {
      this.pushState();
    }
  }

  public resetAttrs(): void {
    this.legacy.resetAttrs();
    this.flushLegacyEvents();
    this.pushState();
  }

  public learnSkill(skillId: string): void {
    if (this.legacy.learnSkill(skillId)) {
      this.sound.playLevelUp();
      this.flushLegacyEvents();
      this.pushState();
    }
  }

  public async equipItem(itemId: string): Promise<void> {
    const ok = this.legacy.equipItem(itemId);
    this.flushLegacyEvents();
    if (ok) {
      await this.hero.syncFromEquippedGear(this.legacy.equippedGear);
      this.sound.playCoin();
    }
    this.pushState();
  }

  public async unequipSlot(slot: EquipSlotId): Promise<void> {
    const ok = this.legacy.unequipSlot(slot);
    this.flushLegacyEvents();
    if (ok) {
      await this.hero.syncFromEquippedGear(this.legacy.equippedGear);
    }
    this.pushState();
  }

  public equipSkill(slotIndex: number, skillId: string | null, kind: 'active' | 'passive'): void {
    if (this.legacy.equipSkill(slotIndex, skillId, kind)) {
      this.flushLegacyEvents();
      if (kind === 'passive') {
        void this.hero.syncFromEquippedGear(this.legacy.equippedGear);
      }
      this.pushState();
    }
  }

  public castSkillSlot(slotIndex: number): void {
    if (!this.ready) return;
    const enemiesMap = new Map<string, CombatActorTarget>();
    const allTargets = this.dummies.map((d) => {
      const ct = d.toCombatTarget();
      enemiesMap.set(d.id, ct);
      return ct;
    });

    const ctx = this.buildCastContext(allTargets, enemiesMap);
    const castOk = this.legacy.castSkillSlot(slotIndex, ctx);
    this.syncTargetsAfterLegacy(enemiesMap);
    this.flushLegacyEvents();

    if (castOk) {
      // Stop walking briefly when casting an active skill for responsive visual feel
      this.waypoints = [];
      this.updatePathLineVisual();
      this.sound.playSkill(this.legacy.equippedActives[slotIndex] ?? '');
    }
    this.pushState();
  }

  private buildCastContext(
    allTargets: CombatActorTarget[],
    enemiesMap: Map<string, CombatActorTarget>
  ): LegacyCastContext {
    const selectedEnemy =
      this.selected?.kind === 'enemy' ? enemiesMap.get(this.selected.id) ?? null : null;
    const selectedChestPos =
      this.selected?.kind === 'chest' && this.hall
        ? { x: this.hall.chestPos.x, z: this.hall.chestPos.z }
        : null;

    // Authentic Stealth aggro check: live, non-CC enemies actively targeting Hero in active combat encounters!
    const isTargetedByEnemies =
      this.arenaMode !== 'dummies' &&
      this.dummies.some(
        (d) =>
          d.state === 'alive' &&
          !isActorHardCC(d.statuses) &&
          (d.aggroTargetId === null || d.aggroTargetId === 'hero') &&
          Math.hypot(d.pos.x - this.heroPos.x, d.pos.z - this.heroPos.z) < 13.5
      );

    return {
      heroX: this.heroPos.x,
      heroZ: this.heroPos.z,
      heroYaw: this.heroYaw,
      selectedEnemy,
      selectedChestPos,
      allEnemies: allTargets,
      isTargetedByEnemies,
    };
  }

  /**
   * Auto-select the nearest remaining alive enemy when the current target dies
   * so Battleheart combat continues seamlessly without manual re-clicking!
   */
  private autoSelectNextEnemy(excludeId: string): void {
    let best: SparringDummy | null = null;
    let bestDist = 16.5;
    for (const d of this.dummies) {
      if (d.id === excludeId || d.state !== 'alive') continue;
      const dist = Math.hypot(d.pos.x - this.heroPos.x, d.pos.z - this.heroPos.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = d;
      }
    }
    if (best) {
      this.setSelected({ kind: 'enemy', id: best.id });
    } else {
      this.setSelected(null);
    }
  }

  private syncTargetsAfterLegacy(enemiesMap: Map<string, CombatActorTarget>): void {
    for (const d of this.dummies) {
      const ct = enemiesMap.get(d.id);
      if (!ct) continue;
      const died = d.syncFromCombatTarget(ct, this.heroPos);
      if (died) {
        this.onMonsterDefeated(d);
        if (this.selected?.kind === 'enemy' && this.selected.id === d.id) {
          this.autoSelectNextEnemy(d.id);
        }
      }
    }
  }

  private onMonsterDefeated(d: SparringDummy): void {
    this.bestiaryKills[d.archetypeId] = (this.bestiaryKills[d.archetypeId] ?? 0) + 1;
    // Trigger on-death signature abilities (e.g., Charbone Champion `Ashen Detonation` 3.6m fire explosion!)
    const deathAb = d.archetype.abilities.find((a) => a.isOnDeath && a.kind === 'death_flame_nova');
    if (deathAb && this.arenaMode !== 'dummies') {
      const r = deathAb.radius ?? 3.6;
      const dmg = Math.round(d.archetype.attackDamage * (deathAb.damageMult ?? 1.9));
      this.sound.playExplosion();
      this.skillVfx.spawnEventVfx({
        type: 'vfx_meteor',
        x: d.pos.x,
        z: d.pos.z,
        radius: r,
        color: 0xf97316,
      });
      this.spawnFloatingText(d.pos, `💥 ${deathAb.name}!`, 'crit');
      const attackerCt = d.toCombatTarget();
      if (Math.hypot(this.heroPos.x - d.pos.x, this.heroPos.z - d.pos.z) <= r) {
        this.legacy.applyEnemyAttackToHero(attackerCt, dmg, 'fire', {
          type: 'burn',
          name: '冥火灼烧',
          duration: 4.0,
          tickDamage: 10,
          tickDamageType: 'fire',
        });
      }
      for (const comp of this.legacy.companions) {
        if (!comp.alive) continue;
        if (Math.hypot(comp.x - d.pos.x, comp.z - d.pos.z) <= r) {
          this.legacy.applyEnemyAttackToCompanion(attackerCt, comp.id, dmg, 'fire');
        }
      }
      this.flushLegacyEvents();
    }
  }

  private flushLegacyEvents(): void {
    const events = this.legacy.consumeEvents();
    for (const ev of events) {
      this.handleLegacyEvent(ev);
    }
  }

  private handleLegacyEvent(ev: LegacyCombatEvent): void {
    if (ev.type === 'toast' && ev.text) {
      this.callbacks.onToast(ev.text);
      return;
    }

    if (ev.type === 'hero_anim' && ev.animClip) {
      this.manualPreviewLock = false;
      this.hero.playOneShot(ev.animClip, {
        fadeIn: 0.06,
        timeScale: 1.15,
        onFinish: () => {
          if (this.waypoints.length === 0) {
            this.hero.playLoop(WEAPON_LOADOUTS[this.hero.loadoutId].idleAnim, 0.16);
          }
        },
      });
      return;
    }

    if (
      ev.type === 'hero_path_dash' &&
      ev.toX !== undefined &&
      ev.toZ !== undefined &&
      ev.value !== undefined
    ) {
      // Authentic visible A* path-following Blade Rush dash (never clips through tables/pillars/walls!)
      const startPt = { x: this.heroPos.x, z: this.heroPos.z };
      const goalPt = { x: ev.toX, z: ev.toZ };
      const rawPath = this.navGrid ? this.navGrid.findPath(startPt, goalPt) : [goalPt];
      const dashWaypoints = rawPath.length > 0 ? rawPath : [goalPt];

      this.manualPreviewLock = false;
      this.waypoints = [];
      this.hero.cancelOneShot();
      this.activeDash = {
        waypoints: dashWaypoints,
        speed: 23.0,
        hitIds: new Set<string>(),
        targetId: ev.targetId ?? null,
        baseDamage: ev.value,
        forceCrit: Boolean(ev.isCrit),
        color: ev.color ?? 0x6366f1,
        trailAcc: 0,
      };
      this.sound.playSkill('fan_of_knives');
      this.updatePathLineVisual();
      return;
    }

    if ((ev.type === 'hero_teleport' || ev.type === 'hero_dash') && ev.toX !== undefined && ev.toZ !== undefined) {
      const clampedX = this.hall
        ? Math.max(this.hall.bounds.minX, Math.min(this.hall.bounds.maxX, ev.toX))
        : ev.toX;
      const clampedZ = this.hall
        ? Math.max(this.hall.bounds.minZ, Math.min(this.hall.bounds.maxZ, ev.toZ))
        : ev.toZ;
      this.heroPos.set(clampedX, this.getGroundY(clampedX, clampedZ) + 0.05, clampedZ);
      this.waypoints = [];
      this.updatePathLineVisual();
      if (this.selected?.kind === 'enemy') {
        const t = this.dummies.find((d) => d.id === this.selected?.id);
        if (t) this.heroYaw = Math.atan2(t.pos.x - clampedX, t.pos.z - clampedZ);
      }
      return;
    }

    if (ev.type === 'damage' && ev.x !== undefined && ev.z !== undefined) {
      const pos = new THREE.Vector3(ev.x, this.getGroundY(ev.x, ev.z) + 0.05, ev.z);
      if (ev.isDodged) {
        this.spawnFloatingText(pos, '闪避!', 'status');
      } else if (ev.targetKind === 'hero') {
        this.hero.triggerHitFlash(0.14);
        this.sound.playHit(false);
        this.spawnFloatingText(pos, `-${ev.value ?? 0}`, 'player_hit');
      } else if (ev.targetKind === 'companion') {
        this.sound.playHit(false);
        this.spawnFloatingText(pos, `-${ev.value ?? 0}`, 'player_hit');
      } else {
        this.sound.playHit(Boolean(ev.isCrit));
        if (ev.isCrit) this.hitstopTimer = Math.max(this.hitstopTimer, 0.025);
        const variant = ev.isCrit
          ? 'crit'
          : ev.damageType === 'poison'
            ? 'poison'
            : ev.damageType === 'fire' || ev.damageType === 'ice' || ev.damageType === 'lightning'
              ? 'magic'
              : 'normal';
        this.spawnFloatingText(pos, ev.isCrit ? `${ev.value}!` : `${ev.value}`, variant);
        this.vfx.spawnFromEvent({
          type: 'vfx',
          vfxKind: 'hit_spark',
          pos: { x: ev.x, z: ev.z },
          color: ev.isCrit ? 0xfbbf24 : ev.damageType === 'poison' ? 0x10b981 : 0x38bdf8,
        });
      }
      return;
    }

    if (ev.type === 'heal' && ev.x !== undefined && ev.z !== undefined && ev.value) {
      this.spawnFloatingText(
        new THREE.Vector3(ev.x, this.getGroundY(ev.x, ev.z) + 0.05, ev.z),
        `+${ev.value}`,
        'heal'
      );
      return;
    }

    if (ev.type === 'instant_cd' && ev.x !== undefined && ev.z !== undefined && ev.text) {
      this.sound.playLevelUp();
      this.spawnFloatingText(
        new THREE.Vector3(ev.x, this.getGroundY(ev.x, ev.z) + 0.05, ev.z),
        ev.text,
        'loot'
      );
      return;
    }

    if (ev.type === 'status' && ev.x !== undefined && ev.z !== undefined && ev.text) {
      this.spawnFloatingText(
        new THREE.Vector3(ev.x, this.getGroundY(ev.x, ev.z) + 0.05, ev.z),
        ev.text,
        'status'
      );
      return;
    }

    if (ev.type === 'gold' && ev.x !== undefined && ev.z !== undefined && ev.text) {
      this.sound.playCoin();
      this.spawnFloatingText(
        new THREE.Vector3(ev.x, this.getGroundY(ev.x, ev.z) + 0.05, ev.z),
        ev.text,
        'loot'
      );
      return;
    }

    // Visual Skill VFX
    this.skillVfx.spawnEventVfx(ev);
    if (
      ev.type === 'vfx_meteor' ||
      ev.type === 'vfx_shockwave' ||
      ev.type === 'vfx_radiance' ||
      ev.type === 'vfx_pounce' ||
      ev.type === 'vfx_quake' ||
      ev.type === 'vfx_ki_blast' ||
      ev.type === 'vfx_calamity' ||
      ev.type === 'vfx_corpse_explosion' ||
      ev.type === 'vfx_soul_mass' ||
      ev.type === 'vfx_backlash'
    ) {
      this.sound.playExplosion();
    } else if (
      ev.type === 'vfx_chain_lightning' ||
      ev.type === 'vfx_holy_chain' ||
      ev.type === 'vfx_time_stop' ||
      ev.type === 'vfx_reflect' ||
      ev.type === 'vfx_wind_walk' ||
      ev.type === 'vfx_ki_shot' ||
      ev.type === 'vfx_ghost_hand' ||
      ev.type === 'vfx_silence' ||
      ev.type === 'vfx_aegis' ||
      ev.type === 'vfx_horror' ||
      ev.type === 'vfx_slay_living'
    ) {
      this.sound.playSkill('arcane_blink');
    } else if (
      ev.type === 'vfx_cleanse' ||
      ev.type === 'vfx_pet_summon' ||
      ev.type === 'vfx_sleep' ||
      ev.type === 'vfx_hex' ||
      ev.type === 'vfx_charm' ||
      ev.type === 'vfx_song' ||
      ev.type === 'vfx_lullaby' ||
      ev.type === 'vfx_drain_life'
    ) {
      this.sound.playHeal();
    } else if (
      ev.type === 'vfx_arrow_shot' ||
      ev.type === 'vfx_barrage' ||
      ev.type === 'vfx_shuriken' ||
      ev.type === 'vfx_whirlwind' ||
      ev.type === 'vfx_blade_rush'
    ) {
      this.sound.playSkill('fan_of_knives');
    }
  }

  public teleportToDistrict(districtId: string): void {
    if (!this.hall) return;
    const target = this.hall.districts.find((d) => d.id === districtId);
    if (!target) return;

    const tx = target.teleportPos.x;
    const tz = target.teleportPos.z;
    const ty = this.getGroundY(tx, tz) + 0.05;
    this.heroPos.set(tx, ty, tz);
    this.heroYaw = target.teleportYaw;
    this.waypoints = [];
    this.activeDash = null;
    this.updatePathLineVisual();
    this.hero.container.position.copy(this.heroPos);
    this.hero.container.rotation.y = this.heroYaw;

    // Bring living companions neatly along with Hero!
    this.legacy.companions.forEach((c, idx) => {
      if (!c.alive) return;
      c.x = tx + Math.cos(idx * 1.4) * 1.8;
      c.z = tz + Math.sin(idx * 1.4) * 1.8;
    });

    this.currentDistrict = target;
    this.settings.cameraFollowHero = true;
    this.resetCameraView('overview');
    this.sound.playSkill('arcane_blink');
    this.callbacks.onToast(`已抵达【${target.tier} · ${target.name}】`);
    this.pushState();
  }

  public resetCameraView(preset: 'overview' | 'closeup' | 'panorama'): void {
    if (preset === 'panorama') {
      this.settings.cameraFollowHero = false;
      this.orbitControls.target.set(0, 14.0, -4);
      this.camera.position.set(70, 78, 146);
      this.orbitControls.update();
      this.pushState();
      return;
    }

    const focus = this.settings.cameraFollowHero
      ? new THREE.Vector3(this.heroPos.x, this.heroPos.y + 1.1, this.heroPos.z)
      : new THREE.Vector3(0, 4.6, 0);

    this.orbitControls.target.copy(focus);
    if (preset === 'closeup') {
      const fx = Math.sin(this.heroYaw);
      const fz = Math.cos(this.heroYaw);
      this.camera.position.set(
        focus.x + fx * 4.4 + fz * 1.5,
        focus.y + 1.8,
        focus.z + fz * 4.4 - fx * 1.5
      );
    } else {
      // Crisp elevated third-person view clear of the South Gatehouse lintel!
      this.camera.position.set(focus.x, focus.y + 13.5, focus.z + 12.2);
    }
    this.orbitControls.update();
  }

  public async setHero(heroId: HeroId): Promise<void> {
    this.manualPreviewLock = false;
    const def = HERO_CATALOG[heroId];
    await this.hero.loadHero(heroId, def.defaultLoadout);
    await this.hero.syncFromEquippedGear(this.legacy.equippedGear);
    this.vfx.spawnFromEvent({
      type: 'vfx',
      vfxKind: 'heal_pulse',
      pos: { x: this.heroPos.x, z: this.heroPos.z },
      radius: 1.5,
      color: 0xfbbf24,
    });
    this.sound.playHeal();
    this.pushState();
  }

  public async setWeaponLoadout(loadoutId: WeaponLoadoutId): Promise<void> {
    this.manualPreviewLock = false;
    this.attackCooldown = Math.min(this.attackCooldown, 0.25);
    this.legacy.applyWeaponPreset(loadoutId, this.settings.sandboxMode);
    this.flushLegacyEvents();
    await this.hero.syncFromEquippedGear(this.legacy.equippedGear);
    this.vfx.spawnFromEvent({
      type: 'vfx',
      vfxKind: 'hit_spark',
      pos: { x: this.heroPos.x, z: this.heroPos.z },
      color: WEAPON_LOADOUTS[loadoutId].slashColor,
    });
    this.sound.playCoin();
    this.pushState();
  }

  public setTimeScale(scale: number): void {
    this.hero.globalTimeScale = scale;
    this.pushState();
  }

  public setShowSkeleton(show: boolean): void {
    this.hero.setShowSkeleton(show);
    this.pushState();
  }

  public setShowHelmet(show: boolean): void {
    this.hero.setShowHelmet(show);
    this.pushState();
  }

  public setShowCape(show: boolean): void {
    this.hero.setShowCape(show);
    this.pushState();
  }

  public clearSelection(): void {
    this.setSelected(null);
  }

  public triggerSelectedInteraction(): boolean {
    if (!this.selected || !this.ready) return false;

    if (this.selected.kind === 'npc') {
      const npc = this.npcs.find((n) => n.id === this.selected?.id);
      if (!npc) return false;
      const dist = Math.hypot(npc.pos.x - this.heroPos.x, npc.pos.z - this.heroPos.z);
      if (dist > npc.interactRange) {
        this.callbacks.onToast(`距离太远，请先移动到 ${npc.interactRange.toFixed(1)}m 内再对话！`);
        return false;
      }
      this.waypoints = [];
      this.updatePathLineVisual();
      this.legacy.cancelActiveCast(true);
      if (this.legacy.breakStealth('对话打破潜行')) {
        this.flushLegacyEvents();
      }
      this.heroYaw = Math.atan2(npc.pos.x - this.heroPos.x, npc.pos.z - this.heroPos.z);
      npc.playGreeting();
      this.sound.playHeal();
      this.callbacks.onOpenNpcDialogue({
        id: npc.id,
        name: npc.name,
        title: npc.title,
        greeting: npc.greeting,
      });
      this.pushState();
      return true;
    }

    if (this.selected.kind === 'chest' && this.hall) {
      const chestPos = this.hall.chestPos;
      const dist = Math.hypot(chestPos.x - this.heroPos.x, chestPos.z - this.heroPos.z);
      if (dist > CHEST_INTERACT_RANGE) {
        this.callbacks.onToast(`距离太远，请先移动到 ${CHEST_INTERACT_RANGE.toFixed(1)}m 内开启宝箱！`);
        return false;
      }
      this.waypoints = [];
      this.updatePathLineVisual();
      this.legacy.cancelActiveCast(true);
      if (this.legacy.breakStealth('开启宝箱打破潜行')) {
        this.flushLegacyEvents();
      }
      this.openChestNow();
      this.pushState();
      return true;
    }

    if (this.selected.kind === 'door' && this.hall) {
      const door = this.hall.doorHooks.find((h) => h.id === this.selected?.id);
      if (!door) return false;
      const dist = Math.hypot(door.doorPos.x - this.heroPos.x, door.doorPos.z - this.heroPos.z);
      if (dist > door.interactRange) {
        this.callbacks.onToast(`距离太远，请先走近至 ${door.interactRange.toFixed(1)}m 内进入【${door.buildingName}】！`);
        return false;
      }
      this.waypoints = [];
      this.updatePathLineVisual();
      this.legacy.cancelActiveCast(true);
      if (this.legacy.breakStealth('进入建筑打破潜行')) {
        this.flushLegacyEvents();
      }
      this.heroYaw = Math.atan2(door.doorPos.x - this.heroPos.x, door.doorPos.z - this.heroPos.z);
      this.sound.playSkill('arcane_blink');
      this.callbacks.onOpenBuildingDoor({
        id: door.id,
        buildingName: door.buildingName,
        englishName: door.englishName,
        interiorSceneId: door.interiorSceneId,
        districtTier: door.districtTier,
        category: door.category,
        description: door.description,
        plannedFeatures: door.plannedFeatures,
        implemented: door.implemented,
        quickAction: door.quickAction,
      });
      this.pushState();
      return true;
    }

    return false;
  }

  public playPreviewAnimation(clipName: string, loop: boolean): void {
    this.waypoints = [];
    this.updatePathLineVisual();
    this.setSelected(null);
    if (loop) {
      this.manualPreviewLock = true;
      this.hero.playLoop(clipName, 0.14);
    } else {
      this.manualPreviewLock = false;
      this.hero.playOneShot(clipName, {
        fadeIn: 0.08,
        onFinish: () => {
          this.hero.playLoop(WEAPON_LOADOUTS[this.hero.loadoutId].idleAnim, 0.18);
          this.pushState();
        },
      });
    }
    this.pushState();
  }

  // =========================================================================
  // Selection, A* Path / Teleport Dispatch & Single-Target Basic Auto-Attack
  // =========================================================================

  private setSelected(next: SelectionRef): void {
    this.selected = next;
    for (const d of this.dummies) {
      d.setSelected(next?.kind === 'enemy' && next.id === d.id);
    }
    for (const n of this.npcs) {
      n.setSelected(next?.kind === 'npc' && next.id === n.id);
    }
    this.syncChestRingVisuals();
    this.pushState();
  }

  private syncChestRingVisuals(): void {
    if (!this.hall) return;
    const isSel = this.selected?.kind === 'chest';
    const isHov = this.hoverRef?.kind === 'chest';
    this.hall.chestLockRing.visible = isSel;
    if (isSel) {
      this.hall.chestRingMat.color.setHex(0x38bdf8);
      this.hall.chestRingMat.opacity = 0.72;
    } else if (isHov) {
      this.hall.chestRingMat.color.setHex(0xfde047);
      this.hall.chestRingMat.opacity = 0.65;
    } else {
      this.hall.chestRingMat.color.setHex(0xfbbf24);
      this.hall.chestRingMat.opacity = 0.3;
    }

    for (const h of this.hall.doorHooks) {
      const dSel = this.selected?.kind === 'door' && this.selected.id === h.id;
      const dHov = this.hoverRef?.kind === 'door' && this.hoverRef.id === h.id;
      h.lockRing.visible = dSel;
      if (dSel) {
        h.ringMat.color.setHex(0x38bdf8);
        h.ringMat.opacity = 0.85;
      } else if (dHov) {
        h.ringMat.color.setHex(0xfef08a);
        h.ringMat.opacity = 0.75;
      } else {
        h.ringMat.color.setHex(0xfbbf24);
        h.ringMat.opacity = 0.42;
      }
    }
  }

  private commandMoveTo(goal: Vec2): void {
    this.manualPreviewLock = false;
    if (this.activeDash) return; // Let brief high-speed Blade Rush finish smoothly along its A* path
    // Moving during a skill cast windup cancels the windup cleanly without wasting CD!
    if (this.legacy.cancelActiveCast()) {
      this.flushLegacyEvents();
    }
    if (this.hero.isInOneShot()) {
      this.hero.cancelOneShot();
    }

    // Authentic Wizard `Teleport` (5-charge instant blink on movement clicks!)
    if (this.legacy.tryConsumeTeleportCharge()) {
      const snapped = this.navGrid?.findPath({ x: this.heroPos.x, z: this.heroPos.z }, goal);
      const dest = snapped && snapped.length > 0 ? snapped[snapped.length - 1] : goal;
      this.skillVfx.spawnEventVfx({
        type: 'vfx_stealth',
        x: this.heroPos.x,
        z: this.heroPos.z,
        color: 0x818cf8,
      });
      this.heroPos.set(dest.x, this.getGroundY(dest.x, dest.z) + 0.05, dest.z);
      this.waypoints = [];
      this.updatePathLineVisual();
      this.skillVfx.spawnEventVfx({
        type: 'vfx_stealth',
        x: dest.x,
        z: dest.z,
        color: 0xa5b4fc,
      });
      this.sound.playSkill('arcane_blink');
      this.pushState();
      return;
    }

    if (this.navGrid) {
      const path = this.navGrid.findPath({ x: this.heroPos.x, z: this.heroPos.z }, goal);
      this.waypoints = path;
      if (path.length > 0) {
        this.vfx.showMoveClick(path[path.length - 1]);
      }
    } else {
      this.waypoints = [goal];
      this.vfx.showMoveClick(goal);
    }
    this.updatePathLineVisual();
    this.pushState();
  }

  private updatePathLineVisual(): void {
    const activePts = this.activeDash ? this.activeDash.waypoints : this.waypoints;
    if (activePts.length === 0) {
      this.pathLine.visible = false;
      return;
    }
    // Densely resample each segment every ~0.85m so the path line hugs 7m & 8m stair ramps smoothly!
    const pts: THREE.Vector3[] = [];
    let prevX = this.heroPos.x;
    let prevZ = this.heroPos.z;
    pts.push(new THREE.Vector3(prevX, this.getGroundY(prevX, prevZ) + 0.24, prevZ));

    for (const wp of activePts) {
      const segLen = Math.hypot(wp.x - prevX, wp.z - prevZ);
      const subSteps = Math.max(1, Math.ceil(segLen / 0.85));
      for (let s = 1; s <= subSteps; s++) {
        const t = s / subSteps;
        const sx = prevX + (wp.x - prevX) * t;
        const sz = prevZ + (wp.z - prevZ) * t;
        pts.push(new THREE.Vector3(sx, this.getGroundY(sx, sz) + 0.24, sz));
      }
      prevX = wp.x;
      prevZ = wp.z;
    }
    this.pathPointsGeo.setFromPoints(pts);
    this.pathLine.visible = true;
  }

  private performAutoAttackOn(target: SparringDummy): void {
    const loadout = WEAPON_LOADOUTS[this.hero.loadoutId];
    const weapon = this.legacy.weapon;
    const dist = Math.hypot(target.pos.x - this.heroPos.x, target.pos.z - this.heroPos.z);

    // Authentic Battleheart Legacy Hybrid Melee + Off-Hand Bow Switching:
    // Close range -> swing main-hand melee weapon; Far range -> draw off-hand bow!
    const useBowShot = weapon.isBow && (weapon.isUnarmed || dist > weapon.meleeRange);
    const useStaffCast = weapon.isStaff && !useBowShot;
    const isRangedShot = useBowShot || useStaffCast;

    const clip = useBowShot
      ? '2H_Ranged_Shoot'
      : useStaffCast
        ? 'Spellcast_Shoot'
        : loadout.comboAnims[this.comboIndex % loadout.comboAnims.length];
    if (!isRangedShot) {
      this.comboIndex = (this.comboIndex + 1) % loadout.comboAnims.length;
    }

    const baseInterval = useBowShot ? weapon.bowAttackInterval : weapon.attackInterval;
    this.heroYaw = Math.atan2(target.pos.x - this.heroPos.x, target.pos.z - this.heroPos.z);
    this.attackCooldown = baseInterval / Math.max(0.5, this.legacy.stats.attackSpeed);

    const targetId = target.id;
    const animSpeed = Math.min(1.8, (baseInterval < 0.75 ? 1.22 : 1.05) * this.legacy.stats.attackSpeed);
    this.hero.playOneShot(clip, {
      fadeIn: 0.07,
      timeScale: animSpeed,
      hitNormalizedTime: isRangedShot ? 0.36 : 0.4,
      onHitFrame: () => {
        if (this.waypoints.length > 0 || this.legacy.activeCast) return;
        const lockedTarget = this.dummies.find((d) => d.id === targetId);
        if (!lockedTarget || lockedTarget.state !== 'alive') return;

        if (isRangedShot) {
          this.spawnSingleTargetProjectile(
            lockedTarget,
            useBowShot ? 'arrow' : 'arcane',
            useBowShot
          );
        } else {
          this.sound.playSlash();
          const enemiesMap = new Map<string, CombatActorTarget>();
          const allTargets = this.dummies.map((d) => {
            const ct = d.toCombatTarget();
            enemiesMap.set(d.id, ct);
            return ct;
          });
          const targetCt = enemiesMap.get(lockedTarget.id)!;
          this.legacy.resolveBasicAttackHit(targetCt, {
            isBowShot: false,
            allEnemies: allTargets,
          });
          this.syncTargetsAfterLegacy(enemiesMap);
          this.flushLegacyEvents();
        }
      },
      onFinish: () => {
        if (this.waypoints.length === 0) {
          this.hero.playLoop(loadout.idleAnim, 0.14);
          this.pushState();
        }
      },
    });
    this.pushState();
  }

  private spawnSingleTargetProjectile(
    target: SparringDummy,
    kind: 'arcane' | 'arrow',
    isBowShot = false
  ): void {
    const origin = this.hero.getWeaponTipWorldPos(isBowShot);
    let mesh: THREE.Object3D;

    if (kind === 'arrow' && this.arrowTemplate) {
      mesh = this.arrowTemplate.clone(true);
      mesh.scale.setScalar(1.25);
      mesh.rotation.y = this.heroYaw;
      this.sound.playSkill('fan_of_knives');
    } else if (kind === 'arrow') {
      const bolt = new THREE.Mesh(
        new THREE.ConeGeometry(0.1, 0.85, 5),
        new THREE.MeshBasicMaterial({ color: 0x34d399 })
      );
      bolt.rotation.x = Math.PI / 2;
      mesh = new THREE.Group();
      mesh.add(bolt);
      mesh.rotation.y = this.heroYaw;
      this.sound.playSkill('fan_of_knives');
    } else {
      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.22, 1),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
      );
      const glow = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 10, 8),
        new THREE.MeshBasicMaterial({
          color: 0x93c5fd,
          transparent: true,
          opacity: 0.45,
          depthWrite: false,
        })
      );
      grp.add(core, glow);
      mesh = grp;
      this.sound.playSkill('arcane_blink');
    }

    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      pos: origin.clone(),
      targetId: target.id,
      speed: kind === 'arrow' ? 23 : 16,
      kind,
      isBowShot,
      life: 0,
    });
  }

  private spawnEnemyProjectile(
    attacker: SparringDummy,
    target: FriendlyCombatTarget,
    rawDamage: number,
    damageType: LegacyDamageType,
    projectileKind: 'shadow' | 'arrow' | 'poison' | 'frost' = 'shadow',
    extraDebuff?: EnemyProjectile['extraDebuff']
  ): void {
    const origin = new THREE.Vector3(attacker.pos.x, attacker.pos.y + 1.3, attacker.pos.z);
    let mesh: THREE.Object3D;

    if (projectileKind === 'arrow' && this.arrowTemplate) {
      mesh = this.arrowTemplate.clone(true);
      mesh.scale.setScalar(1.2);
      mesh.rotation.y = Math.atan2(target.x - attacker.pos.x, target.z - attacker.pos.z);
      this.sound.playSkill('fan_of_knives');
    } else {
      const colorMap: Record<typeof projectileKind, [number, number]> = {
        shadow: [0xa855f7, 0xc084fc],
        poison: [0x22c55e, 0x86efac],
        frost: [0x38bdf8, 0xbae6fd],
        arrow: [0xfbbf24, 0xfef08a],
      };
      const [coreHex, haloHex] = colorMap[projectileKind];
      const grp = new THREE.Group();
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.24, 1),
        new THREE.MeshBasicMaterial({ color: coreHex })
      );
      const halo = new THREE.Mesh(
        new THREE.SphereGeometry(0.38, 10, 8),
        new THREE.MeshBasicMaterial({
          color: haloHex,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        })
      );
      grp.add(core, halo);
      mesh = grp;
    }
    mesh.position.copy(origin);
    this.scene.add(mesh);

    this.enemyProjectiles.push({
      mesh,
      pos: origin,
      attackerId: attacker.id,
      targetKind: target.kind,
      targetId: target.id,
      rawDamage,
      damageType,
      speed: projectileKind === 'arrow' ? 16.5 : 10.8,
      life: 0,
      reflected: false,
      extraDebuff,
    });
  }

  /**
   * Executes a completed Bestiary Monster Skill (Goblin Shaman Mend, Brute Leap Slam,
   * Skeleton Whirlwind, Crypt Wraith Howl, Venom Arrow, Frost Orb, Piercing Arrow, etc.)!
   */
  private handleMonsterAbilityComplete(
    attacker: SparringDummy,
    ability: MonsterAbilityDef,
    castTargetId: string | null,
    targetX: number,
    targetZ: number
  ): void {
    const baseDmg = Math.round(attacker.archetype.attackDamage * (ability.damageMult ?? 1.4));
    const dmgType = ability.damageType ?? attacker.archetype.damageType;
    const attackerCt = attacker.toCombatTarget();
    const friendlies = this.legacy.getFriendlyCombatTargets(this.heroPos.x, this.heroPos.z);

    if (ability.kind === 'heal_ally') {
      const ally =
        this.dummies.find((x) => x.id === castTargetId && x.state === 'alive') ?? attacker;
      const healAmt = ally.healByAbility(ally.maxHp * (ability.healRatio ?? 0.3));
      this.sound.playHeal();
      this.skillVfx.spawnEventVfx({
        type: 'vfx_cleanse',
        x: ally.pos.x,
        z: ally.pos.z,
        radius: 1.8,
        color: 0x22c55e,
      });
      this.spawnFloatingText(ally.pos, `+${healAmt} 部落治疗!`, 'heal');
      return;
    }

    if (ability.kind === 'leap_slam') {
      const destX = this.hall
        ? Math.max(this.hall.bounds.minX, Math.min(this.hall.bounds.maxX, targetX))
        : targetX;
      const destZ = this.hall
        ? Math.max(this.hall.bounds.minZ, Math.min(this.hall.bounds.maxZ, targetZ))
        : targetZ;
      attacker.pos.set(destX, this.getGroundY(destX, destZ) + 0.05, destZ);
      attacker.container.position.copy(attacker.pos);
      const r = ability.radius ?? 3.0;
      this.sound.playExplosion();
      this.skillVfx.spawnEventVfx({
        type: 'vfx_pounce',
        x: destX,
        z: destZ,
        radius: r,
        color: 0xef4444,
      });
      this.spawnFloatingText(attacker.pos, `💥 ${ability.name}!`, 'status');
      this.applyMonsterAoE(attackerCt, destX, destZ, r, baseDmg, dmgType, ability.statusEffect);
      return;
    }

    if (ability.kind === 'whirlwind_cleave' || ability.kind === 'wraith_terror') {
      const r = ability.radius ?? 3.6;
      const isWraith = ability.kind === 'wraith_terror';
      if (isWraith) this.sound.playSkill('arcane_blink');
      else this.sound.playSlash();
      this.skillVfx.spawnEventVfx({
        type: isWraith ? 'vfx_horror' : 'vfx_whirlwind',
        x: attacker.pos.x,
        z: attacker.pos.z,
        radius: r,
        color: ability.telegraphColor ?? (isWraith ? 0xa855f7 : 0xf43f5e),
      });
      this.spawnFloatingText(attacker.pos, ability.name, 'status');
      this.applyMonsterAoE(
        attackerCt,
        attacker.pos.x,
        attacker.pos.z,
        r,
        baseDmg,
        dmgType,
        ability.statusEffect
      );
      return;
    }

    const chosenTarget =
      friendlies.find((f) => f.id === castTargetId && f.alive) ??
      friendlies.find((f) => f.alive) ??
      null;
    if (!chosenTarget) return;

    if (
      ability.kind === 'poison_bolt' ||
      ability.kind === 'frost_bolt' ||
      ability.kind === 'piercing_shot'
    ) {
      const pKind =
        ability.kind === 'poison_bolt'
          ? 'poison'
          : ability.kind === 'frost_bolt'
            ? 'frost'
            : 'arrow';
      this.spawnEnemyProjectile(attacker, chosenTarget, baseDmg, dmgType, pKind, ability.statusEffect);
      return;
    }

    // Melee bursts (`quick_flurry`, `shield_bash`)
    this.sound.playSlash();
    if (chosenTarget.kind === 'hero') {
      this.legacy.applyEnemyAttackToHero(attackerCt, baseDmg, dmgType, ability.statusEffect);
      attacker.syncFromCombatTarget(attackerCt, this.heroPos);
    } else {
      this.legacy.applyEnemyAttackToCompanion(attackerCt, chosenTarget.id, baseDmg, dmgType);
    }
    this.flushLegacyEvents();
  }

  private applyMonsterAoE(
    attackerCt: CombatActorTarget,
    cx: number,
    cz: number,
    radius: number,
    damage: number,
    damageType: LegacyDamageType,
    debuff?: MonsterAbilityDef['statusEffect']
  ): void {
    if (Math.hypot(this.heroPos.x - cx, this.heroPos.z - cz) <= radius) {
      this.legacy.applyEnemyAttackToHero(attackerCt, damage, damageType, debuff);
    }
    for (const comp of this.legacy.companions) {
      if (!comp.alive) continue;
      if (Math.hypot(comp.x - cx, comp.z - cz) <= radius) {
        this.legacy.applyEnemyAttackToCompanion(attackerCt, comp.id, damage, damageType);
      }
    }
    this.flushLegacyEvents();
  }

  private handleMonsterPassiveAura(attacker: SparringDummy, ability: MonsterAbilityDef): void {
    const r = ability.radius ?? 3.0;
    const dmg = Math.round(attacker.archetype.attackDamage * (ability.damageMult ?? 0.4));
    const nearHero = Math.hypot(this.heroPos.x - attacker.pos.x, this.heroPos.z - attacker.pos.z) <= r;
    const nearComp = this.legacy.companions.some(
      (c) => c.alive && Math.hypot(c.x - attacker.pos.x, c.z - attacker.pos.z) <= r
    );
    if (!nearHero && !nearComp) return;
    this.skillVfx.spawnEventVfx({
      type: 'vfx_shockwave',
      x: attacker.pos.x,
      z: attacker.pos.z,
      radius: r,
      color: 0xf97316,
    });
    this.applyMonsterAoE(attacker.toCombatTarget(), attacker.pos.x, attacker.pos.z, r, dmg, 'fire');
  }

  // =========================================================================
  // Pointer Picking & Keyboard Shortcuts (1~8 Skills, E Interact, Esc Clear)
  // =========================================================================

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    const canvas = this.renderer.domElement;
    canvas.addEventListener('pointermove', this.handlePointerMove);
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handleResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  };

  private handleContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'Escape') {
      this.setSelected(null);
    } else if (e.code === 'KeyE') {
      this.triggerSelectedInteraction();
    } else if (e.code >= 'Digit1' && e.code <= 'Digit8') {
      const idx = Number(e.code.replace('Digit', '')) - 1;
      this.castSkillSlot(idx);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private pickUnderPointer(clientX: number, clientY: number): {
    groundPoint: Vec2 | null;
    entity: SelectionRef;
  } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    const pickTargets: THREE.Object3D[] = [
      ...this.dummies.filter((d) => d.state === 'alive').map((d) => d.container),
      ...this.npcs.map((n) => n.container),
      ...(this.hall ? this.hall.doorHooks.map((h) => h.meshGroup) : []),
    ];
    if (this.hall?.chestObject) {
      pickTargets.push(this.hall.chestObject);
    }

    const hits = this.raycaster.intersectObjects(pickTargets, true);
    if (hits.length > 0) {
      let cur: THREE.Object3D | null = hits[0].object;
      while (cur) {
        if (cur.userData?.dummyId) {
          return { groundPoint: null, entity: { kind: 'enemy', id: cur.userData.dummyId } };
        }
        if (cur.userData?.npcId) {
          return { groundPoint: null, entity: { kind: 'npc', id: cur.userData.npcId } };
        }
        if (cur.userData?.doorId) {
          return { groundPoint: null, entity: { kind: 'door', id: cur.userData.doorId } };
        }
        if (cur.userData?.chestId) {
          return { groundPoint: null, entity: { kind: 'chest', id: cur.userData.chestId } };
        }
        cur = cur.parent;
      }
    }

    const hitPt = new THREE.Vector3();
    // Multi-tier 3D Raycast directly against walkable terrace slabs, stairs, and bridges!
    let foundGround = false;
    if (this.hall && this.hall.walkableMeshes.length > 0) {
      const groundHits = this.raycaster.intersectObjects(this.hall.walkableMeshes, false);
      if (groundHits.length > 0) {
        hitPt.copy(groundHits[0].point);
        foundGround = true;
      }
    }
    if (!foundGround) {
      this.groundPlane.constant = -this.heroPos.y;
      if (!this.raycaster.ray.intersectPlane(this.groundPlane, hitPt)) {
        return { groundPoint: null, entity: null };
      }
    }

    for (const d of this.dummies) {
      if (d.state !== 'alive') continue;
      if (Math.hypot(hitPt.x - d.pos.x, hitPt.z - d.pos.z) < 1.1) {
        return { groundPoint: { x: hitPt.x, z: hitPt.z }, entity: { kind: 'enemy', id: d.id } };
      }
    }
    for (const n of this.npcs) {
      if (Math.hypot(hitPt.x - n.pos.x, hitPt.z - n.pos.z) < 1.1) {
        return { groundPoint: { x: hitPt.x, z: hitPt.z }, entity: { kind: 'npc', id: n.id } };
      }
    }
    if (
      this.hall &&
      Math.hypot(hitPt.x - this.hall.chestPos.x, hitPt.z - this.hall.chestPos.z) < 1.25
    ) {
      return {
        groundPoint: { x: hitPt.x, z: hitPt.z },
        entity: { kind: 'chest', id: 'royal_chest' },
      };
    }
    if (this.hall) {
      for (const h of this.hall.doorHooks) {
        if (Math.hypot(hitPt.x - h.doorPos.x, hitPt.z - h.doorPos.z) < 1.45) {
          return {
            groundPoint: { x: hitPt.x, z: hitPt.z },
            entity: { kind: 'door', id: h.id },
          };
        }
      }
    }

    return { groundPoint: { x: hitPt.x, z: hitPt.z }, entity: null };
  }

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.ready) return;
    const pick = this.pickUnderPointer(e.clientX, e.clientY);
    const same =
      pick.entity?.kind === this.hoverRef?.kind && pick.entity?.id === this.hoverRef?.id;
    if (!same) {
      this.hoverRef = pick.entity;
      for (const d of this.dummies) {
        d.setHovered(pick.entity?.kind === 'enemy' && pick.entity.id === d.id);
      }
      for (const n of this.npcs) {
        n.setHovered(pick.entity?.kind === 'npc' && pick.entity.id === n.id);
      }
      this.syncChestRingVisuals();
      this.pushState();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.ready || e.button !== 0) return;

    const pick = this.pickUnderPointer(e.clientX, e.clientY);

    if (pick.entity) {
      this.manualPreviewLock = false;
      this.setSelected(pick.entity);
      const targetPos = this.getEntityPosition(pick.entity);
      if (targetPos) {
        this.vfx.spawnFromEvent({
          type: 'vfx',
          vfxKind: 'hit_spark',
          pos: { x: targetPos.x, z: targetPos.z },
          color: pick.entity.kind === 'enemy' ? 0xef4444 : 0x38bdf8,
        });
      }
      if (this.settings.autoMoveOnSelect && targetPos) {
        this.commandMoveTowardEntity(pick.entity, targetPos);
      }
      return;
    }

    if (pick.groundPoint) {
      this.commandMoveTo(pick.groundPoint);
    }
  };

  private getEntityPosition(ref: SelectionRef): THREE.Vector3 | null {
    if (!ref) return null;
    if (ref.kind === 'enemy') {
      return this.dummies.find((d) => d.id === ref.id)?.pos ?? null;
    }
    if (ref.kind === 'npc') {
      return this.npcs.find((n) => n.id === ref.id)?.pos ?? null;
    }
    if (ref.kind === 'chest' && this.hall) {
      return this.hall.chestPos;
    }
    if (ref.kind === 'door' && this.hall) {
      return this.hall.doorHooks.find((h) => h.id === ref.id)?.doorPos ?? null;
    }
    return null;
  }

  private commandMoveTowardEntity(ref: NonNullable<SelectionRef>, targetPos: THREE.Vector3): void {
    const desiredRange =
      ref.kind === 'enemy'
        ? this.legacy.weapon.attackRange * 0.85
        : CHEST_INTERACT_RANGE * 0.72;

    const dx = this.heroPos.x - targetPos.x;
    const dz = this.heroPos.z - targetPos.z;
    const curDist = Math.hypot(dx, dz);
    if (curDist <= desiredRange) return;

    const goalX = targetPos.x + (dx / Math.max(0.01, curDist)) * desiredRange;
    const goalZ = targetPos.z + (dz / Math.max(0.01, curDist)) * desiredRange;
    this.commandMoveTo({ x: goalX, z: goalZ });
  }

  private spawnFloatingText(
    worldPos: THREE.Vector3,
    text: string,
    variant: ShowcaseFloatingText['variant']
  ): void {
    const v = new THREE.Vector3(worldPos.x, worldPos.y + 2.2, worldPos.z);
    v.project(this.camera);
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.callbacks.onFloatingText({
      id: this.floatingSeq++,
      x: (v.x * 0.5 + 0.5) * w + (Math.random() - 0.5) * 26,
      y: (-v.y * 0.5 + 0.5) * h,
      text,
      variant,
    });
  }

  private openChestNow(): void {
    if (!this.hall) return;
    const chestPos = this.hall.chestPos;
    this.heroYaw = Math.atan2(chestPos.x - this.heroPos.x, chestPos.z - this.heroPos.z);
    this.hero.playOneShot('Interact', {
      fadeIn: 0.08,
      hitNormalizedTime: 0.5,
      onHitFrame: () => {
        this.legacy.gold += 100;
        this.sound.playLevelUp();
        this.vfx.spawnFromEvent({
          type: 'vfx',
          vfxKind: 'level_up',
          pos: { x: chestPos.x, z: chestPos.z },
          radius: 1.7,
          color: 0xfbbf24,
        });
        this.spawnFloatingText(chestPos, '开启皇家宝箱 +100G!', 'loot');
        this.pushState();
      },
      onFinish: () => {
        this.hero.playLoop(WEAPON_LOADOUTS[this.hero.loadoutId].idleAnim, 0.18);
        this.pushState();
      },
    });
  }

  // =========================================================================
  // Main Render & Simulation Loop
  // =========================================================================

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = Math.min(0.05, (now - this.lastTs) / 1000);
    this.lastTs = now;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.composer.render();
      return;
    }

    const scaledDt = rawDt * this.hero.globalTimeScale;

    if (this.ready) {
      // Tick Battleheart Legacy combat engine (cooldowns, Victory Banner, Blizzard, DoTs, CCs)
      const enemiesMap = new Map<string, CombatActorTarget>();
      const allTargets = this.dummies.map((d) => {
        const ct = d.toCombatTarget();
        enemiesMap.set(d.id, ct);
        return ct;
      });
      this.legacy.tick(
        scaledDt,
        this.heroPos.x,
        this.heroPos.z,
        allTargets,
        this.selected?.kind === 'enemy' ? this.selected.id : null
      );
      this.syncTargetsAfterLegacy(enemiesMap);
      this.flushLegacyEvents();

      this.updateHeroBehavior(scaledDt);
      this.hero.update(rawDt);
      this.updateHomingProjectiles(scaledDt);
      this.updateEnemyProjectiles(scaledDt);
      this.companionVisuals.sync(
        this.legacy.companions,
        this.camera.position,
        rawDt,
        this.hero.globalTimeScale,
        this.hall?.getHeightAt
      );

      const heroStealthed = hasLegacyStatus(this.legacy.heroStatuses, 'stealth');
      const heroEthereal = hasLegacyStatus(this.legacy.heroStatuses, 'empty_body');
      const heroInSmoke = this.legacy.stats.inSmokeBomb;
      this.hero.setStealthVisual(heroStealthed);
      this.hero.setEtherealVisual(heroEthereal);
      this.heroAura.update(rawDt, this.legacy.heroStatuses);

      const aggroEnabled = this.arenaMode !== 'dummies';
      const tornadoes = this.legacy.groundZones.filter((gz) => gz.kind === 'tornado');
      const friendlies = this.legacy.getFriendlyCombatTargets(this.heroPos.x, this.heroPos.z);

      // Build unified dynamic obstacle list (Hero + NPCs + Alive Enemies + Living Companions)
      // so enemies smoothly steer around other enemies, summons, and NPCs instead of walking straight into them!
      const dynamicObstacles: DynamicObstacleCircle[] = [
        { id: 'hero', x: this.heroPos.x, z: this.heroPos.z, radius: 0.56 },
        ...this.npcs.map((n) => ({ id: n.id, x: n.pos.x, z: n.pos.z, radius: 0.58 })),
        ...this.dummies
          .filter((d) => d.state === 'alive')
          .map((d) => ({ id: d.id, x: d.pos.x, z: d.pos.z, radius: 0.58 })),
        ...this.legacy.companions
          .filter((c) => c.alive)
          .map((c) => ({ id: c.id, x: c.x, z: c.z, radius: c.kind === 'mummy' ? 0.68 : 0.46 })),
      ];

      for (const n of this.npcs) {
        n.update(rawDt, this.heroPos, this.hero.globalTimeScale);
      }
      const activeMonsterTelegraphs: MonsterTelegraphSnapshot[] = [];
      for (const d of this.dummies) {
        const inTornado =
          d.state === 'alive' &&
          tornadoes.some((tz) => Math.hypot(d.pos.x - tz.x, d.pos.z - tz.z) <= tz.radius);

        d.update(rawDt, this.heroPos, this.camera.position, this.hero.globalTimeScale, {
          aggroEnabled,
          heroStealthed,
          heroInSmoke,
          cameraQuat: this.camera.quaternion,
          inTornado,
          navGrid: this.navGrid,
          worldBounds: this.hall?.bounds,
          getHeightAt: this.hall?.getHeightAt,
          dynamicObstacles,
          friendlies,
          allDummies: this.dummies,
          onAttackFriendly: (target, rawDmg, dmgType, isProjectile, attacker, pKind) => {
            if (isProjectile) {
              this.spawnEnemyProjectile(attacker, target, rawDmg, dmgType, pKind ?? 'shadow');
            } else if (target.kind === 'hero') {
              const attackerTarget = d.toCombatTarget();
              this.legacy.applyEnemyAttackToHero(attackerTarget, rawDmg, dmgType);
              d.syncFromCombatTarget(attackerTarget, this.heroPos);
              this.flushLegacyEvents();
            } else {
              const attackerTarget = d.toCombatTarget();
              this.legacy.applyEnemyAttackToCompanion(attackerTarget, target.id, rawDmg, dmgType);
              this.flushLegacyEvents();
            }
          },
          onAttackEnemy: (victim, rawDmg, dmgType, attacker) => {
            const eMap = new Map<string, CombatActorTarget>();
            const list = this.dummies.map((x) => {
              const ct = x.toCombatTarget();
              eMap.set(x.id, ct);
              return ct;
            });
            const atkCt = eMap.get(attacker.id);
            const vicCt = eMap.get(victim.id);
            if (atkCt && vicCt) {
              this.legacy.resolveEnemyAttackEnemy(atkCt, vicCt, rawDmg, dmgType, list);
              this.syncTargetsAfterLegacy(eMap);
              this.flushLegacyEvents();
            }
          },
          onMonsterAbilityComplete: (attacker, ab, cTargetId, tx, tz) => {
            this.handleMonsterAbilityComplete(attacker, ab, cTargetId, tx, tz);
          },
          onMonsterCastInterrupted: (attacker, reason) => {
            this.sound.playHit(true);
            this.spawnFloatingText(attacker.pos, `⚡ ${reason}`, 'loot');
          },
          onPassiveAuraPulse: (attacker, ab) => {
            this.handleMonsterPassiveAura(attacker, ab);
          },
        });
        const mtg = d.getActiveTelegraph();
        if (mtg) activeMonsterTelegraphs.push(mtg);
      }

      // Solid physical volume & obstacle collision resolution for Hero + NPCs + Enemies + All Companions!
      this.resolvePhysicalActorVolumes();

      this.skillVfx.syncGroundZones(this.legacy.groundZones, rawDt);
      this.skillVfx.syncPendingImpacts(this.legacy.pendingImpacts, scaledDt);
      this.skillVfx.syncMonsterTelegraphs(activeMonsterTelegraphs, rawDt);
      this.skillVfx.syncCorpses(this.legacy.corpses, rawDt);
    }

    this.updateCameraOrbit(rawDt);

    const t = now * 0.001;
    if (this.hall) {
      this.hall.updateEnvironment(rawDt, t);
      for (const tc of this.hall.torches) {
        tc.light.intensity = tc.baseIntensity + Math.sin(t * 13 + tc.phase) * 1.8;
        const sc = 0.92 + Math.sin(t * 17 + tc.phase) * 0.14;
        tc.flame.scale.set(sc, 0.85 + Math.cos(t * 19 + tc.phase) * 0.22, sc);
      }
      if (this.hall.chestLockRing.visible) {
        this.hall.chestLockRing.rotation.z += rawDt * 1.5;
      }

      // Live district detection when Hero walks across city zones!
      const nextDist = this.hall.getDistrictAt(this.heroPos.x, this.heroPos.z);
      if (nextDist.id !== this.currentDistrict?.id) {
        this.currentDistrict = nextDist;
        this.pushState();
      }
    }

    // Dynamic Sun-Shadow Frustum follows Hero across the 188m Grand Capital & 15m Cloud Summit!
    this.sunLight.position.set(this.heroPos.x + 28, this.heroPos.y + 52, this.heroPos.z + 28);
    this.sunTarget.position.copy(this.heroPos);
    this.sunTarget.updateMatrixWorld();
    if (this.dustPoints) {
      this.dustPoints.rotation.y = t * 0.03;
    }

    this.vfx.update(rawDt);
    this.skillVfx.update(rawDt);
    this.composer.render();

    this.uiSyncAcc += rawDt;
    if (this.uiSyncAcc >= 0.085) {
      this.uiSyncAcc = 0;
      this.pushState();
    }
  };

  private updateHeroBehavior(dt: number): void {
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }

    const loadout = WEAPON_LOADOUTS[this.hero.loadoutId];
    const moveSpeed = this.legacy.stats.moveSpeed;

    if (this.activeDash) {
      // High-speed visible A* path dash (Ninja Blade Rush):
      // Follows NavGrid obstacle-avoiding waypoints & slashes EVERY enemy encountered along the path!
      const dash = this.activeDash;
      let remainingStep = dash.speed * dt;
      dash.trailAcc += dt;

      const checkSlashAlongPath = () => {
        for (const d of this.dummies) {
          if (d.state !== 'alive' || dash.hitIds.has(d.id)) continue;
          const dist = Math.hypot(d.pos.x - this.heroPos.x, d.pos.z - this.heroPos.z);
          if (dist <= 1.85) {
            dash.hitIds.add(d.id);
            const ct = d.toCombatTarget();
            this.legacy.applyBladeRushPathHit(ct, dash.baseDamage, dash.forceCrit);
            const died = d.syncFromCombatTarget(ct, this.heroPos);
            if (died && this.selected?.kind === 'enemy' && this.selected.id === d.id) {
              this.autoSelectNextEnemy(d.id);
            }
            this.sound.playSlash();
            this.vfx.spawnFromEvent({
              type: 'vfx',
              vfxKind: 'hit_spark',
              pos: { x: d.pos.x, z: d.pos.z },
              color: dash.color,
            });
            this.flushLegacyEvents();
          }
        }
      };

      while (remainingStep > 0 && dash.waypoints.length > 0) {
        const wp = dash.waypoints[0];
        const dx = wp.x - this.heroPos.x;
        const dz = wp.z - this.heroPos.z;
        const dist = Math.hypot(dx, dz);

        const subStep = Math.min(remainingStep, 0.55);
        if (dist <= subStep + 0.08) {
          this.heroPos.x = wp.x;
          this.heroPos.z = wp.z;
          remainingStep -= dist;
          dash.waypoints.shift();
        } else {
          this.heroPos.x += (dx / dist) * subStep;
          this.heroPos.z += (dz / dist) * subStep;
          this.heroYaw = Math.atan2(dx, dz);
          remainingStep -= subStep;
        }
        checkSlashAlongPath();
      }

      if (dash.trailAcc >= 0.045) {
        dash.trailAcc = 0;
        this.vfx.spawnFromEvent({
          type: 'vfx',
          vfxKind: 'hit_spark',
          pos: { x: this.heroPos.x, z: this.heroPos.z },
          color: dash.color,
        });
      }

      this.hero.playLoop('Running_B', 0.05, 2.0);
      this.updatePathLineVisual();

      if (dash.waypoints.length === 0) {
        // Ensure final targeted enemy is slashed on arrival if not already hit
        if (dash.targetId && !dash.hitIds.has(dash.targetId)) {
          const finalTarget = this.dummies.find((d) => d.id === dash.targetId && d.state === 'alive');
          if (finalTarget && Math.hypot(finalTarget.pos.x - this.heroPos.x, finalTarget.pos.z - this.heroPos.z) <= 2.6) {
            dash.hitIds.add(finalTarget.id);
            const ct = finalTarget.toCombatTarget();
            this.legacy.applyBladeRushPathHit(ct, dash.baseDamage, dash.forceCrit);
            const died = finalTarget.syncFromCombatTarget(ct, this.heroPos);
            if (died && this.selected?.kind === 'enemy' && this.selected.id === finalTarget.id) {
              this.autoSelectNextEnemy(finalTarget.id);
            }
            this.sound.playSlash();
            this.flushLegacyEvents();
          }
        }
        this.activeDash = null;
        this.updatePathLineVisual();
        this.hero.playOneShot('Dualwield_Melee_Attack_Slice', {
          fadeIn: 0.05,
          timeScale: 1.35,
          onFinish: () => {
            if (this.waypoints.length === 0 && !this.activeDash) {
              this.hero.playLoop(loadout.idleAnim, 0.14);
            }
          },
        });
      }
    } else if (this.waypoints.length > 0) {
      let remainingStep = moveSpeed * dt;
      while (remainingStep > 0 && this.waypoints.length > 0) {
        const wp = this.waypoints[0];
        const dx = wp.x - this.heroPos.x;
        const dz = wp.z - this.heroPos.z;
        const dist = Math.hypot(dx, dz);

        if (dist <= remainingStep + 0.08) {
          this.heroPos.x = wp.x;
          this.heroPos.z = wp.z;
          remainingStep -= dist;
          this.waypoints.shift();
        } else {
          this.heroPos.x += (dx / dist) * remainingStep;
          this.heroPos.z += (dz / dist) * remainingStep;
          this.heroYaw = Math.atan2(dx, dz);
          remainingStep = 0;
        }
      }

      this.updatePathLineVisual();
      this.hero.playLoop(this.waypoints.length > 0 ? loadout.runAnim : loadout.idleAnim, 0.13);
    } else if (this.legacy.activeCast) {
      // Hold stance & face target during skill cast windup (0.25~0.50s anticipation!)
      this.heroYaw = this.legacy.activeCast.castYaw;
    } else if (!this.hero.isInOneShot() && !this.manualPreviewLock) {
      const heroStealthed = hasLegacyStatus(this.legacy.heroStatuses, 'stealth');
      if (this.selected?.kind === 'enemy') {
        const locked = this.dummies.find((d) => d.id === this.selected?.id);
        if (!locked || locked.state !== 'alive') {
          this.autoSelectNextEnemy(this.selected.id);
          this.hero.playLoop(loadout.idleAnim, 0.16);
        } else {
          const dx = locked.pos.x - this.heroPos.x;
          const dz = locked.pos.z - this.heroPos.z;
          const dist = Math.hypot(dx, dz);
          const atkRange = this.legacy.weapon.attackRange;
          if (dist <= atkRange) {
            this.heroYaw = Math.atan2(dx, dz);
            // Authentic Stealth UX: pause basic auto-attack while stealthed so you don't accidentally break stealth!
            if (!heroStealthed && this.attackCooldown <= 0) {
              this.performAutoAttackOn(locked);
            } else {
              this.hero.playLoop(loadout.idleAnim, 0.14);
            }
          } else {
            this.hero.playLoop(loadout.idleAnim, 0.16);
          }
        }
      } else {
        this.hero.playLoop(loadout.idleAnim, 0.16);
      }
    }

    this.heroPos.y = this.getGroundY(this.heroPos.x, this.heroPos.z) + 0.05;
    this.hero.container.position.copy(this.heroPos);
    let diff = this.heroYaw - this.hero.container.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.hero.container.rotation.y += diff * Math.min(1, dt * 15);
    this.heroRing.position.set(this.heroPos.x, this.heroPos.y + 0.04, this.heroPos.z);

    // Subtle visual ring feedback for Cast Windup, Stealth & Victory Banner!
    const ringMat = this.heroRing.material as THREE.MeshBasicMaterial;
    if (this.legacy.activeCast) {
      ringMat.color.setHex(0xf97316);
    } else if (hasLegacyStatus(this.legacy.heroStatuses, 'stealth')) {
      ringMat.color.setHex(0xc084fc);
    } else if (this.legacy.stats.inVictoryBanner) {
      ringMat.color.setHex(0xfacc15);
    } else if (hasLegacyStatus(this.legacy.heroStatuses, 'defend') || hasLegacyStatus(this.legacy.heroStatuses, 'shield_wall')) {
      ringMat.color.setHex(0x60a5fa);
    } else {
      ringMat.color.setHex(0x38bdf8);
    }
  }

  /**
   * Enforces solid physical volume separation between Hero, NPCs, Enemies, and Hall Furniture/Walls.
   */
  private resolvePhysicalActorVolumes(): void {
    if (!this.hall) return;

    // During high-speed Blade Rush, Hero stays strictly outside static furniture/wall colliders
    // without getting snagged on enemy bodies while slicing through them along the A* path!
    if (this.activeDash) {
      const heroStatic = { x: this.heroPos.x, z: this.heroPos.z, radius: 0.56 };
      resolveStaticCollisions(heroStatic, this.hall.bounds, this.hall.colliders);
      this.heroPos.x = heroStatic.x;
      this.heroPos.z = heroStatic.z;
      this.heroPos.y = this.getGroundY(heroStatic.x, heroStatic.z) + 0.05;
      this.hero.container.position.copy(this.heroPos);
      this.heroRing.position.set(this.heroPos.x, this.heroPos.y + 0.04, this.heroPos.z);
      return;
    }

    const bodies: PhysicalActorBody[] = [
      { id: 'hero', x: this.heroPos.x, z: this.heroPos.z, radius: 0.56, immovable: false },
      ...this.npcs.map((n) => ({
        id: n.id,
        x: n.pos.x,
        z: n.pos.z,
        radius: 0.58,
        immovable: true,
      })),
      ...this.dummies
        .filter((d) => d.state === 'alive')
        .map((d) => ({
          id: d.id,
          x: d.pos.x,
          z: d.pos.z,
          radius: 0.58,
          immovable: false,
        })),
    ];

    const livingCompanions = this.legacy.companions.filter((c) => c.alive);
    for (const c of livingCompanions) {
      bodies.push({
        id: c.id,
        x: c.x,
        z: c.z,
        radius: c.kind === 'mummy' ? 0.68 : 0.46,
        immovable: false,
      });
    }

    resolveAllActorCollisions(bodies, this.hall.bounds, this.hall.colliders);

    this.heroPos.x = bodies[0].x;
    this.heroPos.z = bodies[0].z;
    this.heroPos.y = this.getGroundY(bodies[0].x, bodies[0].z) + 0.05;
    this.hero.container.position.copy(this.heroPos);
    this.heroRing.position.set(this.heroPos.x, this.heroPos.y + 0.04, this.heroPos.z);

    let idx = 1 + this.npcs.length;
    for (const d of this.dummies) {
      if (d.state !== 'alive') continue;
      const b = bodies[idx++];
      if (b) {
        d.pos.x = b.x;
        d.pos.z = b.z;
        d.pos.y = this.getGroundY(b.x, b.z) + 0.05;
        d.container.position.set(d.pos.x, d.pos.y, d.pos.z);
      }
    }
    for (const c of livingCompanions) {
      const cb = bodies[idx++];
      if (cb) {
        c.x = cb.x;
        c.z = cb.z;
      }
    }
  }

  private updateCameraOrbit(dt: number): void {
    if (this.settings.cameraFollowHero) {
      const desiredTarget = new THREE.Vector3(this.heroPos.x, this.heroPos.y + 1.1, this.heroPos.z);
      const prevTarget = this.orbitControls.target.clone();
      const alpha = 1 - Math.exp(-dt * 6.5);
      this.orbitControls.target.lerp(desiredTarget, alpha);
      const delta = this.orbitControls.target.clone().sub(prevTarget);
      this.camera.position.add(delta);
    }

    let yawSpin = 0;
    if (this.keys.has('ArrowLeft') || this.keys.has('KeyQ')) yawSpin += 1.6 * dt;
    if (this.keys.has('ArrowRight')) yawSpin -= 1.6 * dt;
    if (yawSpin !== 0) {
      const offset = this.camera.position.clone().sub(this.orbitControls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yawSpin);
      this.camera.position.copy(this.orbitControls.target).add(offset);
    }

    this.orbitControls.update();
  }

  private updateHomingProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life += dt;
      const target = this.dummies.find((d) => d.id === p.targetId);

      if (!target || target.state !== 'alive' || p.life > 2.2) {
        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        continue;
      }

      const aim = new THREE.Vector3(target.pos.x, target.pos.y + 1.15, target.pos.z);
      const toTarget = aim.clone().sub(p.pos);
      const dist = toTarget.length();
      const step = p.speed * dt;

      if (dist <= step + 0.55) {
        const enemiesMap = new Map<string, CombatActorTarget>();
        const allTargets = this.dummies.map((d) => {
          const ct = d.toCombatTarget();
          enemiesMap.set(d.id, ct);
          return ct;
        });
        const targetCt = enemiesMap.get(target.id)!;
        this.legacy.resolveBasicAttackHit(targetCt, {
          isBowShot: p.isBowShot,
          allEnemies: allTargets,
        });
        this.syncTargetsAfterLegacy(enemiesMap);
        this.flushLegacyEvents();

        this.scene.remove(p.mesh);
        this.projectiles.splice(i, 1);
        this.pushState();
      } else {
        toTarget.normalize();
        p.pos.addScaledVector(toTarget, step);
        p.mesh.position.copy(p.pos);
        if (p.kind === 'arrow') {
          p.mesh.rotation.y = Math.atan2(toTarget.x, toTarget.z);
        } else {
          p.mesh.rotation.y += dt * 10;
          p.mesh.rotation.x += dt * 7;
        }
      }
    }
  }

  private updateEnemyProjectiles(dt: number): void {
    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      const ep = this.enemyProjectiles[i];
      ep.life += dt;
      if (ep.life > 3.5) {
        this.scene.remove(ep.mesh);
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      if (!ep.reflected) {
        // Resolve live target position (Hero OR targeted Companion!)
        let aim: THREE.Vector3 | null = null;
        if (ep.targetKind === 'hero') {
          aim = new THREE.Vector3(this.heroPos.x, this.heroPos.y + 1.1, this.heroPos.z);
        } else {
          const comp = this.legacy.companions.find((c) => c.id === ep.targetId && c.alive);
          if (comp) {
            aim = new THREE.Vector3(comp.x, this.getGroundY(comp.x, comp.z) + 1.05, comp.z);
          }
        }
        if (!aim) {
          this.scene.remove(ep.mesh);
          this.enemyProjectiles.splice(i, 1);
          continue;
        }

        const toTarget = aim.clone().sub(ep.pos);
        const dist = toTarget.length();
        const step = ep.speed * dt;
        if (dist <= step + 0.65) {
          if (ep.targetKind === 'hero' && hasLegacyStatus(this.legacy.heroStatuses, 'mirror_shield')) {
            // Paladin Mirror Shield: REFLECT projectile straight back at the Skeleton Mage!
            ep.reflected = true;
            ep.speed = 16.5;
            ep.life = 0;
            ep.mesh.traverse((o) => {
              const m = o as THREE.Mesh;
              if (m.isMesh && (m.material as THREE.MeshBasicMaterial).color) {
                (m.material as THREE.MeshBasicMaterial).color.setHex(0x67e8f9);
              }
            });
            this.skillVfx.spawnEventVfx({
              type: 'vfx_reflect',
              x: this.heroPos.x,
              z: this.heroPos.z,
              radius: 1.7,
              color: 0x67e8f9,
            });
            this.sound.playSkill('arcane_blink');
            this.spawnFloatingText(this.heroPos, '🪞 镜面反弹!', 'status');
          } else {
            const attacker = this.dummies.find((d) => d.id === ep.attackerId);
            if (attacker) {
              const attackerCt = attacker.toCombatTarget();
              if (ep.targetKind === 'hero') {
                this.legacy.applyEnemyAttackToHero(
                  attackerCt,
                  ep.rawDamage,
                  ep.damageType,
                  ep.extraDebuff
                );
                attacker.syncFromCombatTarget(attackerCt, this.heroPos);
              } else {
                this.legacy.applyEnemyAttackToCompanion(
                  attackerCt,
                  ep.targetId,
                  ep.rawDamage,
                  ep.damageType
                );
              }
              this.flushLegacyEvents();
            }
            this.scene.remove(ep.mesh);
            this.enemyProjectiles.splice(i, 1);
          }
        } else {
          toTarget.normalize();
          ep.pos.addScaledVector(toTarget, step);
          ep.mesh.position.copy(ep.pos);
          ep.mesh.rotation.y += dt * 8;
        }
      } else {
        // Reflected orb homing straight back to its caster!
        const caster = this.dummies.find((d) => d.id === ep.attackerId);
        if (!caster || caster.state !== 'alive') {
          this.scene.remove(ep.mesh);
          this.enemyProjectiles.splice(i, 1);
          continue;
        }
        const aim = new THREE.Vector3(caster.pos.x, caster.pos.y + 1.25, caster.pos.z);
        const toCaster = aim.clone().sub(ep.pos);
        const dist = toCaster.length();
        const step = ep.speed * dt;
        if (dist <= step + 0.65) {
          const ct = caster.toCombatTarget();
          this.legacy.applyHeroDamageToEnemy(ct, {
            baseAmount: ep.rawDamage * 3.5 + this.legacy.stats.spellPower * 1.2,
            damageType: 'holy',
            isSpell: true,
          });
          const died = caster.syncFromCombatTarget(ct, this.heroPos);
          if (died && this.selected?.kind === 'enemy' && this.selected.id === caster.id) {
            this.autoSelectNextEnemy(caster.id);
          }
          this.flushLegacyEvents();
          this.scene.remove(ep.mesh);
          this.enemyProjectiles.splice(i, 1);
          this.pushState();
        } else {
          toCaster.normalize();
          ep.pos.addScaledVector(toCaster, step);
          ep.mesh.position.copy(ep.pos);
          ep.mesh.rotation.y += dt * 14;
        }
      }
    }
  }

  public pushState(): void {
    const atkRange = this.legacy.weapon.attackRange;
    const isMoving = this.waypoints.length > 0;
    let selectedHud: SelectedEntityHud | null = null;

    if (this.selected?.kind === 'enemy') {
      const d = this.dummies.find((x) => x.id === this.selected?.id);
      if (d) {
        const distance = Math.hypot(d.pos.x - this.heroPos.x, d.pos.z - this.heroPos.z);
        selectedHud = {
          kind: 'enemy',
          id: d.id,
          archetypeId: d.archetypeId,
          tier: d.tier,
          name: d.name,
          hp: d.hp,
          maxHp: d.maxHp,
          state: d.state,
          distance,
          requiredRange: atkRange,
          inRange: distance <= atkRange,
          isHeroMoving: isMoving,
          statuses: d.statuses.map((s) => ({ ...s })),
          affinities: { ...d.archetype.affinities },
          activeCast: d.activeCast ? { ...d.activeCast } : null,
          aggroTargetName: d.aggroTargetName,
        };
      }
    } else if (this.selected?.kind === 'npc') {
      const n = this.npcs.find((x) => x.id === this.selected?.id);
      if (n) {
        const distance = Math.hypot(n.pos.x - this.heroPos.x, n.pos.z - this.heroPos.z);
        selectedHud = {
          kind: 'npc',
          id: n.id,
          name: n.name,
          title: n.title,
          greeting: n.greeting,
          distance,
          requiredRange: n.interactRange,
          canInteract: distance <= n.interactRange,
        };
      }
    } else if (this.selected?.kind === 'chest' && this.hall) {
      const c = this.hall.chestPos;
      const distance = Math.hypot(c.x - this.heroPos.x, c.z - this.heroPos.z);
      selectedHud = {
        kind: 'chest',
        id: 'royal_chest',
        name: '皇家宝箱',
        distance,
        requiredRange: CHEST_INTERACT_RANGE,
        canInteract: distance <= CHEST_INTERACT_RANGE,
      };
    } else if (this.selected?.kind === 'door' && this.hall) {
      const h = this.hall.doorHooks.find((d) => d.id === this.selected?.id);
      if (h) {
        const distance = Math.hypot(h.doorPos.x - this.heroPos.x, h.doorPos.z - this.heroPos.z);
        selectedHud = {
          kind: 'door',
          id: h.id,
          name: h.buildingName,
          englishName: h.englishName,
          interiorSceneId: h.interiorSceneId,
          districtTier: h.districtTier,
          category: h.category,
          description: h.description,
          distance,
          requiredRange: h.interactRange,
          canInteract: distance <= h.interactRange,
          implemented: h.implemented,
        };
      }
    }

    const enemiesMap = new Map<string, CombatActorTarget>();
    const allTargets = this.dummies.map((d) => {
      const ct = d.toCombatTarget();
      enemiesMap.set(d.id, ct);
      return ct;
    });
    const castCtx = this.buildCastContext(allTargets, enemiesMap);
    const activeSlotChecks = this.legacy.equippedActives.map((sid) =>
      sid ? this.legacy.checkSkillUsable(sid, castCtx) : { ok: false }
    );

    const hoverKind = !this.hoverRef
      ? 'none'
      : this.hoverRef.kind === 'enemy'
        ? 'enemy'
        : 'interactable';

    this.callbacks.onState({
      ready: this.ready,
      heroId: this.hero.heroId,
      loadoutId: this.hero.loadoutId,
      currentAnim: this.hero.currentClipName,
      timeScale: this.hero.globalTimeScale,
      showSkeleton: this.hero.showSkeleton,
      showHelmet: this.hero.showHelmet,
      showCape: this.hero.showCape,
      hoverKind,
      isMoving,
      arenaMode: this.arenaMode,
      selected: selectedHud,
      settings: { ...this.settings },
      level: this.legacy.level,
      xp: this.legacy.xp,
      xpToNext: this.legacy.xpToNext,
      gold: this.legacy.gold,
      attributePoints: this.legacy.attributePoints,
      hp: Math.round(this.legacy.hp),
      maxHp: this.legacy.stats.maxHp,
      allocatedAttrs: { ...this.legacy.allocatedAttrs },
      stats: { ...this.legacy.stats, attrs: { ...this.legacy.stats.attrs } },
      unlockedSkills: Array.from(this.legacy.unlockedSkills),
      equippedActives: [...this.legacy.equippedActives],
      equippedPassives: [...this.legacy.equippedPassives],
      cooldowns: { ...this.legacy.cooldowns },
      heroStatuses: this.legacy.heroStatuses.map((s) => ({ ...s })),
      activeSlotChecks,
      equippedGear: { ...this.legacy.equippedGear },
      ownedItemIds: [...this.legacy.ownedItemIds],
      activeCast: this.legacy.activeCast ? { ...this.legacy.activeCast } : null,
      isStealthed: hasLegacyStatus(this.legacy.heroStatuses, 'stealth'),
      aegisShield: Math.round(this.legacy.aegisShield),
      aegisMaxShield: Math.round(this.legacy.aegisMaxShield),
      companion: this.legacy.companion ? { ...this.legacy.companion } : null,
      companions: this.legacy.companions.map((c) => ({ ...c })),
      usedSummonSlots: this.legacy.getUsedSummonSlots(),
      maxSummonSlots: MAX_SUMMON_SLOTS,
      corpseCount: this.legacy.corpses.length,
      currentDistrict: this.currentDistrict,
      districts: this.hall?.districts ?? [],
      doorCount: this.hall?.doorHooks.length ?? 0,
      bestiaryKills: { ...this.bestiaryKills },
      activeEncounterLabel: this.activeEncounterLabel,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.handlePointerMove);
    canvas.removeEventListener('pointerdown', this.handlePointerDown);
    canvas.removeEventListener('contextmenu', this.handleContextMenu);

    this.orbitControls.dispose();
    this.hall?.dispose();
    this.hero.dispose();
    this.heroAura.dispose();
    this.companionVisuals.dispose();
    for (const ep of this.enemyProjectiles) this.scene.remove(ep.mesh);
    this.enemyProjectiles = [];
    for (const n of this.npcs) n.dispose();
    for (const d of this.dummies) d.dispose();
    this.vfx.dispose();
    this.skillVfx.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}
