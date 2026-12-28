import { describe, expect, it } from 'vitest';
import { hasLegacyStatus, LegacyCombatEngine } from '../src/core/legacy/LegacyCombatEngine';
import type { CombatActorTarget } from '../src/core/legacy/types';
import { resolveAllActorCollisions, type PhysicalActorBody } from '../src/core/physics/actorCollision';

function makeDummy(id: string, x: number, z: number, hp = 5000): CombatActorTarget {
  return { id, name: id, x, z, hp, maxHp: hp, alive: true, statuses: [] };
}

describe('Equipment Slots, Passive Prerequisites, Expanded Character Stats, Skill Parity & Solid Collisions', () => {
  it('enforces passive-gated equipment rules (Shield Training -> Shields, Staff Master -> Staff) and 2H offHand clearing', () => {
    const eng = new LegacyCombatEngine(() => 0.5);

    // Default hero starts with knight_shield_training equipped in passive slot 0 and eq_badge_shield equipped
    expect(eng.equippedPassives[0]).toBe('knight_shield_training');
    expect(eng.equippedGear.offHand).toBe('eq_badge_shield');

    // Removing Shield Training passive must immediately auto-unequip the shield!
    eng.equipSkill(0, null, 'passive');
    expect(eng.equippedGear.offHand).toBeNull();

    // Attempting to re-equip a shield without Shield Training must be blocked
    const blockedShield = eng.canEquipItem('eq_badge_shield');
    expect(blockedShield.ok).toBe(false);
    expect(eng.equipItem('eq_badge_shield')).toBe(false);
    expect(eng.equippedGear.offHand).toBeNull();

    // Re-equipping Shield Training unlocks Shields again
    eng.equipSkill(0, 'knight_shield_training', 'passive');
    expect(eng.equipItem('eq_spike_shield')).toBe(true);
    expect(eng.equippedGear.offHand).toBe('eq_spike_shield');

    // Starlight Arcane Staff is locked until Wizard passive Staff Master is equipped
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();
    expect(eng.canEquipItem('eq_arcane_staff').ok).toBe(false);
    expect(eng.equipItem('eq_arcane_staff')).toBe(false);

    eng.equipSkill(1, 'wizard_staff_master', 'passive');
    expect(eng.equipItem('eq_arcane_staff')).toBe(true);
    expect(eng.equippedGear.mainHand).toBe('eq_arcane_staff');
    expect(eng.weapon.isStaff).toBe(true);

    // 2-handed greatsword is locked until Barbarian passive Colossal Weapons is equipped!
    expect(eng.canEquipItem('eq_royal_greatsword').ok).toBe(false);
    eng.equipSkill(2, 'barbarian_colossal_weapons', 'passive');
    expect(eng.equipItem('eq_royal_greatsword')).toBe(true);
    expect(eng.equippedGear.offHand).toBeNull();
    expect(eng.canEquipItem('eq_badge_shield').ok).toBe(false);
  });

  it('computes expanded stats (Cooldown Speed, Instant Cooldown Reset, Phys/Spell Crit Dmg, Lifesteal) and triggers them in combat', () => {
    // Low deterministic rng (0.01) guarantees instant cooldown reset & crit procs
    const eng = new LegacyCombatEngine(() => 0.01);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    const baseCdSpeed = eng.stats.cooldownSpeedMult;
    const baseInstantCd = eng.stats.instantCooldownChance;
    const baseLifesteal = eng.stats.lifesteal;
    const basePhysCritDmg = eng.stats.physCritDamage;
    const baseSpellCritDmg = eng.stats.spellCritDamage;

    // Equip Ring of Chronos (+18% CD speed, +18% instant CD reset) & Bloodlord Amulet (+14% lifesteal, +30% crit dmg)
    expect(eng.equipItem('eq_ring_chronos')).toBe(true);
    expect(eng.equipItem('eq_amulet_vampire')).toBe(true);

    expect(eng.stats.cooldownSpeedMult).toBeGreaterThan(baseCdSpeed + 0.15);
    expect(eng.stats.instantCooldownChance).toBeCloseTo(baseInstantCd + 0.18, 4);
    expect(eng.stats.lifesteal).toBeCloseTo(baseLifesteal + 0.14, 4);
    // Ring of Chronos also adds +4 SKL and +3 INT, which further scales crit damages!
    expect(eng.stats.physCritDamage).toBeCloseTo(basePhysCritDmg + 0.3 + 4 * 0.012, 4);
    expect(eng.stats.spellCritDamage).toBeCloseTo(baseSpellCritDmg + 0.3 + 4 * 0.01 + 3 * 0.005, 4);

    // Damage hero first so lifesteal healing can be observed
    eng.hp = Math.floor(eng.stats.maxHp * 0.5);
    const hpBeforeHit = eng.hp;
    const dummy = makeDummy('e1', 2, 0, 5000);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: dummy,
      selectedChestPos: null,
      allEnemies: [dummy],
    };

    // Cast Power Attack: rng=0.01 < 0.18 instantCooldownChance -> cooldown must reset to 0 & emit instant_cd!
    eng.consumeEvents();
    expect(eng.castSkill('knight_power_attack', ctx, { instant: true })).toBe(true);
    const events = eng.consumeEvents();
    expect(eng.cooldowns['knight_power_attack']).toBe(0);
    expect(events.some((ev) => ev.type === 'instant_cd')).toBe(true);
    expect(events.some((ev) => ev.type === 'heal' && (ev.value ?? 0) > 0)).toBe(true);
    expect(eng.hp).toBeGreaterThan(hpBeforeHit);
  });

  it('matches authentic Battleheart Legacy Stealth (infinite duration) and Blizzard (moving vortex that pulls enemies)', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    const dummy = makeDummy('e1', 4.5, 0, 5000);
    const ctx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: dummy,
      selectedChestPos: null,
      allEnemies: [dummy],
    };

    // 1. Rogue Stealth lasts forever (Infinity) until manually toggled or broken by an attack/action
    expect(eng.castSkill('rogue_stealth', ctx, { instant: true })).toBe(true);
    const stealthStatus = eng.heroStatuses.find((s) => s.type === 'stealth');
    expect(stealthStatus).toBeDefined();
    expect(stealthStatus?.duration).toBe(Infinity);

    // Even after 120 seconds of ticking, hero remains stealthed!
    eng.tick(120, 0, 0, [dummy]);
    expect(hasLegacyStatus(eng.heroStatuses, 'stealth')).toBe(true);

    // 2. Wizard Blizzard spawns a forward-moving vortex that glides & pulls enemies inward
    const eBlizz = makeDummy('e2', 4.0, 2.2, 5000);
    const blizzCtx = {
      heroX: 0,
      heroZ: 0,
      heroYaw: Math.PI / 2, // facing +X
      selectedEnemy: eBlizz,
      selectedChestPos: null,
      allEnemies: [eBlizz],
    };
    expect(eng.castSkill('wizard_blizzard', blizzCtx, { instant: true })).toBe(true);
    const zone = eng.groundZones.find((z) => z.kind === 'blizzard');
    expect(zone).toBeDefined();
    const startZoneX = zone!.x;
    const startZoneZ = zone!.z;
    expect(Math.hypot(zone!.vx ?? 0, zone!.vz ?? 0)).toBeGreaterThan(1.0);
    expect(zone!.pullSpeed ?? 0).toBeGreaterThan(1.0);

    // Tick 1 second in 10 small steps -> zone glides forward AND enemy gets pulled toward vortex center + slowed
    const enemyStartDistToVortexLine = Math.abs(eBlizz.z - startZoneZ);
    for (let i = 0; i < 10; i++) {
      eng.tick(0.1, 0, 0, [eBlizz]);
    }
    expect(Math.hypot(zone!.x - startZoneX, zone!.z - startZoneZ)).toBeGreaterThan(1.2);
    expect(Math.abs(eBlizz.z - zone!.z)).toBeLessThan(enemyStartDistToVortexLine);
    expect(hasLegacyStatus(eBlizz.statuses, 'slow')).toBe(true);
  });

  it('resolves solid physical volume collisions between Hero, immovable NPC, Enemies, and static furniture boxes', () => {
    const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
    const boxes = [{ minX: 2, maxX: 4, minZ: -1, maxZ: 1 }];

    const actors: PhysicalActorBody[] = [
      { id: 'hero', x: 0, z: 0, radius: 0.48 },
      { id: 'npc_orlan', x: 0.1, z: 0, radius: 0.56, immovable: true },
      { id: 'enemy_1', x: 2.3, z: 0, radius: 0.54 }, // spawned clipping inside table box!
      { id: 'enemy_2', x: 2.35, z: 0.05, radius: 0.54 }, // overlapping enemy_1 AND inside box!
    ];

    resolveAllActorCollisions(actors, bounds, boxes);

    const hero = actors[0];
    const npc = actors[1];
    const e1 = actors[2];
    const e2 = actors[3];

    // Immovable NPC must not shift
    expect(npc.x).toBe(0.1);
    expect(npc.z).toBe(0);

    // Hero must be pushed clear of NPC body radius
    expect(Math.hypot(hero.x - npc.x, hero.z - npc.z)).toBeGreaterThanOrEqual(
      hero.radius + npc.radius - 0.01
    );

    // Enemies must be separated from each other AND pushed outside the furniture AABB
    expect(Math.hypot(e1.x - e2.x, e1.z - e2.z)).toBeGreaterThanOrEqual(
      e1.radius + e2.radius - 0.05
    );
    for (const e of [e1, e2]) {
      const insideBox = e.x > 2 && e.x < 4 && e.z > -1 && e.z < 1;
      expect(insideBox).toBe(false);
    }
  });

  it('enforces authentic S1 audit fixes: cast windup + cancel, 2.2s delayed Meteor, strict main-hand dagger, Stealth rules, Shield Rush minRange, Intimidate split, Thunderbolt knockback & Grit', () => {
    const eng = new LegacyCombatEngine(() => 0.5);
    eng.setSandboxMode(true);
    eng.unlockAllReadySkills();

    // 1. Shield Training & Staff Master grant zero extra stat bonuses (strictly gear unlock)
    eng.equipSkill(0, 'knight_shield_training', 'passive');
    eng.equipItem('eq_badge_shield');
    const armorWithShieldTraining = eng.stats.armor;
    // Compare against manual calculation without +10% bonus: removing passive auto-unequips shield,
    // so check spellPower with Staff Master:
    eng.equipSkill(1, 'wizard_staff_master', 'passive');
    const spBeforeStaff = eng.stats.spellPower;
    eng.equipItem('eq_arcane_staff');
    // eq_arcane_staff gives +34 spellPower and +4 INT (+12 spellPower) = +46 total, NOT x1.15!
    expect(eng.stats.spellPower - spBeforeStaff).toBeCloseTo(46, 1);
    expect(armorWithShieldTraining).toBeGreaterThan(0);

    // 2. Strict Main-Hand Dagger & Unarmed is NOT melee
    eng.equipSkill(2, 'ninja_dual_wield', 'passive');
    eng.equipItem('eq_iron_sword');
    eng.equipItem('eq_offhand_dagger'); // off-hand dagger ONLY!
    const nearEnemy = makeDummy('e1', 2.0, 0, 5000);
    const ctxNear = {
      heroX: 0,
      heroZ: 0,
      heroYaw: 0,
      selectedEnemy: nearEnemy,
      selectedChestPos: null,
      allEnemies: [nearEnemy],
    };
    expect(eng.checkSkillUsable('rogue_sneak_attack', ctxNear).ok).toBe(false);
    expect(eng.checkSkillUsable('rogue_expose_weakness', ctxNear).ok).toBe(false);
    expect(eng.checkSkillUsable('rogue_shadowstep', ctxNear).ok).toBe(false);

    // Main-hand dagger unlocks all three!
    eng.equipItem('eq_shadow_dagger');
    expect(eng.checkSkillUsable('rogue_sneak_attack', ctxNear).ok).toBe(true);
    expect(eng.checkSkillUsable('rogue_expose_weakness', ctxNear).ok).toBe(true);
    expect(eng.checkSkillUsable('rogue_shadowstep', ctxNear).ok).toBe(true);

    // Unarmed blocks melee & physical weapon skills
    eng.unequipSlot('mainHand');
    eng.unequipSlot('offHand');
    expect(eng.checkSkillUsable('knight_power_attack', ctxNear).ok).toBe(false);
    expect(eng.checkSkillUsable('knight_cleave', ctxNear).ok).toBe(false);
    expect(eng.checkSkillUsable('rogue_envenom', ctxNear).ok).toBe(false);

    // 3. Knight Shield Rush minRange >= 2.8m & CD = 8s
    eng.equipItem('eq_iron_sword');
    eng.equipItem('eq_badge_shield');
    expect(eng.checkSkillUsable('knight_shield_rush', ctxNear).ok).toBe(false); // 2.0m < 2.8m!
    const farEnemy = makeDummy('eFar', 5.0, 0, 5000);
    const ctxFar = { ...ctxNear, selectedEnemy: farEnemy, allEnemies: [nearEnemy, farEnemy] };
    expect(eng.checkSkillUsable('knight_shield_rush', ctxFar).ok).toBe(true);

    // 4. Stealth blocked when targeted by enemies; broken by ANY non-stealth skill or world interaction!
    expect(
      eng.checkSkillUsable('rogue_stealth', { ...ctxNear, isTargetedByEnemies: true }).ok
    ).toBe(false);
    expect(eng.castSkill('rogue_stealth', ctxNear, { instant: true })).toBe(true);
    expect(eng.cooldowns['rogue_stealth']).toBe(1);
    expect(hasLegacyStatus(eng.heroStatuses, 'stealth')).toBe(true);
    // Casting a non-damage utility skill (e.g., Defend) immediately breaks Stealth!
    expect(eng.castSkill('knight_defend', ctxNear, { instant: true })).toBe(true);
    expect(hasLegacyStatus(eng.heroStatuses, 'stealth')).toBe(false);
    // Re-enter stealth after 1s CD, then breakStealth() on NPC/chest interaction breaks it too!
    eng.tick(1.1, 0, 0, [nearEnemy]);
    expect(eng.castSkill('rogue_stealth', ctxNear, { instant: true })).toBe(true);
    expect(eng.breakStealth('对话打破潜行')).toBe(true);
    expect(hasLegacyStatus(eng.heroStatuses, 'stealth')).toBe(false);

    // 5. Cast Windup (0.45s) + Interrupt + Delayed Meteor Impact (2.2s)!
    const mEnemy = makeDummy('eMeteor', 4.0, 0, 5000);
    const mCtx = { ...ctxNear, selectedEnemy: mEnemy, allEnemies: [mEnemy] };
    expect(eng.castSkill('wizard_meteor', mCtx)).toBe(true);
    expect(eng.activeCast?.skillId).toBe('wizard_meteor');
    expect(eng.pendingImpacts).toHaveLength(0);
    expect(mEnemy.hp).toBe(5000);

    // Moving interrupts windup cleanly without putting Meteor on cooldown!
    expect(eng.cancelActiveCast()).toBe(true);
    expect(eng.activeCast).toBeNull();
    expect(eng.cooldowns['wizard_meteor'] ?? 0).toBe(0);

    // Re-cast Meteor and let 0.45s windup finish -> creates 2.2s delayed ground telegraph!
    expect(eng.castSkill('wizard_meteor', mCtx)).toBe(true);
    eng.tick(0.5, 0, 0, [mEnemy]);
    expect(eng.activeCast).toBeNull();
    expect(eng.pendingImpacts).toHaveLength(1);
    expect(mEnemy.hp).toBe(5000); // Still 0 damage while warning circle counts down!

    // Advance 1.5s -> still warning!
    eng.tick(1.5, 0, 0, [mEnemy]);
    expect(eng.pendingImpacts).toHaveLength(1);
    expect(mEnemy.hp).toBe(5000);

    // Advance 0.8s (total 2.3s >= 2.2s) -> Meteor slams down and burns target!
    eng.tick(0.8, 0, 0, [mEnemy]);
    expect(eng.pendingImpacts).toHaveLength(0);
    expect(mEnemy.hp).toBeLessThan(5000);
    expect(hasLegacyStatus(mEnemy.statuses, 'burn')).toBe(true);

    // 6. Intimidate splits fear_paralyze (primary) vs fear (nearby) & Thunderbolt knocks back!
    const pTarget = makeDummy('p1', 3.0, 0, 5000);
    const sideTarget = makeDummy('p2', 5.0, 0, 5000);
    expect(
      eng.castSkill(
        'knight_intimidate',
        { ...ctxNear, selectedEnemy: pTarget, allEnemies: [pTarget, sideTarget] },
        { instant: true }
      )
    ).toBe(true);
    expect(hasLegacyStatus(pTarget.statuses, 'fear_paralyze')).toBe(true);
    expect(hasLegacyStatus(sideTarget.statuses, 'fear')).toBe(true);

    const xBeforeBolt = pTarget.x;
    expect(
      eng.castSkill(
        'wizard_shockwave',
        { ...ctxNear, selectedEnemy: pTarget, allEnemies: [pTarget] },
        { instant: true }
      )
    ).toBe(true);
    expect(pTarget.x).toBeGreaterThan(xBeforeBolt + 1.5);
    expect(hasLegacyStatus(pTarget.statuses, 'knockdown')).toBe(true);

    // 7. Knight Grit halves negative debuff duration applied to Hero & Envenom does NOT apply Poison DoT!
    eng.equipSkill(2, 'knight_grit', 'passive');
    const debuff = eng.applyStatusToHero({
      type: 'poison',
      name: '测试剧毒',
      duration: 10,
      maxStacks: 1,
      isDebuff: true,
    });
    expect(debuff.duration).toBeCloseTo(5.0, 2);

    const envTarget = makeDummy('env1', 2.0, 0, 5000);
    expect(eng.castSkill('rogue_envenom', ctxNear, { instant: true })).toBe(true);
    expect(eng.cooldowns['rogue_envenom']).toBe(30);
    eng.resolveBasicAttackHit(envTarget);
    expect(hasLegacyStatus(envTarget.statuses, 'poison')).toBe(false);
  });
});
