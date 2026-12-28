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
  helmetNode?: string;
  capeNode?: string;
  builtInWeaponNodes: string[];
}

export interface BoneAttachmentDef {
  assetUrl: string;
  pos: [number, number, number];
  /** [x, y, z, w] quaternion matching KayKit's exact handslot export */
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
    tagline: '重甲头盔与战袍，稳健的近战剑盾/重武模范',
    modelUrl: '/assets/kaykit/adventurers/Knight.glb',
    defaultLoadout: 'sword_shield',
    color: '#3b82f6',
    helmetNode: 'Knight_Helmet',
    capeNode: 'Knight_Cape',
    builtInWeaponNodes: [
      '1H_Sword',
      '2H_Sword',
      '1H_Sword_Offhand',
      'Badge_Shield',
      'Rectangle_Shield',
      'Round_Shield',
      'Spike_Shield',
    ],
  },
  mage: {
    id: 'mage',
    name: '奥术法师',
    englishName: 'Mage',
    tagline: '经典尖顶巫师帽与奥术披风，远程单体施法优雅流畅',
    modelUrl: '/assets/kaykit/adventurers/Mage.glb',
    defaultLoadout: 'staff_book',
    color: '#38bdf8',
    helmetNode: 'Mage_Hat',
    capeNode: 'Mage_Cape',
    builtInWeaponNodes: ['1H_Wand', '2H_Staff', 'Spellbook', 'Spellbook_open'],
  },
  rogue: {
    id: 'rogue',
    name: '兜帽游侠',
    englishName: 'Rogue',
    tagline: '灵动兜帽刺客与神射手，适配双刃连击与副手长弓近远双修',
    modelUrl: '/assets/kaykit/adventurers/Rogue_Hooded.glb',
    defaultLoadout: 'dual_daggers',
    color: '#a855f7',
    capeNode: 'Rogue_Cape',
    builtInWeaponNodes: ['Knife', 'Knife_Offhand', '1H_Crossbow', '2H_Crossbow', 'Throwable'],
  },
  barbarian: {
    id: 'barbarian',
    name: '狂战蛮王',
    englishName: 'Barbarian',
    tagline: '狂野角盔与重斧造型，高伤慢速单体劈砍极具力量感',
    modelUrl: '/assets/kaykit/adventurers/Barbarian.glb',
    defaultLoadout: 'greataxe',
    color: '#f97316',
    helmetNode: 'Barbarian_Hat',
    capeNode: 'Barbarian_Cape',
    builtInWeaponNodes: ['1H_Axe', '2H_Axe', '1H_Axe_Offhand', 'Barbarian_Round_Shield', 'Mug'],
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
      assetUrl: '/assets/kaykit/weapons/sword_1handed.gltf',
      pos: [0, 0.033, 0],
      quat: [0, -1, 0, 0],
    },
    leftHand: {
      assetUrl: '/assets/kaykit/weapons/shield_badge_color.gltf',
      pos: [0, 0.017, 0.156],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle',
    walkAnim: 'Walking_A',
    runAnim: 'Running_A',
    comboAnims: [
      '1H_Melee_Attack_Slice_Diagonal',
      '1H_Melee_Attack_Slice_Horizontal',
      '1H_Melee_Attack_Chop',
    ],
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
      assetUrl: 'procedural://iron_mace',
      pos: [0, 0.02, 0],
      quat: [0, 0, 0, 1],
    },
    leftHand: {
      assetUrl: '/assets/kaykit/weapons/shield_badge_color.gltf',
      pos: [0, 0.017, 0.156],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle',
    walkAnim: 'Walking_A',
    runAnim: 'Running_A',
    comboAnims: ['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Diagonal'],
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
      assetUrl: '/assets/kaykit/weapons/sword_1handed.gltf',
      pos: [0, 0.033, 0],
      quat: [0, -1, 0, 0],
    },
    leftHand: {
      assetUrl: 'procedural://recurve_bow',
      pos: [0, 0.04, 0.08],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle',
    walkAnim: 'Walking_A',
    runAnim: 'Running_A',
    comboAnims: ['1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Chop'],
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
      assetUrl: '/assets/kaykit/weapons/sword_2handed_color.gltf',
      pos: [0, 0.033, 0],
      quat: [0, -1, 0, 0],
    },
    idleAnim: '2H_Melee_Idle',
    walkAnim: 'Walking_B',
    runAnim: 'Running_A',
    comboAnims: ['2H_Melee_Attack_Slice', '2H_Melee_Attack_Chop', '2H_Melee_Attack_Stab'],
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
      assetUrl: '/assets/kaykit/weapons/axe_2handed.gltf',
      pos: [0, 0.033, 0],
      quat: [0, -1, 0, 0],
    },
    idleAnim: '2H_Melee_Idle',
    walkAnim: 'Walking_B',
    runAnim: 'Running_B',
    comboAnims: ['2H_Melee_Attack_Chop', '2H_Melee_Attack_Slice'],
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
      assetUrl: '/assets/kaykit/weapons/dagger.gltf',
      pos: [0, 0, 0],
      quat: [0, -1, 0, 0],
    },
    leftHand: {
      assetUrl: '/assets/kaykit/weapons/dagger.gltf',
      pos: [0, 0, 0],
      quat: [0, 0, 0, 1],
    },
    idleAnim: 'Idle',
    walkAnim: 'Walking_A',
    runAnim: 'Running_B',
    comboAnims: [
      'Dualwield_Melee_Attack_Slice',
      'Dualwield_Melee_Attack_Chop',
      'Dualwield_Melee_Attack_Stab',
    ],
    attackRange: 2.0,
    attackInterval: 0.65,
    baseDamage: 36,
    slashColor: 0xc084fc,
  },
  staff_book: {
    id: 'staff_book',
    name: '奥术法杖 + 魔典',
    styleTag: '远程单体 · 自动奥术弹',
    color: '#38bdf8',
    rightHand: {
      assetUrl: '/assets/kaykit/weapons/staff.gltf',
      pos: [0, 0, 0],
      quat: [0, -1, 0, 0],
    },
    leftHand: {
      assetUrl: '/assets/kaykit/weapons/spellbook_open.gltf',
      pos: [0, 0.145, 0],
      quat: [0, -0.7071, -0.7071, 0],
    },
    idleAnim: 'Idle',
    walkAnim: 'Walking_A',
    runAnim: 'Running_A',
    comboAnims: ['Spellcast_Shoot'],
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
    idleAnim: 'Unarmed_Idle',
    walkAnim: 'Walking_A',
    runAnim: 'Running_B',
    comboAnims: [
      'Unarmed_Melee_Attack_Punch_A',
      'Unarmed_Melee_Attack_Punch_B',
      'Unarmed_Melee_Attack_Kick',
    ],
    attackRange: 1.95,
    attackInterval: 0.68,
    baseDamage: 38,
    slashColor: 0xfb7185,
  },
};

export const WEAPON_LOADOUT_LIST: WeaponLoadoutDef[] = Object.values(WEAPON_LOADOUTS);

export interface ShowcaseAnimPreset {
  clip: string;
  label: string;
  category: '基础' | '近战' | '法术/远程' | '受击/交互';
  loop: boolean;
}

export const SHOWCASE_ANIM_PRESETS: ShowcaseAnimPreset[] = [
  { clip: 'Idle', label: '常规待机', category: '基础', loop: true },
  { clip: '2H_Melee_Idle', label: '双手战备', category: '基础', loop: true },
  { clip: 'Walking_A', label: '行走', category: '基础', loop: true },
  { clip: 'Running_A', label: '奔跑', category: '基础', loop: true },
  { clip: 'Dodge_Forward', label: '前滚闪避', category: '基础', loop: false },
  { clip: 'Jump_Full_Short', label: '跳跃', category: '基础', loop: false },

  { clip: '1H_Melee_Attack_Slice_Diagonal', label: '单手斜斩', category: '近战', loop: false },
  { clip: '1H_Melee_Attack_Chop', label: '单手劈砍', category: '近战', loop: false },
  { clip: '2H_Melee_Attack_Chop', label: '双手重劈', category: '近战', loop: false },
  { clip: '2H_Melee_Attack_Spin', label: '旋风横扫(技能)', category: '近战', loop: false },
  { clip: 'Dualwield_Melee_Attack_Slice', label: '双刃斩击', category: '近战', loop: false },
  { clip: 'Unarmed_Melee_Attack_Kick', label: '回旋踢', category: '近战', loop: false },

  { clip: 'Spellcast_Shoot', label: '法术弹射', category: '法术/远程', loop: false },
  { clip: 'Spellcast_Raise', label: '举杖召唤', category: '法术/远程', loop: false },
  { clip: 'Spellcast_Long', label: '强力吟唱', category: '法术/远程', loop: false },
  { clip: '2H_Ranged_Shoot', label: '长弓射击', category: '法术/远程', loop: false },

  { clip: 'Blocking', label: '举盾防御', category: '受击/交互', loop: true },
  { clip: 'Block_Hit', label: '格挡受击', category: '受击/交互', loop: false },
  { clip: 'Hit_A', label: '受击后仰', category: '受击/交互', loop: false },
  { clip: 'Cheer', label: '胜利欢呼', category: '受击/交互', loop: false },
  { clip: 'Interact', label: '交互开启', category: '受击/交互', loop: false },
  { clip: 'Death_A', label: '倒地战败', category: '受击/交互', loop: false },
];
