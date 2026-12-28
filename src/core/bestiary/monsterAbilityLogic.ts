import type { LegacyDamageType, LegacyStatusEffect } from '../legacy/types';
import type { MonsterAbilityDef, MonsterArchetypeDef } from './types';

export interface AllyCandidate {
  id: string;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

/**
 * Computes elemental / physical affinity multiplier for an incoming damage school.
 * E.g. Goblins take 1.35x Ice, Undead take 1.45x Holy & 0.5x Poison, Charbone takes 0.25x Fire & 1.4x Ice.
 */
export function getAffinityMultiplier(
  affinities: Partial<Record<LegacyDamageType, number>> | undefined,
  damageType: LegacyDamageType
): number {
  if (!affinities) return 1.0;
  const val = affinities[damageType];
  return val !== undefined ? val : 1.0;
}

/**
 * Formats an affinity multiplier into a clear player-facing Chinese label for floating text / UI.
 */
export function classifyAffinityLabel(mult: number): 'weak' | 'resist' | 'neutral' {
  if (mult >= 1.15) return 'weak';
  if (mult <= 0.8) return 'resist';
  return 'neutral';
}

/**
 * Selects the highest-priority ready active monster ability given the current battlefield state:
 * 1. `heal_ally` (Goblin Shaman): triggers whenever ANY living ally (or self) within range is <= 85% HP!
 * 2. Offensive signature abilities (`leap_slam`, `whirlwind_cleave`, `wraith_terror`, `poison_bolt`, `piercing_shot`, `frost_bolt`, `shield_bash`, `quick_flurry`)
 *    when the primary target is within range (and caster isn't blocked by Silence/Smoke on spells/ranged!).
 */
export function pickReadyMonsterAbility(params: {
  archetype: MonsterArchetypeDef;
  cooldowns: Record<string, number>;
  selfId: string;
  selfX: number;
  selfZ: number;
  targetId: string;
  targetX: number;
  targetZ: number;
  allies: AllyCandidate[];
  isSilenced: boolean;
  rangedBlockedBySmoke: boolean;
}): {
  ability: MonsterAbilityDef;
  castTargetId: string;
  castTargetX: number;
  castTargetZ: number;
} | null {
  const {
    archetype,
    cooldowns,
    selfX,
    selfZ,
    targetId,
    targetX,
    targetZ,
    allies,
    isSilenced,
    rangedBlockedBySmoke,
  } = params;

  const activeAbilities = archetype.abilities.filter((a) => !a.isPassive && !a.isOnDeath && a.kind !== 'planned_signature');

  // Pass 1: Support / Healing priority (Goblin Shaman Mend!)
  for (const ab of activeAbilities) {
    if (ab.kind !== 'heal_ally') continue;
    if (isSilenced) continue;
    if ((cooldowns[ab.id] ?? 0) > 0) continue;

    let mostWounded: AllyCandidate | null = null;
    let lowestPct = 0.86; // Trigger heal whenever an ally drops below 86% HP!
    for (const ally of allies) {
      if (!ally.alive || ally.maxHp <= 0) continue;
      const dist = Math.hypot(ally.x - selfX, ally.z - selfZ);
      if (dist > ab.range) continue;
      const pct = ally.hp / ally.maxHp;
      if (pct < lowestPct) {
        lowestPct = pct;
        mostWounded = ally;
      }
    }
    if (mostWounded) {
      return {
        ability: ab,
        castTargetId: mostWounded.id,
        castTargetX: mostWounded.x,
        castTargetZ: mostWounded.z,
      };
    }
  }

  // Pass 2: Offensive signature abilities
  const distToTarget = Math.hypot(targetX - selfX, targetZ - selfZ);
  for (const ab of activeAbilities) {
    if (ab.kind === 'heal_ally') continue;
    if ((cooldowns[ab.id] ?? 0) > 0) continue;
    if (distToTarget > ab.range) continue;

    const isSpellOrRanged =
      ab.kind === 'poison_bolt' ||
      ab.kind === 'frost_bolt' ||
      ab.kind === 'wraith_terror' ||
      ab.kind === 'piercing_shot';
    if (isSilenced && (ab.kind === 'frost_bolt' || ab.kind === 'wraith_terror' || (ab.kind === 'poison_bolt' && archetype.id === 'goblin_shaman'))) {
      continue;
    }
    if (rangedBlockedBySmoke && isSpellOrRanged && ab.kind !== 'wraith_terror') {
      continue;
    }

    return {
      ability: ab,
      castTargetId: targetId,
      castTargetX: targetX,
      castTargetZ: targetZ,
    };
  }

  return null;
}

/**
 * Checks whether a monster's active cast bar should be interrupted right now
 * (Hard CC like Stun/Knockdown/Paralyze/Sleep/Fear/Hex/TimeStop ALWAYS interrupts;
 * Silence interrupts spell casts like Goblin Shaman Tribal Mend / Frost Bolt / Wraith Terror!).
 */
export function shouldInterruptMonsterCast(
  statuses: LegacyStatusEffect[],
  abilityKind: MonsterAbilityDef['kind']
): string | null {
  for (const st of statuses) {
    if (
      st.type === 'knockdown' ||
      st.type === 'paralyze' ||
      st.type === 'sleep' ||
      st.type === 'fear' ||
      st.type === 'fear_paralyze' ||
      st.type === 'hex' ||
      st.type === 'time_stop' ||
      st.type === 'charm'
    ) {
      return `${st.name}打断施法!`;
    }
    if (
      st.type === 'silence' &&
      (abilityKind === 'heal_ally' ||
        abilityKind === 'frost_bolt' ||
        abilityKind === 'wraith_terror' ||
        abilityKind === 'poison_bolt')
    ) {
      return '沉默打断施法!';
    }
  }
  return null;
}
