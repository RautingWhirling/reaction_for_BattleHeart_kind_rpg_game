import { describe, expect, it } from 'vitest';
import { EQUIPMENT_BY_ID } from '../src/core/legacy/equipmentCatalog';
import {
  hasLegacyStatus,
  LegacyCombatEngine,
} from '../src/core/legacy/LegacyCombatEngine';
import { getClassSkills, LEGACY_SKILL_LIST } from '../src/core/legacy/skillCatalog';
import type { CombatActorTarget } from '../src/core/legacy/types';

function makeDummy(
  id: string,
  x: number,
  z: number,
  hp = 5000,
  creatureType: CombatActorTarget['creatureType'] = 'undead'
): CombatActorTarget {
  return { id, name: id, creatureType, x, z, hp, maxHp: hp, alive: true, statuses: [] };
}

describe('Battleheart Legacy S2: Paladin (13) + Ranger (13) = 26 New Skills (65 Total)', () => {
  it('contains exact 13 Paladin skills and 13 Ranger skills (156 total implemented across all 12 classes)', () => {
    expect(LEGACY_SKILL_LIST).toHaveLength(156);
    expect(getClassSkills('paladin')).toHaveLength(13);
    expect(getClassSkills('ranger')).toHaveLength(13);
    // 2H crossbow removed per strict original Battleheart Legacy design
    expect(EQUIPMENT_BY_ID['eq_hunter_crossbow']).toBeUndefined();
    expect(EQUIPMENT_BY_ID['eq_hunter_bow']?.slot).toBe('offHand');
    expect(EQUIPMENT_BY_ID['eq_iron_mace']?.category).toBe('blunt_1h');
    expect(EQUIPMENT_BY_ID['eq_iron_mace']?.rarity).toBe('common');
  });

  it('enforces Archery off-hand bow unlock, Melee+Bow hybrid coexistence, and blunt mace Punishment crit', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    // Off-hand bow blocked until Ranger passive Archery is equipped
    expect(eng.canEquipItem('eq_hunter_bow').ok).toBe(false);
    eng.equipSkill(0, 'ranger_archery', 'passive');
    expect(eng.equipItem('eq_hunter_bow')).toBe(true);
    expect(eng.equippedGear.mainHand).toBe('eq_iron_sword');
    expect(eng.equippedGear.offHand).toBe('eq_hunter_bow');
    expect(eng.weapon.isMelee).toBe(true);
    expect(eng.weapon.isBow).toBe(true);

    // Can cast BOTH melee skills AND bow skills with Sword + Off-hand Bow!
    const far = makeDummy('e1', 7, 0);
    const near = makeDummy('e2', 2.0, 0);
    const ctxNear = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: near, selectedChestPos: null, allEnemies: [near, far] };
    const ctxFar = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: far, selectedChestPos: null, allEnemies: [near, far] };
    expect(eng.checkSkillUsable('paladin_divine_hammer', ctxNear).ok).toBe(true);
    expect(eng.checkSkillUsable('ranger_aimed_shot', ctxFar).ok).toBe(true);

    // Unequipping Archery automatically returns Bow to bag
    eng.equipSkill(0, null, 'passive');
    expect(eng.equippedGear.offHand).toBeNull();

    // White blunt Iron War Mace is NON-bladed (does not trigger Armsman) and triggers Paladin Punishment (+10% crit)
    eng.equipItem('eq_iron_mace');
    expect(eng.weapon.isBlunt).toBe(true);
    expect(eng.weapon.isBladed).toBe(false);
    const critBefore = eng.stats.physCritChance;
    eng.equipSkill(1, 'paladin_punishment', 'passive');
    expect(eng.stats.physCritChance).toBeCloseTo(critBefore + 0.1, 4);
  });

  it('executes Paladin Stalwart, Might, Wrath unlimited holy chain, Cleanse, Holy Word + Word of Retribution, and delayed Radiance', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    const hpBefore = eng.stats.maxHp;
    const wpBefore = eng.stats.weaponPower;
    eng.equipSkill(1, 'paladin_stalwart', 'passive');
    eng.equipSkill(2, 'paladin_might', 'passive');
    eng.equipSkill(3, 'paladin_word_of_retribution', 'passive');
    eng.equipSkill(4, 'paladin_devout', 'passive');

    expect(eng.stats.maxHp).toBeGreaterThan(Math.round(hpBefore * 1.13));
    expect(eng.stats.weaponPower).toBeCloseTo(wpBefore + eng.stats.armor * 0.2, 1);
    expect(eng.stats.holyDmgMult).toBeCloseTo(1.1, 4);

    // Wrath: chains HOLY lightning to ALL 6 nearby enemies within 5.5m (NO target cap!)
    const e0 = makeDummy('e0', 2, 0, 5000);
    const extras = [1, 2, 3, 4, 5, 6].map((n) => makeDummy(`e${n}`, 3 + (n % 3), (n - 3) * 0.8, 5000));
    const all = [e0, ...extras];
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: e0, selectedChestPos: null, allEnemies: all };

    expect(eng.castSkill('paladin_wrath', ctx, { instant: true })).toBe(true);
    eng.resolveBasicAttackHit(e0, { isBowShot: false, allEnemies: all });
    for (const ex of extras) {
      expect(ex.hp).toBeLessThan(5000);
    }

    // Cleanse removes hero debuffs
    eng.applyStatusToHero({ type: 'poison', name: '毒', duration: 10, maxStacks: 1, isDebuff: true });
    expect(hasLegacyStatus(eng.heroStatuses, 'poison')).toBe(true);
    expect(eng.castSkill('paladin_cleanse', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(eng.heroStatuses, 'poison')).toBe(false);

    // Natural HP regen does NOT trigger Word of Retribution; Holy Word DOES!
    eng.hp = Math.floor(eng.stats.maxHp * 0.5);
    eng.tick(1.0, 0, 0, all);
    expect(hasLegacyStatus(eng.heroStatuses, 'retribution_buff')).toBe(false);
    const hpPreHeal = eng.hp;
    expect(eng.castSkill('paladin_holy_word', ctx, { instant: true })).toBe(true);
    expect(eng.hp).toBeGreaterThan(hpPreHeal);
    expect(hasLegacyStatus(eng.heroStatuses, 'retribution_buff')).toBe(true);
    expect(eng.stats.allDamageMult).toBeCloseTo(1.2, 4);

    // Radiance: 0.45s cast windup -> 0.6s delayed golden gathering burst -> damages & knocks down 2.5s!
    expect(eng.castSkill('paladin_radiance', ctx)).toBe(true);
    expect(eng.activeCast?.skillId).toBe('paladin_radiance');
    eng.tick(0.5, 0, 0, all); // windup finishes -> creates 0.6s pending impact
    expect(eng.pendingImpacts.some((p) => p.kind === 'radiance')).toBe(true);
    const hpPreRad = e0.hp;
    eng.tick(0.65, 0, 0, all); // bursts!
    expect(e0.hp).toBeLessThan(hpPreRad);
    expect(hasLegacyStatus(e0.statuses, 'knockdown')).toBe(true);
  });

  it('executes Ranger Aimed Shot distance scaling, Summon Pet + Leader, Bear Trap root, 1000 Cuts, Mortal Wounds, Huntsman, Premeditate 0 CD, and Apollo Strike knockback', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    eng.equipSkill(0, 'ranger_archery', 'passive');
    eng.equipSkill(1, 'ranger_mortal_wounds', 'passive');
    eng.equipSkill(2, 'ranger_huntsman', 'passive');
    eng.equipSkill(3, 'ranger_thousand_cuts', 'passive');
    eng.equipItem('eq_hunter_bow');

    // Aimed Shot: further target takes strictly more damage!
    const closeE = makeDummy('close', 2.0, 0, 5000);
    const farE = makeDummy('far', 10.5, 0, 5000);
    eng.castSkill(
      'ranger_aimed_shot',
      { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: closeE, selectedChestPos: null, allEnemies: [closeE] },
      { instant: true }
    );
    eng.cooldowns['ranger_aimed_shot'] = 0;
    eng.castSkill(
      'ranger_aimed_shot',
      { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: farE, selectedChestPos: null, allEnemies: [farE] },
      { instant: true }
    );
    expect(5000 - farE.hp).toBeGreaterThan((5000 - closeE.hp) * 1.5);

    // Mortal Wounds (-30% enemy healing) & Huntsman (+15% vs beasts)
    expect(hasLegacyStatus(farE.statuses, 'mortal_wounds')).toBe(true);
    expect(eng.healEnemy(farE, 100)).toBe(70);
    const beast = makeDummy('wolf_foe', 6, 0, 5000, 'beast');
    const undead = makeDummy('skel_foe', 6, 0, 5000, 'undead');
    const rBeast = eng.resolveBasicAttackHit(beast, { isBowShot: true });
    const rUndead = eng.resolveBasicAttackHit(undead, { isBowShot: true });
    expect(rBeast.damage).toBeGreaterThan(rUndead.damage);

    // Death by 1000 Cuts stacks indefinitely on bow shots
    eng.resolveBasicAttackHit(undead, { isBowShot: true });
    eng.resolveBasicAttackHit(undead, { isBowShot: true });
    const cuts = undead.statuses.find((s) => s.type === 'thousand_cuts');
    expect(cuts?.stacks).toBe(3);

    // Summon Pet + Leader (+50% Wolf HP & ATK) + re-cast heals Wolf + STRICT target-following aggro!
    const baseCtx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: undead, selectedChestPos: null, allEnemies: [undead] };
    expect(eng.castSkill('ranger_summon_pet', baseCtx, { instant: true })).toBe(true);
    expect(eng.companion?.alive).toBe(true);
    const wolfBaseHp = eng.companion!.maxHp;
    const wolfBaseAtk = eng.companion!.attackDamage;
    eng.equipSkill(4, 'ranger_leader', 'passive');
    expect(eng.companion!.maxHp).toBeGreaterThan(Math.round(wolfBaseHp * 1.45));
    expect(eng.companion!.attackDamage).toBeGreaterThan(Math.round(wolfBaseAtk * 1.45));
    eng.companion!.hp = 10;
    eng.cooldowns['ranger_summon_pet'] = 0;
    expect(eng.castSkill('ranger_summon_pet', baseCtx, { instant: true })).toBe(true);
    expect(eng.companion!.hp).toBeGreaterThan(100);

    // Wolf MUST NOT chase or attack unselected enemies when preferredTargetId is null!
    const idleEnemy = makeDummy('unselected', 3.5, 0, 5000);
    for (let i = 0; i < 15; i++) {
      eng.tick(0.1, 0, 0, [idleEnemy], null);
    }
    expect(idleEnemy.hp).toBe(5000);
    expect(eng.companion!.attackSeq).toBe(0);
    expect(eng.companion!.animState).toBe('idle');

    // Once player selects `idleEnemy`, Wolf chases ('move') and bites ('attack', attackSeq > 0)!
    for (let i = 0; i < 20; i++) {
      eng.tick(0.1, 0, 0, [idleEnemy], idleEnemy.id);
    }
    expect(idleEnemy.hp).toBeLessThan(5000);
    expect(eng.companion!.attackSeq).toBeGreaterThan(0);

    // Bear Trap: max 1 trap, snaps when enemy walks onto it & roots 6s!
    expect(eng.castSkill('ranger_bear_trap', baseCtx, { instant: true })).toBe(true);
    expect(eng.groundZones.filter((z) => z.kind === 'bear_trap')).toHaveLength(1);
    const trap = eng.groundZones.find((z) => z.kind === 'bear_trap')!;
    const stepper = makeDummy('step', trap.x, trap.z, 5000);
    eng.tick(0.1, 0, 0, [stepper]);
    expect(eng.groundZones.filter((z) => z.kind === 'bear_trap')).toHaveLength(0);
    expect(hasLegacyStatus(stepper.statuses, 'root')).toBe(true);

    // Premeditate: infinite duration until next skill has 0s CD!
    expect(eng.castSkill('ranger_premeditate', baseCtx, { instant: true })).toBe(true);
    expect(eng.heroStatuses.find((s) => s.type === 'premeditate')?.duration).toBe(Infinity);
    const apolloTarget = makeDummy('ap1', 3.0, 0, 5000);
    expect(
      eng.castSkill(
        'ranger_apollo_strike',
        { ...baseCtx, selectedEnemy: apolloTarget, allEnemies: [apolloTarget] },
        { instant: true }
      )
    ).toBe(true);
    expect(eng.cooldowns['ranger_apollo_strike']).toBe(0); // 0 CD from Premeditate!
    expect(apolloTarget.x).toBeGreaterThan(7.0); // Knocked back 4.5m!
    expect(hasLegacyStatus(apolloTarget.statuses, 'knockdown')).toBe(true);
  });
});
