import { Plus, RotateCcw, Sparkles, X } from 'lucide-react';
import { LEGACY_ATTR_KEYS, LEGACY_ATTR_META } from '../core/legacy/skillCatalog';
import type { LegacyAttrKey } from '../core/legacy/types';
import type { ShowcaseUiState } from '../showcase/ShowcaseEngine';

interface Props {
  ui: ShowcaseUiState;
  onAllocate: (key: LegacyAttrKey, amount: number) => void;
  onReset: () => void;
  onToggleSandbox: () => void;
  onClose: () => void;
}

export function LegacyStatsModal({
  ui,
  onAllocate,
  onReset,
  onToggleSandbox,
  onClose,
}: Props) {
  const s = ui.stats;
  const armorMit = Math.round((s.armor / (s.armor + 120)) * 100);
  const mrMit = Math.round((s.magicResist / (s.magicResist + 120)) * 100);

  const rows: Array<{ label: string; value: string; accent?: string }> = [
    { label: '最大生命 / 回复', value: `${s.maxHp} (${s.hpRegen.toFixed(1)}/s)`, accent: 'text-rose-300' },
    { label: '物理攻击力', value: `${Math.round(s.weaponPower)}`, accent: 'text-orange-300' },
    { label: '法术强度', value: `${Math.round(s.spellPower)}`, accent: 'text-sky-300' },
    { label: '物理护甲', value: `${Math.round(s.armor)} (减伤 ${armorMit}%)` },
    { label: '法术抗性', value: `${Math.round(s.magicResist)} (减伤 ${mrMit}%)` },
    { label: '攻击速度', value: `${s.attackSpeed.toFixed(2)}x`, accent: 'text-emerald-300' },
    { label: '物理暴击 / 暴击效果', value: `${(s.physCritChance * 100).toFixed(1)}% · ${Math.round(s.physCritDamage * 100)}%`, accent: 'text-amber-300' },
    { label: '法术暴击 / 法术爆伤', value: `${(s.spellCritChance * 100).toFixed(1)}% · ${Math.round(s.spellCritDamage * 100)}%`, accent: 'text-cyan-300' },
    { label: '冷却恢复速度', value: `${Math.round(s.cooldownSpeedMult * 100)}%`, accent: 'text-purple-300' },
    { label: '瞬时冷却刷新率', value: `${(s.instantCooldownChance * 100).toFixed(1)}%`, accent: 'text-fuchsia-300' },
    { label: '全能吸血 (Lifesteal)', value: `${(s.lifesteal * 100).toFixed(1)}%`, accent: 'text-rose-400' },
    { label: '护甲穿透 / 闪避率', value: `${(s.armorPen * 100).toFixed(1)}% · ${(s.dodgeChance * 100).toFixed(1)}%` },
    { label: '移动速度', value: `${s.moveSpeed.toFixed(2)} m/s` },
    { label: '金币 / 经验加成', value: `+${Math.round((s.goldFindMult - 1) * 100)}% · +${Math.round((s.xpGainMult - 1) * 100)}%`, accent: 'text-yellow-300' },
    { label: '刃类 / 元素 / AoE 增伤', value: `+${Math.round((s.bladedDmgMult - 1) * 100)}% / +${Math.round((s.elementalDmgMult - 1) * 100)}% / +${Math.round((s.aoeDmgMult - 1) * 100)}%` },
    { label: '异常 / 受控增伤', value: `DoT +${Math.round((s.vsDotDmgMult - 1) * 100)}% · 控 +${Math.round((s.vsCcDmgMult - 1) * 100)}%` },
  ];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/95 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-amber-300">
              完整角色属性面板 · Lv.{ui.level}（基础 6 维 + 全战斗二级属性）
            </h2>
            <p className="text-[11px] text-slate-400">
              汇总基础加点、7 部位装备词条、8 被动天赋与实时状态光环
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-12">
          <div className="space-y-2.5 md:col-span-5">
            <div className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2">
              {ui.settings.sandboxMode ? (
                <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                  <Sparkles className="h-4 w-4" />
                  沙盒模式（基础全 55 + 装备）
                </span>
              ) : (
                <span className="text-xs font-semibold text-amber-200">
                  剩余属性点：<strong className="text-base text-amber-400">{ui.attributePoints}</strong>
                </span>
              )}
              <div className="flex gap-1.5">
                <button
                  onClick={onToggleSandbox}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  {ui.settings.sandboxMode ? '关沙盒' : '开沙盒'}
                </button>
                {!ui.settings.sandboxMode && (
                  <button
                    onClick={onReset}
                    className="flex items-center gap-1 rounded-lg border border-slate-600 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:border-amber-400 cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" /> 洗点
                  </button>
                )}
              </div>
            </div>

            {LEGACY_ATTR_KEYS.map((k) => {
              const meta = LEGACY_ATTR_META[k];
              const total = s.attrs[k];
              const alloc = ui.allocatedAttrs[k];

              return (
                <div
                  key={k}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/65 px-3 py-2"
                >
                  <div className="pr-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950"
                        style={{ backgroundColor: meta.color }}
                      >
                        {meta.short}
                      </span>
                      <span className="text-xs font-bold text-slate-100">{meta.name}</span>
                      <span className="font-mono text-sm font-bold text-white">{total}</span>
                      {!ui.settings.sandboxMode && alloc > 0 && (
                        <span className="text-[10px] text-emerald-400">(+{alloc})</span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[10px] text-slate-400">{meta.desc}</p>
                  </div>

                  {!ui.settings.sandboxMode && (
                    <div className="flex shrink-0 gap-1">
                      <button
                        disabled={ui.attributePoints < 1}
                        onClick={() => onAllocate(k, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-amber-500/50 bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-slate-950 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        disabled={ui.attributePoints < 2}
                        onClick={() => onAllocate(k, 5)}
                        className="h-7 rounded-lg border border-slate-700 bg-slate-800 px-2 text-[11px] font-bold text-slate-200 hover:border-amber-400 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                      >
                        +5
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="space-y-2 md:col-span-7">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              完整二级战斗属性（实时结算）
            </h3>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {rows.map((r) => (
                <div
                  key={r.label}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/90 bg-slate-950/60 px-3 py-2 text-xs"
                >
                  <span className="shrink-0 whitespace-nowrap text-slate-400">{r.label}</span>
                  <span className={`whitespace-nowrap font-mono font-bold ${r.accent ?? 'text-slate-100'}`}>
                    {r.value}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
