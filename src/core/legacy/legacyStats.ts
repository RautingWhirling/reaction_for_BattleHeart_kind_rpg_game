import { EQUIPMENT_BY_ID } from './equipmentCatalog';
import { LEGACY_ATTR_KEYS } from './skillCatalog';
import type {
  EquippedGearMap,
  EquippedWeaponProfile,
  LegacyAttrs,
  LegacyComputedStats,
  LegacyStatusEffect,
  WeaponReqTag,
} from './types';

export function createLegacyAttrs(init?: Partial<LegacyAttrs>): LegacyAttrs {
  return {
    str: init?.str ?? 6,
    dex: init?.dex ?? 6,
    int: init?.int ?? 6,
    skl: init?.skl ?? 6,
    end: init?.end ?? 6,
    cha: init?.cha ?? 6,
  };
}

export function meetsLegacyRequirements(
  attrs: LegacyAttrs,
  reqs: Partial<LegacyAttrs>,
  discountMult = 1.0
): boolean {
  for (const k of LEGACY_ATTR_KEYS) {
    const rawNeed = reqs[k];
    if (rawNeed !== undefined) {
      const effectiveNeed = Math.max(1, Math.floor(rawNeed * discountMult));
      if (attrs[k] < effectiveNeed) return false;
    }
  }
  return true;
}

export function checkWeaponRequirement(
  req: WeaponReqTag,
  weapon: EquippedWeaponProfile
): { ok: boolean; label: string } {
  switch (req) {
    case 'any':
      return { ok: true, label: '' };
    case 'melee':
      return { ok: weapon.isMelee, label: '需要装备近战武器' };
    case 'pierce_melee':
      return { ok: weapon.isPierceMelee, label: '需要穿刺近战武器（匕首/单手剑/细剑）' };
    case 'physical_weapon':
      return { ok: weapon.hasPhysicalWeapon, label: '需要装备物理武器' };
    case 'shield':
      return { ok: weapon.hasShield, label: '需要装备盾牌' };
    case 'dagger':
      return { ok: weapon.isMainHandDagger, label: '需要主手装备匕首' };
    case 'staff':
      return { ok: weapon.isStaff, label: '需要装备法杖' };
    case 'bladed':
      return { ok: weapon.isBladed, label: '需要刃类武器' };
    case 'colossal':
      return { ok: weapon.isColossal, label: '需要双手巨武' };
    case 'dual_wield':
      return { ok: weapon.isDualWield, label: '需要双持武器' };
    case 'bow':
      return { ok: weapon.isBow, label: '需要副手装备弓箭' };
    case 'unarmed':
      return { ok: weapon.isUnarmed, label: '需要徒手/拳套' };
  }
}

/**
 * Derives the Hero's unified combat weapon profile directly from EquippedGearMap!
 */
export function deriveWeaponProfileFromGear(gear: EquippedGearMap): EquippedWeaponProfile {
  const mainItem = gear.mainHand ? EQUIPMENT_BY_ID[gear.mainHand] : null;
  const offItem = gear.offHand ? EQUIPMENT_BY_ID[gear.offHand] : null;
  const armorItem = gear.armor ? EQUIPMENT_BY_ID[gear.armor] : null;

  const mainCat = mainItem?.category;
  const offCat = offItem?.category;

  const hasShield = offCat === 'shield';
  const isStaff = mainCat === 'staff';
  const isBow = offCat === 'bow';
  const isMainHandDagger = mainCat === 'dagger';
  const isDagger = isMainHandDagger || offCat === 'dagger';
  const isBlunt = mainCat === 'blunt_1h' || mainCat === 'fist';
  const isAxe = mainCat === 'axe_1h' || mainCat === 'colossal_axe';
  const isColossal = mainCat === 'colossal_sword' || mainCat === 'colossal_axe';
  const isUnarmed = !mainItem || mainCat === 'fist';
  // Unarmed & Staff do NOT satisfy melee weapon skill requirements; off-hand Bow CAN coexist with a melee mainHand!
  const isMelee = !isStaff && !isUnarmed;
  const isPierceMelee =
    isMelee &&
    (mainCat === 'dagger' || mainCat === 'sword_1h' || mainItem?.damageStyle === 'pierce');
  const hasPhysicalWeapon = (!isUnarmed && !isStaff) || isBow;
  const hasSwordOrDagger =
    mainCat === 'dagger' ||
    mainCat === 'sword_1h' ||
    mainCat === 'colossal_sword' ||
    offCat === 'dagger' ||
    offCat === 'sword_1h';
  const isDualWield = Boolean(
    mainItem &&
      offItem &&
      !hasShield &&
      !isBow &&
      offCat !== 'spellbook' &&
      isMelee &&
      !mainItem.twoHanded
  );
  // Blunt weapons (maces/hammers/fists) are explicitly NON-bladed!
  const isBladed =
    mainCat === 'sword_1h' ||
    mainCat === 'dagger' ||
    mainCat === 'axe_1h' ||
    mainCat === 'colossal_sword' ||
    mainCat === 'colossal_axe' ||
    offCat === 'dagger' ||
    offCat === 'sword_1h';

  const damageStyle =
    mainItem?.damageStyle ??
    (isStaff ? 'magic' : isBlunt || isUnarmed ? 'blunt' : isMainHandDagger ? 'pierce' : 'slash');

  const armorWeight =
    armorItem?.category === 'heavy_armor'
      ? 'heavy'
      : armorItem?.category === 'light_armor'
        ? 'light'
        : armorItem?.category === 'robe'
          ? 'robe'
          : 'none';

  // Map to matching KayKit skeletal animation loadout archetype
  let loadoutId = 'unarmed';
  if (isStaff) loadoutId = 'staff_book';
  else if (mainCat === 'colossal_sword') loadoutId = 'greatsword';
  else if (mainCat === 'colossal_axe') loadoutId = 'greataxe';
  else if (isBow && isUnarmed) loadoutId = 'sword_bow';
  else if (isDualWield || mainCat === 'dagger') loadoutId = 'dual_daggers';
  else if (mainCat === 'sword_1h' || mainCat === 'axe_1h' || mainCat === 'blunt_1h')
    loadoutId = isBow ? 'sword_bow' : 'sword_shield';

  const meleeRange = mainItem?.weaponMetrics?.attackRange ?? 1.95;
  const bowRange = isBow ? offItem?.weaponMetrics?.attackRange ?? 8.6 : 0;
  const bowAttackInterval = isBow ? offItem?.weaponMetrics?.attackInterval ?? 0.94 : 1.0;
  const effectiveRange = isBow ? Math.max(meleeRange, bowRange) : meleeRange;

  return {
    loadoutId,
    isMelee,
    isPierceMelee,
    hasPhysicalWeapon,
    hasShield,
    isDagger,
    isMainHandDagger,
    isBlunt,
    isAxe,
    damageStyle,
    hasSwordOrDagger,
    isBladed,
    isStaff,
    isColossal,
    isDualWield,
    isBow,
    isUnarmed,
    armorWeight,
    baseWeaponDamage: mainItem?.bonuses.weaponPower ?? (isBow ? offItem?.bonuses.weaponPower ?? 18 : 16),
    attackRange: effectiveRange,
    meleeRange,
    bowRange,
    attackInterval: mainItem?.weaponMetrics?.attackInterval ?? (isBow ? bowAttackInterval : 0.68),
    bowAttackInterval,
    isRanged: mainItem?.weaponMetrics?.isRanged || (isBow && isUnarmed),
    projectileKind: mainItem?.weaponMetrics?.projectileKind ?? (isBow ? 'arrow' : undefined),
    slashColor: mainItem?.weaponMetrics?.slashColor ?? (isBow ? 0x34d399 : 0xfb7185),
  };
}

export function computeLegacyStats(params: {
  level: number;
  baseAttrs: LegacyAttrs;
  equippedGear: EquippedGearMap;
  equippedPassives: (string | null)[];
  statuses: LegacyStatusEffect[];
  inVictoryBanner: boolean;
  inSmokeBomb?: boolean;
  hpRatio?: number;
}): LegacyComputedStats {
  const {
    level,
    baseAttrs,
    equippedGear,
    equippedPassives,
    statuses,
    inVictoryBanner,
    inSmokeBomb = false,
    hpRatio = 1.0,
  } = params;
  const hasP = (id: string) => equippedPassives.includes(id);
  const hasS = (type: LegacyStatusEffect['type']) => statuses.some((s) => s.type === type);

  const weapon = deriveWeaponProfileFromGear(equippedGear);

  // Aggregate all bonuses across the 7 equipment slots
  const attrs: LegacyAttrs = { ...baseAttrs };
  let eqWeaponPower = 0;
  let eqSpellPower = 0;
  let eqMaxHp = 0;
  let eqHpRegen = 0;
  let eqArmor = 0;
  let eqMagicResist = 0;
  let eqPhysCrit = 0;
  let eqSpellCrit = 0;
  let eqPhysCritDmg = 0;
  let eqSpellCritDmg = 0;
  let eqAtkSpeed = 0;
  let eqCdSpeed = 0;
  let eqInstantCd = 0;
  let eqLifesteal = 0;
  let eqDodge = 0;
  let eqArmorPen = 0;
  let eqMovePct = 0;
  let eqGoldFind = 0;
  let eqXpGain = 0;

  for (const itemId of Object.values(equippedGear)) {
    if (!itemId) continue;
    const item = EQUIPMENT_BY_ID[itemId];
    if (!item) continue;
    const b = item.bonuses;
    if (b.attrs) {
      for (const k of LEGACY_ATTR_KEYS) {
        if (b.attrs[k]) attrs[k] += b.attrs[k]!;
      }
    }
    eqWeaponPower += b.weaponPower ?? 0;
    eqSpellPower += b.spellPower ?? 0;
    eqMaxHp += b.maxHp ?? 0;
    eqHpRegen += b.hpRegen ?? 0;
    eqArmor += b.armor ?? 0;
    eqMagicResist += b.magicResist ?? 0;
    eqPhysCrit += b.physCritChance ?? 0;
    eqSpellCrit += b.spellCritChance ?? 0;
    eqPhysCritDmg += b.physCritDamage ?? 0;
    eqSpellCritDmg += b.spellCritDamage ?? 0;
    eqAtkSpeed += b.attackSpeed ?? 0;
    eqCdSpeed += b.cooldownSpeed ?? 0;
    eqInstantCd += b.instantCooldownChance ?? 0;
    eqLifesteal += b.lifesteal ?? 0;
    eqDodge += b.dodgeChance ?? 0;
    eqArmorPen += b.armorPen ?? 0;
    eqMovePct += b.moveSpeedPct ?? 0;
    eqGoldFind += b.goldFind ?? 0;
    eqXpGain += b.xpGain ?? 0;
  }

  // Max HP & Regen (Paladin passive Stalwart: +15% max HP!)
  let maxHp = Math.round(140 + level * 20 + attrs.end * 16 + eqMaxHp);
  if (hasP('paladin_stalwart')) {
    maxHp = Math.round(maxHp * 1.15);
  }
  const hpRegen = 2.0 + attrs.end * 0.35 + eqHpRegen + (hasP('witch_shadow_infusion') ? 2.0 : 0);

  // Armor & Magic Resist (computed before weaponPower so Paladin passive Might can add +20% armor!)
  let armor = 10 + eqArmor + attrs.end * 1.9 + attrs.str * 0.65;
  if (hasP('knight_chivalry')) {
    armor *= 1.25;
  }
  const magicResist = 8 + eqMagicResist + attrs.cha * 1.3 + attrs.int * 0.85;

  // Spell Power (computed before weaponPower so Battlemage elemental weapon enchants can scale weaponPower!)
  const spellPower = 18 + eqSpellPower + attrs.int * 3.0 + attrs.cha * 0.55;

  // Weapon Power (base unarmed 15 if no weapon, else equipment weapon power + primary stat scaling)
  const mainStat = weapon.isMainHandDagger || (weapon.isBow && weapon.isUnarmed) ? attrs.dex : attrs.str;
  let weaponPower = (eqWeaponPower > 0 ? eqWeaponPower : 15) + mainStat * 2.25 + attrs.skl * 0.6;
  if (hasP('knight_grit')) {
    weaponPower += attrs.end * 0.5;
  }
  if (hasP('paladin_might')) {
    weaponPower += armor * 0.2;
  }
  // Battlemage Elemental Weapon enchants strengthen weapon attacks using Spell Power!
  if (hasS('flame_weapon') || hasS('arctic_weapon') || hasS('thundering_weapon')) {
    weaponPower += spellPower * 0.65;
  }

  // Attack Speed (Ninja Flurry +10%, Barbarian Frenzy +40%!)
  const attackSpeed = Math.min(
    3.0,
    Math.max(
      0.5,
      1.0 +
        attrs.dex * 0.005 +
        eqAtkSpeed +
        (hasP('ninja_flurry') ? 0.1 : 0) +
        (hasS('frenzy') ? 0.4 : 0)
    )
  );

  // Separate Physical Crit & Spell Crit
  let physCritChance = 0.06 + attrs.skl * 0.0075 + attrs.dex * 0.0035 + eqPhysCrit;
  if (hasP('rogue_lethal_edge') && weapon.hasSwordOrDagger) {
    physCritChance += 0.1;
  }
  if (hasP('paladin_punishment') && (weapon.isUnarmed || weapon.isBlunt)) {
    physCritChance += 0.1;
  }
  if (hasP('barbarian_slaughter') && weapon.isAxe) {
    physCritChance += 0.1;
  }
  if (hasS('flame_weapon')) {
    physCritChance += 0.1;
  }

  let spellCritChance = 0.06 + attrs.skl * 0.0065 + attrs.int * 0.003 + eqSpellCrit;
  if (hasP('wizard_wild_magic')) {
    spellCritChance += 0.1;
  }

  if (inVictoryBanner) {
    physCritChance += 0.5;
    spellCritChance += 0.5;
  }
  physCritChance = Math.min(0.95, physCritChance);
  spellCritChance = Math.min(0.95, spellCritChance);

  // Separate Physical Crit Damage (Ninja Lethality +50%) & Spell Crit Damage (Battlemage Arcane Potency +50%)!
  const lethalityPhysBonus = hasP('ninja_lethality') ? 0.5 : 0;
  const arcanePotencySpellBonus = hasP('battlemage_arcane_potency') ? 0.5 : 0;
  const physCritDamage = Math.min(5.0, 1.6 + attrs.skl * 0.012 + eqPhysCritDmg + lethalityPhysBonus);
  const spellCritDamage = Math.min(
    5.0,
    1.55 + attrs.skl * 0.01 + attrs.int * 0.005 + eqSpellCritDmg + arcanePotencySpellBonus
  );

  // Armor Pen & Lifesteal (Paladin Aura of Light +25%, Witch Life Leech +5%!)
  const armorPen = Math.min(0.75, attrs.skl * 0.003 + eqArmorPen);
  const lifesteal = Math.min(
    0.85,
    eqLifesteal + (hasS('aura_of_light') ? 0.25 : 0) + (hasP('witch_life_leech') ? 0.05 : 0)
  );

  // Dodge Chance (Monk Evasion +10%, Ninja Smoke Bomb +30%, Monk Empty Body = 100%!)
  let dodgeChance = 0.04 + attrs.dex * 0.005 + eqDodge;
  if (hasS('sneak_dodge')) dodgeChance += 0.2;
  if (hasP('monk_evasion')) dodgeChance += 0.1;
  if (inSmokeBomb) dodgeChance += 0.3;
  dodgeChance = hasS('empty_body') ? 1.0 : Math.min(0.8, dodgeChance);

  // Move Speed (Rogue Pursuit +20%, Barbarian Adrenaline Rush +25%, Monk Spirit Trance +25%!)
  let moveSpeed = 6.0 * (1 + eqMovePct);
  if (hasP('rogue_pursuit')) moveSpeed *= 1.2;
  if (hasS('adrenaline_rush')) moveSpeed *= 1.25;
  if (hasS('spirit_trance')) moveSpeed *= 1.25;

  // Cooldown Speed & Instant Cooldown Reset Chance (Battlemage Time Warp +5%!)
  let cooldownSpeedMult = 1.0 + attrs.skl * 0.003 + eqCdSpeed;
  if (hasP('wizard_student_of_mind')) {
    cooldownSpeedMult += 0.15;
  }
  if (hasS('frenzy')) {
    cooldownSpeedMult += 0.35;
  }
  const instantCooldownChance = Math.min(
    0.55,
    eqInstantCd + (hasP('battlemage_time_warp') ? 0.05 : 0)
  );

  // Economy multipliers (Bard Lucky +25% Gold, Quick Study +10% XP!)
  const goldFindMult = 1.0 + attrs.cha * 0.008 + eqGoldFind + (hasP('bard_lucky') ? 0.25 : 0);
  const xpGainMult = 1.0 + eqXpGain + (hasP('bard_quick_study') ? 0.1 : 0);

  // Conditional & category multipliers
  const bladedDmgMult = hasP('knight_armsman') && weapon.isBladed ? 1.1 : 1.0;
  const bluntOrUnarmedDmgMult =
    hasP('monk_thundering_blows') && (weapon.isBlunt || weapon.isUnarmed) ? 1.1 : 1.0;
  const elementalDmgMult = hasP('wizard_elementalist') ? 1.1 : 1.0;
  const holyDmgMult = hasP('paladin_devout') ? 1.1 : 1.0;
  const darkDmgMult = hasP('witch_dark_arts') ? 1.1 : 1.0;
  const aoeDmgMult = hasP('wizard_mass_destruction') ? 1.1 : 1.0;
  const vsDotDmgMult = hasP('rogue_twist_the_blade') ? 1.1 : 1.0;
  const vsCcDmgMult = hasP('rogue_coup_de_grace') ? 1.2 : 1.0;
  const vsBeastDmgMult = hasP('ranger_huntsman') ? 1.15 : 1.0;
  const vsUndeadDmgMult = hasP('necromancer_cursed_knowledge') ? 1.15 : 1.0;

  let allDamageMult = 1.0;
  if (hasS('power_infusion')) allDamageMult *= 1.5;
  if (hasS('retribution_buff')) allDamageMult *= 1.2;
  if (hasS('aegis_break_buff')) allDamageMult *= 1.2;
  if (hasS('song_of_war')) allDamageMult *= 1.15;
  if (hasS('enrage')) allDamageMult *= 1.4;
  if (hasP('barbarian_death_wish')) {
    const missing = Math.max(0, Math.min(1, 1 - hpRatio));
    allDamageMult *= 1 + missing * 0.3;
  }
  if (hasP('monk_dragon_style') && weapon.armorWeight === 'light') {
    allDamageMult *= 1.05;
  }

  const companionStatMult = hasP('ranger_leader') ? 1.5 : 1.0;
  const companionHpMult =
    (hasP('ranger_leader') ? 1.5 : 1.0) * (hasP('necromancer_army_of_doom') ? 1.5 : 1.0);
  const companionDurationMult = hasP('necromancer_army_of_doom') ? 1.5 : 1.0;
  const dotCritChance = hasP('necromancer_withering') ? 0.1 : 0;
  const buffDurationMult = hasP('bard_favored_soul') ? 1.25 : 1.0;
  const enemyDebuffBonusSec = hasP('witch_lasting_affliction') ? 2.0 : 0;
  const reqDiscountMult = hasP('bard_generalist') ? 0.7 : 1.0;
  const elementalResistBonus = hasP('battlemage_elemental_warding') ? 0.25 : 0;
  const darkResistBonus = hasP('witch_toxic_affinity') ? 0.25 : 0;
  const holyUnholyResistBonus = hasP('necromancer_tainted_blood') ? 0.25 : 0;
  const charmedDmgMult = hasP('bard_sly_wink') ? 1.5 : 1.0;

  const debuffDurationMult = hasP('knight_grit') ? 0.5 : 1.0;
  let damageTakenMult = hasS('shield_wall') ? 0.5 : 1.0;
  if (hasS('song_of_war')) damageTakenMult *= 0.85;
  if (hasS('enrage')) damageTakenMult *= 1.4;

  return {
    attrs,
    maxHp,
    hpRegen,
    weaponPower,
    spellPower,
    armor,
    magicResist,
    attackSpeed,
    physCritChance,
    spellCritChance,
    physCritDamage,
    spellCritDamage,
    armorPen,
    dodgeChance,
    lifesteal,
    moveSpeed,
    cooldownSpeedMult,
    instantCooldownChance,
    goldFindMult,
    xpGainMult,
    bladedDmgMult,
    bluntOrUnarmedDmgMult,
    elementalDmgMult,
    holyDmgMult,
    darkDmgMult,
    aoeDmgMult,
    vsDotDmgMult,
    vsCcDmgMult,
    vsBeastDmgMult,
    vsUndeadDmgMult,
    allDamageMult,
    companionStatMult,
    companionHpMult,
    companionDurationMult,
    dotCritChance,
    buffDurationMult,
    enemyDebuffBonusSec,
    reqDiscountMult,
    elementalResistBonus,
    darkResistBonus,
    holyUnholyResistBonus,
    charmedDmgMult,
    debuffDurationMult,
    damageTakenMult,
    inVictoryBanner,
    inSmokeBomb,
  };
}
