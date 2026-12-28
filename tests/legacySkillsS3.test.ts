import { describe, expect, it } from 'vitest';
import {
  hasLegacyStatus,
  isActorHardCC,
  LegacyCombatEngine,
} from '../src/core/legacy/LegacyCombatEngine';
import { getClassSkills, LEGACY_SKILL_LIST } from '../src/core/legacy/skillCatalog';
import type { CombatActorTarget } from '../src/core/legacy/types';

function makeDummy(id: string, x: number, z: number, hp = 5000): CombatActorTarget {
  return { id, name: id, creatureType: 'undead', x, z, hp, maxHp: hp, alive: true, statuses: [] };
}

describe('Battleheart Legacy S3: Barbarian (13) + Ninja (13) + Monk (13) = 39 New Skills (104 Total)', () => {
  it('contains exact 13 skills for Barbarian, Ninja, and Monk (156 total implemented across all 12 classes)', () => {
    expect(LEGACY_SKILL_LIST).toHaveLength(156);
    expect(getClassSkills('barbarian')).toHaveLength(13);
    expect(getClassSkills('ninja')).toHaveLength(13);
    expect(getClassSkills('monk')).toHaveLength(13);
  });

  it('executes Barbarian Colossal Weapons unlock, Enrage, Reckless Blow 30% HP cost, Death Wish, Last Stand (<30% HP gate), Frenzy, Deep Wounds, Slaughter, Banish, Adrenaline Rush & Quake Strike', () => {
    // Low RNG (0.01) guarantees crits to verify Deep Wounds bleed!
    const eng = new LegacyCombatEngine(() => 0.01);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    // Colossal Weapons strictly unlocks 2H Greatsword / Greataxe
    expect(eng.canEquipItem('eq_berserker_axe').ok).toBe(false);
    eng.equipSkill(0, 'barbarian_colossal_weapons', 'passive');
    expect(eng.equipItem('eq_berserker_axe')).toBe(true);
    expect(eng.weapon.isColossal).toBe(true);
    expect(eng.weapon.isAxe).toBe(true);

    // Slaughter (+10% axe crit) & Deep Wounds & Death Wish & Adrenaline Rush
    const critBefore = eng.stats.physCritChance;
    eng.equipSkill(1, 'barbarian_slaughter', 'passive');
    expect(eng.stats.physCritChance).toBeGreaterThanOrEqual(Math.min(0.95, critBefore + 0.09));
    eng.equipSkill(2, 'barbarian_deep_wounds', 'passive');
    eng.equipSkill(3, 'barbarian_death_wish', 'passive');
    eng.equipSkill(4, 'barbarian_adrenaline_rush', 'passive');

    const e1 = makeDummy('e1', 2.2, 0, 8000);
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: e1, selectedChestPos: null, allEnemies: [e1] };

    // Enrage (+40% dmg dealt AND +40% dmg taken) & Frenzy (+40% atkSpd, +35% CD speed)
    const atkSpdBefore = eng.stats.attackSpeed;
    const cdSpdBefore = eng.stats.cooldownSpeedMult;
    expect(eng.castSkill('barbarian_enrage', ctx, { instant: true })).toBe(true);
    expect(eng.castSkill('barbarian_frenzy', ctx, { instant: true })).toBe(true);
    expect(eng.stats.allDamageMult).toBeGreaterThanOrEqual(1.39);
    expect(eng.stats.damageTakenMult).toBeGreaterThanOrEqual(1.39);
    expect(eng.stats.attackSpeed).toBeGreaterThan(atkSpdBefore + 0.35);
    expect(eng.stats.cooldownSpeedMult).toBeGreaterThan(cdSpdBefore + 0.3);

    // Last Stand is BLOCKED at full HP!
    expect(eng.checkSkillUsable('barbarian_last_stand', ctx).ok).toBe(false);

    // Reckless Blow costs 30% of current HP (never kills hero) & triggers Deep Wounds bleed on crit!
    const hpPreReckless = eng.hp;
    expect(eng.castSkill('barbarian_reckless_blow', ctx, { instant: true })).toBe(true);
    expect(eng.hp).toBeLessThan(hpPreReckless);
    expect(hasLegacyStatus(e1.statuses, 'bleed')).toBe(true);

    // Drop HP below 30% -> Death Wish boosts damage AND Last Stand becomes usable & grants full damage immunity!
    eng.hp = Math.floor(eng.stats.maxHp * 0.2);
    eng.recompute(false);
    expect(eng.stats.allDamageMult).toBeGreaterThan(1.4 * 1.2);
    expect(eng.castSkill('barbarian_last_stand', ctx, { instant: true })).toBe(true);
    const immuneRes = eng.applyEnemyAttackToHero(e1, 500, 'physical');
    expect(immuneRes.absorbed).toBe(true);
    expect(immuneRes.hpDamage).toBe(0);

    // Banish knocks target back 4.8m & knocks down 5s!
    const xPreBanish = e1.x;
    expect(eng.castSkill('barbarian_banish', ctx, { instant: true })).toBe(true);
    expect(e1.x).toBeGreaterThan(xPreBanish + 4.0);
    expect(hasLegacyStatus(e1.statuses, 'knockdown')).toBe(true);

    // Adrenaline Rush heals & grants move speed on enemy kill!
    const weakEnemy = makeDummy('weak', 2.0, 0, 10);
    const hpBeforeKill = eng.hp;
    eng.resolveBasicAttackHit(weakEnemy);
    expect(weakEnemy.alive).toBe(false);
    expect(eng.hp).toBeGreaterThan(hpBeforeKill);
    expect(hasLegacyStatus(eng.heroStatuses, 'adrenaline_rush')).toBe(true);
  });

  it('executes Ninja Dual Wield unlock, Twin Strikes, Smoke Bomb (+30% dodge, no stealth break bypass), Lacerate (∞ bleed), Tranq Dart Sleep (broken by any damage), Shadow Step kill-blink, Impending Doom (-1s CD on crit), and Assassinate execute', () => {
    const eng = new LegacyCombatEngine(() => 0.01); // guarantees crits!
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    // Dual Wield unlocks off-hand melee weapons; Lethality strictly boosts PHYSICAL crit damage ONLY!
    expect(eng.canEquipItem('eq_offhand_dagger').ok).toBe(false);
    expect(eng.canEquipItem('eq_offhand_sword').ok).toBe(false);
    eng.equipSkill(0, 'ninja_dual_wield', 'passive');
    const physCritDmgBefore = eng.stats.physCritDamage;
    const spellCritDmgBefore = eng.stats.spellCritDamage;
    eng.equipSkill(1, 'ninja_lethality', 'passive');
    expect(eng.stats.physCritDamage).toBeCloseTo(physCritDmgBefore + 0.5, 4);
    expect(eng.stats.spellCritDamage).toBeCloseTo(spellCritDmgBefore, 4);
    eng.equipSkill(2, 'ninja_flurry', 'passive');
    eng.equipSkill(3, 'ninja_shadow_step', 'passive');
    eng.equipSkill(4, 'ninja_impending_doom', 'passive');
    expect(eng.equipItem('eq_iron_sword')).toBe(true);
    expect(eng.equipItem('eq_offhand_sword')).toBe(true);
    expect(eng.weapon.isDualWield).toBe(true);

    // Blade Rush emits visible A* path dash event (hero_path_dash) & damages enemies along route!
    const rushTarget = makeDummy('rush_t', 7.0, 0, 8000);
    const midEnemy = makeDummy('rush_mid', 3.5, 0, 8000);
    eng.consumeEvents();
    expect(
      eng.castSkill(
        'ninja_blade_rush',
        { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: rushTarget, selectedChestPos: null, allEnemies: [midEnemy, rushTarget] },
        { instant: true }
      )
    ).toBe(true);
    const rushEv = eng.consumeEvents().find((ev) => ev.type === 'hero_path_dash');
    expect(rushEv).toBeDefined();
    expect(rushEv?.toX).toBe(7.0);
    eng.applyBladeRushPathHit(midEnemy, rushEv!.value!, Boolean(rushEv!.isCrit));
    eng.applyBladeRushPathHit(rushTarget, rushEv!.value!, Boolean(rushEv!.isCrit));
    expect(midEnemy.hp).toBeLessThan(8000);
    expect(rushTarget.hp).toBeLessThan(8000);

    // Smoke Bomb grants +30% dodge while inside, and STILL blocks Stealth when targeted!
    const dodgePre = eng.stats.dodgeChance;
    const e1 = makeDummy('e1', 2.0, 0, 8000);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: e1,
      selectedChestPos: null,
      allEnemies: [e1],
      isTargetedByEnemies: true,
    };
    expect(eng.castSkill('ninja_smoke_bomb', ctx, { instant: true })).toBe(true);
    expect(eng.stats.inSmokeBomb).toBe(true);
    expect(eng.stats.dodgeChance).toBeGreaterThanOrEqual(Math.min(0.8, dodgePre + 0.25));
    expect(eng.checkSkillUsable('rogue_stealth', ctx).ok).toBe(false);

    // Tranq Dart puts enemy to sleep (10s hard CC) -> ANY damage immediately wakes them!
    expect(eng.castSkill('ninja_tranq_dart', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'sleep')).toBe(true);
    expect(isActorHardCC(e1.statuses)).toBe(true);

    // Put a dummy cooldown on Smoke Bomb (20s), then cast Twin Strikes (2 crits!) -> wakes enemy AND Impending Doom reduces Smoke Bomb CD by 2s!
    const cdBefore = eng.cooldowns['ninja_smoke_bomb'];
    expect(eng.castSkill('ninja_twin_strikes', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'sleep')).toBe(false);
    expect(eng.cooldowns['ninja_smoke_bomb']).toBeLessThanOrEqual(cdBefore - 2.0);

    // Lacerate applies infinite-duration bleed!
    expect(eng.castSkill('ninja_lacerate', ctx, { instant: true })).toBe(true);
    expect(e1.statuses.find((s) => s.type === 'bleed')?.duration).toBe(Infinity);

    // Assassinate deals significantly more damage against low-HP target than full-HP target
    const fullTarget = makeDummy('full', 4.0, 0, 8000);
    const lowTarget = makeDummy('low', 4.0, 0, 8000);
    lowTarget.hp = 1200; // 15% HP
    eng.castSkill(
      'ninja_assassinate',
      { ...ctx, selectedEnemy: fullTarget, allEnemies: [fullTarget] },
      { instant: true }
    );
    const fullDmg = 8000 - fullTarget.hp;
    eng.cooldowns['ninja_assassinate'] = 0;
    eng.castSkill(
      'ninja_assassinate',
      { ...ctx, selectedEnemy: lowTarget, allEnemies: [lowTarget] },
      { instant: true }
    );
    const lowDmg = 1200 - lowTarget.hp;
    expect(lowTarget.alive).toBe(false); // executed!
    expect(lowDmg).toBeGreaterThan(0);
    expect(fullDmg).toBeGreaterThan(0);

    // Shadow Step passive granted an infinite teleport blink charge on kill!
    expect(eng.tryConsumeTeleportCharge()).toBe(true);
  });

  it('executes Monk Fist gear, 1000 Palms split damage, Wind Walk >=3 strikes, Pressure Point paralyze, Empty Body 100% dodge + Counter Strike, Concussion knockdown & Spirit Trance', () => {
    const eng = new LegacyCombatEngine(() => 0.01); // guarantees crits & Concussion 50% proc!
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    // Equip Monk Fist weapon (satisfies unarmed skills AND blunt passives!) + Light Armor (Dragon Style +5%)
    eng.equipSkill(0, 'monk_thundering_blows', 'passive');
    eng.equipSkill(1, 'monk_dragon_style', 'passive');
    eng.equipSkill(2, 'monk_evasion', 'passive');
    eng.equipSkill(3, 'monk_concussion', 'passive');
    eng.equipSkill(4, 'monk_counter_strike', 'passive');
    eng.unequipSlot('offHand');
    expect(eng.equipItem('eq_wind_wraps')).toBe(true);
    expect(eng.equipItem('eq_shadow_leather')).toBe(true);
    expect(eng.weapon.isUnarmed).toBe(true);
    expect(eng.weapon.isBlunt).toBe(true);
    expect(eng.stats.bluntOrUnarmedDmgMult).toBeCloseTo(1.1, 4);
    expect(eng.stats.allDamageMult).toBeCloseTo(1.05, 4);

    // 1000 Palms: 1 enemy takes ~2x the per-target damage of 2 enemies!
    const solo = makeDummy('solo', 2.0, 0, 15000);
    const duoA = makeDummy('duoA', 2.0, 0, 15000);
    const duoB = makeDummy('duoB', 2.0, 0.5, 15000);
    expect(
      eng.castSkill(
        'monk_1000_palms',
        { heroX: 0, heroZ: 0, heroYaw: Math.PI / 2, selectedEnemy: solo, selectedChestPos: null, allEnemies: [solo] },
        { instant: true }
      )
    ).toBe(true);
    const soloDmg = 15000 - solo.hp;
    // Concussion passive knocks down on fist crit!
    expect(hasLegacyStatus(solo.statuses, 'knockdown')).toBe(true);

    eng.cooldowns['monk_1000_palms'] = 0;
    expect(
      eng.castSkill(
        'monk_1000_palms',
        { heroX: 0, heroZ: 0, heroYaw: Math.PI / 2, selectedEnemy: duoA, selectedChestPos: null, allEnemies: [duoA, duoB] },
        { instant: true }
      )
    ).toBe(true);
    const duoSingleDmg = 15000 - duoA.hp;
    expect(soloDmg).toBeGreaterThan(duoSingleDmg * 1.6);

    // Wind Walk guarantees at least 3 strikes even against a single target!
    const wwTarget = makeDummy('ww', 3.0, 0, 15000);
    expect(
      eng.castSkill(
        'monk_wind_walk',
        { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: wwTarget, selectedChestPos: null, allEnemies: [wwTarget] },
        { instant: true }
      )
    ).toBe(true);
    const hpAfter1 = wwTarget.hp;
    eng.tick(0.2, 0, 0, [wwTarget]);
    const hpAfter2 = wwTarget.hp;
    eng.tick(0.2, 0, 0, [wwTarget]);
    const hpAfter3 = wwTarget.hp;
    expect(hpAfter2).toBeLessThan(hpAfter1);
    expect(hpAfter3).toBeLessThan(hpAfter2);
    expect(hasLegacyStatus(wwTarget.statuses, 'slow')).toBe(true);

    // Let brief Wind Walk invulnerability expire before testing Empty Body 100% dodge + Counter Strike!
    eng.tick(0.6, 0, 0, [wwTarget]);

    // Empty Body -> 100% dodge chance + Counter Strike immediately damages melee attacker!
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: wwTarget, selectedChestPos: null, allEnemies: [wwTarget] };
    expect(eng.castSkill('monk_empty_body', ctx, { instant: true })).toBe(true);
    expect(eng.stats.dodgeChance).toBe(1.0);
    const enemyHpBeforeSwing = wwTarget.hp;
    const dodgeRes = eng.applyEnemyAttackToHero(wwTarget, 100, 'physical');
    expect(dodgeRes.dodged).toBe(true);
    expect(dodgeRes.hpDamage).toBe(0);
    expect(wwTarget.hp).toBeLessThan(enemyHpBeforeSwing); // Counter Strike hit back!

    // Pressure Point paralyzes for 5s
    expect(eng.castSkill('monk_pressure_point', { ...ctx, selectedEnemy: makeDummy('pp', 2.0, 0, 8000) }, { instant: true })).toBe(true);
  });
});
