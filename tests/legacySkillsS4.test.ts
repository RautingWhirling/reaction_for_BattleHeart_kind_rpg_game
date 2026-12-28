import { describe, expect, it } from 'vitest';
import {
  addEnemyThreat,
  hasLegacyStatus,
  isActorHardCC,
  LegacyCombatEngine,
  MAX_SUMMON_SLOTS,
  selectEnemyAggroTarget,
} from '../src/core/legacy/LegacyCombatEngine';
import { computeAvoidanceDirection } from '../src/core/navigation/steering';
import {
  getClassSkills,
  LEGACY_CLASSES,
  LEGACY_SKILL_LIST,
  LEGACY_SKILLS_BY_ID,
} from '../src/core/legacy/skillCatalog';
import type { CombatActorTarget } from '../src/core/legacy/types';

function makeDummy(
  id: string,
  x: number,
  z: number,
  hp = 5000,
  opts?: { creatureType?: CombatActorTarget['creatureType']; isBoss?: boolean }
): CombatActorTarget {
  return {
    id,
    name: id,
    creatureType: opts?.creatureType ?? 'undead',
    isBoss: opts?.isBoss ?? false,
    x,
    z,
    hp,
    maxHp: hp,
    alive: true,
    statuses: [],
  };
}

describe('Battleheart Legacy S4: Final 4 Classes (52 Skills -> 156/156 Complete!) & 5-Slot Summon System', () => {
  it('completes all 12 classes x 13 skills = 156 skills, marks all ready, and applies user overrides (18m Blade Rush, 0s weapon toggles, 0.1s Blood Magic, 元素打击)', () => {
    expect(LEGACY_SKILL_LIST).toHaveLength(156);
    for (const cls of Object.values(LEGACY_CLASSES)) {
      expect(cls.ready).toBe(true);
      const list = getClassSkills(cls.id);
      expect(list).toHaveLength(13);
      expect(list.filter((s) => s.kind === 'active')).toHaveLength(8);
      expect(list.filter((s) => s.kind === 'passive')).toHaveLength(5);
    }

    // Explicit user overrides verification:
    expect(LEGACY_SKILLS_BY_ID['ninja_blade_rush'].range).toBe(18.0);
    expect(LEGACY_SKILLS_BY_ID['battlemage_flame_weapon'].castTime).toBe(0);
    expect(LEGACY_SKILLS_BY_ID['battlemage_arctic_weapon'].castTime).toBe(0);
    expect(LEGACY_SKILLS_BY_ID['battlemage_thundering_weapon'].castTime).toBe(0);
    expect(LEGACY_SKILLS_BY_ID['battlemage_flame_weapon'].cooldown).toBe(15);
    expect(LEGACY_SKILLS_BY_ID['battlemage_arctic_weapon'].cooldown).toBe(15);
    expect(LEGACY_SKILLS_BY_ID['battlemage_thundering_weapon'].cooldown).toBe(15);
    expect(LEGACY_SKILLS_BY_ID['battlemage_mana_strike'].name).toBe('元素打击');
    expect(LEGACY_SKILLS_BY_ID['witch_blood_magic'].castTime).toBe(0.1);
  });

  it('executes Battlemage 0-windup mutually-exclusive elemental weapons, Mana Strike CD reset, Ghost Hand, Backlash, Silence, Aegis shield + break buff, Spell Eater, Arcane Potency, Time Warp, Elemental Warding & Twin Disciplines', () => {
    const eng = new LegacyCombatEngine(() => 0.05); // low rng triggers Spell Eater (20%) & Twin Disciplines (10%)!
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    eng.applyWeaponPreset('sword_shield', true);

    const e1 = makeDummy('e1', 2.4, 0, 50000);
    const e2 = makeDummy('e2', 4.5, 0, 50000);
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: e1, selectedChestPos: null, allEnemies: [e1, e2] };

    // Mana Strike is BLOCKED until an elemental weapon enchant is active!
    expect(eng.checkSkillUsable('battlemage_mana_strike', ctx).ok).toBe(false);

    // Flame Weapon fires IMMEDIATELY with ZERO cast windup (even without { instant: true })!
    expect(eng.castSkill('battlemage_flame_weapon', ctx)).toBe(true);
    expect(eng.activeCast).toBeNull();
    expect(hasLegacyStatus(eng.heroStatuses, 'flame_weapon')).toBe(true);

    // Cast 元素打击 (Mana Strike) -> enters cooldown, deals flame AoE + Burn!
    expect(eng.castSkill('battlemage_mana_strike', ctx, { instant: true })).toBe(true);
    expect(eng.cooldowns['battlemage_mana_strike']).toBeGreaterThan(0);
    expect(hasLegacyStatus(e1.statuses, 'burn')).toBe(true);
    expect(e2.hp).toBeLessThan(50000);

    // Switching to Arctic Weapon is 0-windup, clears Flame Weapon (mutually exclusive), and RESETS Mana Strike CD to 0!
    expect(eng.castSkill('battlemage_arctic_weapon', ctx)).toBe(true);
    expect(eng.activeCast).toBeNull();
    expect(hasLegacyStatus(eng.heroStatuses, 'flame_weapon')).toBe(false);
    expect(hasLegacyStatus(eng.heroStatuses, 'arctic_weapon')).toBe(true);
    expect(eng.cooldowns['battlemage_mana_strike']).toBe(0);

    // Arctic Mana Strike applies heavy vile_slow; Thundering switch resets CD again and applies stun!
    expect(eng.castSkill('battlemage_mana_strike', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'vile_slow')).toBe(true);
    expect(eng.castSkill('battlemage_thundering_weapon', ctx)).toBe(true);
    expect(eng.cooldowns['battlemage_mana_strike']).toBe(0);
    expect(eng.castSkill('battlemage_mana_strike', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'paralyze')).toBe(true);

    // Ghost Hand pulls distant enemy into melee + stuns 1.5s!
    const far = makeDummy('far', 9.0, 0, 5000);
    expect(
      eng.castSkill(
        'battlemage_ghost_hand',
        { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: far, selectedChestPos: null, allEnemies: [far] },
        { instant: true }
      )
    ).toBe(true);
    expect(Math.hypot(far.x, far.z)).toBeLessThan(2.0);
    expect(hasLegacyStatus(far.statuses, 'paralyze')).toBe(true);

    // Backlash: strictly requires >= 1 debuff on Hero!
    expect(eng.checkSkillUsable('battlemage_backlash', ctx).ok).toBe(false);
    eng.applyStatusToHero({ type: 'poison', name: '毒', duration: 8, maxStacks: 1, isDebuff: true });
    expect(eng.castSkill('battlemage_backlash', ctx, { instant: true })).toBe(true);
    expect(eng.heroStatuses.some((s) => s.isDebuff)).toBe(false);

    // Silence silences enemies within 6m
    expect(eng.castSkill('battlemage_silence', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'silence')).toBe(true);

    // Passives: Arcane Potency (+50% spellCritDamage), Time Warp (+5% instantCooldownChance), Elemental Warding (25% DR)
    const spellCritDmg0 = eng.stats.spellCritDamage;
    const instantCd0 = eng.stats.instantCooldownChance;
    eng.equipSkill(0, 'battlemage_arcane_potency', 'passive');
    eng.equipSkill(1, 'battlemage_time_warp', 'passive');
    eng.equipSkill(2, 'battlemage_elemental_warding', 'passive');
    eng.equipSkill(3, 'battlemage_twin_disciplines', 'passive');
    expect(eng.stats.spellCritDamage).toBeCloseTo(spellCritDmg0 + 0.5, 4);
    expect(eng.stats.instantCooldownChance).toBeCloseTo(instantCd0 + 0.05, 4);
    expect(eng.stats.elementalResistBonus).toBeCloseTo(0.25, 4);

    // Twin Disciplines: physical hit grants guaranteed next spell crit!
    eng.resolveBasicAttackHit(e1, { allEnemies: [e1, e2] });
    expect(hasLegacyStatus(eng.heroStatuses, 'twin_spell_crit')).toBe(true);

    // Aegis: absorbs 5x spellPower, and breaking it grants +20% allDamageMult for 5s!
    // Use rng=0.99 so Hero does not dodge the incoming shield-breaking blow!
    const engAegis = new LegacyCombatEngine(() => 0.99);
    engAegis.setSandboxMode(true);
    engAegis.unlockAllReadySkills();
    expect(engAegis.castSkill('battlemage_aegis', ctx, { instant: true })).toBe(true);
    expect(engAegis.aegisShield).toBeGreaterThanOrEqual(Math.round(engAegis.stats.spellPower * 4.9));
    const dmgMultBeforeBreak = engAegis.stats.allDamageMult;
    engAegis.applyEnemyAttackToHero(e1, 99999, 'physical');
    expect(engAegis.aegisShield).toBe(0);
    expect(hasLegacyStatus(engAegis.heroStatuses, 'aegis_break_buff')).toBe(true);
    expect(engAegis.stats.allDamageMult).toBeGreaterThan(dmgMultBeforeBreak * 1.15);

    // Spell Eater: 20% incoming magic attack heals Hero instead of dealing damage (rng=0.05 < 0.2)!
    eng.equipSkill(4, 'battlemage_spell_eater', 'passive');
    eng.hp = Math.floor(eng.stats.maxHp * 0.5);
    const hpPreEat = eng.hp;
    const eatRes = eng.applyEnemyAttackToHero(e1, 120, 'unholy');
    expect(eatRes.absorbed).toBe(true);
    expect(eng.hp).toBeGreaterThan(hpPreEat);
  });

  it('executes Witch 0.1s Blood Magic, Hex (+25% dmg taken), Drain Life, Plague, Debilitate (-75% dmg), Tornado, tiered Horror, Calamity & all 5 passives', () => {
    const eng = new LegacyCombatEngine(() => 0.9); // high rng ensures no natural crits so Blood Magic 100% crit is verified!
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    eng.equipSkill(1, 'witch_lasting_affliction', 'passive');
    eng.equipSkill(2, 'witch_dark_arts', 'passive');
    eng.equipSkill(3, 'witch_toxic_affinity', 'passive');
    const regenPreShadow = eng.stats.hpRegen;
    const lsPreLeech = eng.stats.lifesteal;
    eng.equipSkill(4, 'witch_shadow_infusion', 'passive');
    eng.equipSkill(5, 'witch_life_leech', 'passive');

    expect(eng.stats.enemyDebuffBonusSec).toBeCloseTo(2.0, 4);
    expect(eng.stats.darkDmgMult).toBeCloseTo(1.1, 4);
    expect(eng.stats.darkResistBonus).toBeCloseTo(0.25, 4);
    expect(eng.stats.hpRegen).toBeCloseTo(regenPreShadow + 2.0, 4);
    expect(eng.stats.lifesteal).toBeCloseTo(lsPreLeech + 0.05, 4);

    const e1 = makeDummy('e1', 3.0, 0, 9000);
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: e1, selectedChestPos: null, allEnemies: [e1] };

    // Blood Magic has 0.1s cast windup, costs 20% current HP, and guarantees crit + 20% dmg on Calamity!
    const hpBefore = eng.hp;
    expect(eng.castSkill('witch_blood_magic', ctx)).toBe(true);
    expect(eng.activeCast?.totalCastTime).toBeCloseTo(0.1, 4);
    eng.tick(0.12, 0, 0, [e1]);
    expect(eng.activeCast).toBeNull();
    expect(eng.hp).toBeLessThan(hpBefore);
    expect(hasLegacyStatus(eng.heroStatuses, 'blood_magic')).toBe(true);

    eng.consumeEvents();
    expect(eng.castSkill('witch_calamity', ctx, { instant: true })).toBe(true);
    const dmgEv = eng.consumeEvents().find((ev) => ev.type === 'damage' && ev.targetKind === 'enemy');
    expect(dmgEv?.isCrit).toBe(true);
    expect(hasLegacyStatus(eng.heroStatuses, 'blood_magic')).toBe(false);

    // Hex lasts 6s + 2s (Lasting Affliction = 8s!), is hard CC, and increases incoming damage by +25%!
    expect(eng.castSkill('witch_hex', ctx, { instant: true })).toBe(true);
    const hexSt = e1.statuses.find((s) => s.type === 'hex');
    expect(hexSt?.duration).toBeCloseTo(8.0, 3);
    expect(isActorHardCC(e1.statuses)).toBe(true);

    // Debilitate reduces enemy damage by 75%!
    const dmgNormal = eng.applyEnemyAttackToHero(makeDummy('fresh', 2, 0), 200, 'physical').hpDamage;
    expect(eng.castSkill('witch_debilitate', ctx, { instant: true })).toBe(true);
    const dmgDebil = eng.applyEnemyAttackToHero(e1, 200, 'physical').hpDamage;
    expect(dmgDebil).toBeLessThan(dmgNormal * 0.4);

    // Drain Life heals Hero by 100% of damage dealt!
    eng.hp = Math.floor(eng.stats.maxHp * 0.4);
    const hpPreDrain = eng.hp;
    expect(eng.castSkill('witch_drain_life', ctx, { instant: true })).toBe(true);
    expect(eng.hp).toBeGreaterThan(hpPreDrain);

    // Tornado spawns moving pulling storm zone
    expect(eng.castSkill('witch_tornado', ctx, { instant: true })).toBe(true);
    const tZone = eng.groundZones.find((z) => z.kind === 'tornado');
    expect(tZone).toBeDefined();
    const tzX0 = tZone!.x;
    eng.tick(0.55, 0, 0, [e1]);
    expect(tZone!.x).toBeGreaterThan(tzX0);

    // Horror distance tiers: <=2.2m kills non-boss (boss survives), 2.2~4.5m fear_paralyze, 4.5~7.0m fear!
    const nearMob = makeDummy('near', 1.8, 0, 5000);
    const nearBoss = makeDummy('boss', 1.8, 0.2, 5000, { isBoss: true });
    const midMob = makeDummy('mid', 3.4, 0, 5000);
    const farMob = makeDummy('far', 5.8, 0, 5000);
    expect(
      eng.castSkill(
        'witch_horror',
        { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: null, selectedChestPos: null, allEnemies: [nearMob, nearBoss, midMob, farMob] },
        { instant: true }
      )
    ).toBe(true);
    expect(nearMob.alive).toBe(false);
    expect(nearBoss.alive).toBe(true);
    expect(nearBoss.hp).toBeLessThan(5000);
    expect(hasLegacyStatus(midMob.statuses, 'fear_paralyze')).toBe(true);
    expect(hasLegacyStatus(farMob.statuses, 'fear')).toBe(true);
  });

  it('executes Bard Generalist (-30% reqs), Favored Soul (+25% buffs), Rapier Thrust (100% crit vs CC), Disarm, Riposte, Charm + Sly Wink, Lullaby, Song of War/Vigor/Inspiration', () => {
    const eng = new LegacyCombatEngine(() => 0.9);
    eng.gold = 99999;

    // Verify Bard Generalist reduces attribute requirements by 30% on skills!
    eng.baseAttrs = { str: 20, dex: 20, int: 20, skl: 20, end: 20, cha: 20 };
    eng.recompute(true);
    // `bard_song_of_inspiration` requires { cha: 32, dex: 26 } -> blocked at 20 CHA/DEX!
    expect(eng.canLearnSkill('bard_song_of_inspiration').ok).toBe(false);
    eng.unlockedSkills.add('bard_generalist');
    eng.equipSkill(0, 'bard_generalist', 'passive');
    // 32 * 0.7 = 22.4 (floor 22), 26 * 0.7 = 18.2 (floor 18) -> at CHA 23, now allowed!
    eng.baseAttrs.cha = 23;
    eng.recompute(true);
    expect(eng.canLearnSkill('bard_song_of_inspiration').ok).toBe(true);

    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    eng.equipSkill(1, 'bard_favored_soul', 'passive');
    eng.equipSkill(2, 'bard_sly_wink', 'passive');
    eng.equipSkill(3, 'bard_lucky', 'passive');
    eng.equipSkill(4, 'bard_quick_study', 'passive');
    expect(eng.stats.goldFindMult).toBeGreaterThanOrEqual(1.25);
    expect(eng.stats.xpGainMult).toBeGreaterThanOrEqual(1.1);

    // Thrust requires pierce_melee (blocked on blunt mace, works with eq_bard_rapier!)
    const e1 = makeDummy('e1', 2.2, 0, 8000);
    const e2 = makeDummy('e2', 3.0, 0, 8000);
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: e1, selectedChestPos: null, allEnemies: [e1, e2] };
    eng.equipItem('eq_iron_mace');
    expect(eng.checkSkillUsable('bard_thrust', ctx).ok).toBe(false);
    eng.equipItem('eq_bard_rapier');
    expect(eng.weapon.isPierceMelee).toBe(true);

    // Song of War duration boosted +25% by Favored Soul (20s -> 25s!)
    expect(eng.castSkill('bard_song_of_war', ctx, { instant: true })).toBe(true);
    const warSt = eng.heroStatuses.find((s) => s.type === 'song_of_war');
    expect(warSt?.duration).toBeCloseTo(25.0, 2);

    // Lullaby sleeps e1 -> Thrust guarantees 100% crit & wakes sleep!
    expect(eng.castSkill('bard_lullaby', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'sleep')).toBe(true);
    eng.consumeEvents();
    expect(eng.castSkill('bard_thrust', ctx, { instant: true })).toBe(true);
    const thrustEv = eng.consumeEvents().find((ev) => ev.type === 'damage' && ev.targetKind === 'enemy');
    expect(thrustEv?.isCrit).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'sleep')).toBe(false);

    // Riposte deflects melee hit & counters attacker!
    expect(eng.castSkill('bard_riposte', ctx, { instant: true })).toBe(true);
    const e1HpPreRiposte = e1.hp;
    const ripRes = eng.applyEnemyAttackToHero(e1, 150, 'physical');
    expect(ripRes.absorbed).toBe(true);
    expect(e1.hp).toBeLessThan(e1HpPreRiposte);

    // Disarm cuts enemy damage by 55%
    const normalHit = eng.applyEnemyAttackToHero(e2, 200, 'physical').hpDamage;
    expect(eng.castSkill('bard_disarm', ctx, { instant: true })).toBe(true);
    const disarmHit = eng.applyEnemyAttackToHero(e1, 200, 'physical').hpDamage;
    expect(disarmHit).toBeLessThan(normalHit * 0.6);

    // Charm + Sly Wink (+50% dmg) infighting via resolveEnemyAttackEnemy!
    expect(eng.castSkill('bard_charm', ctx, { instant: true })).toBe(true);
    const infight = eng.resolveEnemyAttackEnemy(e1, e2, 100, 'physical', [e1, e2]);
    expect(infight.damage).toBeGreaterThan(0);

    // Song of Inspiration resets ALL other active cooldowns to 0!
    expect(eng.cooldowns['bard_lullaby']).toBeGreaterThan(0);
    expect(eng.cooldowns['bard_song_of_war']).toBeGreaterThan(0);
    expect(eng.castSkill('bard_song_of_inspiration', ctx, { instant: true })).toBe(true);
    expect(eng.cooldowns['bard_lullaby']).toBe(0);
    expect(eng.cooldowns['bard_song_of_war']).toBe(0);
    expect(eng.cooldowns['bard_song_of_inspiration']).toBeGreaterThan(0);
  });

  it('executes Necromancer 5-slot summon budget (Skeleton=1/60s, Wolf=2/max1, Mummy=5/300s + native Aura of Disease), Corpses, Wandering Plague jump, Corpse Explosion, Dark Harvest, Soul Mass, Slay Living & passives', () => {
    const eng = new LegacyCombatEngine(() => 0.05); // triggers Withering DoT crit (10%) & Slay Living!
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    // Verify 18m Blade Rush usability range!
    eng.equipSkill(0, 'ninja_dual_wield', 'passive');
    eng.equipItem('eq_iron_sword');
    eng.equipItem('eq_offhand_sword');
    const farRushTarget = makeDummy('far_rush', 16.5, 0, 5000);
    expect(
      eng.checkSkillUsable('ninja_blade_rush', {
        heroX: 0,
        heroZ: 0,
        heroYaw: 0,
        selectedEnemy: farRushTarget,
        selectedChestPos: null,
        allEnemies: [farRushTarget],
      }).ok
    ).toBe(true);

    // Equip Necromancer passives
    eng.equipSkill(0, 'necromancer_withering', 'passive');
    eng.equipSkill(1, 'necromancer_cursed_knowledge', 'passive');
    eng.equipSkill(2, 'necromancer_tainted_blood', 'passive');
    expect(eng.stats.dotCritChance).toBeCloseTo(0.1, 4);
    expect(eng.stats.vsUndeadDmgMult).toBeCloseTo(1.15, 4);
    expect(eng.stats.holyUnholyResistBonus).toBeCloseTo(0.25, 4);

    // Wandering Plague (∞) jumps to neighbor within 6m on host death & drops a Corpse!
    const host = makeDummy('host', 2.0, 0, 50);
    const neighbor = makeDummy('nbr', 4.5, 0, 5000);
    const ctxHost = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: host, selectedChestPos: null, allEnemies: [host, neighbor] };
    expect(eng.castSkill('necromancer_wandering_plague', ctxHost, { instant: true })).toBe(true);
    // Kill host (if survived initial hit)
    if (host.alive) {
      eng.applyHeroDamageToEnemy(host, { baseAmount: 500, damageType: 'unholy' });
    }
    expect(host.alive).toBe(false);
    expect(eng.corpses.length).toBeGreaterThanOrEqual(1);

    // Verify Wandering Plague jumps when host ALREADY had wandering_plague before dying!
    const host2 = makeDummy('host2', 2.0, 0, 8000);
    const nbr2 = makeDummy('nbr2', 4.0, 0, 8000);
    eng.cooldowns['necromancer_wandering_plague'] = 0;
    eng.castSkill(
      'necromancer_wandering_plague',
      { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: host2, selectedChestPos: null, allEnemies: [host2, nbr2] },
      { instant: true }
    );
    expect(hasLegacyStatus(host2.statuses, 'wandering_plague')).toBe(true);
    eng.applyHeroDamageToEnemy(host2, { baseAmount: 99999, damageType: 'unholy' });
    expect(host2.alive).toBe(false);
    expect(hasLegacyStatus(nbr2.statuses, 'wandering_plague')).toBe(true);

    // Unified 5-Slot Summon Budget Test:
    // Spawn 6 corpses for testing
    for (let i = 0; i < 6; i++) eng.spawnCorpse(1.5 + i * 0.3, 0);
    const ctxSelf = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: nbr2, selectedChestPos: null, allEnemies: [nbr2] };

    // 1 Wolf (2 slots) + 3 Skeletons (1 slot each, 60s) = 5/5 slots FULL!
    expect(eng.castSkill('ranger_summon_pet', ctxSelf, { instant: true })).toBe(true);
    expect(eng.getUsedSummonSlots()).toBe(2);
    for (let i = 0; i < 3; i++) {
      eng.cooldowns['necromancer_raise_skeleton'] = 0;
      expect(eng.castSkill('necromancer_raise_skeleton', ctxSelf, { instant: true })).toBe(true);
    }
    expect(eng.getUsedSummonSlots()).toBe(MAX_SUMMON_SLOTS);
    expect(eng.companions.filter((c) => c.kind === 'skeleton')).toHaveLength(3);
    expect(eng.companions.find((c) => c.kind === 'skeleton')?.duration).toBeCloseTo(60.0, 1);

    // 4th Skeleton & Mummy are BLOCKED while 5/5 slots are full!
    eng.cooldowns['necromancer_raise_skeleton'] = 0;
    expect(eng.checkSkillUsable('necromancer_raise_skeleton', ctxSelf).ok).toBe(false);
    expect(eng.checkSkillUsable('necromancer_summon_mummy', ctxSelf).ok).toBe(false);

    // Re-casting Summon Pet while Wolf is alive heals Wolf (still max 1 Wolf, 0 new slots!)
    const wolf = eng.companions.find((c) => c.kind === 'wolf')!;
    wolf.hp = 10;
    eng.cooldowns['ranger_summon_pet'] = 0;
    expect(eng.castSkill('ranger_summon_pet', ctxSelf, { instant: true })).toBe(true);
    expect(wolf.hp).toBeGreaterThan(10);
    expect(eng.companions.filter((c) => c.kind === 'wolf')).toHaveLength(1);

    // Dismiss all existing summons -> slots drop to 0/5 -> Summon Mummy (5/5 slots, 300s -> 450s with Army of Doom!)
    for (const id of eng.companions.map((c) => c.id)) {
      eng.dismissCompanion(id);
    }
    expect(eng.getUsedSummonSlots()).toBe(0);

    eng.equipSkill(3, 'necromancer_army_of_doom', 'passive');
    expect(eng.castSkill('necromancer_summon_mummy', ctxSelf, { instant: true })).toBe(true);
    expect(eng.getUsedSummonSlots()).toBe(5);
    const mummy = eng.companions.find((c) => c.kind === 'mummy')!;
    expect(mummy.duration).toBeCloseTo(450.0, 1); // 300s * 1.5 Army of Doom!
    expect(mummy.abilities).toContain('aura_of_disease');

    // Mummy's built-in Aura of Disease damages nearby enemy on tick WITHOUT Hero equipping Aura of Disease!
    const nearMummy = makeDummy('near_mummy', mummy.x + 1.5, mummy.z, 5000);
    const hpPreAura = nearMummy.hp;
    eng.tick(1.1, 0, 0, [nearMummy], null); // no target selected -> Mummy doesn't basic attack, ONLY Aura of Disease ticks!
    expect(nearMummy.hp).toBeLessThan(hpPreAura);

    // Corpse Explosion & Dark Harvest consume corpses!
    eng.spawnCorpse(nearMummy.x, nearMummy.z);
    eng.spawnCorpse(0.5, 0);
    const hpPreExplode = nearMummy.hp;
    expect(eng.castSkill('necromancer_corpse_explosion', { ...ctxSelf, allEnemies: [nearMummy] }, { instant: true })).toBe(true);
    expect(nearMummy.hp).toBeLessThan(hpPreExplode);

    eng.spawnCorpse(1.0, 0);
    eng.hp = Math.floor(eng.stats.maxHp * 0.4);
    const hpPreHarvest = eng.hp;
    expect(eng.castSkill('necromancer_dark_harvest', ctxSelf, { instant: true })).toBe(true);
    expect(eng.hp).toBeGreaterThan(hpPreHarvest);

    // Soul Mass homes in & explodes on enemy!
    const soulTarget = makeDummy('soul_t', 3.0, 0, 5000);
    expect(eng.castSkill('necromancer_soul_mass', { ...ctxSelf, selectedEnemy: soulTarget, allEnemies: [soulTarget] }, { instant: true })).toBe(true);
    expect(eng.groundZones.some((z) => z.kind === 'soul_mass')).toBe(true);
    eng.tick(0.5, 0, 0, [soulTarget]);
    expect(soulTarget.hp).toBeLessThan(5000);

    // Slay Living instant-kills non-boss (rng=0.05 < 40%) and deals unholy dmg to boss!
    const slayTarget = makeDummy('slay_t', 4.0, 0, 5000);
    expect(eng.castSkill('necromancer_slay_living', { ...ctxSelf, selectedEnemy: slayTarget, allEnemies: [slayTarget] }, { instant: true })).toBe(true);
    expect(slayTarget.alive).toBe(false);
  });

  it('steers melee enemies tangentially around blocking units and transfers enemy aggro dynamically onto tanking summons', () => {
    // 1. Dynamic tangential avoidance: blocker stands straight between enemy (0,0) and hero (4,0)
    const dir = computeAvoidanceDirection({
      selfId: 'enemy_a',
      selfX: 0,
      selfZ: 0,
      selfRadius: 0.58,
      goalX: 4.0,
      goalZ: 0,
      ignoreIds: new Set(['hero']),
      obstacles: [{ id: 'blocker_npc', x: 1.5, z: 0.05, radius: 0.58 }],
    });
    // Must deflect sideways (|z| > 0.35) instead of walking straight into blocker along z=0!
    expect(Math.abs(dir.z)).toBeGreaterThan(0.35);

    // 2. Dynamic Threat & Aggro Transfer: Mummy Aura of Disease pulls aggro OFF Hero onto Mummy!
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    const enemy = makeDummy('e_pack', 4.5, 0, 5000);
    const ctx = { heroX: 0, heroZ: 0, heroYaw: 0, selectedEnemy: enemy, selectedChestPos: null, allEnemies: [enemy] };
    expect(eng.castSkill('necromancer_summon_mummy', ctx, { instant: true })).toBe(true);
    const mummy = eng.companions.find((c) => c.kind === 'mummy')!;
    mummy.x = 3.2;
    mummy.z = 0;

    // Hero initially holds slight aggro
    addEnemyThreat(enemy, 'hero', 20);
    const friendlies1 = eng.getFriendlyCombatTargets(0, 0);
    // Mummy stands right beside enemy and pulses Aura of Disease -> pulls massive threat (2.4x)!
    eng.tick(1.1, 0, 0, [enemy], enemy.id);
    const chosen = selectEnemyAggroTarget(enemy, friendlies1);
    expect(chosen?.id).toBe(mummy.id);

    // Enemy attacks Mummy -> Mummy takes mitigated damage; lethal damage kills companion cleanly
    const mummyHpBefore = mummy.hp;
    const hitMummy = eng.applyEnemyAttackToCompanion(enemy, mummy.id, 100, 'physical');
    expect(hitMummy.hpDamage).toBeGreaterThan(0);
    expect(hitMummy.hpDamage).toBeLessThan(100); // Mummy 35% innate toughness!
    expect(mummy.hp).toBe(mummyHpBefore - hitMummy.hpDamage);

    // Hero Stealth forces immediate aggro transfer to living Companion even if Hero had huge threat!
    addEnemyThreat(enemy, 'hero', 9999);
    eng.applyStatusToHero({ type: 'stealth', name: '潜行', duration: Infinity, maxStacks: 1, isDebuff: false });
    const afterStealthTarget = selectEnemyAggroTarget(enemy, eng.getFriendlyCombatTargets(0, 0));
    expect(afterStealthTarget?.id).toBe(mummy.id);
  });
});
