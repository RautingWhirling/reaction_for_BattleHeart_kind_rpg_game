export type LegacyAttrKey = 'str' | 'dex' | 'int' | 'skl' | 'end' | 'cha';
export type LegacyAttrs = Record<LegacyAttrKey, number>;

export type LegacyDamageType =
  | 'physical'
  | 'fire'
  | 'ice'
  | 'lightning'
  | 'holy'
  | 'unholy'
  | 'poison';

export type LegacyClassId =
  | 'knight'
  | 'wizard'
  | 'rogue'
  | 'paladin'
  | 'ranger'
  | 'barbarian'
  | 'ninja'
  | 'monk'
  | 'battlemage'
  | 'witch'
  | 'bard'
  | 'necromancer';

export type WeaponReqTag =
  | 'any'
  | 'melee'
  | 'pierce_melee'
  | 'physical_weapon'
  | 'shield'
  | 'dagger'
  | 'staff'
  | 'bladed'
  | 'colossal'
  | 'dual_wield'
  | 'bow'
  | 'unarmed';

export type SkillTargetMode = 'self' | 'enemy' | 'ground_or_enemy' | 'enemy_or_chest' | 'global';

// =========================================================================
// Equipment & Character Stat Schema (Battleheart Legacy x Inotia Foundation)
// =========================================================================

export type EquipSlotId =
  | 'mainHand'
  | 'offHand'
  | 'armor'
  | 'helm'
  | 'cloak'
  | 'trinket1'
  | 'trinket2';

export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

export type ItemCategory =
  | 'sword_1h'
  | 'dagger'
  | 'axe_1h'
  | 'blunt_1h'
  | 'colossal_sword'
  | 'colossal_axe'
  | 'staff'
  | 'bow'
  | 'fist'
  | 'shield'
  | 'spellbook'
  | 'heavy_armor'
  | 'light_armor'
  | 'robe'
  | 'helm'
  | 'cloak'
  | 'ring'
  | 'amulet';

export type WeaponDamageStyle = 'slash' | 'pierce' | 'blunt' | 'magic';
export type CreatureType = 'undead' | 'beast' | 'humanoid' | 'demon';

export interface ItemStatBonuses {
  attrs?: Partial<LegacyAttrs>;
  weaponPower?: number;
  spellPower?: number;
  maxHp?: number;
  hpRegen?: number;
  armor?: number;
  magicResist?: number;
  physCritChance?: number;
  spellCritChance?: number;
  physCritDamage?: number;
  spellCritDamage?: number;
  attackSpeed?: number; // e.g., +0.10 = +10% attack speed
  cooldownSpeed?: number; // e.g., +0.12 = +12% cooldown recovery speed
  instantCooldownChance?: number; // e.g., +0.08 = 8% chance skill refreshes immediately
  lifesteal?: number; // e.g., +0.08 = 8% omnivamp lifesteal
  dodgeChance?: number;
  armorPen?: number;
  moveSpeedPct?: number;
  goldFind?: number;
  xpGain?: number;
}

export interface EquipmentItemDef {
  id: string;
  name: string;
  englishName: string;
  slot: EquipSlotId;
  category: ItemCategory;
  /** Underlying weapon damage style (e.g., blunt vs slash vs pierce) */
  damageStyle?: WeaponDamageStyle;
  rarity: ItemRarity;
  description: string;
  /** True for 2H weapons (occupies both mainHand & blocks offHand) */
  twoHanded?: boolean;
  /** Passive skill ID required to equip this item (e.g., knight_shield_training for shields!) */
  requiredPassiveId?: string;
  /** Optional future passive label when the unlocking class is in S2/S3 */
  futurePassiveHint?: string;
  requiredAttrs?: Partial<LegacyAttrs>;
  /** 3D visual attachment info for live hand-bone / helm / cape rendering */
  visualAsset?: {
    assetUrl: string;
    pos: [number, number, number];
    quat: [number, number, number, number];
    scale?: number;
  };
  bonuses: ItemStatBonuses;
  /** Weapon combat behavior when equipped in mainHand */
  weaponMetrics?: {
    attackRange: number;
    attackInterval: number;
    isRanged?: boolean;
    projectileKind?: 'arcane' | 'arrow';
    slashColor: number;
  };
}

export type EquippedGearMap = Record<EquipSlotId, string | null>;

export interface LegacyClassDef {
  id: LegacyClassId;
  name: string;
  englishName: string;
  tier: 'starter' | 'unlockable';
  primaryAttrs: LegacyAttrKey[];
  color: string;
  description: string;
  implementedBatch: 'S1' | 'S2' | 'S3' | 'S4';
  ready: boolean;
}

export interface LegacySkillDef {
  id: string;
  classId: LegacyClassId;
  order: number;
  name: string;
  englishName: string;
  kind: 'active' | 'passive';
  description: string;
  cooldown: number;
  requirements: Partial<LegacyAttrs>;
  goldCost: number;
  weaponReq: WeaponReqTag;
  targetMode?: SkillTargetMode;
  range?: number;
  /** Minimum distance required to cast (e.g., Knight Shield Rush >= 2.8m) */
  minRange?: number;
  /** Skill cast windup time in seconds before release (authentic 0.25~0.50s anticipation!) */
  castTime?: number;
  /** Delayed ground impact time in seconds after windup (e.g., Wizard Meteor 2.2s warning circle!) */
  impactDelay?: number;
  damageType?: LegacyDamageType;
  isAoE?: boolean;
  isSpell?: boolean;
  animClip?: string;
  iconKey: string;
  color: string;
}

export type LegacyStatusType =
  | 'defend'
  | 'shield_wall'
  | 'revenge'
  | 'sneak_dodge'
  | 'stealth'
  | 'teleport_charges'
  | 'envenom_charges'
  | 'banner_aura'
  | 'aura_of_light'
  | 'power_infusion'
  | 'wrath'
  | 'mirror_shield'
  | 'retribution_buff'
  | 'premeditate'
  | 'enrage'
  | 'frenzy'
  | 'last_stand'
  | 'adrenaline_rush'
  | 'spirit_trance'
  | 'empty_body'
  | 'wind_walk_invuln'
  | 'flame_weapon'
  | 'arctic_weapon'
  | 'thundering_weapon'
  | 'twin_spell_crit'
  | 'aegis_shield'
  | 'aegis_break_buff'
  | 'blood_magic'
  | 'song_of_war'
  | 'song_of_vigor'
  | 'riposte'
  | 'fear'
  | 'fear_paralyze'
  | 'knockdown'
  | 'paralyze'
  | 'sleep'
  | 'hex'
  | 'charm'
  | 'hysteria'
  | 'silence'
  | 'debilitate'
  | 'disarm'
  | 'time_stop'
  | 'root'
  | 'slow'
  | 'vile_slow'
  | 'burn'
  | 'poison'
  | 'wandering_plague'
  | 'bleed'
  | 'sunder'
  | 'expose_weakness'
  | 'crippled'
  | 'mortal_wounds'
  | 'thousand_cuts';

export interface LegacyStatusEffect {
  id: string;
  type: LegacyStatusType;
  name: string;
  /** Infinity for indefinite buffs like authentic Rogue Stealth! */
  duration: number;
  maxDuration: number;
  stacks: number;
  maxStacks: number;
  charges?: number;
  tickInterval?: number;
  tickTimer?: number;
  tickDamage?: number;
  tickDamageType?: LegacyDamageType;
  isDebuff: boolean;
  isDot?: boolean;
  isHardCC?: boolean;
}

export interface GroundZoneEntity {
  id: string;
  kind:
    | 'victory_banner'
    | 'blizzard'
    | 'fire_patch'
    | 'bear_trap'
    | 'smoke_bomb'
    | 'caltrops'
    | 'tornado'
    | 'soul_mass';
  x: number;
  z: number;
  /** Optional slow movement velocity (authentic moving Blizzard / Tornado / Soul Mass!) */
  vx?: number;
  vz?: number;
  /** Optional inward pull force in m/s (Blizzard / Tornado!) */
  pullSpeed?: number;
  radius: number;
  duration: number;
  maxDuration: number;
  tickInterval: number;
  tickTimer: number;
  tickDamage?: number;
  /** Instant snap damage when an enemy steps on a Bear Trap or Soul Mass detonates */
  trapDamage?: number;
}

export interface CorpseEntity {
  id: string;
  x: number;
  z: number;
  duration: number;
  maxDuration: number;
}

export interface ActiveSkillCast {
  skillId: string;
  skillName: string;
  color: string;
  elapsed: number;
  totalCastTime: number;
  targetId: string | null;
  targetChestPos: { x: number; z: number } | null;
  castYaw: number;
}

export interface PendingGroundImpact {
  id: string;
  kind: 'meteor' | 'radiance';
  skillId: string;
  x: number;
  z: number;
  radius: number;
  delayRemaining: number;
  totalDelay: number;
  baseDamage: number;
  damageType: LegacyDamageType;
  isSpell?: boolean;
  isAoE?: boolean;
  forceCrit?: boolean;
  burnTickDamage: number;
  knockdownDuration?: number;
  color: number;
}

export type CompanionKind = 'wolf' | 'skeleton' | 'mummy';
export type CompanionAbilityId = 'aura_of_disease';

export interface CompanionActorState {
  id: string;
  kind: CompanionKind;
  name: string;
  /** Slot budget consumed (Skeleton=1, Wolf=2, Mummy=5; Total max cap = 5!) */
  slotCost: number;
  x: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  attackDamage: number;
  attackTimer: number;
  /** Remaining lifespan in seconds (Infinity for Wolf; 60s Skeleton; 300s Mummy!) */
  duration: number;
  maxDuration: number;
  alive: boolean;
  animState: 'idle' | 'move' | 'attack';
  attackSeq: number;
  /** Built-in monster/companion spells & auras (e.g., Mummy's Aura of Disease!) */
  abilities: CompanionAbilityId[];
  auraTickTimer?: number;
  statuses: LegacyStatusEffect[];
}

export interface EquippedWeaponProfile {
  loadoutId: string;
  isMelee: boolean;
  isPierceMelee: boolean;
  hasPhysicalWeapon: boolean;
  hasShield: boolean;
  isDagger: boolean;
  isMainHandDagger: boolean;
  isBlunt: boolean;
  isAxe: boolean;
  damageStyle: WeaponDamageStyle;
  hasSwordOrDagger: boolean;
  isBladed: boolean;
  isStaff: boolean;
  isColossal: boolean;
  isDualWield: boolean;
  isBow: boolean;
  isUnarmed: boolean;
  armorWeight: 'none' | 'heavy' | 'light' | 'robe';
  baseWeaponDamage: number;
  attackRange: number;
  meleeRange: number;
  bowRange: number;
  attackInterval: number;
  bowAttackInterval: number;
  isRanged?: boolean;
  projectileKind?: 'arcane' | 'arrow';
  slashColor: number;
}

export interface LegacyComputedStats {
  attrs: LegacyAttrs;
  maxHp: number;
  hpRegen: number;
  weaponPower: number;
  spellPower: number;
  armor: number;
  magicResist: number;
  attackSpeed: number;
  physCritChance: number;
  spellCritChance: number;
  physCritDamage: number;
  spellCritDamage: number;
  armorPen: number;
  dodgeChance: number;
  lifesteal: number;
  moveSpeed: number;
  cooldownSpeedMult: number;
  instantCooldownChance: number;
  goldFindMult: number;
  xpGainMult: number;
  bladedDmgMult: number;
  bluntOrUnarmedDmgMult: number;
  elementalDmgMult: number;
  holyDmgMult: number;
  darkDmgMult: number;
  aoeDmgMult: number;
  vsDotDmgMult: number;
  vsCcDmgMult: number;
  vsBeastDmgMult: number;
  vsUndeadDmgMult: number;
  allDamageMult: number;
  companionStatMult: number;
  companionHpMult: number;
  companionDurationMult: number;
  dotCritChance: number;
  buffDurationMult: number;
  enemyDebuffBonusSec: number;
  reqDiscountMult: number;
  elementalResistBonus: number;
  darkResistBonus: number;
  holyUnholyResistBonus: number;
  charmedDmgMult: number;
  debuffDurationMult: number;
  damageTakenMult: number;
  inVictoryBanner: boolean;
  inSmokeBomb: boolean;
}

export interface FriendlyCombatTarget {
  id: string;
  kind: 'hero' | 'companion';
  name: string;
  x: number;
  z: number;
  alive: boolean;
  stealthed?: boolean;
  /** Natural tanking threat multiplier (Mummy=2.0, Wolf=1.45, Skeleton=1.25, Hero=1.0) */
  threatWeight: number;
}

export interface CombatActorTarget {
  id: string;
  name: string;
  archetypeId?: string;
  creatureType?: CreatureType;
  isBoss?: boolean;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  statuses: LegacyStatusEffect[];
  pickpocketed?: boolean;
  /** Elemental / damage-school intake multipliers from Bestiary (>1.0 = weakness, <1.0 = resistance) */
  affinities?: Partial<Record<LegacyDamageType, number>>;
  /** Natural physical dodge chance (e.g. Crypt Wraith 0.24) */
  dodgeChance?: number;
  /** Per-friendly-actor threat table enabling aggro transfer to summons/future followers */
  threatTable?: Record<string, number>;
  /** Current aggro target ID ('hero' or companion.id) */
  aggroTargetId?: string | null;
}

export interface LegacyCombatEvent {
  type:
    | 'damage'
    | 'heal'
    | 'status'
    | 'toast'
    | 'gold'
    | 'instant_cd'
    | 'hero_anim'
    | 'hero_teleport'
    | 'hero_dash'
    | 'hero_path_dash'
    | 'vfx_chain_lightning'
    | 'vfx_holy_chain'
    | 'vfx_divine_hammer'
    | 'vfx_radiance'
    | 'vfx_cleanse'
    | 'vfx_reflect'
    | 'vfx_meteor'
    | 'vfx_shockwave'
    | 'vfx_glacial_spike'
    | 'vfx_time_stop'
    | 'vfx_cleave'
    | 'vfx_intimidate'
    | 'vfx_knife'
    | 'vfx_arrow_shot'
    | 'vfx_barrage'
    | 'vfx_bear_trap_snap'
    | 'vfx_pet_summon'
    | 'vfx_whirlwind'
    | 'vfx_pounce'
    | 'vfx_quake'
    | 'vfx_shuriken'
    | 'vfx_blade_rush'
    | 'vfx_ki_shot'
    | 'vfx_ki_blast'
    | 'vfx_wind_walk'
    | 'vfx_sleep'
    | 'vfx_ghost_hand'
    | 'vfx_backlash'
    | 'vfx_silence'
    | 'vfx_aegis'
    | 'vfx_drain_life'
    | 'vfx_plague'
    | 'vfx_hex'
    | 'vfx_horror'
    | 'vfx_calamity'
    | 'vfx_charm'
    | 'vfx_song'
    | 'vfx_lullaby'
    | 'vfx_corpse_explosion'
    | 'vfx_soul_mass'
    | 'vfx_slay_living'
    | 'vfx_disease_pulse'
    | 'vfx_shadowstep'
    | 'vfx_banner'
    | 'vfx_blizzard'
    | 'vfx_shield'
    | 'vfx_stealth'
    | 'vfx_hit';
  x?: number;
  z?: number;
  toX?: number;
  toZ?: number;
  points?: Array<{ x: number; z: number }>;
  radius?: number;
  yaw?: number;
  targetId?: string;
  targetKind?: 'hero' | 'enemy' | 'companion';
  value?: number;
  isCrit?: boolean;
  isDodged?: boolean;
  damageType?: LegacyDamageType;
  text?: string;
  color?: number;
  animClip?: string;
  skillId?: string;
}
