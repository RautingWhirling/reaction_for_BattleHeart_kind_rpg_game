import * as THREE from 'three';
import {
  hasLegacyStatus,
  isActorHardCC,
  selectEnemyAggroTarget,
} from '../core/legacy/LegacyCombatEngine';
import type {
  CombatActorTarget,
  CreatureType,
  FriendlyCombatTarget,
  LegacyDamageType,
  LegacyStatusEffect,
} from '../core/legacy/types';
import type { NavBounds, NavGrid } from '../core/navigation/NavGrid';
import {
  computeAvoidanceDirection,
  type DynamicObstacleCircle,
} from '../core/navigation/steering';
import type { Vec2 } from '../core/types';
import { assetLoader } from './AssetLoader';
import { StatusAuraRenderer } from './StatusAuraParticles';

export type SparringRole = 'warrior' | 'mage';

export interface SparringConfig {
  id: string;
  name: string;
  role: SparringRole;
  creatureType?: CreatureType;
  spawnPos: THREE.Vector3;
  maxHp: number;
}

/**
 * Interactive Rigged Skeleton Combat Target (Warrior or Mage)
 * Supports Battleheart-style click target-locking, Status CC/DoT visuals (Time Stop freeze,
 * Paralyze, Fear, Knockdown, Burn, Poison), optional active combat aggro, and resurrection!
 */
export class SparringDummy {
  public readonly id: string;
  public readonly name: string;
  public readonly role: SparringRole;
  public readonly creatureType: CreatureType;
  public readonly container = new THREE.Group();
  public readonly homePos = new THREE.Vector3();
  public pos = new THREE.Vector3();
  public yaw = -Math.PI / 2;
  public hp: number;
  public maxHp: number;
  public state: 'alive' | 'dead' | 'resurrecting' = 'alive';
  public statuses: LegacyStatusEffect[] = [];
  public pickpocketed = false;
  /** Per-friendly-actor threat table for dynamic aggro transfer (Hero / Summons / Followers!) */
  public threatTable: Record<string, number> = {};
  public aggroTargetId: string | null = null;
  public aggroTargetName: string | null = null;

  private navPath: Vec2[] = [];
  private navRepathTimer = 0;
  private navLastGoal: Vec2 | null = null;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private skeletonRoot: THREE.Object3D | null = null;
  private heldWeapons: THREE.Object3D[] = [];
  private frogGroup: THREE.Group;
  private flashMaterials: THREE.MeshStandardMaterial[] = [];
  private hitFlashTimer = 0;
  private stateTimer = 0;
  private oneShotRemaining = 0;
  private attackTimer = 1.6;
  private hitToggle = false;
  private selected = false;
  private hovered = false;

  private hpBarBg: THREE.Mesh;
  private hpBarFill: THREE.Mesh;
  private baseRingMat: THREE.MeshBasicMaterial;
  private lockReticle: THREE.Group;
  private statusAura = new StatusAuraRenderer();

  constructor(cfg: SparringConfig) {
    this.id = cfg.id;
    this.name = cfg.name;
    this.role = cfg.role;
    this.creatureType = cfg.creatureType ?? 'undead';
    this.homePos.copy(cfg.spawnPos);
    this.pos.copy(cfg.spawnPos);
    this.hp = cfg.maxHp;
    this.maxHp = cfg.maxHp;

    this.container.position.copy(this.pos);
    this.container.userData.dummyId = this.id;

    this.baseRingMat = new THREE.MeshBasicMaterial({
      color: 0xf87171,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.24,
    });
    const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.86, 28), this.baseRingMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.04;
    this.container.add(baseRing);

    this.lockReticle = new THREE.Group();
    this.lockReticle.position.y = 0.055;
    this.lockReticle.visible = false;

    const outerLock = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.1, 32),
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    outerLock.rotation.x = -Math.PI / 2;
    this.lockReticle.add(outerLock);

    const arrowGeo = new THREE.ConeGeometry(0.16, 0.34, 3);
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfca5a5 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const tick = new THREE.Mesh(arrowGeo, arrowMat);
      tick.position.set(Math.cos(a) * 1.28, 0.05, Math.sin(a) * 1.28);
      tick.rotation.z = Math.PI / 2;
      tick.rotation.y = -a + Math.PI;
      this.lockReticle.add(tick);
    }
    this.container.add(this.lockReticle);

    this.hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.42, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    this.hpBarBg.position.set(0, 2.55, 0);
    this.container.add(this.hpBarBg);

    this.hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.34, 0.1),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    this.hpBarFill.position.set(0, 0, 0.01);
    this.hpBarBg.add(this.hpBarFill);

    this.container.add(this.statusAura.group);

    // Witch `Hex` 3D Green Hopping Frog transformation mesh (shown while Hexed!)
    this.frogGroup = this.buildHexFrogMesh();
    this.frogGroup.visible = false;
    this.container.add(this.frogGroup);
  }

  private buildHexFrogMesh(): THREE.Group {
    const frog = new THREE.Group();
    const skinMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.55 });
    const bellyMat = new THREE.MeshStandardMaterial({ color: 0xbef264, roughness: 0.65 });
    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });

    const body = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 10), skinMat);
    body.scale.set(1.15, 0.78, 1.25);
    body.position.set(0, 0.3, 0);
    body.castShadow = true;
    frog.add(body);

    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), bellyMat);
    belly.scale.set(1.0, 0.55, 1.05);
    belly.position.set(0, 0.2, 0.08);
    frog.add(belly);

    // Bulging frog eyes
    for (const side of [-1, 1]) {
      const eyeSocket = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), skinMat);
      eyeSocket.position.set(side * 0.2, 0.56, 0.24);
      frog.add(eyeSocket);

      const eyeBall = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), eyeWhiteMat);
      eyeBall.position.set(side * 0.21, 0.58, 0.31);
      frog.add(eyeBall);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), pupilMat);
      pupil.position.set(side * 0.21, 0.58, 0.39);
      frog.add(pupil);

      // Bent hind legs
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.36), skinMat);
      leg.position.set(side * 0.36, 0.16, -0.14);
      leg.rotation.y = side * 0.3;
      frog.add(leg);

      // Front feet
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.22), skinMat);
      foot.position.set(side * 0.24, 0.08, 0.32);
      frog.add(foot);
    }

    frog.traverse((o) => {
      o.userData.dummyId = this.id;
    });
    return frog;
  }

  public async load(): Promise<void> {
    const modelUrl =
      this.role === 'mage'
        ? '/assets/kaykit/skeletons/Skeleton_Mage.glb'
        : '/assets/kaykit/skeletons/Skeleton_Warrior.glb';

    const { root, animations } = await assetLoader.instantiateCharacter(modelUrl);
    root.traverse((obj) => {
      obj.userData.dummyId = this.id;
    });
    this.skeletonRoot = root;
    this.container.add(root);

    const handR = root.getObjectByName('handslot.r') ?? root.getObjectByName('handslotr');
    const handL = root.getObjectByName('handslot.l') ?? root.getObjectByName('handslotl');
    this.heldWeapons = [];

    if (this.role === 'mage') {
      if (handR) {
        const staff = await assetLoader.instantiateProp('/assets/kaykit/skeletons/Skeleton_Staff.gltf');
        staff.position.set(0, 0.02, 0);
        staff.quaternion.set(0, -1, 0, 0);
        handR.add(staff);
        this.heldWeapons.push(staff);
      }
    } else {
      if (handR) {
        const blade = await assetLoader.instantiateProp('/assets/kaykit/skeletons/Skeleton_Blade.gltf');
        blade.position.set(0, 0.03, 0);
        blade.quaternion.set(0, -1, 0, 0);
        handR.add(blade);
        this.heldWeapons.push(blade);
      }
      if (handL) {
        const shield = await assetLoader.instantiateProp(
          '/assets/kaykit/skeletons/Skeleton_Shield_Large_A.gltf'
        );
        shield.position.set(0, 0.02, 0.16);
        handL.add(shield);
      }
    }

    this.flashMaterials = [];
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.isMesh && m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            this.flashMaterials.push(mat as THREE.MeshStandardMaterial);
          }
        }
      }
    });

    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

    this.playLoop('Idle', 0.05);
  }

  public toCombatTarget(): CombatActorTarget {
    return {
      id: this.id,
      name: this.name,
      creatureType: this.creatureType,
      x: this.pos.x,
      z: this.pos.z,
      hp: this.hp,
      maxHp: this.maxHp,
      alive: this.state === 'alive',
      statuses: this.statuses,
      pickpocketed: this.pickpocketed,
      threatTable: this.threatTable,
      aggroTargetId: this.aggroTargetId,
    };
  }

  public syncFromCombatTarget(t: CombatActorTarget, attackerPos?: THREE.Vector3): boolean {
    const tookDamage = t.hp < this.hp;
    this.hp = t.hp;
    this.pickpocketed = Boolean(t.pickpocketed);
    if (t.threatTable) this.threatTable = t.threatTable;
    if (t.aggroTargetId !== undefined) this.aggroTargetId = t.aggroTargetId;

    // Sync position changes (e.g., Blizzard inward vortex pull!)
    if (this.state === 'alive') {
      this.pos.x = t.x;
      this.pos.z = t.z;
      this.container.position.set(this.pos.x, this.pos.y, this.pos.z);
    }

    if (tookDamage && attackerPos) {
      this.hitFlashTimer = 0.14;
      this.yaw = Math.atan2(attackerPos.x - this.pos.x, attackerPos.z - this.pos.z);
    }

    if (this.state === 'alive' && (!t.alive || this.hp <= 0)) {
      this.state = 'dead';
      this.stateTimer = 3.0;
      this.statuses = [];
      this.threatTable = {};
      this.aggroTargetId = null;
      this.aggroTargetName = null;
      this.navPath = [];
      this.navLastGoal = null;
      if (this.skeletonRoot) {
        this.skeletonRoot.visible = true;
        this.skeletonRoot.position.y = 0;
        this.skeletonRoot.rotation.y = 0;
      }
      this.frogGroup.visible = false;
      for (const w of this.heldWeapons) w.visible = true;
      this.syncRingVisuals();
      this.playOneShot('Death_C_Skeletons', 0.08);
      return true;
    }

    if (tookDamage && this.state === 'alive' && !hasLegacyStatus(this.statuses, 'time_stop')) {
      this.hitToggle = !this.hitToggle;
      this.playOneShot(this.hitToggle ? 'Hit_A' : 'Hit_B', 0.06);
    }
    return false;
  }

  public setSelected(isSelected: boolean): void {
    this.selected = isSelected;
    this.syncRingVisuals();
  }

  public setHovered(isHovered: boolean): void {
    this.hovered = isHovered;
    this.syncRingVisuals();
  }

  private syncRingVisuals(): void {
    const alive = this.state === 'alive';
    this.lockReticle.visible = alive && this.selected;
    if (!alive) {
      this.baseRingMat.opacity = 0.08;
    } else if (this.selected) {
      this.baseRingMat.color.setHex(0xef4444);
      this.baseRingMat.opacity = 0.65;
    } else if (this.hovered) {
      this.baseRingMat.color.setHex(0xfbbf24);
      this.baseRingMat.opacity = 0.6;
    } else {
      this.baseRingMat.color.setHex(0xf87171);
      this.baseRingMat.opacity = 0.24;
    }
  }

  public update(
    dt: number,
    heroPos: THREE.Vector3,
    cameraPos: THREE.Vector3,
    timeScale: number,
    opts: {
      aggroEnabled: boolean;
      heroStealthed: boolean;
      heroInSmoke: boolean;
      inTornado?: boolean;
      navGrid?: NavGrid | null;
      worldBounds?: NavBounds;
      getHeightAt?: (x: number, z: number) => number;
      dynamicObstacles?: DynamicObstacleCircle[];
      friendlies?: FriendlyCombatTarget[];
      allDummies?: SparringDummy[];
      onAttackFriendly: (
        target: FriendlyCombatTarget,
        damage: number,
        damageType: LegacyDamageType,
        isProjectile: boolean,
        attacker: SparringDummy
      ) => void;
      onAttackEnemy?: (
        victim: SparringDummy,
        damage: number,
        damageType: LegacyDamageType,
        attacker: SparringDummy
      ) => void;
    }
  ): void {
    const timeStopped = hasLegacyStatus(this.statuses, 'time_stop');

    this.statusAura.update(dt, this.state === 'alive' ? this.statuses : []);

    // Witch `Hex`: swap skeleton mesh for cute hopping 3D green Frog!
    const isHexed = this.state === 'alive' && hasLegacyStatus(this.statuses, 'hex');
    if (this.skeletonRoot) {
      this.skeletonRoot.visible = !isHexed;
    }
    this.frogGroup.visible = isHexed;
    if (isHexed) {
      const hopPhase = performance.now() * 0.0075;
      this.frogGroup.position.y = Math.abs(Math.sin(hopPhase)) * 0.42;
      this.frogGroup.rotation.y = Math.sin(hopPhase * 0.6) * 0.6;
    }

    // Bard `Disarm`: hide enemy's held 3D weapon while disarmed!
    const isDisarmed = this.state === 'alive' && hasLegacyStatus(this.statuses, 'disarm');
    for (const w of this.heldWeapons) {
      w.visible = !isDisarmed;
    }

    // Witch `Tornado`: gently lift & spin enemy in mid-air while trapped in tornado funnel!
    if (this.skeletonRoot && !isHexed && this.state === 'alive') {
      if (opts.inTornado) {
        this.skeletonRoot.position.y = THREE.MathUtils.lerp(
          this.skeletonRoot.position.y,
          0.62,
          Math.min(1, dt * 8)
        );
        this.skeletonRoot.rotation.y += dt * 9.5;
      } else {
        this.skeletonRoot.position.y = THREE.MathUtils.lerp(
          this.skeletonRoot.position.y,
          0,
          Math.min(1, dt * 10)
        );
        this.skeletonRoot.rotation.y = 0;
      }
    }

    // Ring color override for Charm (pink) & Mass Hysteria (crimson)
    const isCharmed = this.state === 'alive' && hasLegacyStatus(this.statuses, 'charm');
    const isHysteria = this.state === 'alive' && hasLegacyStatus(this.statuses, 'hysteria');
    if (isCharmed) {
      this.baseRingMat.color.setHex(0xf472b6);
      this.baseRingMat.opacity = 0.78;
    } else if (isHysteria) {
      this.baseRingMat.color.setHex(0xf43f5e);
      this.baseRingMat.opacity = 0.78;
    } else if (this.state === 'alive' && !this.selected && !this.hovered) {
      this.baseRingMat.color.setHex(0xf87171);
      this.baseRingMat.opacity = 0.24;
    }

    if (this.mixer && !timeStopped) {
      this.mixer.update(dt * timeScale);
    }

    if (this.lockReticle.visible) {
      this.lockReticle.rotation.y += dt * 1.8;
    }

    this.hpBarBg.visible = this.state === 'alive';
    if (this.hpBarBg.visible) {
      this.hpBarBg.lookAt(cameraPos);
      const ratio = Math.max(0.01, this.hp / this.maxHp);
      this.hpBarFill.scale.x = ratio;
      this.hpBarFill.position.x = -1.34 * (1 - ratio) * 0.5;
    }

    // Status & Hit Flash Emissive Tint Feedback
    if (this.hitFlashTimer > 0) this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    const flashing = this.hitFlashTimer > 0;
    const isBurn = hasLegacyStatus(this.statuses, 'burn');
    const isBleed = hasLegacyStatus(this.statuses, 'bleed');
    const isPoison =
      hasLegacyStatus(this.statuses, 'poison') ||
      hasLegacyStatus(this.statuses, 'wandering_plague');
    const isSilenced = hasLegacyStatus(this.statuses, 'silence');
    const isParalyze = hasLegacyStatus(this.statuses, 'paralyze');
    const isSleep = hasLegacyStatus(this.statuses, 'sleep');
    const isFear = hasLegacyStatus(this.statuses, 'fear');
    const isFearParalyze = hasLegacyStatus(this.statuses, 'fear_paralyze');
    const isKnockdown = hasLegacyStatus(this.statuses, 'knockdown');

    for (const m of this.flashMaterials) {
      if (flashing) {
        m.emissive.setHex(0xffffff);
        m.emissiveIntensity = 0.85;
      } else if (timeStopped) {
        m.emissive.setHex(0x818cf8);
        m.emissiveIntensity = 0.6;
      } else if (isSleep) {
        m.emissive.setHex(0xa5b4fc);
        m.emissiveIntensity = 0.5;
      } else if (isParalyze) {
        m.emissive.setHex(0x84cc16);
        m.emissiveIntensity = 0.55;
      } else if (isKnockdown) {
        m.emissive.setHex(0xfacc15);
        m.emissiveIntensity = 0.5;
      } else if (isFear || isFearParalyze) {
        m.emissive.setHex(0xf43f5e);
        m.emissiveIntensity = 0.55;
      } else if (isBurn) {
        m.emissive.setHex(0xf97316);
        m.emissiveIntensity = 0.45;
      } else if (isBleed) {
        m.emissive.setHex(0xe11d48);
        m.emissiveIntensity = 0.45;
      } else if (isPoison) {
        m.emissive.setHex(0x10b981);
        m.emissiveIntensity = 0.42;
      } else {
        m.emissive.setHex(0x000000);
        m.emissiveIntensity = 0;
      }
    }

    if (this.state === 'dead') {
      this.stateTimer -= dt * timeScale;
      if (this.stateTimer <= 0) {
        this.state = 'resurrecting';
        this.hp = this.maxHp;
        this.pickpocketed = false;
        this.pos.copy(this.homePos);
        this.container.position.copy(this.pos);
        const dur = this.playOneShot('Death_C_Skeletons_Resurrect', 0.1);
        this.stateTimer = Math.max(1.2, dur);
      }
      return;
    }

    if (this.state === 'resurrecting') {
      this.stateTimer -= dt * timeScale;
      if (this.stateTimer <= 0) {
        this.state = 'alive';
        this.syncRingVisuals();
        this.playLoop('Idle', 0.2);
      }
      return;
    }

    if (timeStopped) return;

    const hardCC = isActorHardCC(this.statuses);
    const rooted = hasLegacyStatus(this.statuses, 'root');
    const slowed =
      hasLegacyStatus(this.statuses, 'slow') || hasLegacyStatus(this.statuses, 'vile_slow');
    const vileSlowed = hasLegacyStatus(this.statuses, 'vile_slow');

    // Slight visual tilt when knocked down or slumped forward when asleep!
    this.container.rotation.x = isKnockdown ? -0.45 : isSleep ? 0.24 : 0;

    if (this.oneShotRemaining > 0) {
      this.oneShotRemaining -= dt * timeScale;
      if (this.oneShotRemaining <= 0) {
        this.playLoop('Idle', 0.18);
      }
    }

    if (hardCC) {
      // Intimidate primary target: frozen/shivering in place in terror (does NOT flee!)
      if (isFearParalyze) {
        this.container.rotation.y = this.yaw + Math.sin(performance.now() * 0.032) * 0.12;
      } else if (isFear && !rooted) {
        // Panic fear makes nearby enemies flee away from hero (unless rooted by Bear Trap!)
        const wb = opts.worldBounds ?? { minX: -47, maxX: 47, minZ: -57, maxZ: 47 };
        const awayX = this.pos.x - heroPos.x;
        const awayZ = this.pos.z - heroPos.z;
        const d = Math.max(0.01, Math.hypot(awayX, awayZ));
        const sp = 1.8 * dt * timeScale;
        this.pos.x = Math.max(wb.minX, Math.min(wb.maxX, this.pos.x + (awayX / d) * sp));
        this.pos.z = Math.max(wb.minZ, Math.min(wb.maxZ, this.pos.z + (awayZ / d) * sp));
        this.pos.y = (opts.getHeightAt ? opts.getHeightAt(this.pos.x, this.pos.z) : this.pos.y) + 0.05;
        this.yaw = Math.atan2(awayX, awayZ);
        this.container.position.copy(this.pos);
        this.container.rotation.y = this.yaw;
      }
      return;
    }

    const dx = heroPos.x - this.pos.x;
    const dz = heroPos.z - this.pos.z;
    const distToHero = Math.hypot(dx, dz);

    if (distToHero < 8.5 && !opts.heroStealthed) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 5);
    }
    this.container.rotation.y = this.yaw;

    // Bard `Charm` & Necromancer `Mass Hysteria`: enemy fights OTHER alive enemies!
    // Works in BOTH Dummies & Combat Pack modes so players can immediately watch infighting!
    if ((isCharmed || isHysteria) && opts.allDummies && opts.onAttackEnemy) {
      let bestOther: SparringDummy | null = null;
      let bestDist = Infinity;
      for (const other of opts.allDummies) {
        if (other.id === this.id || other.state !== 'alive') continue;
        const d = Math.hypot(other.pos.x - this.pos.x, other.pos.z - this.pos.z);
        if (d < bestDist) {
          bestDist = d;
          bestOther = other;
        }
      }
      if (bestOther) {
        const odx = bestOther.pos.x - this.pos.x;
        const odz = bestOther.pos.z - this.pos.z;
        const oDist = Math.max(0.01, Math.hypot(odx, odz));
        this.yaw = Math.atan2(odx, odz);
        this.container.rotation.y = this.yaw;

        const forcedMelee = this.role === 'mage' && isSilenced;
        const atkRange = this.role === 'mage' && !forcedMelee ? 6.2 : 2.15;
        const moveSpeed = (this.role === 'mage' ? 2.5 : 3.0) * (slowed ? 0.55 : 1.0);

        if (oDist > atkRange && !rooted) {
          this.moveTowardWithAvoidance(
            bestOther.pos.x,
            bestOther.pos.z,
            bestOther.id,
            moveSpeed,
            dt * timeScale,
            opts.navGrid ?? null,
            opts.dynamicObstacles ?? [],
            opts.worldBounds,
            opts.getHeightAt
          );
          if (this.oneShotRemaining <= 0) {
            this.playLoop('Walking_A', 0.16);
          }
        } else {
          this.navPath = [];
          if (this.oneShotRemaining <= 0) {
            this.playLoop('Idle', 0.16);
          }
          const atkRateMult = vileSlowed ? 0.6 : slowed ? 0.72 : 1.0;
          this.attackTimer -= dt * timeScale * atkRateMult;
          if (this.attackTimer <= 0 && oDist <= atkRange + 0.55) {
            this.attackTimer = this.role === 'mage' && !forcedMelee ? 2.0 : 1.65;
            const anim =
              this.role === 'mage' && !forcedMelee
                ? 'Spellcast_Shoot'
                : '1H_Melee_Attack_Slice_Horizontal';
            this.playOneShot(anim, 0.08);
            opts.onAttackEnemy(
              bestOther,
              this.role === 'mage' && !forcedMelee ? 44 : 52,
              this.role === 'mage' && !forcedMelee ? 'unholy' : 'physical',
              this
            );
          }
        }
        return;
      }
      // Charmed enemy with no other enemies refuses to attack the Hero!
      if (isCharmed) {
        if (this.oneShotRemaining <= 0) this.playLoop('Idle', 0.16);
        return;
      }
    }

    // Active Combat Mode (aggroEnabled): dynamic Threat/Aggro transfer across Hero + Summons + Followers
    // combined with 2-Layer Hybrid Navigation (Static A* NavGrid + Dynamic Tangential Unit Avoidance)!
    if (opts.aggroEnabled) {
      const ct = this.toCombatTarget();
      const friendlies: FriendlyCombatTarget[] = opts.friendlies ?? [
        {
          id: 'hero',
          kind: 'hero',
          name: '主角',
          x: heroPos.x,
          z: heroPos.z,
          alive: true,
          stealthed: opts.heroStealthed,
          threatWeight: 1.0,
        },
      ];
      const aggroTarget = selectEnemyAggroTarget(ct, friendlies);
      this.aggroTargetId = ct.aggroTargetId ?? null;
      this.aggroTargetName = aggroTarget ? aggroTarget.name : null;

      if (!aggroTarget) {
        this.navPath = [];
        if (this.oneShotRemaining <= 0) this.playLoop('Idle', 0.16);
        return;
      }

      const tdx = aggroTarget.x - this.pos.x;
      const tdz = aggroTarget.z - this.pos.z;
      const distToTarget = Math.hypot(tdx, tdz);

      // Smoke Bomb blocks ranged shots against Hero specifically; Silence blocks ranged shots against anyone!
      const blockedBySmoke = aggroTarget.kind === 'hero' && opts.heroInSmoke;
      const forcedMelee = this.role === 'mage' && (blockedBySmoke || isSilenced);
      const atkRange = this.role === 'mage' && !forcedMelee ? 6.8 : 2.15;
      const moveSpeed = (this.role === 'mage' ? 2.4 : 2.9) * (slowed ? 0.55 : 1.0);

      if (distToTarget > atkRange && distToTarget < 15.5 && !rooted) {
        this.moveTowardWithAvoidance(
          aggroTarget.x,
          aggroTarget.z,
          aggroTarget.id,
          moveSpeed,
          dt * timeScale,
          opts.navGrid ?? null,
          opts.dynamicObstacles ?? [],
          opts.worldBounds,
          opts.getHeightAt
        );
        if (this.oneShotRemaining <= 0) {
          this.playLoop('Walking_A', 0.16);
        }
      } else {
        this.navPath = [];
        this.yaw = Math.atan2(tdx, tdz);
        this.container.rotation.y = this.yaw;
        if (this.oneShotRemaining <= 0) {
          this.playLoop('Idle', 0.16);
        }
        const atkRateMult = vileSlowed ? 0.6 : slowed ? 0.72 : 1.0;
        this.attackTimer -= dt * timeScale * atkRateMult;
        if (this.attackTimer <= 0 && distToTarget <= atkRange + 0.55) {
          this.attackTimer = this.role === 'mage' && !forcedMelee ? 2.5 : 1.9;
          const anim =
            this.role === 'mage' && !forcedMelee
              ? 'Spellcast_Shoot'
              : '1H_Melee_Attack_Slice_Horizontal';
          this.playOneShot(anim, 0.08);
          opts.onAttackFriendly(
            aggroTarget,
            this.role === 'mage' && !forcedMelee ? 24 : forcedMelee ? 20 : 28,
            this.role === 'mage' && !forcedMelee ? 'unholy' : 'physical',
            this.role === 'mage' && !forcedMelee,
            this
          );
        }
      }
    } else {
      this.aggroTargetId = null;
      this.aggroTargetName = null;
      this.navPath = [];
    }
  }

  /**
   * 2-Layer Hybrid Enemy Navigation:
   * 1. Throttled static A* NavGrid path around furniture/pillars/walls/NPCs
   * 2. Local tangential steering around other moving enemies, summons, and NPCs
   */
  private moveTowardWithAvoidance(
    goalX: number,
    goalZ: number,
    goalId: string,
    moveSpeed: number,
    stepDt: number,
    navGrid: NavGrid | null,
    dynamicObstacles: DynamicObstacleCircle[],
    worldBounds?: NavBounds,
    getHeightAt?: (x: number, z: number) => number
  ): void {
    const wb = worldBounds ?? { minX: -47, maxX: 47, minZ: -57, maxZ: 47 };
    this.navRepathTimer -= stepDt;
    const goalMoved =
      !this.navLastGoal || Math.hypot(goalX - this.navLastGoal.x, goalZ - this.navLastGoal.z) > 0.95;

    if (navGrid && (this.navRepathTimer <= 0 || goalMoved || this.navPath.length === 0)) {
      this.navRepathTimer = 0.28;
      this.navLastGoal = { x: goalX, z: goalZ };
      this.navPath = navGrid.findPath({ x: this.pos.x, z: this.pos.z }, { x: goalX, z: goalZ });
    }

    // Pop reached A* waypoints
    while (
      this.navPath.length > 1 &&
      Math.hypot(this.navPath[0].x - this.pos.x, this.navPath[0].z - this.pos.z) < 0.55
    ) {
      this.navPath.shift();
    }

    const wp = this.navPath.length > 0 ? this.navPath[0] : { x: goalX, z: goalZ };
    const dir = computeAvoidanceDirection({
      selfId: this.id,
      selfX: this.pos.x,
      selfZ: this.pos.z,
      selfRadius: 0.58,
      goalX: wp.x,
      goalZ: wp.z,
      ignoreIds: new Set([goalId]),
      obstacles: dynamicObstacles,
      navGrid,
    });

    const step = moveSpeed * stepDt;
    let nextX = Math.max(wb.minX, Math.min(wb.maxX, this.pos.x + dir.x * step));
    let nextZ = Math.max(wb.minZ, Math.min(wb.maxZ, this.pos.z + dir.z * step));

    // Safety fallback: if local flank attempts to step into a static wall cell, stick to raw A* waypoint direction
    if (navGrid && !navGrid.isWalkableWorld(nextX, nextZ)) {
      const rdx = wp.x - this.pos.x;
      const rdz = wp.z - this.pos.z;
      const rd = Math.max(0.001, Math.hypot(rdx, rdz));
      nextX = Math.max(wb.minX, Math.min(wb.maxX, this.pos.x + (rdx / rd) * step));
      nextZ = Math.max(wb.minZ, Math.min(wb.maxZ, this.pos.z + (rdz / rd) * step));
    }

    const movedX = nextX - this.pos.x;
    const movedZ = nextZ - this.pos.z;
    this.pos.x = nextX;
    this.pos.z = nextZ;
    if (getHeightAt) {
      this.pos.y = getHeightAt(nextX, nextZ) + 0.05;
    }
    this.container.position.copy(this.pos);
    if (Math.hypot(movedX, movedZ) > 0.002) {
      const targetYaw = Math.atan2(movedX, movedZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, stepDt * 10);
      this.container.rotation.y = this.yaw;
    }
  }

  private playLoop(name: string, fade = 0.15): void {
    const next = this.actions.get(name) ?? this.actions.get('Idle');
    if (!next) return;
    if (this.activeAction === next && next.isRunning()) return;
    next.enabled = true;
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.reset();
    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fade, false);
      next.play();
    } else {
      next.fadeIn(fade).play();
    }
    this.activeAction = next;
  }

  private playOneShot(name: string, fade = 0.08): number {
    const next = this.actions.get(name);
    if (!next) return 0;
    next.enabled = true;
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.reset();
    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fade, false);
      next.play();
    } else {
      next.fadeIn(fade).play();
    }
    this.activeAction = next;
    const dur = next.getClip().duration;
    this.oneShotRemaining = dur - 0.05;
    return dur;
  }

  public dispose(): void {
    if (this.mixer) this.mixer.stopAllAction();
    this.statusAura.dispose();
  }
}
