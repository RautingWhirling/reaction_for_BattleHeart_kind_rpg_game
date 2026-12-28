import * as THREE from 'three';
import type { MonsterTelegraphSnapshot } from '../core/bestiary/types';
import type {
  CorpseEntity,
  GroundZoneEntity,
  LegacyCombatEvent,
  PendingGroundImpact,
} from '../core/legacy/types';
import { assetLoader } from './AssetLoader';

interface TimedFx {
  obj: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
}

interface ZoneVisual {
  group: THREE.Group;
  ring: THREE.Mesh;
  spinner: THREE.Object3D;
}

interface TelegraphVisual {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  fillDisk: THREE.Mesh;
  fallingRock: THREE.Object3D;
  startX: number;
  startZ: number;
}

/**
 * Rich stylized 3D VFX system for Battleheart Legacy skills:
 * Chain Lightning, falling Meteor, Blizzard vortex, planted Victory Banner,
 * piercing Glacial Spike, Time Stop temporal dome, thrown Knives, Shadowstep, and Shields!
 */
export class SkillVfxManager {
  private scene: THREE.Scene;
  private getHeightAt: (x: number, z: number) => number = () => 0;
  private activeFx: TimedFx[] = [];
  private zones = new Map<string, ZoneVisual>();
  private telegraphs = new Map<string, TelegraphVisual>();
  private monsterTelegraphs = new Map<
    string,
    { group: THREE.Group; ring: THREE.Mesh; fill: THREE.Mesh }
  >();
  private corpses = new Map<string, { group: THREE.Group; wisp: THREE.Mesh; ring: THREE.Mesh }>();
  private bannerTemplate: THREE.Object3D | null = null;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    void assetLoader
      .instantiateProp('/assets/kaykit/dungeon/banner_triple_yellow.gltf.glb')
      .then((b) => {
        this.bannerTemplate = b;
      })
      .catch(() => {
        // fallback handled cleanly
      });
  }

  public setHeightProvider(fn: (x: number, z: number) => number): void {
    this.getHeightAt = fn;
  }

  public spawnEventVfx(ev: LegacyCombatEvent): void {
    const prevCount = this.activeFx.length;
    const baseY =
      ev.x !== undefined && ev.z !== undefined
        ? this.getHeightAt(ev.x, ev.z)
        : ev.points && ev.points.length > 0
          ? this.getHeightAt(ev.points[0].x, ev.points[0].z)
          : 0;

    switch (ev.type) {
      case 'vfx_chain_lightning':
      case 'vfx_holy_chain':
        if (ev.points && ev.points.length >= 2) {
          this.spawnChainLightning(
            ev.points,
            ev.color ?? (ev.type === 'vfx_holy_chain' ? 0xfde047 : 0x38bdf8)
          );
        }
        break;
      case 'vfx_divine_hammer':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnDivineHammer(ev.x, ev.z, ev.radius ?? 1.9, ev.color ?? 0xfde047);
        }
        break;
      case 'vfx_radiance':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnRadianceBurst(ev.x, ev.z, ev.radius ?? 7.5, ev.color ?? 0xfde047);
        }
        break;
      case 'vfx_cleanse':
      case 'vfx_pet_summon':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnPurifyRing(ev.x, ev.z, ev.radius ?? 2.0, ev.color ?? 0x4ade80);
        }
        break;
      case 'vfx_reflect':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShieldPulse(ev.x, ev.z, ev.radius ?? 1.7, ev.color ?? 0x67e8f9);
        }
        break;
      case 'vfx_arrow_shot':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnThrownKnife(ev.x, ev.z, ev.toX, ev.toZ, ev.color ?? 0x34d399);
        }
        break;
      case 'vfx_barrage':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnBarrageSalvo(ev.x, ev.z, ev.yaw ?? 0, ev.radius ?? 10.5, ev.color ?? 0x34d399);
        }
        break;
      case 'vfx_bear_trap_snap':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShockwave(ev.x, ev.z, ev.radius ?? 1.4, ev.color ?? 0xf43f5e);
        }
        break;
      case 'vfx_whirlwind':
      case 'vfx_pounce':
      case 'vfx_ki_blast':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShockwave(ev.x, ev.z, ev.radius ?? 4.0, ev.color ?? 0xf97316);
        }
        break;
      case 'vfx_quake':
      case 'vfx_blade_rush':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnGlacialSpike(ev.x, ev.z, ev.toX, ev.toZ, ev.color ?? 0xea580c);
        }
        break;
      case 'vfx_shuriken':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnBarrageSalvo(ev.x, ev.z, ev.yaw ?? 0, ev.radius ?? 10.0, ev.color ?? 0x818cf8);
        }
        break;
      case 'vfx_ki_shot':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnThrownKnife(ev.x, ev.z, ev.toX, ev.toZ, ev.color ?? 0x67e8f9);
        }
        break;
      case 'vfx_wind_walk':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnShadowBurst(ev.x, ev.z, 0x38bdf8);
          this.spawnShadowBurst(ev.toX, ev.toZ, 0xbae6fd);
        }
        break;
      case 'vfx_sleep':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnPurifyRing(ev.x, ev.z, ev.radius ?? 1.4, ev.color ?? 0xa5b4fc);
        }
        break;
      case 'vfx_meteor':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnMeteor(ev.x, ev.z, ev.radius ?? 3.6, ev.color ?? 0xf97316);
        }
        break;
      case 'vfx_shockwave':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShockwave(ev.x, ev.z, ev.radius ?? 4.8, ev.color ?? 0x22d3ee);
        }
        break;
      case 'vfx_glacial_spike':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnGlacialSpike(ev.x, ev.z, ev.toX, ev.toZ, ev.color ?? 0x0ea5e9);
        }
        break;
      case 'vfx_time_stop':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnTimeStopDome(ev.x, ev.z, ev.radius ?? 15, ev.color ?? 0x818cf8);
        }
        break;
      case 'vfx_cleave':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnCleaveArc(ev.x, ev.z, ev.yaw ?? 0, ev.radius ?? 3.6, ev.color ?? 0xf97316);
        }
        break;
      case 'vfx_intimidate':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShockwave(ev.x, ev.z, ev.radius ?? 5.5, ev.color ?? 0xf43f5e);
        }
        break;
      case 'vfx_knife':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnThrownKnife(ev.x, ev.z, ev.toX, ev.toZ, ev.color ?? 0x10b981);
        }
        break;
      case 'vfx_shadowstep':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnShadowBurst(ev.x, ev.z, ev.color ?? 0x7c3aed);
          this.spawnShadowBurst(ev.toX, ev.toZ, 0xc084fc);
        }
        break;
      case 'vfx_shield':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShieldPulse(ev.x, ev.z, ev.radius ?? 1.6, ev.color ?? 0x60a5fa);
        }
        break;
      case 'vfx_stealth':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShadowBurst(ev.x, ev.z, ev.color ?? 0x9333ea);
        }
        break;
      case 'vfx_ghost_hand':
      case 'vfx_drain_life':
        if (
          ev.x !== undefined &&
          ev.z !== undefined &&
          ev.toX !== undefined &&
          ev.toZ !== undefined
        ) {
          this.spawnChainLightning(
            [
              { x: ev.x, z: ev.z },
              { x: ev.toX, z: ev.toZ },
            ],
            ev.color ?? (ev.type === 'vfx_ghost_hand' ? 0x60a5fa : 0xc084fc)
          );
          this.spawnPurifyRing(ev.toX, ev.toZ, 1.4, ev.color ?? 0xc084fc);
        }
        break;
      case 'vfx_backlash':
      case 'vfx_silence':
      case 'vfx_horror':
      case 'vfx_plague':
      case 'vfx_lullaby':
      case 'vfx_disease_pulse':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShockwave(ev.x, ev.z, ev.radius ?? 4.0, ev.color ?? 0xa855f7);
        }
        break;
      case 'vfx_aegis':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnShieldPulse(ev.x, ev.z, ev.radius ?? 1.9, ev.color ?? 0x22d3ee);
        }
        break;
      case 'vfx_hex':
      case 'vfx_charm':
      case 'vfx_song':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnPurifyRing(ev.x, ev.z, ev.radius ?? 2.0, ev.color ?? 0xf472b6);
        }
        break;
      case 'vfx_calamity':
      case 'vfx_corpse_explosion':
      case 'vfx_soul_mass':
      case 'vfx_slay_living':
        if (ev.x !== undefined && ev.z !== undefined) {
          this.spawnMeteor(ev.x, ev.z, ev.radius ?? 2.8, ev.color ?? 0x7e22ce);
        }
        break;
    }

    if (baseY !== 0) {
      for (let i = prevCount; i < this.activeFx.length; i++) {
        this.activeFx[i].obj.position.y += baseY;
      }
    }
  }

  public syncGroundZones(activeZones: GroundZoneEntity[], dt: number): void {
    const aliveIds = new Set(activeZones.map((z) => z.id));

    for (const [id, vis] of this.zones.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        this.disposeObject(vis.group);
        this.zones.delete(id);
      }
    }

    for (const gz of activeZones) {
      let vis = this.zones.get(gz.id);
      if (!vis) {
        vis = this.createZoneVisual(gz);
        this.scene.add(vis.group);
        this.zones.set(gz.id, vis);
      }

      // Sync live position & terrain elevation for moving Blizzard / Tornado / Soul Mass!
      const gy = this.getHeightAt(gz.x, gz.z);
      vis.group.position.set(gz.x, gy + 0.08, gz.z);

      if (gz.kind === 'blizzard') {
        vis.spinner.rotation.y += dt * 4.4;
        vis.ring.rotation.z -= dt * 1.8;
      } else if (gz.kind === 'tornado') {
        vis.spinner.rotation.y += dt * 9.5;
        vis.ring.rotation.z -= dt * 4.2;
      } else if (gz.kind === 'soul_mass') {
        vis.spinner.rotation.y += dt * 5.2;
        vis.spinner.position.y = 1.15 + Math.sin(performance.now() * 0.008) * 0.25;
      } else if (gz.kind === 'fire_patch') {
        vis.spinner.rotation.y += dt * 2.2;
        vis.ring.rotation.z += dt * 1.2;
      } else if (gz.kind === 'bear_trap' || gz.kind === 'caltrops') {
        vis.ring.rotation.z += dt * 0.6;
      } else if (gz.kind === 'smoke_bomb') {
        vis.spinner.rotation.y += dt * 0.85;
        vis.ring.rotation.z -= dt * 0.5;
      } else {
        vis.ring.rotation.z += dt * 0.9;
        vis.spinner.position.y = Math.sin(performance.now() * 0.004) * 0.06;
      }
    }
  }

  /**
   * Renders glowing purple/necrotic spirit-corpse markers on the arena floor for Necromancer
   * Raise Skeleton, Corpse Explosion, and Dark Harvest!
   */
  public syncCorpses(corpses: CorpseEntity[], dt: number): void {
    const aliveIds = new Set(corpses.map((c) => c.id));
    for (const [id, vis] of this.corpses.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        this.disposeObject(vis.group);
        this.corpses.delete(id);
      }
    }

    const now = performance.now() * 0.001;
    for (const c of corpses) {
      let vis = this.corpses.get(c.id);
      if (!vis) {
        const group = new THREE.Group();
        const gy = this.getHeightAt(c.x, c.z);
        group.position.set(c.x, gy + 0.06, c.z);

        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.45, 0.62, 24),
          new THREE.MeshBasicMaterial({
            color: 0xa855f7,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        group.add(ring);

        // Crossed white bone pile on floor
        const boneMat = new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          emissive: 0x7e22ce,
          emissiveIntensity: 0.3,
        });
        const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6), boneMat);
        b1.rotation.z = Math.PI / 2;
        b1.rotation.y = 0.55;
        b1.position.y = 0.06;
        const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.72, 6), boneMat);
        b2.rotation.z = Math.PI / 2;
        b2.rotation.y = -0.55;
        b2.position.y = 0.08;
        const skull = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), boneMat);
        skull.position.set(0, 0.2, 0);
        group.add(b1, b2, skull);

        // Hovering purple/green soul wisp above corpse
        const wisp = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.2, 0),
          new THREE.MeshBasicMaterial({
            color: 0xc084fc,
            transparent: true,
            opacity: 0.85,
          })
        );
        wisp.position.y = 0.75;
        group.add(wisp);

        this.scene.add(group);
        vis = { group, wisp, ring };
        this.corpses.set(c.id, vis);
      }

      vis.ring.rotation.z += dt * 1.4;
      vis.wisp.rotation.y += dt * 3.2;
      vis.wisp.position.y = 0.75 + Math.sin(now * 4.5 + c.x) * 0.16;
    }
  }

  /**
   * Renders live 3D ground AoE warning telegraphs + descending projectile (e.g., Wizard Meteor 2.2s delay!).
   * Shows an outer warning ring, an inner expanding countdown fill circle (0% -> 100%), and the blazing falling meteor!
   */
  public syncPendingImpacts(impacts: PendingGroundImpact[], dt: number): void {
    const aliveIds = new Set(impacts.map((imp) => imp.id));

    for (const [id, vis] of this.telegraphs.entries()) {
      if (!aliveIds.has(id)) {
        this.scene.remove(vis.group);
        this.disposeObject(vis.group);
        this.telegraphs.delete(id);
      }
    }

    for (const imp of impacts) {
      let vis = this.telegraphs.get(imp.id);
      if (!vis) {
        vis = this.createTelegraphVisual(imp);
        this.scene.add(vis.group);
        this.telegraphs.set(imp.id, vis);
      }

      const gy = this.getHeightAt(imp.x, imp.z);
      vis.group.position.set(imp.x, gy + 0.09, imp.z);
      const progress = Math.max(
        0,
        Math.min(1, 1 - imp.delayRemaining / Math.max(0.01, imp.totalDelay))
      );

      // Expanding inner danger fill disk from center to rim as impact approaches!
      vis.fillDisk.scale.setScalar(0.08 + progress * 0.92);
      const fillMat = vis.fillDisk.material as THREE.MeshBasicMaterial;
      fillMat.opacity = 0.16 + progress * 0.34;

      // Pulsing outer warning ring
      vis.outerRing.rotation.z += dt * (1.2 + progress * 3.5);

      // Giant blazing meteor rock plummeting steeply from high sky -> exact impact center!
      if (imp.kind === 'meteor') {
        vis.fallingRock.visible = true;
        const easeIn = Math.pow(progress, 1.35);
        const curX = imp.x + vis.startX * (1 - easeIn);
        const curY = 22.0 * (1 - easeIn) + 0.7;
        const curZ = imp.z + vis.startZ * (1 - easeIn);
        vis.fallingRock.position.set(curX - imp.x, curY, curZ - imp.z);
        vis.fallingRock.rotation.x += dt * 7.5;
        vis.fallingRock.rotation.y += dt * 6.0;
        vis.fallingRock.scale.setScalar(0.75 + easeIn * 0.65);
      } else {
        // Paladin Radiance gathering golden pillar (no falling rock!)
        vis.fallingRock.visible = false;
      }
    }
  }

  private createTelegraphVisual(imp: PendingGroundImpact): TelegraphVisual {
    const group = new THREE.Group();
    group.position.set(imp.x, 0.1, imp.z);
    const isRadiance = imp.kind === 'radiance';

    // Bold crimson-orange (Meteor) or radiant gold (Paladin Radiance) ground perimeter
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(imp.radius - 0.18, imp.radius, 44),
      new THREE.MeshBasicMaterial({
        color: isRadiance ? 0xfde047 : 0xef4444,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    group.add(outerRing);

    // Subtle full-radius footprint so target area is unmistakable from frame 0
    const baseFootprint = new THREE.Mesh(
      new THREE.CircleGeometry(imp.radius, 44),
      new THREE.MeshBasicMaterial({
        color: isRadiance ? 0xf59e0b : 0xdc2626,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.14,
        depthWrite: false,
      })
    );
    baseFootprint.rotation.x = -Math.PI / 2;
    baseFootprint.position.y = -0.01;
    group.add(baseFootprint);

    // Expanding inner countdown fill disk
    const fillDisk = new THREE.Mesh(
      new THREE.CircleGeometry(imp.radius, 44),
      new THREE.MeshBasicMaterial({
        color: imp.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.25,
        depthWrite: false,
      })
    );
    fillDisk.rotation.x = -Math.PI / 2;
    fillDisk.position.y = 0.01;
    fillDisk.scale.setScalar(0.08);
    group.add(fillDisk);

    // Blazing giant falling meteor core + glowing fiery aura
    const fallingRock = new THREE.Group();
    const rockCore = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.9, 0),
      new THREE.MeshBasicMaterial({ color: 0xff5722 })
    );
    const rockCorona = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1.25, 1),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      })
    );
    fallingRock.add(rockCore, rockCorona);
    fallingRock.position.set(-5.0, 22.0, -3.5);
    group.add(fallingRock);

    return {
      group,
      outerRing,
      fillDisk,
      fallingRock,
      startX: -5.0,
      startZ: -3.5,
    };
  }

  private createZoneVisual(gz: GroundZoneEntity): ZoneVisual {
    const group = new THREE.Group();
    group.position.set(gz.x, 0.08, gz.z);

    if (gz.kind === 'victory_banner') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(gz.radius - 0.18, gz.radius, 40),
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(gz.radius, 40),
        new THREE.MeshBasicMaterial({
          color: 0xfbbf24,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.12,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      group.add(fill);

      const spinner = new THREE.Group();
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.1, 3.6, 8),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.7, roughness: 0.3 })
      );
      pole.position.y = 1.8;
      spinner.add(pole);

      if (this.bannerTemplate) {
        const b = this.bannerTemplate.clone(true);
        b.position.set(0, 1.0, 0.05);
        b.scale.setScalar(0.85);
        spinner.add(b);
      } else {
        const cloth = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 1.7, 0.08),
          new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xd97706, emissiveIntensity: 0.4 })
        );
        cloth.position.set(0, 2.35, 0.1);
        spinner.add(cloth);
      }

      const glow = new THREE.PointLight(0xfacc15, 7, 10);
      glow.position.y = 2.6;
      spinner.add(glow);
      group.add(spinner);

      return { group, ring, spinner };
    }

    if (gz.kind === 'fire_patch') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(gz.radius - 0.16, gz.radius, 36),
        new THREE.MeshBasicMaterial({
          color: 0xf97316,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(gz.radius, 36),
        new THREE.MeshBasicMaterial({
          color: 0xea580c,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.28,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      group.add(fill);

      const spinner = new THREE.Group();
      const flameGeo = new THREE.ConeGeometry(0.24, 0.72, 5);
      const flameMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
      });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const r = 0.55 + (i % 3) * (gz.radius * 0.25);
        const f = new THREE.Mesh(flameGeo, flameMat);
        f.position.set(Math.cos(a) * r, 0.36, Math.sin(a) * r);
        spinner.add(f);
      }
      group.add(spinner);
      return { group, ring, spinner };
    }

    if (gz.kind === 'bear_trap') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(gz.radius - 0.08, gz.radius, 28),
        new THREE.MeshBasicMaterial({
          color: 0x94a3b8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.52,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const spinner = new THREE.Group();
      const steelMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        metalness: 0.85,
        roughness: 0.25,
      });
      const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 0.08, 12), steelMat);
      plate.position.y = 0.04;
      spinner.add(plate);

      const jawGeo = new THREE.TorusGeometry(0.45, 0.06, 6, 12, Math.PI);
      const jawL = new THREE.Mesh(jawGeo, steelMat);
      jawL.rotation.x = -Math.PI / 2;
      jawL.position.y = 0.12;
      spinner.add(jawL);

      const jawR = new THREE.Mesh(jawGeo, steelMat);
      jawR.rotation.x = -Math.PI / 2;
      jawR.rotation.z = Math.PI;
      jawR.position.y = 0.12;
      spinner.add(jawR);

      const triggerPad = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.18, 0.12, 8),
        new THREE.MeshBasicMaterial({ color: 0xf43f5e })
      );
      triggerPad.position.y = 0.07;
      spinner.add(triggerPad);

      group.add(spinner);
      return { group, ring, spinner };
    }

    if (gz.kind === 'smoke_bomb') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(gz.radius - 0.16, gz.radius, 36),
        new THREE.MeshBasicMaterial({
          color: 0x94a3b8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(gz.radius, 36),
        new THREE.MeshBasicMaterial({
          color: 0x475569,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.25,
          depthWrite: false,
        })
      );
      fill.rotation.x = -Math.PI / 2;
      group.add(fill);

      const spinner = new THREE.Group();
      const puffGeo = new THREE.IcosahedronGeometry(0.95, 1);
      const puffMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        transparent: true,
        opacity: 0.42,
        roughness: 0.95,
        depthWrite: false,
      });
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        const r = i === 0 ? 0 : gz.radius * (0.35 + (i % 3) * 0.2);
        const puff = new THREE.Mesh(puffGeo, puffMat);
        puff.position.set(Math.cos(a) * r, 0.75 + (i % 2) * 0.45, Math.sin(a) * r);
        puff.scale.setScalar(0.85 + (i % 3) * 0.28);
        spinner.add(puff);
      }
      group.add(spinner);
      return { group, ring, spinner };
    }

    if (gz.kind === 'caltrops') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(gz.radius - 0.12, gz.radius, 32),
        new THREE.MeshBasicMaterial({
          color: 0x94a3b8,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.6,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const spinner = new THREE.Group();
      const spikeGeo = new THREE.TetrahedronGeometry(0.22, 0);
      const spikeMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.85,
        roughness: 0.22,
      });
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2 + (i % 3) * 0.35;
        const r = 0.55 + (i % 4) * (gz.radius * 0.22);
        const spike = new THREE.Mesh(spikeGeo, spikeMat);
        spike.position.set(Math.cos(a) * r, 0.14, Math.sin(a) * r);
        spike.rotation.y = a;
        spinner.add(spike);
      }
      group.add(spinner);
      return { group, ring, spinner };
    }

    if (gz.kind === 'tornado') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(gz.radius - 0.18, gz.radius, 36),
        new THREE.MeshBasicMaterial({
          color: 0xa3e635,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const spinner = new THREE.Group();
      // Multi-tiered swirling funnel rings rising upward!
      const funnelMat = new THREE.MeshBasicMaterial({
        color: 0xd9f99d,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      for (let tier = 0; tier < 6; tier++) {
        const rad = 0.42 + tier * 0.34;
        const band = new THREE.Mesh(
          new THREE.TorusGeometry(rad, 0.14 + tier * 0.02, 7, 18),
          funnelMat
        );
        band.rotation.x = Math.PI / 2 + (tier % 2 === 0 ? 0.15 : -0.15);
        band.position.y = 0.35 + tier * 0.58;
        spinner.add(band);
      }
      const debrisGeo = new THREE.OctahedronGeometry(0.18, 0);
      const debrisMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const h = 0.5 + (i % 5) * 0.65;
        const r = 0.55 + h * 0.52;
        const d = new THREE.Mesh(debrisGeo, debrisMat);
        d.position.set(Math.cos(a) * r, h, Math.sin(a) * r);
        spinner.add(d);
      }
      group.add(spinner);
      return { group, ring, spinner };
    }

    if (gz.kind === 'soul_mass') {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.72, 24),
        new THREE.MeshBasicMaterial({
          color: 0xa855f7,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      );
      ring.rotation.x = -Math.PI / 2;
      group.add(ring);

      const spinner = new THREE.Group();
      spinner.position.y = 1.15;
      const core = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.42, 1),
        new THREE.MeshBasicMaterial({ color: 0x9333ea })
      );
      const aura = new THREE.Mesh(
        new THREE.SphereGeometry(0.68, 12, 10),
        new THREE.MeshBasicMaterial({
          color: 0xd8b4fe,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      spinner.add(core, aura);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.16, 0),
          new THREE.MeshBasicMaterial({ color: 0x4ade80 })
        );
        orb.position.set(Math.cos(a) * 0.85, Math.sin(a * 2) * 0.2, Math.sin(a) * 0.85);
        spinner.add(orb);
      }
      group.add(spinner);
      return { group, ring, spinner };
    }

    // Blizzard swirling ice vortex!
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(gz.radius - 0.2, gz.radius, 36),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    group.add(ring);

    const fill = new THREE.Mesh(
      new THREE.CircleGeometry(gz.radius, 36),
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      })
    );
    fill.rotation.x = -Math.PI / 2;
    group.add(fill);

    const spinner = new THREE.Group();
    const shardGeo = new THREE.OctahedronGeometry(0.24, 0);
    const shardMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.85,
    });
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 0.8 + (i % 4) * (gz.radius * 0.22);
      const shard = new THREE.Mesh(shardGeo, shardMat);
      shard.position.set(Math.cos(a) * r, 0.5 + (i % 3) * 0.75, Math.sin(a) * r);
      spinner.add(shard);
    }
    group.add(spinner);
    return { group, ring, spinner };
  }

  private spawnChainLightning(points: Array<{ x: number; z: number }>, color: number): void {
    const group = new THREE.Group();
    const mat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 1 });

    for (let seg = 0; seg < points.length - 1; seg++) {
      const a = points[seg];
      const b = points[seg + 1];
      const verts: THREE.Vector3[] = [];
      const steps = 7;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const j = i === 0 || i === steps ? 0 : 0.45;
        verts.push(
          new THREE.Vector3(
            a.x + (b.x - a.x) * t + (Math.random() - 0.5) * j,
            1.25 + (Math.random() - 0.5) * j,
            a.z + (b.z - a.z) * t + (Math.random() - 0.5) * j
          )
        );
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(verts), mat);
      group.add(line);
    }
    this.scene.add(group);

    this.activeFx.push({
      obj: group,
      age: 0,
      duration: 0.36,
      update: (t) => {
        mat.opacity = 1 - t;
      },
    });
  }

  private spawnMeteor(x: number, z: number, radius: number, color: number): void {
    // Immediate explosive impact detonation (the falling rock & 2.2s warning ring were rendered by syncPendingImpacts!)
    const group = new THREE.Group();

    const blastMat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const blastRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 1.0, 36), blastMat);
    blastRing.rotation.x = -Math.PI / 2;
    blastRing.position.set(x, 0.16, z);
    blastRing.scale.setScalar(radius * 0.3);
    group.add(blastRing);

    const fireBallMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const fireBall = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), fireBallMat);
    fireBall.position.set(x, 0.85, z);
    group.add(fireBall);

    const scorchMat = new THREE.MeshBasicMaterial({
      color: 0x7c2d12,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(radius * 0.92, 32), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.set(x, 0.09, z);
    group.add(scorch);

    this.scene.add(group);

    this.activeFx.push({
      obj: group,
      age: 0,
      duration: 0.65,
      update: (t) => {
        blastRing.scale.setScalar(radius * (0.3 + t * 0.85));
        blastMat.opacity = (1 - t) * 0.92;
        fireBall.scale.setScalar(radius * 0.68 * (0.35 + t * 0.78));
        fireBallMat.opacity = (1 - t) * 0.78;
        scorchMat.opacity = (1 - t) * 0.5;
      },
    });
  }

  private spawnShockwave(x: number, z: number, radius: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.65, 1.0, 36), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.2, z);
    this.scene.add(ring);

    this.activeFx.push({
      obj: ring,
      age: 0,
      duration: 0.45,
      update: (t) => {
        ring.scale.setScalar(Math.max(0.2, radius * (0.15 + t * 0.92)));
        mat.opacity = (1 - t) * 0.9;
      },
    });
  }

  private spawnGlacialSpike(x: number, z: number, toX: number, toZ: number, color: number): void {
    const dx = toX - x;
    const dz = toZ - z;
    const len = Math.max(1, Math.hypot(dx, dz));
    const yaw = Math.atan2(dx, dz);

    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 });
    const spear = new THREE.Mesh(new THREE.ConeGeometry(0.45, 2.8, 5), mat);
    spear.rotation.x = Math.PI / 2;
    const grp = new THREE.Group();
    grp.add(spear);
    grp.position.set(x, 1.15, z);
    grp.rotation.y = yaw;
    this.scene.add(grp);

    this.activeFx.push({
      obj: grp,
      age: 0,
      duration: 0.42,
      update: (t) => {
        const travel = len * t;
        grp.position.set(x + Math.sin(yaw) * travel, 1.15, z + Math.cos(yaw) * travel);
        mat.opacity = t > 0.7 ? (1 - t) / 0.3 : 0.92;
      },
    });
  }

  private spawnTimeStopDome(x: number, z: number, radius: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.35,
      wireframe: true,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), mat);
    dome.position.set(x, 1.0, z);
    this.scene.add(dome);

    this.activeFx.push({
      obj: dome,
      age: 0,
      duration: 0.85,
      update: (t, dt) => {
        dome.scale.setScalar(0.5 + t * radius);
        dome.rotation.y += dt * 2;
        mat.opacity = (1 - t) * 0.42;
      },
    });
  }

  private spawnCleaveArc(x: number, z: number, yaw: number, radius: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.35, radius, 22, 1, -Math.PI * 0.55, Math.PI * 1.1),
      mat
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = yaw - Math.PI / 2;
    mesh.position.set(x, 0.9, z);
    this.scene.add(mesh);

    this.activeFx.push({
      obj: mesh,
      age: 0,
      duration: 0.28,
      update: (t) => {
        mesh.scale.setScalar(0.75 + t * 0.35);
        mat.opacity = (1 - t) * 0.85;
      },
    });
  }

  private spawnThrownKnife(x: number, z: number, toX: number, toZ: number, color: number): void {
    const yaw = Math.atan2(toX - x, toZ - z);
    const mat = new THREE.MeshBasicMaterial({ color });
    const blade = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.8, 4), mat);
    blade.rotation.x = Math.PI / 2;
    const grp = new THREE.Group();
    grp.add(blade);
    grp.position.set(x, 1.15, z);
    grp.rotation.y = yaw;
    this.scene.add(grp);

    this.activeFx.push({
      obj: grp,
      age: 0,
      duration: 0.22,
      update: (t) => {
        grp.position.set(x + (toX - x) * t, 1.15, z + (toZ - z) * t);
      },
    });
  }

  private spawnShadowBurst(x: number, z: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const sphere = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 1), mat);
    sphere.position.set(x, 1.0, z);
    this.scene.add(sphere);

    this.activeFx.push({
      obj: sphere,
      age: 0,
      duration: 0.38,
      update: (t) => {
        sphere.scale.setScalar(0.4 + t * 1.5);
        mat.opacity = (1 - t) * 0.65;
      },
    });
  }

  private spawnShieldPulse(x: number, z: number, radius: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 16, 12), mat);
    dome.position.set(x, 1.05, z);
    this.scene.add(dome);

    this.activeFx.push({
      obj: dome,
      age: 0,
      duration: 0.55,
      update: (t) => {
        dome.scale.setScalar(0.85 + t * 0.35);
        mat.opacity = (1 - t) * 0.45;
      },
    });
  }

  private spawnDivineHammer(x: number, z: number, radius: number, color: number): void {
    const grp = new THREE.Group();
    const goldMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.95,
    });
    const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.62), goldMat);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.5, 8), goldMat);
    handle.position.y = 0.95;
    const hammer = new THREE.Group();
    hammer.add(hammerHead, handle);
    hammer.position.set(x, 5.5, z);
    grp.add(hammer);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.4, 1.0, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.16, z);
    ring.scale.setScalar(0.2);
    grp.add(ring);

    this.scene.add(grp);
    this.activeFx.push({
      obj: grp,
      age: 0,
      duration: 0.48,
      update: (t) => {
        if (t < 0.35) {
          const p = t / 0.35;
          hammer.position.y = 5.5 * (1 - p) + 0.55;
        } else {
          const ep = (t - 0.35) / 0.65;
          hammer.position.y = 0.55;
          goldMat.opacity = 1 - ep;
          ring.scale.setScalar(radius * (0.3 + ep * 0.9));
          ringMat.opacity = (1 - ep) * 0.9;
        }
      },
    });
  }

  private spawnRadianceBurst(x: number, z: number, radius: number, color: number): void {
    const grp = new THREE.Group();
    const pillarMat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.65, radius * 0.95, 10, 28, 1, true), pillarMat);
    pillar.position.set(x, 5.0, z);
    grp.add(pillar);

    const waveMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    });
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.0, 40), waveMat);
    wave.rotation.x = -Math.PI / 2;
    wave.position.set(x, 0.22, z);
    grp.add(wave);

    this.scene.add(grp);
    this.activeFx.push({
      obj: grp,
      age: 0,
      duration: 0.68,
      update: (t) => {
        wave.scale.setScalar(radius * (0.2 + t * 0.95));
        waveMat.opacity = (1 - t) * 0.95;
        pillar.scale.set(0.6 + t * 0.6, 1, 0.6 + t * 0.6);
        pillarMat.opacity = (1 - t) * 0.55;
      },
    });
  }

  private spawnPurifyRing(x: number, z: number, radius: number, color: number): void {
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(radius * 0.55, radius * 0.78, 32), mat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, 0.15, z);
    this.scene.add(ring);

    this.activeFx.push({
      obj: ring,
      age: 0,
      duration: 0.55,
      update: (t) => {
        ring.position.y = 0.15 + t * 2.1;
        ring.scale.setScalar(0.8 + t * 0.45);
        mat.opacity = (1 - t) * 0.85;
      },
    });
  }

  private spawnBarrageSalvo(x: number, z: number, yaw: number, radius: number, color: number): void {
    const count = 7;
    const spread = Math.PI * 0.56;
    for (let i = 0; i < count; i++) {
      const a = yaw - spread * 0.5 + (i / (count - 1)) * spread;
      this.spawnThrownKnife(x, z, x + Math.sin(a) * radius, z + Math.cos(a) * radius, color);
    }
  }

  public update(dt: number): void {
    for (let i = this.activeFx.length - 1; i >= 0; i--) {
      const fx = this.activeFx[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      fx.update(t, dt);
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.obj);
        this.disposeObject(fx.obj);
        this.activeFx.splice(i, 1);
      }
    }
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((c) => {
      const m = c as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        if (Array.isArray(m.material)) m.material.forEach((mm) => mm.dispose());
        else m.material.dispose();
      }
    });
  }

  /**
   * Renders live expanding red/violet ground danger warning circles while monsters wind up AoE skills
   * (e.g. Goblin Brute Leap Slam, Skeleton Brute Whirlwind, Crypt Wraith Howl)!
   */
  public syncMonsterTelegraphs(telegraphs: MonsterTelegraphSnapshot[], dt: number): void {
    const activeIds = new Set(telegraphs.map((t) => t.id));
    for (const [id, vis] of this.monsterTelegraphs) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.group);
        this.disposeObject(vis.group);
        this.monsterTelegraphs.delete(id);
      }
    }

    for (const tg of telegraphs) {
      let vis = this.monsterTelegraphs.get(tg.id);
      if (!vis) {
        const grp = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.88, 1.0, 40),
          new THREE.MeshBasicMaterial({
            color: tg.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.92,
            depthWrite: false,
          })
        );
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.16;

        const fill = new THREE.Mesh(
          new THREE.CircleGeometry(1.0, 36),
          new THREE.MeshBasicMaterial({
            color: tg.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.3,
            depthWrite: false,
          })
        );
        fill.rotation.x = -Math.PI / 2;
        fill.position.y = 0.14;

        grp.add(ring, fill);
        this.scene.add(grp);
        vis = { group: grp, ring, fill };
        this.monsterTelegraphs.set(tg.id, vis);
      }

      const gy = this.getHeightAt(tg.x, tg.z);
      vis.group.position.set(tg.x, gy, tg.z);
      vis.ring.scale.setScalar(tg.radius);
      vis.ring.rotation.z += dt * 1.4;
      const fillScale = Math.max(0.08, tg.radius * Math.min(1, tg.progress));
      vis.fill.scale.setScalar(fillScale);
      const fm = vis.fill.material as THREE.MeshBasicMaterial;
      fm.opacity = 0.18 + Math.min(1, tg.progress) * 0.34;
    }
  }

  public dispose(): void {
    for (const fx of this.activeFx) {
      this.scene.remove(fx.obj);
      this.disposeObject(fx.obj);
    }
    this.activeFx = [];
    for (const vis of this.zones.values()) {
      this.scene.remove(vis.group);
      this.disposeObject(vis.group);
    }
    this.zones.clear();
    for (const vis of this.telegraphs.values()) {
      this.scene.remove(vis.group);
      this.disposeObject(vis.group);
    }
    this.telegraphs.clear();
    for (const vis of this.monsterTelegraphs.values()) {
      this.scene.remove(vis.group);
      this.disposeObject(vis.group);
    }
    this.monsterTelegraphs.clear();
    for (const vis of this.corpses.values()) {
      this.scene.remove(vis.group);
      this.disposeObject(vis.group);
    }
    this.corpses.clear();
  }
}
