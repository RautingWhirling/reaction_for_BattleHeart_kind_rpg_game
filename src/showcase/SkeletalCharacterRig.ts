import * as THREE from 'three';
import { EQUIPMENT_BY_ID } from '../core/legacy/equipmentCatalog';
import { deriveWeaponProfileFromGear } from '../core/legacy/legacyStats';
import type { EquippedGearMap } from '../core/legacy/types';
import {
  type BoneAttachmentDef,
  HERO_CATALOG,
  type HeroId,
  WEAPON_LOADOUTS,
  type WeaponLoadoutId,
} from './AssetCatalog';
import { assetLoader } from './AssetLoader';
import {
  applyHeroicProportionsPostMixer,
  type CharacterProportionMode,
  collectHeroicBoneRefs,
  type HeroicBoneRefs,
  prepareHeroicProportionsPreMixer,
} from './HeroicProportions';

export interface OneShotOptions {
  fadeIn?: number;
  timeScale?: number;
  hitNormalizedTime?: number;
  onHitFrame?: () => void;
  onFinish?: () => void;
}

function findNodeNormalized(root: THREE.Object3D, name: string): THREE.Object3D | null {
  const exact = root.getObjectByName(name);
  if (exact) return exact;
  const sanitized = name.replace(/[.\[\]:/]/g, '');
  const bySanitized = root.getObjectByName(sanitized);
  if (bySanitized) return bySanitized;
  const target = sanitized.toLowerCase();
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (found) return;
    if (obj.name.replace(/[.\[\]:/]/g, '').toLowerCase() === target) {
      found = obj;
    }
  });
  return found;
}

export class SkeletalCharacterRig {
  public readonly container = new THREE.Group();
  public modelRoot: THREE.Object3D | null = null;
  public mixer: THREE.AnimationMixer | null = null;
  public skeletonHelper: THREE.SkeletonHelper | null = null;
  private helperScene: THREE.Scene | null = null;

  public heroId: HeroId = 'knight';
  public loadoutId: WeaponLoadoutId = 'sword_shield';
  public currentClipName = 'Idle';
  public globalTimeScale = 1.0;

  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private oneShotState: {
    clipName: string;
    duration: number;
    elapsed: number;
    hitTime: number;
    hitFired: boolean;
    onHitFrame?: () => void;
    onFinish?: () => void;
  } | null = null;

  private attachedRight: THREE.Object3D | null = null;
  private attachedLeft: THREE.Object3D | null = null;
  private flashMeshes: THREE.MeshStandardMaterial[] = [];
  private originalBaseColors = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private hitFlashTimer = 0;

  public showHelmet = true;
  public showCape = true;
  public showSkeleton = false;
  public isStealthed = false;
  public isEthereal = false;
  public proportionMode: CharacterProportionMode = 'heroic';

  private boneRefs: HeroicBoneRefs | null = null;
  private loadSeq = 0;

  public attachHelperScene(scene: THREE.Scene): void {
    this.helperScene = scene;
    if (this.skeletonHelper && this.skeletonHelper.parent !== scene) {
      scene.add(this.skeletonHelper);
    }
  }

  public async loadHero(heroId: HeroId, loadoutId?: WeaponLoadoutId): Promise<void> {
    const seq = ++this.loadSeq;
    const def = HERO_CATALOG[heroId];
    const targetLoadout = loadoutId ?? def.defaultLoadout;

    const { root, animations } = await assetLoader.instantiateCharacter(def.modelUrl);
    if (seq !== this.loadSeq) return; // superseded by newer switch

    // Cleanup old character
    this.clearCurrentModel();

    this.heroId = heroId;
    this.modelRoot = root;
    this.boneRefs = collectHeroicBoneRefs(root);
    this.container.add(root);

    // Hide all built-in hand meshes so cross-class bone-attached weapons never overlap!
    for (const nodeName of def.builtInWeaponNodes) {
      const node = findNodeNormalized(root, nodeName);
      if (node) node.visible = false;
    }

    // Collect materials for crisp hit flash & translucent shadow stealth visual
    this.flashMeshes = [];
    this.originalBaseColors.clear();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = m as THREE.MeshStandardMaterial;
            this.flashMeshes.push(std);
            this.originalBaseColors.set(std, std.color.clone());
          }
        }
      }
    });

    // Setup AnimationMixer & all 76 clips
    this.mixer = new THREE.AnimationMixer(root);
    this.actions.clear();
    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

    // Live SkeletonHelper MUST live at scene root (never inside moved container) to avoid double-transform!
    this.skeletonHelper = new THREE.SkeletonHelper(root);
    this.skeletonHelper.visible = this.showSkeleton;
    const helperMat = this.skeletonHelper.material as THREE.LineBasicMaterial;
    helperMat.depthTest = false;
    helperMat.depthWrite = false;
    helperMat.transparent = true;
    helperMat.opacity = 1.0;
    this.skeletonHelper.renderOrder = 999;
    if (this.helperScene) {
      this.helperScene.add(this.skeletonHelper);
    }

    this.applyAccessoryVisibility();
    this.applySkeletonXrayStyle();
    await this.equipLoadout(targetLoadout);

    const loadout = WEAPON_LOADOUTS[this.loadoutId];
    this.playLoop(loadout.idleAnim, 0.05);
    applyHeroicProportionsPostMixer(this.boneRefs, this.proportionMode);
  }

  public setProportionMode(mode: CharacterProportionMode): void {
    this.proportionMode = mode;
    prepareHeroicProportionsPreMixer(this.boneRefs);
    applyHeroicProportionsPostMixer(this.boneRefs, this.proportionMode);
  }

  public async equipLoadout(loadoutId: WeaponLoadoutId): Promise<void> {
    this.loadoutId = loadoutId;
    if (!this.modelRoot) return;

    const loadout = WEAPON_LOADOUTS[loadoutId];
    const handR = findNodeNormalized(this.modelRoot, 'handslot.r');
    const handL = findNodeNormalized(this.modelRoot, 'handslot.l');

    if (this.attachedRight && this.attachedRight.parent) {
      this.attachedRight.parent.remove(this.attachedRight);
      this.attachedRight = null;
    }
    if (this.attachedLeft && this.attachedLeft.parent) {
      this.attachedLeft.parent.remove(this.attachedLeft);
      this.attachedLeft = null;
    }

    if (handR && loadout.rightHand) {
      this.attachedRight = await this.mountToBone(handR, loadout.rightHand);
    }
    if (handL && loadout.leftHand) {
      this.attachedLeft = await this.mountToBone(handL, loadout.leftHand);
    }

    // Switch idle pose seamlessly if currently idle
    if (!this.oneShotState) {
      this.playLoop(loadout.idleAnim, 0.16);
    }
  }

  private async mountToBone(
    bone: THREE.Object3D,
    def: BoneAttachmentDef
  ): Promise<THREE.Object3D> {
    let weapon: THREE.Object3D;
    if (def.assetUrl === 'procedural://iron_mace') {
      weapon = this.createProceduralIronMace();
    } else if (def.assetUrl === 'procedural://recurve_bow') {
      weapon = this.createProceduralRecurveBow();
    } else if (def.assetUrl === 'procedural://iron_knuckles') {
      weapon = this.createProceduralFistGear(false);
    } else if (def.assetUrl === 'procedural://wind_wraps') {
      weapon = this.createProceduralFistGear(true);
    } else {
      weapon = await assetLoader.instantiateProp(def.assetUrl);
    }
    weapon.position.set(def.pos[0], def.pos[1], def.pos[2]);
    weapon.quaternion.set(def.quat[0], def.quat[1], def.quat[2], def.quat[3]);
    if (def.scale && def.scale !== 1) {
      weapon.scale.setScalar(def.scale);
    }
    bone.add(weapon);
    return weapon;
  }

  private createProceduralIronMace(): THREE.Group {
    const grp = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.85 });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.72,
      roughness: 0.34,
    });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.92, 8), woodMat);
    shaft.position.y = 0.34;
    shaft.castShadow = true;
    grp.add(shaft);

    const pommel = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), ironMat);
    pommel.position.y = -0.11;
    grp.add(pommel);

    const headCore = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), ironMat);
    headCore.position.y = 0.84;
    headCore.castShadow = true;
    grp.add(headCore);

    // 4 heavy flanges around mace head
    const flangeGeo = new THREE.BoxGeometry(0.36, 0.24, 0.06);
    for (let i = 0; i < 2; i++) {
      const flange = new THREE.Mesh(flangeGeo, ironMat);
      flange.position.y = 0.84;
      flange.rotation.y = (i * Math.PI) / 2;
      flange.castShadow = true;
      grp.add(flange);
    }
    return grp;
  }

  private createProceduralRecurveBow(): THREE.Group {
    const grp = new THREE.Group();
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.6 });
    const stringMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x34d399,
      emissiveIntensity: 0.25,
    });

    // Curved wooden bow arc (half torus!)
    const arc = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.038, 7, 16, Math.PI * 0.92), woodMat);
    arc.rotation.z = -Math.PI * 0.46;
    arc.position.z = 0.22;
    arc.castShadow = true;
    grp.add(arc);

    // Center leather grip
    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.24, 8), gripMat);
    grip.position.set(0, 0, 0.22);
    grp.add(grip);

    // Taut bowstring spanning top to bottom tips
    const bowstring = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.18, 5), stringMat);
    bowstring.position.set(0, 0, 0.08);
    grp.add(bowstring);

    grp.rotation.y = Math.PI * 0.5;
    return grp;
  }

  private createProceduralFistGear(isWindWrap: boolean): THREE.Group {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: isWindWrap ? 0x38bdf8 : 0x94a3b8,
      emissive: isWindWrap ? 0x0ea5e9 : 0x000000,
      emissiveIntensity: isWindWrap ? 0.35 : 0,
      metalness: isWindWrap ? 0.25 : 0.78,
      roughness: isWindWrap ? 0.5 : 0.3,
    });
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 7, 12), mat);
    guard.rotation.x = Math.PI / 2;
    grp.add(guard);

    const studGeo = new THREE.ConeGeometry(0.038, 0.09, 5);
    for (let i = -1; i <= 1; i++) {
      const stud = new THREE.Mesh(studGeo, mat);
      stud.position.set(i * 0.075, 0.04, 0.16);
      stud.rotation.x = Math.PI / 2;
      grp.add(stud);
    }
    return grp;
  }

  public setShowHelmet(show: boolean): void {
    this.showHelmet = show;
    this.applyAccessoryVisibility();
  }

  public setShowCape(show: boolean): void {
    this.showCape = show;
    this.applyAccessoryVisibility();
  }

  /**
   * Live-binds 3D hand-bone weapons, offhands, helmet, and cape directly from the 7-slot EquippedGearMap!
   */
  public async syncFromEquippedGear(gear: EquippedGearMap): Promise<void> {
    const profile = deriveWeaponProfileFromGear(gear);
    this.loadoutId = profile.loadoutId as WeaponLoadoutId;
    if (!this.modelRoot) return;

    const handR = findNodeNormalized(this.modelRoot, 'handslot.r');
    const handL = findNodeNormalized(this.modelRoot, 'handslot.l');

    if (this.attachedRight && this.attachedRight.parent) {
      this.attachedRight.parent.remove(this.attachedRight);
      this.attachedRight = null;
    }
    if (this.attachedLeft && this.attachedLeft.parent) {
      this.attachedLeft.parent.remove(this.attachedLeft);
      this.attachedLeft = null;
    }

    const mainItem = gear.mainHand ? EQUIPMENT_BY_ID[gear.mainHand] : null;
    const offItem = gear.offHand ? EQUIPMENT_BY_ID[gear.offHand] : null;

    if (handR && mainItem?.visualAsset) {
      this.attachedRight = await this.mountToBone(handR, mainItem.visualAsset);
    }
    if (handL && offItem?.visualAsset) {
      this.attachedLeft = await this.mountToBone(handL, offItem.visualAsset);
    }

    // Helm & Cloak slots live-toggle the 3D helmet & cape meshes!
    this.showHelmet = Boolean(gear.helm);
    this.showCape = Boolean(gear.cloak);
    this.applyAccessoryVisibility();
    this.applySurfaceStyle();

    if (!this.oneShotState) {
      const loadout = WEAPON_LOADOUTS[this.loadoutId];
      this.playLoop(loadout.idleAnim, 0.16);
    }
  }

  public setShowSkeleton(show: boolean): void {
    this.showSkeleton = show;
    if (this.skeletonHelper) {
      this.skeletonHelper.visible = show;
    }
    this.applySurfaceStyle();
  }

  public setStealthVisual(stealthed: boolean): void {
    if (this.isStealthed === stealthed) return;
    this.isStealthed = stealthed;
    this.applySurfaceStyle();
  }

  public setEtherealVisual(ethereal: boolean): void {
    if (this.isEthereal === ethereal) return;
    this.isEthereal = ethereal;
    this.applySurfaceStyle();
  }

  private applySkeletonXrayStyle(): void {
    this.applySurfaceStyle();
  }

  /**
   * Unified visual shader/material sync:
   * - Stealth: authentic Battleheart translucent dark shadow silhouette across body + held weapons!
   * - Ethereal (Monk Empty Body): glowing cyan-gold translucent incorporeal spirit silhouette!
   * - Skeleton X-ray: semi-transparent body showing internal bone rig!
   */
  private applySurfaceStyle(): void {
    const transparent = this.showSkeleton || this.isStealthed || this.isEthereal;
    const opacity = this.isStealthed ? 0.36 : this.isEthereal ? 0.45 : this.showSkeleton ? 0.42 : 1.0;

    for (const m of this.flashMeshes) {
      const orig = this.originalBaseColors.get(m);
      m.transparent = transparent;
      m.opacity = opacity;
      if (orig) {
        if (this.isStealthed) {
          m.color.copy(orig).multiplyScalar(0.24);
        } else if (this.isEthereal) {
          m.color.setHex(0xbae6fd);
        } else {
          m.color.copy(orig);
        }
      }
      m.needsUpdate = true;
    }

    // Apply translucent silhouette to held weapons too
    for (const held of [this.attachedRight, this.attachedLeft]) {
      if (!held) continue;
      held.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || !mesh.material) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mm of mats) {
          if ((mm as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = mm as THREE.MeshStandardMaterial;
            std.transparent = this.isStealthed || this.isEthereal;
            std.opacity = this.isStealthed ? 0.36 : this.isEthereal ? 0.45 : 1.0;
            std.needsUpdate = true;
          }
        }
      });
    }
  }

  private applyAccessoryVisibility(): void {
    if (!this.modelRoot) return;
    const def = HERO_CATALOG[this.heroId];
    if (def.helmetNode) {
      const h = findNodeNormalized(this.modelRoot, def.helmetNode);
      if (h) h.visible = this.showHelmet;
    }
    if (def.capeNode) {
      const c = findNodeNormalized(this.modelRoot, def.capeNode);
      if (c) c.visible = this.showCape;
    }
  }

  public triggerHitFlash(duration = 0.12): void {
    this.hitFlashTimer = duration;
  }

  public isInOneShot(): boolean {
    return this.oneShotState !== null;
  }

  public getOneShotProgress(): number {
    if (!this.oneShotState || this.oneShotState.duration <= 0) return 1;
    return Math.min(1, this.oneShotState.elapsed / this.oneShotState.duration);
  }

  public cancelOneShot(): void {
    this.oneShotState = null;
  }

  public playLoop(clipName: string, fadeDuration = 0.16, timeScale = 1.0): void {
    const next = this.actions.get(clipName) ?? this.actions.get('Idle');
    if (!next) return;
    if (this.activeAction === next && next.isRunning() && !this.oneShotState) {
      next.timeScale = timeScale;
      return;
    }

    this.oneShotState = null;
    next.enabled = true;
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.timeScale = timeScale;
    next.reset();

    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fadeDuration, false);
      next.play();
    } else {
      next.fadeIn(fadeDuration).play();
    }

    this.activeAction = next;
    this.currentClipName = next.getClip().name;
  }

  public playOneShot(clipName: string, opts?: OneShotOptions): boolean {
    const next = this.actions.get(clipName);
    if (!next) return false;

    const fadeIn = opts?.fadeIn ?? 0.08;
    const timeScale = opts?.timeScale ?? 1.0;
    const clipDuration = next.getClip().duration / Math.max(0.1, timeScale);

    next.enabled = true;
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.timeScale = timeScale;
    next.reset();

    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fadeIn, false);
      next.play();
    } else {
      next.fadeIn(fadeIn).play();
    }

    this.activeAction = next;
    this.currentClipName = clipName;
    this.oneShotState = {
      clipName,
      duration: clipDuration,
      elapsed: 0,
      hitTime: clipDuration * (opts?.hitNormalizedTime ?? 0.4),
      hitFired: false,
      onHitFrame: opts?.onHitFrame,
      onFinish: opts?.onFinish,
    };
    return true;
  }

  public getWeaponTipWorldPos(fromLeftHand = false): THREE.Vector3 {
    const out = new THREE.Vector3();
    const targetHand = fromLeftHand ? this.attachedLeft : this.attachedRight;
    if (targetHand) {
      targetHand.getWorldPosition(out);
      out.y += 0.35;
      return out;
    }
    this.container.getWorldPosition(out);
    out.y += 1.2;
    return out;
  }

  public update(dt: number): void {
    const scaledDt = dt * this.globalTimeScale;
    prepareHeroicProportionsPreMixer(this.boneRefs);
    if (this.mixer) {
      this.mixer.update(scaledDt);
    }
    applyHeroicProportionsPostMixer(this.boneRefs, this.proportionMode);

    if (this.oneShotState) {
      this.oneShotState.elapsed += scaledDt;
      if (!this.oneShotState.hitFired && this.oneShotState.elapsed >= this.oneShotState.hitTime) {
        this.oneShotState.hitFired = true;
        this.oneShotState.onHitFrame?.();
      }
      if (this.oneShotState && this.oneShotState.elapsed >= this.oneShotState.duration - 0.04) {
        const finishedCb = this.oneShotState.onFinish;
        this.oneShotState = null;
        finishedCb?.();
      }
    }

    if (this.hitFlashTimer > 0) {
      this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
      const flashing = this.hitFlashTimer > 0;
      for (const m of this.flashMeshes) {
        if (flashing) {
          m.emissive.setHex(0xffffff);
          m.emissiveIntensity = 0.75;
        } else if (this.isStealthed) {
          m.emissive.setHex(0x2e1065);
          m.emissiveIntensity = 0.45;
        } else if (this.isEthereal) {
          m.emissive.setHex(0x22d3ee);
          m.emissiveIntensity = 0.55;
        } else {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }
    } else if (this.isStealthed) {
      for (const m of this.flashMeshes) {
        m.emissive.setHex(0x2e1065);
        m.emissiveIntensity = 0.45;
      }
    } else if (this.isEthereal) {
      for (const m of this.flashMeshes) {
        m.emissive.setHex(0x22d3ee);
        m.emissiveIntensity = 0.55;
      }
    } else {
      for (const m of this.flashMeshes) {
        if (m.emissiveIntensity !== 0) {
          m.emissive.setHex(0x000000);
          m.emissiveIntensity = 0;
        }
      }
    }
  }

  private clearCurrentModel(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer = null;
    }
    if (this.skeletonHelper) {
      this.skeletonHelper.parent?.remove(this.skeletonHelper);
      this.skeletonHelper.dispose();
      this.skeletonHelper = null;
    }
    if (this.modelRoot) {
      this.container.remove(this.modelRoot);
      this.modelRoot = null;
    }
    this.boneRefs = null;
    this.attachedRight = null;
    this.attachedLeft = null;
    this.activeAction = null;
    this.oneShotState = null;
    this.actions.clear();
  }

  public dispose(): void {
    this.clearCurrentModel();
  }
}
