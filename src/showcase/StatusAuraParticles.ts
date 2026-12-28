import * as THREE from 'three';
import type { LegacyStatusEffect } from '../core/legacy/types';

interface Mote {
  mesh: THREE.Mesh;
  angle: number;
  radius: number;
  height: number;
  speedY: number;
  speedRot: number;
}

/**
 * Lightweight 3D status aura & rising particle indicator attached directly to Hero or Enemies.
 * Visually shows Poison bubbles, Burn flames, Stealth shadow wisps, Paralyze sparks,
 * Time Stop temporal halo, Fear ring, and Defensive Barrier rings!
 */
export class StatusAuraRenderer {
  public readonly group = new THREE.Group();

  private motes: Mote[] = [];
  private moteMat: THREE.MeshBasicMaterial;
  private haloRing: THREE.Mesh;
  private haloMat: THREE.MeshBasicMaterial;
  private barrierRing: THREE.Mesh;
  private barrierMat: THREE.MeshBasicMaterial;

  constructor() {
    this.moteMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const moteGeo = new THREE.OctahedronGeometry(0.11, 0);

    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(moteGeo, this.moteMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.motes.push({
        mesh,
        angle: (i / 8) * Math.PI * 2,
        radius: 0.45 + (i % 3) * 0.16,
        height: (i / 8) * 1.9,
        speedY: 1.15 + (i % 3) * 0.35,
        speedRot: 1.4 + (i % 2) * 0.8,
      });
    }

    // Overhead status halo (Fear / Time Stop / Paralyze)
    this.haloMat = new THREE.MeshBasicMaterial({
      color: 0x818cf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    this.haloRing = new THREE.Mesh(new THREE.RingGeometry(0.45, 0.58, 24), this.haloMat);
    this.haloRing.rotation.x = -Math.PI / 2;
    this.haloRing.position.y = 2.25;
    this.haloRing.visible = false;
    this.group.add(this.haloRing);

    // Waist defensive barrier ring (Defend / Shield Wall / Revenge)
    this.barrierMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    this.barrierRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.98, 28), this.barrierMat);
    this.barrierRing.rotation.x = -Math.PI / 2;
    this.barrierRing.position.y = 0.95;
    this.barrierRing.visible = false;
    this.group.add(this.barrierRing);
  }

  public update(dt: number, statuses: LegacyStatusEffect[]): void {
    const has = (t: LegacyStatusEffect['type']) => statuses.some((s) => s.type === t);

    const hasBurn = has('burn') || has('flame_weapon');
    const hasBleed = has('bleed') || has('blood_magic');
    const hasPoison =
      has('poison') || has('envenom_charges') || has('vile_slow') || has('wandering_plague');
    const hasIce = has('arctic_weapon');
    const hasLightning = has('thundering_weapon') || has('twin_spell_crit');
    const hasRage = has('enrage') || has('frenzy') || has('aegis_break_buff');
    const hasHoly =
      has('aura_of_light') ||
      has('power_infusion') ||
      has('wrath') ||
      has('retribution_buff') ||
      has('spirit_trance') ||
      has('song_of_war') ||
      has('song_of_vigor');
    const hasStealth = has('stealth');
    const hasParalyze = has('paralyze');
    const hasSleep = has('sleep');
    const hasRoot = has('root');
    const hasTimeStop = has('time_stop');
    const hasFear = has('fear') || has('fear_paralyze');
    const hasCharm = has('charm');
    const hasHysteria = has('hysteria');
    const hasSilence = has('silence') || has('debilitate') || has('disarm');
    const hasDefend = has('defend');
    const hasShieldWall = has('shield_wall');
    const hasAegis = has('aegis_shield');
    const hasRiposte = has('riposte');
    const hasMirrorShield = has('mirror_shield') || has('empty_body');
    const hasLastStand = has('last_stand');
    const hasRevenge = has('revenge');
    const hasTeleport = has('teleport_charges') || has('premeditate');

    // 1) Rising particle motes priority
    let moteColor: number | null = null;
    if (hasBurn) moteColor = 0xf97316;
    else if (hasIce) moteColor = 0x38bdf8;
    else if (hasLightning) moteColor = 0xfacc15;
    else if (hasBleed || hasRage) moteColor = 0xe11d48;
    else if (hasPoison) moteColor = 0x22c55e;
    else if (hasHoly) moteColor = 0xfde047;
    else if (hasStealth) moteColor = 0x581c87;
    else if (hasSleep) moteColor = 0xa5b4fc;
    else if (hasParalyze) moteColor = 0xa3e635;
    else if (hasTeleport) moteColor = 0x818cf8;

    if (moteColor !== null) {
      this.moteMat.color.setHex(moteColor);
      for (const m of this.motes) {
        m.mesh.visible = true;
        m.height += m.speedY * dt;
        if (m.height > 2.15) m.height -= 1.95;
        m.angle += m.speedRot * dt;
        const r = m.radius * (hasBurn ? 0.9 + Math.sin(m.height * 4) * 0.15 : 1.0);
        m.mesh.position.set(Math.cos(m.angle) * r, 0.25 + m.height, Math.sin(m.angle) * r);
        m.mesh.rotation.y += dt * 4;
        const lifeScale = Math.sin((m.height / 2.15) * Math.PI);
        m.mesh.scale.setScalar(Math.max(0.25, lifeScale * 1.15));
      }
    } else {
      for (const m of this.motes) m.mesh.visible = false;
    }

    // 2) Overhead CC / Mind Control / Silence halo
    if (hasTimeStop || hasCharm || hasHysteria || hasSilence || hasSleep || hasFear || hasParalyze) {
      this.haloRing.visible = true;
      this.haloMat.color.setHex(
        hasTimeStop
          ? 0x818cf8
          : hasCharm
            ? 0xf472b6
            : hasHysteria
              ? 0xf43f5e
              : hasSilence
                ? 0xc084fc
                : hasSleep
                  ? 0xa5b4fc
                  : hasFear
                    ? 0xf43f5e
                    : 0xa3e635
      );
      this.haloRing.rotation.z += dt * (hasTimeStop || hasSleep ? 0.6 : 2.8);
      const pulse = 1 + Math.sin(performance.now() * 0.008) * 0.1;
      this.haloRing.scale.setScalar(pulse);
    } else {
      this.haloRing.visible = false;
    }

    // 3) Protective / Aegis / Riposte / Last Stand / Mirror / Root snare ring!
    if (
      hasAegis ||
      hasRiposte ||
      hasLastStand ||
      hasMirrorShield ||
      hasDefend ||
      hasShieldWall ||
      hasRevenge ||
      hasRoot
    ) {
      this.barrierRing.visible = true;
      this.barrierMat.color.setHex(
        hasAegis
          ? 0x22d3ee
          : hasRiposte
            ? 0xfbbf24
            : hasLastStand
              ? 0xfde047
              : hasMirrorShield
                ? 0x67e8f9
                : hasRoot
                  ? 0xf43f5e
                  : hasRevenge
                    ? 0xef4444
                    : hasDefend
                      ? 0x93c5fd
                      : 0x3b82f6
      );
      this.barrierRing.rotation.z -= dt * (hasAegis || hasMirrorShield ? 3.8 : 2.2);
      this.barrierRing.position.y = hasRoot
        ? 0.16
        : 0.95 + Math.sin(performance.now() * 0.006) * 0.12;
    } else {
      this.barrierRing.visible = false;
    }
  }

  public dispose(): void {
    this.moteMat.dispose();
    this.haloMat.dispose();
    this.barrierMat.dispose();
    this.motes.forEach((m) => m.mesh.geometry.dispose());
    this.haloRing.geometry.dispose();
    this.barrierRing.geometry.dispose();
  }
}
