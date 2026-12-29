import * as THREE from 'three';

/**
 * Single Source of Truth for all unified Quaternius CC0 Stylized Fantasy .glb assets.
 * Every file listed here is locally cached under `public/assets/stylized/` and verified
 * to contain embedded materials/textures and clean glTF 2.0 geometry.
 */
export const STYLIZED_ASSETS = {
  heroes: {
    fantasyHero: '/assets/stylized/heroes/Fantasy_Hero.glb',
    archmageWizard: '/assets/stylized/heroes/Archmage_Wizard.glb',
    helmet1: '/assets/stylized/heroes/Helmet1.glb',
    helmet2: '/assets/stylized/heroes/Helmet2.glb',
    helmet3: '/assets/stylized/heroes/Helmet3.glb',
    shoulderPads: '/assets/stylized/heroes/ShoulderPads.glb',
  },
  monsters: {
    goblinRaider: '/assets/stylized/monsters/Goblin_Raider.glb',
    warBoar: '/assets/stylized/monsters/War_Boar.glb',
    skeleton: '/assets/stylized/monsters/Skeleton.glb',
    zombie: '/assets/stylized/monsters/Zombie.glb',
    ghost: '/assets/stylized/monsters/Ghost.glb',
    demon: '/assets/stylized/monsters/Demon.glb',
    spider: '/assets/stylized/monsters/Spider.glb',
    slime: '/assets/stylized/monsters/Slime.glb',
    wolf: '/assets/companions/Wolf.glb',
  },
  weapons: {
    sword: '/assets/stylized/weapons/Sword.glb',
    swordGolden: '/assets/stylized/weapons/Sword_Golden.glb',
    claymore: '/assets/stylized/weapons/Claymore.glb',
    dagger: '/assets/stylized/weapons/Dagger.glb',
    axe: '/assets/stylized/weapons/Axe.glb',
    axeDouble: '/assets/stylized/weapons/Axe_Double.glb',
    hammerSmall: '/assets/stylized/weapons/Hammer_Small.glb',
    hammerDouble: '/assets/stylized/weapons/Hammer_Double.glb',
    bowWooden: '/assets/stylized/weapons/Bow_Wooden.glb',
    bowGolden: '/assets/stylized/weapons/Bow_Golden.glb',
    shieldHeater: '/assets/stylized/weapons/Shield_Heater.glb',
    shieldRound: '/assets/stylized/weapons/Shield_Round.glb',
    woodenStaff: '/assets/stylized/weapons/WoodenStaff.glb',
    iceStaff: '/assets/stylized/weapons/IceStaff.glb',
  },
  buildings: {
    inn: '/assets/stylized/buildings/Fantasy_Inn.glb',
    blacksmith: '/assets/stylized/buildings/Fantasy_Blacksmith.glb',
    barracks: '/assets/stylized/buildings/Fantasy_Barracks.glb',
    stable: '/assets/stylized/buildings/Fantasy_Stable.glb',
    sawmill: '/assets/stylized/buildings/Fantasy_Sawmill.glb',
    mill: '/assets/stylized/buildings/Fantasy_Mill.glb',
    bellTower: '/assets/stylized/buildings/Fantasy_BellTower.glb',
    house1: '/assets/stylized/buildings/Fantasy_House_1.glb',
    house2: '/assets/stylized/buildings/Fantasy_House_2.glb',
    house3: '/assets/stylized/buildings/Fantasy_House_3.glb',
  },
  nature: {
    pineTree: '/assets/stylized/nature/Pine_Tree.glb',
    commonTree: '/assets/stylized/nature/Common_Tree.glb',
    gildergreenTree: '/assets/stylized/nature/Gildergreen_Tree.glb',
    bushFlowers: '/assets/stylized/nature/Bush_Flowers.glb',
    bushBerries: '/assets/stylized/nature/Bush_Berries.glb',
    grassTuft: '/assets/stylized/nature/Grass_Tuft.glb',
    rockLarge: '/assets/stylized/nature/Rock_Large.glb',
  },
  props: {
    marketStand1: '/assets/stylized/props/MarketStand_1.glb',
    marketStand2: '/assets/stylized/props/MarketStand_2.glb',
    well: '/assets/stylized/props/Well.glb',
    cart: '/assets/stylized/props/Cart.glb',
    gazebo: '/assets/stylized/props/Gazebo.glb',
    cauldron: '/assets/stylized/props/Cauldron.glb',
    barrel: '/assets/stylized/props/Barrel.glb',
    crate: '/assets/stylized/props/Crate.glb',
    torch: '/assets/stylized/props/Torch.glb',
  },
} as const;

export type WeaponGripStyle =
  | 'sword'
  | 'dagger'
  | 'axe'
  | 'hammer'
  | 'staff'
  | 'bow'
  | 'shield';

export interface NormalizedWeaponSpec {
  targetLength: number;
  gripStyle: WeaponGripStyle;
}

/**
 * Target real-world weapon lengths (in meters) and grip styles for Quaternius weapons.
 */
export function inferWeaponSpec(assetUrl: string): NormalizedWeaponSpec {
  const lower = assetUrl.toLowerCase();
  if (lower.includes('shield')) return { targetLength: 0.78, gripStyle: 'shield' };
  if (lower.includes('bow')) return { targetLength: 1.12, gripStyle: 'bow' };
  if (lower.includes('staff') || lower.includes('wand')) return { targetLength: 1.62, gripStyle: 'staff' };
  if (lower.includes('claymore') || lower.includes('2handed')) return { targetLength: 1.46, gripStyle: 'sword' };
  if (lower.includes('axe_double') || lower.includes('hammer_double')) return { targetLength: 1.38, gripStyle: 'axe' };
  if (lower.includes('dagger') || lower.includes('knife')) return { targetLength: 0.58, gripStyle: 'dagger' };
  if (lower.includes('hammer') || lower.includes('mace')) return { targetLength: 0.92, gripStyle: 'hammer' };
  if (lower.includes('axe')) return { targetLength: 0.96, gripStyle: 'axe' };
  return { targetLength: 1.04, gripStyle: 'sword' };
}

/**
 * Finds the best hand attachment bone across Quaternius Universal Humanoid,
 * Quaternius Monsters, Mixamo/Zombie, and legacy KayKit skeletons.
 */
export function findHandBone(root: THREE.Object3D, side: 'right' | 'left'): THREE.Object3D | null {
  const candidates =
    side === 'right'
      ? [
          'Fist1.R',
          'Fist.R',
          'R_Hand',
          'Weapon.R',
          'Middle1.R',
          'Wrist.R',
          'Hand.R',
          'RightHand',
          'handslot.r',
          'LowerArm.R',
        ]
      : [
          'Fist1.L',
          'Fist.L',
          'L_Hand',
          'Weapon.L',
          'Middle1.L',
          'Wrist.L',
          'Hand.L',
          'LeftHand',
          'handslot.l',
          'LowerArm.L',
        ];

  for (const name of candidates) {
    const exact = root.getObjectByName(name);
    if (exact) return exact;
  }
  const normalizedCandidates = candidates.map((c) => c.replace(/[.\[\]:/]/g, '').toLowerCase());
  for (const target of normalizedCandidates) {
    let found: THREE.Object3D | null = null;
    root.traverse((o) => {
      if (found) return;
      if (o.name.replace(/[.\[\]:/]/g, '').toLowerCase() === target) {
        found = o;
      }
    });
    if (found) return found;
  }
  return null;
}

/**
 * Normalizes any SkinnedMesh or static GLB model so its vertical height matches
 * `targetHeight` meters and its feet/base sit flush on y = 0.
 */
export function normalizeModelToHeight(root: THREE.Object3D, targetHeight: number): number {
  root.scale.setScalar(1);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const scale = size.y > 0.0001 ? targetHeight / size.y : 1;
  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const scaledBox = new THREE.Box3().setFromObject(root);
  root.position.y = -scaledBox.min.y;
  root.updateMatrixWorld(true);
  return scale;
}

/**
 * Normalizes a building/prop/tree GLB onto origin (X/Z centered, base pinned to y = 0)
 * scaled by either target footprint max(X,Z) or target height Y.
 */
export function normalizeStaticGlb(
  root: THREE.Object3D,
  opts: { targetHeight?: number; targetFootprint?: number; centerXZ?: boolean }
): THREE.Vector3 {
  root.scale.setScalar(1);
  root.position.set(0, 0, 0);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  let scale = 1;
  if (opts.targetHeight && size.y > 0.0001) {
    scale = opts.targetHeight / size.y;
  } else if (opts.targetFootprint) {
    const span = Math.max(size.x, size.z);
    if (span > 0.0001) scale = opts.targetFootprint / span;
  }

  root.scale.setScalar(scale);
  root.updateMatrixWorld(true);
  const sBox = new THREE.Box3().setFromObject(root);
  const center = new THREE.Vector3();
  sBox.getCenter(center);

  if (opts.centerXZ !== false) {
    root.position.x -= center.x;
    root.position.z -= center.z;
  }
  root.position.y -= sBox.min.y;
  root.updateMatrixWorld(true);

  const finalSize = new THREE.Vector3();
  new THREE.Box3().setFromObject(root).getSize(finalSize);
  return finalSize;
}

/**
 * Attaches a Quaternius weapon/shield GLB into a character/monster hand bone,
 * automatically compensating for the bone's world scale (e.g. 100x FBX->GLB armatures!)
 * so weapons always render at exact real-world meter proportions in the actor's grip.
 */
export function mountNormalizedWeaponToHand(
  handBone: THREE.Object3D,
  weaponObj: THREE.Object3D,
  side: 'right' | 'left',
  spec: NormalizedWeaponSpec,
  scaleMultiplier = 1.0
): THREE.Group {
  const holder = new THREE.Group();

  // Compute raw weapon bounding box before mounting
  weaponObj.position.set(0, 0, 0);
  weaponObj.rotation.set(0, 0, 0);
  weaponObj.scale.setScalar(1);
  weaponObj.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(weaponObj);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);
  const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.01);

  // Measure the hand bone's real world scale (handles both 100x Quaternius & 1x rigs!)
  handBone.updateWorldMatrix(true, false);
  const boneWorldScale = new THREE.Vector3();
  handBone.getWorldScale(boneWorldScale);
  const avgBoneScale = Math.max(0.0001, (boneWorldScale.x + boneWorldScale.y + boneWorldScale.z) / 3);

  const desiredMeters = spec.targetLength * scaleMultiplier;
  const localScale = desiredMeters / (maxDim * avgBoneScale);
  weaponObj.scale.setScalar(localScale);

  // Shift grip handle cleanly into the palm (handle sits near lower 22% of Y for melee weapons, center for shields/bows/staves)
  const gripFraction =
    spec.gripStyle === 'shield' || spec.gripStyle === 'bow'
      ? 0.5
      : spec.gripStyle === 'staff'
        ? 0.45
        : 0.22;
  const gripY = rawBox.min.y + rawSize.y * gripFraction;
  weaponObj.position.set(
    -rawCenter.x * localScale,
    -gripY * localScale,
    -rawCenter.z * localScale
  );

  holder.add(weaponObj);

  // Align holder to match either Mixamo/Tripo `R_Hand`/`L_Hand` OR Quaternius `Middle1.R`/`Fist1.R` grip axes!
  const isTripoHand = handBone.name === 'R_Hand' || handBone.name === 'L_Hand';
  const dir = side === 'right' ? -1 : 1;
  if (isTripoHand) {
    if (spec.gripStyle === 'bow') {
      holder.rotation.set(0, Math.PI * 0.5, 0);
    } else if (spec.gripStyle === 'staff') {
      holder.rotation.set(Math.PI * 0.36, 0, 0);
    } else if (spec.gripStyle === 'dagger') {
      holder.rotation.set(Math.PI * 0.52, 0, dir * 0.18);
    } else {
      holder.rotation.set(Math.PI * 0.45, 0, dir * 0.15);
    }
  } else if (spec.gripStyle === 'shield') {
    holder.rotation.set(0.1, side === 'left' ? Math.PI * 0.5 : -Math.PI * 0.5, 0);
    holder.position.set(side === 'left' ? 0.08 / avgBoneScale : -0.08 / avgBoneScale, 0, 0.06 / avgBoneScale);
  } else if (spec.gripStyle === 'bow') {
    holder.rotation.set(0, Math.PI * 0.5, dir * Math.PI * 0.48);
  } else if (spec.gripStyle === 'staff') {
    holder.rotation.set(0.12, 0, dir * Math.PI * 0.48);
  } else {
    holder.rotation.set(0, 0, dir * Math.PI * 0.5);
  }

  handBone.add(holder);
  return holder;
}

/**
 * Recolors named material slots on `Fantasy_Hero.glb` (Hair, Shirt, UnderShirt, Pants, Detail, Boots, Skin)
 * so every Hero class and Whiterun NPC wears a bespoke medieval outfit in one unified art style!
 */
export type FantasyHeroPalette = Partial<
  Record<'Hair' | 'Shirt' | 'UnderShirt' | 'Pants' | 'Detail' | 'Boots' | 'Skin', number>
>;

export function applyFantasyHeroPalette(root: THREE.Object3D, palette?: FantasyHeroPalette): void {
  if (!palette) return;
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      const std = m as THREE.MeshStandardMaterial;
      if (!std.isMeshStandardMaterial) continue;
      const key = std.name as keyof FantasyHeroPalette;
      const hex = palette[key];
      if (hex !== undefined) {
        std.color.setHex(hex);
        std.needsUpdate = true;
      }
    }
  });
}

/**
 * Mounts a Quaternius sculpted Helmet (`Helmet1/2/3.glb`) or `ShoulderPads.glb` onto a character
 * `Head` or `Torso` bone, automatically compensating for the bone's world scale (e.g. 100x armatures!).
 */
export function mountArmorPieceToBone(
  bone: THREE.Object3D,
  armorObj: THREE.Object3D,
  opts: {
    targetWidthMeters: number;
    offsetMeters?: [number, number, number];
    rotEuler?: [number, number, number];
    tintHex?: number;
  }
): THREE.Group {
  const holder = new THREE.Group();
  armorObj.position.set(0, 0, 0);
  armorObj.rotation.set(0, 0, 0);
  armorObj.scale.setScalar(1);
  armorObj.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(armorObj);
  const rawSize = new THREE.Vector3();
  const rawCenter = new THREE.Vector3();
  rawBox.getSize(rawSize);
  rawBox.getCenter(rawCenter);
  const rawSpan = Math.max(rawSize.x, 0.01);

  bone.updateWorldMatrix(true, false);
  const boneWorldScale = new THREE.Vector3();
  bone.getWorldScale(boneWorldScale);
  const avgBoneScale = Math.max(0.0001, (boneWorldScale.x + boneWorldScale.y + boneWorldScale.z) / 3);

  const localScale = opts.targetWidthMeters / (rawSpan * avgBoneScale);
  armorObj.scale.setScalar(localScale);
  armorObj.position.set(
    -rawCenter.x * localScale,
    -rawCenter.y * localScale,
    -rawCenter.z * localScale
  );

  if (opts.tintHex !== undefined) {
    const tint = new THREE.Color(opts.tintHex);
    armorObj.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.material) return;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      for (const mm of mats) {
        if ((mm as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
          (mm as THREE.MeshStandardMaterial).color.multiply(tint);
        }
      }
    });
  }

  holder.add(armorObj);
  if (opts.offsetMeters) {
    holder.position.set(
      opts.offsetMeters[0] / avgBoneScale,
      opts.offsetMeters[1] / avgBoneScale,
      opts.offsetMeters[2] / avgBoneScale
    );
  }
  if (opts.rotEuler) {
    holder.rotation.set(opts.rotEuler[0], opts.rotEuler[1], opts.rotEuler[2]);
  }
  bone.add(holder);
  return holder;
}

/**
 * Resolves any semantic or legacy animation name (KayKit / Battleheart / generic)
 * to the best matching THREE.AnimationAction present on a Quaternius GLB rig.
 */
export function resolveStylizedAction(
  actions: Map<string, THREE.AnimationAction>,
  requestedName: string
): THREE.AnimationAction | null {
  if (actions.size === 0) return null;

  const exact = actions.get(requestedName);
  if (exact) return exact;

  // Build normalized suffix index (strips `CharacterArmature|...` prefixes cleanly)
  const entries = Array.from(actions.entries()).map(([name, action]) => {
    const parts = name.split('|');
    const clean = (parts[parts.length - 1] || name).toLowerCase();
    return { name, clean, fullLower: name.toLowerCase(), action };
  });

  const findByPatterns = (patterns: string[]): THREE.AnimationAction | null => {
    for (const pat of patterns) {
      const p = pat.toLowerCase();
      const exactSuffix = entries.find((e) => e.clean === p);
      if (exactSuffix) return exactSuffix.action;
    }
    for (const pat of patterns) {
      const p = pat.toLowerCase();
      const partial = entries.find((e) => e.clean.includes(p) || e.fullLower.includes(p));
      if (partial) return partial.action;
    }
    return null;
  };

  const req = requestedName.toLowerCase();

  // Death
  if (req.includes('death') || req.includes('die')) {
    return findByPatterns(['death', 'die', 'hurt']);
  }
  // Hit reaction
  if (req.includes('hit') || req.includes('flinch') || req.includes('damage') || req.includes('hurt')) {
    return findByPatterns(
      req.includes('b') || req.includes('2')
        ? ['recievehit_2', 'hitrecieve_2', 'recievehit_attacking', 'hitreact', 'hurt', 'recievehit', 'hitrecieve', 'hit']
        : ['recievehit', 'hitrecieve', 'hitreact', 'hurt', 'hit']
    );
  }
  // Roll / Dodge / Dash
  if (req.includes('dodge') || req.includes('roll') || req.includes('dash')) {
    return findByPatterns(['roll', 'jump', 'run', 'fast_flying']);
  }
  // Greet / Cheer / Interact
  if (req.includes('cheer') || req.includes('wave')) {
    return findByPatterns(['wave', 'pickup', 'yes', 'interact', 'idle']);
  }
  if (req.includes('interact') || req.includes('pickup')) {
    return findByPatterns(['pickup', 'interact', 'wave', 'idle']);
  }
  // Spellcast / Ranged shoot
  if (req.includes('spell') || req.includes('shoot') || req.includes('bow') || req.includes('throw')) {
    return findByPatterns([
      'spell1',
      'spell2',
      'staff_attack',
      'dagger_attack',
      'gun_shoot',
      'weapon',
      'sword_slash',
      'attack',
      'punch_right',
      'punch',
    ]);
  }
  // Block / Guard
  if (req.includes('block') || req.includes('guard')) {
    return findByPatterns(['attacking_idle', 'idle_weapon', 'idle_sword', 'idle_attacking', 'duck', 'idle']);
  }
  // Unarmed / Kick / Punch
  if (req.includes('kick')) {
    return findByPatterns(['kick_right', 'kick_left', 'dagger_attack2', 'punch_right', 'punch', 'attack']);
  }
  if (req.includes('punch') || req.includes('unarmed')) {
    if (req.includes('idle')) {
      return findByPatterns(['attacking_idle', 'idle_neutral', 'idle']);
    }
    return findByPatterns(
      req.includes('b') || req.includes('left')
        ? ['punch_left', 'dagger_attack2', 'punch', 'attack']
        : ['punch_right', 'punch', 'dagger_attack', 'attack']
    );
  }
  // Melee Attack (Sword / Axe / Dagger / Bite / Weapon)
  if (
    req.includes('attack') ||
    req.includes('slash') ||
    req.includes('chop') ||
    req.includes('stab') ||
    req.includes('slice') ||
    req.includes('spin') ||
    req.includes('whirlwind') ||
    req.includes('bite')
  ) {
    if (req.includes('2') || req.includes('stab') || req.includes('dual')) {
      return findByPatterns([
        'dagger_attack2',
        'dagger_attack',
        'staff_attack',
        'sword_slash',
        'sword',
        'weapon',
        'attack',
        'punch',
      ]);
    }
    return findByPatterns([
      'dagger_attack',
      'staff_attack',
      'sword_slash',
      'sword',
      'weapon',
      'zombiebite',
      'bite',
      'attack',
      'headbutt',
      'punch_right',
      'punch',
    ]);
  }
  // Running / Fast movement
  if (req.includes('run') || req.includes('gallop') || req.includes('charge')) {
    return findByPatterns(['run_weapon', 'run', 'fast_flying', 'zombierun', 'walk']);
  }
  // Walking
  if (req.includes('walk')) {
    return findByPatterns(['walk', 'zombiewalk', 'run', 'fast_flying']);
  }
  // Idle variants
  if (req.includes('2h') || req.includes('combat') || req.includes('sword')) {
    return findByPatterns(['attacking_idle', 'idle_weapon', 'idle_attacking', 'idle_sword', 'flying_idle', 'zombieidle', 'idle']);
  }
  if (req.includes('idle') || req.includes('spawn') || req.includes('stand')) {
    return findByPatterns(['idle', 'idle_weapon', 'attacking_idle', 'flying_idle', 'zombieidle']);
  }

  return findByPatterns([req, 'idle', 'flying_idle', 'zombieidle']) ?? entries[0]?.action ?? null;
}
