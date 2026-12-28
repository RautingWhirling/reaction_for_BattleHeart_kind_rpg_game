import { Check, Lock, Shield, Sparkles, X } from 'lucide-react';
import { useState } from 'react';
import {
  EQUIP_SLOT_META,
  EQUIP_SLOT_ORDER,
  EQUIPMENT_BY_ID,
  EQUIPMENT_CATALOG,
  RARITY_META,
} from '../core/legacy/equipmentCatalog';
import { LEGACY_ATTR_META, LEGACY_SKILLS_BY_ID } from '../core/legacy/skillCatalog';
import type { EquipmentItemDef, EquipSlotId, LegacyAttrKey } from '../core/legacy/types';
import type { ShowcaseUiState } from '../showcase/ShowcaseEngine';

interface Props {
  ui: ShowcaseUiState;
  onEquipItem: (itemId: string) => void;
  onUnequipSlot: (slot: EquipSlotId) => void;
  onOpenSkills: () => void;
  onClose: () => void;
}

function formatItemBonuses(item: EquipmentItemDef): string[] {
  const b = item.bonuses;
  const tags: string[] = [];
  if (b.attrs) {
    (Object.keys(b.attrs) as LegacyAttrKey[]).forEach((k) => {
      if (b.attrs![k]) tags.push(`+${b.attrs![k]} ${LEGACY_ATTR_META[k].short}`);
    });
  }
  if (b.weaponPower) tags.push(`+${b.weaponPower} 物理攻击`);
  if (b.spellPower) tags.push(`+${b.spellPower} 法术强度`);
  if (b.maxHp) tags.push(`+${b.maxHp} 生命`);
  if (b.hpRegen) tags.push(`+${b.hpRegen}/s 回血`);
  if (b.armor) tags.push(`+${b.armor} 护甲`);
  if (b.magicResist) tags.push(`+${b.magicResist} 法抗`);
  if (b.physCritChance) tags.push(`+${Math.round(b.physCritChance * 100)}% 物暴率`);
  if (b.spellCritChance) tags.push(`+${Math.round(b.spellCritChance * 100)}% 法暴率`);
  if (b.physCritDamage) tags.push(`+${Math.round(b.physCritDamage * 100)}% 物爆伤`);
  if (b.spellCritDamage) tags.push(`+${Math.round(b.spellCritDamage * 100)}% 法爆伤`);
  if (b.attackSpeed) tags.push(`+${Math.round(b.attackSpeed * 100)}% 攻速`);
  if (b.cooldownSpeed) tags.push(`+${Math.round(b.cooldownSpeed * 100)}% 冷却速度`);
  if (b.instantCooldownChance)
    tags.push(`+${Math.round(b.instantCooldownChance * 100)}% 瞬时冷却`);
  if (b.lifesteal) tags.push(`+${Math.round(b.lifesteal * 100)}% 吸血`);
  if (b.dodgeChance) tags.push(`+${Math.round(b.dodgeChance * 100)}% 闪避`);
  if (b.armorPen) tags.push(`+${Math.round(b.armorPen * 100)}% 穿甲`);
  if (b.moveSpeedPct) tags.push(`+${Math.round(b.moveSpeedPct * 100)}% 移速`);
  if (b.goldFind) tags.push(`+${Math.round(b.goldFind * 100)}% 金币`);
  if (b.xpGain) tags.push(`+${Math.round(b.xpGain * 100)}% 经验`);
  return tags;
}

export function LegacyEquipmentModal({
  ui,
  onEquipItem,
  onUnequipSlot,
  onOpenSkills,
  onClose,
}: Props) {
  const [slotFilter, setSlotFilter] = useState<'all' | EquipSlotId>('all');

  const items = EQUIPMENT_CATALOG.filter((it) =>
    slotFilter === 'all' ? true : it.slot === slotFilter
  );

  const mainItem = ui.equippedGear.mainHand ? EQUIPMENT_BY_ID[ui.equippedGear.mainHand] : null;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900/95 shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-amber-300">
              角色装备栏与基础占位装备库（7 槽位 · 实时 3D 骨骼换装与被动前提联动）
            </h2>
            <p className="text-[11px] text-slate-400">
              盾牌需【盾牌训练】、法杖需【法杖精通】、副手弓需【箭术】、双手巨武需【巨型武器】、副手近战需【双持】；换装实时同步 3D 模型！
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={onOpenSkills}
              className="flex items-center gap-1 rounded-xl border border-purple-500/50 bg-purple-600/20 px-3 py-1.5 text-xs font-bold text-purple-200 hover:bg-purple-600/35 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              去装配被动技能 (K)
            </button>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-5 overflow-hidden p-5 lg:grid-cols-12">
          {/* Left 4 cols: 7 Equipped Slots */}
          <div className="flex flex-col gap-2 overflow-y-auto lg:col-span-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-300">
              当前已穿戴装备（7 槽位）
            </h3>
            {EQUIP_SLOT_ORDER.map((slot) => {
              const eqId = ui.equippedGear[slot];
              const item = eqId ? EQUIPMENT_BY_ID[eqId] : null;
              const meta = EQUIP_SLOT_META[slot];
              const rarity = item ? RARITY_META[item.rarity] : null;
              const blockedBy2H = slot === 'offHand' && Boolean(mainItem?.twoHanded);

              return (
                <div
                  key={slot}
                  onClick={() => setSlotFilter(slot)}
                  className={`rounded-xl border p-3 transition cursor-pointer ${
                    slotFilter === slot
                      ? 'border-amber-400/80 bg-slate-800/80'
                      : 'border-slate-800 bg-slate-950/65 hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-400">{meta.name}</span>
                    {item && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onUnequipSlot(slot);
                        }}
                        className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-rose-300 hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        卸下
                      </button>
                    )}
                  </div>

                  {item && rarity ? (
                    <div className="mt-1">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold" style={{ color: rarity.color }}>
                          {item.name}
                        </span>
                        <span className="text-[10px] text-slate-500">({rarity.name})</span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {formatItemBonuses(item).map((t) => (
                          <span
                            key={t}
                            className="rounded bg-slate-900 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-slate-500">
                      {blockedBy2H ? '被双手武器占用' : '空槽位（点击筛选该部位装备）'}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Right 8 cols: Placeholder Gear Stash */}
          <div className="flex flex-col overflow-hidden lg:col-span-8">
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <button
                onClick={() => setSlotFilter('all')}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  slotFilter === 'all'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
              >
                全部装备 ({EQUIPMENT_CATALOG.length})
              </button>
              {EQUIP_SLOT_ORDER.map((s) => (
                <button
                  key={s}
                  onClick={() => setSlotFilter(s)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                    slotFilter === s
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  {EQUIP_SLOT_META[s].short}
                </button>
              ))}
            </div>

            <div className="grid flex-1 grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2">
              {items.map((item) => {
                const rarity = RARITY_META[item.rarity];
                const isEquipped = ui.equippedGear[item.slot] === item.id;
                const reqPassive = item.requiredPassiveId
                  ? LEGACY_SKILLS_BY_ID[item.requiredPassiveId]
                  : null;
                const hasReqPassive = item.requiredPassiveId
                  ? ui.equippedPassives.includes(item.requiredPassiveId)
                  : true;
                const blockedBy2H = item.slot === 'offHand' && Boolean(mainItem?.twoHanded);
                const canEquip = hasReqPassive && !blockedBy2H;

                return (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-xl border bg-slate-950/75 p-3.5"
                    style={{
                      borderColor: isEquipped ? rarity.color : 'rgba(51,65,85,0.75)',
                    }}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-bold" style={{ color: rarity.color }}>
                              {item.name}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                              {EQUIP_SLOT_META[item.slot].short}
                            </span>
                            {item.twoHanded && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                双手
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">{item.englishName}</div>
                        </div>
                        {isEquipped && (
                          <span className="shrink-0 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                            穿戴中
                          </span>
                        )}
                      </div>

                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        {item.description}
                      </p>

                      <div className="mt-2 flex flex-wrap gap-1">
                        {formatItemBonuses(item).map((tag) => (
                          <span
                            key={tag}
                            className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>

                      {reqPassive && (
                        <div
                          className={`mt-2 flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                            hasReqPassive
                              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                              : 'border-rose-500/45 bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {hasReqPassive ? (
                            <Shield className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Lock className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>
                            被动前提：【{reqPassive.name}】{hasReqPassive ? '（已满足）' : '（未装备）'}
                          </span>
                        </div>
                      )}

                      {item.futurePassiveHint && (
                        <div className="mt-1.5 text-[10px] text-slate-500">
                          💡 {item.futurePassiveHint}
                        </div>
                      )}
                    </div>

                    <div className="mt-3 border-t border-slate-800/80 pt-2.5">
                      {isEquipped ? (
                        <button
                          onClick={() => onUnequipSlot(item.slot)}
                          className="w-full rounded-lg border border-slate-700 bg-slate-800 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 cursor-pointer"
                        >
                          卸下装备
                        </button>
                      ) : (
                        <button
                          disabled={!canEquip}
                          onClick={() => onEquipItem(item.id)}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-600 to-indigo-600 py-1.5 text-xs font-bold text-white transition hover:brightness-110 disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-500 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {canEquip ? (
                            <>
                              <Check className="h-3.5 w-3.5" /> 立即装备
                            </>
                          ) : blockedBy2H ? (
                            '主手为双手武器，请先卸下或换单手'
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5" /> 缺少前置被动【{reqPassive?.name}】
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
