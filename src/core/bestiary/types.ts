import type {
  CreatureType,
  LegacyDamageType,
  LegacyStatusType,
} from '../legacy/types';

export type MonsterFamilyId =
  | 'goblin'
  | 'undead'
  | 'bandit'
  | 'beast'
  | 'ooze_construct'
  | 'lizard_troll'
  | 'frost_wyrm'
  | 'chaos';

export type MonsterTier = 'normal' | 'elite' | 'boss';

export type MonsterAiArchetype =
  | 'melee_bruiser'
  | 'ranged_kiter'
  | 'healer_support'
  | 'assassin_flanker'
  | 'summoner_caster'
  | 'boss_multiphase';

export type MonsterRigPreset =
  | 'heroic'
  | 'goblin'
  | 'goblin_brute'
  | 'skeleton'
  | 'skeleton_brute'
  | 'wraith';

export type MonsterAbilityKind =
  | 'heal_ally'
  | 'poison_bolt'
  | 'leap_slam'
  | 'quick_flurry'
  | 'shield_bash'
  | 'piercing_shot'
  | 'frost_bolt'
  | 'whirlwind_cleave'
  | 'flame_aura_passive'
  | 'death_flame_nova'
  | 'wraith_terror'
  | 'planned_signature';

export interface MonsterAbilityDef {
  id: string;
  name: string;
  englishName: string;
  kind: MonsterAbilityKind;
  description: string;
  cooldown: number;
  initialCooldown?: number;
  /** Seconds of visible cast bar / ground telegraph before firing (interruptible by hard CC or Silence!) */
  castTime: number;
  range: number;
  radius?: number;
  damageMult?: number;
  healRatio?: number;
  damageType?: LegacyDamageType;
  statusEffect?: {
    type: LegacyStatusType;
    name: string;
    duration: number;
    tickDamage?: number;
    tickDamageType?: LegacyDamageType;
  };
  telegraphColor?: number;
  isPassive?: boolean;
  isOnDeath?: boolean;
  /** True when the ability spawns a visible ground red warning zone during castTime */
  hasGroundTelegraph?: boolean;
}

export interface MonsterVisualStyle {
  modelUrl: string;
  rigPreset: MonsterRigPreset;
  scale: number;
  /** Optional albedo multiplier tint (e.g. emerald goblin green, obsidian charbone) */
  skinTint?: number;
  emissiveHex?: number;
  emissiveIntensity?: number;
  opacity?: number;
  floatingHeight?: number;
  goblinEars?: boolean;
  auraColor?: number;
  rightHandProp?: string;
  leftHandProp?: string;
  hideBuiltInNodes?: string[];
}

export interface MonsterArchetypeDef {
  id: string;
  name: string;
  englishName: string;
  family: MonsterFamilyId;
  tier: MonsterTier;
  creatureType: CreatureType;
  recommendedLevel: number;
  aiArchetype: MonsterAiArchetype;
  /** True when fully rigged, AI-driven, and playable in Skyforge Arena right now */
  implemented: boolean;
  plannedMilestone: 'M1' | 'M2' | 'M3';
  maxHp: number;
  attackDamage: number;
  attackRange: number;
  attackInterval: number;
  moveSpeed: number;
  damageType: LegacyDamageType;
  isRanged: boolean;
  projectileKind?: 'shadow' | 'arrow' | 'poison' | 'frost';
  armor: number;
  dodgeChance: number;
  xpReward: number;
  goldReward: number;
  /** Damage taken multipliers per school (>1.0 = weakness, <1.0 = resistance) */
  affinities: Partial<Record<LegacyDamageType, number>>;
  habitat: string;
  lore: string;
  tacticalTip: string;
  lootPreview: string[];
  abilities: MonsterAbilityDef[];
  visual?: MonsterVisualStyle;
}

export interface MonsterFamilyMeta {
  id: MonsterFamilyId;
  name: string;
  englishName: string;
  habitat: string;
  color: string;
  summary: string;
  milestone: 'M1' | 'M2' | 'M3';
}

export interface ArenaEncounterPreset {
  id: string;
  name: string;
  subtitle: string;
  badge: string;
  aggroEnabled: boolean;
  spawns: Array<{ archetypeId: string; offsetX: number; offsetZ: number }>;
}

export interface MonsterActiveCast {
  abilityId: string;
  abilityName: string;
  kind: MonsterAbilityKind;
  elapsed: number;
  totalCastTime: number;
  targetId: string | null;
  targetX: number;
  targetZ: number;
  radius: number;
  color: number;
  hasGroundTelegraph: boolean;
}

export interface MonsterTelegraphSnapshot {
  id: string;
  x: number;
  z: number;
  radius: number;
  progress: number;
  color: number;
  label: string;
}
