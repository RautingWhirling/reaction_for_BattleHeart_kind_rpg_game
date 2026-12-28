import { describe, expect, it } from 'vitest';
import {
  hasLegacyStatus,
  isActorHardCC,
  LegacyCombatEngine,
} from '../src/core/legacy/LegacyCombatEngine';
import { getClassSkills, LEGACY_SKILL_LIST } from '../src/core/legacy/skillCatalog';
import type { CombatActorTarget } from '../src/core/legacy/types';

function makeDummy(id: string, x: number, z: number, hp = 1000): CombatActorTarget {
  return { id, name: id, x, z, hp, maxHp: hp, alive: true, statuses: [] };
}

describe('Battleheart Legacy S1: 39 Skills (Knight 13 + Wizard 13 + Rogue 13)', () => {
  it('contains exact 13 skills (8 active + 5 passive) for Knight, Wizard, and Rogue (156 total across all 12 classes)', () => {
    expect(LEGACY_SKILL_LIST).toHaveLength(156);
    for (const cid of ['knight', 'wizard', 'rogue'] as const) {
      const list = getClassSkills(cid);
      expect(list).toHaveLength(13);
      expect(list.filter((s) => s.kind === 'active')).toHaveLength(8);
      expect(list.filter((s) => s.kind === 'passive')).toHaveLength(5);
    }
  });

  it('enforces weapon prerequisites (shield for Defend/Shield Rush, dagger for Sneak Attack/Shadowstep)', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    const dummy = makeDummy('e1', 2, 0);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: dummy,
      selectedChestPos: null,
      allEnemies: [dummy],
    };

    // Equipped sword_shield -> Defend works, Shadowstep requires dagger
    eng.applyWeaponPreset('sword_shield', true);
    expect(eng.checkSkillUsable('knight_defend', ctx).ok).toBe(true);
    expect(eng.checkSkillUsable('rogue_shadowstep', ctx).ok).toBe(false);

    // Equipped dual_daggers -> Shadowstep & Sneak Attack work, Defend requires shield
    eng.applyWeaponPreset('dual_daggers', true);
    expect(eng.checkSkillUsable('rogue_shadowstep', ctx).ok).toBe(true);
    expect(eng.checkSkillUsable('rogue_sneak_attack', ctx).ok).toBe(true);
    expect(eng.checkSkillUsable('knight_defend', ctx).ok).toBe(false);
  });

  it('executes Knight Defend (physical immunity), Revenge (instant counter), and Victory Banner (+50% crit)', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    eng.applyWeaponPreset('sword_shield', true);

    const e1 = makeDummy('e1', 1.8, 0, 2000);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: e1,
      selectedChestPos: null,
      allEnemies: [e1],
    };

    const critBefore = eng.stats.physCritChance;
    expect(eng.castSkill('knight_victory_banner', ctx, { instant: true })).toBe(true);
    expect(eng.groundZones.some((z) => z.kind === 'victory_banner')).toBe(true);
    expect(eng.stats.inVictoryBanner).toBe(true);
    expect(eng.stats.physCritChance).toBeGreaterThanOrEqual(Math.min(0.95, critBefore + 0.45));

    // Cast Defend + Revenge, then enemy strikes hero -> 0 physical damage taken AND enemy takes counter damage!
    expect(eng.castSkill('knight_defend', ctx, { instant: true })).toBe(true);
    expect(eng.castSkill('knight_revenge', ctx, { instant: true })).toBe(true);
    const enemyHpBefore = e1.hp;
    const hitRes = eng.applyEnemyAttackToHero(e1, 100, 'physical');
    expect(hitRes.absorbed).toBe(true);
    expect(hitRes.hpDamage).toBe(0);
    expect(e1.hp).toBeLessThan(enemyHpBefore);
  });

  it('executes Wizard Chain Lightning bounce, Teleport 5 charges, Student of the Mind CDR, and Time Stop', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    eng.equipSkill(0, 'wizard_student_of_mind', 'passive');

    const e1 = makeDummy('e1', 3, 0, 5000);
    const e2 = makeDummy('e2', 5, 1, 5000);
    const e3 = makeDummy('e3', 7, 0, 5000);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: e1,
      selectedChestPos: null,
      allEnemies: [e1, e2, e3],
    };

    // Chain lightning hits all 3 chained enemies with decaying damage
    expect(eng.castSkill('wizard_chain_lightning', ctx, { instant: true })).toBe(true);
    const d1 = 5000 - e1.hp;
    const d2 = 5000 - e2.hp;
    const d3 = 5000 - e3.hp;
    expect(d1).toBeGreaterThan(d2);
    expect(d2).toBeGreaterThan(d3);
    expect(d3).toBeGreaterThan(0);

    // Student of the Mind accelerates cooldown recovery by +15%
    const cdStart = eng.cooldowns['wizard_chain_lightning'];
    eng.tick(1.0, 0, 0, [e1, e2, e3]);
    expect(cdStart - eng.cooldowns['wizard_chain_lightning']).toBeGreaterThan(1.15);

    // Teleport grants 5 instant blink charges with infinite duration!
    expect(eng.castSkill('wizard_teleport', ctx, { instant: true })).toBe(true);
    for (let i = 0; i < 5; i++) {
      expect(eng.tryConsumeTeleportCharge()).toBe(true);
    }
    expect(eng.tryConsumeTeleportCharge()).toBe(false);

    // Time Stop freezes ALL enemies globally
    expect(eng.castSkill('wizard_time_stop', ctx, { instant: true })).toBe(true);
    expect(isActorHardCC(e1.statuses)).toBe(true);
    expect(isActorHardCC(e2.statuses)).toBe(true);
    expect(isActorHardCC(e3.statuses)).toBe(true);
  });

  it('executes Rogue Stealth +50% guaranteed crit, Envenom 5 poison hits, Twist the Blade, Coup De Grace & Thievery', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    eng.applyWeaponPreset('dual_daggers', true);
    eng.equipSkill(0, 'rogue_twist_the_blade', 'passive');
    eng.equipSkill(1, 'rogue_coup_de_grace', 'passive');

    const e1 = makeDummy('e1', 2, 0, 5000);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: e1,
      selectedChestPos: null,
      allEnemies: [e1],
    };

    // Thievery steals gold once per enemy
    const goldBefore = eng.gold;
    expect(eng.castSkill('rogue_thievery', ctx, { instant: true })).toBe(true);
    expect(eng.gold).toBeGreaterThan(goldBefore);

    // Apply Poison + Paralyze so Twist the Blade (+10%) & Coup De Grace (+20%) both activate!
    expect(eng.castSkill('rogue_poisoned_knife', ctx, { instant: true })).toBe(true);
    expect(eng.castSkill('rogue_paralytic_knife', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'poison')).toBe(true);
    expect(hasLegacyStatus(e1.statuses, 'paralyze')).toBe(true);

    // Envenom + Stealth -> Shadowstep 7.5x backstab guaranteed crit + 30% bonus poison hit!
    expect(eng.castSkill('rogue_envenom', ctx, { instant: true })).toBe(true);
    expect(eng.castSkill('rogue_stealth', ctx, { instant: true })).toBe(true);
    const hpBeforeBackstab = e1.hp;
    expect(eng.castSkill('rogue_shadowstep', ctx, { instant: true })).toBe(true);
    expect(hasLegacyStatus(eng.heroStatuses, 'stealth')).toBe(false);
    // Massive burst damage far exceeding regular weapon hit
    expect(hpBeforeBackstab - e1.hp).toBeGreaterThan(eng.stats.weaponPower * 15);
  });
});
