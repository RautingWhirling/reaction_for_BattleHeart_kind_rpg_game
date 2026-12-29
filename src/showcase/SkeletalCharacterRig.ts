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
  applyFantasyHeroPalette,
  findHandBone,
  inferWeaponSpec,
  mountArmorPieceToBone,
  mountNormalizedWeaponToHand,
  normalizeModelToHeight,
  resolveStylizedAction,
} from './AssetManifest';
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
  private attachedHelmet: THREE.Object3D | null = null;
  private attachedCape: THREE.Object3D | null = null;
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
    if (seq !== this.loadSeq) return;

    this.clearCurrentModel();

    this.heroId = heroId;
    this.modelRoot = root;

    // Normalize Quaternius hero height cleanly to exact world meters and pin feet to y = 0
    normalizeModelToHeight(root, def.targetHeight);
    this.boneRefs = collectHeroicBoneRefs(root);
    this.container.add(root);

    // Hide any built-in hand props (e.g. Hooded_Adventurer's baked Sword)
    for (const nodeName of def.builtInWeaponNodes) {
      const node = findNodeNormalized(root, nodeName);
      if (node) node.visible = false;
    }

    // Apply bespoke medieval armor/cloth material palette for cohesive Quaternius Fantasy Heroes
    applyFantasyHeroPalette(root, def.palette);

    // Mount sculpted Quaternius Helmet (on Head), ShoulderPads & flowing Cape (on Torso)!
    const headBone = findNodeNormalized(root, 'Head');
    const torsoBone = findNodeNormalized(root, 'Torso') ?? findNodeNormalized(root, 'Chest');
    if (headBone && def.helmetGlb) {
      const helmObj = await assetLoader.instantiateProp(def.helmetGlb, true);
      if (seq !== this.loadSeq) return;
      this.attachedHelmet = mountArmorPieceToBone(headBone, helmObj, {
        targetWidthMeters: 0.64,
        offsetMeters: [0, 0.34, 0.02],
        tintHex: def.helmetTint,
      });
    }
    if (torsoBone && def.shoulderPadsGlb) {
      const padsObj = await assetLoader.instantiateProp(def.shoulderPadsGlb, true);
      if (seq !== this.loadSeq) return;
      mountArmorPieceToBone(torsoBone, padsObj, {
        targetWidthMeters: 0.88,
        offsetMeters: [0, 0.24, 0.0],
        tintHex: def.shoulderTint,
      });
    }
    if (torsoBone && def.capeColor !== undefined) {
      const capeMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 1.05, 0.06),
        new THREE.MeshStandardMaterial({
          color: def.capeColor,
          roughness: 0.82,
          metalness: 0.06,
        })
      );
      capeMesh.castShadow = true;
      this.attachedCape = mountArmorPieceToBone(torsoBone, capeMesh, {
        targetWidthMeters: 0.62,
        offsetMeters: [0, -0.26, -0.26],
        rotEuler: [0.16, 0, 0],
      });
    }

    // Collect cloned materials for crisp hit flash, tint & translucent stealth/ethereal visuals
    this.flashMeshes = [];
    this.originalBaseColors.clear();
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if ((m as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            const std = m as THREE.MeshStandardMaterial;
            if (def.bodyTint !== undefined) {
              std.color.multiply(new THREE.Color(def.bodyTint));
            }
            this.flashMeshes.push(std);
            this.originalBaseColors.set(std, std.color.clone());
          }
        }
      }
    });

    this.mixer = new THREE.AnimationMixer(root);
    this.actions.clear();
    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }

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
    this.applySurfaceStyle();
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
    const handR = findHandBone(this.modelRoot, 'right');
    const handL = findHandBone(this.modelRoot, 'left');

    if (this.attachedRight && this.attachedRight.parent) {
      this.attachedRight.parent.remove(this.attachedRight);
      this.attachedRight = null;
    }
    if (this.attachedLeft && this.attachedLeft.parent) {
      this.attachedLeft.parent.remove(this.attachedLeft);
      this.attachedLeft = null;
    }

    if (handR && loadout.rightHand) {
      this.attachedRight = await this.mountToBone(handR, loadout.rightHand, 'right');
    }
    if (handL && loadout.leftHand) {
      this.attachedLeft = await this.mountToBone(handL, loadout.leftHand, 'left');
    }

    if (!this.oneShotState) {
      this.playLoop(loadout.idleAnim, 0.16);
    }
  }

  private async mountToBone(
    bone: THREE.Object3D,
    def: BoneAttachmentDef,
    side: 'right' | 'left'
  ): Promise<THREE.Object3D> {
    if (def.assetUrl === 'procedural://iron_knuckles' || def.assetUrl === 'procedural://wind_wraps') {
      const fist = this.createProceduralFistGear(def.assetUrl === 'procedural://wind_wraps');
      return mountNormalizedWeaponToHand(bone, fist, side, { targetLength: 0.28, gripStyle: 'dagger' }, 1.0);
    }
    if (def.assetUrl === 'procedural://spellbook_tome') {
      const tome = this.createProceduralGrimoire();
      return mountNormalizedWeaponToHand(bone, tome, side, { targetLength: 0.42, gripStyle: 'shield' }, 1.0);
    }

    const weapon = await assetLoader.instantiateProp(def.assetUrl);
    const spec = inferWeaponSpec(def.assetUrl);
    return mountNormalizedWeaponToHand(bone, weapon, side, spec, def.scale ?? 1.0);
  }

  private createProceduralGrimoire(): THREE.Group {
    const grp = new THREE.Group();
    const coverMat = new THREE.MeshStandardMaterial({ color: 0x3b0764, roughness: 0.65 });
    const pageMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.28,
      roughness: 0.75,
    });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.55, roughness: 0.35 });
    const cover = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.42, 0.08), coverMat);
    const pages = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.095), pageMat);
    const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.1), goldMat);
    clasp.position.x = 0.14;
    grp.add(cover, pages, clasp);
    return grp;
  }

  private createProceduralFistGear(isWindWrap: boolean): THREE.Group {
    const grp = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: isWindWrap ? 0x38bdf8 : 0x94a3b8,
      emissive: isWindWrap ? 0x0ea5e9 : 0x000000,
      emissiveIntensity: isWindWrap ? 0.45 : 0,
      metalness: isWindWrap ? 0.25 : 0.6,
      roughness: isWindWrap ? 0.5 : 0.35,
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

  public async syncFromEquippedGear(gear: EquippedGearMap): Promise<void> {
    const profile = deriveWeaponProfileFromGear(gear);
    this.loadoutId = profile.loadoutId as WeaponLoadoutId;
    if (!this.modelRoot) return;

    const handR = findHandBone(this.modelRoot, 'right');
    const handL = findHandBone(this.modelRoot, 'left');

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
      this.attachedRight = await this.mountToBone(handR, mainItem.visualAsset, 'right');
    }
    if (handL && offItem?.visualAsset) {
      this.attachedLeft = await this.mountToBone(handL, offItem.visualAsset, 'left');
    }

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
    if (this.attachedHelmet) {
      this.attachedHelmet.visible = this.showHelmet;
    }
    if (this.attachedCape) {
      this.attachedCape.visible = this.showCape;
    }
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
    const next = resolveStylizedAction(this.actions, clipName);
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
    const next = resolveStylizedAction(this.actions, clipName);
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
    this.currentClipName = next.getClip().name;
    this.oneShotState = {
      clipName: next.getClip().name,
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
    this.attachedHelmet = null;
    this.attachedCape = null;
    this.activeAction = null;
    this.oneShotState = null;
    this.actions.clear();
  }

  public dispose(): void {
    this.clearCurrentModel();
  }
}
