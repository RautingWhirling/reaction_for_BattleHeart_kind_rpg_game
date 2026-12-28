import { computeAvoidanceDirection, type DynamicObstacleCircle } from '../navigation/steering';
import { getAffinityMultiplier } from '../bestiary/monsterAbilityLogic';
import { EQUIPMENT_BY_ID, EQUIPMENT_CATALOG } from './equipmentCatalog';
import {
  checkWeaponRequirement,
  computeLegacyStats,
  createLegacyAttrs,
  deriveWeaponProfileFromGear,
  meetsLegacyRequirements,
} from './legacyStats';
import { LEGACY_SKILLS_BY_ID } from './skillCatalog';
import type {
  ActiveSkillCast,
  CombatActorTarget,
  CompanionActorState,
  CorpseEntity,
  EquippedGearMap,
  EquippedWeaponProfile,
  EquipSlotId,
  FriendlyCombatTarget,
  GroundZoneEntity,
  LegacyAttrKey,
  LegacyAttrs,
  LegacyCombatEvent,
  LegacyComputedStats,
  LegacyDamageType,
  LegacyStatusEffect,
  LegacyStatusType,
  PendingGroundImpact,
} from './types';

export const MAX_SUMMON_SLOTS = 5;

let statusSeq = 1;
let zoneSeq = 1;
let impactSeq = 1;
let corpseSeq = 1;
let companionSeq = 1;

export function applyLegacyStatus(
  list: LegacyStatusEffect[],
  incoming: Omit<LegacyStatusEffect, 'id' | 'maxDuration' | 'stacks'> & { stacks?: number }
): LegacyStatusEffect {
  const existing = list.find((s) => s.type === incoming.type);
  if (existing) {
    existing.duration = Math.max(existing.duration, incoming.duration);
    existing.maxDuration = Math.max(existing.maxDuration, incoming.duration);
    existing.stacks = Math.min(existing.maxStacks, existing.stacks + (incoming.stacks ?? 1));
    if (incoming.charges !== undefined) {
      existing.charges = incoming.charges;
    }
    if (incoming.tickDamage !== undefined) {
      existing.tickDamage = Math.max(existing.tickDamage ?? 0, incoming.tickDamage);
    }
    return existing;
  }

  const created: LegacyStatusEffect = {
    ...incoming,
    id: `lst_${statusSeq++}`,
    maxDuration: incoming.duration,
    stacks: Math.min(incoming.maxStacks, incoming.stacks ?? 1),
    tickTimer: incoming.tickInterval,
  };
  list.push(created);
  return created;
}

export function hasLegacyStatus(list: LegacyStatusEffect[], type: LegacyStatusType): boolean {
  return list.some((s) => s.type === type);
}

export function removeLegacyStatus(list: LegacyStatusEffect[], type: LegacyStatusType): boolean {
  const idx = list.findIndex((s) => s.type === type);
  if (idx >= 0) {
    list.splice(idx, 1);
    return true;
  }
  return false;
}

export function isActorHardCC(statuses: LegacyStatusEffect[]): boolean {
  return statuses.some(
    (s) =>
      s.isHardCC ||
      s.type === 'knockdown' ||
      s.type === 'fear' ||
      s.type === 'fear_paralyze' ||
      s.type === 'paralyze' ||
      s.type === 'sleep' ||
      s.type === 'hex' ||
      s.type === 'time_stop'
  );
}

export function hasActorDot(statuses: LegacyStatusEffect[]): boolean {
  return statuses.some(
    (s) =>
      s.isDot ||
      s.type === 'burn' ||
      s.type === 'poison' ||
      s.type === 'wandering_plague' ||
      s.type === 'bleed'
  );
}

/**
 * Adds threat from a friendly actor ('hero', summon id, or future follower id) onto an enemy's threat table.
 */
export function addEnemyThreat(
  enemy: CombatActorTarget,
  sourceId: string,
  amount: number
): void {
  if (!enemy.alive || amount <= 0) return;
  if (!enemy.threatTable) enemy.threatTable = {};
  enemy.threatTable[sourceId] = (enemy.threatTable[sourceId] ?? 0) + amount;
}

/**
 * Selects an enemy's active aggro target across Hero + Summons + Future Followers!
 * Combines accumulated damage/aura threat with proximity & tank threat weight,
 * applying 15% switch hysteresis to prevent jittery ping-ponging while enabling reliable aggro transfer!
 */
export function selectEnemyAggroTarget(
  enemy: CombatActorTarget,
  friendlies: FriendlyCombatTarget[]
): FriendlyCombatTarget | null {
  const valid = friendlies.filter((f) => f.alive && !f.stealthed);
  if (valid.length === 0) {
    enemy.aggroTargetId = null;
    return null;
  }

  const table = enemy.threatTable ?? {};
  // Clean dead/stealthed entries only when checking score; keep live scores
  const scoreOf = (f: FriendlyCombatTarget): number => {
    const dist = Math.hypot(f.x - enemy.x, f.z - enemy.z);
    const proximity = Math.max(0, (12.5 - dist) * 2.8) * f.threatWeight;
    const accumulated = table[f.id] ?? 0;
    return accumulated + proximity;
  };

  let best: FriendlyCombatTarget = valid[0];
  let bestScore = scoreOf(best);
  for (let i = 1; i < valid.length; i++) {
    const sc = scoreOf(valid[i]);
    if (sc > bestScore) {
      bestScore = sc;
      best = valid[i];
    }
  }

  // Apply 15% hysteresis so enemy only switches off current live visible target when challenger clearly surpasses it
  const current = enemy.aggroTargetId
    ? valid.find((f) => f.id === enemy.aggroTargetId) ?? null
    : null;
  if (current && current.id !== best.id) {
    const curDist = Math.hypot(current.x - enemy.x, current.z - enemy.z);
    const curScore = scoreOf(current);
    if (curDist < 13.5 && bestScore <= curScore * 1.15) {
      return current;
    }
  }

  enemy.aggroTargetId = best.id;
  return best;
}

export interface LegacyCastContext {
  heroX: number;
  heroZ: number;
  heroYaw: number;
  selectedEnemy: CombatActorTarget | null;
  selectedChestPos: { x: number; z: number } | null;
  allEnemies: CombatActorTarget[];
  /** True when live enemies are actively aggroed / targeting the hero (blocks entering Stealth) */
  isTargetedByEnemies?: boolean;
}

export interface LegacySkillCheckResult {
  ok: boolean;
  reason?: string;
}

/**
 * Pure TypeScript Battleheart Legacy Character, Equipment & 39-Skill Combat Engine.
 * Supports:
 * - 7 Equipment Slots with Passive-Gated Permissions (e.g., Shield Training -> Shields, Staff Master -> Staves)
 * - Expanded Character Stats (Cooldown Speed, Instant Cooldown Reset, Phys/Spell Crit & Crit Dmg, Lifesteal, etc.)
 * - Infinite-Duration Authentic Rogue Stealth & Moving/Pulling Wizard Blizzard Vortex!
 */
export class LegacyCombatEngine {
  public level = 5;
  public xp = 0;
  public xpToNext = 240;
  public gold = 650;
  public attributePoints = 22;
  public sandboxMode = false;

  public baseAttrs: LegacyAttrs = createLegacyAttrs({
    str: 8,
    dex: 8,
    int: 8,
    skl: 8,
    end: 8,
    cha: 8,
  });
  public allocatedAttrs: LegacyAttrs = createLegacyAttrs({
    str: 0,
    dex: 0,
    int: 0,
    skl: 0,
    end: 0,
    cha: 0,
  });

  /** 7 Equipment Slots (defaults to Starter Knight Kit: Sword + Badge Shield + Plate + Helm + Cloak) */
  public equippedGear: EquippedGearMap = {
    mainHand: 'eq_iron_sword',
    offHand: 'eq_badge_shield',
    armor: 'eq_plate_armor',
    helm: 'eq_knight_helm',
    cloak: 'eq_crimson_cloak',
    trinket1: null,
    trinket2: null,
  };

  /** Starter placeholder stash containing all equipment types for immediate testing */
  public ownedItemIds: string[] = EQUIPMENT_CATALOG.map((item) => item.id);

  public weapon: EquippedWeaponProfile;

  public unlockedSkills = new Set<string>([
    'knight_power_attack',
    'knight_cleave',
    'knight_shield_training',
    'wizard_chain_lightning',
    'rogue_poisoned_knife',
  ]);

  public equippedActives: (string | null)[] = [
    'knight_power_attack',
    'knight_cleave',
    'wizard_chain_lightning',
    'rogue_poisoned_knife',
    null,
    null,
    null,
    null,
  ];
  public equippedPassives: (string | null)[] = [
    'knight_shield_training',
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ];

  public cooldowns: Record<string, number> = {};
  public heroStatuses: LegacyStatusEffect[] = [];
  public groundZones: GroundZoneEntity[] = [];
  /** Currently winding-up skill cast (0.25~0.50s anticipation before skill fires) */
  public activeCast: ActiveSkillCast | null = null;
  /** Delayed ground AoE impacts with live warning telegraphs (Meteor 2.2s, Radiance 0.6s!) */
  public pendingImpacts: PendingGroundImpact[] = [];
  /** Active summoned companions sharing unified 5-slot budget (Skeleton=1, Wolf=2, Mummy=5!) */
  public companions: CompanionActorState[] = [];
  /** Fallen enemy/skeleton corpses available for Necromancer Raise/Explode/Harvest (18s lifespan) */
  public corpses: CorpseEntity[] = [];
  /** Active world bounds synced from current city/dungeon map (replaces legacy ±8.4 arena box!) */
  public worldBounds = { minX: -48, maxX: 48, minZ: -58, maxZ: 48 };
  /** Battlemage Aegis arcane absorb shield pool (visualized on HUD HP bar!) */
  public aegisShield = 0;
  public aegisMaxShield = 0;

  private clampX(x: number): number {
    return Math.max(this.worldBounds.minX, Math.min(this.worldBounds.maxX, x));
  }

  private clampZ(z: number): number {
    return Math.max(this.worldBounds.minZ, Math.min(this.worldBounds.maxZ, z));
  }

  public stats: LegacyComputedStats;
  public hp: number;

  private events: LegacyCombatEvent[] = [];
  private rng: () => number;
  private lastHeroX = 0;
  private lastHeroZ = 0;
  private lastAllEnemies: CombatActorTarget[] = [];
  private windWalkQueue: Array<{
    targetId: string;
    delay: number;
    stealthBonus: number;
    forceCrit: boolean;
  }> = [];
  private spiritTranceTickAcc = 0;
  private songOfVigorTickAcc = 0;
  private heroDiseaseAuraAcc = 0;

  /** Primary companion getter (Wolf or first living companion) for single-pet compatibility */
  public get companion(): CompanionActorState | null {
    return (
      this.companions.find((c) => c.kind === 'wolf' && c.alive) ??
      this.companions.find((c) => c.alive) ??
      null
    );
  }

  public getUsedSummonSlots(): number {
    return this.companions.reduce((sum, c) => sum + (c.alive ? c.slotCost : 0), 0);
  }

  public dismissCompanion(id: string): boolean {
    const idx = this.companions.findIndex((c) => c.id === id);
    if (idx < 0) return false;
    const removed = this.companions.splice(idx, 1)[0];
    this.emit({ type: 'toast', text: `已解散召唤物【${removed.name}】` });
    return true;
  }

  /**
   * Builds the unified list of all friendly combat actors (Hero + living Companions + future followers)
   * so enemy aggro & threat transfer works seamlessly across all allies!
   */
  public getFriendlyCombatTargets(heroX = this.lastHeroX, heroZ = this.lastHeroZ): FriendlyCombatTarget[] {
    const list: FriendlyCombatTarget[] = [
      {
        id: 'hero',
        kind: 'hero',
        name: '主角',
        x: heroX,
        z: heroZ,
        alive: this.hp > 0,
        stealthed: hasLegacyStatus(this.heroStatuses, 'stealth'),
        threatWeight:
          hasLegacyStatus(this.heroStatuses, 'defend') ||
          hasLegacyStatus(this.heroStatuses, 'shield_wall') ||
          hasLegacyStatus(this.heroStatuses, 'revenge')
            ? 1.55
            : 1.0,
      },
    ];
    for (const c of this.companions) {
      if (!c.alive) continue;
      list.push({
        id: c.id,
        kind: 'companion',
        name: c.name,
        x: c.x,
        z: c.z,
        alive: true,
        stealthed: false,
        threatWeight: c.kind === 'mummy' ? 2.1 : c.kind === 'wolf' ? 1.45 : 1.25,
      });
    }
    return list;
  }

  constructor(rng?: () => number) {
    this.rng = rng ?? Math.random;
    this.weapon = deriveWeaponProfileFromGear(this.equippedGear);
    this.stats = this.computeStats();
    this.hp = this.stats.maxHp;
  }

  public getBasePlusAllocatedAttrs(): LegacyAttrs {
    if (this.sandboxMode) {
      return { str: 55, dex: 55, int: 55, skl: 55, end: 55, cha: 55 };
    }
    return {
      str: this.baseAttrs.str + this.allocatedAttrs.str,
      dex: this.baseAttrs.dex + this.allocatedAttrs.dex,
      int: this.baseAttrs.int + this.allocatedAttrs.int,
      skl: this.baseAttrs.skl + this.allocatedAttrs.skl,
      end: this.baseAttrs.end + this.allocatedAttrs.end,
      cha: this.baseAttrs.cha + this.allocatedAttrs.cha,
    };
  }

  public isInVictoryBanner(x = this.lastHeroX, z = this.lastHeroZ): boolean {
    return this.groundZones.some(
      (gz) => gz.kind === 'victory_banner' && Math.hypot(gz.x - x, gz.z - z) <= gz.radius
    );
  }

  public isInSmokeBomb(x = this.lastHeroX, z = this.lastHeroZ): boolean {
    return this.groundZones.some(
      (gz) => gz.kind === 'smoke_bomb' && Math.hypot(gz.x - x, gz.z - z) <= gz.radius
    );
  }

  public computeStats(): LegacyComputedStats {
    const maxHpRef = this.stats?.maxHp || 1;
    const hpRatio = this.hp !== undefined ? Math.max(0, Math.min(1, this.hp / maxHpRef)) : 1.0;
    return computeLegacyStats({
      level: this.level,
      baseAttrs: this.getBasePlusAllocatedAttrs(),
      equippedGear: this.equippedGear,
      equippedPassives: this.equippedPassives,
      statuses: this.heroStatuses,
      inVictoryBanner: this.isInVictoryBanner(),
      inSmokeBomb: this.isInSmokeBomb(),
      hpRatio,
    });
  }

  public recompute(refillHp = false): void {
    this.weapon = deriveWeaponProfileFromGear(this.equippedGear);
    const prevMax = this.stats?.maxHp || 1;
    const ratio = Math.max(0, Math.min(1, (this.hp || prevMax) / prevMax));
    this.stats = this.computeStats();
    this.hp = refillHp
      ? this.stats.maxHp
      : Math.max(1, Math.min(this.stats.maxHp, Math.round(ratio * this.stats.maxHp)));

    // Keep all living summoned companions synced with Leader (+50% HP/DMG) & Army of Doom (+50% HP)!
    for (const pet of this.companions) {
      if (!pet.alive) continue;
      const computed =
        pet.kind === 'wolf'
          ? this.computeWolfStats()
          : pet.kind === 'mummy'
            ? this.computeMummyStats()
            : this.computeSkeletonStats();
      const petRatio = Math.max(0.05, Math.min(1, pet.hp / Math.max(1, pet.maxHp)));
      pet.maxHp = computed.maxHp;
      pet.hp = Math.max(1, Math.min(computed.maxHp, Math.round(petRatio * computed.maxHp)));
      pet.attackDamage = computed.attackDamage;
    }
  }

  public computeWolfStats(): { maxHp: number; attackDamage: number } {
    const statMult = this.stats.companionStatMult;
    const maxHp = Math.round(
      (260 + this.level * 26 + this.stats.attrs.end * 8 + this.stats.attrs.cha * 5) *
        statMult *
        this.stats.companionHpMult
    );
    const attackDamage = Math.round(
      (26 + this.level * 3.5 + this.stats.attrs.dex * 1.35 + this.stats.attrs.cha * 0.9) * statMult
    );
    return { maxHp, attackDamage };
  }

  public computeSkeletonStats(): { maxHp: number; attackDamage: number; duration: number } {
    const statMult = this.stats.companionStatMult;
    const maxHp = Math.round(
      (165 + this.level * 18 + this.stats.attrs.int * 5 + this.stats.attrs.cha * 6) *
        statMult *
        this.stats.companionHpMult
    );
    const attackDamage = Math.round(
      (20 + this.level * 2.8 + this.stats.attrs.int * 0.95 + this.stats.attrs.cha * 0.85) * statMult
    );
    return { maxHp, attackDamage, duration: 60.0 * this.stats.companionDurationMult };
  }

  public computeMummyStats(): { maxHp: number; attackDamage: number; duration: number } {
    const statMult = this.stats.companionStatMult;
    const maxHp = Math.round(
      (620 + this.level * 52 + this.stats.attrs.int * 14 + this.stats.attrs.cha * 16) *
        statMult *
        this.stats.companionHpMult
    );
    const attackDamage = Math.round(
      (46 + this.level * 5.2 + this.stats.attrs.int * 1.85 + this.stats.attrs.cha * 1.65) *
        statMult
    );
    return { maxHp, attackDamage, duration: 300.0 * this.stats.companionDurationMult };
  }

  // =========================================================================
  // Equipment System with Passive Prerequisite Enforcement!
  // =========================================================================

  public canEquipItem(itemId: string): { ok: boolean; reason?: string } {
    const item = EQUIPMENT_BY_ID[itemId];
    if (!item) return { ok: false, reason: '未知装备' };

    if (item.requiredPassiveId && !this.hasPassive(item.requiredPassiveId)) {
      const pDef = LEGACY_SKILLS_BY_ID[item.requiredPassiveId];
      return {
        ok: false,
        reason: `需先装备被动【${pDef?.name ?? item.requiredPassiveId}】`,
      };
    }

    if (
      item.requiredAttrs &&
      !meetsLegacyRequirements(this.stats.attrs, item.requiredAttrs, this.stats.reqDiscountMult)
    ) {
      return { ok: false, reason: '角色属性未达装备要求' };
    }

    if (item.slot === 'offHand') {
      const main = this.equippedGear.mainHand ? EQUIPMENT_BY_ID[this.equippedGear.mainHand] : null;
      if (main?.twoHanded) {
        return { ok: false, reason: `主手【${main.name}】为双手武器，无法装备副手` };
      }
    }

    return { ok: true };
  }

  public equipItem(itemId: string): boolean {
    const chk = this.canEquipItem(itemId);
    if (!chk.ok) {
      if (chk.reason) this.emit({ type: 'toast', text: chk.reason });
      return false;
    }
    const item = EQUIPMENT_BY_ID[itemId];

    // Equipping a 2H weapon automatically clears offHand back to bag
    if (item.slot === 'mainHand' && item.twoHanded && this.equippedGear.offHand) {
      this.equippedGear.offHand = null;
    }

    // Prevent equipping the exact same trinket in both trinket slots
    if (item.slot === 'trinket1' && this.equippedGear.trinket2 === itemId) {
      this.equippedGear.trinket2 = null;
    } else if (item.slot === 'trinket2' && this.equippedGear.trinket1 === itemId) {
      this.equippedGear.trinket1 = null;
    }

    this.equippedGear[item.slot] = itemId;
    this.recompute(false);
    this.emit({ type: 'toast', text: `已装备【${item.name}】` });
    return true;
  }

  public unequipSlot(slot: EquipSlotId): boolean {
    if (!this.equippedGear[slot]) return false;
    const item = EQUIPMENT_BY_ID[this.equippedGear[slot]!];
    this.equippedGear[slot] = null;
    this.recompute(false);
    if (item) this.emit({ type: 'toast', text: `已卸下【${item.name}】` });
    return true;
  }

  /**
   * Convenience preset loader (used by Hero/Loadout quick buttons and unit tests)
   * Automatically unlocks & equips required passives ONLY in sandbox or when testing preset loadouts cleanly.
   */
  public applyWeaponPreset(loadoutId: string, autoSatisfyPassive = false): void {
    const map: Record<string, { main: string | null; off: string | null }> = {
      sword_shield: { main: 'eq_iron_sword', off: 'eq_badge_shield' },
      mace_shield: { main: 'eq_iron_mace', off: 'eq_badge_shield' },
      sword_bow: { main: 'eq_iron_sword', off: 'eq_hunter_bow' },
      greatsword: { main: 'eq_royal_greatsword', off: null },
      greataxe: { main: 'eq_berserker_axe', off: null },
      dual_daggers: { main: 'eq_shadow_dagger', off: 'eq_offhand_dagger' },
      rapier: { main: 'eq_bard_rapier', off: null },
      staff_book: { main: 'eq_arcane_staff', off: 'eq_grimoire_open' },
      unarmed: { main: null, off: null },
    };
    const preset = map[loadoutId] ?? { main: null, off: null };

    if (autoSatisfyPassive) {
      for (const id of [preset.main, preset.off]) {
        const reqP = id ? EQUIPMENT_BY_ID[id]?.requiredPassiveId : undefined;
        if (reqP && !this.hasPassive(reqP)) {
          this.unlockedSkills.add(reqP);
          const empty = this.equippedPassives.indexOf(null);
          if (empty >= 0) this.equippedPassives[empty] = reqP;
        }
      }
    }

    this.equippedGear.mainHand = null;
    this.equippedGear.offHand = null;

    if (preset.main && this.canEquipItem(preset.main).ok) {
      this.equippedGear.mainHand = preset.main;
    } else if (preset.main) {
      const chk = this.canEquipItem(preset.main);
      if (chk.reason) this.emit({ type: 'toast', text: chk.reason });
    }

    if (preset.off && this.canEquipItem(preset.off).ok) {
      this.equippedGear.offHand = preset.off;
    } else if (preset.off) {
      const chk = this.canEquipItem(preset.off);
      if (chk.reason) this.emit({ type: 'toast', text: chk.reason });
    }

    this.recompute(false);
  }

  /**
   * Enforces passive-gated gear whenever passives change:
   * e.g., unequipping Shield Training immediately removes any equipped Shield back to bag!
   */
  private validateEquippedGearAgainstPassives(): void {
    for (const slot of Object.keys(this.equippedGear) as EquipSlotId[]) {
      const id = this.equippedGear[slot];
      if (!id) continue;
      const item = EQUIPMENT_BY_ID[id];
      if (item?.requiredPassiveId && !this.hasPassive(item.requiredPassiveId)) {
        const pDef = LEGACY_SKILLS_BY_ID[item.requiredPassiveId];
        this.equippedGear[slot] = null;
        this.emit({
          type: 'toast',
          text: `已卸下被动【${pDef?.name ?? item.requiredPassiveId}】，【${item.name}】已自动收回背包`,
        });
      }
    }
  }

  public setSandboxMode(enabled: boolean): void {
    this.sandboxMode = enabled;
    if (enabled) {
      this.gold = Math.max(this.gold, 99999);
    }
    this.recompute(true);
    this.emit({
      type: 'toast',
      text: enabled
        ? `沙盒测试模式已开启：全属性 55、99999 金币，可学习全部 ${Object.keys(LEGACY_SKILLS_BY_ID).length} 个技能！`
        : '已关闭沙盒测试模式，恢复正常属性成长。',
    });
  }

  public unlockAllReadySkills(): void {
    const ids = Object.keys(LEGACY_SKILLS_BY_ID);
    for (const id of ids) {
      this.unlockedSkills.add(id);
    }
    this.emit({ type: 'toast', text: `已一键解锁当前已实装的全部 ${ids.length} 个技能！` });
  }

  public allocateAttr(key: LegacyAttrKey, amount = 1): boolean {
    if (this.sandboxMode) return false;
    const n = Math.min(amount, this.attributePoints);
    if (n <= 0) return false;
    this.allocatedAttrs[key] += n;
    this.attributePoints -= n;
    this.recompute(false);
    return true;
  }

  public resetAttrs(): void {
    let total = 0;
    (Object.keys(this.allocatedAttrs) as LegacyAttrKey[]).forEach((k) => {
      total += this.allocatedAttrs[k];
      this.allocatedAttrs[k] = 0;
    });
    this.attributePoints += total;
    this.recompute(false);
    this.emit({ type: 'toast', text: `已重置 ${total} 点属性` });
  }

  public canLearnSkill(skillId: string): { ok: boolean; reason?: string } {
    const def = LEGACY_SKILLS_BY_ID[skillId];
    if (!def) return { ok: false, reason: '未知技能' };
    if (this.unlockedSkills.has(skillId)) return { ok: false, reason: '已学习' };
    if (!meetsLegacyRequirements(this.stats.attrs, def.requirements, this.stats.reqDiscountMult)) {
      return { ok: false, reason: '属性未达到导师门槛' };
    }
    if (!this.sandboxMode && this.gold < def.goldCost) {
      return { ok: false, reason: `金币不足（需 ${def.goldCost}G）` };
    }
    return { ok: true };
  }

  public learnSkill(skillId: string): boolean {
    const chk = this.canLearnSkill(skillId);
    if (!chk.ok) return false;
    const def = LEGACY_SKILLS_BY_ID[skillId];
    if (!this.sandboxMode) {
      this.gold -= def.goldCost;
    }
    this.unlockedSkills.add(skillId);

    if (def.kind === 'active') {
      const idx = this.equippedActives.indexOf(null);
      if (idx >= 0) this.equippedActives[idx] = skillId;
    } else {
      const idx = this.equippedPassives.indexOf(null);
      if (idx >= 0) this.equippedPassives[idx] = skillId;
      this.recompute(false);
    }

    this.emit({ type: 'toast', text: `已学会【${def.name} (${def.englishName})】！` });
    return true;
  }

  public equipSkill(slotIndex: number, skillId: string | null, kind: 'active' | 'passive'): boolean {
    const arr = kind === 'active' ? this.equippedActives : this.equippedPassives;
    if (slotIndex < 0 || slotIndex >= arr.length) return false;
    if (skillId !== null) {
      const def = LEGACY_SKILLS_BY_ID[skillId];
      if (!def || def.kind !== kind || !this.unlockedSkills.has(skillId)) return false;
      const prev = arr.indexOf(skillId);
      if (prev >= 0 && prev !== slotIndex) {
        arr[prev] = arr[slotIndex];
      }
    }
    arr[slotIndex] = skillId;
    if (kind === 'passive') {
      this.validateEquippedGearAgainstPassives();
      this.recompute(false);
    }
    return true;
  }

  public hasPassive(id: string): boolean {
    return this.equippedPassives.includes(id);
  }

  public emit(ev: LegacyCombatEvent): void {
    this.events.push(ev);
  }

  public consumeEvents(): LegacyCombatEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  public tryConsumeTeleportCharge(): boolean {
    const tp = this.heroStatuses.find((s) => s.type === 'teleport_charges');
    if (!tp || !tp.charges || tp.charges <= 0) return false;
    tp.charges -= 1;
    if (tp.charges <= 0) {
      removeLegacyStatus(this.heroStatuses, 'teleport_charges');
    }
    return true;
  }

  /**
   * Applies a status to the Hero, respecting Knight passive `Grit` (-50% negative status duration)
   * AND Bard passive `Favored Soul` (+25% positive finite buff duration!).
   */
  public applyStatusToHero(
    incoming: Omit<LegacyStatusEffect, 'id' | 'maxDuration' | 'stacks'> & { stacks?: number }
  ): LegacyStatusEffect {
    let duration = incoming.duration;
    if (Number.isFinite(duration)) {
      if (incoming.isDebuff) {
        duration *= this.stats.debuffDurationMult;
      } else {
        duration *= this.stats.buffDurationMult;
      }
    }
    return applyLegacyStatus(this.heroStatuses, { ...incoming, duration });
  }

  /**
   * Applies a status to an Enemy, respecting Witch passive `Lasting Affliction` (+2.0s finite debuffs!).
   */
  public applyStatusToEnemy(
    target: CombatActorTarget,
    incoming: Omit<LegacyStatusEffect, 'id' | 'maxDuration' | 'stacks'> & { stacks?: number }
  ): LegacyStatusEffect {
    const duration =
      incoming.isDebuff && Number.isFinite(incoming.duration)
        ? incoming.duration + this.stats.enemyDebuffBonusSec
        : incoming.duration;
    return applyLegacyStatus(target.statuses, { ...incoming, duration });
  }

  /** Returns which Battlemage elemental weapon enchant is currently active, if any */
  public getActiveElementalEnchant(): 'flame' | 'arctic' | 'thundering' | null {
    if (hasLegacyStatus(this.heroStatuses, 'flame_weapon')) return 'flame';
    if (hasLegacyStatus(this.heroStatuses, 'arctic_weapon')) return 'arctic';
    if (hasLegacyStatus(this.heroStatuses, 'thundering_weapon')) return 'thundering';
    return null;
  }

  public spawnCorpse(x: number, z: number): CorpseEntity {
    const corpse: CorpseEntity = {
      id: `corpse_${corpseSeq++}`,
      x,
      z,
      duration: 18.0,
      maxDuration: 18.0,
    };
    this.corpses.push(corpse);
    if (this.corpses.length > 12) {
      this.corpses.shift();
    }
    return corpse;
  }

  private findNearestCorpses(x: number, z: number, maxRange: number, limit: number): CorpseEntity[] {
    return this.corpses
      .filter((c) => Math.hypot(c.x - x, c.z - z) <= maxRange)
      .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
      .slice(0, limit);
  }

  /**
   * Breaks Rogue Stealth immediately on any world interaction (NPC talk, chest open, etc.).
   */
  public breakStealth(reasonText = '互动打破潜行'): boolean {
    if (removeLegacyStatus(this.heroStatuses, 'stealth')) {
      this.emit({ type: 'status', x: this.lastHeroX, z: this.lastHeroZ, text: reasonText });
      return true;
    }
    return false;
  }

  /**
   * Skill-triggered self-heal (Holy Word, Aura of Light lifesteal, etc.)
   * Activates Paladin passive `Word of Retribution` (+20% damage for 10s)!
   */
  public applyHeroSkillHeal(rawAmount: number, isCrit = false): number {
    const healAmt = Math.max(1, Math.round(rawAmount));
    const actual = Math.min(this.stats.maxHp - this.hp, healAmt);
    if (actual > 0) {
      this.hp += actual;
    }
    this.emit({
      type: 'heal',
      targetKind: 'hero',
      x: this.lastHeroX,
      z: this.lastHeroZ,
      value: healAmt,
      isCrit,
    });
    if (this.hasPassive('paladin_word_of_retribution')) {
      applyLegacyStatus(this.heroStatuses, {
        type: 'retribution_buff',
        name: '报复圣言 (+20%全伤)',
        duration: 10.0,
        maxStacks: 1,
        isDebuff: false,
      });
      this.recompute(false);
    }
    return actual;
  }

  /**
   * Enemy heal helper respecting Ranger passive `Mortal Wounds` (-30% healing received).
   */
  public healEnemy(target: CombatActorTarget, rawHeal: number): number {
    if (!target.alive) return 0;
    const mult = hasLegacyStatus(target.statuses, 'mortal_wounds') ? 0.7 : 1.0;
    const amount = Math.max(1, Math.round(rawHeal * mult));
    const actual = Math.min(target.maxHp - target.hp, amount);
    target.hp += actual;
    return actual;
  }

  /**
   * Cancels an in-progress skill windup (e.g., when player clicks to move/dodge during cast).
   * Skill is NOT placed on cooldown since it never fired!
   */
  public cancelActiveCast(silent = false): boolean {
    if (!this.activeCast) return false;
    const name = this.activeCast.skillName;
    this.activeCast = null;
    if (!silent) {
      this.emit({ type: 'status', x: this.lastHeroX, z: this.lastHeroZ, text: `打断施法：${name}` });
    }
    return true;
  }

  // =========================================================================
  // Check Usability, Cast Windup & Execute Active Skills
  // =========================================================================

  public checkSkillUsable(skillId: string, ctx: LegacyCastContext): LegacySkillCheckResult {
    const def = LEGACY_SKILLS_BY_ID[skillId];
    if (!def || def.kind !== 'active') return { ok: false, reason: '非主动技能' };

    if (this.activeCast) {
      return { ok: false, reason: `正在释放【${this.activeCast.skillName}】前摇中` };
    }

    const cd = this.cooldowns[skillId] ?? 0;
    if (cd > 0.05) return { ok: false, reason: `冷却中 (${cd.toFixed(1)}s)` };

    const wCheck = checkWeaponRequirement(def.weaponReq, this.weapon);
    if (!wCheck.ok) return { ok: false, reason: wCheck.label };

    // Authentic Rogue Stealth rule: cannot enter stealth while actively targeted by enemies
    // (Note: Smoke Bomb does NOT break enemy sight/aggro — it only forces ranged enemies into melee!)
    if (
      skillId === 'rogue_stealth' &&
      !hasLegacyStatus(this.heroStatuses, 'stealth') &&
      ctx.isTargetedByEnemies
    ) {
      return { ok: false, reason: '正被敌人锁定攻击，无法进入潜行！' };
    }

    // Authentic Barbarian Last Stand rule: usable ONLY when current HP < 30%!
    if (skillId === 'barbarian_last_stand' && this.hp / Math.max(1, this.stats.maxHp) >= 0.3) {
      return { ok: false, reason: '仅在当前生命值低于 30% 时可释放！' };
    }

    // Battlemage `元素打击 (Mana Strike)` requires an active Flame/Arctic/Thundering Weapon enchant!
    if (skillId === 'battlemage_mana_strike' && !this.getActiveElementalEnchant()) {
      return { ok: false, reason: '需先开启火焰/寒冰/雷霆武器附魔之一！' };
    }

    // Battlemage `Backlash` requires at least 1 active Hero debuff!
    if (skillId === 'battlemage_backlash' && !this.heroStatuses.some((s) => s.isDebuff)) {
      return { ok: false, reason: '身上没有可驱散的负面状态！' };
    }

    // Ranger `Summon Pet`: max 1 Wolf (re-cast heals); spawning a new Wolf needs 2 free summon slots!
    if (skillId === 'ranger_summon_pet') {
      const hasWolf = this.companions.some((c) => c.kind === 'wolf' && c.alive);
      if (!hasWolf && this.getUsedSummonSlots() + 2 > MAX_SUMMON_SLOTS) {
        return {
          ok: false,
          reason: `召唤空间不足：战狼需占 2 格（当前已占 ${this.getUsedSummonSlots()}/${MAX_SUMMON_SLOTS}）`,
        };
      }
    }

    // Necromancer `Raise Skeleton`: needs a corpse within 9m AND 1 free summon slot!
    if (skillId === 'necromancer_raise_skeleton') {
      if (this.getUsedSummonSlots() + 1 > MAX_SUMMON_SLOTS) {
        return {
          ok: false,
          reason: `召唤空间已满 (${this.getUsedSummonSlots()}/${MAX_SUMMON_SLOTS})，请先解散现有召唤物`,
        };
      }
      if (this.findNearestCorpses(ctx.heroX, ctx.heroZ, 9.0, 1).length === 0) {
        return { ok: false, reason: '9m 内没有可复活的阵亡尸骸（请先击杀敌人）' };
      }
    }

    // Necromancer `Corpse Explosion` & `Dark Harvest`: require nearby corpses!
    if (skillId === 'necromancer_corpse_explosion') {
      if (this.findNearestCorpses(ctx.heroX, ctx.heroZ, 10.0, 1).length === 0) {
        return { ok: false, reason: '10m 内没有可引爆的尸骸！' };
      }
    }
    if (skillId === 'necromancer_dark_harvest') {
      if (this.findNearestCorpses(ctx.heroX, ctx.heroZ, 9.0, 1).length === 0) {
        return { ok: false, reason: '9m 内没有可收割的尸骸！' };
      }
    }

    // Necromancer `Summon Mummy`: occupies all 5/5 slots (re-casting while Mummy alive refreshes it!)
    if (skillId === 'necromancer_summon_mummy') {
      const hasMummy = this.companions.some((c) => c.kind === 'mummy' && c.alive);
      if (!hasMummy && this.getUsedSummonSlots() + 5 > MAX_SUMMON_SLOTS) {
        return {
          ok: false,
          reason: `木乃伊需占满全部 5/5 召唤空间（当前已占 ${this.getUsedSummonSlots()}/${MAX_SUMMON_SLOTS}，请先点 × 解散其他召唤物）`,
        };
      }
    }

    if (def.targetMode === 'enemy') {
      if (!ctx.selectedEnemy || !ctx.selectedEnemy.alive) {
        return { ok: false, reason: '请先左键选中一名敌人' };
      }
      const d = Math.hypot(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ);
      if (def.minRange !== undefined && d < def.minRange) {
        return {
          ok: false,
          reason: `距离过近 (${d.toFixed(1)}m / 需 ≥ ${def.minRange.toFixed(1)}m 起冲)`,
        };
      }
      if (def.range && d > def.range + 0.35) {
        return { ok: false, reason: `距离过远 (${d.toFixed(1)}m / ${def.range}m)` };
      }
    } else if (def.targetMode === 'enemy_or_chest') {
      const hasEnemy = Boolean(ctx.selectedEnemy && ctx.selectedEnemy.alive);
      const hasChest = Boolean(ctx.selectedChestPos);
      if (!hasEnemy && !hasChest) {
        return { ok: false, reason: '请先选中敌人或宝箱' };
      }
      const tx = hasEnemy ? ctx.selectedEnemy!.x : ctx.selectedChestPos!.x;
      const tz = hasEnemy ? ctx.selectedEnemy!.z : ctx.selectedChestPos!.z;
      const d = Math.hypot(tx - ctx.heroX, tz - ctx.heroZ);
      if (def.range && d > def.range + 0.35) {
        return { ok: false, reason: `请走近至 ${def.range}m 内` };
      }
    }

    return { ok: true };
  }

  public castSkillSlot(
    slotIndex: number,
    ctx: LegacyCastContext,
    opts?: { instant?: boolean }
  ): boolean {
    const skillId = this.equippedActives[slotIndex];
    if (!skillId) return false;
    return this.castSkill(skillId, ctx, opts);
  }

  public castSkill(
    skillId: string,
    ctx: LegacyCastContext,
    opts?: { instant?: boolean }
  ): boolean {
    const check = this.checkSkillUsable(skillId, ctx);
    if (!check.ok) {
      if (check.reason) this.emit({ type: 'toast', text: check.reason });
      return false;
    }

    const def = LEGACY_SKILLS_BY_ID[skillId];
    const castYaw = ctx.selectedEnemy
      ? Math.atan2(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ)
      : ctx.selectedChestPos
        ? Math.atan2(ctx.selectedChestPos.x - ctx.heroX, ctx.selectedChestPos.z - ctx.heroZ)
        : ctx.heroYaw;

    // Manually toggling OFF Stealth is crisp & instant
    const isUnstealthToggle =
      skillId === 'rogue_stealth' && hasLegacyStatus(this.heroStatuses, 'stealth');

    const windup = !opts?.instant && !isUnstealthToggle ? (def.castTime ?? 0) : 0;
    if (windup > 0) {
      if (def.animClip) {
        this.emit({ type: 'hero_anim', animClip: def.animClip, skillId });
      }
      this.activeCast = {
        skillId,
        skillName: def.name,
        color: def.color,
        elapsed: 0,
        totalCastTime: windup,
        targetId: ctx.selectedEnemy?.id ?? null,
        targetChestPos: ctx.selectedChestPos ? { ...ctx.selectedChestPos } : null,
        castYaw,
      };
      return true;
    }

    this.executeSkillNow(skillId, { ...ctx, heroYaw: castYaw }, true);
    return true;
  }

  private executeSkillNow(skillId: string, ctx: LegacyCastContext, emitAnim: boolean): void {
    const def = LEGACY_SKILLS_BY_ID[skillId];
    if (!def) return;
    this.lastAllEnemies = ctx.allEnemies;

    // Ranger Premeditate (100% guaranteed 0 CD on next skill!) OR Equipment / Time Warp Instant Cooldown Reset proc!
    const premeditated =
      skillId !== 'ranger_premeditate' && removeLegacyStatus(this.heroStatuses, 'premeditate');
    const instantReset =
      !premeditated &&
      this.stats.instantCooldownChance > 0 &&
      def.cooldown >= 4 &&
      this.rng() < this.stats.instantCooldownChance;

    this.cooldowns[skillId] = premeditated || instantReset ? 0 : def.cooldown;
    if (premeditated) {
      this.emit({
        type: 'instant_cd',
        x: ctx.heroX,
        z: ctx.heroZ,
        text: '🧠 深谋远虑：0 CD 连发!',
      });
    } else if (instantReset) {
      this.emit({
        type: 'instant_cd',
        x: ctx.heroX,
        z: ctx.heroZ,
        text: '⚡ 瞬时冷却刷新!',
      });
    }

    if (emitAnim && def.animClip) {
      this.emit({ type: 'hero_anim', animClip: def.animClip, skillId });
    }

    // Authentic Battleheart Legacy Stealth Break rule:
    // ANY active skill other than Stealth itself immediately breaks Stealth!
    // Offensive damage skills gain the +50% damage & guaranteed crit ambush bonus!
    const isDamageSkill = Boolean(def.damageType);
    let stealthBreak = false;
    if (skillId !== 'rogue_stealth' && removeLegacyStatus(this.heroStatuses, 'stealth')) {
      if (isDamageSkill) {
        stealthBreak = true;
      } else {
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '施法打破潜行' });
      }
    }

    // Witch `Blood Magic`: next active damage skill deals +20% damage & 100% crit!
    let bloodMagicProc = false;
    if (
      isDamageSkill &&
      skillId !== 'witch_blood_magic' &&
      removeLegacyStatus(this.heroStatuses, 'blood_magic')
    ) {
      bloodMagicProc = true;
      this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '🩸 血魔法必暴 (+20%伤)!' });
    }

    const stealthBonus = (stealthBreak ? 1.5 : 1.0) * (bloodMagicProc ? 1.2 : 1.0);
    const forceAmpCrit = stealthBreak || bloodMagicProc;
    // Keep existing variable alias `stealthBreak` in downstream cases? Better: assign `stealthBreak = forceAmpCrit`!
    stealthBreak = forceAmpCrit;

    switch (skillId) {
      // ================== KNIGHT ==================
      case 'knight_power_attack': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 3.0 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        break;
      }
      case 'knight_cleave': {
        const reach = def.range ?? 3.6;
        const yaw = ctx.selectedEnemy
          ? Math.atan2(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ)
          : ctx.heroYaw;
        this.emit({
          type: 'vfx_cleave',
          x: ctx.heroX,
          z: ctx.heroZ,
          yaw,
          radius: reach,
          color: 0xf97316,
        });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ);
          if (d > reach) continue;
          let diff = Math.atan2(e.x - ctx.heroX, e.z - ctx.heroZ) - yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          if (Math.abs(diff) <= Math.PI * 0.6 || d < 1.3) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.weaponPower * 2.5 * stealthBonus,
              damageType: 'physical',
              isWeaponAttack: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
          }
        }
        break;
      }
      case 'knight_defend': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'defend',
          name: '举盾绝对防御',
          duration: 4.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.4, color: 0x60a5fa });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '举盾防御 (物免4s)!' });
        break;
      }
      case 'knight_intimidate': {
        // Authentic Battleheart Legacy Intimidate:
        // Primary target is PARALYZED IN FEAR (frozen in place 5s);
        // Other nearby enemies within 5m PANIC and flee for 5s!
        const primary = ctx.selectedEnemy!;
        this.emit({ type: 'vfx_intimidate', x: primary.x, z: primary.z, radius: 5.0, color: 0xf43f5e });
        applyLegacyStatus(primary.statuses, {
          type: 'fear_paralyze',
          name: '恐惧僵直',
          duration: 5.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: primary.x, z: primary.z, text: '恐惧僵直 5s!' });

        for (const e of ctx.allEnemies) {
          if (!e.alive || e.id === primary.id) continue;
          if (Math.hypot(e.x - primary.x, e.z - primary.z) <= 5.0) {
            applyLegacyStatus(e.statuses, {
              type: 'fear',
              name: '恐慌逃窜',
              duration: 5.0,
              maxStacks: 1,
              isDebuff: true,
              isHardCC: true,
            });
            this.emit({ type: 'status', x: e.x, z: e.z, text: '恐慌 5s!' });
          }
        }
        break;
      }
      case 'knight_shield_wall': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'shield_wall',
          name: '钢铁盾墙 (-50%承伤)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.8, color: 0x3b82f6 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '钢铁盾墙 (-50%伤害)!' });
        break;
      }
      case 'knight_shield_rush': {
        const t = ctx.selectedEnemy!;
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const d = Math.max(0.01, Math.hypot(dx, dz));
        const stopX = t.x - (dx / d) * 1.35;
        const stopZ = t.z - (dz / d) * 1.35;
        this.emit({ type: 'hero_dash', x: ctx.heroX, z: ctx.heroZ, toX: stopX, toZ: stopZ });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 2.4 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        applyLegacyStatus(t.statuses, {
          type: 'knockdown',
          name: '击倒',
          duration: 2.5,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '盾击击倒!' });
        break;
      }
      case 'knight_victory_banner': {
        this.groundZones = this.groundZones.filter((z) => z.kind !== 'victory_banner');
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'victory_banner',
          x: ctx.heroX,
          z: ctx.heroZ,
          radius: 5.0,
          duration: 15.0,
          maxDuration: 15.0,
          tickInterval: 0.5,
          tickTimer: 0.5,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_banner', x: ctx.heroX, z: ctx.heroZ, radius: 5.0, color: 0xfacc15 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '胜利战旗 (+50%暴击 +20%伤害)!' });
        break;
      }
      case 'knight_revenge': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'revenge',
          name: '复仇反击',
          duration: 6.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.7, color: 0xdc2626 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '复仇反击 (6s)!' });
        break;
      }

      // ================== WIZARD ==================
      case 'wizard_chain_lightning': {
        const first = ctx.selectedEnemy!;
        const chain: CombatActorTarget[] = [first];
        const visited = new Set<string>([first.id]);
        let cur = first;
        for (let jump = 0; jump < 3; jump++) {
          let nextBest: CombatActorTarget | null = null;
          let bestD = 5.8;
          for (const e of ctx.allEnemies) {
            if (!e.alive || visited.has(e.id)) continue;
            const d = Math.hypot(e.x - cur.x, e.z - cur.z);
            if (d < bestD) {
              bestD = d;
              nextBest = e;
            }
          }
          if (!nextBest) break;
          chain.push(nextBest);
          visited.add(nextBest.id);
          cur = nextBest;
        }

        this.emit({
          type: 'vfx_chain_lightning',
          points: [
            { x: ctx.heroX, z: ctx.heroZ },
            ...chain.map((c) => ({ x: c.x, z: c.z })),
          ],
          color: 0x38bdf8,
        });

        chain.forEach((target, idx) => {
          const decay = Math.pow(0.85, idx);
          this.applyHeroDamageToEnemy(target, {
            baseAmount: this.stats.spellPower * 2.55 * decay * stealthBonus,
            damageType: 'lightning',
            isSpell: true,
            isAoE: chain.length > 1,
            forceCrit: stealthBreak && idx === 0,
          });
        });
        break;
      }
      case 'wizard_meteor': {
        // Delayed AoE Meteor: after cast windup finishes, locks a 3.6m warning zone on the ground;
        // 2.2s later the giant meteor slams down and deals massive fire damage + burn!
        const tx = ctx.selectedEnemy ? ctx.selectedEnemy.x : ctx.heroX + Math.sin(ctx.heroYaw) * 4.5;
        const tz = ctx.selectedEnemy ? ctx.selectedEnemy.z : ctx.heroZ + Math.cos(ctx.heroYaw) * 4.5;
        const radius = 3.6;
        const delay = def.impactDelay ?? 2.2;

        this.pendingImpacts.push({
          id: `imp_${impactSeq++}`,
          kind: 'meteor',
          skillId,
          x: tx,
          z: tz,
          radius,
          delayRemaining: delay,
          totalDelay: delay,
          baseDamage: this.stats.spellPower * 3.8 * stealthBonus,
          damageType: 'fire',
          isSpell: true,
          isAoE: true,
          forceCrit: stealthBreak,
          burnTickDamage: Math.round(this.stats.spellPower * 0.45),
          color: 0xf97316,
        });
        this.emit({ type: 'status', x: tx, z: tz, text: `☄ 陨石预警 (${delay.toFixed(1)}s)!` });
        break;
      }
      case 'wizard_blizzard': {
        // Authentic Battleheart Legacy Blizzard: spawns in front of hero and glides slowly forward,
        // slowing AND pulling enemies inward toward the swirling vortex center!
        let dirX = Math.sin(ctx.heroYaw);
        let dirZ = Math.cos(ctx.heroYaw);
        if (ctx.selectedEnemy) {
          const dx = ctx.selectedEnemy.x - ctx.heroX;
          const dz = ctx.selectedEnemy.z - ctx.heroZ;
          const d = Math.hypot(dx, dz);
          if (d > 0.1) {
            dirX = dx / d;
            dirZ = dz / d;
          }
        }
        const startX = ctx.heroX + dirX * 1.6;
        const startZ = ctx.heroZ + dirZ * 1.6;
        const glideSpeed = 2.0;

        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'blizzard',
          x: startX,
          z: startZ,
          vx: dirX * glideSpeed,
          vz: dirZ * glideSpeed,
          pullSpeed: 2.5,
          radius: 4.1,
          duration: 6.5,
          maxDuration: 6.5,
          tickInterval: 0.7,
          tickTimer: 0.12,
          tickDamage: this.stats.spellPower * 0.9 * stealthBonus,
        });
        this.emit({ type: 'vfx_blizzard', x: startX, z: startZ, radius: 4.1, color: 0x7dd3fc });
        break;
      }
      case 'wizard_teleport': {
        // Authentic Battleheart Legacy Teleport: infinite duration until 5 movement blinks are used!
        applyLegacyStatus(this.heroStatuses, {
          type: 'teleport_charges',
          name: '空间闪现',
          duration: Infinity,
          maxStacks: 1,
          charges: 5,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_stealth', x: ctx.heroX, z: ctx.heroZ, radius: 1.8, color: 0x818cf8 });
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: '空间闪现就绪 (接下来5次移动瞬移!)',
        });
        break;
      }
      case 'wizard_conflagrate': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.spellPower * 1.4 * stealthBonus,
          damageType: 'fire',
          isSpell: true,
          forceCrit: stealthBreak,
        });
        applyLegacyStatus(t.statuses, {
          type: 'burn',
          name: '烈焰焚身',
          duration: 8.0,
          maxStacks: 1,
          tickInterval: 1.0,
          tickDamage: Math.round(this.stats.spellPower * 0.78),
          tickDamageType: 'fire',
          isDebuff: true,
          isDot: true,
        });
        applyLegacyStatus(t.statuses, {
          type: 'fear',
          name: '灼烧恐慌',
          duration: 8.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'vfx_meteor', x: t.x, z: t.z, radius: 1.6, color: 0xef4444 });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '烈焰焚身 8s!' });
        break;
      }
      case 'wizard_shockwave': {
        // Authentic Wizard Thunderbolt: radial electric shockwave that damages, KNOCKS BACK, and knocks down!
        const radius = def.range ?? 4.8;
        this.emit({ type: 'vfx_shockwave', x: ctx.heroX, z: ctx.heroZ, radius, color: 0x22d3ee });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          const dx = e.x - ctx.heroX;
          const dz = e.z - ctx.heroZ;
          const dist = Math.hypot(dx, dz);
          if (dist <= radius) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.spellPower * 2.9 * stealthBonus,
              damageType: 'lightning',
              isSpell: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
            // Outward knockback push (2.4m), clamped within arena interior
            const nx = dist > 0.05 ? dx / dist : 1;
            const nz = dist > 0.05 ? dz / dist : 0;
            e.x = this.clampX(e.x + nx * 2.4);
            e.z = this.clampZ(e.z + nz * 2.4);
            applyLegacyStatus(e.statuses, {
              type: 'knockdown',
              name: '雷霆击倒',
              duration: 2.0,
              maxStacks: 1,
              isDebuff: true,
              isHardCC: true,
            });
          }
        }
        break;
      }
      case 'wizard_glacial_spike': {
        const t = ctx.selectedEnemy!;
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const len = Math.max(0.01, Math.hypot(dx, dz));
        const nx = dx / len;
        const nz = dz / len;
        const beamLen = 11.5;
        const endX = ctx.heroX + nx * beamLen;
        const endZ = ctx.heroZ + nz * beamLen;

        this.emit({
          type: 'vfx_glacial_spike',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: endX,
          toZ: endZ,
          color: 0x0ea5e9,
        });

        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          const ex = e.x - ctx.heroX;
          const ez = e.z - ctx.heroZ;
          const proj = ex * nx + ez * nz;
          if (proj < 0 || proj > beamLen) continue;
          const perp = Math.abs(ex * -nz + ez * nx);
          if (perp <= 1.35) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.spellPower * 3.6 * stealthBonus,
              damageType: 'ice',
              isSpell: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
            applyLegacyStatus(e.statuses, {
              type: 'slow',
              name: '极寒减速',
              duration: 4.0,
              maxStacks: 1,
              isDebuff: true,
            });
          }
        }
        break;
      }
      case 'wizard_time_stop': {
        this.emit({ type: 'vfx_time_stop', x: ctx.heroX, z: ctx.heroZ, radius: 16, color: 0x818cf8 });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          applyLegacyStatus(e.statuses, {
            type: 'time_stop',
            name: '时间静止',
            duration: 5.0,
            maxStacks: 1,
            isDebuff: true,
            isHardCC: true,
          });
        }
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '时空裂隙：全场静止 5 秒!' });
        break;
      }

      // ================== ROGUE ==================
      case 'rogue_sneak_attack': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 6.5 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        applyLegacyStatus(this.heroStatuses, {
          type: 'sneak_dodge',
          name: '闪避步 (+20%闪避)',
          duration: 3.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        break;
      }
      case 'rogue_poisoned_knife': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_knife',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0x10b981,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 1.15 * stealthBonus,
          damageType: 'poison',
          forceCrit: stealthBreak,
        });
        applyLegacyStatus(t.statuses, {
          type: 'poison',
          name: '剧毒',
          duration: 10.0,
          maxStacks: 2,
          tickInterval: 1.0,
          tickDamage: Math.round(this.stats.weaponPower * 0.42),
          tickDamageType: 'poison',
          isDebuff: true,
          isDot: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '剧毒 10s!' });
        break;
      }
      case 'rogue_stealth': {
        // Authentic Battleheart Legacy Stealth: INFINITE duration until broken by attacking!
        if (hasLegacyStatus(this.heroStatuses, 'stealth')) {
          removeLegacyStatus(this.heroStatuses, 'stealth');
          this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '解除潜行' });
        } else {
          applyLegacyStatus(this.heroStatuses, {
            type: 'stealth',
            name: '暗影潜行 (无限 · 下击必暴+50%)',
            duration: Infinity,
            maxStacks: 1,
            isDebuff: false,
          });
          this.emit({ type: 'vfx_stealth', x: ctx.heroX, z: ctx.heroZ, radius: 1.9, color: 0x9333ea });
          this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '潜行匿踪 (持续无限)!' });
        }
        break;
      }
      case 'rogue_thievery': {
        if (ctx.selectedEnemy && ctx.selectedEnemy.alive) {
          if (ctx.selectedEnemy.pickpocketed) {
            this.emit({ type: 'toast', text: `${ctx.selectedEnemy.name} 身上已经没有可偷的金币了！` });
          } else {
            ctx.selectedEnemy.pickpocketed = true;
            const stolen = Math.round((45 + Math.floor(this.rng() * 35)) * this.stats.goldFindMult);
            this.gold += stolen;
            this.emit({
              type: 'gold',
              x: ctx.selectedEnemy.x,
              z: ctx.selectedEnemy.z,
              value: stolen,
              text: `妙手空空 +${stolen}G!`,
            });
          }
        } else if (ctx.selectedChestPos) {
          const loot = Math.round(180 * this.stats.goldFindMult);
          this.gold += loot;
          this.emit({
            type: 'gold',
            x: ctx.selectedChestPos.x,
            z: ctx.selectedChestPos.z,
            value: loot,
            text: `巧手开锁 +${loot}G!`,
          });
        }
        break;
      }
      case 'rogue_paralytic_knife': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_knife',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0x84cc16,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 1.1 * stealthBonus,
          damageType: 'poison',
          forceCrit: stealthBreak,
        });
        applyLegacyStatus(t.statuses, {
          type: 'paralyze',
          name: '麻痹瘫痪',
          duration: 6.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '神经麻痹 6s!' });
        break;
      }
      case 'rogue_envenom': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'envenom_charges',
          name: '利刃淬毒 (+30%毒伤)',
          duration: 25.0,
          maxStacks: 1,
          charges: 5,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_stealth', x: ctx.heroX, z: ctx.heroZ, radius: 1.5, color: 0x22c55e });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '淬毒完成 (5次攻击附毒)!' });
        break;
      }
      case 'rogue_expose_weakness': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 1.8 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        const eff = applyLegacyStatus(t.statuses, {
          type: 'expose_weakness',
          name: '弱点暴露',
          duration: Infinity,
          maxStacks: 3,
          isDebuff: true,
        });
        this.emit({
          type: 'status',
          x: t.x,
          z: t.z,
          text: `弱点暴露 x${eff.stacks} (+${eff.stacks * 15}%易伤)!`,
        });
        break;
      }
      case 'rogue_shadowstep': {
        const t = ctx.selectedEnemy!;
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const d = Math.max(0.01, Math.hypot(dx, dz));
        const behindX = t.x + (dx / d) * 1.35;
        const behindZ = t.z + (dz / d) * 1.35;
        this.emit({
          type: 'vfx_shadowstep',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: behindX,
          toZ: behindZ,
          color: 0x7c3aed,
        });
        this.emit({ type: 'hero_teleport', toX: behindX, toZ: behindZ });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 7.5 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        break;
      }

      // ================== PALADIN (S2) ==================
      case 'paladin_divine_hammer': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_divine_hammer',
          x: t.x,
          z: t.z,
          radius: 1.9,
          color: 0xfde047,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount:
            (this.stats.weaponPower * 2.5 +
              this.stats.spellPower * 0.9 +
              this.stats.attrs.cha * 2.2) *
            stealthBonus,
          damageType: 'holy',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        break;
      }
      case 'paladin_aura_of_light': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'aura_of_light',
          name: '圣光光环 (+25%吸血)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.9, color: 0xfef08a });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '圣光光环 (+25%吸血 10s)!' });
        break;
      }
      case 'paladin_power_infusion': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'power_infusion',
          name: '能量灌注 (+50%全伤)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 2.0, color: 0xfbbf24 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '能量灌注 (+50%全伤 10s)!' });
        break;
      }
      case 'paladin_wrath': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'wrath',
          name: '神圣之怒 (普攻无限圣链)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.8, color: 0xf59e0b });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '神圣之怒 (10s 圣光连锁)!' });
        break;
      }
      case 'paladin_cleanse': {
        const before = this.heroStatuses.length;
        this.heroStatuses = this.heroStatuses.filter((s) => !s.isDebuff);
        const removed = before - this.heroStatuses.length;
        this.recompute(false);
        this.emit({ type: 'vfx_cleanse', x: ctx.heroX, z: ctx.heroZ, radius: 2.2, color: 0xbae6fd });
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: removed > 0 ? `圣光净化：移除 ${removed} 个负面状态!` : '圣光净化完成!',
        });
        break;
      }
      case 'paladin_holy_word': {
        const baseHeal =
          this.stats.maxHp * 0.28 +
          this.stats.spellPower * 2.4 +
          this.stats.attrs.cha * 4.5;
        const isCrit = this.rng() < this.stats.spellCritChance;
        const finalHeal = Math.round(baseHeal * (isCrit ? 1.5 : 1.0));
        this.applyHeroSkillHeal(finalHeal, isCrit);
        this.emit({ type: 'vfx_cleanse', x: ctx.heroX, z: ctx.heroZ, radius: 2.4, color: 0x4ade80 });
        break;
      }
      case 'paladin_mirror_shield': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'mirror_shield',
          name: '镜面护盾 (反弹投射物)',
          duration: 8.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.9, color: 0x67e8f9 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '镜面护盾 (反弹投射物 8s)!' });
        break;
      }
      case 'paladin_radiance': {
        const radius = def.range ?? 7.5;
        const delay = def.impactDelay ?? 0.6;
        this.pendingImpacts.push({
          id: `imp_${impactSeq++}`,
          kind: 'radiance',
          skillId,
          x: ctx.heroX,
          z: ctx.heroZ,
          radius,
          delayRemaining: delay,
          totalDelay: delay,
          baseDamage: (this.stats.spellPower * 2.6 + this.stats.weaponPower * 1.1) * stealthBonus,
          damageType: 'holy',
          isSpell: true,
          isAoE: true,
          forceCrit: stealthBreak,
          burnTickDamage: 0,
          knockdownDuration: 2.5,
          color: 0xfde047,
        });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: `✨ 圣光普照聚能 (${delay.toFixed(1)}s)!` });
        break;
      }

      // ================== RANGER (S2) ==================
      case 'ranger_aimed_shot': {
        const t = ctx.selectedEnemy!;
        const dist = Math.hypot(t.x - ctx.heroX, t.z - ctx.heroZ);
        // Damage scales linearly with distance: 1.8x point-blank -> 4.0x at >= 10m!
        const distRatio = Math.max(0, Math.min(1, (dist - 1.5) / 8.5));
        const mult = 1.8 + distRatio * 2.2;
        this.emit({
          type: 'vfx_arrow_shot',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0x10b981,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * mult * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        break;
      }
      case 'ranger_barrage': {
        const reach = def.range ?? 10.5;
        const yaw = ctx.selectedEnemy
          ? Math.atan2(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ)
          : ctx.heroYaw;
        this.emit({
          type: 'vfx_barrage',
          x: ctx.heroX,
          z: ctx.heroZ,
          yaw,
          radius: reach,
          color: 0x34d399,
        });
        const candidates = ctx.allEnemies
          .filter((e) => {
            if (!e.alive) return false;
            const d = Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ);
            if (d > reach) return false;
            let diff = Math.atan2(e.x - ctx.heroX, e.z - ctx.heroZ) - yaw;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            return Math.abs(diff) <= Math.PI * 0.36 || d < 1.6;
          })
          .sort(
            (a, b) =>
              Math.hypot(a.x - ctx.heroX, a.z - ctx.heroZ) -
              Math.hypot(b.x - ctx.heroX, b.z - ctx.heroZ)
          )
          .slice(0, 5);

        for (const e of candidates) {
          this.applyHeroDamageToEnemy(e, {
            baseAmount: this.stats.weaponPower * 2.5 * stealthBonus,
            damageType: 'physical',
            isWeaponAttack: true,
            isAoE: true,
            forceCrit: stealthBreak,
          });
        }
        break;
      }
      case 'ranger_summon_pet': {
        const wolfStats = this.computeWolfStats();
        const existingWolf = this.companions.find((c) => c.kind === 'wolf' && c.alive);
        if (existingWolf) {
          const healAmt = Math.round(existingWolf.maxHp * 0.5);
          existingWolf.hp = Math.min(existingWolf.maxHp, existingWolf.hp + healAmt);
          this.emit({
            type: 'vfx_cleanse',
            x: existingWolf.x,
            z: existingWolf.z,
            radius: 1.6,
            color: 0x2dd4bf,
          });
          this.emit({
            type: 'status',
            x: existingWolf.x,
            z: existingWolf.z,
            text: `战狼回复 +${healAmt} HP!`,
          });
        } else {
          const spawnX = this.clampX(ctx.heroX + Math.cos(ctx.heroYaw) * 1.6);
          const spawnZ = this.clampZ(ctx.heroZ - Math.sin(ctx.heroYaw) * 1.6);
          this.companions.push({
            id: `wolf_${companionSeq++}`,
            kind: 'wolf',
            name: '幽林战狼',
            slotCost: 2,
            x: spawnX,
            z: spawnZ,
            yaw: ctx.heroYaw,
            hp: wolfStats.maxHp,
            maxHp: wolfStats.maxHp,
            attackDamage: wolfStats.attackDamage,
            attackTimer: 0.4,
            duration: Infinity,
            maxDuration: Infinity,
            alive: true,
            animState: 'idle',
            attackSeq: 0,
            abilities: [],
            statuses: [],
          });
          this.emit({
            type: 'vfx_pet_summon',
            x: spawnX,
            z: spawnZ,
            radius: 1.8,
            color: 0x2dd4bf,
          });
          this.emit({
            type: 'status',
            x: spawnX,
            z: spawnZ,
            text: `🐺 幽林战狼出阵 (占 2/${MAX_SUMMON_SLOTS} 格)!`,
          });
        }
        break;
      }
      case 'ranger_incendiary_arrow': {
        const tx = ctx.selectedEnemy ? ctx.selectedEnemy.x : ctx.heroX + Math.sin(ctx.heroYaw) * 6.0;
        const tz = ctx.selectedEnemy ? ctx.selectedEnemy.z : ctx.heroZ + Math.cos(ctx.heroYaw) * 6.0;
        this.emit({
          type: 'vfx_arrow_shot',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: tx,
          toZ: tz,
          color: 0xf97316,
        });
        this.emit({ type: 'vfx_meteor', x: tx, z: tz, radius: 2.8, color: 0xf97316 });

        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - tx, e.z - tz) <= 2.8) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.weaponPower * 1.6 * stealthBonus,
              damageType: 'fire',
              isAoE: true,
              forceCrit: stealthBreak,
            });
          }
        }

        // Persistent 6.0s burning ground fire patch!
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'fire_patch',
          x: tx,
          z: tz,
          radius: 2.9,
          duration: 6.0,
          maxDuration: 6.0,
          tickInterval: 0.8,
          tickTimer: 0.35,
          tickDamage: this.stats.weaponPower * 0.65 + this.stats.spellPower * 0.45,
        });
        break;
      }
      case 'ranger_bear_trap': {
        const tx = this.clampX(ctx.heroX + Math.sin(ctx.heroYaw) * 1.6);
        const tz = this.clampZ(ctx.heroZ + Math.cos(ctx.heroYaw) * 1.6);
        // Maximum 1 active Bear Trap at a time: new trap replaces old one!
        this.groundZones = this.groundZones.filter((z) => z.kind !== 'bear_trap');
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'bear_trap',
          x: tx,
          z: tz,
          radius: 1.25,
          duration: 60.0,
          maxDuration: 60.0,
          tickInterval: 0.2,
          tickTimer: 0.05,
          trapDamage: this.stats.weaponPower * 2.2 * stealthBonus,
        });
        this.emit({ type: 'status', x: tx, z: tz, text: '🪤 捕兽夹已部署!' });
        break;
      }
      case 'ranger_vile_bolt': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_arrow_shot',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0x22c55e,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 1.5 * stealthBonus,
          damageType: 'poison',
          forceCrit: stealthBreak,
        });
        applyLegacyStatus(t.statuses, {
          type: 'poison',
          name: '剧毒箭毒',
          duration: 10.0,
          maxStacks: 2,
          tickInterval: 1.0,
          tickDamage: Math.round(this.stats.weaponPower * 0.48),
          tickDamageType: 'poison',
          isDebuff: true,
          isDot: true,
        });
        applyLegacyStatus(t.statuses, {
          type: 'vile_slow',
          name: '剧毒迟缓 (-40%攻移速)',
          duration: 8.0,
          maxStacks: 1,
          isDebuff: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '剧毒迟缓 8s!' });
        break;
      }
      case 'ranger_premeditate': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'premeditate',
          name: '深谋远虑 (下个技能 0 CD)',
          duration: Infinity,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_cleanse', x: ctx.heroX, z: ctx.heroZ, radius: 1.8, color: 0x38bdf8 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '深谋远虑：下个技能 0 CD!' });
        break;
      }
      case 'ranger_apollo_strike': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_arrow_shot',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0xfbbf24,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 3.5 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        // Massive 4.5m knockback + 5.0s knockdown!
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const dist = Math.max(0.05, Math.hypot(dx, dz));
        t.x = this.clampX(t.x + (dx / dist) * 4.5);
        t.z = this.clampZ(t.z + (dz / dist) * 4.5);
        applyLegacyStatus(t.statuses, {
          type: 'knockdown',
          name: '阿波罗击倒',
          duration: 5.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '☀ 阿波罗击飞击倒 5s!' });
        break;
      }

      // ================== BARBARIAN (S3) ==================
      case 'barbarian_enrage': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'enrage',
          name: '狂怒 (+40%伤 / +40%承伤)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.9, color: 0xef4444 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '狂怒 (+40%全伤 10s)!' });
        break;
      }
      case 'barbarian_whirlwind': {
        const radius = def.range ?? 3.8;
        this.emit({ type: 'vfx_whirlwind', x: ctx.heroX, z: ctx.heroZ, radius, color: 0xf97316 });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ) <= radius) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.weaponPower * 3.6 * stealthBonus,
              damageType: 'physical',
              isWeaponAttack: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
          }
        }
        break;
      }
      case 'barbarian_reckless_blow': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 6.0 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        // Self-damage 30% of CURRENT HP (minimum 1 HP preserved so it never kills Hero!)
        const selfCost = Math.floor(this.hp * 0.3);
        if (selfCost > 0) {
          this.hp = Math.max(1, this.hp - selfCost);
          this.recompute(false);
          this.emit({
            type: 'damage',
            targetKind: 'hero',
            x: ctx.heroX,
            z: ctx.heroZ,
            value: selfCost,
            damageType: 'physical',
          });
        }
        break;
      }
      case 'barbarian_savage_pounce': {
        const tx = ctx.selectedEnemy ? ctx.selectedEnemy.x : ctx.heroX + Math.sin(ctx.heroYaw) * 5.0;
        const tz = ctx.selectedEnemy ? ctx.selectedEnemy.z : ctx.heroZ + Math.cos(ctx.heroYaw) * 5.0;
        const landX = this.clampX(tx);
        const landZ = this.clampZ(tz);
        this.emit({ type: 'hero_dash', x: ctx.heroX, z: ctx.heroZ, toX: landX, toZ: landZ });
        this.emit({ type: 'vfx_pounce', x: landX, z: landZ, radius: 3.0, color: 0xf97316 });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - landX, e.z - landZ) <= 3.0) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.weaponPower * 2.0 * stealthBonus,
              damageType: 'physical',
              isWeaponAttack: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
          }
        }
        break;
      }
      case 'barbarian_frenzy': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'frenzy',
          name: '狂乱 (+40%攻速 +35%冷却)',
          duration: 8.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.9, color: 0xfbbf24 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '狂乱 (+40%攻速 +35%CD 8s)!' });
        break;
      }
      case 'barbarian_banish': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 2.2 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const d = Math.max(0.05, Math.hypot(dx, dz));
        t.x = this.clampX(t.x + (dx / d) * 4.8);
        t.z = this.clampZ(t.z + (dz / d) * 4.8);
        applyLegacyStatus(t.statuses, {
          type: 'knockdown',
          name: '放逐击倒',
          duration: 5.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '💥 击飞放逐 5s!' });
        break;
      }
      case 'barbarian_last_stand': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'last_stand',
          name: '背水一战 (全伤害免疫)',
          duration: 8.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 2.0, color: 0xfde047 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '🛡 背水一战 (免疫8s)!' });
        break;
      }
      case 'barbarian_quake_strike': {
        const yaw = ctx.selectedEnemy
          ? Math.atan2(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ)
          : ctx.heroYaw;
        const nx = Math.sin(yaw);
        const nz = Math.cos(yaw);
        const lineLen = 10.5;
        this.emit({
          type: 'vfx_quake',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: ctx.heroX + nx * lineLen,
          toZ: ctx.heroZ + nz * lineLen,
          color: 0xea580c,
        });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          const ex = e.x - ctx.heroX;
          const ez = e.z - ctx.heroZ;
          const proj = ex * nx + ez * nz;
          if (proj < 0 || proj > lineLen) continue;
          const perp = Math.abs(ex * -nz + ez * nx);
          if (perp <= 1.65) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.weaponPower * 4.0 * stealthBonus,
              damageType: 'physical',
              isWeaponAttack: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
          }
        }
        break;
      }

      // ================== NINJA (S3) ==================
      case 'ninja_shuriken': {
        const reach = def.range ?? 10.0;
        const yaw = ctx.selectedEnemy
          ? Math.atan2(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ)
          : ctx.heroYaw;
        const inFront = ctx.allEnemies.filter((e) => {
          if (!e.alive) return false;
          const d = Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ);
          if (d > reach) return false;
          let diff = Math.atan2(e.x - ctx.heroX, e.z - ctx.heroZ) - yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          return Math.abs(diff) <= Math.PI * 0.4 || d < 1.8;
        });
        this.emit({ type: 'vfx_shuriken', x: ctx.heroX, z: ctx.heroZ, yaw, radius: reach, color: 0x818cf8 });
        if (inFront.length > 0) {
          for (let s = 0; s < 4; s++) {
            const target = inFront[s % inFront.length];
            if (!target.alive) continue;
            this.applyHeroDamageToEnemy(target, {
              baseAmount: this.stats.weaponPower * 0.85 * (s === 0 ? stealthBonus : 1.0),
              damageType: 'physical',
              isAoE: inFront.length > 1,
              forceCrit: stealthBreak && s === 0,
            });
          }
        }
        break;
      }
      case 'ninja_twin_strikes': {
        const t = ctx.selectedEnemy!;
        // Two distinct dual-wield hits of 3.5x each (each rolls crit independently!)
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 3.5 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        if (t.alive) {
          this.applyHeroDamageToEnemy(t, {
            baseAmount: this.stats.weaponPower * 3.5,
            damageType: 'physical',
            isWeaponAttack: true,
          });
        }
        break;
      }
      case 'ninja_smoke_bomb': {
        // Authentic Battleheart Legacy Smoke Bomb:
        // Blocks ranged attacks (forcing ranged foes into melee) & +30% dodge inside;
        // does NOT hide Hero from enemy sight / aggro!
        this.groundZones = this.groundZones.filter((z) => z.kind !== 'smoke_bomb');
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'smoke_bomb',
          x: ctx.heroX,
          z: ctx.heroZ,
          radius: 4.0,
          duration: 8.0,
          maxDuration: 8.0,
          tickInterval: 0.5,
          tickTimer: 0.5,
        });
        this.recompute(false);
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '💨 烟雾弹 (免远程 +30%闪避 8s)!' });
        break;
      }
      case 'ninja_lacerate': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 1.4 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        if (t.alive) {
          applyLegacyStatus(t.statuses, {
            type: 'bleed',
            name: '永久撕裂流血',
            duration: Infinity,
            maxStacks: 2,
            tickInterval: 1.0,
            tickDamage: Math.round(this.stats.weaponPower * 0.45),
            tickDamageType: 'physical',
            isDebuff: true,
            isDot: true,
          });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '🩸 永久流血 (∞)!' });
        }
        break;
      }
      case 'ninja_tranq_dart': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_knife',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0xa5b4fc,
        });
        this.emit({ type: 'vfx_sleep', x: t.x, z: t.z, radius: 1.4, color: 0xa5b4fc });
        applyLegacyStatus(t.statuses, {
          type: 'sleep',
          name: '麻醉睡眠 (受击惊醒)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '💤 睡眠 10s (受击打醒)!' });
        break;
      }
      case 'ninja_caltrops': {
        this.groundZones = this.groundZones.filter((z) => z.kind !== 'caltrops');
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'caltrops',
          x: ctx.heroX,
          z: ctx.heroZ,
          radius: 3.4,
          duration: 10.0,
          maxDuration: 10.0,
          tickInterval: 0.75,
          tickTimer: 0.15,
          tickDamage: this.stats.weaponPower * 0.65,
        });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '铁蒺藜已铺设 (10s)!' });
        break;
      }
      case 'ninja_blade_rush': {
        // Authentic Path-Following High-Speed Dash:
        // Hero stays fully visible and dashes rapidly along the exact A* NavGrid obstacle-avoiding path
        // toward the target, slashing every enemy encountered along the route!
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'hero_path_dash',
          skillId,
          targetId: t.id,
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          value: this.stats.weaponPower * 3.2 * stealthBonus,
          isCrit: stealthBreak,
          color: 0x6366f1,
        });
        break;
      }
      case 'ninja_assassinate': {
        const t = ctx.selectedEnemy!;
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const d = Math.max(0.05, Math.hypot(dx, dz));
        const behindX = this.clampX(t.x + (dx / d) * 1.35);
        const behindZ = this.clampZ(t.z + (dz / d) * 1.35);
        this.emit({
          type: 'vfx_shadowstep',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: behindX,
          toZ: behindZ,
          color: 0x7c3aed,
        });
        this.emit({ type: 'hero_teleport', toX: behindX, toZ: behindZ });
        const missingRatio = Math.max(0, Math.min(1, 1 - t.hp / Math.max(1, t.maxHp)));
        const mult = 3.0 + missingRatio * 6.0;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * mult * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        break;
      }

      // ================== MONK (S3) ==================
      case 'monk_1000_palms': {
        const reach = def.range ?? 3.4;
        const yaw = ctx.selectedEnemy
          ? Math.atan2(ctx.selectedEnemy.x - ctx.heroX, ctx.selectedEnemy.z - ctx.heroZ)
          : ctx.heroYaw;
        this.emit({ type: 'vfx_cleave', x: ctx.heroX, z: ctx.heroZ, yaw, radius: reach, color: 0xfb7185 });
        const hits = ctx.allEnemies.filter((e) => {
          if (!e.alive) return false;
          const d = Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ);
          if (d > reach) return false;
          let diff = Math.atan2(e.x - ctx.heroX, e.z - ctx.heroZ) - yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          return Math.abs(diff) <= Math.PI * 0.65 || d < 1.5;
        });
        if (hits.length > 0) {
          const splitMult = 7.0 / hits.length;
          for (const e of hits) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.weaponPower * splitMult * stealthBonus,
              damageType: 'physical',
              isWeaponAttack: true,
              isAoE: hits.length > 1,
              forceCrit: stealthBreak,
            });
          }
        }
        break;
      }
      case 'monk_karma_kick': {
        const t = ctx.selectedEnemy!;
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const d = Math.max(0.05, Math.hypot(dx, dz));
        const stopX = t.x - (dx / d) * 1.25;
        const stopZ = t.z - (dz / d) * 1.25;
        this.emit({ type: 'hero_dash', x: ctx.heroX, z: ctx.heroZ, toX: stopX, toZ: stopZ });
        const heroMissing = Math.max(0, Math.min(1, 1 - this.hp / Math.max(1, this.stats.maxHp)));
        const mult = 2.2 + heroMissing * 5.0;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * mult * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        break;
      }
      case 'monk_wind_walk': {
        const nearby = ctx.allEnemies.filter(
          (e) => e.alive && Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ) <= (def.range ?? 8.5)
        );
        if (nearby.length === 0) {
          this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '周围 8.5m 内没有敌人' });
          break;
        }
        applyLegacyStatus(this.heroStatuses, {
          type: 'wind_walk_invuln',
          name: '疾风步无敌',
          duration: 0.85,
          maxStacks: 1,
          isDebuff: false,
        });
        // Guarantee at least 3 strikes (looping over nearby enemies if fewer than 3)!
        const seq: CombatActorTarget[] = [...nearby];
        let idx = 0;
        while (seq.length < 3) {
          seq.push(nearby[idx % nearby.length]);
          idx++;
        }
        // Strike #0 immediately; enqueue remaining strikes spaced 0.18s apart!
        this.performWindWalkStrike(seq[0], stealthBonus, stealthBreak);
        this.windWalkQueue = [];
        for (let i = 1; i < seq.length; i++) {
          this.windWalkQueue.push({
            targetId: seq[i].id,
            delay: 0.18,
            stealthBonus: 1.0,
            forceCrit: false,
          });
        }
        break;
      }
      case 'monk_spirit_trance': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'spirit_trance',
          name: '冥想入定 (+25%移速 · 持续回血)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.spiritTranceTickAcc = 0;
        this.recompute(false);
        this.emit({ type: 'vfx_cleanse', x: ctx.heroX, z: ctx.heroZ, radius: 2.0, color: 0x4ade80 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '冥想入定 (10s 加速回血)!' });
        break;
      }
      case 'monk_ki_shot': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_ki_shot',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0x67e8f9,
        });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: (this.stats.weaponPower * 3.8 + this.stats.spellPower * 1.4) * stealthBonus,
          damageType: 'physical',
          forceCrit: stealthBreak,
        });
        break;
      }
      case 'monk_pressure_point': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 0.8 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        if (t.alive) {
          applyLegacyStatus(t.statuses, {
            type: 'paralyze',
            name: '点穴麻痹',
            duration: 5.0,
            maxStacks: 1,
            isDebuff: true,
            isHardCC: true,
          });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '点穴麻痹 5s!' });
        }
        break;
      }
      case 'monk_empty_body': {
        applyLegacyStatus(this.heroStatuses, {
          type: 'empty_body',
          name: '空灵之体 (100%闪避)',
          duration: 4.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_cleanse', x: ctx.heroX, z: ctx.heroZ, radius: 2.0, color: 0x67e8f9 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '✨ 空灵之体 (100%闪避 4s)!' });
        break;
      }
      case 'monk_ki_blast': {
        const radius = def.range ?? 4.8;
        this.emit({ type: 'vfx_ki_blast', x: ctx.heroX, z: ctx.heroZ, radius, color: 0x22d3ee });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ) <= radius) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: (this.stats.weaponPower * 2.6 + this.stats.spellPower * 1.0) * stealthBonus,
              damageType: 'physical',
              isAoE: true,
              forceCrit: stealthBreak,
            });
            if (e.alive) {
              this.applyStatusToEnemy(e, {
                type: 'knockdown',
                name: '气功击倒',
                duration: 2.5,
                maxStacks: 1,
                isDebuff: true,
                isHardCC: true,
              });
            }
          }
        }
        break;
      }

      // ================== BATTLEMAGE (S4) ==================
      case 'battlemage_flame_weapon':
      case 'battlemage_arctic_weapon':
      case 'battlemage_thundering_weapon': {
        const map = {
          battlemage_flame_weapon: {
            type: 'flame_weapon' as const,
            name: '火焰武器附魔',
            label: '🔥 火焰武器附魔开启!',
            color: 0xf97316,
          },
          battlemage_arctic_weapon: {
            type: 'arctic_weapon' as const,
            name: '寒冰武器附魔',
            label: '❄ 寒冰武器附魔开启!',
            color: 0x38bdf8,
          },
          battlemage_thundering_weapon: {
            type: 'thundering_weapon' as const,
            name: '雷霆武器附魔',
            label: '⚡ 雷霆武器附魔开启!',
            color: 0xfacc15,
          },
        };
        const cfg = map[skillId];
        if (hasLegacyStatus(this.heroStatuses, cfg.type)) {
          removeLegacyStatus(this.heroStatuses, cfg.type);
          this.recompute(false);
          this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: `关闭${cfg.name}` });
        } else {
          // Mutually exclusive: clear other elemental weapon states!
          removeLegacyStatus(this.heroStatuses, 'flame_weapon');
          removeLegacyStatus(this.heroStatuses, 'arctic_weapon');
          removeLegacyStatus(this.heroStatuses, 'thundering_weapon');
          applyLegacyStatus(this.heroStatuses, {
            type: cfg.type,
            name: cfg.name,
            duration: Infinity,
            maxStacks: 1,
            isDebuff: false,
          });
          // Switching element immediately resets `元素打击 (Mana Strike)` CD!
          const hadCd = (this.cooldowns['battlemage_mana_strike'] ?? 0) > 0;
          this.cooldowns['battlemage_mana_strike'] = 0;
          this.recompute(false);
          this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.5, color: cfg.color });
          this.emit({
            type: 'status',
            x: ctx.heroX,
            z: ctx.heroZ,
            text: hadCd ? `${cfg.label}（元素打击 CD 重置!）` : cfg.label,
          });
        }
        break;
      }
      case 'battlemage_mana_strike': {
        const t = ctx.selectedEnemy!;
        const elem = this.getActiveElementalEnchant();
        if (elem === 'flame') {
          this.emit({ type: 'vfx_meteor', x: t.x, z: t.z, radius: 3.2, color: 0xf97316 });
          for (const e of ctx.allEnemies) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - t.x, e.z - t.z) <= 3.2) {
              this.applyHeroDamageToEnemy(e, {
                baseAmount:
                  (this.stats.weaponPower * 2.1 + this.stats.spellPower * 1.9) * stealthBonus,
                damageType: 'fire',
                isWeaponAttack: e.id === t.id,
                isSpell: true,
                isAoE: true,
                forceCrit: stealthBreak && e.id === t.id,
              });
              if (e.alive) {
                this.applyStatusToEnemy(e, {
                  type: 'burn',
                  name: '元素烈焰灼烧',
                  duration: 5.0,
                  maxStacks: 2,
                  tickInterval: 1.0,
                  tickDamage: Math.round(this.stats.spellPower * 0.55),
                  tickDamageType: 'fire',
                  isDebuff: true,
                  isDot: true,
                });
              }
            }
          }
        } else if (elem === 'arctic') {
          this.emit({ type: 'vfx_glacial_spike', x: t.x, z: t.z, radius: 2.0, color: 0x38bdf8 });
          this.applyHeroDamageToEnemy(t, {
            baseAmount: (this.stats.weaponPower * 2.5 + this.stats.spellPower * 2.4) * stealthBonus,
            damageType: 'ice',
            isWeaponAttack: true,
            isSpell: true,
            forceCrit: stealthBreak,
          });
          if (t.alive) {
            this.applyStatusToEnemy(t, {
              type: 'vile_slow',
              name: '极寒凝滞 (-40%攻移速)',
              duration: 4.0,
              maxStacks: 1,
              isDebuff: true,
            });
            this.emit({ type: 'status', x: t.x, z: t.z, text: '❄ 元素打击：极寒凝滞 4s!' });
          }
        } else {
          // Thundering weapon: heavy strike + lightning chain to up to 3 enemies + 1.5s stun!
          const chain: CombatActorTarget[] = [t];
          const visited = new Set<string>([t.id]);
          let cur = t;
          for (let j = 0; j < 2; j++) {
            let best: CombatActorTarget | null = null;
            let bestD = 5.5;
            for (const e of ctx.allEnemies) {
              if (!e.alive || visited.has(e.id)) continue;
              const d = Math.hypot(e.x - cur.x, e.z - cur.z);
              if (d < bestD) {
                bestD = d;
                best = e;
              }
            }
            if (!best) break;
            chain.push(best);
            visited.add(best.id);
            cur = best;
          }
          this.emit({
            type: 'vfx_chain_lightning',
            points: chain.map((c) => ({ x: c.x, z: c.z })),
            color: 0xfacc15,
          });
          chain.forEach((ct, idx) => {
            this.applyHeroDamageToEnemy(ct, {
              baseAmount:
                (this.stats.weaponPower * 2.0 + this.stats.spellPower * 1.9) *
                Math.pow(0.85, idx) *
                stealthBonus,
              damageType: 'lightning',
              isWeaponAttack: idx === 0,
              isSpell: true,
              isAoE: chain.length > 1,
              forceCrit: stealthBreak && idx === 0,
            });
          });
          if (t.alive) {
            this.applyStatusToEnemy(t, {
              type: 'paralyze',
              name: '雷霆震晕',
              duration: 1.5,
              maxStacks: 1,
              isDebuff: true,
              isHardCC: true,
            });
            this.emit({ type: 'status', x: t.x, z: t.z, text: '⚡ 元素打击：雷霆眩晕 1.5s!' });
          }
        }
        break;
      }
      case 'battlemage_ghost_hand': {
        const t = ctx.selectedEnemy!;
        const dx = t.x - ctx.heroX;
        const dz = t.z - ctx.heroZ;
        const dist = Math.max(0.05, Math.hypot(dx, dz));
        const destX = this.clampX(ctx.heroX + (dx / dist) * 1.55);
        const destZ = this.clampZ(ctx.heroZ + (dz / dist) * 1.55);
        this.emit({
          type: 'vfx_ghost_hand',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0x60a5fa,
        });
        t.x = destX;
        t.z = destZ;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.spellPower * 1.85 * stealthBonus,
          damageType: 'lightning',
          isSpell: true,
          forceCrit: stealthBreak,
        });
        if (t.alive) {
          this.applyStatusToEnemy(t, {
            type: 'paralyze',
            name: '幽灵束缚',
            duration: 1.5,
            maxStacks: 1,
            isDebuff: true,
            isHardCC: true,
          });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '👻 幽灵之手拉拽+眩晕!' });
        }
        break;
      }
      case 'battlemage_backlash': {
        const before = this.heroStatuses.length;
        this.heroStatuses = this.heroStatuses.filter((s) => !s.isDebuff);
        const removed = Math.max(1, before - this.heroStatuses.length);
        this.recompute(false);
        const radius = def.range ?? 4.5;
        this.emit({
          type: 'vfx_backlash',
          x: ctx.heroX,
          z: ctx.heroZ,
          radius,
          color: 0xc084fc,
        });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ) <= radius) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.spellPower * (1.6 + 0.85 * removed) * stealthBonus,
              damageType: 'lightning',
              isSpell: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
          }
        }
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: `⚡ 奥术反噬：净化 ${removed} 个负面并反击!`,
        });
        break;
      }
      case 'battlemage_silence': {
        const radius = def.range ?? 6.0;
        this.emit({ type: 'vfx_silence', x: ctx.heroX, z: ctx.heroZ, radius, color: 0xa855f7 });
        let count = 0;
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ) <= radius) {
            this.applyStatusToEnemy(e, {
              type: 'silence',
              name: '法术沉默 (禁施法)',
              duration: 8.0,
              maxStacks: 1,
              isDebuff: true,
            });
            count++;
          }
        }
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: count > 0 ? `🔇 沉默 ${count} 名敌人 8s!` : '🔇 法术沉默释放!',
        });
        break;
      }
      case 'battlemage_aegis': {
        const shieldVal = Math.max(50, Math.round(this.stats.spellPower * 5.0));
        this.aegisMaxShield = shieldVal;
        this.aegisShield = shieldVal;
        this.applyStatusToHero({
          type: 'aegis_shield',
          name: `奥术神盾 (${shieldVal})`,
          duration: 12.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_aegis', x: ctx.heroX, z: ctx.heroZ, radius: 1.9, color: 0x22d3ee });
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: `🛡 奥术神盾 (+${shieldVal} 吸收盾)!`,
        });
        break;
      }

      // ================== WITCH (S4) ==================
      case 'witch_drain_life': {
        const t = ctx.selectedEnemy!;
        this.emit({
          type: 'vfx_drain_life',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: t.x,
          toZ: t.z,
          color: 0xc084fc,
        });
        const res = this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.spellPower * 2.45 * stealthBonus,
          damageType: 'unholy',
          isSpell: true,
          forceCrit: stealthBreak,
        });
        if (res.damage > 0) {
          this.applyHeroSkillHeal(res.damage, res.isCrit);
        }
        break;
      }
      case 'witch_plague': {
        const tx = ctx.selectedEnemy ? ctx.selectedEnemy.x : ctx.heroX + Math.sin(ctx.heroYaw) * 4.5;
        const tz = ctx.selectedEnemy ? ctx.selectedEnemy.z : ctx.heroZ + Math.cos(ctx.heroYaw) * 4.5;
        const radius = 4.2;
        this.emit({ type: 'vfx_plague', x: tx, z: tz, radius, color: 0x22c55e });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - tx, e.z - tz) <= radius) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: this.stats.spellPower * 1.1 * stealthBonus,
              damageType: 'poison',
              isSpell: true,
              isAoE: true,
              forceCrit: stealthBreak,
            });
            if (e.alive) {
              this.applyStatusToEnemy(e, {
                type: 'poison',
                name: '剧毒瘟疫',
                duration: 10.0,
                maxStacks: 2,
                tickInterval: 1.0,
                tickDamage: Math.round(this.stats.spellPower * 0.55),
                tickDamageType: 'poison',
                isDebuff: true,
                isDot: true,
              });
            }
          }
        }
        break;
      }
      case 'witch_blood_magic': {
        const cost = Math.floor(this.hp * 0.2);
        if (cost > 0) {
          this.hp = Math.max(1, this.hp - cost);
          this.recompute(false);
          this.emit({
            type: 'damage',
            targetKind: 'hero',
            x: ctx.heroX,
            z: ctx.heroZ,
            value: cost,
            damageType: 'unholy',
          });
        }
        applyLegacyStatus(this.heroStatuses, {
          type: 'blood_magic',
          name: '血魔法 (下个伤害技+20%必暴)',
          duration: Infinity,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.6, color: 0xe11d48 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '🩸 血魔法就绪 (下击必暴+20%)!' });
        break;
      }
      case 'witch_debilitate': {
        const t = ctx.selectedEnemy!;
        this.applyStatusToEnemy(t, {
          type: 'debilitate',
          name: '极度虚弱 (-75%伤害)',
          duration: 5.0,
          maxStacks: 1,
          isDebuff: true,
        });
        this.emit({ type: 'vfx_silence', x: t.x, z: t.z, radius: 1.6, color: 0xa855f7 });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '极度虚弱 (-75%伤害 5s)!' });
        break;
      }
      case 'witch_hex': {
        const t = ctx.selectedEnemy!;
        this.applyStatusToEnemy(t, {
          type: 'hex',
          name: '妖术变蛙 (+25%易伤)',
          duration: 6.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'vfx_hex', x: t.x, z: t.z, radius: 1.8, color: 0x4ade80 });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '🐸 变蛙妖术 6s (+25%易伤)!' });
        break;
      }
      case 'witch_tornado': {
        let dirX = Math.sin(ctx.heroYaw);
        let dirZ = Math.cos(ctx.heroYaw);
        if (ctx.selectedEnemy) {
          const dx = ctx.selectedEnemy.x - ctx.heroX;
          const dz = ctx.selectedEnemy.z - ctx.heroZ;
          const d = Math.hypot(dx, dz);
          if (d > 0.1) {
            dirX = dx / d;
            dirZ = dz / d;
          }
        }
        const startX = this.clampX(ctx.heroX + dirX * 1.8);
        const startZ = this.clampZ(ctx.heroZ + dirZ * 1.8);
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'tornado',
          x: startX,
          z: startZ,
          vx: dirX * 2.4,
          vz: dirZ * 2.4,
          pullSpeed: 3.4,
          radius: 3.4,
          duration: 4.5,
          maxDuration: 4.5,
          tickInterval: 0.5,
          tickTimer: 0.1,
          tickDamage: this.stats.spellPower * 0.95 * stealthBonus,
        });
        this.emit({ type: 'status', x: startX, z: startZ, text: '🌪 狂暴龙卷风 (4.5s)!' });
        break;
      }
      case 'witch_horror': {
        const radius = def.range ?? 7.0;
        this.emit({ type: 'vfx_horror', x: ctx.heroX, z: ctx.heroZ, radius, color: 0x9333ea });
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ);
          if (d > radius) continue;
          if (d <= 2.2) {
            if (!e.isBoss) {
              const lethal = e.hp;
              e.hp = 0;
              this.emit({
                type: 'damage',
                targetKind: 'enemy',
                targetId: e.id,
                x: e.x,
                z: e.z,
                value: lethal,
                isCrit: true,
                damageType: 'unholy',
              });
              this.emit({ type: 'status', x: e.x, z: e.z, text: '💀 极度恐惧：直接吓死!' });
              this.handleEnemyDeath(e, ctx.allEnemies);
            } else {
              this.applyHeroDamageToEnemy(e, {
                baseAmount: this.stats.spellPower * 3.2 * stealthBonus,
                damageType: 'unholy',
                isSpell: true,
                isAoE: true,
                forceCrit: stealthBreak,
              });
            }
          } else if (d <= 4.5) {
            this.applyStatusToEnemy(e, {
              type: 'fear_paralyze',
              name: '恐怖僵直',
              duration: 5.0,
              maxStacks: 1,
              isDebuff: true,
              isHardCC: true,
            });
            this.emit({ type: 'status', x: e.x, z: e.z, text: '😱 恐惧僵直 5s!' });
          } else {
            this.applyStatusToEnemy(e, {
              type: 'fear',
              name: '恐慌逃窜',
              duration: 5.0,
              maxStacks: 1,
              isDebuff: true,
              isHardCC: true,
            });
            this.emit({ type: 'status', x: e.x, z: e.z, text: '😱 恐慌逃窜 5s!' });
          }
        }
        break;
      }
      case 'witch_calamity': {
        const t = ctx.selectedEnemy!;
        this.emit({ type: 'vfx_calamity', x: t.x, z: t.z, radius: 2.6, color: 0x7e22ce });
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.spellPower * 5.8 * stealthBonus,
          damageType: 'unholy',
          isSpell: true,
          forceCrit: stealthBreak,
        });
        break;
      }

      // ================== BARD (S4) ==================
      case 'bard_song_of_war': {
        this.applyStatusToHero({
          type: 'song_of_war',
          name: '战争乐章 (+15%伤 / -15%承伤)',
          duration: 20.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({ type: 'vfx_song', x: ctx.heroX, z: ctx.heroZ, radius: 3.0, color: 0xf59e0b });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '🎵 战争乐章 (+15%攻防)!' });
        break;
      }
      case 'bard_charm': {
        const t = ctx.selectedEnemy!;
        this.applyStatusToEnemy(t, {
          type: 'charm',
          name: '魅惑倒戈',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: true,
        });
        this.emit({ type: 'vfx_charm', x: t.x, z: t.z, radius: 1.8, color: 0xf472b6 });
        this.emit({ type: 'status', x: t.x, z: t.z, text: '💖 魅惑倒戈 10s!' });
        break;
      }
      case 'bard_thrust': {
        const t = ctx.selectedEnemy!;
        const isHelpless =
          isActorHardCC(t.statuses) ||
          hasLegacyStatus(t.statuses, 'root') ||
          hasLegacyStatus(t.statuses, 'hex');
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 3.5 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak || isHelpless,
        });
        break;
      }
      case 'bard_song_of_vigor': {
        this.applyStatusToHero({
          type: 'song_of_vigor',
          name: '活力乐章 (持续回血)',
          duration: 20.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.songOfVigorTickAcc = 0;
        this.emit({ type: 'vfx_song', x: ctx.heroX, z: ctx.heroZ, radius: 3.0, color: 0x4ade80 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '🎵 活力乐章 (持续回血)!' });
        break;
      }
      case 'bard_disarm': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.weaponPower * 1.15 * stealthBonus,
          damageType: 'physical',
          isWeaponAttack: true,
          forceCrit: stealthBreak,
        });
        if (t.alive) {
          this.applyStatusToEnemy(t, {
            type: 'disarm',
            name: '缴械 (-55%伤害)',
            duration: 15.0,
            maxStacks: 1,
            isDebuff: true,
          });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '⚔ 武器已缴械 15s!' });
        }
        break;
      }
      case 'bard_riposte': {
        this.applyStatusToHero({
          type: 'riposte',
          name: '架招反击 (格挡下击并反刺)',
          duration: 6.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'vfx_shield', x: ctx.heroX, z: ctx.heroZ, radius: 1.7, color: 0xfbbf24 });
        this.emit({ type: 'status', x: ctx.heroX, z: ctx.heroZ, text: '⚔ 架招姿态 (6s)!' });
        break;
      }
      case 'bard_lullaby': {
        const radius = def.range ?? 5.5;
        this.emit({ type: 'vfx_lullaby', x: ctx.heroX, z: ctx.heroZ, radius, color: 0xa5b4fc });
        let slept = 0;
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - ctx.heroX, e.z - ctx.heroZ) <= radius) {
            this.applyStatusToEnemy(e, {
              type: 'sleep',
              name: '摇篮曲沉睡 (受击惊醒)',
              duration: 10.0,
              maxStacks: 1,
              isDebuff: true,
              isHardCC: true,
            });
            slept++;
          }
        }
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: slept > 0 ? `💤 摇篮曲催眠 ${slept} 名敌人!` : '🎵 摇篮曲奏响!',
        });
        break;
      }
      case 'bard_song_of_inspiration': {
        for (const id of Object.keys(this.cooldowns)) {
          if (id !== 'bard_song_of_inspiration') {
            this.cooldowns[id] = 0;
          }
        }
        this.emit({ type: 'vfx_song', x: ctx.heroX, z: ctx.heroZ, radius: 3.4, color: 0xfde047 });
        this.emit({
          type: 'instant_cd',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: '✨ 灵感乐章：全部技能冷却瞬间清零!',
        });
        break;
      }

      // ================== NECROMANCER (S4) ==================
      case 'necromancer_raise_skeleton': {
        const found = this.findNearestCorpses(ctx.heroX, ctx.heroZ, 9.0, 1);
        if (found.length === 0) break;
        const corpse = found[0];
        this.corpses = this.corpses.filter((c) => c.id !== corpse.id);
        const skel = this.computeSkeletonStats();
        this.companions.push({
          id: `skel_${companionSeq++}`,
          kind: 'skeleton',
          name: '白骨骷髅',
          slotCost: 1,
          x: corpse.x,
          z: corpse.z,
          yaw: ctx.heroYaw,
          hp: skel.maxHp,
          maxHp: skel.maxHp,
          attackDamage: skel.attackDamage,
          attackTimer: 0.4,
          duration: skel.duration,
          maxDuration: skel.duration,
          alive: true,
          animState: 'idle',
          attackSeq: 0,
          abilities: [],
          statuses: [],
        });
        this.emit({ type: 'vfx_pet_summon', x: corpse.x, z: corpse.z, radius: 1.6, color: 0x4ade80 });
        this.emit({
          type: 'status',
          x: corpse.x,
          z: corpse.z,
          text: `💀 白骨骷髅复苏 (${Math.round(skel.duration)}s · ${this.getUsedSummonSlots()}/${MAX_SUMMON_SLOTS} 格)!`,
        });
        break;
      }
      case 'necromancer_wandering_plague': {
        const t = ctx.selectedEnemy!;
        this.applyHeroDamageToEnemy(t, {
          baseAmount: this.stats.spellPower * 0.9 * stealthBonus,
          damageType: 'poison',
          isSpell: true,
          forceCrit: stealthBreak,
        });
        if (t.alive) {
          this.applyStatusToEnemy(t, {
            type: 'wandering_plague',
            name: '传染瘟疫 (∞ · 死后跃迁)',
            duration: Infinity,
            maxStacks: 1,
            tickInterval: 1.0,
            tickDamage: Math.round(this.stats.spellPower * 0.65),
            tickDamageType: 'poison',
            isDebuff: true,
            isDot: true,
          });
          this.emit({ type: 'vfx_plague', x: t.x, z: t.z, radius: 1.8, color: 0x22c55e });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '☣ 传染瘟疫 (∞)!' });
        }
        break;
      }
      case 'necromancer_corpse_explosion': {
        const targets = this.findNearestCorpses(ctx.heroX, ctx.heroZ, 10.0, 3);
        for (const corpse of targets) {
          this.corpses = this.corpses.filter((c) => c.id !== corpse.id);
          this.emit({
            type: 'vfx_corpse_explosion',
            x: corpse.x,
            z: corpse.z,
            radius: 3.6,
            color: 0xf97316,
          });
          for (const e of ctx.allEnemies) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - corpse.x, e.z - corpse.z) <= 3.6) {
              this.applyHeroDamageToEnemy(e, {
                baseAmount: this.stats.spellPower * 3.1 * stealthBonus,
                damageType: 'fire',
                isSpell: true,
                isAoE: true,
                forceCrit: stealthBreak,
              });
            }
          }
        }
        this.emit({
          type: 'status',
          x: ctx.heroX,
          z: ctx.heroZ,
          text: `💥 引爆 ${targets.length} 具尸骸!`,
        });
        break;
      }
      case 'necromancer_dark_harvest': {
        const found = this.findNearestCorpses(ctx.heroX, ctx.heroZ, 9.0, 1);
        if (found.length === 0) break;
        const corpse = found[0];
        this.corpses = this.corpses.filter((c) => c.id !== corpse.id);
        this.emit({
          type: 'vfx_drain_life',
          x: ctx.heroX,
          z: ctx.heroZ,
          toX: corpse.x,
          toZ: corpse.z,
          color: 0xa855f7,
        });
        const baseHeal =
          this.stats.maxHp * 0.3 + this.stats.spellPower * 2.2 + this.stats.attrs.cha * 4.0;
        const isCrit = this.rng() < this.stats.spellCritChance;
        this.applyHeroSkillHeal(Math.round(baseHeal * (isCrit ? 1.5 : 1.0)), isCrit);
        this.emit({ type: 'status', x: corpse.x, z: corpse.z, text: '灵魂收割治疗!' });
        break;
      }
      case 'necromancer_mass_hysteria': {
        const t = ctx.selectedEnemy!;
        this.emit({ type: 'vfx_horror', x: t.x, z: t.z, radius: 4.5, color: 0xf43f5e });
        let affected = 0;
        for (const e of ctx.allEnemies) {
          if (!e.alive) continue;
          if (e.id === t.id || Math.hypot(e.x - t.x, e.z - t.z) <= 4.5) {
            this.applyStatusToEnemy(e, {
              type: 'hysteria',
              name: '群体歇斯底里 (互相厮杀)',
              duration: 6.0,
              maxStacks: 1,
              isDebuff: true,
            });
            affected++;
          }
        }
        this.emit({ type: 'status', x: t.x, z: t.z, text: `🤪 ${affected} 名敌人陷入疯狂互殴!` });
        break;
      }
      case 'necromancer_soul_mass': {
        const startX = this.clampX(ctx.heroX + Math.sin(ctx.heroYaw) * 1.4);
        const startZ = this.clampZ(ctx.heroZ + Math.cos(ctx.heroYaw) * 1.4);
        this.groundZones.push({
          id: `zone_${zoneSeq++}`,
          kind: 'soul_mass',
          x: startX,
          z: startZ,
          radius: 3.2,
          duration: 7.0,
          maxDuration: 7.0,
          tickInterval: 0.2,
          tickTimer: 0.1,
          trapDamage: this.stats.spellPower * 3.4 * stealthBonus,
        });
        this.emit({ type: 'status', x: startX, z: startZ, text: '👻 灵魂聚集体自动索敌!' });
        break;
      }
      case 'necromancer_slay_living': {
        const t = ctx.selectedEnemy!;
        this.emit({ type: 'vfx_slay_living', x: t.x, z: t.z, radius: 2.0, color: 0xdc2626 });
        const killChance = Math.min(0.65, 0.4 + this.stats.attrs.int * 0.005);
        if (!t.isBoss && this.rng() < killChance) {
          const lethal = t.hp;
          t.hp = 0;
          this.emit({
            type: 'damage',
            targetKind: 'enemy',
            targetId: t.id,
            x: t.x,
            z: t.z,
            value: lethal,
            isCrit: true,
            damageType: 'unholy',
          });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '💀 抹杀生灵：即死处决!' });
          this.handleEnemyDeath(t, ctx.allEnemies);
        } else {
          this.applyHeroDamageToEnemy(t, {
            baseAmount: this.stats.spellPower * 1.45 * stealthBonus,
            damageType: 'unholy',
            isSpell: true,
            forceCrit: stealthBreak,
          });
          this.emit({ type: 'status', x: t.x, z: t.z, text: '即死抵抗 → 暗影伤害' });
        }
        break;
      }
      case 'necromancer_summon_mummy': {
        // Remove existing Mummy if re-summoning to refresh it cleanly!
        this.companions = this.companions.filter((c) => c.kind !== 'mummy');
        const mummy = this.computeMummyStats();
        const spawnX = this.clampX(ctx.heroX + Math.sin(ctx.heroYaw) * 1.8);
        const spawnZ = this.clampZ(ctx.heroZ + Math.cos(ctx.heroYaw) * 1.8);
        this.companions.push({
          id: `mummy_${companionSeq++}`,
          kind: 'mummy',
          name: '瘟疫木乃伊',
          slotCost: 5,
          x: spawnX,
          z: spawnZ,
          yaw: ctx.heroYaw,
          hp: mummy.maxHp,
          maxHp: mummy.maxHp,
          attackDamage: mummy.attackDamage,
          attackTimer: 0.4,
          duration: mummy.duration,
          maxDuration: mummy.duration,
          alive: true,
          animState: 'idle',
          attackSeq: 0,
          abilities: ['aura_of_disease'],
          auraTickTimer: 0.5,
          statuses: [],
        });
        this.emit({ type: 'vfx_pet_summon', x: spawnX, z: spawnZ, radius: 2.4, color: 0x84cc16 });
        this.emit({
          type: 'status',
          x: spawnX,
          z: spawnZ,
          text: `🧟 瘟疫木乃伊降临 (${Math.round(mummy.duration / 60)} 分钟 · 5/5 格 · 自带瘟疫光环)!`,
        });
        break;
      }
    }
  }

  /**
   * Resolves a single enemy struck along Ninja `Blade Rush`'s real-time A* path dash!
   */
  public applyBladeRushPathHit(
    target: CombatActorTarget,
    baseDamage: number,
    forceCrit: boolean
  ): { damage: number; isCrit: boolean; killed: boolean } {
    return this.applyHeroDamageToEnemy(target, {
      baseAmount: baseDamage,
      damageType: 'physical',
      isWeaponAttack: true,
      isAoE: true,
      forceCrit,
    });
  }

  private performWindWalkStrike(
    target: CombatActorTarget,
    stealthBonus: number,
    forceCrit: boolean
  ): void {
    if (!target.alive) return;
    const angle = this.rng() * Math.PI * 2;
    const landX = this.clampX(target.x + Math.cos(angle) * 1.25);
    const landZ = this.clampZ(target.z + Math.sin(angle) * 1.25);
    this.emit({
      type: 'vfx_wind_walk',
      x: this.lastHeroX,
      z: this.lastHeroZ,
      toX: landX,
      toZ: landZ,
      color: 0x38bdf8,
    });
    this.emit({ type: 'hero_teleport', toX: landX, toZ: landZ });
    this.lastHeroX = landX;
    this.lastHeroZ = landZ;
    this.applyHeroDamageToEnemy(target, {
      baseAmount: this.stats.weaponPower * 2.0 * stealthBonus,
      damageType: 'physical',
      isWeaponAttack: true,
      isAoE: true,
      forceCrit,
    });
    if (target.alive) {
      applyLegacyStatus(target.statuses, {
        type: 'slow',
        name: '疾风减速',
        duration: 4.0,
        maxStacks: 1,
        isDebuff: true,
      });
    }
  }

  // =========================================================================
  // Single-Target Basic Attack & Unified Damage Resolution (Phys/Spell Crit Dmg + Lifesteal!)
  // =========================================================================

  public resolveBasicAttackHit(
    target: CombatActorTarget,
    opts?: { isBowShot?: boolean; allEnemies?: CombatActorTarget[] }
  ): {
    damage: number;
    isCrit: boolean;
    killed: boolean;
  } {
    if (opts?.allEnemies) this.lastAllEnemies = opts.allEnemies;
    let stealthBreak = false;
    if (removeLegacyStatus(this.heroStatuses, 'stealth')) {
      stealthBreak = true;
    }

    const isStaffHit = this.weapon.isStaff && !opts?.isBowShot;
    const base = isStaffHit ? this.stats.spellPower * 1.05 : this.stats.weaponPower * 1.0;

    // Battlemage Elemental Weapon Enchants transform physical weapon hits into elemental attacks + procs!
    const elemEnchant = !isStaffHit ? this.getActiveElementalEnchant() : null;
    const damageType: LegacyDamageType = isStaffHit
      ? 'lightning'
      : elemEnchant === 'flame'
        ? 'fire'
        : elemEnchant === 'arctic'
          ? 'ice'
          : elemEnchant === 'thundering'
            ? 'lightning'
            : 'physical';
    const elemBonus = elemEnchant ? this.stats.spellPower * 0.42 : 0;

    const res = this.applyHeroDamageToEnemy(target, {
      baseAmount: (base + elemBonus) * (stealthBreak ? 1.5 : 1.0),
      damageType,
      isWeaponAttack: !isStaffHit,
      isSpell: isStaffHit,
      forceCrit: stealthBreak,
    });

    if (elemEnchant && target.alive) {
      if (elemEnchant === 'flame') {
        this.applyStatusToEnemy(target, {
          type: 'burn',
          name: '烈焰武器灼烧',
          duration: 4.0,
          maxStacks: 2,
          tickInterval: 1.0,
          tickDamage: Math.round(this.stats.spellPower * 0.36),
          tickDamageType: 'fire',
          isDebuff: true,
          isDot: true,
        });
      } else if (elemEnchant === 'arctic') {
        this.applyStatusToEnemy(target, {
          type: 'slow',
          name: '寒冰武器减速',
          duration: 3.5,
          maxStacks: 1,
          isDebuff: true,
        });
      } else if (elemEnchant === 'thundering' && this.rng() < 0.25) {
        this.applyStatusToEnemy(target, {
          type: 'paralyze',
          name: '雷霆麻痹',
          duration: 1.2,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
      }
    }

    // Ranger passive `Death by 1000 Cuts`: bow basic attacks stack +1% damage taken indefinitely!
    if (opts?.isBowShot && target.alive && this.hasPassive('ranger_thousand_cuts')) {
      applyLegacyStatus(target.statuses, {
        type: 'thousand_cuts',
        name: '千刀万剐',
        duration: Infinity,
        maxStacks: 999,
        isDebuff: true,
      });
    }

    // Paladin active `Wrath`: physical basic attacks deal extra HOLY damage AND chain HOLY lightning
    // to ALL alive enemies within 5.5m of the initial target (NO target count limit!)
    if (!isStaffHit && hasLegacyStatus(this.heroStatuses, 'wrath')) {
      if (target.alive) {
        this.applyHeroDamageToEnemy(target, {
          baseAmount: this.stats.spellPower * 0.75 + this.stats.weaponPower * 0.4,
          damageType: 'holy',
          isSpell: false,
        });
      }
      if (opts?.allEnemies) {
        const chainTargets = opts.allEnemies.filter(
          (e) =>
            e.alive &&
            e.id !== target.id &&
            Math.hypot(e.x - target.x, e.z - target.z) <= 5.5
        );
        if (chainTargets.length > 0) {
          this.emit({
            type: 'vfx_holy_chain',
            points: [
              { x: target.x, z: target.z },
              ...chainTargets.map((c) => ({ x: c.x, z: c.z })),
            ],
            color: 0xfde047,
          });
          for (const ct of chainTargets) {
            this.applyHeroDamageToEnemy(ct, {
              baseAmount: this.stats.spellPower * 0.85 + this.stats.weaponPower * 0.45,
              damageType: 'holy',
              isAoE: true,
            });
          }
        }
      }
    }

    return res;
  }

  public applyHeroDamageToEnemy(
    target: CombatActorTarget,
    opts: {
      baseAmount: number;
      damageType: LegacyDamageType;
      isWeaponAttack?: boolean;
      isSpell?: boolean;
      isAoE?: boolean;
      isDot?: boolean;
      forceCrit?: boolean;
      /** Threat source ID (defaults to 'hero'; companions pass their own companion.id!) */
      threatSourceId?: string;
      /** Optional threat multiplier (e.g., Mummy 2.2x, Wolf 1.5x, Hero tanking 1.6x) */
      threatMult?: number;
    }
  ): { damage: number; isCrit: boolean; killed: boolean; dodged?: boolean } {
    if (!target.alive) return { damage: 0, isCrit: false, killed: false };

    // Spectral / agile monster dodge against direct physical hits (e.g. Crypt Wraith 24% dodge!)
    if (
      opts.damageType === 'physical' &&
      !opts.isDot &&
      !opts.isSpell &&
      !opts.forceCrit &&
      target.dodgeChance &&
      target.dodgeChance > 0 &&
      !isActorHardCC(target.statuses) &&
      this.rng() < target.dodgeChance
    ) {
      this.emit({
        type: 'status',
        x: target.x,
        z: target.z,
        text: '虚体闪避!',
      });
      return { damage: 0, isCrit: false, killed: false, dodged: true };
    }

    let mult = 1.0;
    if (opts.isWeaponAttack) {
      mult *= this.stats.bladedDmgMult;
      mult *= this.stats.bluntOrUnarmedDmgMult;
    }
    if (
      opts.damageType === 'fire' ||
      opts.damageType === 'ice' ||
      opts.damageType === 'lightning'
    ) {
      mult *= this.stats.elementalDmgMult;
    }
    if (opts.damageType === 'holy') {
      mult *= this.stats.holyDmgMult;
    }
    if (opts.damageType === 'poison' || opts.damageType === 'unholy') {
      mult *= this.stats.darkDmgMult;
    }
    if (opts.isAoE) mult *= this.stats.aoeDmgMult;
    if (target.creatureType === 'beast') mult *= this.stats.vsBeastDmgMult;
    if (target.creatureType === 'undead') mult *= this.stats.vsUndeadDmgMult;
    if (this.stats.inVictoryBanner) mult *= 1.2;
    mult *= this.stats.allDamageMult;
    if (!opts.isDot && hasActorDot(target.statuses)) mult *= this.stats.vsDotDmgMult;
    if (!opts.isDot && isActorHardCC(target.statuses)) mult *= this.stats.vsCcDmgMult;

    // Bestiary elemental/school affinity multiplier (e.g. Goblins 1.35x Ice, Undead 1.45x Holy / 0.5x Poison!)
    const affinityMult = getAffinityMultiplier(target.affinities, opts.damageType);
    mult *= affinityMult;

    const sunder = target.statuses.find((s) => s.type === 'sunder');
    if (sunder) mult *= 1 + sunder.stacks * 0.02;
    const expose = target.statuses.find((s) => s.type === 'expose_weakness');
    if (expose) mult *= 1 + expose.stacks * 0.15;
    const cuts = target.statuses.find((s) => s.type === 'thousand_cuts');
    if (cuts) mult *= 1 + cuts.stacks * 0.01;
    // Witch `Hex`: hexed frog takes +25% extra damage from all sources!
    if (hasLegacyStatus(target.statuses, 'hex')) mult *= 1.25;

    // Armor penetration bonus on physical strikes
    if (opts.damageType === 'physical' && this.stats.armorPen > 0) {
      mult *= 1 + this.stats.armorPen * 0.45;
    }

    const variance = opts.isDot ? 1.0 : 0.94 + this.rng() * 0.12;
    let amount = opts.baseAmount * mult * variance;

    // Battlemage `Twin Disciplines`: consumed on next spell hit for guaranteed 100% spell crit!
    const twinSpellProc =
      !opts.isDot &&
      Boolean(opts.isSpell) &&
      removeLegacyStatus(this.heroStatuses, 'twin_spell_crit');

    const critChance = opts.isDot
      ? this.stats.dotCritChance
      : opts.isSpell
        ? this.stats.spellCritChance
        : this.stats.physCritChance;
    const critMult =
      opts.isSpell || opts.isDot ? this.stats.spellCritDamage : this.stats.physCritDamage;
    const isCrit =
      Boolean(opts.forceCrit) || twinSpellProc || (critChance > 0 && this.rng() < critChance);
    if (isCrit) {
      amount *= critMult;
    }

    const finalDmg = Math.max(1, Math.round(amount));
    target.hp = Math.max(0, target.hp - finalDmg);
    const killed = target.hp <= 0;

    // Clear affinity feedback for direct non-DoT strikes when exploiting weakness or hitting resistance!
    if (!opts.isDot && affinityMult >= 1.2) {
      this.emit({ type: 'status', x: target.x, z: target.z, text: '弱点克制!' });
    } else if (!opts.isDot && affinityMult <= 0.72) {
      this.emit({ type: 'status', x: target.x, z: target.z, text: '抗性减伤' });
    }

    // Accumulate threat on enemy for Hero OR Companion so aggro transfers dynamically!
    if (!killed && finalDmg > 0) {
      const sourceId = opts.threatSourceId ?? 'hero';
      const defaultMult =
        sourceId === 'hero' &&
        (hasLegacyStatus(this.heroStatuses, 'defend') ||
          hasLegacyStatus(this.heroStatuses, 'shield_wall') ||
          hasLegacyStatus(this.heroStatuses, 'revenge'))
          ? 1.6
          : 1.0;
      addEnemyThreat(target, sourceId, finalDmg * (opts.threatMult ?? defaultMult));
    }

    // Authentic Sleep rule (Ninja Tranq Dart): ANY damage (direct OR DoT) immediately wakes target!
    if (finalDmg > 0 && removeLegacyStatus(target.statuses, 'sleep')) {
      this.emit({ type: 'status', x: target.x, z: target.z, text: '受击惊醒!' });
    }

    // Ninja passive `Impending Doom`: EVERY critical hit reduces ALL active skill CDs by 1.0s!
    if (isCrit && !opts.isDot && this.hasPassive('ninja_impending_doom')) {
      for (const id of Object.keys(this.cooldowns)) {
        if (this.cooldowns[id] > 0) {
          this.cooldowns[id] = Math.max(0, this.cooldowns[id] - 1.0);
        }
      }
    }

    // Omnivamp Lifesteal & Paladin Aura of Light healing!
    if (this.stats.lifesteal > 0 && finalDmg > 0) {
      const healAmt = Math.max(1, Math.round(finalDmg * this.stats.lifesteal));
      const fromAuraSkill = hasLegacyStatus(this.heroStatuses, 'aura_of_light');
      if (fromAuraSkill) {
        this.applyHeroSkillHeal(healAmt, false);
      } else if (this.hp < this.stats.maxHp) {
        const actual = Math.min(this.stats.maxHp - this.hp, healAmt);
        if (actual > 0) {
          this.hp += actual;
          this.emit({
            type: 'heal',
            targetKind: 'hero',
            x: this.lastHeroX,
            z: this.lastHeroZ,
            value: actual,
          });
        }
      }
    }

    this.emit({
      type: 'damage',
      targetKind: 'enemy',
      targetId: target.id,
      x: target.x,
      z: target.z,
      value: finalDmg,
      isCrit,
      damageType: opts.damageType,
    });

    if (!opts.isDot && !killed) {
      if (this.hasPassive('ranger_mortal_wounds')) {
        applyLegacyStatus(target.statuses, {
          type: 'mortal_wounds',
          name: '致死重伤 (-30%治疗)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: true,
        });
      }
      if (this.hasPassive('knight_sundering_strikes')) {
        applyLegacyStatus(target.statuses, {
          type: 'sunder',
          name: '破甲',
          duration: 8.0,
          maxStacks: 5,
          isDebuff: true,
        });
      }

      if (this.hasPassive('rogue_crippling_blows')) {
        applyLegacyStatus(target.statuses, {
          type: 'crippled',
          name: '致残',
          duration: 8.0,
          maxStacks: 5,
          isDebuff: true,
        });
      }

      // Barbarian passive `Deep Wounds`: bladed weapon crits cause bleeding DoT!
      if (
        isCrit &&
        opts.isWeaponAttack &&
        this.weapon.isBladed &&
        this.hasPassive('barbarian_deep_wounds')
      ) {
        applyLegacyStatus(target.statuses, {
          type: 'bleed',
          name: '深度流血',
          duration: 6.0,
          maxStacks: 3,
          tickInterval: 1.0,
          tickDamage: Math.round(this.stats.weaponPower * 0.38),
          tickDamageType: 'physical',
          isDebuff: true,
          isDot: true,
        });
      }

      // Monk passive `Concussion`: blunt or unarmed/fist crits have 50% chance to knock down 2s!
      if (
        isCrit &&
        opts.isWeaponAttack &&
        (this.weapon.isBlunt || this.weapon.isUnarmed) &&
        this.hasPassive('monk_concussion') &&
        this.rng() < 0.5
      ) {
        applyLegacyStatus(target.statuses, {
          type: 'knockdown',
          name: '震荡击倒',
          duration: 2.0,
          maxStacks: 1,
          isDebuff: true,
          isHardCC: true,
        });
        this.emit({ type: 'status', x: target.x, z: target.z, text: '震荡击倒 2s!' });
      }

      // Battlemage passive `Twin Disciplines`: physical/weapon hits have 10% chance to make next spell 100% crit!
      if (
        (opts.isWeaponAttack || opts.damageType === 'physical') &&
        this.hasPassive('battlemage_twin_disciplines') &&
        this.rng() < 0.1
      ) {
        this.applyStatusToHero({
          type: 'twin_spell_crit',
          name: '双修奥义 (下个法术必暴)',
          duration: 10.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.emit({ type: 'status', x: this.lastHeroX, z: this.lastHeroZ, text: '⚡ 双修奥义：下发法术必暴!' });
      }

      if (opts.isWeaponAttack) {
        const env = this.heroStatuses.find((s) => s.type === 'envenom_charges');
        if (env && env.charges && env.charges > 0) {
          env.charges -= 1;
          if (env.charges <= 0) removeLegacyStatus(this.heroStatuses, 'envenom_charges');

          // Authentic Battleheart Legacy Envenom: strictly +30% pure poison bonus damage (no auto DoT!)
          const poisonBonus = Math.max(1, Math.round(finalDmg * 0.3));
          target.hp = Math.max(0, target.hp - poisonBonus);
          this.emit({
            type: 'damage',
            targetKind: 'enemy',
            targetId: target.id,
            x: target.x,
            z: target.z,
            value: poisonBonus,
            isCrit: false,
            damageType: 'poison',
          });
        }
      }
    }

    if (target.hp <= 0) {
      this.handleEnemyDeath(target, this.lastAllEnemies);
    }

    return { damage: finalDmg, isCrit, killed: target.hp <= 0 };
  }

  /**
   * Centralized enemy death handler: drops corpse (for Necromancer), jumps Wandering Plague,
   * grants Gold/XP, and triggers Barbarian Adrenaline Rush & Ninja Shadow Step!
   */
  public handleEnemyDeath(target: CombatActorTarget, allEnemies: CombatActorTarget[] = this.lastAllEnemies): void {
    if (!target.alive) return;
    target.alive = false;
    target.hp = 0;

    // 1. Drop an 18s corpse marker for Necromancer Raise Skeleton / Corpse Explosion / Dark Harvest!
    this.spawnCorpse(target.x, target.z);

    // 2. Necromancer `Wandering Plague`: jumps to another alive enemy within 6.0m upon host death!
    const plague = target.statuses.find((s) => s.type === 'wandering_plague');
    if (plague) {
      let nextHost: CombatActorTarget | null = null;
      let bestD = 6.0;
      for (const e of allEnemies) {
        if (!e.alive || e.id === target.id) continue;
        const d = Math.hypot(e.x - target.x, e.z - target.z);
        if (d <= bestD) {
          bestD = d;
          nextHost = e;
        }
      }
      if (nextHost) {
        applyLegacyStatus(nextHost.statuses, {
          type: 'wandering_plague',
          name: '传染瘟疫 (∞ · 死后跃迁)',
          duration: Infinity,
          maxStacks: 1,
          tickInterval: plague.tickInterval ?? 1.0,
          tickDamage: plague.tickDamage ?? Math.round(this.stats.spellPower * 0.65),
          tickDamageType: 'poison',
          isDebuff: true,
          isDot: true,
        });
        this.emit({ type: 'vfx_plague', x: nextHost.x, z: nextHost.z, radius: 1.8, color: 0x22c55e });
        this.emit({ type: 'status', x: nextHost.x, z: nextHost.z, text: '☣ 传染瘟疫跃迁!' });
      }
    }

    // 3. Gold & XP rewards (scaling with Bard Lucky & Quick Study!)
    this.gold += Math.round(25 * this.stats.goldFindMult);
    this.xp += Math.round(38 * this.stats.xpGainMult);

    // 4. Barbarian passive `Adrenaline Rush`: kill heals 12% maxHP + 5s +25% move speed!
    if (this.hasPassive('barbarian_adrenaline_rush')) {
      this.applyHeroSkillHeal(Math.round(this.stats.maxHp * 0.12), false);
      this.applyStatusToHero({
        type: 'adrenaline_rush',
        name: '肾上腺素 (+25%移速)',
        duration: 5.0,
        maxStacks: 1,
        isDebuff: false,
      });
      this.recompute(false);
    }

    // 5. Ninja passive `Shadow Step`: kill grants 1 infinite-duration blink charge!
    if (this.hasPassive('ninja_shadow_step')) {
      const existingTp = this.heroStatuses.find((s) => s.type === 'teleport_charges');
      if (existingTp) {
        existingTp.charges = (existingTp.charges ?? 0) + 1;
      } else {
        applyLegacyStatus(this.heroStatuses, {
          type: 'teleport_charges',
          name: '影袭瞬步',
          duration: Infinity,
          maxStacks: 1,
          charges: 1,
          isDebuff: false,
        });
      }
      this.emit({ type: 'status', x: this.lastHeroX, z: this.lastHeroZ, text: '影袭瞬步就绪!' });
    }

    while (this.xp >= this.xpToNext) {
      this.xp -= this.xpToNext;
      this.level += 1;
      this.attributePoints += 4;
      this.xpToNext = Math.round(140 * Math.pow(this.level, 1.35));
      this.recompute(true);
      this.emit({
        type: 'toast',
        text: `🎉 升级！Lv.${this.level}（+4 属性点，生命回满）`,
      });
    }
  }

  /**
   * Resolves enemy-vs-enemy attacks driven by Bard `Charm` (+50% with `Sly Wink`)
   * or Necromancer `Mass Hysteria`!
   */
  public resolveEnemyAttackEnemy(
    attacker: CombatActorTarget,
    victim: CombatActorTarget,
    rawDamage: number,
    damageType: LegacyDamageType,
    allEnemies: CombatActorTarget[]
  ): { damage: number; killed: boolean } {
    if (!attacker.alive || !victim.alive) return { damage: 0, killed: false };
    this.lastAllEnemies = allEnemies;

    let mult = 1.0;
    if (hasLegacyStatus(attacker.statuses, 'charm')) {
      mult *= this.stats.charmedDmgMult;
    }
    if (hasLegacyStatus(attacker.statuses, 'debilitate')) mult *= 0.25;
    if (hasLegacyStatus(attacker.statuses, 'disarm')) mult *= 0.45;
    const crip = attacker.statuses.find((s) => s.type === 'crippled');
    if (crip) mult *= Math.max(0.5, 1 - crip.stacks * 0.02);
    if (hasLegacyStatus(victim.statuses, 'hex')) mult *= 1.25;

    const finalDmg = Math.max(1, Math.round(rawDamage * mult));
    victim.hp = Math.max(0, victim.hp - finalDmg);
    if (finalDmg > 0 && removeLegacyStatus(victim.statuses, 'sleep')) {
      this.emit({ type: 'status', x: victim.x, z: victim.z, text: '受击惊醒!' });
    }
    this.emit({
      type: 'damage',
      targetKind: 'enemy',
      targetId: victim.id,
      x: victim.x,
      z: victim.z,
      value: finalDmg,
      isCrit: false,
      damageType,
    });
    if (victim.hp <= 0) {
      this.handleEnemyDeath(victim, allEnemies);
    }
    return { damage: finalDmg, killed: victim.hp <= 0 };
  }

  /**
   * Shared Aura of Disease poison pulse used by BOTH Hero passive `necromancer_aura_of_disease`
   * AND summoned Mummy's built-in `abilities: ['aura_of_disease']`!
   */
  public pulseAuraOfDisease(
    originX: number,
    originZ: number,
    allEnemies: CombatActorTarget[],
    threatSourceId = 'hero',
    threatMult = 1.0
  ): number {
    const radius = 3.2;
    const baseDmg = Math.max(8, Math.round(this.stats.spellPower * 0.44 + this.stats.attrs.cha * 0.9));
    let hitCount = 0;
    for (const e of allEnemies) {
      if (!e.alive) continue;
      if (Math.hypot(e.x - originX, e.z - originZ) <= radius) {
        hitCount++;
        this.applyHeroDamageToEnemy(e, {
          baseAmount: baseDmg,
          damageType: 'poison',
          isAoE: true,
          isDot: true,
          threatSourceId,
          threatMult,
        });
      }
    }
    if (hitCount > 0) {
      this.emit({
        type: 'vfx_disease_pulse',
        x: originX,
        z: originZ,
        radius,
        color: 0x22c55e,
      });
    }
    return hitCount;
  }

  /**
   * Resolves an enemy melee or ranged attack targeting a living Companion (Wolf / Skeleton / Mummy)!
   */
  public applyEnemyAttackToCompanion(
    attacker: CombatActorTarget,
    companionId: string,
    rawDamage: number,
    damageType: LegacyDamageType
  ): { hpDamage: number; killed: boolean } {
    const comp = this.companions.find((c) => c.id === companionId && c.alive);
    if (!comp) return { hpDamage: 0, killed: false };

    const crip = attacker.statuses.find((s) => s.type === 'crippled');
    let enemyWeakMult = crip ? Math.max(0.5, 1 - crip.stacks * 0.02) : 1.0;
    if (hasLegacyStatus(attacker.statuses, 'debilitate')) enemyWeakMult *= 0.25;
    if (hasLegacyStatus(attacker.statuses, 'disarm')) enemyWeakMult *= 0.45;

    // Companion natural toughness (Mummy tanky 35% DR, Wolf 20% DR, Skeleton 10% DR)
    const innateDr = comp.kind === 'mummy' ? 0.35 : comp.kind === 'wolf' ? 0.2 : 0.1;
    const finalDmg = Math.max(1, Math.round(rawDamage * enemyWeakMult * (1 - innateDr)));

    comp.hp = Math.max(0, comp.hp - finalDmg);
    this.emit({
      type: 'damage',
      targetKind: 'companion',
      targetId: comp.id,
      x: comp.x,
      z: comp.z,
      value: finalDmg,
      damageType,
    });

    if (comp.hp <= 0) {
      comp.alive = false;
      this.companions = this.companions.filter((c) => c.id !== comp.id);
      if (comp.kind === 'skeleton') {
        this.spawnCorpse(comp.x, comp.z);
      }
      this.emit({ type: 'status', x: comp.x, z: comp.z, text: `💀 ${comp.name} 阵亡!` });
      this.emit({ type: 'toast', text: `召唤物【${comp.name}】在战斗中阵亡！` });
      return { hpDamage: finalDmg, killed: true };
    }

    return { hpDamage: finalDmg, killed: false };
  }

  public applyEnemyAttackToHero(
    attacker: CombatActorTarget,
    rawDamage: number,
    damageType: LegacyDamageType,
    extraDebuff?: {
      type: LegacyStatusType;
      name: string;
      duration: number;
      tickDamage?: number;
      tickDamageType?: LegacyDamageType;
    }
  ): { hpDamage: number; absorbed: boolean; dodged: boolean } {
    if (
      hasLegacyStatus(this.heroStatuses, 'last_stand') ||
      hasLegacyStatus(this.heroStatuses, 'wind_walk_invuln')
    ) {
      this.emit({
        type: 'status',
        x: this.lastHeroX,
        z: this.lastHeroZ,
        text: hasLegacyStatus(this.heroStatuses, 'last_stand') ? '背水一战免疫!' : '疾风步无敌!',
      });
      return { hpDamage: 0, absorbed: true, dodged: false };
    }

    // Battlemage passive `Spell Eater`: 20% chance incoming magic attack heals Hero instead!
    if (
      damageType !== 'physical' &&
      this.hasPassive('battlemage_spell_eater') &&
      this.rng() < 0.2
    ) {
      const healAmt = Math.max(1, Math.round(rawDamage));
      this.applyHeroSkillHeal(healAmt, false);
      this.emit({
        type: 'status',
        x: this.lastHeroX,
        z: this.lastHeroZ,
        text: `✨ 法术吞噬 +${healAmt} HP!`,
      });
      return { hpDamage: 0, absorbed: true, dodged: false };
    }

    // Bard active `Riposte`: deflects next melee physical hit & counters for 2.8x weaponPower!
    if (damageType === 'physical' && removeLegacyStatus(this.heroStatuses, 'riposte')) {
      this.emit({
        type: 'status',
        x: this.lastHeroX,
        z: this.lastHeroZ,
        text: '⚔ 架招完美反击!',
      });
      if (attacker.alive) {
        this.applyHeroDamageToEnemy(attacker, {
          baseAmount: this.stats.weaponPower * 2.8,
          damageType: 'physical',
          isWeaponAttack: true,
        });
      }
      return { hpDamage: 0, absorbed: true, dodged: false };
    }

    if (this.rng() < this.stats.dodgeChance) {
      this.emit({
        type: 'damage',
        targetKind: 'hero',
        x: this.lastHeroX,
        z: this.lastHeroZ,
        value: 0,
        isDodged: true,
        damageType,
      });
      // Monk passive `Counter Strike`: dodging a melee attack instantly counters the attacker!
      if (
        damageType === 'physical' &&
        attacker.alive &&
        this.hasPassive('monk_counter_strike')
      ) {
        this.applyHeroDamageToEnemy(attacker, {
          baseAmount: this.stats.weaponPower * 1.8,
          damageType: 'physical',
          isWeaponAttack: true,
        });
        this.emit({ type: 'status', x: attacker.x, z: attacker.z, text: '闪避反击!' });
      }
      return { hpDamage: 0, absorbed: false, dodged: true };
    }

    if (hasLegacyStatus(this.heroStatuses, 'revenge') && attacker.alive) {
      // Authentic Knight Revenge: scales with BOTH Hero Strength & force of the incoming blow!
      const counterDmg = this.stats.weaponPower * 1.4 + this.stats.attrs.str * 1.8 + rawDamage * 1.1;
      this.applyHeroDamageToEnemy(attacker, {
        baseAmount: counterDmg,
        damageType: 'physical',
        isWeaponAttack: true,
      });
      this.emit({ type: 'status', x: attacker.x, z: attacker.z, text: '复仇反击!' });
    }

    if (damageType === 'physical' && hasLegacyStatus(this.heroStatuses, 'defend')) {
      this.emit({
        type: 'status',
        x: this.lastHeroX,
        z: this.lastHeroZ,
        text: '格挡吸收!',
      });
      return { hpDamage: 0, absorbed: true, dodged: false };
    }

    const crip = attacker.statuses.find((s) => s.type === 'crippled');
    let enemyWeakMult = crip ? Math.max(0.5, 1 - crip.stacks * 0.02) : 1.0;
    if (hasLegacyStatus(attacker.statuses, 'debilitate')) enemyWeakMult *= 0.25;
    if (hasLegacyStatus(attacker.statuses, 'disarm')) enemyWeakMult *= 0.45;

    const mitigation =
      damageType === 'physical'
        ? this.stats.armor / (this.stats.armor + 120)
        : this.stats.magicResist / (this.stats.magicResist + 120);

    // S4 specific elemental / dark / holy-unholy resistance passives!
    let schoolDr = 1.0;
    if (damageType === 'fire' || damageType === 'ice' || damageType === 'lightning') {
      schoolDr *= 1 - this.stats.elementalResistBonus;
    }
    if (damageType === 'poison' || damageType === 'unholy') {
      schoolDr *= 1 - this.stats.darkResistBonus;
    }
    if (damageType === 'holy' || damageType === 'unholy') {
      schoolDr *= 1 - this.stats.holyUnholyResistBonus;
    }

    let finalDmg = Math.max(
      1,
      Math.round(
        rawDamage * enemyWeakMult * (1 - mitigation) * schoolDr * this.stats.damageTakenMult
      )
    );

    // Battlemage `Aegis` arcane shield absorbs damage; when broken, grants +20% all damage for 5s!
    if (this.aegisShield > 0) {
      const absorbedAmt = Math.min(this.aegisShield, finalDmg);
      this.aegisShield -= absorbedAmt;
      finalDmg -= absorbedAmt;
      const aegisSt = this.heroStatuses.find((s) => s.type === 'aegis_shield');
      if (aegisSt) aegisSt.name = `奥术神盾 (${Math.ceil(this.aegisShield)})`;

      if (this.aegisShield <= 0) {
        this.aegisShield = 0;
        this.aegisMaxShield = 0;
        removeLegacyStatus(this.heroStatuses, 'aegis_shield');
        this.applyStatusToHero({
          type: 'aegis_break_buff',
          name: '神盾破碎 (+20%全伤)',
          duration: 5.0,
          maxStacks: 1,
          isDebuff: false,
        });
        this.recompute(false);
        this.emit({
          type: 'status',
          x: this.lastHeroX,
          z: this.lastHeroZ,
          text: '💥 奥术神盾破碎 (+20%全伤 5s)!',
        });
      }

      if (finalDmg <= 0) {
        this.emit({
          type: 'status',
          x: this.lastHeroX,
          z: this.lastHeroZ,
          text: `🛡 护盾吸收 ${absorbedAmt}`,
        });
        return { hpDamage: 0, absorbed: true, dodged: false };
      }
    }

    this.hp = Math.max(1, this.hp - finalDmg);
    if (this.hasPassive('barbarian_death_wish')) {
      this.recompute(false);
    }
    this.emit({
      type: 'damage',
      targetKind: 'hero',
      x: this.lastHeroX,
      z: this.lastHeroZ,
      value: finalDmg,
      damageType,
    });
    if (extraDebuff && this.hp > 0) {
      const scaledDur = extraDebuff.duration * this.stats.debuffDurationMult;
      this.applyStatusToHero({
        type: extraDebuff.type,
        name: extraDebuff.name,
        duration: scaledDur,
        maxStacks: 1,
        isDebuff: true,
        isDot: Boolean(extraDebuff.tickDamage),
        tickInterval: extraDebuff.tickDamage ? 1.0 : undefined,
        tickDamage: extraDebuff.tickDamage,
        tickDamageType: extraDebuff.tickDamageType ?? damageType,
      });
      this.emit({
        type: 'status',
        x: this.lastHeroX,
        z: this.lastHeroZ,
        text: `受到 ${extraDebuff.name}!`,
      });
    }
    return { hpDamage: finalDmg, absorbed: false, dodged: false };
  }

  // =========================================================================
  // Simulation Tick (Infinite-Duration Buffs, Moving/Pulling Blizzard, Regen!)
  // =========================================================================

  public tick(
    dt: number,
    heroX: number,
    heroZ: number,
    allEnemies: CombatActorTarget[],
    preferredTargetId?: string | null
  ): void {
    this.lastHeroX = heroX;
    this.lastHeroZ = heroZ;
    this.lastAllEnemies = allEnemies;

    // Cooldown recovery
    const cdStep = dt * this.stats.cooldownSpeedMult;
    for (const id of Object.keys(this.cooldowns)) {
      if (this.cooldowns[id] > 0) {
        this.cooldowns[id] = Math.max(0, this.cooldowns[id] - cdStep);
      }
    }

    // Active skill cast windup progression (0.25~0.50s anticipation before skill fires!)
    if (this.activeCast) {
      this.activeCast.elapsed += dt;
      if (this.activeCast.elapsed >= this.activeCast.totalCastTime) {
        const finished = this.activeCast;
        this.activeCast = null;
        const def = LEGACY_SKILLS_BY_ID[finished.skillId];
        const liveTarget = finished.targetId
          ? allEnemies.find((e) => e.id === finished.targetId && e.alive) ?? null
          : null;

        if (def?.targetMode === 'enemy' && !liveTarget) {
          this.emit({ type: 'status', x: heroX, z: heroZ, text: '目标已阵亡，施法取消' });
        } else {
          this.executeSkillNow(
            finished.skillId,
            {
              heroX,
              heroZ,
              heroYaw: finished.castYaw,
              selectedEnemy: liveTarget,
              selectedChestPos: finished.targetChestPos,
              allEnemies,
            },
            false
          );
        }
      }
    }

    // Delayed AoE Ground Impacts (Meteor 2.2s fiery warning & Paladin Radiance 0.6s holy burst!)
    for (let i = this.pendingImpacts.length - 1; i >= 0; i--) {
      const imp = this.pendingImpacts[i];
      imp.delayRemaining -= dt;
      if (imp.delayRemaining <= 0) {
        this.pendingImpacts.splice(i, 1);
        this.emit({
          type: imp.kind === 'radiance' ? 'vfx_radiance' : 'vfx_meteor',
          x: imp.x,
          z: imp.z,
          radius: imp.radius,
          color: imp.color,
        });
        for (const e of allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - imp.x, e.z - imp.z) <= imp.radius) {
            this.applyHeroDamageToEnemy(e, {
              baseAmount: imp.baseDamage,
              damageType: imp.damageType,
              isSpell: imp.isSpell,
              isAoE: imp.isAoE,
              forceCrit: imp.forceCrit,
            });
            if (imp.burnTickDamage > 0) {
              applyLegacyStatus(e.statuses, {
                type: 'burn',
                name: '灼烧',
                duration: 4.0,
                maxStacks: 2,
                tickInterval: 1.0,
                tickDamage: imp.burnTickDamage,
                tickDamageType: 'fire',
                isDebuff: true,
                isDot: true,
              });
            }
            if (imp.knockdownDuration && imp.knockdownDuration > 0 && e.alive) {
              applyLegacyStatus(e.statuses, {
                type: 'knockdown',
                name: '圣光击倒',
                duration: imp.knockdownDuration,
                maxStacks: 1,
                isDebuff: true,
                isHardCC: true,
              });
            }
          }
        }
      }
    }

    // Multi-Companion AI (Wolf / Skeletons / Mummy sharing unified 5-slot budget):
    // Strictly obeys the player's currently selected enemy target!
    // Never chases unselected enemies on its own, and holds peacefully beside Hero while Stealthed.
    const heroStealthed = hasLegacyStatus(this.heroStatuses, 'stealth');
    const lockedTarget: CombatActorTarget | null =
      !heroStealthed && preferredTargetId
        ? allEnemies.find((e) => e.id === preferredTargetId && e.alive) ?? null
        : null;

    for (let i = this.companions.length - 1; i >= 0; i--) {
      const pet = this.companions[i];
      if (!pet.alive) {
        this.companions.splice(i, 1);
        continue;
      }

      // Finite lifespan decay (60s Skeleton, 300s Mummy; Infinity Wolf!)
      if (Number.isFinite(pet.duration)) {
        pet.duration -= dt;
        if (pet.duration <= 0) {
          pet.alive = false;
          this.companions.splice(i, 1);
          this.emit({ type: 'status', x: pet.x, z: pet.z, text: `${pet.name} 召唤时间结束` });
          continue;
        }
      }

      if (pet.attackTimer > 0) pet.attackTimer = Math.max(0, pet.attackTimer - dt);

      // Built-in Monster/Companion Spells & Auras (Mummy natively carries Aura of Disease & pulls strong tank threat!)
      if (pet.abilities.includes('aura_of_disease')) {
        pet.auraTickTimer = (pet.auraTickTimer ?? 1.0) - dt;
        if (pet.auraTickTimer <= 0) {
          pet.auraTickTimer += 1.0;
          this.pulseAuraOfDisease(pet.x, pet.z, allEnemies, pet.id, 2.4);
        }
      }

      const moveSpeed = pet.kind === 'wolf' ? 5.4 : pet.kind === 'mummy' ? 3.2 : 4.4;
      const atkReach = pet.kind === 'mummy' ? 2.0 : 1.65;
      const atkCd = pet.kind === 'wolf' ? 1.15 : pet.kind === 'mummy' ? 1.55 : 1.25;
      const petRadius = pet.kind === 'mummy' ? 0.68 : 0.46;

      // Build dynamic steering obstacle list (other companions, other enemies, hero) so companions flank cleanly!
      const dynObs: DynamicObstacleCircle[] = [
        { id: 'hero', x: heroX, z: heroZ, radius: 0.56 },
        ...this.companions
          .filter((c) => c.alive && c.id !== pet.id)
          .map((c) => ({ id: c.id, x: c.x, z: c.z, radius: c.kind === 'mummy' ? 0.68 : 0.46 })),
        ...allEnemies
          .filter((e) => e.alive)
          .map((e) => ({ id: e.id, x: e.x, z: e.z, radius: 0.58 })),
      ];

      if (lockedTarget && lockedTarget.alive) {
        const dx = lockedTarget.x - pet.x;
        const dz = lockedTarget.z - pet.z;
        const dist = Math.hypot(dx, dz);
        if (dist > atkReach) {
          pet.animState = 'move';
          const dir = computeAvoidanceDirection({
            selfId: pet.id,
            selfX: pet.x,
            selfZ: pet.z,
            selfRadius: petRadius,
            goalX: lockedTarget.x,
            goalZ: lockedTarget.z,
            ignoreIds: new Set([lockedTarget.id]),
            obstacles: dynObs,
          });
          pet.yaw = Math.atan2(dir.x, dir.z);
          const step = Math.min(dist - (atkReach - 0.15), moveSpeed * dt);
          pet.x = this.clampX(pet.x + dir.x * step);
          pet.z = this.clampZ(pet.z + dir.z * step);
        } else if (pet.attackTimer <= 0) {
          pet.yaw = Math.atan2(dx, dz);
          pet.attackTimer = atkCd;
          pet.animState = 'attack';
          pet.attackSeq += 1;
          const petThreatMult = pet.kind === 'mummy' ? 2.2 : pet.kind === 'wolf' ? 1.5 : 1.3;
          this.applyHeroDamageToEnemy(lockedTarget, {
            baseAmount: pet.attackDamage,
            damageType: 'physical',
            threatSourceId: pet.id,
            threatMult: petThreatMult,
          });
        } else {
          pet.yaw = Math.atan2(dx, dz);
          pet.animState = 'idle';
        }
      } else {
        // Fan out cleanly in a neat formation beside Hero when idle!
        const fanAngle = ((i + 0.5) / Math.max(1, this.companions.length)) * Math.PI - Math.PI * 0.5;
        const ringR = pet.kind === 'mummy' ? 2.1 : 1.75;
        const goalX = this.clampX(heroX + Math.cos(fanAngle) * ringR);
        const goalZ = this.clampZ(heroZ + Math.sin(fanAngle) * ringR + 0.9);
        const dx = goalX - pet.x;
        const dz = goalZ - pet.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.4) {
          pet.animState = 'move';
          const dir = computeAvoidanceDirection({
            selfId: pet.id,
            selfX: pet.x,
            selfZ: pet.z,
            selfRadius: petRadius,
            goalX,
            goalZ,
            obstacles: dynObs,
          });
          pet.yaw = Math.atan2(dir.x, dir.z);
          const step = Math.min(dist, moveSpeed * dt);
          pet.x = this.clampX(pet.x + dir.x * step);
          pet.z = this.clampZ(pet.z + dir.z * step);
        } else {
          pet.animState = 'idle';
        }
      }
    }

    // Corpse Pool Lifespan Decay (18s)
    for (let i = this.corpses.length - 1; i >= 0; i--) {
      this.corpses[i].duration -= dt;
      if (this.corpses[i].duration <= 0) {
        this.corpses.splice(i, 1);
      }
    }

    // Necromancer passive `Aura of Disease` (1.0s poison pulse within 3.2m around Hero!)
    if (this.hasPassive('necromancer_aura_of_disease')) {
      this.heroDiseaseAuraAcc += dt;
      if (this.heroDiseaseAuraAcc >= 1.0) {
        this.heroDiseaseAuraAcc -= 1.0;
        this.pulseAuraOfDisease(heroX, heroZ, allEnemies);
      }
    }

    // Natural HP regen
    if (this.hp < this.stats.maxHp) {
      this.hp = Math.min(this.stats.maxHp, this.hp + this.stats.hpRegen * dt);
    }

    // Monk `Spirit Trance` 1.0s HoT skill heal tick (4.5% maxHp/s)
    if (hasLegacyStatus(this.heroStatuses, 'spirit_trance')) {
      this.spiritTranceTickAcc += dt;
      if (this.spiritTranceTickAcc >= 1.0) {
        this.spiritTranceTickAcc -= 1.0;
        this.applyHeroSkillHeal(Math.round(this.stats.maxHp * 0.045), false);
      }
    }

    // Bard `Song of Vigor` 1.0s HoT skill heal tick!
    if (hasLegacyStatus(this.heroStatuses, 'song_of_vigor')) {
      this.songOfVigorTickAcc += dt;
      if (this.songOfVigorTickAcc >= 1.0) {
        this.songOfVigorTickAcc -= 1.0;
        const healTick = Math.round(this.stats.maxHp * 0.035 + this.stats.attrs.cha * 1.4);
        this.applyHeroSkillHeal(healTick, false);
      }
    }

    // Monk `Wind Walk` multi-strike teleport sequence!
    if (this.windWalkQueue.length > 0) {
      this.windWalkQueue[0].delay -= dt;
      if (this.windWalkQueue[0].delay <= 0) {
        const nextStrike = this.windWalkQueue.shift()!;
        let target = allEnemies.find((e) => e.id === nextStrike.targetId && e.alive);
        if (!target) {
          target = allEnemies.find((e) => e.alive);
        }
        if (target) {
          this.performWindWalkStrike(target, nextStrike.stealthBonus, nextStrike.forceCrit);
        }
      }
    }

    // Hero Statuses tick (respecting Infinity duration for Stealth!)
    let statusChanged = false;
    for (let i = this.heroStatuses.length - 1; i >= 0; i--) {
      const st = this.heroStatuses[i];
      if (!Number.isFinite(st.duration)) continue;
      st.duration -= dt;
      if (st.duration <= 0) {
        if (st.type === 'aegis_shield') {
          this.aegisShield = 0;
          this.aegisMaxShield = 0;
        }
        this.heroStatuses.splice(i, 1);
        statusChanged = true;
      }
    }

    // Ground Zones (Victory Banner, Blizzard, Fire Patch, Bear Trap, Smoke Bomb, Caltrops!)
    const prevInBanner = this.stats.inVictoryBanner;
    const prevInSmoke = this.stats.inSmokeBomb;
    for (let i = this.groundZones.length - 1; i >= 0; i--) {
      const gz = this.groundZones[i];
      gz.duration -= dt;

      // Glide Blizzard slowly forward!
      if (gz.vx !== undefined && gz.vz !== undefined) {
        gz.x = this.clampX(gz.x + gz.vx * dt);
        gz.z = this.clampZ(gz.z + gz.vz * dt);
      }

      if (gz.kind === 'blizzard') {
        // Continuous gentle vortex pull inward on enemies inside Blizzard!
        if (gz.pullSpeed && gz.pullSpeed > 0) {
          for (const e of allEnemies) {
            if (!e.alive || hasLegacyStatus(e.statuses, 'time_stop')) continue;
            const dx = gz.x - e.x;
            const dz = gz.z - e.z;
            const d = Math.hypot(dx, dz);
            if (d <= gz.radius && d > 0.65) {
              const pull = Math.min(d - 0.65, gz.pullSpeed * dt);
              e.x += (dx / d) * pull;
              e.z += (dz / d) * pull;
            }
          }
        }

        if (gz.tickDamage) {
          gz.tickTimer -= dt;
          if (gz.tickTimer <= 0) {
            gz.tickTimer += gz.tickInterval;
            for (const e of allEnemies) {
              if (!e.alive) continue;
              if (Math.hypot(e.x - gz.x, e.z - gz.z) <= gz.radius) {
                this.applyHeroDamageToEnemy(e, {
                  baseAmount: gz.tickDamage,
                  damageType: 'ice',
                  isSpell: true,
                  isAoE: true,
                });
                applyLegacyStatus(e.statuses, {
                  type: 'slow',
                  name: '暴雪减速',
                  duration: 1.5,
                  maxStacks: 1,
                  isDebuff: true,
                });
              }
            }
          }
        }
      }

      if (gz.kind === 'fire_patch' && gz.tickDamage) {
        gz.tickTimer -= dt;
        if (gz.tickTimer <= 0) {
          gz.tickTimer += gz.tickInterval;
          for (const e of allEnemies) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - gz.x, e.z - gz.z) <= gz.radius) {
              this.applyHeroDamageToEnemy(e, {
                baseAmount: gz.tickDamage,
                damageType: 'fire',
                isAoE: true,
              });
              applyLegacyStatus(e.statuses, {
                type: 'burn',
                name: '地火灼烧',
                duration: 2.5,
                maxStacks: 2,
                tickInterval: 1.0,
                tickDamage: Math.round(gz.tickDamage * 0.45),
                tickDamageType: 'fire',
                isDebuff: true,
                isDot: true,
              });
            }
          }
        }
      }

      if (gz.kind === 'bear_trap') {
        let triggered = false;
        for (const e of allEnemies) {
          if (!e.alive) continue;
          if (Math.hypot(e.x - gz.x, e.z - gz.z) <= gz.radius) {
            triggered = true;
            this.emit({
              type: 'vfx_bear_trap_snap',
              x: gz.x,
              z: gz.z,
              radius: 1.4,
              color: 0xf43f5e,
            });
            this.applyHeroDamageToEnemy(e, {
              baseAmount: gz.trapDamage ?? this.stats.weaponPower * 2.2,
              damageType: 'physical',
            });
            if (e.alive) {
              applyLegacyStatus(e.statuses, {
                type: 'root',
                name: '捕兽夹定身',
                duration: 6.0,
                maxStacks: 1,
                isDebuff: true,
              });
              this.emit({ type: 'status', x: e.x, z: e.z, text: '🪤 定身 6s!' });
            }
            break;
          }
        }
        if (triggered) {
          this.groundZones.splice(i, 1);
          statusChanged = true;
          continue;
        }
      }

      if (gz.kind === 'caltrops' && gz.tickDamage) {
        gz.tickTimer -= dt;
        if (gz.tickTimer <= 0) {
          gz.tickTimer += gz.tickInterval;
          for (const e of allEnemies) {
            if (!e.alive) continue;
            if (Math.hypot(e.x - gz.x, e.z - gz.z) <= gz.radius) {
              this.applyHeroDamageToEnemy(e, {
                baseAmount: gz.tickDamage,
                damageType: 'physical',
                isAoE: true,
              });
              if (e.alive) {
                this.applyStatusToEnemy(e, {
                  type: 'slow',
                  name: '铁蒺藜减速',
                  duration: 2.5,
                  maxStacks: 1,
                  isDebuff: true,
                });
              }
            }
          }
        }
      }

      if (gz.kind === 'tornado') {
        if (gz.pullSpeed && gz.pullSpeed > 0) {
          for (const e of allEnemies) {
            if (!e.alive || hasLegacyStatus(e.statuses, 'time_stop')) continue;
            const dx = gz.x - e.x;
            const dz = gz.z - e.z;
            const d = Math.hypot(dx, dz);
            if (d <= gz.radius && d > 0.55) {
              const pull = Math.min(d - 0.55, gz.pullSpeed * dt);
              e.x += (dx / d) * pull;
              e.z += (dz / d) * pull;
            }
          }
        }
        if (gz.tickDamage) {
          gz.tickTimer -= dt;
          if (gz.tickTimer <= 0) {
            gz.tickTimer += gz.tickInterval;
            for (const e of allEnemies) {
              if (!e.alive) continue;
              if (Math.hypot(e.x - gz.x, e.z - gz.z) <= gz.radius) {
                this.applyHeroDamageToEnemy(e, {
                  baseAmount: gz.tickDamage,
                  damageType: 'lightning',
                  isSpell: true,
                  isAoE: true,
                });
                if (e.alive) {
                  this.applyStatusToEnemy(e, {
                    type: 'slow',
                    name: '飓风卷入',
                    duration: 1.2,
                    maxStacks: 1,
                    isDebuff: true,
                  });
                }
              }
            }
          }
        }
      }

      if (gz.kind === 'soul_mass') {
        // Homing ghostly spirit orb chases the nearest alive enemy & explodes in 3.2m unholy AoE!
        let nearest: CombatActorTarget | null = null;
        let bestD = Infinity;
        for (const e of allEnemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.x - gz.x, e.z - gz.z);
          if (d < bestD) {
            bestD = d;
            nearest = e;
          }
        }
        if (nearest) {
          const dx = nearest.x - gz.x;
          const dz = nearest.z - gz.z;
          const step = Math.min(bestD, 6.2 * dt);
          if (bestD > 0.05) {
            gz.x += (dx / bestD) * step;
            gz.z += (dz / bestD) * step;
          }
          if (bestD <= 1.25) {
            this.emit({
              type: 'vfx_soul_mass',
              x: gz.x,
              z: gz.z,
              radius: gz.radius,
              color: 0xa855f7,
            });
            for (const e of allEnemies) {
              if (!e.alive) continue;
              if (Math.hypot(e.x - gz.x, e.z - gz.z) <= gz.radius) {
                this.applyHeroDamageToEnemy(e, {
                  baseAmount: gz.trapDamage ?? this.stats.spellPower * 3.4,
                  damageType: 'unholy',
                  isSpell: true,
                  isAoE: true,
                });
              }
            }
            this.groundZones.splice(i, 1);
            statusChanged = true;
            continue;
          }
        }
      }

      if (gz.duration <= 0) {
        this.groundZones.splice(i, 1);
        statusChanged = true;
      }
    }

    if (
      statusChanged ||
      prevInBanner !== this.isInVictoryBanner(heroX, heroZ) ||
      prevInSmoke !== this.isInSmokeBomb(heroX, heroZ)
    ) {
      this.recompute(false);
    }

    // Enemy Statuses, Threat Decay & DoT Ticks
    const threatDecayFactor = Math.max(0, 1 - 0.08 * dt);
    for (const e of allEnemies) {
      if (!e.alive) continue;
      if (e.threatTable) {
        for (const srcId of Object.keys(e.threatTable)) {
          e.threatTable[srcId] *= threatDecayFactor;
          if (e.threatTable[srcId] < 1) {
            delete e.threatTable[srcId];
          }
        }
      }
      for (let i = e.statuses.length - 1; i >= 0; i--) {
        const st = e.statuses[i];
        if (Number.isFinite(st.duration)) {
          st.duration -= dt;
        }

        if (st.tickInterval && st.tickDamage && st.tickDamage > 0) {
          st.tickTimer = (st.tickTimer ?? st.tickInterval) - dt;
          if (st.tickTimer <= 0) {
            st.tickTimer += st.tickInterval;
            if (e.alive) {
              this.applyHeroDamageToEnemy(e, {
                baseAmount: st.tickDamage * st.stacks,
                damageType: st.tickDamageType ?? 'poison',
                isDot: true,
              });
            }
          }
        }

        if (Number.isFinite(st.duration) && st.duration <= 0) {
          e.statuses.splice(i, 1);
        }
      }
    }
  }
}
