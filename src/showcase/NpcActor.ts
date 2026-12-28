import * as THREE from 'three';
import { assetLoader } from './AssetLoader';
import {
  applyHeroicProportionsPostMixer,
  type CharacterProportionMode,
  collectHeroicBoneRefs,
  type HeroicBoneRefs,
  prepareHeroicProportionsPreMixer,
} from './HeroicProportions';

export type NpcModelVariant = 'knight' | 'mage' | 'rogue' | 'barbarian';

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

/**
 * Interactive Rigged NPC Actor (Master Orlan) built with KayKit Mage.glb!
 * Supports Battleheart-style click selection, hover feedback, distance-gated dialogue,
 * and skeletal greeting animation.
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

    // Gentle golden NPC ground circle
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

    // Bright cyan-gold selection ring when clicked/selected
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

    // Floating golden quest/dialogue crystal overhead
    this.beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.2,
        roughness: 0.3,
      })
    );
    this.beacon.position.set(0, 3.0, 0);
    this.container.add(this.beacon);
  }

  public async load(): Promise<void> {
    const modelMap: Record<NpcModelVariant, string> = {
      knight: '/assets/kaykit/adventurers/Knight.glb',
      mage: '/assets/kaykit/adventurers/Mage.glb',
      rogue: '/assets/kaykit/adventurers/Rogue_Hooded.glb',
      barbarian: '/assets/kaykit/adventurers/Barbarian.glb',
    };
    const { root, animations } = await assetLoader.instantiateCharacter(modelMap[this.modelVariant]);
    root.traverse((obj) => {
      obj.userData.npcId = this.id;
    });
    this.container.add(root);

    // Hide duplicate built-in props cleanly per adventurer variant
    const hideList =
      this.modelVariant === 'mage'
        ? ['1H_Wand', 'Spellbook']
        : this.modelVariant === 'knight'
          ? ['2H_Sword', 'Round_Shield', 'Rectangle_Shield']
          : this.modelVariant === 'rogue'
            ? ['Crossbow', 'Knife_Offhand']
            : ['2H_Axe', 'Mug'];
    for (const hideName of hideList) {
      const n = root.getObjectByName(hideName);
      if (n) n.visible = false;
    }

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
    const next = this.actions.get('Cheer') ?? this.actions.get('Interact');
    if (!next) return;
    next.enabled = true;
    next.setLoop(THREE.LoopOnce, 1);
    next.clampWhenFinished = true;
    next.reset();
    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, 0.1, false);
      next.play();
    } else {
      next.fadeIn(0.1).play();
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

    // Bobbing overhead golden diamond beacon
    this.beacon.rotation.y += dt * 1.9;
    this.beacon.position.y = 3.0 + Math.sin(this.elapsed * 3.0) * 0.12;

    if (this.lockRing.visible) {
      this.lockRing.rotation.z += dt * 1.5;
    }

    // Turn politely toward the hero when nearby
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
    const next = this.actions.get(name) ?? this.actions.get('Idle');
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
