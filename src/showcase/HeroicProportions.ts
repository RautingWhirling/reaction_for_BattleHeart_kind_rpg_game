import * as THREE from 'three';

export type CharacterProportionMode = 'heroic' | 'chibi';

export interface HeroicBoneRefs {
  isNativeHeroic: boolean;
  hips: THREE.Object3D | null;
  spine: THREE.Object3D | null;
  chest: THREE.Object3D | null;
  head: THREE.Object3D | null;
  upperLegL: THREE.Object3D | null;
  upperLegR: THREE.Object3D | null;
  footL: THREE.Object3D | null;
  footR: THREE.Object3D | null;
  upperArmL: THREE.Object3D | null;
  upperArmR: THREE.Object3D | null;
  handL: THREE.Object3D | null;
  handR: THREE.Object3D | null;
  headRestY: number;
  appliedHipsLift: number;
}

function findBone(root: THREE.Object3D, name: string): THREE.Object3D | null {
  const exact = root.getObjectByName(name);
  if (exact) return exact;
  const target = name.replace(/[.\[\]:/]/g, '').toLowerCase();
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (obj.name.replace(/[.\[\]:/]/g, '').toLowerCase() === target) {
      found = obj;
    }
  });
  return found;
}

export function collectHeroicBoneRefs(root: THREE.Object3D): HeroicBoneRefs {
  const isNativeHeroic = Boolean(root.getObjectByName('CharacterArmature'));
  const head = findBone(root, 'head');
  return {
    isNativeHeroic,
    hips: findBone(root, 'hips'),
    spine: findBone(root, 'spine') ?? findBone(root, 'abdomen'),
    chest: findBone(root, 'chest') ?? findBone(root, 'torso'),
    head,
    upperLegL: findBone(root, 'upperleg.l'),
    upperLegR: findBone(root, 'upperleg.r'),
    footL: findBone(root, 'foot.l'),
    footR: findBone(root, 'foot.r'),
    upperArmL: findBone(root, 'upperarm.l'),
    upperArmR: findBone(root, 'upperarm.r'),
    handL: findBone(root, 'hand.l') ?? findBone(root, 'wrist.l'),
    handR: findBone(root, 'hand.r') ?? findBone(root, 'wrist.r'),
    headRestY: head ? head.position.y : 0.269,
    appliedHipsLift: 0,
  };
}

export function prepareHeroicProportionsPreMixer(refs: HeroicBoneRefs | null): void {
  if (!refs || !refs.hips || refs.appliedHipsLift === 0) return;
  refs.hips.position.y -= refs.appliedHipsLift;
  refs.appliedHipsLift = 0;
}

/**
 * 100% Idempotent Post-Mixer Skeletal Proportion Retargeting:
 * - Native Quaternius Stylized Humanoid rigs (`CharacterArmature`) already feature sleek natural
 *   heroic proportions, so `heroic` preserves their clean authored silhouette while `chibi` applies
 *   a subtle compact Battleheart-style head accent without distorting joints.
 * - Legacy KayKit rigs retain their heroic leg-lengthening retargeting when loaded.
 */
export function applyHeroicProportionsPostMixer(
  refs: HeroicBoneRefs | null,
  mode: CharacterProportionMode
): void {
  if (!refs) return;

  if (refs.isNativeHeroic) {
    if (refs.head) {
      if (mode === 'chibi') {
        refs.head.scale.set(1.24, 1.24, 1.24);
      } else {
        refs.head.scale.set(1, 1, 1);
      }
    }
    return;
  }

  if (mode === 'chibi') {
    if (refs.upperLegL) refs.upperLegL.scale.set(1, 1, 1);
    if (refs.upperLegR) refs.upperLegR.scale.set(1, 1, 1);
    if (refs.footL) refs.footL.scale.set(1, 1, 1);
    if (refs.footR) refs.footR.scale.set(1, 1, 1);
    if (refs.spine) refs.spine.scale.set(1, 1, 1);
    if (refs.chest) refs.chest.scale.set(1, 1, 1);
    if (refs.head) {
      refs.head.scale.set(1, 1, 1);
      refs.head.position.y = refs.headRestY;
    }
    if (refs.upperArmL) refs.upperArmL.scale.set(1, 1, 1);
    if (refs.upperArmR) refs.upperArmR.scale.set(1, 1, 1);
    if (refs.handL) refs.handL.scale.set(1, 1, 1);
    if (refs.handR) refs.handR.scale.set(1, 1, 1);
    return;
  }

  if (refs.hips) {
    const lift = refs.hips.position.y * 0.36;
    refs.hips.position.y += lift;
    refs.appliedHipsLift = lift;
  }
  if (refs.upperLegL) refs.upperLegL.scale.set(0.84, 1.36, 0.84);
  if (refs.upperLegR) refs.upperLegR.scale.set(0.84, 1.36, 0.84);
  if (refs.footL) refs.footL.scale.set(1.02, 0.78, 1.02);
  if (refs.footR) refs.footR.scale.set(1.02, 0.78, 1.02);
  if (refs.spine) refs.spine.scale.set(0.85, 1.13, 0.85);
  if (refs.chest) refs.chest.scale.set(1.04, 1.05, 0.96);
  if (refs.head) {
    refs.head.scale.set(0.75, 0.56, 0.81);
    refs.head.position.y = refs.headRestY + 0.025;
  }
  if (refs.upperArmL) refs.upperArmL.scale.set(0.84, 1.15, 0.84);
  if (refs.upperArmR) refs.upperArmR.scale.set(0.84, 1.15, 0.84);
  if (refs.handL) refs.handL.scale.set(1.05, 0.9, 1.05);
  if (refs.handR) refs.handR.scale.set(1.05, 0.9, 1.05);
}
