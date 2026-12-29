import { type FantasyHeroPalette, STYLIZED_ASSETS } from './AssetManifest';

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
  helmetGlb?: string;
  helmetTint?: number;
  shoulderPadsGlb?: string;
  shoulderTint?: number;
  capeColor?: number;
  palette?: FantasyHeroPalette;
  helmetNode?: string;
  capeNode?: string;
  builtInWeaponNodes: string[];
  bodyTint?: number;
}

export interface BoneAttachmentDef {
  assetUrl: string;
  pos: [number, number, number];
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
  comboAnims: string[];
  attackRange: number;
  attackInterval: number;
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
    tagline: '十字重盔、钢制护肩与绯红披风，与白漫城奇幻画风浑然一体的重甲骑士',
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    defaultLoadout: 'sword_shield',
    color: '#3b82f6',
    targetHeight: 1.94,
    helmetGlb: STYLIZED_ASSETS.heroes.helmet3,
    helmetTint: 0xdbeafe,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x94a3b8,
    capeColor: 0x991b1b,
    palette: {
      Hair: 0x78350f,
      Shirt: 0x475569,
      UnderShirt: 0x1e3a8a,
      Pants: 0x334155,
      Detail: 0xb91c1c,
      Boots: 0x27272a,
    },
    builtInWeaponNodes: [],
  },
  mage: {
    id: 'mage',
    name: '奥术法师',
    englishName: 'Mage',
    tagline: '手绘蓝金星纹法袍大魔导师，自带法术吟唱动作，与奥术学院画风 100% 契合',
    modelUrl: STYLIZED_ASSETS.heroes.archmageWizard,
    defaultLoadout: 'staff_book',
    color: '#38bdf8',
    targetHeight: 1.94,
    builtInWeaponNodes: ['Wizard_Staff'],
  },
  rogue: {
    id: 'rogue',
    name: '暗影游侠',
    englishName: 'Rogue',
    tagline: '墨紫轻皮甲与暗影披风，敏捷利落的双刃连击与副手长弓近远双修造型',
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    defaultLoadout: 'dual_daggers',
    color: '#a855f7',
    targetHeight: 1.9,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x312e81,
    capeColor: 0x3b0764,
    palette: {
      Hair: 0x1e293b,
      Shirt: 0x2e2942,
      UnderShirt: 0x1e1b2e,
      Pants: 0x1f2937,
      Detail: 0x7c3aed,
      Boots: 0x3f2e21,
    },
    builtInWeaponNodes: [],
  },
  barbarian: {
    id: 'barbarian',
    name: '狂战蛮王',
    englishName: 'Barbarian',
    tagline: '战铁面盔、青铜护肩与赤红兽皮战裙，力量感十足的诺德狂战造型',
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    defaultLoadout: 'greataxe',
    color: '#f97316',
    targetHeight: 2.04,
    helmetGlb: STYLIZED_ASSETS.heroes.helmet1,
    helmetTint: 0xb45309,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x78350f,
    capeColor: 0x7f1d1d,
    palette: {
      Hair: 0x7c2d12,
      Shirt: 0x7c3a21,
      UnderShirt: 0xc99672,
      Pants: 0x292524,
      Detail: 0xdc2626,
      Boots: 0x451a03,
    },
    builtInWeaponNodes: [],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.sword, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    leftHand: { assetUrl: STYLIZED_ASSETS.weapons.shieldHeater, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Attacking_Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Dagger_Attack', 'Dagger_Attack2', 'Punch'],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.hammerSmall, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    leftHand: { assetUrl: STYLIZED_ASSETS.weapons.shieldHeater, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Attacking_Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Dagger_Attack', 'Dagger_Attack2'],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.sword, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    leftHand: { assetUrl: STYLIZED_ASSETS.weapons.bowWooden, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Attacking_Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Dagger_Attack', 'Dagger_Attack2'],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.claymore, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Attacking_Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Dagger_Attack', 'Dagger_Attack2'],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.axeDouble, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Attacking_Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Dagger_Attack', 'Dagger_Attack2'],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.dagger, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    leftHand: { assetUrl: STYLIZED_ASSETS.weapons.dagger, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Attacking_Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Dagger_Attack', 'Dagger_Attack2', 'Punch'],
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
    rightHand: { assetUrl: STYLIZED_ASSETS.weapons.iceStaff, pos: [0, 0, 0], quat: [0, 0, 0, 1] },
    idleAnim: 'Idle_Weapon',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Spell1', 'Spell2', 'Staff_Attack'],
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
    idleAnim: 'Idle',
    walkAnim: 'Walk',
    runAnim: 'Run',
    comboAnims: ['Punch', 'Dagger_Attack', 'Dagger_Attack2'],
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
  { clip: 'Attacking_Idle', label: '持武戒备', category: '基础', loop: true },
  { clip: 'Walk', label: '漫步巡行', category: '基础', loop: true },
  { clip: 'Run', label: '疾速奔跑', category: '基础', loop: true },
  { clip: 'Roll', label: '翻滚闪避', category: '基础', loop: false },
  { clip: 'Dagger_Attack', label: '利刃斜斩', category: '近战', loop: false },
  { clip: 'Dagger_Attack2', label: '重击连斩', category: '近战', loop: false },
  { clip: 'Punch', label: '徒手重拳', category: '近战', loop: false },
  { clip: 'Spell1', label: '奥术施法', category: '法术/远程', loop: false },
  { clip: 'Spell2', label: '强力吟唱', category: '法术/远程', loop: false },
  { clip: 'RecieveHit', label: '受击后仰', category: '受击/交互', loop: false },
  { clip: 'Death', label: '战败倒地', category: '受击/交互', loop: false },
  { clip: 'PickUp', label: '场景互动', category: '受击/交互', loop: false },
];
