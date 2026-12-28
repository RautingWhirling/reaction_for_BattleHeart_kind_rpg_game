import * as THREE from 'three';
import {
  pickReadyMonsterAbility,
  shouldInterruptMonsterCast,
} from '../core/bestiary/monsterAbilityLogic';
import { MONSTER_BY_ID } from '../core/bestiary/monsterCatalog';
import type {
  MonsterAbilityDef,
  MonsterActiveCast,
  MonsterArchetypeDef,
  MonsterTelegraphSnapshot,
  MonsterTier,
} from '../core/bestiary/types';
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
import {
  buildCustomGoblinRig,
  type CustomGoblinRig,
  type GoblinAnimState,
  type GoblinVariantId,
} from './GoblinModelBuilder';
import { StatusAuraRenderer } from './StatusAuraParticles';

export type SparringRole = 'warrior' | 'mage';

export interface SparringConfig {
  id: string;
  name?: string;
  role?: SparringRole;
  archetypeId?: string;
  creatureType?: CreatureType;
  spawnPos: THREE.Vector3;
  maxHp?: number;
}

function findNodeCaseInsensitive(root: THREE.Object3D, name: string): THREE.Object3D | null {
  const exact = root.getObjectByName(name);
  if (exact) return exact;
  const norm = name.replace(/[.\[\]:/]/g, '').toLowerCase();
  let found: THREE.Object3D | null = null;
  root.traverse((o) => {
    if (found) return;
    if (o.name.replace(/[.\[\]:/]/g, '').toLowerCase() === norm) found = o;
  });
  return found;
}

/**
 * Bestiary-Driven 3D Rigged Monster Actor (formerly SparringDummy):
 * Supports all M1 Goblins & Undead archetypes with:
 * - Distinct rigged 3D visuals (pointed Goblin ears, blackened Charbone fire veins, floating translucent Crypt Wraith,
 *   Hooded Skeleton Archer, Heavy Skeleton Brute)
 * - Full Battleheart Legacy elemental affinities, dodge chance, and active interruptible skills
 *   (Goblin Shaman Tribal Mend, Brute Leap Slam, Skeleton Whirlwind, Crypt Wraith Howl, Charbone Aura & Death Nova!)
 * - Live 3D overhead HP bar + orange/emerald/violet Spell Cast Bar + ground warning telegraph snapshots!
 */
export class SparringDummy {
  public readonly id: string;
  public readonly archetype: MonsterArchetypeDef;
  public readonly archetypeId: string;
  public readonly name: string;
  public readonly tier: MonsterTier;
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

  /** Live active monster cast bar (interruptible by Silence / Hard CC!) */
  public activeCast: MonsterActiveCast | null = null;
  private abilityCooldowns: Record<string, number> = {};
  private passiveAuraTimer = 1.8;

  private navPath: Vec2[] = [];
  private navRepathTimer = 0;
  private navLastGoal: Vec2 | null = null;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private skeletonRoot: THREE.Object3D | null = null;
  private customGoblin: CustomGoblinRig | null = null;
  private goblinAnimState: GoblinAnimState = 'idle';
  private goblinAnimTimer = 0;
  private goblinAnimDuration = 0.5;
  private heldWeapons: THREE.Object3D[] = [];
  private frogGroup: THREE.Group;
  private flashMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    baseEmissive: number;
    baseEmissiveIntensity: number;
  }> = [];
  private auraRing: THREE.Mesh | null = null;
  private hitFlashTimer = 0;
  private stateTimer = 0;
  private oneShotRemaining = 0;
  private attackTimer = 1.4;
  private hitToggle = false;
  private selected = false;
  private hovered = false;
  private elapsed = 0;

  private hpBarBg: THREE.Mesh;
  private hpBarFill: THREE.Mesh;
  private castBarBg: THREE.Mesh;
  private castBarFill: THREE.Mesh;
  private castBarMat: THREE.MeshBasicMaterial;
  private baseRingMat: THREE.MeshBasicMaterial;
  private lockReticle: THREE.Group;
  private statusAura = new StatusAuraRenderer();

  // Rig proportion bones cached for Goblin / Brute / Wraith post-mixer shaping
  private rigBones: {
    hips: THREE.Object3D | null;
    spine: THREE.Object3D | null;
    chest: THREE.Object3D | null;
    head: THREE.Object3D | null;
    upperLegL: THREE.Object3D | null;
    upperLegR: THREE.Object3D | null;
    upperArmL: THREE.Object3D | null;
    upperArmR: THREE.Object3D | null;
    hipsLift: number;
  } | null = null;

  constructor(cfg: SparringConfig) {
    const resolvedId =
      cfg.archetypeId ?? (cfg.role === 'mage' ? 'skeleton_mage' : 'skeleton_warrior');
    this.archetype = MONSTER_BY_ID[resolvedId] ?? MONSTER_BY_ID.skeleton_warrior;
    this.archetypeId = this.archetype.id;
    this.id = cfg.id;
    this.name = cfg.name ?? this.archetype.name;
    this.tier = this.archetype.tier;
    this.role = this.archetype.isRanged ? 'mage' : 'warrior';
    this.creatureType = cfg.creatureType ?? this.archetype.creatureType;
    this.homePos.copy(cfg.spawnPos);
    this.pos.copy(cfg.spawnPos);
    this.maxHp = cfg.maxHp ?? this.archetype.maxHp;
    this.hp = this.maxHp;

    // Seed initial ability cooldowns so packs stagger their casts cleanly
    for (const ab of this.archetype.abilities) {
      if (!ab.isPassive && !ab.isOnDeath) {
        this.abilityCooldowns[ab.id] = (ab.initialCooldown ?? ab.cooldown * 0.4) + Math.random() * 1.1;
      }
    }

    this.container.position.copy(this.pos);
    this.container.userData.dummyId = this.id;

    const ringScale = this.tier === 'elite' ? 1.12 : this.tier === 'boss' ? 1.45 : 1.0;
    this.baseRingMat = new THREE.MeshBasicMaterial({
      color: this.tier === 'elite' ? 0xf59e0b : 0xf87171,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: this.tier === 'elite' ? 0.36 : 0.24,
    });
    const baseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.72 * ringScale, 0.86 * ringScale, 28),
      this.baseRingMat
    );
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.04;
    this.container.add(baseRing);

    if (this.archetype.visual?.auraColor) {
      this.auraRing = new THREE.Mesh(
        new THREE.RingGeometry(0.92 * ringScale, 1.16 * ringScale, 32),
        new THREE.MeshBasicMaterial({
          color: this.archetype.visual.auraColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.38,
          depthWrite: false,
        })
      );
      this.auraRing.rotation.x = -Math.PI / 2;
      this.auraRing.position.y = 0.06;
      this.container.add(this.auraRing);
    }

    this.lockReticle = new THREE.Group();
    this.lockReticle.position.y = 0.055;
    this.lockReticle.visible = false;

    const outerLock = new THREE.Mesh(
      new THREE.RingGeometry(0.95 * ringScale, 1.1 * ringScale, 32),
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
      tick.position.set(Math.cos(a) * 1.28 * ringScale, 0.05, Math.sin(a) * 1.28 * ringScale);
      tick.rotation.z = Math.PI / 2;
      tick.rotation.y = -a + Math.PI;
      this.lockReticle.add(tick);
    }
    this.container.add(this.lockReticle);

    const barHeight = 2.45 * (this.archetype.visual?.scale ?? 1.0) + (this.archetype.visual?.floatingHeight ?? 0);
    this.hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    this.hpBarBg.position.set(0, barHeight, 0);
    this.container.add(this.hpBarBg);

    this.hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 0.1),
      new THREE.MeshBasicMaterial({
        color: this.tier === 'elite' ? 0xf59e0b : 0xef4444,
        side: THREE.DoubleSide,
      })
    );
    this.hpBarFill.position.set(0, 0, 0.01);
    this.hpBarBg.add(this.hpBarFill);

    // Overhead Interruptible Cast Bar (only visible while monster is winding up a skill!)
    this.castBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.48, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.DoubleSide })
    );
    this.castBarBg.position.set(0, barHeight + 0.21, 0);
    this.castBarBg.visible = false;
    this.container.add(this.castBarBg);

    this.castBarMat = new THREE.MeshBasicMaterial({ color: 0xf97316, side: THREE.DoubleSide });
    this.castBarFill = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.075), this.castBarMat);
    this.castBarFill.position.set(0, 0, 0.01);
    this.castBarBg.add(this.castBarFill);

    this.container.add(this.statusAura.group);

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
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 0.36), skinMat);
      leg.position.set(side * 0.36, 0.16, -0.14);
      leg.rotation.y = side * 0.3;
      frog.add(leg);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.22), skinMat);
      foot.position.set(side * 0.24, 0.08, 0.32);
      frog.add(foot);
    }

    frog.traverse((o) => {
      o.userData.dummyId = this.id;
    });
    return frog;
  }

  private createRecurveBowProp(): THREE.Group {
    const grp = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78 });
    const stringMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.036, 7, 16, Math.PI * 0.92), woodMat);
    arc.rotation.z = -Math.PI * 0.46;
    arc.position.z = 0.2;
    const str = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.06, 5), stringMat);
    str.position.set(0, 0, 0.07);
    grp.add(arc, str);
    grp.rotation.y = Math.PI * 0.5;
    return grp;
  }

  public async load(): Promise<void> {
    const vis = this.archetype.visual;

    // Dedicated Custom Articulated 3D Goblin Sculpt (Zero Human-Model Reuse & Zero Rolling Bug!)
    if (
      this.archetypeId === 'goblin_thug' ||
      this.archetypeId === 'goblin_archer' ||
      this.archetypeId === 'goblin_shaman' ||
      this.archetypeId === 'goblin_brute'
    ) {
      const gob = buildCustomGoblinRig(this.archetypeId as GoblinVariantId);
      gob.root.traverse((obj) => {
        obj.userData.dummyId = this.id;
      });
      this.customGoblin = gob;
      this.skeletonRoot = gob.root;
      this.heldWeapons = gob.weapons;
      this.flashMaterials = gob.materials;
      this.container.add(gob.root);
      this.goblinAnimState = 'idle';
      gob.updateAnimation(0, 'idle', 0, 0);
      return;
    }

    const modelUrl =
      vis?.modelUrl ??
      (this.role === 'mage'
        ? '/assets/kaykit/skeletons/Skeleton_Mage.glb'
        : '/assets/kaykit/skeletons/Skeleton_Warrior.glb');

    const { root, animations } = await assetLoader.instantiateCharacter(modelUrl);
    root.scale.setScalar(vis?.scale ?? 1.0);
    if (vis?.floatingHeight) {
      root.position.y = vis.floatingHeight;
    }

    // Hide unused built-in adventurer weapons cleanly
    if (vis?.hideBuiltInNodes) {
      for (const nName of vis.hideBuiltInNodes) {
        const node = findNodeCaseInsensitive(root, nName);
        if (node) node.visible = false;
      }
    }

    // Wraith spectral style: hide lower skeleton legs so it floats like an authentic ghostly shroud!
    if (vis?.rigPreset === 'wraith') {
      for (const legName of ['Skeleton_Mage_LegLeft', 'Skeleton_Mage_LegRight']) {
        const leg = findNodeCaseInsensitive(root, legName);
        if (leg) leg.visible = false;
      }
    }

    // Attach crisp pointed Goblin ears & glowing yellow eyes directly onto the head bone!
    if (vis?.goblinEars) {
      const headBone = findNodeCaseInsensitive(root, 'head');
      if (headBone) {
        const earMat = new THREE.MeshStandardMaterial({
          color: vis.skinTint ?? 0x65a30d,
          roughness: 0.72,
        });
        const eyeMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
        for (const side of [-1, 1]) {
          const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 6), earMat);
          ear.position.set(side * 0.34, 0.24, -0.02);
          ear.rotation.z = -side * 1.18;
          ear.rotation.y = side * 0.25;
          headBone.add(ear);

          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), eyeMat);
          eye.position.set(side * 0.13, 0.24, 0.28);
          headBone.add(eye);
        }
      }
    }

    root.traverse((obj) => {
      obj.userData.dummyId = this.id;
    });
    this.skeletonRoot = root;
    this.container.add(root);

    // Cache bones for stylized Monster Rig proportions
    this.rigBones = {
      hips: findNodeCaseInsensitive(root, 'hips'),
      spine: findNodeCaseInsensitive(root, 'spine'),
      chest: findNodeCaseInsensitive(root, 'chest'),
      head: findNodeCaseInsensitive(root, 'head'),
      upperLegL: findNodeCaseInsensitive(root, 'upperleg.l'),
      upperLegR: findNodeCaseInsensitive(root, 'upperleg.r'),
      upperArmL: findNodeCaseInsensitive(root, 'upperarm.l'),
      upperArmR: findNodeCaseInsensitive(root, 'upperarm.r'),
      hipsLift: 0,
    };

    // Attach archetype weapons
    const handR = findNodeCaseInsensitive(root, 'handslot.r');
    const handL = findNodeCaseInsensitive(root, 'handslot.l');
    this.heldWeapons = [];

    const attachProp = async (hand: THREE.Object3D | null, propPath?: string, isLeft = false) => {
      if (!hand || !propPath) return;
      let obj: THREE.Object3D;
      if (propPath === 'procedural://recurve_bow') {
        obj = this.createRecurveBowProp();
      } else {
        obj = await assetLoader.instantiateProp(propPath);
        if (propPath.includes('Shield')) {
          obj.position.set(0, 0.02, 0.16);
        } else {
          obj.position.set(0, 0.03, 0);
          obj.quaternion.set(0, -1, 0, 0);
        }
        if (isLeft && !propPath.includes('Shield')) {
          obj.position.set(0, 0.02, 0);
        }
      }
      obj.traverse((o) => {
        o.userData.dummyId = this.id;
      });
      hand.add(obj);
      this.heldWeapons.push(obj);
    };

    await Promise.all([
      attachProp(handR, vis?.rightHandProp, false),
      attachProp(handL, vis?.leftHandProp, true),
    ]);

    // Apply skinTint, molten/spectral emissive & ghost translucency across cloned materials!
    this.flashMaterials = [];
    const baseEmissive = vis?.emissiveHex ?? 0x000000;
    const baseEmissiveIntensity = vis?.emissiveIntensity ?? 0;
    root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mat of mats) {
        if ((mat as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          const std = mat as THREE.MeshStandardMaterial;
          if (vis?.skinTint !== undefined) {
            std.color.multiply(new THREE.Color(vis.skinTint));
          }
          if (vis?.opacity !== undefined && vis.opacity < 1) {
            std.transparent = true;
            std.opacity = vis.opacity;
          }
          std.emissive.setHex(baseEmissive);
          std.emissiveIntensity = baseEmissiveIntensity;
          std.needsUpdate = true;
          this.flashMaterials.push({
            mat: std,
            baseEmissive,
            baseEmissiveIntensity,
          });
        }
      }
    });

    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

    this.playLoop('Idle', 0.05);
    this.applyMonsterRigShape();
  }

  private prepareRigShapePreMixer(): void {
    if (!this.rigBones || !this.rigBones.hips || this.rigBones.hipsLift === 0) return;
    this.rigBones.hips.position.y -= this.rigBones.hipsLift;
    this.rigBones.hipsLift = 0;
  }

  private applyMonsterRigShape(): void {
    const preset = this.archetype.visual?.rigPreset;
    const b = this.rigBones;
    if (!b || !preset || preset === 'skeleton') return;

    // Strictly idempotent assignments (NEVER use += on bone rotations so zero in-place rolling can occur!)
    if (preset === 'skeleton_brute') {
      if (b.hips) {
        const lift = b.hips.position.y * 0.22;
        b.hips.position.y += lift;
        b.hipsLift = lift;
      }
      if (b.upperLegL) b.upperLegL.scale.set(1.1, 1.22, 1.1);
      if (b.upperLegR) b.upperLegR.scale.set(1.1, 1.22, 1.1);
      if (b.chest) b.chest.scale.set(1.24, 1.14, 1.18);
      if (b.head) b.head.scale.set(0.84, 0.84, 0.84);
    }
  }

  public getActiveTelegraph(): MonsterTelegraphSnapshot | null {
    if (this.state !== 'alive' || !this.activeCast || !this.activeCast.hasGroundTelegraph) {
      return null;
    }
    const isSelfCentered =
      this.activeCast.kind === 'whirlwind_cleave' || this.activeCast.kind === 'wraith_terror';
    return {
      id: `mtg_${this.id}_${this.activeCast.abilityId}`,
      x: isSelfCentered ? this.pos.x : this.activeCast.targetX,
      z: isSelfCentered ? this.pos.z : this.activeCast.targetZ,
      radius: this.activeCast.radius,
      progress: Math.min(1, this.activeCast.elapsed / Math.max(0.05, this.activeCast.totalCastTime)),
      color: this.activeCast.color,
      label: this.activeCast.abilityName,
    };
  }

  public healByAbility(amount: number): number {
    if (this.state !== 'alive') return 0;
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, Math.round(this.hp + amount));
    return this.hp - prev;
  }

  public toCombatTarget(): CombatActorTarget {
    return {
      id: this.id,
      name: this.name,
      archetypeId: this.archetypeId,
      creatureType: this.creatureType,
      isBoss: this.tier === 'boss',
      x: this.pos.x,
      z: this.pos.z,
      hp: this.hp,
      maxHp: this.maxHp,
      alive: this.state === 'alive',
      statuses: this.statuses,
      pickpocketed: this.pickpocketed,
      affinities: this.archetype.affinities,
      dodgeChance: this.archetype.dodgeChance,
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

    if (this.state === 'alive') {
      this.pos.x = t.x;
      this.pos.z = t.z;
      this.container.position.set(this.pos.x, this.pos.y, this.pos.z);
    }

    if (tookDamage && attackerPos) {
      this.hitFlashTimer = 0.14;
      if (!this.activeCast) {
        this.yaw = Math.atan2(attackerPos.x - this.pos.x, attackerPos.z - this.pos.z);
      }
    }

    if (this.state === 'alive' && (!t.alive || this.hp <= 0)) {
      this.state = 'dead';
      this.stateTimer = 3.2;
      this.statuses = [];
      this.activeCast = null;
      this.castBarBg.visible = false;
      this.threatTable = {};
      this.aggroTargetId = null;
      this.aggroTargetName = null;
      this.navPath = [];
      this.navLastGoal = null;
      if (this.skeletonRoot) {
        this.skeletonRoot.visible = true;
        this.skeletonRoot.position.y = this.archetype.visual?.floatingHeight ?? 0;
        this.skeletonRoot.rotation.y = 0;
      }
      this.frogGroup.visible = false;
      for (const w of this.heldWeapons) w.visible = true;
      this.syncRingVisuals();
      const deathClip = this.actions.has('Death_C_Skeletons') ? 'Death_C_Skeletons' : 'Death_A';
      this.playOneShot(deathClip, 0.08);
      return true;
    }

    if (
      tookDamage &&
      this.state === 'alive' &&
      !this.activeCast &&
      !hasLegacyStatus(this.statuses, 'time_stop')
    ) {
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
      this.baseRingMat.color.setHex(this.tier === 'elite' ? 0xf59e0b : 0xf87171);
      this.baseRingMat.opacity = this.tier === 'elite' ? 0.36 : 0.24;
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
        attacker: SparringDummy,
        projectileKind?: 'shadow' | 'arrow' | 'poison' | 'frost'
      ) => void;
      onAttackEnemy?: (
        victim: SparringDummy,
        damage: number,
        damageType: LegacyDamageType,
        attacker: SparringDummy
      ) => void;
      onMonsterAbilityComplete?: (
        attacker: SparringDummy,
        ability: MonsterAbilityDef,
        castTargetId: string | null,
        targetX: number,
        targetZ: number
      ) => void;
      onMonsterCastInterrupted?: (attacker: SparringDummy, reason: string) => void;
      onPassiveAuraPulse?: (attacker: SparringDummy, ability: MonsterAbilityDef) => void;
    }
  ): void {
    this.elapsed += dt;
    const timeStopped = hasLegacyStatus(this.statuses, 'time_stop');

    this.statusAura.update(dt, this.state === 'alive' ? this.statuses : []);

    if (this.auraRing) {
      this.auraRing.visible = this.state === 'alive';
      this.auraRing.rotation.z += dt * 0.9;
    }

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

    const isDisarmed = this.state === 'alive' && hasLegacyStatus(this.statuses, 'disarm');
    for (const w of this.heldWeapons) {
      w.visible = !isDisarmed;
    }

    const baseFloat = this.archetype.visual?.floatingHeight ?? 0;
    if (this.skeletonRoot && !isHexed && this.state === 'alive') {
      if (opts.inTornado) {
        this.skeletonRoot.position.y = THREE.MathUtils.lerp(
          this.skeletonRoot.position.y,
          baseFloat + 0.62,
          Math.min(1, dt * 8)
        );
        this.skeletonRoot.rotation.y += dt * 9.5;
      } else {
        const hoverY = baseFloat > 0 ? baseFloat + Math.sin(this.elapsed * 3.1) * 0.14 : 0;
        this.skeletonRoot.position.y = THREE.MathUtils.lerp(
          this.skeletonRoot.position.y,
          hoverY,
          Math.min(1, dt * 10)
        );
        this.skeletonRoot.rotation.y = 0;
      }
    }

    const isCharmed = this.state === 'alive' && hasLegacyStatus(this.statuses, 'charm');
    const isHysteria = this.state === 'alive' && hasLegacyStatus(this.statuses, 'hysteria');
    if (isCharmed) {
      this.baseRingMat.color.setHex(0xf472b6);
      this.baseRingMat.opacity = 0.78;
    } else if (isHysteria) {
      this.baseRingMat.color.setHex(0xf43f5e);
      this.baseRingMat.opacity = 0.78;
    } else if (this.state === 'alive' && !this.selected && !this.hovered) {
      this.baseRingMat.color.setHex(this.tier === 'elite' ? 0xf59e0b : 0xf87171);
      this.baseRingMat.opacity = this.tier === 'elite' ? 0.36 : 0.24;
    }

    if (this.mixer && !timeStopped) {
      this.prepareRigShapePreMixer();
      this.mixer.update(dt * timeScale);
      this.applyMonsterRigShape();
    }
    if (this.customGoblin && !timeStopped) {
      this.goblinAnimTimer += dt * timeScale;
      const prog = Math.min(1, this.goblinAnimTimer / Math.max(0.08, this.goblinAnimDuration));
      this.customGoblin.updateAnimation(dt * timeScale, this.goblinAnimState, prog, this.elapsed);
    }

    if (this.lockReticle.visible) {
      this.lockReticle.rotation.y += dt * 1.8;
    }

    this.hpBarBg.visible = this.state === 'alive';
    if (this.hpBarBg.visible) {
      this.hpBarBg.lookAt(cameraPos);
      const ratio = Math.max(0.01, this.hp / this.maxHp);
      this.hpBarFill.scale.x = ratio;
      this.hpBarFill.position.x = -1.4 * (1 - ratio) * 0.5;
    }

    this.castBarBg.visible = this.state === 'alive' && this.activeCast !== null;
    if (this.castBarBg.visible && this.activeCast) {
      this.castBarBg.lookAt(cameraPos);
      const prog = Math.max(
        0.02,
        Math.min(1, this.activeCast.elapsed / Math.max(0.05, this.activeCast.totalCastTime))
      );
      this.castBarMat.color.setHex(this.activeCast.color);
      this.castBarFill.scale.x = prog;
      this.castBarFill.position.x = -1.4 * (1 - prog) * 0.5;
    }

    // Status & Hit Flash Emissive Feedback (preserving permanent Charbone/Wraith glow!)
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

    for (const entry of this.flashMaterials) {
      const m = entry.mat;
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
        m.emissiveIntensity = 0.48;
      } else if (isBleed) {
        m.emissive.setHex(0xe11d48);
        m.emissiveIntensity = 0.45;
      } else if (isPoison) {
        m.emissive.setHex(0x10b981);
        m.emissiveIntensity = 0.42;
      } else if (this.activeCast) {
        m.emissive.setHex(this.activeCast.color);
        m.emissiveIntensity = 0.42;
      } else {
        m.emissive.setHex(entry.baseEmissive);
        m.emissiveIntensity = entry.baseEmissiveIntensity;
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
        const resClip = this.actions.has('Death_C_Skeletons_Resurrect')
          ? 'Death_C_Skeletons_Resurrect'
          : 'Idle';
        const dur = resClip === 'Idle' ? 0.6 : this.playOneShot(resClip, 0.1);
        this.stateTimer = Math.max(0.8, dur);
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

    const scaledDt = dt * timeScale;
    const hardCC = isActorHardCC(this.statuses);
    const rooted = hasLegacyStatus(this.statuses, 'root');
    const slowed =
      hasLegacyStatus(this.statuses, 'slow') || hasLegacyStatus(this.statuses, 'vile_slow');
    const vileSlowed = hasLegacyStatus(this.statuses, 'vile_slow');

    // Tick monster ability cooldowns
    for (const k of Object.keys(this.abilityCooldowns)) {
      if (this.abilityCooldowns[k] > 0) {
        this.abilityCooldowns[k] = Math.max(0, this.abilityCooldowns[k] - scaledDt);
      }
    }

    // Check cast interruption immediately if player lands Hard CC or Silence!
    if (this.activeCast) {
      const interruptReason = shouldInterruptMonsterCast(this.statuses, this.activeCast.kind);
      if (interruptReason) {
        const ab = this.archetype.abilities.find((a) => a.id === this.activeCast?.abilityId);
        if (ab) this.abilityCooldowns[ab.id] = Math.max(2.0, ab.cooldown * 0.5);
        this.activeCast = null;
        this.castBarBg.visible = false;
        opts.onMonsterCastInterrupted?.(this, interruptReason);
      }
    }

    this.container.rotation.x = isKnockdown ? -0.45 : isSleep ? 0.24 : 0;

    if (this.oneShotRemaining > 0) {
      this.oneShotRemaining -= scaledDt;
      if (this.oneShotRemaining <= 0) {
        this.playLoop('Idle', 0.18);
      }
    }

    if (hardCC) {
      if (isFearParalyze) {
        this.container.rotation.y = this.yaw + Math.sin(performance.now() * 0.032) * 0.12;
      } else if (isFear && !rooted) {
        const wb = opts.worldBounds ?? { minX: -90, maxX: 90, minZ: -90, maxZ: 90 };
        const awayX = this.pos.x - heroPos.x;
        const awayZ = this.pos.z - heroPos.z;
        const d = Math.max(0.01, Math.hypot(awayX, awayZ));
        const sp = 1.8 * scaledDt;
        this.pos.x = Math.max(wb.minX, Math.min(wb.maxX, this.pos.x + (awayX / d) * sp));
        this.pos.z = Math.max(wb.minZ, Math.min(wb.maxZ, this.pos.z + (awayZ / d) * sp));
        this.pos.y = (opts.getHeightAt ? opts.getHeightAt(this.pos.x, this.pos.z) : this.pos.y) + 0.05;
        this.yaw = Math.atan2(awayX, awayZ);
        this.container.position.copy(this.pos);
        this.container.rotation.y = this.yaw;
      }
      return;
    }

    // Passive Monster Aura (e.g. Charbone Champion `Cinder Aura` every 2.5s!)
    if (opts.aggroEnabled && opts.onPassiveAuraPulse && !isCharmed) {
      const auraAb = this.archetype.abilities.find((a) => a.isPassive && a.kind === 'flame_aura_passive');
      if (auraAb) {
        this.passiveAuraTimer -= scaledDt;
        if (this.passiveAuraTimer <= 0) {
          this.passiveAuraTimer = auraAb.cooldown;
          opts.onPassiveAuraPulse(this, auraAb);
        }
      }
    }

    // Continue active monster cast windup if casting!
    if (this.activeCast) {
      this.navPath = [];
      this.activeCast.elapsed += scaledDt;
      if (this.activeCast.elapsed >= this.activeCast.totalCastTime) {
        const finished = this.activeCast;
        this.activeCast = null;
        this.castBarBg.visible = false;
        const ab = this.archetype.abilities.find((a) => a.id === finished.abilityId);
        if (ab) {
          this.abilityCooldowns[ab.id] = ab.cooldown;
          const releaseClip =
            ab.kind === 'whirlwind_cleave'
              ? '2H_Melee_Attack_Spin'
              : ab.kind === 'leap_slam' || ab.kind === 'shield_bash' || ab.kind === 'quick_flurry'
                ? '1H_Melee_Attack_Slice_Horizontal'
                : ab.kind === 'piercing_shot'
                  ? '2H_Ranged_Shoot'
                  : 'Spellcast_Shoot';
          this.playOneShot(releaseClip, 0.06);
          opts.onMonsterAbilityComplete?.(
            this,
            ab,
            finished.targetId,
            finished.targetX,
            finished.targetZ
          );
        }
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

    // Bard `Charm` & Necromancer `Mass Hysteria` infighting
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

        const forcedMelee = this.archetype.isRanged && isSilenced;
        const atkRange = forcedMelee ? 2.15 : this.archetype.attackRange;
        const moveSpeed = this.archetype.moveSpeed * (slowed ? 0.55 : 1.0);

        if (oDist > atkRange && !rooted) {
          this.moveTowardWithAvoidance(
            bestOther.pos.x,
            bestOther.pos.z,
            bestOther.id,
            moveSpeed,
            scaledDt,
            opts.navGrid ?? null,
            opts.dynamicObstacles ?? [],
            opts.worldBounds,
            opts.getHeightAt
          );
          if (this.oneShotRemaining <= 0) this.playLoop('Walking_A', 0.16);
        } else {
          this.navPath = [];
          if (this.oneShotRemaining <= 0) this.playLoop('Idle', 0.16);
          const atkRateMult = vileSlowed ? 0.6 : slowed ? 0.72 : 1.0;
          this.attackTimer -= scaledDt * atkRateMult;
          if (this.attackTimer <= 0 && oDist <= atkRange + 0.55) {
            this.attackTimer = this.archetype.attackInterval;
            const anim =
              this.archetype.isRanged && !forcedMelee
                ? this.archetype.projectileKind === 'arrow'
                  ? '2H_Ranged_Shoot'
                  : 'Spellcast_Shoot'
                : '1H_Melee_Attack_Slice_Horizontal';
            this.playOneShot(anim, 0.08);
            opts.onAttackEnemy(
              bestOther,
              Math.round(this.archetype.attackDamage * 1.7),
              this.archetype.damageType,
              this
            );
          }
        }
        return;
      }
      if (isCharmed) {
        if (this.oneShotRemaining <= 0) this.playLoop('Idle', 0.16);
        return;
      }
    }

    // Active Combat Mode: Dynamic Threat Aggro + Skill-Driven Monster AI!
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

      const blockedBySmoke = aggroTarget.kind === 'hero' && opts.heroInSmoke;

      // Priority Check: Should this monster start winding up a Bestiary Skill? (e.g. Goblin Shaman Heal, Brute Leap Slam!)
      const allies = (opts.allDummies ?? [this]).map((d) => ({
        id: d.id,
        x: d.pos.x,
        z: d.pos.z,
        hp: d.hp,
        maxHp: d.maxHp,
        alive: d.state === 'alive',
      }));
      const chosenSkill = pickReadyMonsterAbility({
        archetype: this.archetype,
        cooldowns: this.abilityCooldowns,
        selfId: this.id,
        selfX: this.pos.x,
        selfZ: this.pos.z,
        targetId: aggroTarget.id,
        targetX: aggroTarget.x,
        targetZ: aggroTarget.z,
        allies,
        isSilenced,
        rangedBlockedBySmoke: blockedBySmoke,
      });

      if (chosenSkill) {
        const ab = chosenSkill.ability;
        this.yaw = Math.atan2(
          chosenSkill.castTargetX - this.pos.x,
          chosenSkill.castTargetZ - this.pos.z
        );
        this.container.rotation.y = this.yaw;
        this.navPath = [];
        this.activeCast = {
          abilityId: ab.id,
          abilityName: ab.name,
          kind: ab.kind,
          elapsed: 0,
          totalCastTime: Math.max(0.25, ab.castTime),
          targetId: chosenSkill.castTargetId,
          targetX: chosenSkill.castTargetX,
          targetZ: chosenSkill.castTargetZ,
          radius: ab.radius ?? 2.8,
          color:
            ab.telegraphColor ??
            (ab.kind === 'heal_ally'
              ? 0x22c55e
              : ab.damageType === 'ice'
                ? 0x38bdf8
                : ab.damageType === 'poison'
                  ? 0x10b981
                  : 0xf97316),
          hasGroundTelegraph: Boolean(ab.hasGroundTelegraph),
        };
        const windupAnim =
          ab.kind === 'heal_ally' || ab.kind === 'wraith_terror'
            ? 'Spellcast_Raise'
            : 'Idle';
        this.playLoop(windupAnim, 0.12);
        return;
      }

      const tdx = aggroTarget.x - this.pos.x;
      const tdz = aggroTarget.z - this.pos.z;
      const distToTarget = Math.hypot(tdx, tdz);

      const forcedMelee = this.archetype.isRanged && (blockedBySmoke || isSilenced);
      const atkRange = forcedMelee ? 2.15 : this.archetype.attackRange;
      const moveSpeed = this.archetype.moveSpeed * (slowed ? 0.55 : 1.0);

      if (distToTarget > atkRange && distToTarget < 18.0 && !rooted) {
        this.moveTowardWithAvoidance(
          aggroTarget.x,
          aggroTarget.z,
          aggroTarget.id,
          moveSpeed,
          scaledDt,
          opts.navGrid ?? null,
          opts.dynamicObstacles ?? [],
          opts.worldBounds,
          opts.getHeightAt
        );
        if (this.oneShotRemaining <= 0) {
          this.playLoop(this.archetype.moveSpeed >= 3.4 ? 'Running_B' : 'Walking_A', 0.16);
        }
      } else {
        this.navPath = [];
        this.yaw = Math.atan2(tdx, tdz);
        this.container.rotation.y = this.yaw;
        if (this.oneShotRemaining <= 0) {
          this.playLoop('Idle', 0.16);
        }
        const atkRateMult = vileSlowed ? 0.6 : slowed ? 0.72 : 1.0;
        this.attackTimer -= scaledDt * atkRateMult;
        if (this.attackTimer <= 0 && distToTarget <= atkRange + 0.6) {
          this.attackTimer = this.archetype.attackInterval;
          const useRanged = this.archetype.isRanged && !forcedMelee;
          const anim = useRanged
            ? this.archetype.projectileKind === 'arrow'
              ? '2H_Ranged_Shoot'
              : 'Spellcast_Shoot'
            : '1H_Melee_Attack_Slice_Horizontal';
          this.playOneShot(anim, 0.08);
          opts.onAttackFriendly(
            aggroTarget,
            forcedMelee ? Math.round(this.archetype.attackDamage * 0.8) : this.archetype.attackDamage,
            forcedMelee ? 'physical' : this.archetype.damageType,
            useRanged,
            this,
            this.archetype.projectileKind
          );
        }
      }
    } else {
      this.aggroTargetId = null;
      this.aggroTargetName = null;
      this.activeCast = null;
      this.navPath = [];
    }
  }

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
    const wb = worldBounds ?? { minX: -90, maxX: 90, minZ: -90, maxZ: 90 };
    this.navRepathTimer -= stepDt;
    const goalMoved =
      !this.navLastGoal || Math.hypot(goalX - this.navLastGoal.x, goalZ - this.navLastGoal.z) > 0.95;

    if (navGrid && (this.navRepathTimer <= 0 || goalMoved || this.navPath.length === 0)) {
      this.navRepathTimer = 0.28;
      this.navLastGoal = { x: goalX, z: goalZ };
      this.navPath = navGrid.findPath({ x: this.pos.x, z: this.pos.z }, { x: goalX, z: goalZ });
    }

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

    if (navGrid && !navGrid.isWalkableWorld(nextX, nextZ)) {
      const rdx = wp.x - this.pos.x;
      const rdz = wp.z - this.pos.z;
      const rd = Math.max(0.001, Math.hypot(rdx, rdz));
      nextX = Math.max(wb.minX, Math.min(wb.maxX, this.pos.x + (rdx / rd) * step));
      nextZ = Math.max(wb.minZ, Math.min(wb.maxZ, this.pos.z + (rdz / rd) * step));
    }

    this.pos.x = nextX;
    this.pos.z = nextZ;
    this.pos.y = (getHeightAt ? getHeightAt(nextX, nextZ) : this.pos.y) + 0.05;
    this.yaw = Math.atan2(dir.x, dir.z);
    this.container.position.copy(this.pos);
    this.container.rotation.y = this.yaw;
  }

  private playLoop(name: string, fade = 0.15): void {
    if (this.customGoblin) {
      if (this.oneShotRemaining > 0) return;
      const nextState: GoblinAnimState =
        name === 'Walking_A' || name === 'Running_B'
          ? 'move'
          : name === 'Spellcast_Raise'
            ? 'cast'
            : 'idle';
      if (this.goblinAnimState !== nextState) {
        this.goblinAnimState = nextState;
        this.goblinAnimTimer = 0;
        this.goblinAnimDuration = 0.8;
      }
      return;
    }
    const next = this.actions.get(name) ?? this.actions.get('Idle');
    if (!next) return;
    if (this.activeAction === next && next.isRunning() && this.oneShotRemaining <= 0) return;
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
    if (this.customGoblin) {
      const nextState: GoblinAnimState = name.includes('Death')
        ? 'death'
        : name.includes('Hit')
          ? 'hit'
          : 'attack';
      const dur = nextState === 'death' ? 0.55 : nextState === 'hit' ? 0.24 : 0.48;
      this.goblinAnimState = nextState;
      this.goblinAnimTimer = 0;
      this.goblinAnimDuration = dur;
      this.oneShotRemaining = dur;
      return dur;
    }
    const next = this.actions.get(name) ?? this.actions.get('Hit_A');
    if (!next) return 0.5;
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
