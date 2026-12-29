import { STYLIZED_ASSETS } from './AssetManifest';

export type HeroId = 'knight' | 'mage' | 'rogue' | 'barbarian';

export type WeaponLoadoutId =
  | 'sword_shield'
  | 'mace_shield'
  | 'sword_bow'
  | 'greatsword'
  | 'greataxe'
  | 'dual_daggers'
  | 'staff_book'
  | 'unarmed';

export interface HeroCatalogEntry {
  id: HeroId;
  name: string;
  englishName: string;
  tagline: string;
  modelUrl: string;
  defaultLoadout: WeaponLoadoutId;
  color: string;
  targetHeight: number;
  helmetNode?: string;
  capeNode?: string;
  builtInWeaponNodes: string[];
  bodyTint?: number;
}

export interface BoneAttachmentDef {
  assetUrl: string;
  pos: [number, number, number];
  /** [x, y, z, w] quaternion (used for procedural fallbacks; stylized GLBs auto-align via AssetManifest) */
  quat: [number, number, number, number];
  scale?: number;
}

export interface WeaponLoadoutDef {
  id: WeaponLoadoutId;
  name: string;
  styleTag: string;
  color: string;
  rightHand?: BoneAttachmentDef;
  leftHand?: BoneAttachmentDef;
  idleAnim: string;
  runAnim: string;
  walkAnim: string;
  /** Strictly single-target auto-attack animation sequence */
  comboAnims: string[];
  /** Distance from target center at which hero stops and begins auto-attacking */
  attackRange: number;
  /** Seconds between single-target auto-attack swings */
  attackInterval: number;
  /** Base single-target damage for showcase sparring feedback */
  baseDamage: number;
  isRanged?: boolean;
  projectileKind?: 'arcane' | 'arrow';
  slashColor: number;
}

export const HERO_CATALOG: Record<HeroId, HeroCatalogEntry> = {
  knight: {
    id: 'knight',
    name: '王国骑士',
    englishName: 'Knight',
    tagline: '银甲重铠与王国卫士身姿，稳健的近战剑盾/重武模范',
    modelUrl: STYLIZED_ASSETS.heroes.knightKing,
    defaultLoadout: 'sword_shield',
    color: '#3b82f6',
    targetHeight: 1.98,
    builtInWeaponNodes: [],
  },
  mage: {
    id: 'mage',
    name: '奥术法师',
    englishName: 'Mage',
    tagline: '紫金尖顶巫师帽与星纹法袍，远程单体施法优雅流畅',
    modelUrl: STYLIZED_ASSETS.heroes.witchMage,
    defaultLoadout: 'staff_book',
    color: '#38bdf8',
    targetHeight: 1.92,
    builtInWeaponNodes: [],
  },
  rogue: {
    id: 'rogue',
    name: '兜帽游侠',
    englishName: 'Rogue',
    tagline: '利落兜帽披肩与暗影皮甲，适配双刃连击与副手长弓近远双修',
    modelUrl: STYLIZED_ASSETS.heroes.hoodedAdventurer,
    defaultLoadout: 'dual_daggers',
    color: '#a855f7',
    targetHeight: 1.94,
    builtInWeaponNodes: ['Sword'],
  },
  barbarian: {
    id: 'barbarian',
    name: '狂战蛮王',
    englishName: 'Barbarian',
    tagline: '豪迈冒险战甲与重斧造型，高伤慢速单体劈砍极具力量感',
    modelUrl: STYLIZED_ASSETS.heroes.adventurerMale,
    defaultLoadout: 'greataxe',
    color: '#f97316',
    targetHeight: 2.04,
    builtInWeaponNodes: [],
    bodyTint: 0xffe4cc,
  },
};

export const HERO_LIST: HeroCatalogEntry[] = [
  HERO_CATALOG.knight,
  HERO_CATALOG.mage,
  HERO_CATALOG.rogue,
  HERO_CATALOG.barbarian,
];

export const WEAPON_LOADOUTS: Record<WeaponLoadoutId, WeaponLoadoutDef> = {
  sword_shield: {
    id: 'sword_shield',
    name: '骑士剑盾',
    styleTag: '近战单体 · 攻守均衡',
    color: '#60a5fa',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.sword,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    leftHand: {
      assetUrl: STYLIZED_ASSETS.weapons.shieldHeater,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle_Sword',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Sword_Slash', 'Punch_Right', 'Sword_Slash'],
    attackRange: 2.25,
    attackInterval: 0.92,
    baseDamage: 48,
    slashColor: 0x93c5fd,
  },
  mace_shield: {
    id: 'mace_shield',
    name: '圣殿锤盾',
    styleTag: '钝击单体 · 触发惩戒暴击',
    color: '#fde047',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.hammerSmall,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    leftHand: {
      assetUrl: STYLIZED_ASSETS.weapons.shieldHeater,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle_Sword',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Sword_Slash', 'Punch_Right'],
    attackRange: 2.2,
    attackInterval: 0.96,
    baseDamage: 46,
    slashColor: 0xfde047,
  },
  sword_bow: {
    id: 'sword_bow',
    name: '游侠剑弓双修',
    styleTag: '近战主手 + 副手长弓自动切换',
    color: '#34d399',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.sword,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    leftHand: {
      assetUrl: STYLIZED_ASSETS.weapons.bowWooden,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle_Sword',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Sword_Slash', 'Punch_Right'],
    attackRange: 8.6,
    attackInterval: 0.94,
    baseDamage: 52,
    projectileKind: 'arrow',
    slashColor: 0x34d399,
  },
  greatsword: {
    id: 'greatsword',
    name: '双手巨剑',
    styleTag: '近战单体 · 重击慢速',
    color: '#fbbf24',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.claymore,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle_Sword',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Sword_Slash', 'Sword_Slash'],
    attackRange: 2.65,
    attackInterval: 1.25,
    baseDamage: 74,
    slashColor: 0xfbbf24,
  },
  greataxe: {
    id: 'greataxe',
    name: '狂战巨斧',
    styleTag: '近战单体 · 高伤重劈',
    color: '#f97316',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.axeDouble,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle_Sword',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Sword_Slash', 'Sword_Slash'],
    attackRange: 2.55,
    attackInterval: 1.3,
    baseDamage: 78,
    slashColor: 0xf97316,
  },
  dual_daggers: {
    id: 'dual_daggers',
    name: '双持暗刃',
    styleTag: '近战单体 · 高频连刺',
    color: '#c084fc',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.dagger,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    leftHand: {
      assetUrl: STYLIZED_ASSETS.weapons.dagger,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle_Sword',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Sword_Slash', 'Punch_Left', 'Punch_Right'],
    attackRange: 2.0,
    attackInterval: 0.65,
    baseDamage: 36,
    slashColor: 0xc084fc,
  },
  staff_book: {
    id: 'staff_book',
    name: '奥术法杖',
    styleTag: '远程单体 · 自动奥术弹',
    color: '#38bdf8',
    rightHand: {
      assetUrl: STYLIZED_ASSETS.weapons.iceStaff,
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Gun_Shoot', 'Punch_Right'],
    attackRange: 7.4,
    attackInterval: 1.05,
    baseDamage: 54,
    isRanged: true,
    projectileKind: 'arcane',
    slashColor: 0x38bdf8,
  },
  unarmed: {
    id: 'unarmed',
    name: '武僧徒手',
    styleTag: '近战单体 · 疾速拳脚',
    color: '#fb7185',
    idleAnim: 'Idle_Neutral',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Punch_Right', 'Punch_Left', 'Kick_Right'],
    attackRange: 1.95,
    attackInterval: 0.62,
    baseDamage: 34,
    slashColor: 0xfb7185,
  },
};

export const WEAPON_LOADOUT_LIST: WeaponLoadoutDef[] = [
  WEAPON_LOADOUTS.sword_shield,
  WEAPON_LOADOUTS.mace_shield,
  WEAPON_LOADOUTS.sword_bow,
  WEAPON_LOADOUTS.greatsword,
  WEAPON_LOADOUTS.greataxe,
  WEAPON_LOADOUTS.dual_daggers,
  WEAPON_LOADOUTS.staff_book,
  WEAPON_LOADOUTS.unarmed,
];

export interface ShowcaseAnimPreset {
  clip: string;
  label: string;
  category: '基础' | '近战' | '法术/远程' | '受击/交互';
  loop: boolean;
}

export const SHOWCASE_ANIM_PRESETS: ShowcaseAnimPreset[] = [
  { clip: 'Idle', label: '站立待机', category: '基础', loop: true },
  { clip: 'Idle_Sword', label: '持武戒备', category: '基础', loop: true },
  { clip: 'Walk', label: '漫步巡行', category: '基础', loop: true },
  { clip: 'Run', label: '疾速奔跑', category: '基础', loop: true },
  { clip: 'Roll', label: '翻滚闪避', category: '基础', loop: false },
  { clip: 'Sword_Slash', label: '持剑横斩', category: '近战', loop: false },
  { clip: 'Punch_Right', label: '右拳连击', category: '近战', loop: false },
  { clip: 'Punch_Left', label: '左拳连击', category: '近战', loop: false },
  { clip: 'Kick_Right', label: '重腿横踢', category: '近战', loop: false },
  { clip: 'Gun_Shoot', label: '法术/射击', category: '法术/远程', loop: false },
  { clip: 'Idle_Gun_Pointing', label: '远程瞄准', category: '法术/远程', loop: true },
  { clip: 'Run_Shoot', label: '移动施射', category: '法术/远程', loop: true },
  { clip: 'HitRecieve', label: '受击后仰', category: '受击/交互', loop: false },
  { clip: 'Death', label: '战败倒地', category: '受击/交互', loop: false },
  { clip: 'Interact', label: '场景互动', category: '受击/交互', loop: false },
  { clip: 'Wave', label: '挥手致意', category: '受击/交互', loop: false },
];
