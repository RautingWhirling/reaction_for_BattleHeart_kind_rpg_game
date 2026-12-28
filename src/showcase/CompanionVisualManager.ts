import * as THREE from 'three';
import type { CompanionActorState } from '../core/legacy/types';
import { assetLoader } from './AssetLoader';

interface CompanionVisualEntry {
  kind: CompanionActorState['kind'];
  container: THREE.Group;
  mixer: THREE.AnimationMixer | null;
  idleAction: THREE.AnimationAction | null;
  moveAction: THREE.AnimationAction | null;
  attackAction: THREE.AnimationAction | null;
  activeAction: THREE.AnimationAction | null;
  // Procedural rig references for custom 3D Mummy
  mummyParts?: {
    body: THREE.Group;
    armL: THREE.Group;
    armR: THREE.Group;
    legL: THREE.Group;
    legR: THREE.Group;
    auraRing: THREE.Mesh;
    strips: THREE.Mesh[];
  };
  attackAnimTimer: number;
  lastAttackSeq: number;
  hpBarBg: THREE.Mesh;
  hpBarFill: THREE.Mesh;
  barWidth: number;
  walkPhase: number;
}

/**
 * Multi-Companion 3D Visual Manager supporting simultaneous summons under the 5-slot cap:
 * - Wolf (2 slots, ∞): CC0 Quaternius Rigged Animated Wolf (`/assets/companions/Wolf.glb`)
 * - Skeleton (1 slot, 60s): CC0 KayKit `Skeleton_Warrior.glb` with Helmet/Cloak armor stripped off
 *   so it's visually unmistakable as a bare-bones friendly undead minion!
 * - Mummy (5 slots, 300s): Custom stylized wrapped-bandage 3D Battleheart Legacy Mummy with
 *   glowing toxic-green eyes, trailing linen strips, outstretched shambling arms & live 3.2m Aura of Disease ring!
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
      assetLoader.load('/assets/companions/Wolf.glb').catch(() => null),
      assetLoader.load('/assets/kaykit/skeletons/Skeleton_Warrior.glb').catch(() => null),
      assetLoader.load('/assets/kaykit/skeletons/Skeleton_Blade.gltf').catch(() => null),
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
      let entry = this.entries.get(state.id);
      if (!entry) {
        if (state.kind === 'mummy') {
          entry = this.createMummyVisual(state);
          this.entries.set(state.id, entry);
          this.scene.add(entry.container);
        } else if (!this.loadingIds.has(state.id)) {
          this.loadingIds.add(state.id);
          void this.spawnGlbCompanion(state);
          continue;
        } else {
          continue;
        }
      }

      this.updateEntry(entry, state, cameraPos, dt, timeScale, getHeightAt);
    }
  }

  private async spawnGlbCompanion(state: CompanionActorState): Promise<void> {
    try {
      const entry =
        state.kind === 'wolf'
          ? await this.createWolfVisual(state)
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

    const { root, animations } = await assetLoader.instantiateCharacter(
      '/assets/companions/Wolf.glb'
    );

    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    box.getSize(size);
    const scale = size.y > 0.01 ? 1.16 / size.y : 0.45;
    root.scale.setScalar(scale);
    root.updateMatrixWorld(true);
    const scaledBox = new THREE.Box3().setFromObject(root);
    root.position.y = -scaledBox.min.y;
    container.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const findClip = (names: string[]) => {
      for (const n of names) {
        const exact = animations.find((c) => c.name === n);
        if (exact) return exact;
      }
      for (const n of names) {
        const lower = n.toLowerCase();
        const partial = animations.find((c) => c.name.toLowerCase().includes(lower));
        if (partial) return partial;
      }
      return animations[0] ?? null;
    };

    const idleClip = findClip(['AnimalArmature|Idle', 'Idle']);
    const moveClip = findClip(['AnimalArmature|Gallop', 'Gallop', 'Walk']);
    const attackClip = findClip(['AnimalArmature|Attack', 'Attack']);

    const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
    const moveAction = moveClip ? mixer.clipAction(moveClip) : null;
    const attackAction = attackClip ? mixer.clipAction(attackClip) : null;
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
      walkPhase: 0,
    };
  }

  /**
   * Friendly Necromancer Bare-Bones Skeleton:
   * Reuses CC0 `Skeleton_Warrior.glb`, stripping away helmet, cloak, & armor nodes (and omitting shield)
   * + adding ghostly teal/emerald necrotic glow so it is instantly distinguishable from armored enemy skeletons!
   */
  private async createBareSkeletonVisual(state: CompanionActorState): Promise<CompanionVisualEntry> {
    const barWidth = 0.96;
    const { container, hpBarBg, hpBarFill } = this.createBaseChrome(0x4ade80, 0.66, 2.22, barWidth);
    container.position.set(state.x, 0.05, state.z);
    container.rotation.y = state.yaw;

    const { root, animations } = await assetLoader.instantiateCharacter(
      '/assets/kaykit/skeletons/Skeleton_Warrior.glb'
    );
    root.scale.setScalar(0.88);

    // Strip helmet, cloak & armor pieces so the summoned minion is pure bare bones!
    root.traverse((obj) => {
      const lower = obj.name.toLowerCase();
      if (
        lower.includes('helmet') ||
        lower.includes('cloak') ||
        lower.includes('cape') ||
        lower.includes('hat') ||
        lower.includes('armor') ||
        lower.includes('pauldron')
      ) {
        obj.visible = false;
      }
      const mesh = obj as THREE.Mesh;
      if (mesh.isMesh && mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) {
          const std = mat as THREE.MeshStandardMaterial;
          if (std.isMeshStandardMaterial) {
            std.emissive.setHex(0x10b981);
            std.emissiveIntensity = 0.24;
          }
        }
      }
    });

    // Attach bare rusty sword in right hand (no shield, distinguishing from enemy sword+shield warriors!)
    const handR = root.getObjectByName('handslot.r') ?? root.getObjectByName('handslotr');
    if (handR) {
      const blade = await assetLoader
        .instantiateProp('/assets/kaykit/skeletons/Skeleton_Blade.gltf')
        .catch(() => null);
      if (blade) {
        blade.position.set(0, 0.03, 0);
        blade.quaternion.set(0, -1, 0, 0);
        handR.add(blade);
      }
    }

    container.add(root);

    const mixer = new THREE.AnimationMixer(root);
    const findClip = (names: string[]) => {
      for (const n of names) {
        const c = animations.find((a) => a.name === n);
        if (c) return c;
      }
      return animations[0] ?? null;
    };
    const idleClip = findClip(['Idle']);
    const moveClip = findClip(['Walking_A', 'Running_A']);
    const attackClip = findClip(['1H_Melee_Attack_Chop', '1H_Melee_Attack_Slice_Horizontal']);

    const idleAction = idleClip ? mixer.clipAction(idleClip) : null;
    const moveAction = moveClip ? mixer.clipAction(moveClip) : null;
    const attackAction = attackClip ? mixer.clipAction(attackClip) : null;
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
      walkPhase: 0,
    };
  }

  /**
   * Custom Stylized 3D Battleheart Legacy Mummy (occupies 5/5 slots, lasts 5 min, carries Aura of Disease!):
   * Bulky ancient linen-wrapped silhouette, glowing toxic-green eyes, outstretched shambling arms,
   * fluttering trailing bandage strips, and an unmistakable 3.2m pulsing toxic-green plague aura ring!
   */
  private createMummyVisual(state: CompanionActorState): CompanionVisualEntry {
    const barWidth = 1.48;
    const { container, hpBarBg, hpBarFill } = this.createBaseChrome(0x84cc16, 0.96, 2.95, barWidth);
    container.position.set(state.x, 0.05, state.z);
    container.rotation.y = state.yaw;

    // Live 3.2m Aura of Disease toxic ground ring!
    const auraRing = new THREE.Mesh(
      new THREE.RingGeometry(3.04, 3.22, 42),
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.42,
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

    const wrapLight = new THREE.MeshStandardMaterial({
      color: 0xd6caa8,
      roughness: 0.92,
      metalness: 0.04,
      emissive: 0x14532d,
      emissiveIntensity: 0.16,
    });
    const wrapDark = new THREE.MeshStandardMaterial({
      color: 0xa89b78,
      roughness: 0.95,
      metalness: 0.02,
      emissive: 0x166534,
      emissiveIntensity: 0.12,
    });
    const goldTrim = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.35,
      metalness: 0.72,
    });
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
    const voidMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 1.0 });

    const body = new THREE.Group();
    container.add(body);

    // Legs (articulated at hips y=0.88)
    const buildLeg = (xOff: number) => {
      const leg = new THREE.Group();
      leg.position.set(xOff, 0.88, 0);
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.17, 0.88, 8), wrapLight);
      thigh.position.y = -0.44;
      thigh.castShadow = true;
      leg.add(thigh);
      const band = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.035, 6, 12), wrapDark);
      band.rotation.x = Math.PI / 2;
      band.position.y = -0.32;
      leg.add(band);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.42), wrapDark);
      foot.position.set(0, -0.82, 0.08);
      leg.add(foot);
      body.add(leg);
      return leg;
    };
    const legL = buildLeg(-0.26);
    const legR = buildLeg(0.26);

    // Bulky bandaged torso + ribbed linen wrappings + Pharaoh collar
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.54, 0.42, 1.05, 10), wrapLight);
    torso.position.y = 1.4;
    torso.castShadow = true;
    body.add(torso);

    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(
        new THREE.TorusGeometry(0.47 + (i % 2) * 0.05, 0.055, 6, 14),
        i % 2 === 0 ? wrapDark : wrapLight
      );
      rib.rotation.x = Math.PI / 2 + (i % 2 === 0 ? 0.14 : -0.14);
      rib.position.y = 1.05 + i * 0.24;
      body.add(rib);
    }

    // Ancient tarnished Pharaoh shoulder collar
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.56, 0.14, 10), goldTrim);
    collar.position.y = 1.88;
    body.add(collar);

    // Bandaged Head with recessed eye slit & bright glowing toxic-green eyes!
    const head = new THREE.Group();
    head.position.set(0, 2.24, 0.06);
    const skull = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.58, 0.54), wrapLight);
    skull.castShadow = true;
    head.add(skull);

    const headBand1 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.58), wrapDark);
    headBand1.position.y = 0.18;
    headBand1.rotation.z = 0.08;
    head.add(headBand1);

    const headBand2 = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.14, 0.58), wrapDark);
    headBand2.position.y = -0.16;
    headBand2.rotation.z = -0.06;
    head.add(headBand2);

    const eyeSlit = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.08), voidMat);
    eyeSlit.position.set(0, 0.03, 0.25);
    head.add(eyeSlit);

    const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), eyeMat);
    eyeL.position.set(-0.13, 0.03, 0.28);
    const eyeR = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 6), eyeMat);
    eyeR.position.set(0.13, 0.03, 0.28);
    head.add(eyeL, eyeR);

    // Small pharaoh forehead cobra crest
    const crest = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.24, 5), goldTrim);
    crest.position.set(0, 0.36, 0.18);
    crest.rotation.x = 0.25;
    head.add(crest);
    body.add(head);

    // Outstretched Mummy Arms (articulated at shoulders y=1.78) + dangling bandage strips!
    const strips: THREE.Mesh[] = [];
    const buildArm = (xOff: number) => {
      const arm = new THREE.Group();
      arm.position.set(xOff, 1.78, 0.08);
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 8), wrapDark);
      arm.add(shoulder);
      const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.92, 8), wrapLight);
      limb.rotation.x = Math.PI / 2;
      limb.position.set(0, -0.04, 0.46);
      limb.castShadow = true;
      arm.add(limb);
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16, 0), wrapDark);
      fist.position.set(0, -0.04, 0.94);
      arm.add(fist);

      // Trailing hanging bandage ribbon from each forearm!
      const strip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.13, 0.62),
        new THREE.MeshStandardMaterial({
          color: 0xe5dec3,
          side: THREE.DoubleSide,
          roughness: 0.9,
        })
      );
      strip.position.set(0, -0.35, 0.68);
      arm.add(strip);
      strips.push(strip);

      body.add(arm);
      return arm;
    };
    const armL = buildArm(-0.62);
    const armR = buildArm(0.62);

    // Waist trailing strips
    for (let i = 0; i < 2; i++) {
      const wStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(0.14, 0.55),
        new THREE.MeshStandardMaterial({
          color: 0xd6caa8,
          side: THREE.DoubleSide,
          roughness: 0.92,
        })
      );
      wStrip.position.set(i === 0 ? -0.32 : 0.34, 0.72, -0.38);
      body.add(wStrip);
      strips.push(wStrip);
    }

    // Subtle toxic point light glow
    const glow = new THREE.PointLight(0x22c55e, 2.5, 5.5);
    glow.position.set(0, 1.8, 0.4);
    body.add(glow);

    return {
      kind: 'mummy',
      container,
      mixer: null,
      idleAction: null,
      moveAction: null,
      attackAction: null,
      activeAction: null,
      mummyParts: { body, armL, armR, legL, legR, auraRing, strips },
      attackAnimTimer: 0,
      lastAttackSeq: state.attackSeq,
      hpBarBg,
      hpBarFill,
      barWidth,
      walkPhase: 0,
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
    } else if (entry.mummyParts) {
      // Custom Mummy procedural shambling + heavy slam animation + pulsing Aura of Disease!
      const p = entry.mummyParts;
      const now = performance.now() * 0.001;
      if (state.attackSeq > entry.lastAttackSeq) {
        entry.attackAnimTimer = 0.45;
      }
      entry.lastAttackSeq = state.attackSeq;

      p.auraRing.rotation.z += dt * 1.1;
      const pulse = 1 + Math.sin(now * 3.8) * 0.035;
      p.auraRing.scale.setScalar(pulse);

      if (entry.attackAnimTimer > 0) {
        entry.attackAnimTimer = Math.max(0, entry.attackAnimTimer - dt * timeScale);
        const prog = 1 - entry.attackAnimTimer / 0.45;
        const slam = Math.sin(prog * Math.PI);
        p.armL.rotation.x = -0.9 + slam * 1.65;
        p.armR.rotation.x = -0.9 + slam * 1.65;
        p.body.rotation.x = slam * 0.25;
      } else if (state.animState === 'move') {
        entry.walkPhase += dt * timeScale * 6.5;
        const sw = Math.sin(entry.walkPhase);
        p.legL.rotation.x = sw * 0.48;
        p.legR.rotation.x = -sw * 0.48;
        p.body.rotation.z = sw * 0.08;
        p.body.rotation.x = 0.08;
        p.body.position.y = Math.abs(sw) * 0.08;
        p.armL.rotation.x = -0.15 + sw * 0.18;
        p.armR.rotation.x = -0.15 - sw * 0.18;
      } else {
        const breathe = Math.sin(now * 2.4);
        p.legL.rotation.x *= 0.85;
        p.legR.rotation.x *= 0.85;
        p.body.rotation.z = breathe * 0.035;
        p.body.rotation.x = 0.04;
        p.body.position.y = breathe * 0.03;
        p.armL.rotation.x = -0.12 + breathe * 0.08;
        p.armR.rotation.x = -0.12 - breathe * 0.08;
      }

      p.strips.forEach((s, idx) => {
        s.rotation.x = 0.18 + Math.sin(now * 4.2 + idx * 1.3) * 0.22;
      });
    }

    // HP Bar billboard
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
