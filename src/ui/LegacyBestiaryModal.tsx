import { BookMarked, Flame, Shield, Skull, Sparkles, Swords, X, Zap } from 'lucide-react';
import { useState } from 'react';
import {
  ARENA_ENCOUNTER_PRESETS,
  MONSTER_CATALOG,
  MONSTER_FAMILIES,
  MONSTER_FAMILY_BY_ID,
  PLAYABLE_MONSTERS,
} from '../core/bestiary/monsterCatalog';
import type { MonsterArchetypeDef, MonsterFamilyId } from '../core/bestiary/types';
import type { LegacyDamageType } from '../core/legacy/types';
import type { ArenaMode } from '../showcase/ShowcaseEngine';

interface LegacyBestiaryModalProps {
  bestiaryKills: Record<string, number>;
  activeEncounterLabel: string;
  onSpawnMonster: (archetypeId: string, count: number) => void;
  onLaunchEncounter: (mode: ArenaMode) => void;
  onClose: () => void;
}

const DAMAGE_SCHOOL_LABELS: Record<LegacyDamageType, { label: string; icon: string }> = {
  physical: { label: '物理', icon: '⚔' },
  fire: { label: '火焰', icon: '🔥' },
  ice: { label: '寒冰', icon: '❄' },
  lightning: { label: '雷电', icon: '⚡' },
  holy: { label: '圣光', icon: '✨' },
  unholy: { label: '暗影', icon: '🌑' },
  poison: { label: '剧毒', icon: '☠' },
};

const AI_ARCHETYPE_LABELS: Record<MonsterArchetypeDef['aiArchetype'], string> = {
  melee_bruiser: '近战强攻 / 重击',
  ranged_kiter: '远程风筝（遇烟雾转近战）',
  healer_support: '后排治疗辅助（优先打断）',
  assassin_flanker: '敏捷突袭 / 流血',
  summoner_caster: '暗影法系 / 减益',
  boss_multiphase: '多阶段机制首领',
};

export function LegacyBestiaryModal({
  bestiaryKills,
  activeEncounterLabel,
  onSpawnMonster,
  onLaunchEncounter,
  onClose,
}: LegacyBestiaryModalProps) {
  const [selectedFamily, setSelectedFamily] = useState<MonsterFamilyId | 'all'>('goblin');
  const [selectedMonsterId, setSelectedMonsterId] = useState<string>('goblin_shaman');

  const visibleMonsters =
    selectedFamily === 'all'
      ? MONSTER_CATALOG
      : MONSTER_CATALOG.filter((m) => m.family === selectedFamily);

  const activeMonster =
    visibleMonsters.find((m) => m.id === selectedMonsterId) ??
    MONSTER_CATALOG.find((m) => m.id === selectedMonsterId) ??
    visibleMonsters[0] ??
    MONSTER_CATALOG[0];

  const activeFamilyMeta = MONSTER_FAMILY_BY_ID[activeMonster.family];
  const totalKills = Object.values(bestiaryKills).reduce((a, b) => a + b, 0);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-sm">
      <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-amber-400/45 bg-slate-900/96 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-slate-950/80 px-5 py-3.5">
          <div className="flex items-center gap-3">
            <BookMarked className="h-5 w-5 text-amber-400" />
            <div>
              <h2 className="text-base font-extrabold text-amber-200">
                白漫城皇家怪兽图鉴（Battleheart Bestiary · M1）
              </h2>
              <p className="text-xs text-slate-400">
                已收录 {MONSTER_CATALOG.length} 种生态档案 · M1 实装可召唤试招{' '}
                <span className="font-bold text-emerald-300">{PLAYABLE_MONSTERS.length}</span> 种
                （哥布林部落 4 + 亡灵大军 6）· 累计讨伐{' '}
                <span className="font-mono font-bold text-amber-300">{totalKills}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300">
              当前演武场：<span className="font-bold text-amber-300">{activeEncounterLabel}</span>
            </span>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Curated Arena Encounters Quick-Launch Ribbon */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-800/80 bg-slate-950/45 px-5 py-2">
          <span className="text-[11px] font-bold text-slate-400">演武场编队一键开战：</span>
          {ARENA_ENCOUNTER_PRESETS.map((enc) => (
            <button
              key={enc.id}
              onClick={() => {
                onLaunchEncounter(enc.id as ArenaMode);
                onClose();
              }}
              title={enc.subtitle}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-bold text-amber-200 transition hover:border-amber-400 hover:bg-amber-500/20 cursor-pointer"
            >
              <Swords className="h-3.5 w-3.5 text-amber-400" />
              <span>{enc.name}</span>
            </button>
          ))}
        </div>

        {/* Main 3-Column Encyclopedia Body */}
        <div className="grid min-h-0 flex-1 grid-cols-12">
          {/* Col 1: 8 Families Sidebar */}
          <div className="col-span-3 space-y-1.5 overflow-y-auto border-r border-slate-800 bg-slate-950/45 p-3">
            <button
              onClick={() => setSelectedFamily('all')}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                selectedFamily === 'all'
                  ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                  : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span>全部生态档案</span>
              <span className="font-mono text-[10px] text-slate-400">{MONSTER_CATALOG.length}</span>
            </button>

            {MONSTER_FAMILIES.map((fam) => {
              const count = MONSTER_CATALOG.filter((m) => m.family === fam.id).length;
              const liveCount = MONSTER_CATALOG.filter(
                (m) => m.family === fam.id && m.implemented
              ).length;
              const active = selectedFamily === fam.id;
              return (
                <button
                  key={fam.id}
                  onClick={() => {
                    setSelectedFamily(fam.id);
                    const first = MONSTER_CATALOG.find((m) => m.family === fam.id);
                    if (first) setSelectedMonsterId(first.id);
                  }}
                  className={`w-full rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    active
                      ? 'bg-slate-800/90 text-white'
                      : 'border-slate-800/80 bg-slate-900/65 text-slate-300 hover:border-slate-600'
                  }`}
                  style={{ borderColor: active ? fam.color : undefined }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold" style={{ color: fam.color }}>
                      {fam.name}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                        liveCount > 0
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {liveCount > 0 ? `实装 ${liveCount}` : fam.milestone}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-400">
                    <span className="truncate">{fam.englishName}</span>
                    <span className="font-mono">{count} 档案</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Col 2: Monster List */}
          <div className="col-span-3 space-y-2 overflow-y-auto border-r border-slate-800 p-3">
            {visibleMonsters.map((m) => {
              const selected = activeMonster.id === m.id;
              const kills = bestiaryKills[m.id] ?? 0;
              return (
                <button
                  key={m.id}
                  onClick={() => setSelectedMonsterId(m.id)}
                  className={`w-full rounded-xl border p-2.5 text-left transition cursor-pointer ${
                    selected
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-slate-800 bg-slate-900/75 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-extrabold text-slate-100">{m.name}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                        m.tier === 'boss'
                          ? 'bg-purple-500/25 text-purple-200'
                          : m.tier === 'elite'
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {m.tier === 'boss' ? '首领' : m.tier === 'elite' ? '精英' : '常规'}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>Lv.{m.recommendedLevel}</span>
                    {m.implemented ? (
                      <span className="text-emerald-300">
                        ● 可召唤{kills > 0 ? ` · 击杀 ${kills}` : ''}
                      </span>
                    ) : (
                      <span className="text-slate-500">规划中 ({m.plannedMilestone})</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Col 3: Monster Dossier & Arena Spawner */}
          <div className="col-span-6 overflow-y-auto p-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xl font-black text-white">{activeMonster.name}</h3>
                  <span
                    className="rounded-md px-2 py-0.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: `${activeFamilyMeta.color}22`,
                      color: activeFamilyMeta.color,
                    }}
                  >
                    {activeFamilyMeta.name}
                  </span>
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-amber-300">
                    建议 Lv.{activeMonster.recommendedLevel}
                  </span>
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  {activeMonster.englishName} · 栖息地：{activeMonster.habitat}
                </div>
              </div>

              {activeMonster.implemented ? (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      onSpawnMonster(activeMonster.id, 1);
                      onClose();
                    }}
                    className="flex items-center gap-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 py-2 text-xs font-extrabold text-slate-950 shadow-lg hover:brightness-110 cursor-pointer"
                  >
                    <Swords className="h-3.5 w-3.5" />
                    演武场召唤 1 只
                  </button>
                  <button
                    onClick={() => {
                      onSpawnMonster(activeMonster.id, 3);
                      onClose();
                    }}
                    className="rounded-xl border border-rose-400/60 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    召唤 3 只小队
                  </button>
                </div>
              ) : (
                <span className="rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-1.5 text-xs font-semibold text-slate-400">
                  {activeMonster.plannedMilestone} 阶段实装（档案预览）
                </span>
              )}
            </div>

            {/* Lore & Tactical Counter Tip */}
            <p className="mt-3.5 text-sm leading-relaxed text-slate-200">{activeMonster.lore}</p>
            <div className="mt-3 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-100">
              <span className="font-bold text-amber-300">💡 战术克制要点：</span>
              {activeMonster.tacticalTip}
            </div>

            {/* Core Stats Strip */}
            <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {[
                { label: '生命值', val: `${activeMonster.maxHp}` },
                { label: '攻击力', val: `${activeMonster.attackDamage}` },
                { label: '护甲', val: `${activeMonster.armor}` },
                { label: '闪避', val: `${Math.round(activeMonster.dodgeChance * 100)}%` },
                { label: '射程', val: `${activeMonster.attackRange}m` },
                { label: '赏金', val: `${activeMonster.goldReward}G` },
              ].map((st) => (
                <div
                  key={st.label}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 px-2 py-2 text-center"
                >
                  <div className="whitespace-nowrap text-[10px] text-slate-400">{st.label}</div>
                  <div className="mt-0.5 font-mono text-xs font-extrabold text-white">{st.val}</div>
                </div>
              ))}
            </div>

            {/* AI Archetype & Elemental Affinities */}
            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
                  <Flame className="h-3.5 w-3.5" />
                  元素弱点与抗性矩阵
                </span>
                <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                  AI 原型：{AI_ARCHETYPE_LABELS[activeMonster.aiArchetype]}
                </span>
              </div>

              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {Object.entries(activeMonster.affinities).length === 0 ? (
                  <span className="text-xs text-slate-400">全系伤害均衡（无明显元素弱点或抗性）</span>
                ) : (
                  (Object.entries(activeMonster.affinities) as Array<[LegacyDamageType, number]>).map(
                    ([school, mult]) => {
                      const info = DAMAGE_SCHOOL_LABELS[school];
                      const isWeak = mult > 1.05;
                      const pct = Math.round((mult - 1) * 100);
                      return (
                        <span
                          key={school}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                            isWeak
                              ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                              : 'border-rose-400/45 bg-rose-500/15 text-rose-200'
                          }`}
                        >
                          {info.icon} {info.label} {isWeak ? `弱点 +${pct}%` : `抗性 ${pct}%`}
                        </span>
                      );
                    }
                  )
                )}
              </div>
            </div>

            {/* Monster Skills & Spells */}
            <div className="mt-4">
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold text-purple-300">
                <Zap className="h-3.5 w-3.5" />
                怪物专属技能与机制（支持打断与预警躲避）
              </h4>
              <div className="space-y-2">
                {activeMonster.abilities.map((ab) => (
                  <div
                    key={ab.id}
                    className="rounded-xl border border-slate-800 bg-slate-950/75 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold text-amber-200">{ab.name}</span>
                        <span className="text-[10px] text-slate-400">{ab.englishName}</span>
                        {ab.hasGroundTelegraph && (
                          <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-bold text-rose-300">
                            地面红圈预警
                          </span>
                        )}
                        {ab.isPassive && (
                          <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-bold text-sky-300">
                            常驻被动
                          </span>
                        )}
                        {ab.isOnDeath && (
                          <span className="rounded bg-orange-500/20 px-1.5 py-0.5 text-[9px] font-bold text-orange-300">
                            死亡触发
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[10px] text-slate-400">
                        {ab.castTime > 0 && (
                          <span className="text-amber-300">施法 {ab.castTime.toFixed(2)}s</span>
                        )}
                        {ab.cooldown > 0 && <span>CD {ab.cooldown}s</span>}
                      </div>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-300">{ab.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Loot Preview & Kill Counter */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/55 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                <span className="font-bold text-slate-300">规划掉落：</span>
                {activeMonster.lootPreview.map((item) => (
                  <span
                    key={item}
                    className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200"
                  >
                    {item}
                  </span>
                ))}
              </div>
              <span className="flex items-center gap-1 font-mono text-[11px] text-slate-400">
                <Skull className="h-3.5 w-3.5 text-rose-400" />
                已击杀：{bestiaryKills[activeMonster.id] ?? 0}
              </span>
            </div>

            {/* Family Summary */}
            <div className="mt-3 flex items-center gap-2 text-[11px] text-slate-400">
              <Shield className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span>族系生态：{activeFamilyMeta.summary}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
