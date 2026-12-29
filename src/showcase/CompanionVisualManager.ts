import * as THREE from 'three';
import type { CompanionActorState } from '../core/legacy/types';
import { assetLoader } from './AssetLoader';
import {
  findHandBone,
  inferWeaponSpec,
  mountNormalizedWeaponToHand,
  normalizeModelToHeight,
  resolveStylizedAction,
  STYLIZED_ASSETS,
} from './AssetManifest';

interface CompanionVisualEntry {
  kind: CompanionActorState['kind'];
  container: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  moveAction: THREE.AnimationAction | null;
  attackAction: THREE.AnimationAction | null;
  activeAction: THREE.AnimationAction | null;
  auraRing?: THREE.Mesh;
  attackAnimTimer: number;
  lastAttackSeq: number;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  barWidth: number;
}

/**
 * Multi-Companion 3D Visual Manager unified on Quaternius Stylized Fantasy .glb rigs:
 * - Wolf (2 slots, ∞): Quaternius Rigged Animated Wolf (`/assets/companions/Wolf.glb`)
 * - Skeleton (1 slot, 60s): Quaternius `Skeleton.glb` with emerald necrotic glow + Sword
 * - Mummy (5 slots, 300s): Quaternius `Zombie.glb` styled in ancient linen wrap tones +
 *   glowing 3.2m pulsing toxic-green Aura of Disease ground ring!
 */
export class CompanionVisualManager {
  private scene: THREE.Scene;
  private entries = new Map<string, CompanionVisualEntry>();
  private loadingIds = new Set<string>();
  private disposed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  public async preload(): Promise<void> {
    await Promise.all([
      assetLoader.load(STYLIZED_ASSETS.monsters.wolf).catch(() => null),
      assetLoader.load(STYLIZED_ASSETS.monsters.skeleton).catch(() => null),
      assetLoader.load(STYLIZED_ASSETS.monsters.zombie).catch(() => null),
      assetLoader.load(STYLIZED_ASSETS.weapons.sword).catch(() => null),
    ]);
  }

  public sync(
    companions: CompanionActorState[],
    cameraPos: THREE.Vector3,
    dt: number,
    timeScale = 1.0,
    getHeightAt?: (x: number, z: number) => number
  ): void {
    const aliveIds = new Set(companions.filter((c) => c.alive).map((c) => c.id));

    for (const [id, entry] of this.entries.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(entry.container);
        this.disposeEntry(entry);
        this.entries.delete(id);
      }
    }

    for (const state of companions) {
      if (!state.alive) continue;
      const entry = this.entries.get(state.id);
      if (!entry) {
        if (!this.loadingIds.has(state.id)) {
          this.loadingIds.add(state.id);
          void this.spawnGlbCompanion(state);
        }
        continue;
      }

      this.updateEntry(entry, state, cameraPos, dt, timeScale, getHeightAt);
    }
  }

  private async spawnGlbCompanion(state: CompanionActorState): Promise<void> {
    try {
      const entry =
        state.kind === 'wolf'
          ? await this.createWolfVisual(state)
          : state.kind === 'mummy'
            ? await this.createMummyVisual(state)
            : await this.createBareSkeletonVisual(state);
      this.loadingIds.delete(state.id);
      if (this.disposed) {
        this.disposeEntry(entry);
        return;
      }
      this.entries.set(state.id, entry);
      this.scene.add(entry.container);
    } catch (err) {
      this.loadingIds.delete(state.id);
      console.error('Failed to spawn companion visual:', err);
    }
  }

  private createBaseChrome(ringColor: number, ringRadius: number, barY: number, barWidth: number): {
    container: THREE.Group;
    hpBarBg: THREE.Mesh;
    hpBarFill: THREE.Mesh;
  } {
    const container = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(ringRadius - 0.12, ringRadius, 28),
      new THREE.MeshBasicMaterial({
        color: ringColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    container.add(ring);

    const hpBarBg = new THREE.Mesh(
      new THREE.PlaneGeometry(barWidth + 0.08, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    hpBarBg.position.set(0, barY, 0);
    container.add(hpBarBg);

    const hpBarFill = new THREE.Mesh(
      new THREE.PlaneGeometry(barWidth, 0.09),
      new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide })
    );
    hpBarFill.position.set(0, 0, 0.01);
    hpBarBg.add(hpBarFill);

    return { container, hpBarBg, hpBarFill };
  }

  private async createWolfVisual(state: CompanionActorState): Promise<CompanionVisualEntry> {
    const barWidth = 1.08;
    const { container, hpBarBg, hpBarFill } = this.createBaseChrome(0x2dd4bf, 0.74, 1.55, barWidth);
    container.position.set(state.x, 0.05, state.z);
    container.rotation.y = state.yaw;

    const { root, animations } = await assetLoader.instantiateCharacter(STYLIZED_ASSETS.monsters.wolf);
    normalizeModelToHeight(root, 1.16);
    container.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip));

    const idleAction = resolveStylizedAction(actions, 'Idle');
    const moveAction = resolveStylizedAction(actions, 'Gallop') ?? resolveStylizedAction(actions, 'Walk');
    const attackAction = resolveStylizedAction(actions, 'Attack');
    if (idleAction) idleAction.setLoop(THREE.LoopRepeat, Infinity);
    if (moveAction) {
      moveAction.setLoop(THREE.LoopRepeat, Infinity);
      moveAction.timeScale = 1.15;
    }
    if (attackAction) {
      attackAction.setLoop(THREE.LoopOnce, 1);
      attackAction.clampWhenFinished = true;
      attackAction.timeScale = 1.2;
    }
    if (idleAction) idleAction.play();

    return {
      kind: 'wolf',
      container,
      mixer,
      idleAction,
      moveAction,
      attackAction,
      activeAction: idleAction,
      attackAnimTimer: 0,
      lastAttackSeq: state.attackSeq,
      hpBarBg,
      hpBarFill,
      barWidth,
    };
  }

  private async createBareSkeletonVisual(state: CompanionActorState): Promise<CompanionVisualEntry> {
    const barWidth = 0.96;
    const { container, hpBarBg, hpBarFill } = this.createBaseChrome(0x4ade80, 0.66, 2.08, barWidth);
    container.position.set(state.x, 0.05, state.z);
    container.rotation.y = state.yaw;

    const { root, animations } = await assetLoader.instantiateCharacter(
      STYLIZED_ASSETS.monsters.skeleton
    );
    normalizeModelToHeight(root, 1.56);

    const builtIn = root.getObjectByName('Weapon_Dagger');
    if (builtIn) builtIn.visible = false;

    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            std.emissive.setHex(0x10b981);
            std.emissiveIntensity = 0.28;
          }
        }
      }
    });

    const handR = findHandBone(root, 'right');
    if (handR) {
      const blade = await assetLoader.instantiateProp(STYLIZED_ASSETS.weapons.sword).catch(() => null);
      if (blade) {
        mountNormalizedWeaponToHand(handR, blade, 'right', inferWeaponSpec(STYLIZED_ASSETS.weapons.sword), 0.86);
      }
    }

    container.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip));

    const idleAction = resolveStylizedAction(actions, 'Idle');
    const moveAction = resolveStylizedAction(actions, 'Run');
    const attackAction = resolveStylizedAction(actions, 'Sword');
    if (idleAction) idleAction.setLoop(THREE.LoopRepeat, Infinity);
    if (moveAction) {
      moveAction.setLoop(THREE.LoopRepeat, Infinity);
      moveAction.timeScale = 1.25;
    }
    if (attackAction) {
      attackAction.setLoop(THREE.LoopOnce, 1);
      attackAction.clampWhenFinished = true;
      attackAction.timeScale = 1.3;
    }
    if (idleAction) idleAction.play();

    return {
      kind: 'skeleton',
      container,
      mixer,
      idleAction,
      moveAction,
      attackAction,
      activeAction: idleAction,
      attackAnimTimer: 0,
      lastAttackSeq: state.attackSeq,
      hpBarBg,
      hpBarFill,
      barWidth,
    };
  }

  private async createMummyVisual(state: CompanionActorState): Promise<CompanionVisualEntry> {
    const barWidth = 1.48;
    const { container, hpBarBg, hpBarFill } = this.createBaseChrome(0x84cc16, 0.96, 2.75, barWidth);
    container.position.set(state.x, 0.05, state.z);
    container.rotation.y = state.yaw;

    // Live 3.2m Aura of Disease toxic ground ring!
    const auraRing = new THREE.Mesh(
      new THREE.RingGeometry(3.04, 3.22, 42),
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
      })
    );
    auraRing.rotation.x = -Math.PI / 2;
    auraRing.position.y = 0.06;
    container.add(auraRing);

    const auraFill = new THREE.Mesh(
      new THREE.CircleGeometry(3.15, 36),
      new THREE.MeshBasicMaterial({
        color: 0x16a34a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.1,
        depthWrite: false,
      })
    );
    auraFill.rotation.x = -Math.PI / 2;
    auraFill.position.y = 0.04;
    container.add(auraFill);

    const { root, animations } = await assetLoader.instantiateCharacter(
      STYLIZED_ASSETS.monsters.zombie
    );
    normalizeModelToHeight(root, 2.15);

    // Restyle into ancient linen-wrapped Plague Mummy with glowing toxic green aura
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            std.color.multiply(new THREE.Color(0xd9cca6));
            std.emissive.setHex(0x15803d);
            std.emissiveIntensity = 0.24;
          }
        }
      }
    });

    const glow = new THREE.PointLight(0x22c55e, 2.5, 5.5);
    glow.position.set(0, 1.6, 0.35);
    container.add(glow);
    container.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of animations) actions.set(clip.name, mixer.clipAction(clip));

    const idleAction = resolveStylizedAction(actions, 'Idle');
    const moveAction = resolveStylizedAction(actions, 'Walk') ?? resolveStylizedAction(actions, 'Run');
    const attackAction = resolveStylizedAction(actions, 'Bite');
    if (idleAction) idleAction.setLoop(THREE.LoopRepeat, Infinity);
    if (moveAction) {
      moveAction.setLoop(THREE.LoopRepeat, Infinity);
      moveAction.timeScale = 1.1;
    }
    if (attackAction) {
      attackAction.setLoop(THREE.LoopOnce, 1);
      attackAction.clampWhenFinished = true;
      attackAction.timeScale = 1.2;
    }
    if (idleAction) idleAction.play();

    return {
      kind: 'mummy',
      container,
      mixer,
      idleAction,
      moveAction,
      attackAction,
      activeAction: idleAction,
      auraRing,
      attackAnimTimer: 0,
      lastAttackSeq: state.attackSeq,
      hpBarBg,
      hpBarFill,
      barWidth,
    };
  }

  private transitionTo(entry: CompanionVisualEntry, next: THREE.AnimationAction | null, fade = 0.14): void {
    if (!next || entry.activeAction === next) return;
    next.enabled = true;
    next.reset();
    if (entry.activeAction) {
      entry.activeAction.crossFadeTo(next, fade, false);
      next.play();
    } else {
      next.fadeIn(fade).play();
    }
    entry.activeAction = next;
  }

  private updateEntry(
    entry: CompanionVisualEntry,
    state: CompanionActorState,
    cameraPos: THREE.Vector3,
    dt: number,
    timeScale: number,
    getHeightAt?: (x: number, z: number) => number
  ): void {
    const groundY = getHeightAt ? getHeightAt(state.x, state.z) : 0;
    entry.container.position.set(state.x, groundY + 0.05, state.z);

    let diff = state.yaw - entry.container.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    entry.container.rotation.y += diff * Math.min(1, dt * 14);

    if (entry.auraRing) {
      entry.auraRing.rotation.z += dt * 1.1;
      const pulse = 1 + Math.sin(performance.now() * 0.0038) * 0.035;
      entry.auraRing.scale.setScalar(pulse);
    }

    if (entry.mixer) {
      entry.mixer.update(dt * timeScale);
      if (
        entry.lastAttackSeq >= 0 &&
        state.attackSeq > entry.lastAttackSeq &&
        entry.attackAction
      ) {
        const dur =
          entry.attackAction.getClip().duration / Math.max(0.1, entry.attackAction.timeScale);
        entry.attackAnimTimer = dur;
        entry.attackAction.enabled = true;
        entry.attackAction.reset();
        if (entry.activeAction && entry.activeAction !== entry.attackAction) {
          entry.activeAction.crossFadeTo(entry.attackAction, 0.08, false);
        }
        entry.attackAction.play();
        entry.activeAction = entry.attackAction;
      }
      entry.lastAttackSeq = state.attackSeq;

      if (entry.attackAnimTimer > 0) {
        entry.attackAnimTimer = Math.max(0, entry.attackAnimTimer - dt * timeScale);
      } else if (state.animState === 'move') {
        this.transitionTo(entry, entry.moveAction, 0.14);
      } else {
        this.transitionTo(entry, entry.idleAction, 0.16);
      }
    }

    entry.hpBarBg.lookAt(cameraPos);
    const ratio = Math.max(0.01, state.hp / Math.max(1, state.maxHp));
    entry.hpBarFill.scale.x = ratio;
    entry.hpBarFill.position.x = -entry.barWidth * (1 - ratio) * 0.5;
  }

  private disposeEntry(entry: CompanionVisualEntry): void {
    if (entry.mixer) {
      entry.mixer.stopAllAction();
      entry.mixer = null;
    }
    entry.container.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
  }

  public dispose(): void {
    this.disposed = true;
    for (const entry of this.entries.values()) {
      this.scene.remove(entry.container);
      this.disposeEntry(entry);
    }
    this.entries.clear();
  }
}
