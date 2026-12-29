import * as THREE from 'three';
import { assetLoader } from './AssetLoader';
import {
  applyFantasyHeroPalette,
  type FantasyHeroPalette,
  findHandBone,
  inferWeaponSpec,
  mountArmorPieceToBone,
  mountNormalizedWeaponToHand,
  normalizeModelToHeight,
  resolveStylizedAction,
  STYLIZED_ASSETS,
} from './AssetManifest';
import {
  applyHeroicProportionsPostMixer,
  type CharacterProportionMode,
  collectHeroicBoneRefs,
  type HeroicBoneRefs,
  prepareHeroicProportionsPreMixer,
} from './HeroicProportions';

export type NpcModelVariant =
  | 'jarl'
  | 'guard'
  | 'blacksmith'
  | 'innkeeper'
  | 'companion'
  | 'mage'
  | 'priestess'
  | 'knight'
  | 'rogue'
  | 'barbarian'
  | 'female';

export interface NpcConfig {
  id: string;
  name: string;
  title: string;
  spawnPos: THREE.Vector3;
  interactRange: number;
  greeting: string;
  modelVariant?: NpcModelVariant;
  initialYaw?: number;
}

interface NpcLookSpec {
  modelUrl: string;
  height: number;
  palette?: FantasyHeroPalette;
  bodyTint?: number;
  helmetGlb?: string;
  helmetTint?: number;
  shoulderPadsGlb?: string;
  shoulderTint?: number;
  weaponGlb?: string;
}

const NPC_LOOKS: Record<NpcModelVariant, NpcLookSpec> = {
  jarl: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.98,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0xf59e0b,
    palette: {
      Hair: 0xe5e7eb,
      Shirt: 0xb45309,
      UnderShirt: 0x991b1b,
      Pants: 0x3b2f2f,
      Detail: 0xfbbf24,
      Boots: 0x451a03,
    },
  },
  guard: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.94,
    helmetGlb: STYLIZED_ASSETS.heroes.helmet2,
    helmetTint: 0xcbd5e1,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x64748b,
    weaponGlb: STYLIZED_ASSETS.weapons.sword,
    palette: {
      Hair: 0x1e293b,
      Shirt: 0x475569,
      UnderShirt: 0x0f766e,
      Pants: 0x334155,
      Detail: 0xb91c1c,
      Boots: 0x27272a,
    },
  },
  blacksmith: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.88,
    weaponGlb: STYLIZED_ASSETS.weapons.hammerSmall,
    palette: {
      Hair: 0x4a2c18,
      Shirt: 0x5c3a21,
      UnderShirt: 0xd6cbb8,
      Pants: 0x3f2e21,
      Detail: 0xb91c1c,
      Boots: 0x292524,
    },
  },
  innkeeper: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.86,
    palette: {
      Hair: 0x7c2d12,
      Shirt: 0x166534,
      UnderShirt: 0xfef3c7,
      Pants: 0x451a03,
      Detail: 0xd97706,
      Boots: 0x3f2e21,
    },
  },
  companion: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 2.04,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x475569,
    weaponGlb: STYLIZED_ASSETS.weapons.axeDouble,
    palette: {
      Hair: 0xe2e8f0,
      Shirt: 0x374151,
      UnderShirt: 0x7f1d1d,
      Pants: 0x1f2937,
      Detail: 0x94a3b8,
      Boots: 0x292524,
    },
  },
  mage: {
    modelUrl: STYLIZED_ASSETS.heroes.archmageWizard,
    height: 1.94,
  },
  priestess: {
    modelUrl: STYLIZED_ASSETS.heroes.archmageWizard,
    height: 1.88,
    bodyTint: 0xb8f0c8,
  },
  knight: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.96,
    helmetGlb: STYLIZED_ASSETS.heroes.helmet3,
    helmetTint: 0xdbeafe,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x94a3b8,
    palette: { Shirt: 0x475569, UnderShirt: 0x1e3a8a, Pants: 0x334155, Detail: 0xb91c1c, Boots: 0x27272a },
  },
  rogue: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.9,
    palette: { Hair: 0x1e293b, Shirt: 0x2e2942, UnderShirt: 0x1e1b2e, Pants: 0x1f2937, Detail: 0x7c3aed },
  },
  barbarian: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 2.02,
    shoulderPadsGlb: STYLIZED_ASSETS.heroes.shoulderPads,
    shoulderTint: 0x78350f,
    palette: { Hair: 0x7c2d12, Shirt: 0x7c3a21, UnderShirt: 0xc99672, Detail: 0xdc2626 },
  },
  female: {
    modelUrl: STYLIZED_ASSETS.heroes.fantasyHero,
    height: 1.86,
    palette: { Hair: 0x7c2d12, Shirt: 0x166534, UnderShirt: 0xfef3c7, Detail: 0xd97706 },
  },
};

/**
 * Interactive Rigged NPC Actor unified on Quaternius Soft Stylized Fantasy .glb rigs!
 */
export class NpcActor {
  public readonly id: string;
  public readonly name: string;
  public readonly title: string;
  public readonly greeting: string;
  public readonly interactRange: number;
  public readonly modelVariant: NpcModelVariant;
  public readonly container = new THREE.Group();
  public readonly pos = new THREE.Vector3();

  private yaw = Math.PI * 0.35;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<string, THREE.AnimationAction>();
  private activeAction: THREE.AnimationAction | null = null;
  private oneShotRemaining = 0;

  private selected = false;
  private hovered = false;
  private baseRingMat: THREE.MeshBasicMaterial;
  private lockRing: THREE.Mesh;
  private beacon: THREE.Mesh;
  private elapsed = 0;
  private boneRefs: HeroicBoneRefs | null = null;
  private proportionMode: CharacterProportionMode = 'heroic';

  constructor(cfg: NpcConfig) {
    this.id = cfg.id;
    this.name = cfg.name;
    this.title = cfg.title;
    this.greeting = cfg.greeting;
    this.interactRange = cfg.interactRange;
    this.modelVariant = cfg.modelVariant ?? 'mage';
    if (cfg.initialYaw !== undefined) this.yaw = cfg.initialYaw;
    this.pos.copy(cfg.spawnPos);

    this.container.position.copy(this.pos);
    this.container.userData.npcId = this.id;

    this.baseRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
    });
    const baseRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 28), this.baseRingMat);
    baseRing.rotation.x = -Math.PI / 2;
    baseRing.position.y = 0.04;
    this.container.add(baseRing);

    this.lockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.96, 1.12, 32),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      })
    );
    this.lockRing.rotation.x = -Math.PI / 2;
    this.lockRing.position.y = 0.055;
    this.lockRing.visible = false;
    this.container.add(this.lockRing);

    this.beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfde047,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
        roughness: 0.25,
      })
    );
    this.beacon.position.set(0, 2.55, 0);
    this.container.add(this.beacon);
  }

  public async load(): Promise<void> {
    const spec = NPC_LOOKS[this.modelVariant] ?? NPC_LOOKS.mage;
    const { root, animations } = await assetLoader.instantiateCharacter(spec.modelUrl);
    normalizeModelToHeight(root, spec.height);
    applyFantasyHeroPalette(root, spec.palette);

    if (spec.bodyTint !== undefined) {
      const tint = new THREE.Color(spec.bodyTint);
      root.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (!m.isMesh || !m.material) return;
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mm of mats) {
          if ((mm as THREE.MeshStandardMaterial).isMeshStandardMaterial) {
            (mm as THREE.MeshStandardMaterial).color.multiply(tint);
          }
        }
      });
    }

    const headBone = root.getObjectByName('Head');
    const torsoBone = root.getObjectByName('Torso') ?? root.getObjectByName('Chest');
    if (headBone && spec.helmetGlb) {
      const helm = await assetLoader.instantiateProp(spec.helmetGlb, true);
      mountArmorPieceToBone(headBone, helm, {
        targetWidthMeters: 0.64,
        offsetMeters: [0, 0.34, 0.02],
        tintHex: spec.helmetTint,
      });
    }
    if (torsoBone && spec.shoulderPadsGlb) {
      const pads = await assetLoader.instantiateProp(spec.shoulderPadsGlb, true);
      mountArmorPieceToBone(torsoBone, pads, {
        targetWidthMeters: 0.88,
        offsetMeters: [0, 0.24, 0.0],
        tintHex: spec.shoulderTint,
      });
    }
    if (spec.weaponGlb) {
      const handR = findHandBone(root, 'right');
      if (handR) {
        const w = await assetLoader.instantiateProp(spec.weaponGlb);
        mountNormalizedWeaponToHand(handR, w, 'right', inferWeaponSpec(spec.weaponGlb), 0.96);
      }
    }

    root.traverse((obj) => {
      obj.userData.npcId = this.id;
    });
    this.container.add(root);

    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of animations) {
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    this.boneRefs = collectHeroicBoneRefs(root);
    this.playLoop('Idle', 0.05);
    applyHeroicProportionsPostMixer(this.boneRefs, this.proportionMode);
  }

  public setProportionMode(mode: CharacterProportionMode): void {
    this.proportionMode = mode;
    prepareHeroicProportionsPreMixer(this.boneRefs);
    applyHeroicProportionsPostMixer(this.boneRefs, this.proportionMode);
  }

  public setSelected(isSelected: boolean): void {
    this.selected = isSelected;
    this.syncVisuals();
  }

  public setHovered(isHovered: boolean): void {
    this.hovered = isHovered;
    this.syncVisuals();
  }

  private syncVisuals(): void {
    this.lockRing.visible = this.selected;
    if (this.selected) {
      this.baseRingMat.color.setHex(0x38bdf8);
      this.baseRingMat.opacity = 0.72;
    } else if (this.hovered) {
      this.baseRingMat.color.setHex(0xfde047);
      this.baseRingMat.opacity = 0.65;
    } else {
      this.baseRingMat.color.setHex(0xfbbf24);
      this.baseRingMat.opacity = 0.34;
    }
  }

  public playGreeting(): void {
    const next = resolveStylizedAction(this.actions, 'Wave') ?? resolveStylizedAction(this.actions, 'PickUp');
    if (!next) return;
    next.enabled = true;
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.reset();
    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, 0.12, false);
      next.play();
    } else {
      next.fadeIn(0.12).play();
    }
    this.activeAction = next;
    this.oneShotRemaining = next.getClip().duration - 0.08;
  }

  public update(dt: number, heroPos: THREE.Vector3, timeScale: number): void {
    this.elapsed += dt;
    prepareHeroicProportionsPreMixer(this.boneRefs);
    if (this.mixer) {
      this.mixer.update(dt * timeScale);
    }
    applyHeroicProportionsPostMixer(this.boneRefs, this.proportionMode);

    this.beacon.rotation.y += dt * 1.9;
    this.beacon.position.y = 2.55 + Math.sin(this.elapsed * 3.0) * 0.12;

    if (this.lockRing.visible) {
      this.lockRing.rotation.z += dt * 1.5;
    }

    const dx = heroPos.x - this.pos.x;
    const dz = heroPos.z - this.pos.z;
    if (Math.hypot(dx, dz) < 6.5) {
      const targetYaw = Math.atan2(dx, dz);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 4.5);
    }
    this.container.rotation.y = this.yaw;

    if (this.oneShotRemaining > 0) {
      this.oneShotRemaining -= dt * timeScale;
      if (this.oneShotRemaining <= 0) {
        this.playLoop('Idle', 0.2);
      }
    }
  }

  private playLoop(name: string, fade = 0.15): void {
    const next = resolveStylizedAction(this.actions, name);
    if (!next) return;
    if (this.activeAction === next && next.isRunning()) return;
    next.enabled = true;
    next.setLoop(THREE.LoopRepeat, Infinity);
    next.clampWhenFinished = false;
    next.reset();
    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fade, false);
      next.play();
    } else {
      next.fadeIn(fade).play();
    }
    this.activeAction = next;
  }

  public dispose(): void {
    if (this.mixer) this.mixer.stopAllAction();
  }
}
