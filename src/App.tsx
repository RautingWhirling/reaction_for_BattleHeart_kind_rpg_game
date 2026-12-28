import {
  Backpack,
  BookMarked,
  BookOpen,
  Camera,
  ChevronDown,
  Coins,
  Compass,
  Crosshair,
  Crown,
  DoorOpen,
  Eye,
  MapPin,
  MessageCircle,
  Play,
  SlidersHorizontal,
  Sparkles,
  Swords,
  User,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ARENA_ENCOUNTER_PRESETS } from './core/bestiary/monsterCatalog';
import { LEGACY_SKILLS_BY_ID } from './core/legacy/skillCatalog';
import type { LegacyDamageType } from './core/legacy/types';
import {
  HERO_LIST,
  type HeroId,
  SHOWCASE_ANIM_PRESETS,
  WEAPON_LOADOUT_LIST,
  type WeaponLoadoutId,
} from './showcase/AssetCatalog';
import type { BuildingDoorHook, CityDistrictDef } from './showcase/GrandCityBuilder';
import {
  type ArenaMode,
  ShowcaseEngine,
  type ShowcaseFloatingText,
  type ShowcaseUiState,
} from './showcase/ShowcaseEngine';
import { LegacyBestiaryModal } from './ui/LegacyBestiaryModal';
import { LegacyEquipmentModal } from './ui/LegacyEquipmentModal';
import { LegacySkillBookModal } from './ui/LegacySkillBookModal';
import { LegacySkillIcon } from './ui/LegacySkillIcon';
import { LegacyStatsModal } from './ui/LegacyStatsModal';

interface ToastItem {
  id: number;
  text: string;
}

interface DialogueState {
  id: string;
  name: string;
  title: string;
  greeting: string;
}

interface DoorGatewayState {
  id: string;
  buildingName: string;
  englishName: string;
  interiorSceneId: string;
  districtTier: BuildingDoorHook['districtTier'];
  category: BuildingDoorHook['category'];
  description: string;
  plannedFeatures: string[];
  implemented: boolean;
  quickAction?: BuildingDoorHook['quickAction'];
}

const ANIM_CATEGORIES = ['基础', '近战', '法术/远程', '受击/交互'] as const;

export function App() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<ShowcaseEngine | null>(null);

  const [ui, setUi] = useState<ShowcaseUiState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuTab, setMenuTab] = useState<'world' | 'wardrobe' | 'settings'>('world');
  const [mapMenuOpen, setMapMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<
    null | 'skills' | 'stats' | 'equipment' | 'bestiary'
  >(null);
  const [dialogue, setDialogue] = useState<DialogueState | null>(null);
  const [dialogueReply, setDialogueReply] = useState<string | null>(null);
  const [activeDoor, setActiveDoor] = useState<DoorGatewayState | null>(null);
  const [hoveredSkillSlot, setHoveredSkillSlot] = useState<number | null>(null);
  const [animTab, setAnimTab] = useState<(typeof ANIM_CATEGORIES)[number]>('近战');
  const [muted, setMuted] = useState(false);
  const [floatingTexts, setFloatingTexts] = useState<ShowcaseFloatingText[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [districtBanner, setDistrictBanner] = useState<CityDistrictDef | null>(null);
  const lastDistrictIdRef = useRef<string | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(1);

  const pushToast = useCallback((text: string) => {
    setToasts((prev) => {
      if (prev.some((t) => t.text === text)) return prev;
      const id = toastSeqRef.current++;
      window.setTimeout(() => {
        setToasts((cur) => cur.filter((t) => t.id !== id));
      }, 3400);
      return [...prev.slice(-2), { id, text }];
    });
  }, []);

  const pushFloatingText = useCallback((item: ShowcaseFloatingText) => {
    setFloatingTexts((prev) => [...prev.slice(-24), item]);
    window.setTimeout(
      () => {
        setFloatingTexts((prev) => prev.filter((f) => f.id !== item.id));
      },
      item.variant === 'crit' ? 1100 : 920
    );
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new ShowcaseEngine(el, {
      onState: setUi,
      onFloatingText: pushFloatingText,
      onToast: pushToast,
      onOpenNpcDialogue: (npc) => {
        setActiveDoor(null);
        setDialogueReply(null);
        setDialogue(npc);
      },
      onOpenBuildingDoor: (door) => {
        setDialogue(null);
        setActiveDoor(door);
      },
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, [pushFloatingText, pushToast]);

  // Skyrim-style transient district arrival banner whenever crossing into a new district
  useEffect(() => {
    const cur = ui?.currentDistrict;
    if (!cur || !ui?.ready) return;
    if (lastDistrictIdRef.current !== cur.id) {
      lastDistrictIdRef.current = cur.id;
      setDistrictBanner(cur);
      if (bannerTimerRef.current) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => {
        setDistrictBanner(null);
      }, 2800);
    }
  }, [ui?.currentDistrict, ui?.ready]);

  // Global hotkeys K (Skillbook), C (Character Stats), I (Equipment), M (Map Menu), & Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === 'KeyK') {
        setDialogue(null);
        setMapMenuOpen(false);
        setActiveModal((prev) => (prev === 'skills' ? null : 'skills'));
      } else if (e.code === 'KeyC') {
        setDialogue(null);
        setMapMenuOpen(false);
        setActiveModal((prev) => (prev === 'stats' ? null : 'stats'));
      } else if (e.code === 'KeyI') {
        setDialogue(null);
        setMapMenuOpen(false);
        setActiveModal((prev) => (prev === 'equipment' ? null : 'equipment'));
      } else if (e.code === 'KeyB') {
        setDialogue(null);
        setMapMenuOpen(false);
        setActiveModal((prev) => (prev === 'bestiary' ? null : 'bestiary'));
      } else if (e.code === 'KeyM') {
        setMapMenuOpen((v) => !v);
      } else if (e.code === 'Escape') {
        setActiveModal(null);
        setDialogue(null);
        setActiveDoor(null);
        setMapMenuOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleHeroChange = (id: HeroId) => void engineRef.current?.setHero(id);
  const handleLoadoutChange = (id: WeaponLoadoutId) => void engineRef.current?.setWeaponLoadout(id);

  const handleToggleMute = () => {
    if (!engineRef.current) return;
    engineRef.current.sound.muted = !engineRef.current.sound.muted;
    setMuted(engineRef.current.sound.muted);
  };

  const filteredAnims = SHOWCASE_ANIM_PRESETS.filter((a) => a.category === animTab);
  const viewportCursor =
    ui?.hoverKind === 'enemy'
      ? 'cursor-crosshair'
      : ui?.hoverKind === 'interactable'
        ? 'cursor-pointer'
        : 'cursor-default';

  const hoveredSkillId =
    ui && hoveredSkillSlot !== null ? ui.equippedActives[hoveredSkillSlot] : null;
  const hoveredSkillDef = hoveredSkillId ? LEGACY_SKILLS_BY_ID[hoveredSkillId] : null;
  const hoveredSlotCheck =
    ui && hoveredSkillSlot !== null ? ui.activeSlotChecks[hoveredSkillSlot] : null;

  const groupedDistricts: Array<{ tier: CityDistrictDef['tier']; list: CityDistrictDef[] }> = ui
    ? (['云区', '风区', '平民区'] as const).map((tier) => ({
        tier,
        list: ui.districts.filter((d) => d.tier === tier),
      }))
    : [];

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      {/* Three.js 3D Viewport */}
      <div ref={containerRef} className={`h-full w-full ${viewportCursor}`} />

      {/* Loading Overlay */}
      {(!ui || !ui.ready) && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/92 backdrop-blur-md">
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-amber-400/30 border-t-amber-400" />
          <p className="mt-4 text-sm font-semibold text-amber-200">
            正在构筑「白漫城」环形三层 PBR 主城与 156 技能引擎...
          </p>
        </div>
      )}

      {/* Floating Damage & Status Numbers */}
      <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
        {floatingTexts.map((ft) => {
          const cls =
            ft.variant === 'crit'
              ? 'floating-crit-anim text-2xl font-black text-amber-300 drop-shadow-[0_2px_6px_rgba(245,158,11,0.95)]'
              : ft.variant === 'magic'
                ? 'floating-text-anim text-lg font-bold text-sky-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                : ft.variant === 'poison'
                  ? 'floating-text-anim text-base font-bold text-emerald-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                  : ft.variant === 'heal'
                    ? 'floating-text-anim text-base font-extrabold text-green-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                    : ft.variant === 'player_hit'
                      ? 'floating-text-anim text-base font-extrabold text-rose-400 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                      : ft.variant === 'loot'
                        ? 'floating-text-anim text-sm font-extrabold text-amber-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                        : ft.variant === 'status'
                          ? 'floating-text-anim text-xs font-bold text-purple-200 drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]'
                          : 'floating-text-anim text-base font-bold text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]';
          return (
            <div
              key={ft.id}
              className={`absolute whitespace-nowrap ${cls}`}
              style={{ left: `${ft.x}px`, top: `${ft.y}px` }}
            >
              {ft.text}
            </div>
          );
        })}
      </div>

      {/* Toast Notifications */}
      <div className="pointer-events-none fixed left-1/2 top-36 z-20 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="rounded-full border border-amber-400/50 bg-slate-950/88 px-4 py-1.5 text-xs font-semibold text-amber-200 shadow-xl backdrop-blur-md"
          >
            {t.text}
          </div>
        ))}
      </div>

      {ui && (
        <>
          {/* === SIMPLIFIED IMMERSIVE TOP BAR (>88% pure 3D unobstructed view!) === */}
          <div className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-start justify-between gap-2 px-3.5 py-3">
            {/* Top-Left: Minimal Player Crest + Whiterun Landmark Fast-Travel Selector */}
            <div className="pointer-events-auto relative flex items-center gap-2">
              <div className="flex items-center gap-2 rounded-xl border border-slate-700/75 bg-slate-950/78 px-2.5 py-1.5 shadow-lg backdrop-blur-md">
                <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-amber-500 to-orange-600 font-mono text-[11px] font-black text-slate-950">
                  {ui.level}
                </div>
                <span className="flex items-center gap-1 font-mono text-xs font-bold text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  {ui.gold}
                </span>
              </div>

              <button
                onClick={() => setMapMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-slate-950/80 px-3 py-1.5 text-xs font-bold text-amber-100 shadow-lg backdrop-blur-md transition hover:border-amber-300 cursor-pointer"
              >
                <Compass className="h-3.5 w-3.5 text-amber-400" />
                <span>
                  {ui.currentDistrict
                    ? `${ui.currentDistrict.tier} · ${ui.currentDistrict.name}`
                    : '白漫城'}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              <button
                onClick={() => engineRef.current?.resetCameraView('panorama')}
                title="全城鸟瞰视角"
                className="flex items-center gap-1 rounded-xl border border-slate-700/75 bg-slate-950/78 px-2.5 py-1.5 text-xs font-semibold text-sky-200 shadow-lg backdrop-blur-md hover:border-sky-400/70 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 text-sky-400" />
                鸟瞰
              </button>

              {/* Landmark Quick-Travel Popover */}
              {mapMenuOpen && (
                <div className="absolute left-0 top-11 z-30 w-72 rounded-2xl border border-amber-400/40 bg-slate-950/94 p-3 shadow-2xl backdrop-blur-md">
                  <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
                    <span className="text-xs font-bold text-amber-300">
                      🗺 白漫城 · 地标快速传送 (M)
                    </span>
                    <button
                      onClick={() => setMapMenuOpen(false)}
                      className="rounded p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {groupedDistricts.map((grp) => (
                      <div key={grp.tier}>
                        <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {grp.tier}
                        </div>
                        <div className="grid grid-cols-1 gap-1">
                          {grp.list.map((d) => {
                            const active = ui.currentDistrict?.id === d.id;
                            return (
                              <button
                                key={d.id}
                                onClick={() => {
                                  engineRef.current?.teleportToDistrict(d.id);
                                  setMapMenuOpen(false);
                                }}
                                className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                                  active
                                    ? 'border-amber-400/70 bg-amber-500/15 text-amber-200'
                                    : 'border-slate-800 bg-slate-900/75 text-slate-200 hover:border-slate-600 hover:bg-slate-800'
                                }`}
                              >
                                <span className="flex items-center gap-1.5 font-semibold">
                                  <MapPin className="h-3 w-3 text-amber-400" />
                                  {d.name}
                                </span>
                                {active && (
                                  <span className="text-[10px] text-amber-300">当前</span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Top-Right: Clean Core RPG Buttons (Skills / Bestiary / Gear / Character / Menu) */}
            <div className="pointer-events-auto flex items-center gap-1.5">
              <button
                onClick={() => setActiveModal('skills')}
                className="flex items-center gap-1 rounded-xl border border-purple-500/50 bg-slate-950/80 px-2.5 py-1.5 text-xs font-bold text-purple-200 shadow-lg backdrop-blur-md hover:border-purple-400 cursor-pointer"
              >
                <BookOpen className="h-3.5 w-3.5 text-purple-300" />
                技能 (K)
              </button>

              <button
                onClick={() => setActiveModal('bestiary')}
                className="flex items-center gap-1 rounded-xl border border-emerald-500/50 bg-slate-950/80 px-2.5 py-1.5 text-xs font-bold text-emerald-200 shadow-lg backdrop-blur-md hover:border-emerald-400 cursor-pointer"
              >
                <BookMarked className="h-3.5 w-3.5 text-emerald-300" />
                图鉴 (B)
              </button>

              <button
                onClick={() => setActiveModal('equipment')}
                className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs font-bold text-sky-200 shadow-lg backdrop-blur-md hover:border-sky-400/70 cursor-pointer"
              >
                <Backpack className="h-3.5 w-3.5 text-sky-300" />
                装备 (I)
              </button>

              <button
                onClick={() => setActiveModal('stats')}
                className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/80 px-2.5 py-1.5 text-xs font-bold text-slate-100 shadow-lg backdrop-blur-md hover:border-amber-400/70 cursor-pointer"
              >
                <User className="h-3.5 w-3.5 text-amber-400" />
                角色 (C)
                {!ui.settings.sandboxMode && ui.attributePoints > 0 && (
                  <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] text-slate-950">
                    {ui.attributePoints}
                  </span>
                )}
              </button>

              <button
                onClick={() => setMenuOpen((v) => !v)}
                className={`flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold shadow-lg backdrop-blur-md transition cursor-pointer ${
                  menuOpen
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700/80 bg-slate-950/80 text-slate-200 hover:border-slate-500'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
                菜单
              </button>
            </div>
          </div>

          {/* === SKYRIM-STYLE TRANSIENT DISTRICT ARRIVAL BANNER === */}
          {districtBanner && !ui.selected && (
            <div className="pointer-events-none fixed left-1/2 top-16 z-20 flex -translate-x-1/2 flex-col items-center text-center">
              <div className="text-[10px] font-bold tracking-[0.28em] text-amber-300/90 drop-shadow">
                {districtBanner.tier}
              </div>
              <div className="mt-0.5 flex items-center gap-3">
                <span className="h-px w-10 bg-gradient-to-r from-transparent to-amber-300/80" />
                <span className="text-lg font-extrabold tracking-wide text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                  {districtBanner.name}
                </span>
                <span className="h-px w-10 bg-gradient-to-l from-transparent to-amber-300/80" />
              </div>
              <div className="mt-0.5 text-[11px] text-slate-200/90 drop-shadow">
                {districtBanner.subtitle}
              </div>
            </div>
          )}

          {/* === TOP-CENTER UNIFIED SELECTION & INTERACTION CARD === */}
          {ui.selected && (
            <div
              className="pointer-events-auto fixed left-1/2 top-16 z-20 flex -translate-x-1/2 items-center gap-3 rounded-2xl border bg-slate-950/90 px-4 py-2 shadow-2xl backdrop-blur-md"
              style={{
                borderColor:
                  ui.selected.kind === 'enemy'
                    ? 'rgba(244,63,94,0.75)'
                    : ui.selected.kind === 'door'
                      ? 'rgba(245,158,11,0.85)'
                      : 'rgba(56,189,248,0.75)',
              }}
            >
              {ui.selected.kind === 'enemy' ? (
                <>
                  <Crosshair className="h-4 w-4 shrink-0 text-rose-400" />
                  <div className="w-64">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-bold text-rose-200">
                        <span>{ui.selected.name}</span>
                        {ui.selected.tier === 'elite' && (
                          <span className="rounded bg-amber-500/25 px-1 py-0.5 text-[9px] font-extrabold text-amber-200">
                            精英
                          </span>
                        )}
                        {ui.selected.aggroTargetName && (
                          <span className="rounded border border-amber-400/50 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-amber-200">
                            仇恨：{ui.selected.aggroTargetName}
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-rose-300">
                        {ui.selected.hp}/{ui.selected.maxHp}
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full bg-gradient-to-r from-rose-600 to-red-400 transition-all duration-150"
                        style={{
                          width: `${Math.max(
                            0,
                            (ui.selected.hp / Math.max(1, ui.selected.maxHp)) * 100
                          )}%`,
                        }}
                      />
                    </div>
                    {/* Live Interruptible Monster Cast Bar */}
                    {ui.selected.activeCast && (
                      <div className="mt-1.5 rounded-lg border border-amber-400/60 bg-amber-950/60 px-2 py-1">
                        <div className="flex items-center justify-between text-[10px] font-bold text-amber-200">
                          <span>⚠ 正在施法：{ui.selected.activeCast.abilityName}</span>
                          <span className="font-mono">
                            {Math.max(
                              0,
                              ui.selected.activeCast.totalCastTime - ui.selected.activeCast.elapsed
                            ).toFixed(1)}
                            s
                          </span>
                        </div>
                        <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-900">
                          <div
                            className="h-full bg-gradient-to-r from-amber-500 to-orange-400 transition-all duration-75"
                            style={{
                              width: `${Math.min(
                                100,
                                (ui.selected.activeCast.elapsed /
                                  Math.max(0.05, ui.selected.activeCast.totalCastTime)) *
                                  100
                              )}%`,
                            }}
                          />
                        </div>
                      </div>
                    )}
                    {/* Elemental Weakness / Resistance Hints */}
                    {Object.keys(ui.selected.affinities).length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {(
                          Object.entries(ui.selected.affinities) as Array<[LegacyDamageType, number]>
                        ).map(([sch, mult]) => {
                          const nameMap: Record<LegacyDamageType, string> = {
                            physical: '物',
                            fire: '火',
                            ice: '冰',
                            lightning: '雷',
                            holy: '圣',
                            unholy: '暗',
                            poison: '毒',
                          };
                          const weak = mult > 1.05;
                          return (
                            <span
                              key={sch}
                              className={`rounded px-1 py-0.5 text-[9px] font-bold ${
                                weak
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-800 text-slate-400'
                              }`}
                            >
                              {weak ? `弱${nameMap[sch]}` : `抗${nameMap[sch]}`}
                            </span>
                          );
                        })}
                      </div>
                    )}
                    <div className="mt-1 flex items-center justify-between text-[10px]">
                      <span className="font-mono text-slate-400">
                        {ui.selected.distance.toFixed(1)}m / 射程 {ui.selected.requiredRange.toFixed(1)}m
                      </span>
                      <span
                        className={
                          ui.selected.isHeroMoving
                            ? 'text-sky-300'
                            : ui.isStealthed
                              ? 'font-bold text-purple-300'
                              : ui.selected.inRange
                                ? 'font-bold text-emerald-300'
                                : 'text-amber-300'
                        }
                      >
                        {ui.selected.isHeroMoving
                          ? '移动中'
                          : ui.isStealthed
                            ? '潜行中'
                            : ui.selected.inRange
                              ? '自动攻击中'
                              : '走近进入射程'}
                      </span>
                    </div>
                    {ui.selected.statuses.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {ui.selected.statuses.map((st) => (
                          <span
                            key={st.id}
                            className="rounded border border-purple-500/50 bg-purple-950/75 px-1.5 py-0.5 text-[9px] font-semibold text-purple-200"
                          >
                            {st.name}
                            {st.stacks > 1 ? ` x${st.stacks}` : ''}
                            {st.duration < 200 ? ` ${st.duration.toFixed(1)}s` : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <>
                  {ui.selected.kind === 'npc' ? (
                    <MessageCircle className="h-4 w-4 shrink-0 text-sky-400" />
                  ) : ui.selected.kind === 'door' ? (
                    <DoorOpen className="h-4 w-4 shrink-0 text-amber-400" />
                  ) : (
                    <Sparkles className="h-4 w-4 shrink-0 text-amber-400" />
                  )}
                  <div className="min-w-[165px]">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-bold text-sky-100">{ui.selected.name}</span>
                      {ui.selected.kind === 'npc' && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[10px] text-sky-300">
                          {ui.selected.title}
                        </span>
                      )}
                      {ui.selected.kind === 'door' && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                          {ui.selected.category} · 室内入口
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                      距离 {ui.selected.distance.toFixed(1)}m / 互动 {ui.selected.requiredRange.toFixed(1)}m
                    </div>
                  </div>

                  <button
                    disabled={!ui.selected.canInteract}
                    onClick={() => engineRef.current?.triggerSelectedInteraction()}
                    className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      ui.selected.canInteract
                        ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 shadow-lg hover:brightness-110 cursor-pointer'
                        : 'border border-slate-700 bg-slate-800/80 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    {ui.selected.kind === 'npc'
                      ? ui.selected.canInteract
                        ? '对话 (E)'
                        : '请走近'
                      : ui.selected.kind === 'door'
                        ? ui.selected.canInteract
                          ? '进入建筑 (E)'
                          : '请走近门口'
                        : ui.selected.canInteract
                          ? '开启宝箱 (E)'
                          : '请走近'}
                  </button>
                </>
              )}

              <button
                onClick={() => engineRef.current?.clearSelection()}
                title="取消选中 (Esc)"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* === CONSOLIDATED RIGHT MENU DRAWER (World / Wardrobe / Settings) === */}
          {menuOpen && (
            <aside className="fixed bottom-24 right-3.5 top-16 z-30 flex w-[288px] flex-col overflow-hidden rounded-2xl border border-slate-700/85 bg-slate-950/92 shadow-2xl backdrop-blur-md">
              <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5">
                <div className="flex gap-1">
                  {(
                    [
                      ['world', '演武/镜头'],
                      ['wardrobe', '外形换装'],
                      ['settings', '系统设置'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setMenuTab(id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition cursor-pointer ${
                        menuTab === id
                          ? 'bg-amber-500 text-slate-950'
                          : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  onClick={() => setMenuOpen(false)}
                  className="rounded p-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-3.5">
                {menuTab === 'world' && (
                  <>
                    <div>
                      <h3 className="mb-2 text-xs font-bold text-rose-300">
                        勇士工会 · 演武场生态编队
                      </h3>
                      <div className="grid grid-cols-1 gap-1.5">
                        {ARENA_ENCOUNTER_PRESETS.map((enc) => (
                          <button
                            key={enc.id}
                            onClick={() => void engineRef.current?.spawnArenaEnemies(enc.id as ArenaMode)}
                            className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-left text-xs font-bold transition cursor-pointer ${
                              ui.arenaMode === enc.id
                                ? 'border-rose-400 bg-rose-600/25 text-rose-100'
                                : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                            }`}
                          >
                            <span className="flex items-center gap-1.5">
                              <Swords className="h-3.5 w-3.5 text-amber-400" />
                              {enc.name}
                            </span>
                            <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-amber-200">
                              {enc.badge}
                            </span>
                          </button>
                        ))}
                      </div>
                      <div className="mt-2 grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => {
                            engineRef.current?.teleportToDistrict('jorrvaskr');
                            setMenuOpen(false);
                          }}
                          className="rounded-xl border border-amber-400/40 bg-amber-500/15 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                        >
                          传送演武场
                        </button>
                        <button
                          onClick={() => {
                            setMenuOpen(false);
                            setActiveModal('bestiary');
                          }}
                          className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                        >
                          打开怪兽图鉴 (B)
                        </button>
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-bold text-sky-300">镜头视角与音频</h3>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => {
                            engineRef.current?.updateSettings({ cameraFollowHero: true });
                            engineRef.current?.resetCameraView('overview');
                          }}
                          className="rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-slate-200 hover:border-sky-400 cursor-pointer"
                        >
                          冒险俯视
                        </button>
                        <button
                          onClick={() => engineRef.current?.resetCameraView('panorama')}
                          className="rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-sky-200 hover:border-sky-400 cursor-pointer"
                        >
                          全城鸟瞰
                        </button>
                        <button
                          onClick={() => engineRef.current?.resetCameraView('closeup')}
                          className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-amber-200 hover:border-amber-400 cursor-pointer"
                        >
                          <Camera className="h-3.5 w-3.5" />
                          角色特写
                        </button>
                        <button
                          onClick={handleToggleMute}
                          className="flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-900 py-2 text-xs font-semibold text-slate-200 hover:border-slate-500 cursor-pointer"
                        >
                          {muted ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5 text-rose-400" /> 已静音
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5 text-emerald-400" /> 音效开启
                            </>
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-2.5 text-[11px] leading-relaxed text-slate-400">
                      <div className="font-bold text-slate-200">基础操作</div>
                      <div>• 左键地面：三层阶梯 A* 寻路移动</div>
                      <div>• 右键拖拽 / Q / 方向键：360° 旋转镜头</div>
                      <div>• 滚轮缩放；1~8 放技能；M 开地标传送</div>
                    </div>
                  </>
                )}

                {menuTab === 'wardrobe' && (
                  <>
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-xs font-bold text-amber-300">英雄外形</h3>
                        <div className="flex gap-1 text-[10px]">
                          <button
                            onClick={() => engineRef.current?.setShowHelmet(!ui.showHelmet)}
                            className={`rounded border px-1.5 py-0.5 cursor-pointer ${
                              ui.showHelmet
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                : 'border-slate-700 text-slate-400'
                            }`}
                          >
                            头盔
                          </button>
                          <button
                            onClick={() => engineRef.current?.setShowCape(!ui.showCape)}
                            className={`rounded border px-1.5 py-0.5 cursor-pointer ${
                              ui.showCape
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                                : 'border-slate-700 text-slate-400'
                            }`}
                          >
                            披风
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {HERO_LIST.map((h) => {
                          const active = ui.heroId === h.id;
                          return (
                            <button
                              key={h.id}
                              onClick={() => handleHeroChange(h.id)}
                              className={`rounded-xl border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                                active
                                  ? 'bg-slate-800 text-white'
                                  : 'border-slate-800 bg-slate-900/70 text-slate-300'
                              }`}
                              style={{ borderColor: active ? h.color : undefined }}
                            >
                              <div className="font-bold">{h.name}</div>
                              <div className="text-[10px] text-slate-400">{h.englishName}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-bold text-sky-300">武器快捷预设</h3>
                      <div className="grid grid-cols-1 gap-1.5">
                        {WEAPON_LOADOUT_LIST.map((w) => {
                          const active = ui.loadoutId === w.id;
                          return (
                            <button
                              key={w.id}
                              onClick={() => handleLoadoutChange(w.id)}
                              className={`flex items-center justify-between rounded-xl border px-2.5 py-1.5 text-left text-xs transition cursor-pointer ${
                                active
                                  ? 'bg-slate-800 text-white'
                                  : 'border-slate-800 bg-slate-900/70 text-slate-300'
                              }`}
                              style={{ borderColor: active ? w.color : undefined }}
                            >
                              <span className="font-bold" style={{ color: active ? w.color : undefined }}>
                                {w.name}
                              </span>
                              <span className="text-[10px] text-slate-400">{w.attackRange}m</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-bold text-purple-300">动作切片预览</h3>
                      <div className="mb-2 flex gap-1">
                        {ANIM_CATEGORIES.map((cat) => (
                          <button
                            key={cat}
                            onClick={() => setAnimTab(cat)}
                            className={`flex-1 rounded-lg py-1 text-[10px] font-semibold cursor-pointer ${
                              animTab === cat ? 'bg-purple-600 text-white' : 'bg-slate-900 text-slate-400'
                            }`}
                          >
                            {cat}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {filteredAnims.map((a) => (
                          <button
                            key={a.clip}
                            onClick={() => engineRef.current?.playPreviewAnimation(a.clip, a.loop)}
                            className="flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-300 hover:border-purple-500/50 cursor-pointer"
                          >
                            <Play className="h-3 w-3 shrink-0 text-purple-400" />
                            <span className="truncate">{a.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </>
                )}

                {menuTab === 'settings' && (
                  <div className="space-y-2.5 text-xs">
                    <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-2.5">
                      <div className="mb-1.5 font-semibold text-amber-200">
                        角色体型比例（实时骨骼重塑）
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() =>
                            engineRef.current?.updateSettings({ proportionMode: 'heroic' })
                          }
                          className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                            ui.settings.proportionMode === 'heroic'
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                          }`}
                        >
                          英雄写实（战斗之心）
                        </button>
                        <button
                          onClick={() =>
                            engineRef.current?.updateSettings({ proportionMode: 'chibi' })
                          }
                          className={`rounded-lg border py-1.5 text-[11px] font-bold transition cursor-pointer ${
                            ui.settings.proportionMode === 'chibi'
                              ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                              : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:text-white'
                          }`}
                        >
                          经典 Q 版比例
                        </button>
                      </div>
                    </div>

                    {[
                      {
                        label: '沙盒测试模式（全属性 55）',
                        checked: ui.settings.sandboxMode,
                        onChange: (v: boolean) =>
                          engineRef.current?.updateSettings({ sandboxMode: v }),
                      },
                      {
                        label: '点选目标时自动走近',
                        checked: ui.settings.autoMoveOnSelect,
                        onChange: (v: boolean) =>
                          engineRef.current?.updateSettings({ autoMoveOnSelect: v }),
                      },
                      {
                        label: '镜头平滑跟随主角',
                        checked: ui.settings.cameraFollowHero,
                        onChange: (v: boolean) =>
                          engineRef.current?.updateSettings({ cameraFollowHero: v }),
                      },
                      {
                        label: '显示 A* 寻路网格（调试）',
                        checked: ui.settings.showNavGrid,
                        onChange: (v: boolean) =>
                          engineRef.current?.updateSettings({ showNavGrid: v }),
                      },
                      {
                        label: '显示角色骨骼透视（调试）',
                        checked: ui.showSkeleton,
                        onChange: (v: boolean) => engineRef.current?.setShowSkeleton(v),
                      },
                    ].map((row) => (
                      <label
                        key={row.label}
                        className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/75 px-3 py-2.5 cursor-pointer"
                      >
                        <span className="font-semibold text-slate-200">{row.label}</span>
                        <input
                          type="checkbox"
                          checked={row.checked}
                          onChange={(e) => row.onChange(e.target.checked)}
                          className="h-4 w-4 accent-amber-500"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* === STREAMLINED BOTTOM BATTLEHEART LEGACY 8+8 SKILL BAR === */}
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex flex-col items-center gap-1.5 p-2.5">
            {ui.activeCast && (
              <div className="w-64 rounded-xl border border-amber-400/70 bg-slate-950/90 px-3 py-1.5 shadow-xl backdrop-blur-md">
                <div className="flex items-center justify-between text-[11px] font-bold">
                  <span style={{ color: ui.activeCast.color }}>
                    ⚡ {ui.activeCast.skillName}
                  </span>
                  <span className="font-mono text-amber-200">
                    {Math.max(0, ui.activeCast.totalCastTime - ui.activeCast.elapsed).toFixed(2)}s
                  </span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.min(
                        100,
                        (ui.activeCast.elapsed / Math.max(0.01, ui.activeCast.totalCastTime)) * 100
                      )}%`,
                      backgroundColor: ui.activeCast.color,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Compact Buffs / Multi-Companion 5-Slot Roster / Corpses */}
            {(ui.heroStatuses.length > 0 ||
              ui.stats.inVictoryBanner ||
              ui.stats.inSmokeBomb ||
              ui.companions.length > 0 ||
              ui.corpseCount > 0) && (
              <div className="pointer-events-auto flex max-w-4xl flex-wrap justify-center gap-1.5">
                {ui.companions.length > 0 && (
                  <span className="rounded-lg border border-emerald-400/60 bg-slate-950/88 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300 backdrop-blur-md">
                    召唤槽 {ui.usedSummonSlots}/{ui.maxSummonSlots}
                  </span>
                )}
                {ui.companions.map((c) => {
                  const icon = c.kind === 'wolf' ? '🐺' : c.kind === 'mummy' ? '🧟' : '💀';
                  const durLabel = Number.isFinite(c.duration)
                    ? c.duration >= 60
                      ? `${Math.floor(c.duration / 60)}m${Math.floor(c.duration % 60)}s`
                      : `${Math.ceil(c.duration)}s`
                    : '∞';
                  return (
                    <span
                      key={c.id}
                      className="flex items-center gap-1 rounded-lg border border-teal-400/70 bg-teal-500/20 px-2 py-0.5 text-[11px] font-bold text-teal-100 backdrop-blur-md"
                    >
                      <span>
                        {icon} {c.name} {c.hp}/{c.maxHp} ({durLabel} · 占{c.slotCost}格)
                        {c.abilities.includes('aura_of_disease') ? ' ☣' : ''}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          engineRef.current?.dismissCompanion(c.id);
                        }}
                        title={`解散 ${c.name}`}
                        className="relative z-30 ml-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-slate-900/85 text-xs font-bold text-rose-300 transition hover:bg-rose-600 hover:text-white cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
                {ui.corpseCount > 0 && (
                  <span className="rounded-lg border border-purple-400/65 bg-purple-950/75 px-2 py-0.5 text-[11px] font-bold text-purple-200 backdrop-blur-md">
                    ☠ 尸骸 x{ui.corpseCount}
                  </span>
                )}
                {ui.stats.inVictoryBanner && (
                  <span className="rounded-lg border border-amber-400/70 bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-200 backdrop-blur-md">
                    🚩 胜利战旗
                  </span>
                )}
                {ui.stats.inSmokeBomb && (
                  <span className="rounded-lg border border-slate-400/70 bg-slate-600/35 px-2 py-0.5 text-[11px] font-bold text-slate-200 backdrop-blur-md">
                    💨 烟雾弹遮蔽
                  </span>
                )}
                {ui.heroStatuses.map((st) => (
                  <span
                    key={st.id}
                    className="rounded-lg border border-sky-400/60 bg-slate-950/88 px-2 py-0.5 text-[11px] font-semibold text-sky-200 backdrop-blur-md"
                  >
                    {st.name}
                    {st.charges !== undefined
                      ? ` x${st.charges}`
                      : Number.isFinite(st.duration)
                        ? ` (${st.duration.toFixed(1)}s)`
                        : ' (∞)'}
                  </span>
                ))}
              </div>
            )}

            {/* Hovered Skill Tooltip */}
            {hoveredSkillDef && (
              <div className="pointer-events-none w-[360px] rounded-xl border border-slate-600/90 bg-slate-950/95 p-3 text-xs shadow-2xl backdrop-blur-md">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold" style={{ color: hoveredSkillDef.color }}>
                    {hoveredSkillDef.name}{' '}
                    <span className="text-[11px] font-normal text-slate-400">
                      {hoveredSkillDef.englishName}
                    </span>
                  </span>
                  <div className="flex items-center gap-1.5 font-mono text-[11px]">
                    {hoveredSkillDef.castTime ? (
                      <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
                        前摇 {hoveredSkillDef.castTime.toFixed(2)}s
                      </span>
                    ) : null}
                    <span className="text-sky-300">CD {hoveredSkillDef.cooldown}s</span>
                  </div>
                </div>
                <p className="mt-1 leading-relaxed text-slate-200">{hoveredSkillDef.description}</p>
                {hoveredSlotCheck && !hoveredSlotCheck.ok && hoveredSlotCheck.reason && (
                  <p className="mt-1.5 font-semibold text-amber-300">⚠ {hoveredSlotCheck.reason}</p>
                )}
              </div>
            )}

            {/* Compact Main Action Bar */}
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 rounded-2xl border border-slate-700/75 bg-slate-950/84 px-3.5 py-2 shadow-2xl backdrop-blur-md">
              {/* Hero HP + Aegis Bar */}
              <div className="w-36">
                <div className="mb-0.5 flex justify-between text-[11px] font-bold">
                  <span className="text-rose-300">
                    HP
                    {ui.aegisShield > 0 ? (
                      <span className="ml-1 text-cyan-300">+🛡{ui.aegisShield}</span>
                    ) : null}
                  </span>
                  <span className="font-mono text-rose-200">
                    {ui.hp}/{ui.maxHp}
                  </span>
                </div>
                <div className="relative h-2.5 w-full overflow-hidden rounded-full border border-slate-700 bg-slate-900">
                  <div
                    className="h-full bg-gradient-to-r from-rose-700 to-rose-500 transition-all duration-150"
                    style={{
                      width: `${Math.min(100, (ui.hp / Math.max(1, ui.maxHp)) * 100)}%`,
                    }}
                  />
                  {ui.aegisShield > 0 && (
                    <div
                      className="absolute inset-y-0 left-0 bg-cyan-400/65 transition-all duration-150"
                      style={{
                        width: `${Math.min(
                          100,
                          (ui.aegisShield / Math.max(1, ui.aegisMaxShield || ui.maxHp)) * 100
                        )}%`,
                      }}
                    />
                  )}
                </div>
              </div>

              {/* 8 Active Skill Slots */}
              <div className="flex items-center gap-1.5">
                {ui.equippedActives.map((sid, idx) => {
                  const def = sid ? LEGACY_SKILLS_BY_ID[sid] : null;
                  const cd = sid ? ui.cooldowns[sid] ?? 0 : 0;
                  const maxCd = def ? Math.max(1, def.cooldown) : 1;
                  const cdPct = Math.min(100, (cd / maxCd) * 100);
                  const chk = ui.activeSlotChecks[idx];
                  const dimmed = Boolean(def && cd <= 0.05 && chk && !chk.ok);

                  return (
                    <button
                      key={idx}
                      onClick={() =>
                        def ? engineRef.current?.castSkillSlot(idx) : setActiveModal('skills')
                      }
                      onMouseEnter={() => setHoveredSkillSlot(idx)}
                      onMouseLeave={() => setHoveredSkillSlot(null)}
                      className="relative flex h-12 w-12 flex-col items-center justify-center overflow-hidden rounded-xl border-2 bg-slate-900/90 transition hover:scale-105 cursor-pointer"
                      style={{
                        borderColor: def ? def.color : 'rgba(71,85,105,0.5)',
                        opacity: dimmed ? 0.45 : 1,
                      }}
                    >
                      {def ? (
                        <>
                          <LegacySkillIcon iconKey={def.iconKey} className="h-4.5 w-4.5" color={def.color} />
                          <span className="mt-0.5 max-w-[44px] truncate text-[9px] font-semibold text-slate-200">
                            {def.name}
                          </span>
                        </>
                      ) : (
                        <span className="text-[9px] text-slate-600">+</span>
                      )}

                      <span className="absolute left-1 top-0.5 font-mono text-[8px] font-bold text-slate-400">
                        {idx + 1}
                      </span>

                      {cd > 0.05 && (
                        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/75">
                          <div
                            className="absolute inset-x-0 bottom-0 bg-slate-950/60"
                            style={{ height: `${cdPct}%` }}
                          />
                          <span className="relative z-10 font-mono text-[11px] font-bold text-white">
                            {cd.toFixed(1)}
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 8 Compact Passive Slots */}
              <div className="grid grid-cols-4 gap-1 border-l border-slate-800 pl-2.5">
                {ui.equippedPassives.map((pid, idx) => {
                  const def = pid ? LEGACY_SKILLS_BY_ID[pid] : null;
                  return (
                    <button
                      key={idx}
                      onClick={() => setActiveModal('skills')}
                      title={
                        def
                          ? `被动：${def.name} (${def.englishName}) — ${def.description}`
                          : `空被动槽 P${idx + 1}`
                      }
                      className="flex h-5.5 w-5.5 items-center justify-center rounded-md border bg-slate-900 transition hover:scale-110 cursor-pointer"
                      style={{ borderColor: def ? def.color : 'rgba(71,85,105,0.45)' }}
                    >
                      {def ? (
                        <LegacySkillIcon iconKey={def.iconKey} className="h-3 w-3" color={def.color} />
                      ) : (
                        <span className="text-[8px] text-slate-600">+</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* === MODALS === */}
          {activeModal === 'equipment' && (
            <LegacyEquipmentModal
              ui={ui}
              onEquipItem={(id) => void engineRef.current?.equipItem(id)}
              onUnequipSlot={(slot) => void engineRef.current?.unequipSlot(slot)}
              onOpenSkills={() => setActiveModal('skills')}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'skills' && (
            <LegacySkillBookModal
              ui={ui}
              onLearnSkill={(id) => engineRef.current?.learnSkill(id)}
              onEquipSkill={(idx, id, kind) => engineRef.current?.equipSkill(idx, id, kind)}
              onToggleSandbox={() =>
                engineRef.current?.updateSettings({ sandboxMode: !ui.settings.sandboxMode })
              }
              onUnlockAll={() => engineRef.current?.unlockAllReadySkills()}
              onOpenStats={() => setActiveModal('stats')}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'bestiary' && (
            <LegacyBestiaryModal
              bestiaryKills={ui.bestiaryKills}
              activeEncounterLabel={ui.activeEncounterLabel}
              onSpawnMonster={(id, count) => void engineRef.current?.spawnBestiaryMonster(id, count)}
              onLaunchEncounter={(mode) => {
                void engineRef.current?.spawnArenaEnemies(mode);
                engineRef.current?.teleportToDistrict('jorrvaskr');
              }}
              onClose={() => setActiveModal(null)}
            />
          )}

          {activeModal === 'stats' && (
            <LegacyStatsModal
              ui={ui}
              onAllocate={(k, n) => engineRef.current?.allocateAttr(k, n)}
              onReset={() => engineRef.current?.resetAttrs()}
              onToggleSandbox={() =>
                engineRef.current?.updateSettings({ sandboxMode: !ui.settings.sandboxMode })
              }
              onClose={() => setActiveModal(null)}
            />
          )}

          {/* === NPC DIALOGUE MODAL === */}
          {dialogue && (
            <div className="fixed inset-0 z-40 flex items-end justify-center bg-slate-950/55 p-6 backdrop-blur-[2px]">
              <div className="w-full max-w-xl rounded-2xl border border-amber-400/50 bg-slate-900/95 p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Crown className="h-4 w-4 text-amber-400" />
                      <h3 className="text-base font-bold text-amber-300">{dialogue.name}</h3>
                      <span className="rounded bg-amber-500/15 px-2 py-0.5 text-[11px] text-amber-200">
                        {dialogue.title}
                      </span>
                    </div>
                    <p className="mt-2.5 text-sm leading-relaxed text-slate-200">
                      “{dialogueReply ?? dialogue.greeting}”
                    </p>
                  </div>
                  <button
                    onClick={() => setDialogue(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-3">
                  <button
                    onClick={() => {
                      setDialogue(null);
                      setActiveModal('skills');
                    }}
                    className="rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
                  >
                    研习职业技能 (K)
                  </button>
                  <button
                    onClick={() => {
                      setDialogue(null);
                      setActiveModal('equipment');
                    }}
                    className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 cursor-pointer"
                  >
                    查看装备库 (I)
                  </button>
                  <button
                    onClick={() => {
                      setDialogue(null);
                      engineRef.current?.teleportToDistrict('jorrvaskr');
                    }}
                    className="rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    前往演武场试招
                  </button>
                  <button
                    onClick={() => setDialogue(null)}
                    className="ml-auto rounded-xl border border-slate-700 px-3.5 py-2 text-xs text-slate-300 hover:text-white cursor-pointer"
                  >
                    告辞 (Esc)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* === BUILDING INTERIOR GATEWAY HOOK MODAL === */}
          {activeDoor && (
            <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 p-6 backdrop-blur-sm">
              <div className="w-full max-w-lg rounded-2xl border border-amber-400/55 bg-slate-900/96 p-5 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <DoorOpen className="h-5 w-5 text-amber-400" />
                      <h3 className="text-lg font-extrabold text-amber-200">
                        {activeDoor.buildingName}
                      </h3>
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-bold text-amber-300">
                        {activeDoor.districtTier} · {activeDoor.category}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400">{activeDoor.englishName}</div>
                  </div>
                  <button
                    onClick={() => setActiveDoor(null)}
                    className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-3 text-sm leading-relaxed text-slate-200">
                  {activeDoor.description}
                </p>

                <div className="mt-3.5 rounded-xl border border-sky-500/35 bg-sky-950/35 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-sky-300">室内扩展接口（Interior Hook）</span>
                    <span className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] text-sky-200">
                      {activeDoor.interiorSceneId}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-300">
                    该建筑的独立 3D 室内场景钩子已注册就绪，后续接入室内关卡时将直接无缝切换进入。
                  </p>
                  <div className="mt-2 space-y-1">
                    {activeDoor.plannedFeatures.map((feat) => (
                      <div key={feat} className="flex items-center gap-1.5 text-xs text-slate-200">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-800 pt-3">
                  {activeDoor.quickAction === 'skills' && (
                    <button
                      onClick={() => {
                        setActiveDoor(null);
                        setActiveModal('skills');
                      }}
                      className="rounded-xl bg-purple-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-purple-500 cursor-pointer"
                    >
                      快捷研习技能 (K)
                    </button>
                  )}
                  {activeDoor.quickAction === 'equipment' && (
                    <button
                      onClick={() => {
                        setActiveDoor(null);
                        setActiveModal('equipment');
                      }}
                      className="rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 cursor-pointer"
                    >
                      快捷整备装备 (I)
                    </button>
                  )}
                  {activeDoor.quickAction === 'arena' && (
                    <button
                      onClick={() => {
                        setActiveDoor(null);
                        engineRef.current?.teleportToDistrict('jorrvaskr');
                      }}
                      className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-rose-500 cursor-pointer"
                    >
                      前往天空演武场
                    </button>
                  )}
                  {activeDoor.quickAction === 'stats' && (
                    <button
                      onClick={() => {
                        setActiveDoor(null);
                        setActiveModal('stats');
                      }}
                      className="rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 cursor-pointer"
                    >
                      打开角色属性 (C)
                    </button>
                  )}
                  <button
                    onClick={() => setActiveDoor(null)}
                    className="ml-auto rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800 hover:text-white cursor-pointer"
                  >
                    返回白漫城街道 (Esc)
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default App;
