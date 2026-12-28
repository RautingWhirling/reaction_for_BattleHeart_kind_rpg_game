import * as THREE from 'three';
import type { TelegraphState, Vec2, WorldEvent } from '../core/types';

interface VfxInstance {
  mesh: THREE.Object3D;
  age: number;
  duration: number;
  update: (t: number, dt: number) => void;
}

interface TelegraphVisual {
  group: THREE.Group;
  fillMesh: THREE.Mesh;
}

export class VfxManager {
  private scene: THREE.Scene;
  private getHeightAt: (x: number, z: number) => number = () => 0;
  private activeVfx: VfxInstance[] = [];
  private telegraphs = new Map<string, TelegraphVisual>();
  private moveMarker: THREE.Mesh;
  private moveMarkerTimer = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Click-to-move ground ring indicator
    this.moveMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.28, 0.44, 20),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
      })
    );
    this.moveMarker.rotation.x = -Math.PI / 2;
    this.moveMarker.position.y = 0.05;
    this.moveMarker.visible = false;
    this.scene.add(this.moveMarker);
  }

  public setHeightProvider(fn: (x: number, z: number) => number): void {
    this.getHeightAt = fn;
  }

  public showMoveClick(pos: Vec2): void {
    const gy = this.getHeightAt(pos.x, pos.z);
    this.moveMarker.position.set(pos.x, gy + 0.09, pos.z);
    this.moveMarker.visible = true;
    this.moveMarkerTimer = 0.45;
  }

  public spawnFromEvent(ev: WorldEvent): void {
    if (ev.type !== 'vfx' || !ev.pos) return;
    const pos = ev.pos;
    const color = ev.color ?? 0xffffff;
    const radius = ev.radius ?? 2.0;
    const prevCount = this.activeVfx.length;

    switch (ev.vfxKind) {
      case 'slash':
        this.spawnSlashArc(pos, ev.yaw ?? 0, radius, color);
        break;
      case 'whirlwind':
        this.spawnExpandingRing(pos, radius, color, 0.4, 0.85, true);
        this.spawnParticleBurst(pos, color, 14, 7.5, 0.42);
        break;
      case 'fire_explosion':
        this.spawnExplosionSphere(pos, radius, 0xff5722, 0.36);
        this.spawnExpandingRing(pos, radius, 0xfbbf24, 0.38, 0.12, false);
        this.spawnParticleBurst(pos, 0xf97316, 16, 8.5, 0.5);
        break;
      case 'frost_nova':
        this.spawnExpandingRing(pos, radius, 0x38bdf8, 0.48, 0.14, false);
        this.spawnIceSpikes(pos, radius);
        break;
      case 'arcane_blink':
        this.spawnExpandingRing(pos, radius, color, 0.35, 0.15, false);
        this.spawnParticleBurst(pos, 0xa5b4fc, 12, 6.0, 0.42);
        break;
      case 'shadow_poof':
        this.spawnExplosionSphere(pos, radius * 0.7, 0x6b21a8, 0.32);
        this.spawnParticleBurst(pos, 0xc084fc, 10, 5.5, 0.38);
        break;
      case 'shield_burst':
        this.spawnExpandingRing(pos, radius, color, 0.42, 0.6, false);
        break;
      case 'boss_slam':
        this.spawnExpandingRing(pos, radius, color, 0.45, 0.12, false);
        this.spawnExplosionSphere(pos, radius * 0.55, color, 0.3);
        this.spawnParticleBurst(pos, 0xf97316, 18, 9.5, 0.55);
        break;
      case 'level_up':
        this.spawnLightPillar(pos, color, 0.95);
        this.spawnParticleBurst(pos, 0xfef08a, 20, 6.5, 0.85);
        break;
      case 'crate_break':
        this.spawnParticleBurst(pos, 0xd97706, 12, 6.0, 0.5);
        break;
      case 'heal_pulse':
        this.spawnExpandingRing(pos, radius, color, 0.5, 0.2, false);
        this.spawnParticleBurst(pos, color, 10, 3.8, 0.55);
        break;
      case 'hit_spark':
        this.spawnParticleBurst(pos, color, 5, 5.2, 0.22);
        break;
    }

    const gy = this.getHeightAt(pos.x, pos.z);
    if (gy !== 0) {
      for (let i = prevCount; i < this.activeVfx.length; i++) {
        this.activeVfx[i].mesh.position.y += gy;
      }
    }
  }

  private spawnSlashArc(pos: Vec2, yaw: number, radius: number, color: number): void {
    const geo = new THREE.RingGeometry(radius * 0.42, radius * 0.96, 18, 1, -Math.PI * 0.38, Math.PI * 0.76);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = yaw - Math.PI / 2;
    mesh.position.set(pos.x, 0.85, pos.z);
    this.scene.add(mesh);

    this.activeVfx.push({
      mesh,
      age: 0,
      duration: 0.2,
      update: (t) => {
        const s = 0.75 + t * 0.42;
        mesh.scale.setScalar(s);
        mat.opacity = (1 - t) * 0.85;
      },
    });
  }

  private spawnExpandingRing(
    pos: Vec2,
    radius: number,
    color: number,
    duration: number,
    yHeight: number,
    spin: boolean
  ): void {
    const geo = new THREE.RingGeometry(0.65, 1.0, 28);
    const mat = new THREE.MeshBasicMaterial({
      color,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, yHeight, pos.z);
    this.scene.add(mesh);

    this.activeVfx.push({
      mesh,
      age: 0,
      duration,
      update: (t, dt) => {
        const s = Math.max(0.15, radius * (0.2 + t * 0.85));
        mesh.scale.setScalar(s);
        if (spin) mesh.rotation.z += dt * 14;
        mat.opacity = (1 - t) * 0.85;
      },
    });
  }

  private spawnExplosionSphere(pos: Vec2, radius: number, color: number, duration: number): void {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 0.75, pos.z);
    this.scene.add(mesh);

    this.activeVfx.push({
      mesh,
      age: 0,
      duration,
      update: (t) => {
        const s = radius * (0.25 + Math.sin(t * Math.PI * 0.5) * 0.75);
        mesh.scale.setScalar(s);
        mat.opacity = (1 - t) * 0.72;
      },
    });
  }

  private spawnIceSpikes(pos: Vec2, radius: number): void {
    const group = new THREE.Group();
    group.position.set(pos.x, 0, pos.z);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0284c7,
      emissiveIntensity: 0.9,
      transparent: true,
      opacity: 0.9,
      flatShading: true,
    });

    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2;
      const r = radius * (0.45 + (i % 2) * 0.35);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.24, 1.25, 4), mat);
      spike.position.set(Math.cos(ang) * r, 0.5, Math.sin(ang) * r);
      spike.rotation.z = (Math.random() - 0.5) * 0.35;
      group.add(spike);
    }
    this.scene.add(group);

    this.activeVfx.push({
      mesh: group,
      age: 0,
      duration: 0.55,
      update: (t) => {
        const pop = t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75;
        group.scale.set(1, Math.max(0.05, pop), 1);
        mat.opacity = Math.max(0, 1 - t) * 0.9;
      },
    });
  }

  private spawnLightPillar(pos: Vec2, color: number, duration: number): void {
    const geo = new THREE.CylinderGeometry(1.0, 1.35, 6.5, 14, 1, true);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(pos.x, 3.25, pos.z);
    this.scene.add(mesh);

    this.activeVfx.push({
      mesh,
      age: 0,
      duration,
      update: (t) => {
        mesh.scale.set(1 + t * 0.4, 1, 1 + t * 0.4);
        mat.opacity = (1 - t) * 0.55;
      },
    });
  }

  private spawnParticleBurst(
    pos: Vec2,
    color: number,
    count: number,
    speed: number,
    duration: number
  ): void {
    const group = new THREE.Group();
    group.position.set(pos.x, 0.85, pos.z);
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
    const geo = new THREE.BoxGeometry(0.18, 0.18, 0.18);

    const vels: THREE.Vector3[] = [];
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.45 + Math.random() * 0.65);
      vels.push(new THREE.Vector3(Math.cos(a) * sp, 2.5 + Math.random() * 4.2, Math.sin(a) * sp));
      group.add(m);
    }
    this.scene.add(group);

    this.activeVfx.push({
      mesh: group,
      age: 0,
      duration,
      update: (t, dt) => {
        group.children.forEach((child, idx) => {
          const v = vels[idx];
          v.y -= 13.5 * dt;
          child.position.addScaledVector(v, dt);
          child.rotation.x += dt * 7;
          child.rotation.y += dt * 6;
          child.scale.setScalar(Math.max(0.05, 1 - t));
        });
        mat.opacity = 1 - t;
      },
    });
  }

  public syncTelegraphs(activeList: TelegraphState[]): void {
    const activeIds = new Set(activeList.map((t) => t.id));

    for (const [id, vis] of this.telegraphs.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(vis.group);
        this.disposeObject(vis.group);
        this.telegraphs.delete(id);
      }
    }

    for (const t of activeList) {
      let vis = this.telegraphs.get(t.id);
      if (!vis) {
        const group = new THREE.Group();
        group.position.set(t.pos.x, 0.07, t.pos.z);

        let outerGeo: THREE.BufferGeometry;
        let fillGeo: THREE.BufferGeometry;
        if (t.shape === 'circle') {
          outerGeo = new THREE.RingGeometry(t.radius - 0.14, t.radius, 36);
          fillGeo = new THREE.CircleGeometry(t.radius, 36);
        } else {
          const half = t.coneAngle * 0.5;
          outerGeo = new THREE.RingGeometry(t.radius - 0.16, t.radius, 24, 1, -half, t.coneAngle);
          fillGeo = new THREE.CircleGeometry(t.radius, 24, -half, t.coneAngle);
        }

        const outerMesh = new THREE.Mesh(
          outerGeo,
          new THREE.MeshBasicMaterial({
            color: t.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
          })
        );
        outerMesh.rotation.x = -Math.PI / 2;

        const baseArea = new THREE.Mesh(
          fillGeo.clone(),
          new THREE.MeshBasicMaterial({
            color: t.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
          })
        );
        baseArea.rotation.x = -Math.PI / 2;

        const fillMesh = new THREE.Mesh(
          fillGeo,
          new THREE.MeshBasicMaterial({
            color: t.color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.42,
            depthWrite: false,
          })
        );
        fillMesh.rotation.x = -Math.PI / 2;
        fillMesh.position.y = 0.01;

        if (t.shape === 'cone') {
          // Align cone direction with Three.js yaw (atan2(x, z))
          const rotZ = t.yaw - Math.PI / 2;
          outerMesh.rotation.z = rotZ;
          baseArea.rotation.z = rotZ;
          fillMesh.rotation.z = rotZ;
        }

        group.add(baseArea, fillMesh, outerMesh);
        this.scene.add(group);
        vis = { group, fillMesh };
        this.telegraphs.set(t.id, vis);
      }

      const progress = Math.min(1, Math.max(0.05, t.elapsed / t.duration));
      vis.fillMesh.scale.setScalar(progress);
    }
  }

  public update(dt: number): void {
    if (this.moveMarkerTimer > 0) {
      this.moveMarkerTimer -= dt;
      const t = 1 - Math.max(0, this.moveMarkerTimer) / 0.45;
      this.moveMarker.scale.setScalar(0.75 + t * 0.55);
      (this.moveMarker.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
      if (this.moveMarkerTimer <= 0) {
        this.moveMarker.visible = false;
      }
    }

    for (let i = this.activeVfx.length - 1; i >= 0; i--) {
      const fx = this.activeVfx[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.duration);
      fx.update(t, dt);
      if (fx.age >= fx.duration) {
        this.scene.remove(fx.mesh);
        this.disposeObject(fx.mesh);
        this.activeVfx.splice(i, 1);
      }
    }
  }

  private disposeObject(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material.dispose();
        }
      }
    });
  }

  public dispose(): void {
    for (const fx of this.activeVfx) {
      this.scene.remove(fx.mesh);
      this.disposeObject(fx.mesh);
    }
    this.activeVfx = [];
    for (const vis of this.telegraphs.values()) {
      this.scene.remove(vis.group);
      this.disposeObject(vis.group);
    }
    this.telegraphs.clear();
  }
}
