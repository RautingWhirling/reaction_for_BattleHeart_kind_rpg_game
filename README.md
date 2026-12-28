# 白漫城（Whiterun）· Project Legacy 3D 动作 RPG

一款基于 **React + TypeScript + Three.js + Vite** 构建的本地 3D 动作角色扮演游戏实验项目。  
核心玩法深度复刻《战斗之心：传承（Battleheart Legacy）》的 **12 职业 156 技能无蓝耗纯冷却自由混搭战斗系统**，融合《艾诺迪亚 3/4》风格的 **7 槽装备与进阶数值体系**，并参考《上古卷轴 5：天际》白漫城与圣米歇尔山打造了一座 **直径 188m 的三层同心环形 PBR 主城「白漫城」**。

---

## 核心特性一览

### 1. 《战斗之心：传承》12 职业 × 156 技能完整引擎
- **全职业实装**（每职业 8 主动 + 5 被动，支持跨职业任意混搭 **8 主动 + 8 被动槽位**）：
  - **初始 5 职业**：骑士（Knight）、法师（Wizard）、盗贼（Rogue）、圣骑士（Paladin）、游侠（Ranger）
  - **进阶 7 职业**：野蛮人（Barbarian）、忍者（Ninja）、武僧（Monk）、魔剑士（Battlemage）、女巫（Witch）、吟游诗人（Bard）、死灵法师（Necromancer）
- **原汁原味的操作与战斗机制**：
  - 左键点选敌人锁定，走近射程后自动普攻（单体攻击、移动不平 A）；施法带前摇与延迟红圈预警（如天降陨石），移动可取消前摇不浪费冷却。
  - **5 格统一多召唤物 & 尸骸系统**：幽林战狼（2 格·限 1 只）、白骨骷髅（1 格·60s）、定制 3D 木乃伊（5 格·5 分钟·自带瘟疫光环）。
  - **混合 A* 网格 + 动态切向绕障寻路 & 动态仇恨转移**：角色与敌人均可绕过障碍物及其他生物，敌人会在主角与召唤物之间按仇恨动态转火。

### 2. 7 槽装备与进阶战斗属性
- **7 装备槽位**：主手、副手、护甲、头盔、披风、双饰品；严格校验被动解锁前提（如盾牌训练解锁盾牌、法杖/副手弓/双持/双手重武联动，实时同步 3D 手持模型与头盔/披风显隐）。
- **完整二/三级数值**：STR / DEX / INT / SKL / END / CHA 六维加点，派生出物暴/法暴、物爆伤/法爆伤、冷却速度、瞬时刷新概率、吸血、闪避、穿甲、护盾吸收与多系元素抗性。

### 3. 三层同心环形 PBR 主城「白漫城」
- **三层高差同心结构（0m → 7m → 15m）**：
  - **云区·龙临堡（15m 顶环）**：圣米歇尔山式冲天圣殿 + 14m 纵深希腊六柱神庙前厅、4 道崖壁瀑布、皇家宝箱与远征传送门。
  - **风区（7m 中环）**：18.5m 古老叶片镀金圣树广场、倒扣维京长船「勇士工会」与天空演武场、皇家奥术学院（双旋转浑天仪）、圣光大教堂、吟游诗人学院（落地石砌露天剧场）、皇家大图书馆、死灵秘术塔、暗影游侠工会与贵族庄园。
  - **平民区（0m 外环）**：R = 94m 环形石砌城墙与 16 座箭塔、南/北双碉楼雄关、战女铁匠铺、中央集市、旗帜客栈、白漫商行商会、东门马厩、北城军营、炼金工坊与微风阁居民区。
- **真实 1K CC0 PBR 贴图**：采用 Poly Haven 8 套 × 3 通道（Albedo / Normal / Roughness）共 24 张 PBR 贴图。
- **16 处可交互室内入口钩子（`BuildingDoorHook`）**：16 座主要建筑门前均配置可点击光印，走近按 `E` 可打开室内过渡接口（已预留 `interiorSceneId`，方便后续逐座扩建独立 3D 室内场景）。

### 4. 实时骨骼比例重塑（兼容 76 套骨骼动画）
- 默认采用更接近《战斗之心：传承》的 **英雄写实比例（约 1:4.7 头身比）**，可在游戏内 **`菜单 → 系统设置`** 一键切换回经典 Q 版比例。

---

## 技术栈与环境隔离

- **前端与渲染**：React 19 + TypeScript 5.8 + Three.js 0.176 + Tailwind CSS v4 + Lucide Icons
- **构建与测试**：Vite 6 + Vitest 3
- **本地隔离**：项目内置 `.npmrc` 将 npm 缓存限定在当前目录 `.cache/npm/` 下（已被 `.gitignore` 忽略），不会影响本机其他 Node 项目。

---

## 快速开始

> 环境要求：Node.js 18+（建议 20/22+）

```bash
# 1. 安装依赖
npm install

# 2. 启动本地开发服务器（默认 http://localhost:5173）
npm run dev

# 3. TypeScript 类型检查
npm run typecheck

# 4. 运行单元测试（Vitest）
npm test

# 5. 构建生产包（输出至 dist/）
npm run build
```

---

## 游戏操作与快捷键

| 操作 / 按键 | 功能说明 |
| :--- | :--- |
| **鼠标左键（地面）** | A* 自动寻路移动（绿色引导线自动贴合阶梯坡度） |
| **鼠标左键（敌人 / NPC / 宝箱 / 建筑门口光印）** | 选中目标（敌人进入射程自动普攻；NPC/宝箱/建筑走近后可交互） |
| **右键拖拽 / `Q` / 左右方向键** | 360° 自由旋转镜头 |
| **鼠标滚轮** | 拉近 / 拉远镜头 |
| **`E`** | 与选中的 NPC 对话 / 开启皇家宝箱 / 进入建筑室内入口 |
| **`1` ~ `8`** | 释放对应槽位的主动技能 |
| **`M`** | 打开 10 大环形地标快速传送菜单 |
| **`K`** | 打开 12 职业 156 技能书（支持沙盒测试模式与一键解锁） |
| **`I`** | 打开 7 槽装备库 |
| **`C`** | 打开角色属性加点与详细战斗面板 |
| **`Esc`** | 取消选中 / 关闭当前弹窗 |

---

## 项目目录结构与二次修改指南

```text
├── index.html                           # 页面入口（修改浏览器标签页标题）
├── package.json                         # 依赖与脚本命令
├── .npmrc                               # 本地隔离 npm 缓存配置
├── public/assets/                       # 所有静态 3D 模型与 PBR 贴图素材（CC0 开源）
│   ├── kaykit/adventurers/              # 主角与 NPC 骨骼模型（Knight/Mage/Rogue/Barbarian.glb）
│   ├── kaykit/skeletons/                # 敌人与召唤骷髅骨骼模型（Skeleton_Warrior/Mage.glb）
│   ├── kaykit/weapons/                  # 独立武器/盾牌/法杖/箭矢模型挂件
│   ├── kaykit/dungeon/                  # 地牢与室内建筑家具素材（供后续室内场景使用）
│   ├── companions/                      # 召唤物模型（Wolf.glb）
│   └── textures/                        # 24 张 Poly Haven 1K PBR 贴图（漫反射/法线/粗糙度）
├── src/
│   ├── main.tsx                         # React 应用挂载入口
│   ├── App.tsx                          # 主界面 HUD、地标传送栏、技能栏与室内入口弹窗
│   ├── audio/
│   │   └── SoundEngine.ts               # Web Audio 程序化打击/施法/升级音效合成器
│   ├── core/                            # 纯逻辑层（与 Three.js 解耦，可直接单元测试）
│   │   ├── types.ts                     # 通用二维坐标与特效事件类型
│   │   ├── legacy/
│   │   │   ├── types.ts                 # 职业/技能/装备/召唤物核心数据结构定义
│   │   │   ├── skillCatalog.ts          # 【核心配置】12 职业 156 技能名称、描述、冷却、前摇与数值
│   │   │   ├── equipmentCatalog.ts      # 【核心配置】7 槽装备清单、属性词条与被动解锁前提
│   │   │   ├── legacyStats.ts           # 六维加点 -> 暴击/冷却/吸血/抗性等完整属性公式
│   │   │   └── LegacyCombatEngine.ts    # 技能结算、伤害/暴击/状态机、召唤物、仇恨与尸骸核心引擎
│   │   ├── navigation/
│   │   │   ├── NavGrid.ts               # 网格 A* 寻路与路径平滑算法
│   │   │   └── steering.ts              # 敌人/召唤物动态切向避障转向算法
│   │   └── physics/
│   │       └── actorCollision.ts        # 单位实体碰撞体积与静态建筑推挤解算
│   ├── engine3d/
│   │   └── VfxManager.ts                # 通用地面点击反馈与基础粒子特效
│   ├── showcase/                        # 3D 场景、角色骨骼与主循环渲染层
│   │   ├── ShowcaseEngine.ts            # Three.js 主循环、输入拾取、镜头控制、战斗与城市桥接总控
│   │   ├── GrandCityBuilder.ts          # 【主城总建筑师】三层环形地形、40+ 建筑、地标名、NPC 出生点与 16 处门钩子
│   │   ├── PbrMaterialLibrary.ts        # CC0 PBR 贴图加载与平铺材质管理器
│   │   ├── AssetCatalog.ts              # 英雄预设、武器挂点偏移/旋转与动作片段目录
│   │   ├── AssetLoader.ts               # GLTF/GLB 异步加载与骨骼克隆缓存器
│   │   ├── SkeletalCharacterRig.ts      # 主角骨骼动画混合器、武器绑骨、潜行/虚无材质切换
│   │   ├── HeroicProportions.ts         # 战斗之心风格实时骨骼比例重塑（头身比/四肢比例参数）
│   │   ├── NpcActor.ts                  # NPC 骨骼模型、头顶标记与问候交互动作
│   │   ├── SparringDummy.ts             # 敌对单位 3D 模型、AI 寻路追击、仇恨转移与头顶血条
│   │   ├── CompanionVisualManager.ts    # 战狼 / 无甲骷髅 / 定制 3D 木乃伊可视化与动画同步
│   │   ├── SkillVfx.ts                  # 156 技能专属 3D 视觉特效、延迟预警圈与地面持续区域
│   │   └── StatusAuraParticles.ts       # 燃烧/中毒/冰冻/流血/圣光等角色周身状态粒子光环
│   └── ui/                              # 功能弹窗组件
│       ├── LegacySkillBookModal.tsx     # 12 职业技能书与 8+8 槽位装配面板
│       ├── LegacyEquipmentModal.tsx     # 7 槽装备穿戴与解锁校验面板
│       ├── LegacyStatsModal.tsx         # 角色属性加点与二级属性明细面板
│       └── LegacySkillIcon.tsx          # 技能矢量图标映射表
└── tests/                               # Vitest 自动化单元测试（28 项全覆盖）
    ├── legacySkillsS1.test.ts ~ S4.test.ts
    ├── equipmentPhysicsAndFixes.test.ts
    └── navGridAndInteraction.test.ts
```

### 常见二次修改速查

| 想改的内容 | 对应文件与位置 |
| :--- | :--- |
| 修改主城名 / 10 大区域名称 / 传送点 | `src/showcase/GrandCityBuilder.ts` 中的 `CITY_DISTRICTS` 数组 |
| 修改建筑名称、介绍或新增室内入口钩子 | `src/showcase/GrandCityBuilder.ts` 中的 `registerBuildingDoorHook(...)` |
| 修改城内 NPC 名字、位置与对话台词 | `src/showcase/GrandCityBuilder.ts` 中的 `npcSpawns` 数组 |
| 修改三层城市海拔高度与半径 | `src/showcase/GrandCityBuilder.ts` 顶部 `TIER_1_Y / TIER_2_Y / TIER_3_Y` 常量 |
| 调整英雄写实头身比与四肢长短 | `src/showcase/HeroicProportions.ts` 中的 `applyHeroicProportionsPostMixer` |
| 修改技能名称、冷却时间、施法前摇或描述 | `src/core/legacy/skillCatalog.ts` |
| 修改技能具体伤害倍率或特殊效果 | `src/core/legacy/LegacyCombatEngine.ts` |
| 新增或调整装备属性、被动解锁条件 | `src/core/legacy/equipmentCatalog.ts` |
| 调整基础属性与暴击/吸血等换算公式 | `src/core/legacy/legacyStats.ts` |
| 调整镜头鸟瞰角度、初始金币/敌人配置 | `src/showcase/ShowcaseEngine.ts` |

---

## 开源美术素材致谢（CC0）

本项目使用的全部 3D 模型与 PBR 贴图均来自 CC0 公共领域开源资源，仅作个人学习与本地实验：
- **3D 角色 / 骨骼动画 / 武器 / 地牢道具**：[KayKit](https://kaylousberg.com/game-assets)（Adventurers / Skeletons / Dungeon Remastered）
- **3D 动物召唤物**：[Quaternius](https://quaternius.com/)（Ultimate Animated Animals）
- **1K PBR 写实建筑与地形贴图**：[Poly Haven](https://polyhaven.com/textures)（CC0）

---

## 后续开发路线图

- [ ] **怪兽图鉴与技能驱动怪物 AI**（8 大生态族系 28 种怪物 + 7 大经典 Boss 战 + `B` 键图鉴百科）
- [ ] **天空演武场「无尽竞技场波次模式」**
- [ ] **主城核心建筑独立 3D 室内场景**（优先接入龙临堡大殿、微风阁、战女铁匠铺）
- [ ] **野外地图/地牢副本与艾诺迪亚风格多词条装备掉落系统**
