import { Check, Coins, Lock, Sparkles, Unlock, X } from 'lucide-react';
import { useState } from 'react';
import { meetsLegacyRequirements } from '../core/legacy/legacyStats';
import {
  getClassSkills,
  LEGACY_ATTR_KEYS,
  LEGACY_ATTR_META,
  LEGACY_CLASS_ORDER,
  LEGACY_CLASSES,
  LEGACY_SKILLS_BY_ID,
} from '../core/legacy/skillCatalog';
import type { LegacyAttrs, LegacyClassId, WeaponReqTag } from '../core/legacy/types';
import type { ShowcaseUiState } from '../showcase/ShowcaseEngine';
import { LegacySkillIcon } from './LegacySkillIcon';

interface Props {
  ui: ShowcaseUiState;
  onLearnSkill: (skillId: string) => void;
  onEquipSkill: (slotIndex: number, skillId: string | null, kind: 'active' | 'passive') => void;
  onToggleSandbox: () => void;
  onUnlockAll: () => void;
  onOpenStats: () => void;
  onClose: () => void;
}

const WEAPON_TAG_LABEL: Record<WeaponReqTag, string> = {
  any: '',
  melee: '需近战武器',
  pierce_melee: '需刺击近战(匕首/细剑/单手剑)',
  physical_weapon: '需物理武器',
  shield: '需盾牌',
  dagger: '需主手匕首',
  staff: '需法杖',
  bladed: '需刃类武器',
  colossal: '需双手巨武',
  dual_wield: '需双持',
  bow: '需副手装备弓',
  unarmed: '需徒手',
};

export function LegacySkillBookModal({
  ui,
  onLearnSkill,
  onEquipSkill,
  onToggleSandbox,
  onUnlockAll,
  onOpenStats,
  onClose,
}: Props) {
  const [selectedClass, setSelectedClass] = useState<LegacyClassId>('knight');
  const [activeSlotIdx, setActiveSlotIdx] = useState<number>(() => {
    const empty = ui.equippedActives.indexOf(null);
    return empty >= 0 ? empty : 0;
  });
  const [passiveSlotIdx, setPassiveSlotIdx] = useState<number>(() => {
    const empty = ui.equippedPassives.indexOf(null);
    return empty >= 0 ? empty : 0;
  });

  const classDef = LEGACY_CLASSES[selectedClass];
  const skills = getClassSkills(selectedClass);

  const renderReqs = (reqs: Partial<LegacyAttrs>) => {
    const keys = LEGACY_ATTR_KEYS.filter((k) => reqs[k] !== undefined);
    if (keys.length === 0) {
      return (
        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
          初始自带
        </span>
      );
    }
    return (
      <div className="flex flex-wrap gap-1">
        {keys.map((k) => {
          const rawNeed = reqs[k] ?? 0;
          const need = Math.max(1, Math.floor(rawNeed * ui.stats.reqDiscountMult));
          const cur = ui.stats.attrs[k];
          const ok = cur >= need;
          return (
            <span
              key={k}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                ok
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
              }`}
            >
              {LEGACY_ATTR_META[k].short} {cur}/{need}
              {ui.stats.reqDiscountMult < 1 ? '↓' : ''}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/95 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-amber-300">
              《战斗之心：传承》12 职业技能书 · 8 主动 + 8 被动自由混搭（无蓝耗纯 CD）
            </h2>
            <p className="text-[11px] text-slate-400">
              全 12 职业 156 个原版技能 100% 实装完成！{ui.stats.reqDiscountMult < 1 ? '（已激活吟游诗人【博学通才】：全部属性门槛 -30%！）' : '自由跨职业混搭 8 主动 + 8 被动！'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-1.5 text-xs">
              <span className="flex items-center gap-1 font-mono font-bold text-amber-400">
                <Coins className="h-3.5 w-3.5" />
                {ui.gold}G
              </span>
              {!ui.settings.sandboxMode && ui.attributePoints > 0 && (
                <button
                  onClick={onOpenStats}
                  className="rounded bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                >
                  加点 ({ui.attributePoints})
                </button>
              )}
            </div>

            <button
              onClick={onToggleSandbox}
              className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                ui.settings.sandboxMode
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-emerald-400/60'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" />
              {ui.settings.sandboxMode ? '沙盒满属性已开' : '开沙盒满属性'}
            </button>

            <button
              onClick={onUnlockAll}
              className="flex items-center gap-1 rounded-xl border border-purple-500/50 bg-purple-600/25 px-2.5 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-600/40 cursor-pointer"
            >
              <Unlock className="h-3.5 w-3.5" />
              一键学会全部156技
            </button>

            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 8 Active + 8 Passive Equipped Loadout Strip */}
        <div className="grid grid-cols-1 gap-3 border-b border-slate-800 bg-slate-950/65 px-5 py-3 lg:grid-cols-2">
          <div>
            <div className="mb-1.5 text-[11px] font-semibold text-sky-300">
              主动技能栏（8 槽位，快捷键 1~8）— 当前选中槽位 {activeSlotIdx + 1}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ui.equippedActives.map((sid, idx) => {
                const def = sid ? LEGACY_SKILLS_BY_ID[sid] : null;
                const sel = activeSlotIdx === idx;
                return (
                  <div key={idx} className="relative">
                    <button
                      onClick={() => setActiveSlotIdx(idx)}
                      className={`flex h-11 w-11 flex-col items-center justify-center rounded-xl border-2 bg-slate-900 transition cursor-pointer ${
                        sel ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-slate-950' : ''
                      }`}
                      style={{ borderColor: def ? def.color : 'rgba(71,85,105,0.55)' }}
                      title={def ? `${def.name} (${def.englishName})` : `主动槽位 ${idx + 1}`}
                    >
                      <span className="absolute left-1 top-0.5 font-mono text-[9px] text-slate-400">
                        {idx + 1}
                      </span>
                      {def ? (
                        <LegacySkillIcon iconKey={def.iconKey} className="h-5 w-5" color={def.color} />
                      ) : (
                        <span className="text-[10px] text-slate-600">空</span>
                      )}
                    </button>
                    {def && (
                      <button
                        onClick={() => onEquipSkill(idx, null, 'active')}
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] text-white hover:bg-rose-600 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-1.5 text-[11px] font-semibold text-purple-300">
              被动天赋栏（8 槽位，脱战自由装配）— 当前选中槽位 P{passiveSlotIdx + 1}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ui.equippedPassives.map((pid, idx) => {
                const def = pid ? LEGACY_SKILLS_BY_ID[pid] : null;
                const sel = passiveSlotIdx === idx;
                return (
                  <div key={idx} className="relative">
                    <button
                      onClick={() => setPassiveSlotIdx(idx)}
                      className={`flex h-11 w-11 flex-col items-center justify-center rounded-xl border-2 bg-slate-900 transition cursor-pointer ${
                        sel ? 'ring-2 ring-purple-400 ring-offset-2 ring-offset-slate-950' : ''
                      }`}
                      style={{ borderColor: def ? def.color : 'rgba(71,85,105,0.55)' }}
                      title={def ? `${def.name} (${def.englishName})` : `被动槽位 P${idx + 1}`}
                    >
                      <span className="absolute left-1 top-0.5 font-mono text-[9px] text-slate-400">
                        P{idx + 1}
                      </span>
                      {def ? (
                        <LegacySkillIcon iconKey={def.iconKey} className="h-5 w-5" color={def.color} />
                      ) : (
                        <span className="text-[10px] text-slate-600">空</span>
                      )}
                    </button>
                    {def && (
                      <button
                        onClick={() => onEquipSkill(idx, null, 'passive')}
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-slate-700 text-[10px] text-white hover:bg-rose-600 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 12-Class Selector Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-800 bg-slate-900 px-5 py-2.5">
          {LEGACY_CLASS_ORDER.map((cid) => {
            const c = LEGACY_CLASSES[cid];
            const active = selectedClass === cid;
            return (
              <button
                key={cid}
                onClick={() => setSelectedClass(cid)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition cursor-pointer ${
                  active
                    ? 'bg-slate-800 text-white shadow'
                    : c.ready
                      ? 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-500'
                      : 'border-slate-800 bg-slate-950/30 text-slate-500 hover:text-slate-300'
                }`}
                style={{ borderColor: active ? c.color : undefined }}
              >
                <span style={{ color: active || c.ready ? c.color : undefined }}>{c.name}</span>
                {!c.ready && (
                  <span className="rounded bg-slate-800 px-1 text-[9px] font-normal text-slate-400">
                    {c.implementedBatch}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Class Skill Tree Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 px-4 py-2.5">
            <div>
              <span className="text-sm font-bold" style={{ color: classDef.color }}>
                {classDef.name} ({classDef.englishName})
              </span>
              <span className="ml-2 text-xs text-slate-400">{classDef.description}</span>
            </div>
            <div className="flex gap-1">
              {classDef.primaryAttrs.map((a) => (
                <span
                  key={a}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950"
                  style={{ backgroundColor: LEGACY_ATTR_META[a].color }}
                >
                  主修 {LEGACY_ATTR_META[a].short}
                </span>
              ))}
            </div>
          </div>

          {!classDef.ready ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-950/40 py-14 text-center">
              <Lock className="h-10 w-10 text-slate-500" />
              <div className="mt-3 text-base font-bold text-slate-200">
                {classDef.name}（{classDef.englishName}）已纳入 {classDef.implementedBatch} 批次计划
              </div>
              <p className="mt-1 max-w-md text-xs text-slate-400">
                当前 S1 阶段已完整实装 **骑士 / 法师 / 盗贼** 共 39 个原版对齐技能，你可以在上方切换这三个职业自由学习与混搭！
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {skills.map((sk) => {
                const unlocked = ui.unlockedSkills.includes(sk.id);
                const slotIdx =
                  sk.kind === 'active'
                    ? ui.equippedActives.indexOf(sk.id)
                    : ui.equippedPassives.indexOf(sk.id);
                const reqOk = meetsLegacyRequirements(
                  ui.stats.attrs,
                  sk.requirements,
                  ui.stats.reqDiscountMult
                );
                const canAfford = ui.settings.sandboxMode || ui.gold >= sk.goldCost;
                const weaponLabel = WEAPON_TAG_LABEL[sk.weaponReq];

                return (
                  <div
                    key={sk.id}
                    className="flex flex-col justify-between rounded-xl border bg-slate-950/75 p-3.5 transition"
                    style={{
                      borderColor:
                        slotIdx >= 0
                          ? sk.color
                          : unlocked
                            ? 'rgba(100,116,139,0.65)'
                            : 'rgba(51,65,85,0.65)',
                    }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border bg-slate-900"
                            style={{ borderColor: sk.color }}
                          >
                            <LegacySkillIcon iconKey={sk.iconKey} className="h-5 w-5" color={sk.color} />
                          </div>
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-bold text-slate-100">{sk.name}</span>
                              <span
                                className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                                  sk.kind === 'active'
                                    ? 'bg-sky-500/20 text-sky-300'
                                    : 'bg-purple-500/20 text-purple-300'
                                }`}
                              >
                                {sk.kind === 'active' ? '主动' : '被动'}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-400">{sk.englishName}</div>
                          </div>
                        </div>

                        {slotIdx >= 0 && (
                          <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                            {sk.kind === 'active' ? `槽 ${slotIdx + 1}` : `P${slotIdx + 1}`}
                          </span>
                        )}
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                        {sk.kind === 'active' && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-sky-300">
                            冷却 {sk.cooldown}s
                          </span>
                        )}
                        {weaponLabel && (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-300">
                            {weaponLabel}
                          </span>
                        )}
                        {sk.range && (
                          <span className="rounded bg-slate-800 px-1.5 py-0.5">
                            射程 {sk.range}m
                          </span>
                        )}
                      </div>

                      <p className="mt-2 text-xs leading-relaxed text-slate-300">{sk.description}</p>
                    </div>

                    <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-2.5">
                      {!unlocked && renderReqs(sk.requirements)}

                      {unlocked ? (
                        <button
                          onClick={() =>
                            onEquipSkill(
                              sk.kind === 'active' ? activeSlotIdx : passiveSlotIdx,
                              sk.id,
                              sk.kind
                            )
                          }
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-800 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          {sk.kind === 'active'
                            ? `装配到主动槽 ${activeSlotIdx + 1}`
                            : `装配到被动槽 P${passiveSlotIdx + 1}`}
                        </button>
                      ) : (
                        <button
                          disabled={!reqOk || !canAfford}
                          onClick={() => onLearnSkill(sk.id)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-orange-500 py-1.5 text-xs font-bold text-slate-950 transition hover:brightness-110 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {!reqOk ? (
                            <>
                              <Lock className="h-3.5 w-3.5" /> 属性未达标
                            </>
                          ) : ui.settings.sandboxMode ? (
                            '沙盒免费学习'
                          ) : (
                            `花费 ${sk.goldCost} 金币学习`
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
