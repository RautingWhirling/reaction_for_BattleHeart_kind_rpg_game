import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  getAffinityMultiplier,
  pickReadyMonsterAbility,
  shouldInterruptMonsterCast,
} from '../src/core/bestiary/monsterAbilityLogic';
import {
  ARENA_ENCOUNTER_PRESETS,
  MONSTER_BY_ID,
  MONSTER_CATALOG,
  MONSTER_FAMILIES,
  PLAYABLE_MONSTERS,
} from '../src/core/bestiary/monsterCatalog';
import { LegacyCombatEngine } from '../src/core/legacy/LegacyCombatEngine';
import type { CombatActorTarget } from '../src/core/legacy/types';
import { HERO_LIST } from '../src/showcase/AssetCatalog';
import { resolveStylizedAction, STYLIZED_ASSETS } from '../src/showcase/AssetManifest';

describe('Monster Bestiary M1 (Goblins + Undead, Affinities & Skill-Driven AI)', () => {
  it('registers 8 ecological families, 10 playable M1 monsters, 7 Boss profiles, and 4 arena encounters', () => {
    expect(MONSTER_FAMILIES).toHaveLength(8);
    expect(PLAYABLE_MONSTERS).toHaveLength(10);

    const goblins = PLAYABLE_MONSTERS.filter((m) => m.family === 'goblin');
    const undead = PLAYABLE_MONSTERS.filter((m) => m.family === 'undead');
    expect(goblins).toHaveLength(4);
    expect(undead).toHaveLength(6);

    const bosses = MONSTER_CATALOG.filter((m) => m.tier === 'boss');
    expect(bosses).toHaveLength(7);
    expect(ARENA_ENCOUNTER_PRESETS).toHaveLength(4);

    // Every M1 playable monster must define a rigged visual config & at least 1 ability
    for (const m of PLAYABLE_MONSTERS) {
      expect(m.visual?.modelUrl).toBeTruthy();
      expect(m.abilities.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('applies authentic elemental weaknesses, resistances, and spectral dodge in LegacyCombatEngine', () => {
    const engine = new LegacyCombatEngine(() => 0.5); // deterministic mid roll (no crit/dodge unless <0.5)

    const goblin = MONSTER_BY_ID.goblin_thug;
    const goblinTarget: CombatActorTarget = {
      id: 'g1',
      name: goblin.name,
      archetypeId: goblin.id,
      creatureType: goblin.creatureType,
      x: 1,
      z: 0,
      hp: 2000,
      maxHp: 2000,
      alive: true,
      statuses: [],
      affinities: goblin.affinities,
    };

    const physHit = engine.applyHeroDamageToEnemy(goblinTarget, {
      baseAmount: 100,
      damageType: 'physical',
      isSpell: true,
    });
    const iceHit = engine.applyHeroDamageToEnemy(goblinTarget, {
      baseAmount: 100,
      damageType: 'ice',
      isSpell: true,
    });
    expect(getAffinityMultiplier(goblin.affinities, 'ice')).toBe(1.35);
    expect(iceHit.damage).toBeGreaterThan(physHit.damage * 1.25);

    // Charbone Champion resists Fire (0.25x) and is weak to Holy (1.45x) & Ice (1.40x)
    const charbone = MONSTER_BY_ID.charbone_elite;
    const charboneTarget: CombatActorTarget = {
      id: 'c1',
      name: charbone.name,
      archetypeId: charbone.id,
      creatureType: 'undead',
      x: 1,
      z: 0,
      hp: 3000,
      maxHp: 3000,
      alive: true,
      statuses: [],
      affinities: charbone.affinities,
    };
    const fireVsCharbone = engine.applyHeroDamageToEnemy(charboneTarget, {
      baseAmount: 100,
      damageType: 'fire',
      isSpell: true,
    });
    const holyVsCharbone = engine.applyHeroDamageToEnemy(charboneTarget, {
      baseAmount: 100,
      damageType: 'holy',
      isSpell: true,
    });
    expect(holyVsCharbone.damage).toBeGreaterThan(fireVsCharbone.damage * 4.5);

    // Crypt Wraith spectral dodge triggers against direct physical melee attacks when rng < dodgeChance (0.24)
    const dodgeEngine = new LegacyCombatEngine(() => 0.1);
    const wraith = MONSTER_BY_ID.crypt_wraith;
    const wraithTarget: CombatActorTarget = {
      id: 'w1',
      name: wraith.name,
      archetypeId: wraith.id,
      creatureType: 'undead',
      x: 1,
      z: 0,
      hp: 500,
      maxHp: 500,
      alive: true,
      statuses: [],
      affinities: wraith.affinities,
      dodgeChance: wraith.dodgeChance,
    };
    const dodgedStrike = dodgeEngine.applyHeroDamageToEnemy(wraithTarget, {
      baseAmount: 100,
      damageType: 'physical',
      isWeaponAttack: true,
    });
    expect(dodgedStrike.dodged).toBe(true);
    expect(dodgedStrike.damage).toBe(0);
  });

  it('prioritizes Goblin Shaman ally healing when wounded, falls back to venom bolt, and interrupts on Silence/CC', () => {
    const shaman = MONSTER_BY_ID.goblin_shaman;

    // Wounded ally (< 86% HP) triggers Tribal Mend heal priority!
    const healPick = pickReadyMonsterAbility({
      archetype: shaman,
      cooldowns: {},
      selfId: 's1',
      selfX: 0,
      selfZ: 0,
      targetId: 'hero',
      targetX: 5,
      targetZ: 0,
      allies: [
        { id: 's1', x: 0, z: 0, hp: 430, maxHp: 430, alive: true },
        { id: 'b1', x: 3, z: 1, hp: 300, maxHp: 760, alive: true },
      ],
      isSilenced: false,
      rangedBlockedBySmoke: false,
    });
    expect(healPick?.ability.kind).toBe('heal_ally');
    expect(healPick?.castTargetId).toBe('b1');

    // When all allies are healthy, Shaman switches to offensive Blight Bolt!
    const dmgPick = pickReadyMonsterAbility({
      archetype: shaman,
      cooldowns: {},
      selfId: 's1',
      selfX: 0,
      selfZ: 0,
      targetId: 'hero',
      targetX: 5,
      targetZ: 0,
      allies: [
        { id: 's1', x: 0, z: 0, hp: 430, maxHp: 430, alive: true },
        { id: 'b1', x: 3, z: 1, hp: 760, maxHp: 760, alive: true },
      ],
      isSilenced: false,
      rangedBlockedBySmoke: false,
    });
    expect(dmgPick?.ability.kind).toBe('poison_bolt');
    expect(dmgPick?.castTargetId).toBe('hero');

    // Silence or Knockdown interrupts Goblin Shaman's Tribal Mend cleanly!
    expect(
      shouldInterruptMonsterCast(
        [{ id: '1', type: 'silence', name: '沉默', duration: 3, maxDuration: 3, stacks: 1, maxStacks: 1, isDebuff: true }],
        'heal_ally'
      )
    ).toContain('沉默打断');

    expect(
      shouldInterruptMonsterCast(
        [{ id: '2', type: 'knockdown', name: '击倒', duration: 2, maxDuration: 2, stacks: 1, maxStacks: 1, isDebuff: true, isHardCC: true }],
        'leap_slam'
      )
    ).toContain('击倒打断');
  });

  it('applies monster skill debuffs onto Hero cleanly on hit', () => {
    const engine = new LegacyCombatEngine(() => 0.9);
    const attacker: CombatActorTarget = {
      id: 'g_arch',
      name: '哥布林弓手',
      x: 4,
      z: 0,
      hp: 340,
      maxHp: 340,
      alive: true,
      statuses: [],
    };
    engine.applyEnemyAttackToHero(attacker, 30, 'poison', {
      type: 'poison',
      name: '哥布林毒箭',
      duration: 5.0,
      tickDamage: 8,
      tickDamageType: 'poison',
    });
    expect(engine.heroStatuses.some((s) => s.type === 'poison' && s.name === '哥布林毒箭')).toBe(true);
  });

  it('unifies all M1 monsters and stylized assets onto verified Quaternius GLB files with fuzzy clip matching', () => {
    // 1. Every playable M1 monster uses unified stylized Quaternius GLB rigs (zero KayKit / procedural box leftovers!)
    for (const m of PLAYABLE_MONSTERS) {
      expect(m.visual?.modelUrl).toMatch(/^\/assets\/stylized\/monsters\/.+\.glb$/);
      if (m.visual?.rightHandProp) {
        expect(m.visual.rightHandProp).toMatch(/^\/assets\/stylized\/weapons\/.+\.glb$/);
      }
      if (m.visual?.leftHandProp) {
        expect(m.visual.leftHandProp).toMatch(/^\/assets\/stylized\/weapons\/.+\.glb$/);
      }
    }

    // 2. All heroes & stylized manifest categories point to unified Quaternius .glb assets
    for (const hero of HERO_LIST) {
      expect(hero.modelUrl).toMatch(/^\/assets\/stylized\/heroes\/.+\.glb$/);
    }
    const allAssetUrls = Object.values(STYLIZED_ASSETS).flatMap((group) => Object.values(group));
    expect(allAssetUrls.length).toBeGreaterThanOrEqual(53);
    for (const relUrl of allAssetUrls) {
      expect(relUrl).toMatch(/^\/assets\/(stylized|companions)\/.+\.glb$/);
    }

    // 3. Fuzzy animation resolver maps all legacy Battleheart intents cleanly onto Quaternius clip names
    const dummyObj = new THREE.Object3D();
    const mixer = new THREE.AnimationMixer(dummyObj);
    const clipNames = [
      'CharacterArmature|Idle',
      'CharacterArmature|Idle_Sword',
      'CharacterArmature|Walk',
      'CharacterArmature|Run',
      'CharacterArmature|Sword_Slash',
      'CharacterArmature|Punch_Right',
      'CharacterArmature|Gun_Shoot',
      'CharacterArmature|HitRecieve',
      'CharacterArmature|Death',
      'CharacterArmature|Wave',
      'CharacterArmature|Roll',
    ];
    const actions = new Map<string, THREE.AnimationAction>();
    for (const cn of clipNames) {
      actions.set(cn, mixer.clipAction(new THREE.AnimationClip(cn, 1.0, [])));
    }
    expect(resolveStylizedAction(actions, 'Idle')?.getClip().name).toBe('CharacterArmature|Idle');
    expect(resolveStylizedAction(actions, 'Running_A')?.getClip().name).toBe('CharacterArmature|Run');
    expect(resolveStylizedAction(actions, '1H_Melee_Attack_Slice_Diagonal')?.getClip().name).toBe(
      'CharacterArmature|Sword_Slash'
    );
    expect(resolveStylizedAction(actions, 'Spellcast_Shoot')?.getClip().name).toBe(
      'CharacterArmature|Gun_Shoot'
    );
    expect(resolveStylizedAction(actions, 'Hit_A')?.getClip().name).toBe('CharacterArmature|HitRecieve');
    expect(resolveStylizedAction(actions, 'Death_C_Skeletons')?.getClip().name).toBe(
      'CharacterArmature|Death'
    );
  });
});
